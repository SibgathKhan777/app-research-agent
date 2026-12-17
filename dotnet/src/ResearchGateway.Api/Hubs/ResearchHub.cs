using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using ResearchGateway.Api.Auth;
using ResearchGateway.Api.Contracts;
using ResearchGateway.Api.Jobs;

namespace ResearchGateway.Api.Hubs;

/// <summary>Server-to-client messages. Each goes to one audience only, so no client receives the same message twice.</summary>
public interface IResearchClient
{
    /// <summary>To connections subscribed to the job: every stage event and every status change.</summary>
    Task JobProgress(JobProgressMessage message);

    /// <summary>To all of the owner's connections: any status change of any of their jobs (drives history lists).</summary>
    Task JobStatusChanged(JobDto job);

    /// <summary>To all of the owner's connections: the run finished, done or failed.</summary>
    Task ResearchCompleted(ResearchCompletedNotification notification);
}

public static class HubGroups
{
    public static string User(Guid userId) => $"user:{userId}";
    public static string Job(Guid jobId) => $"job:{jobId}";
}

/// <summary>
/// /hubs/research. Browsers pass the JWT as ?access_token=...; other clients may use the Authorization header.
/// Every connection joins its user's group. SubscribeToJob adds live stage progress for one job (owner or admin)
/// and returns the job as it is now: fetch GET /api/research/jobs/{id}/events?after=0 for what came before, then
/// apply live events with a higher seq.
/// </summary>
[Authorize]
public sealed class ResearchHub(JobService jobs) : Hub<IResearchClient>
{
    public override async Task OnConnectedAsync()
    {
        await Groups.AddToGroupAsync(Context.ConnectionId, HubGroups.User(Context.User!.GetUserId()));
        await base.OnConnectedAsync();
    }

    public async Task<JobDto> SubscribeToJob(Guid jobId)
    {
        var job = await jobs.FindVisibleAsync(jobId, Context.User!, Context.ConnectionAborted)
                  ?? throw new HubException("job not found");
        await Groups.AddToGroupAsync(Context.ConnectionId, HubGroups.Job(jobId));
        return JobDto.From(job);
    }

    public Task UnsubscribeFromJob(Guid jobId) =>
        Groups.RemoveFromGroupAsync(Context.ConnectionId, HubGroups.Job(jobId));
}
