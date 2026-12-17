namespace ResearchGateway.Api.Data;

public static class Roles
{
    public const string Admin = "Admin";
    public const string Researcher = "Researcher";
    public static readonly string[] All = [Admin, Researcher];
}

public sealed class User
{
    public Guid Id { get; set; }
    /// <summary>Stored lower-cased and trimmed; unique.</summary>
    public string Email { get; set; } = "";
    public string DisplayName { get; set; } = "";
    public string PasswordHash { get; set; } = "";
    public string Role { get; set; } = Roles.Researcher;
    public DateTime CreatedAt { get; set; }
}

/// <summary>
/// Queued -> Submitting -> Running -> Completed | Failed. Cancelled is only reachable from Queued:
/// the engine has no cancel endpoint, so a run it has accepted is never reported as cancelled.
/// </summary>
public enum JobStatus { Queued, Submitting, Running, Completed, Failed, Cancelled }

public static class JobStatusExtensions
{
    public static bool IsTerminal(this JobStatus s) => s is JobStatus.Completed or JobStatus.Failed or JobStatus.Cancelled;
}

public sealed class ResearchJob
{
    public Guid Id { get; set; }
    public Guid OwnerId { get; set; }
    public User? Owner { get; set; }
    public string AppName { get; set; } = "";
    /// <summary>Normalised the same way as the engine: bare public hostname, optional path.</summary>
    public string Domain { get; set; } = "";
    public JobStatus Status { get; set; }
    /// <summary>The engine's run id, once it accepted the job.</summary>
    public int? EngineRunId { get; set; }
    public string? CurrentStage { get; set; }
    /// <summary>Share of pipeline stages that finished (completed, skipped or failed); 100 only when the run is done.</summary>
    public int Percent { get; set; }
    /// <summary>Highest engine event sequence stored; the stream resumes after it.</summary>
    public int LastEventSeq { get; set; }
    public string? Error { get; set; }
    public Guid? RetryOfJobId { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? StartedAt { get; set; }
    public DateTime? CompletedAt { get; set; }
    public List<JobEvent> Events { get; set; } = [];
}

/// <summary>One stage event relayed from the engine, kept so history survives the engine's own retention.</summary>
public sealed class JobEvent
{
    public long Id { get; set; }
    public Guid JobId { get; set; }
    public int Seq { get; set; }
    public string Stage { get; set; } = "";
    public string Status { get; set; } = "";
    public string Message { get; set; } = "";
    public string? DataJson { get; set; }
    public DateTime At { get; set; }
}
