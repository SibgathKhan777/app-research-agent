using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using ResearchGateway.Api.Data;
using ResearchGateway.Api.Jobs;

namespace ResearchGateway.Api.Contracts;

public sealed record RegisterRequest(
    [Required, EmailAddress, MaxLength(254)] string Email,
    [Required, MinLength(8), MaxLength(128)] string Password,
    [MaxLength(100)] string? DisplayName);

public sealed record LoginRequest([Required] string Email, [Required] string Password);

public sealed record UserDto(Guid Id, string Email, string DisplayName, string Role, DateTime CreatedAt)
{
    public static UserDto From(User u) => new(u.Id, u.Email, u.DisplayName, u.Role, u.CreatedAt);
}

public sealed record AuthResponse(string Token, DateTime ExpiresAt, UserDto User);

public sealed record AdminUserDto(Guid Id, string Email, string DisplayName, string Role, DateTime CreatedAt, int JobCount);

public sealed record SetRoleRequest([Required] string Role);

public sealed record CreateJobRequest([Required] string Name, [Required] string Domain);

public sealed class JobQuery
{
    public JobStatus? Status { get; set; }
    /// <summary>Substring of the app name or domain.</summary>
    public string? Q { get; set; }
    /// <summary>"mine" (default) or "all" (admins only).</summary>
    public string? Scope { get; set; }
    public DateTime? From { get; set; }
    public DateTime? To { get; set; }
    [Range(1, int.MaxValue)] public int Page { get; set; } = 1;
    [Range(1, 100)] public int PageSize { get; set; } = 20;
}

public sealed record JobDto(
    Guid Id, string AppName, string Domain, JobStatus Status, int Percent, string? CurrentStage,
    string? CurrentStageLabel, int LastEventSeq, int? EngineRunId, string? Error, Guid? RetryOfJobId,
    Guid OwnerId, string? OwnerEmail, DateTime CreatedAt, DateTime? StartedAt, DateTime? CompletedAt,
    double? DurationSeconds)
{
    public static JobDto From(ResearchJob j) => new(
        j.Id, j.AppName, j.Domain, j.Status, j.Percent, j.CurrentStage,
        j.CurrentStage is null ? null : Stages.Label(j.CurrentStage), j.LastEventSeq, j.EngineRunId, j.Error,
        j.RetryOfJobId, j.OwnerId, j.Owner?.Email, j.CreatedAt, j.StartedAt, j.CompletedAt, Duration(j));

    internal static double? Duration(ResearchJob j) =>
        j.StartedAt is { } s && j.CompletedAt is { } c ? Math.Round((c - s).TotalSeconds, 1) : null;
}

public sealed record JobPage(int Total, int Page, int PageSize, IReadOnlyList<JobDto> Items);

public sealed record JobEventDto(int Seq, string Stage, string StageLabel, string Status, string Message, JsonElement? Data, DateTime At)
{
    public static JobEventDto From(JobEvent e) => new(e.Seq, e.Stage, Stages.Label(e.Stage), e.Status, e.Message,
        e.DataJson is null ? null : JsonDocument.Parse(e.DataJson).RootElement.Clone(), e.At);
}

public sealed record JobEventsDto(JobDto Job, IReadOnlyList<JobEventDto> Events);

public sealed record StageDto(string Key, string Label);

public sealed record JobStatsDto(int Total, IReadOnlyDictionary<string, int> ByStatus, double? AverageDurationSeconds, DateTime? LastJobAt);

/// <summary>SignalR, to watchers of one job: a stage event ("stage") or a change of the job's status ("status").</summary>
public sealed record JobProgressMessage(
    Guid JobId, string Kind, int? Seq, string? Stage, string? StageLabel, string? StageStatus, string? Message,
    int Percent, JobStatus JobStatus, DateTime At)
{
    public static JobProgressMessage ForStage(ResearchJob j, JobEvent e) =>
        new(j.Id, "stage", e.Seq, e.Stage, Stages.Label(e.Stage), e.Status, e.Message, j.Percent, j.Status, e.At);

    public static JobProgressMessage ForStatus(ResearchJob j, DateTime at) =>
        new(j.Id, "status", null, null, null, null, j.Error, j.Percent, j.Status, at);
}

/// <summary>SignalR, to the job's owner: the run finished, successfully or not.</summary>
public sealed record ResearchCompletedNotification(
    Guid JobId, string AppName, string Domain, JobStatus Status, string? Error, int? EngineRunId,
    DateTime CompletedAt, double? DurationSeconds);
