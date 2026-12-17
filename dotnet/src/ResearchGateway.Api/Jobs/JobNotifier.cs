using Microsoft.AspNetCore.SignalR;
using ResearchGateway.Api.Contracts;
using ResearchGateway.Api.Data;
using ResearchGateway.Api.Hubs;

namespace ResearchGateway.Api.Jobs;

/// <summary>Pushes job changes to SignalR clients. A failed push is logged and never fails the job.</summary>
public sealed class JobNotifier(IHubContext<ResearchHub, IResearchClient> hub, TimeProvider clock, ILogger<JobNotifier> log)
{
    public Task StatusChangedAsync(ResearchJob job) => Safe(() => Task.WhenAll(
        hub.Clients.Group(HubGroups.User(job.OwnerId)).JobStatusChanged(JobDto.From(job)),
        hub.Clients.Group(HubGroups.Job(job.Id)).JobProgress(JobProgressMessage.ForStatus(job, clock.GetUtcNow().UtcDateTime))), job);

    public Task StageAsync(ResearchJob job, JobEvent ev) => Safe(() =>
        hub.Clients.Group(HubGroups.Job(job.Id)).JobProgress(JobProgressMessage.ForStage(job, ev)), job);

    public Task CompletedAsync(ResearchJob job) => Safe(() =>
        hub.Clients.Group(HubGroups.User(job.OwnerId)).ResearchCompleted(new ResearchCompletedNotification(
            job.Id, job.AppName, job.Domain, job.Status, job.Error, job.EngineRunId,
            job.CompletedAt ?? clock.GetUtcNow().UtcDateTime, JobDto.Duration(job))), job);

    private async Task Safe(Func<Task> send, ResearchJob job)
    {
        try
        {
            await send();
        }
        catch (Exception e)
        {
            log.LogWarning(e, "could not push an update for job {JobId}", job.Id);
        }
    }
}
