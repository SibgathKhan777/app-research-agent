using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using ResearchGateway.Api.Auth;
using ResearchGateway.Api.Data;

namespace ResearchGateway.Api.Jobs;

/// <summary>Job rules shared by the REST controllers and the hub: who sees what, creating, cancelling.</summary>
public sealed class JobService(GatewayDbContext db, JobQueue queue, JobNotifier notifier, TimeProvider clock)
{
    /// <summary>Jobs the caller may see: their own, or every job when an admin asks for all.</summary>
    public IQueryable<ResearchJob> Query(ClaimsPrincipal user, bool all)
    {
        if (all && user.IsAdmin())
            return db.Jobs;
        var uid = user.GetUserId();
        return db.Jobs.Where(j => j.OwnerId == uid);
    }

    /// <summary>Null when the job does not exist or belongs to someone else (the caller cannot tell which).</summary>
    public Task<ResearchJob?> FindVisibleAsync(Guid id, ClaimsPrincipal user, CancellationToken ct)
    {
        var admin = user.IsAdmin();
        var uid = user.GetUserId();
        return db.Jobs.Include(j => j.Owner).FirstOrDefaultAsync(j => j.Id == id && (admin || j.OwnerId == uid), ct);
    }

    public async Task<ResearchJob> CreateAsync(Guid ownerId, string name, string domain, Guid? retryOf, CancellationToken ct)
    {
        var job = new ResearchJob
        {
            Id = Guid.NewGuid(),
            OwnerId = ownerId,
            AppName = name,
            Domain = domain,
            Status = JobStatus.Queued,
            RetryOfJobId = retryOf,
            CreatedAt = clock.GetUtcNow().UtcDateTime,
        };
        db.Jobs.Add(job);
        await db.SaveChangesAsync(ct);
        await db.Entry(job).Reference(j => j.Owner).LoadAsync(ct);
        queue.Enqueue(job.Id);
        await notifier.StatusChangedAsync(job);
        return job;
    }

    /// <summary>Cancels a job that is still queued. False once the runner has claimed it: the engine cannot cancel a run.</summary>
    public async Task<bool> TryCancelAsync(ResearchJob job, string by, CancellationToken ct)
    {
        DateTime? now = clock.GetUtcNow().UtcDateTime;
        var changed = await db.Jobs
            .Where(j => j.Id == job.Id && j.Status == JobStatus.Queued)
            .ExecuteUpdateAsync(s => s
                .SetProperty(j => j.Status, JobStatus.Cancelled)
                .SetProperty(j => j.CompletedAt, now)
                .SetProperty(j => j.Error, $"cancelled by {by} before it was sent to the engine"), ct);
        await db.Entry(job).ReloadAsync(ct);
        if (changed == 0)
            return false;
        await notifier.StatusChangedAsync(job);
        return true;
    }
}
