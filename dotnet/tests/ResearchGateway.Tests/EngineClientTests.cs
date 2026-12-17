using System.Net;
using System.Text;
using Microsoft.Extensions.Logging.Abstractions;
using ResearchGateway.Api.Engine;
using ResearchGateway.Api.Jobs;
using ResearchGateway.Api.Options;

namespace ResearchGateway.Tests;

public sealed class EngineClientTests
{
    private sealed class StubHandler(Func<HttpRequestMessage, HttpResponseMessage> respond) : HttpMessageHandler
    {
        public List<HttpRequestMessage> Requests { get; } = [];

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Requests.Add(request);
            return Task.FromResult(respond(request));
        }
    }

    private static (FastApiResearchEngine Engine, StubHandler Handler) Engine(HttpStatusCode code, string body, string contentType = "application/json")
    {
        var handler = new StubHandler(_ => new HttpResponseMessage(code) { Content = new StringContent(body, Encoding.UTF8, contentType) });
        var http = new HttpClient(handler) { BaseAddress = new Uri("http://engine.test/") };
        var options = Microsoft.Extensions.Options.Options.Create(new EngineOptions { ApiKey = "secret-key" });
        return (new FastApiResearchEngine(http, options, NullLogger<FastApiResearchEngine>.Instance), handler);
    }

    [Fact]
    public async Task Start_posts_the_job_with_the_api_key_and_reads_the_run_id()
    {
        var (engine, handler) = Engine(HttpStatusCode.Accepted, """{"id": 42, "app_id": 7, "status": "queued", "pass_name": "live"}""");
        var run = await engine.StartAsync("Linear", "linear.app", CancellationToken.None);

        Assert.Equal(new EngineRun(42, "queued"), run);
        var req = Assert.Single(handler.Requests);
        Assert.Equal(HttpMethod.Post, req.Method);
        Assert.Equal("http://engine.test/research", req.RequestUri!.ToString());
        Assert.Equal("secret-key", req.Headers.GetValues("X-API-Key").Single());
    }

    [Theory]
    [InlineData(HttpStatusCode.UnprocessableEntity, """{"detail": [{"loc": ["body", "domain"], "msg": "Value error, domain must be a public hostname"}]}""", "domain must be a public hostname", false)]
    [InlineData(HttpStatusCode.UnprocessableEntity, """{"detail": "domain does not resolve: nope.example"}""", "domain does not resolve", false)]
    [InlineData(HttpStatusCode.Unauthorized, """{"detail": "missing or wrong X-API-Key"}""", "Engine:ApiKey", false)]
    [InlineData(HttpStatusCode.TooManyRequests, """{"detail": "too many research runs"}""", "rate-limiting", false)]
    [InlineData(HttpStatusCode.ServiceUnavailable, "upstream down", "upstream down", true)]
    public async Task Start_turns_engine_errors_into_readable_reasons(HttpStatusCode code, string body, string expected, bool transient)
    {
        var (engine, _) = Engine(code, body);
        var e = await Assert.ThrowsAsync<ResearchEngineException>(() => engine.StartAsync("Linear", "linear.app", CancellationToken.None));
        Assert.Contains(expected, e.Message);
        Assert.Equal(transient, e.Transient);
        Assert.Equal((int)code, e.StatusCode);
    }

    [Fact]
    public async Task Stream_parses_the_engines_server_sent_events()
    {
        // the exact framing backend/main.py writes, including the retry hint and a keep-alive comment
        const string sse = "retry: 2000\n\n" +
                           "id: 1\nevent: stage\ndata: {\"seq\": 1, \"stage\": \"input\", \"status\": \"completed\", \"message\": \"Linear (linear.app)\", \"data\": {\"name\": \"Linear\"}, \"at\": \"2026-12-17 10:00:00.250000+00:00\"}\n\n" +
                           ": keep-alive\n\n" +
                           "event: run\ndata: {\"id\": 42, \"status\": \"running\", \"error\": null}\n\n" +
                           "id: 2\nevent: stage\ndata: not json\n\n" +
                           "event: run\ndata: {\"id\": 42, \"status\": \"failed\", \"error\": \"RuntimeError: boom\"}\n\n";
        var (engine, handler) = Engine(HttpStatusCode.OK, sse, "text/event-stream");

        var messages = new List<EngineMessage>();
        await foreach (var m in engine.StreamAsync(42, 0, CancellationToken.None))
            messages.Add(m);

        Assert.Equal("http://engine.test/runs/42/stream?after=0", handler.Requests.Single().RequestUri!.ToString());
        Assert.Equal(3, messages.Count); // the malformed event is skipped, not fatal
        var stage = Assert.IsType<EngineStageEvent>(messages[0]);
        Assert.Equal((1, "input", "completed", "Linear (linear.app)"), (stage.Seq, stage.Stage, stage.Status, stage.Message));
        Assert.Equal("""{"name": "Linear"}""", stage.DataJson);
        Assert.Equal(new DateTime(2026, 12, 17, 10, 0, 0, 250, DateTimeKind.Utc), stage.At);
        Assert.Equal(DateTimeKind.Utc, stage.At!.Value.Kind);
        Assert.Equal(new EngineRunUpdate("running", null), messages[1]);
        Assert.Equal(new EngineRunUpdate("failed", "RuntimeError: boom"), messages[2]);
    }

    [Fact]
    public async Task Stream_of_an_unknown_run_is_a_permanent_error()
    {
        var (engine, _) = Engine(HttpStatusCode.NotFound, """{"detail": "no such run"}""");
        var e = await Assert.ThrowsAsync<ResearchEngineException>(async () =>
        {
            await foreach (var _ in engine.StreamAsync(9, 0, CancellationToken.None)) { }
        });
        Assert.False(e.Transient);
    }

    [Fact]
    public void Sse_parser_joins_multi_line_data_and_ignores_unknown_fields()
    {
        var p = new SseParser();
        Assert.Null(p.Feed("event: stage"));
        Assert.Null(p.Feed("data: line one"));
        Assert.Null(p.Feed("data:line two"));
        Assert.Null(p.Feed("unknown: x"));
        Assert.Null(p.Feed("id: 7"));
        Assert.Equal(new SseFrame("stage", "line one\nline two", "7"), p.Feed(""));
        Assert.Null(p.Feed("")); // a blank line with nothing pending is not a frame
    }

    [Theory]
    [InlineData("linear.app", "linear.app")]
    [InlineData("https://www.Linear.app/docs/?ref=x#top", "linear.app/docs")]
    [InlineData("  developers.notion.com ", "developers.notion.com")]
    public void Domains_are_normalised_like_the_engine_does(string raw, string expected)
    {
        Assert.True(JobInputs.TryNormalizeDomain(raw, out var domain, out var error), error);
        Assert.Equal(expected, domain);
    }

    [Theory]
    [InlineData("localhost")]
    [InlineData("127.0.0.1")]
    [InlineData("[::1]")]
    [InlineData("intranet.corp")]
    [InlineData("nodot")]
    [InlineData("-bad.com")]
    [InlineData("linear.app/do<cs")]
    [InlineData("linear.app/do cs")]
    public void Non_public_or_malformed_domains_are_refused(string raw) =>
        Assert.False(JobInputs.TryNormalizeDomain(raw, out _, out _));
}
