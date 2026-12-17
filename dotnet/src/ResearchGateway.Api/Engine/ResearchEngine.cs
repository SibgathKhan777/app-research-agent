namespace ResearchGateway.Api.Engine;

/// <summary>The research pipeline the gateway drives. In production this is the Python service (backend/main.py).</summary>
public interface IResearchEngine
{
    /// <summary>POST /research. Throws <see cref="ResearchEngineException"/> when the engine refuses or cannot be reached.</summary>
    Task<EngineRun> StartAsync(string name, string domain, CancellationToken ct);

    /// <summary>
    /// GET /runs/{id}/stream from the event after <paramref name="afterSeq"/>. Ends when the engine closes the stream,
    /// which it does once the run is done or failed; an end without a final <see cref="EngineRunUpdate"/> is a dropped connection.
    /// </summary>
    IAsyncEnumerable<EngineMessage> StreamAsync(int runId, int afterSeq, CancellationToken ct);

    Task<bool> IsHealthyAsync(CancellationToken ct);
}

public sealed record EngineRun(int Id, string Status);

public abstract record EngineMessage;

/// <summary>A pipeline stage event, exactly as the engine stored it.</summary>
public sealed record EngineStageEvent(int Seq, string Stage, string Status, string Message, string? DataJson, DateTime? At) : EngineMessage;

/// <summary>The run's own status changed: queued, running, done or failed.</summary>
public sealed record EngineRunUpdate(string Status, string? Error) : EngineMessage;

public sealed class ResearchEngineException(string message, int? statusCode, bool transient, Exception? inner = null)
    : Exception(message, inner)
{
    public int? StatusCode { get; } = statusCode;
    /// <summary>True when trying again later may succeed (network failure, 5xx, idle stream).</summary>
    public bool Transient { get; } = transient;
}
