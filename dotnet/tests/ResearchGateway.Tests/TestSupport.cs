using System.Collections.Concurrent;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Runtime.CompilerServices;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading.Channels;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ResearchGateway.Api.Contracts;
using ResearchGateway.Api.Engine;

namespace ResearchGateway.Tests;

/// <summary>The real gateway on an in-memory server with its own SQLite file and a scripted research engine.</summary>
public sealed class GatewayFactory(int maxConcurrentJobs = 4, int maxReconnects = 3, string? dbPath = null, bool keepDb = false)
    : WebApplicationFactory<Program>
{
    public const string AdminEmail = "admin@example.com";
    public FakeResearchEngine Engine { get; } = new();
    private readonly string _dbPath = dbPath ?? NewDbPath();

    public static string NewDbPath() => Path.Combine(Path.GetTempPath(), $"gateway-test-{Guid.NewGuid():N}.db");

    public static void DeleteDb(string path)
    {
        SqliteConnection.ClearAllPools();
        foreach (var f in new[] { path, path + "-wal", path + "-shm" })
            try { File.Delete(f); } catch (IOException) { }
    }

    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { Converters = { new JsonStringEnumConverter() } };

    protected override void ConfigureWebHost(IWebHostBuilder b)
    {
        b.UseEnvironment("Testing");
        b.UseSetting("ConnectionStrings:Gateway", $"Data Source={_dbPath}");
        b.UseSetting("Jwt:SigningKey", "test-only-signing-key-0123456789-abcdefghijklmnop");
        b.UseSetting("Auth:AdminEmails:0", AdminEmail);
        b.UseSetting("Auth:AttemptsPerMinute", "1000");
        b.UseSetting("Jobs:MaxConcurrentJobs", maxConcurrentJobs.ToString());
        b.UseSetting("Jobs:CreateLimitPerWindow", "1000");
        b.UseSetting("Engine:ReconnectDelayMs", "20");
        b.UseSetting("Engine:SubmitRetryDelayMs", "10");
        b.UseSetting("Engine:MaxReconnects", maxReconnects.ToString());
        b.ConfigureServices(s =>
        {
            s.RemoveAll<IResearchEngine>();
            s.AddSingleton<IResearchEngine>(Engine);
        });
    }

    public async Task<(HttpClient Client, AuthResponse Auth)> SignUpAsync(string email, string password = "correct-horse-battery")
    {
        var client = CreateClient();
        var res = await client.PostAsJsonAsync("/api/auth/register", new { email, password }, Json);
        res.EnsureSuccessStatusCode();
        var auth = (await res.Content.ReadFromJsonAsync<AuthResponse>(Json))!;
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", auth.Token);
        return (client, auth);
    }

    public async Task<HubConnection> ConnectHubAsync(string token)
    {
        var conn = new HubConnectionBuilder()
            .WithUrl(new Uri(Server.BaseAddress, "hubs/research"), o =>
            {
                o.Transports = HttpTransportType.LongPolling;
                o.HttpMessageHandlerFactory = _ => Server.CreateHandler();
                o.AccessTokenProvider = () => Task.FromResult<string?>(token);
            })
            .AddJsonProtocol(o => o.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter()))
            .Build();
        await conn.StartAsync();
        return conn;
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (keepDb)
            SqliteConnection.ClearAllPools();
        else
            DeleteDb(_dbPath);
    }
}

/// <summary>A research engine whose runs the test drives event by event.</summary>
public sealed class FakeResearchEngine : IResearchEngine
{
    private int _nextId;
    private readonly Channel<FakeRun> _started = Channel.CreateUnbounded<FakeRun>();
    public ConcurrentDictionary<int, FakeRun> Runs { get; } = new();

    /// <summary>Return an exception to make StartAsync throw it.</summary>
    public Func<string, string, Exception?> Reject { get; set; } = (_, _) => null;

    public Task<EngineRun> StartAsync(string name, string domain, CancellationToken ct)
    {
        if (Reject(name, domain) is { } error)
            throw error;
        var run = new FakeRun(Interlocked.Increment(ref _nextId), name, domain);
        Runs[run.Id] = run;
        _started.Writer.TryWrite(run);
        return Task.FromResult(new EngineRun(run.Id, "queued"));
    }

    public async Task<FakeRun> NextStartedAsync()
    {
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        return await _started.Reader.ReadAsync(cts.Token);
    }

    public async IAsyncEnumerable<EngineMessage> StreamAsync(int runId, int afterSeq, [EnumeratorCancellation] CancellationToken ct)
    {
        var run = Runs[runId];
        run.StreamCalls.Enqueue(afterSeq);
        await foreach (var m in run.Messages.Reader.ReadAllAsync(ct))
        {
            if (m is null)
                yield break; // a dropped connection
            yield return m;
        }
    }

    public Task<bool> IsHealthyAsync(CancellationToken ct) => Task.FromResult(true);
}

public sealed class FakeRun(int id, string name, string domain)
{
    public int Id { get; } = id;
    public string Name { get; } = name;
    public string Domain { get; } = domain;
    public Channel<EngineMessage?> Messages { get; } = Channel.CreateUnbounded<EngineMessage?>();
    public ConcurrentQueue<int> StreamCalls { get; } = new();

    public void Stage(int seq, string stage, string status, string message = "") =>
        Messages.Writer.TryWrite(new EngineStageEvent(seq, stage, status, message, null, DateTime.UtcNow));

    public void Status(string status, string? error = null) => Messages.Writer.TryWrite(new EngineRunUpdate(status, error));

    public void DropConnection() => Messages.Writer.TryWrite(null);
}

public static class Wait
{
    public static async Task UntilAsync(Func<Task<bool>> condition, string what, int timeoutMs = 10_000)
    {
        var deadline = DateTime.UtcNow.AddMilliseconds(timeoutMs);
        while (DateTime.UtcNow < deadline)
        {
            if (await condition())
                return;
            await Task.Delay(25);
        }
        throw new TimeoutException($"timed out waiting for {what}");
    }

    public static async Task<T> ForAsync<T>(Task<T> task, int timeoutMs = 10_000) =>
        await task.WaitAsync(TimeSpan.FromMilliseconds(timeoutMs));
}

public static class HttpExtensions
{
    public static async Task<T> GetJsonAsync<T>(this HttpClient client, string url) =>
        (await client.GetFromJsonAsync<T>(url, GatewayFactory.Json))!;

    public static async Task<JobDto> CreateJobAsync(this HttpClient client, string name = "Linear", string domain = "linear.app")
    {
        var res = await client.PostAsJsonAsync("/api/research/jobs", new { name, domain }, GatewayFactory.Json);
        Assert.Equal(System.Net.HttpStatusCode.Accepted, res.StatusCode);
        return (await res.Content.ReadFromJsonAsync<JobDto>(GatewayFactory.Json))!;
    }
}
