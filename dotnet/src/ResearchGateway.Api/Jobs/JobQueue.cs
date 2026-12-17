using System.Threading.Channels;

namespace ResearchGateway.Api.Jobs;

/// <summary>In-process hand-off from the API to <see cref="JobRunner"/>. The database is the source of truth:
/// on startup the runner re-enqueues every job that is not finished.</summary>
public sealed class JobQueue
{
    private readonly Channel<Guid> _channel = Channel.CreateUnbounded<Guid>(new UnboundedChannelOptions { SingleReader = true });

    public void Enqueue(Guid jobId) => _channel.Writer.TryWrite(jobId);

    public ChannelReader<Guid> Reader => _channel.Reader;
}
