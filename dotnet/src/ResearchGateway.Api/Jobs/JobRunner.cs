using System.Collections.Concurrent;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using ResearchGateway.Api.Data;
using ResearchGateway.Api.Engine;
using ResearchGateway.Api.Options;

namespace ResearchGateway.Api.Jobs;

/// <summary>
/// Takes queued jobs, submits each to the research engine and follows its event stream until the run is done
/// or failed, storing every stage event and pushing it to SignalR clients as it arrives.
///
/// The engine runs the research; this only relays what it reports. Progress is never estimated: a stage counts
/// as finished only when the engine sent an event saying so. A dropped stream is resumed after the last stored
/// event, and on startup jobs left running by a previous process are followed again from where they stopped.
/// </summary>
public sealed class JobRunner(
    JobQueue queue,
    IServiceScopeFactory scopes,
    JobNotifier notifier,
    IOptions<JobOptions> jobOptions,
    IOptions<EngineOptions> engineOptions,
    TimeProvider clock,
    ILogger<JobRunner> log) : BackgroundService
{
    private readonly ConcurrentDictionary<Guid, Task> _active = new();
    private readonly SemaphoreSlim _gate = new(Math.Max(1, jobOptions.Value.MaxConcurrentJobs));
    private readonly EngineOptions _engine = engineOptions.Value;

    private DateTime Now => clock.GetUtcNow().UtcDateTime;

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        try
        {
            await RecoverAsync(stop);
            await foreach (var id in queue.Reader.ReadAllAsync(stop))
            {
                if (_active.ContainsKey(id))
                    continue;
                await _gate.WaitAsync(stop);
                // register before the work starts, so its own clean-up can never run first
                var go = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
                _active[id] = Task.Run(async () => { await go.Task; await RunOneAsync(id, stop); }, CancellationToken.None);
                go.SetResult();
            }
        }
        catch (OperationCanceledException) when (stop.IsCancellationRequested)
        {
        }
        // let jobs in flight notice the shutdown; they stay Running in the database and resume on the next start
        await Task.WhenAll(_active.Values);
    }

    private async Task RunOneAsync(Guid id, CancellationToken stop)
    {
        try
        {
            await ProcessAsync(id, stop);
        }
        catch (OperationCanceledException) when (stop.IsCancellationRequested)
        {
        }
        catch (Exception e)
        {
            log.LogError(e, "job {JobId} crashed in the gateway", id);
            await FailByIdAsync(id, "internal error in the gateway; see its log");
        }
        finally
        {
            _active.TryRemove(id, out _);
            _gate.Release();
        }
    }

    private async Task RecoverAsync(CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<GatewayDbContext>();

        // Submitting with no run id: the process stopped mid-POST, so whether the engine started a run is unknown.
        var unknown = await db.Jobs.Include(j => j.Owner)
            .Where(j => j.Status == JobStatus.Submitting && j.EngineRunId == null).ToListAsync(ct);
        foreach (var job in unknown)
            await FailAsync(db, job, "the gateway restarted while submitting this job; the engine may have started a run for it", ct);

        var pending = await db.Jobs
            .Where(j => j.Status == JobStatus.Queued || j.Status == JobStatus.Running || j.Status == JobStatus.Submitting)
            .OrderBy(j => j.CreatedAt).Select(j => j.Id).ToListAsync(ct);
        foreach (var id in pending)
            queue.Enqueue(id);
        if (pending.Count > 0 || unknown.Count > 0)
            log.LogInformation("startup: {Pending} unfinished job(s) re-queued, {Unknown} marked failed", pending.Count, unknown.Count);
    }

    private async Task ProcessAsync(Guid id, CancellationToken stop)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<GatewayDbContext>();
        var engine = scope.ServiceProvider.GetRequiredService<IResearchEngine>();

        var job = await db.Jobs.Include(j => j.Owner).FirstOrDefaultAsync(j => j.Id == id, stop);
        if (job is null || job.Status.IsTerminal())
            return;

        if (job.EngineRunId is null)
        {
            // Claim atomically: a cancel that lands first wins and the job is never sent.
            var claimed = await db.Jobs.Where(j => j.Id == id && j.Status == JobStatus.Queued)
                .ExecuteUpdateAsync(s => s.SetProperty(j => j.Status, JobStatus.Submitting), stop);
            if (claimed == 0)
                return;
            job.Status = JobStatus.Submitting;
            await notifier.StatusChangedAsync(job);

            EngineRun run;
            try
            {
                run = await SubmitAsync(engine, job, stop);
            }
            catch (ResearchEngineException e)
            {
                await FailAsync(db, job, e.Message, stop);
                return;
            }
            job.EngineRunId = run.Id;
            job.Status = JobStatus.Running;
            job.StartedAt = Now;
            await db.SaveChangesAsync(stop);
            await notifier.StatusChangedAsync(job);
            log.LogInformation("job {JobId} ({App}) is engine run {RunId}", job.Id, job.AppName, run.Id);
        }

        await FollowAsync(db, engine, job, stop);
    }

    private async Task<EngineRun> SubmitAsync(IResearchEngine engine, ResearchJob job, CancellationToken stop)
    {
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                return await engine.StartAsync(job.AppName, job.Domain, stop);
            }
            catch (ResearchEngineException e) when (e.Transient && attempt < _engine.SubmitAttempts)
            {
                log.LogWarning("job {JobId}: submit attempt {Attempt} failed ({Reason}); retrying", job.Id, attempt, e.Message);
                await Task.Delay(_engine.SubmitRetryDelayMs * attempt, stop);
            }
        }
    }

    private async Task FollowAsync(GatewayDbContext db, IResearchEngine engine, ResearchJob job, CancellationToken stop)
    {
        var finished = (await db.JobEvents
                .Where(e => e.JobId == job.Id && (e.Status == "completed" || e.Status == "skipped" || e.Status == "failed"))
                .Select(e => e.Stage).Distinct().ToListAsync(stop))
            .Where(Stages.IsKnown).ToHashSet();
        var quietReconnects = 0;

        while (true)
        {
            var progressed = false;
            try
            {
                await foreach (var message in engine.StreamAsync(job.EngineRunId!.Value, job.LastEventSeq, stop))
                {
                    switch (message)
                    {
                        case EngineStageEvent ev when ev.Seq > job.LastEventSeq:
                            progressed = true;
                            var stored = new JobEvent
                            {
                                JobId = job.Id,
                                Seq = ev.Seq,
                                Stage = Truncate(ev.Stage, 64),
                                Status = Truncate(ev.Status, 16),
                                Message = Truncate(ev.Message, 2000),
                                DataJson = ev.DataJson,
                                At = ev.At ?? Now,
                            };
                            db.JobEvents.Add(stored);
                            if (Stages.IsKnown(ev.Stage) && Stages.IsFinishedStatus(ev.Status))
                                finished.Add(ev.Stage);
                            job.LastEventSeq = ev.Seq;
                            job.CurrentStage = stored.Stage;
                            job.Percent = Stages.Percent(finished.Count);
                            await db.SaveChangesAsync(stop);
                            await notifier.StageAsync(job, stored);
                            break;

                        case EngineRunUpdate { Status: "done" }:
                            await CompleteAsync(db, job, stop);
                            return;

                        case EngineRunUpdate { Status: "failed" } failed:
                            await FailAsync(db, job, failed.Error ?? "the research run failed", stop);
                            return;
                    }
                }
            }
            catch (ResearchEngineException e) when (!e.Transient)
            {
                await FailAsync(db, job, e.Message, stop);
                return;
            }
            catch (ResearchEngineException e)
            {
                log.LogWarning("job {JobId}: {Reason}; reconnecting", job.Id, e.Message);
            }

            // The stream ended before the run did: reconnect after the last stored event.
            quietReconnects = progressed ? 0 : quietReconnects + 1;
            if (quietReconnects > _engine.MaxReconnects)
            {
                await FailAsync(db, job,
                    $"lost contact with the research engine after {_engine.MaxReconnects} reconnect attempts; " +
                    $"engine run {job.EngineRunId} may still be in progress", stop);
                return;
            }
            await Task.Delay(_engine.ReconnectDelayMs, stop);
        }
    }

    private async Task CompleteAsync(GatewayDbContext db, ResearchJob job, CancellationToken ct)
    {
        job.Status = JobStatus.Completed;
        job.Percent = 100;
        job.Error = null;
        job.CompletedAt = Now;
        await db.SaveChangesAsync(ct);
        await notifier.StatusChangedAsync(job);
        await notifier.CompletedAsync(job);
    }

    private async Task FailAsync(GatewayDbContext db, ResearchJob job, string reason, CancellationToken ct)
    {
        job.Status = JobStatus.Failed;
        job.Error = Truncate(reason, 2000);
        job.CompletedAt = Now;
        await db.SaveChangesAsync(ct);
        await notifier.StatusChangedAsync(job);
        await notifier.CompletedAsync(job);
        log.LogInformation("job {JobId} failed: {Reason}", job.Id, reason);
    }

    private async Task FailByIdAsync(Guid id, string reason)
    {
        try
        {
            using var scope = scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<GatewayDbContext>();
            var job = await db.Jobs.Include(j => j.Owner).FirstOrDefaultAsync(j => j.Id == id);
            if (job is not null && !job.Status.IsTerminal())
                await FailAsync(db, job, reason, CancellationToken.None);
        }
        catch (Exception e)
        {
            log.LogError(e, "could not mark job {JobId} as failed", id);
        }
    }

    private static string Truncate(string s, int max) => s.Length <= max ? s : s[..max];

    public override void Dispose()
    {
        _gate.Dispose();
        base.Dispose();
    }
}
