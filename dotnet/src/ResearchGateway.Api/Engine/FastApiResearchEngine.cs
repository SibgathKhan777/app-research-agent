using System.Net;
using System.Net.Http.Json;
using System.Runtime.CompilerServices;
using System.Text.Json;
using Microsoft.Extensions.Options;
using ResearchGateway.Api.Options;

namespace ResearchGateway.Api.Engine;

/// <summary>Talks to the FastAPI research engine: POST /research, GET /runs/{id}/stream (SSE), GET /health.</summary>
public sealed class FastApiResearchEngine(HttpClient http, IOptions<EngineOptions> options, ILogger<FastApiResearchEngine> log)
    : IResearchEngine
{
    private readonly EngineOptions _o = options.Value;

    public async Task<EngineRun> StartAsync(string name, string domain, CancellationToken ct)
    {
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        cts.CancelAfter(TimeSpan.FromSeconds(_o.SubmitTimeoutSeconds));
        using var req = new HttpRequestMessage(HttpMethod.Post, "research") { Content = JsonContent.Create(new { name, domain }) };
        AddKey(req);

        HttpResponseMessage res;
        try
        {
            res = await http.SendAsync(req, cts.Token);
        }
        catch (HttpRequestException e)
        {
            throw new ResearchEngineException("the research engine could not be reached", null, true, e);
        }
        catch (OperationCanceledException e) when (!ct.IsCancellationRequested)
        {
            throw new ResearchEngineException("the research engine did not answer in time", null, true, e);
        }

        using (res)
        {
            var status = (int)res.StatusCode;
            if (res.IsSuccessStatusCode)
            {
                using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync(cts.Token));
                if (!doc.RootElement.TryGetProperty("id", out var id) || id.ValueKind != JsonValueKind.Number)
                    throw new ResearchEngineException("the research engine accepted the job but returned no run id", status, false);
                return new EngineRun(id.GetInt32(), Str(doc.RootElement, "status") ?? "queued");
            }

            var detail = await ReadDetailAsync(res, cts.Token);
            var message = res.StatusCode switch
            {
                HttpStatusCode.Unauthorized => "the research engine refused the gateway's API key (check Engine:ApiKey)",
                HttpStatusCode.TooManyRequests => $"the research engine is rate-limiting new runs: {detail}",
                HttpStatusCode.Conflict => $"the research engine already has a run in progress for this app: {detail}",
                _ => $"the research engine rejected the job ({status}): {detail}",
            };
            throw new ResearchEngineException(message, status, status >= 500 || status == 408);
        }
    }

    public async IAsyncEnumerable<EngineMessage> StreamAsync(int runId, int afterSeq,
        [EnumeratorCancellation] CancellationToken ct)
    {
        using var req = new HttpRequestMessage(HttpMethod.Get, $"runs/{runId}/stream?after={afterSeq}");
        req.Headers.Accept.ParseAdd("text/event-stream");

        HttpResponseMessage res;
        try
        {
            res = await http.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, ct);
        }
        catch (HttpRequestException e)
        {
            throw new ResearchEngineException("the research engine could not be reached", null, true, e);
        }

        using (res)
        {
            if (res.StatusCode == HttpStatusCode.NotFound)
                throw new ResearchEngineException($"the research engine has no run {runId}", 404, false);
            if (!res.IsSuccessStatusCode)
            {
                var code = (int)res.StatusCode;
                throw new ResearchEngineException($"the research engine refused the event stream ({code})", code, code >= 500);
            }

            await using var body = await res.Content.ReadAsStreamAsync(ct);
            using var reader = new StreamReader(body);
            var parser = new SseParser();
            while (true)
            {
                var line = await ReadLineAsync(reader, ct);
                if (line is null)
                    yield break; // the engine closed the stream
                var frame = parser.Feed(line);
                if (frame is null)
                    continue;
                var message = Translate(frame, runId);
                if (message is not null)
                    yield return message;
            }
        }
    }

    public async Task<bool> IsHealthyAsync(CancellationToken ct)
    {
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        cts.CancelAfter(TimeSpan.FromSeconds(5));
        try
        {
            using var res = await http.GetAsync("health", cts.Token);
            return res.IsSuccessStatusCode;
        }
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException)
        {
            return false;
        }
    }

    private async Task<string?> ReadLineAsync(StreamReader reader, CancellationToken ct)
    {
        using var idle = CancellationTokenSource.CreateLinkedTokenSource(ct);
        idle.CancelAfter(TimeSpan.FromSeconds(_o.StreamIdleTimeoutSeconds));
        try
        {
            return await reader.ReadLineAsync(idle.Token);
        }
        catch (OperationCanceledException e) when (!ct.IsCancellationRequested)
        {
            throw new ResearchEngineException("the event stream went quiet", null, true, e);
        }
        catch (Exception e) when (e is IOException or HttpRequestException)
        {
            throw new ResearchEngineException("the event stream was interrupted", null, true, e);
        }
    }

    private EngineMessage? Translate(SseFrame frame, int runId)
    {
        try
        {
            using var doc = JsonDocument.Parse(frame.Data);
            var root = doc.RootElement;
            switch (frame.Event)
            {
                case "stage":
                    var data = root.TryGetProperty("data", out var d) && d.ValueKind is not JsonValueKind.Null ? d.GetRawText() : null;
                    DateTime? at = DateTime.TryParse(Str(root, "at"), null,
                        System.Globalization.DateTimeStyles.AdjustToUniversal | System.Globalization.DateTimeStyles.AssumeUniversal,
                        out var parsed) ? parsed : null;
                    return new EngineStageEvent(root.GetProperty("seq").GetInt32(), Str(root, "stage") ?? "unknown",
                        Str(root, "status") ?? "info", Str(root, "message") ?? "", data, at);
                case "run":
                    return new EngineRunUpdate(Str(root, "status") ?? "", Str(root, "error"));
                default:
                    return null;
            }
        }
        catch (Exception e) when (e is JsonException or KeyNotFoundException or InvalidOperationException or FormatException)
        {
            log.LogWarning(e, "skipping a malformed {Event} event from run {RunId}", frame.Event, runId);
            return null;
        }
    }

    private void AddKey(HttpRequestMessage req)
    {
        if (!string.IsNullOrEmpty(_o.ApiKey))
            req.Headers.Add("X-API-Key", _o.ApiKey);
    }

    private static string? Str(JsonElement e, string name) =>
        e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    /// <summary>FastAPI errors: {"detail": "text"} or, for validation, {"detail": [{"loc": [...], "msg": "..."}]}.</summary>
    internal static async Task<string> ReadDetailAsync(HttpResponseMessage res, CancellationToken ct)
    {
        var text = await res.Content.ReadAsStringAsync(ct);
        try
        {
            using var doc = JsonDocument.Parse(text);
            if (doc.RootElement.ValueKind == JsonValueKind.Object && doc.RootElement.TryGetProperty("detail", out var detail))
            {
                if (detail.ValueKind == JsonValueKind.String)
                    return detail.GetString()!;
                if (detail.ValueKind == JsonValueKind.Array)
                    return string.Join("; ", detail.EnumerateArray()
                        .Select(i => i.ValueKind == JsonValueKind.Object && i.TryGetProperty("msg", out var m) ? m.GetString() : i.ToString())
                        .Where(s => !string.IsNullOrEmpty(s)));
            }
        }
        catch (JsonException)
        {
        }
        return text.Length > 300 ? text[..300] : text;
    }
}

public sealed class EngineHealthCheck(IResearchEngine engine) : Microsoft.Extensions.Diagnostics.HealthChecks.IHealthCheck
{
    public async Task<Microsoft.Extensions.Diagnostics.HealthChecks.HealthCheckResult> CheckHealthAsync(
        Microsoft.Extensions.Diagnostics.HealthChecks.HealthCheckContext context, CancellationToken ct = default) =>
        await engine.IsHealthyAsync(ct)
            ? Microsoft.Extensions.Diagnostics.HealthChecks.HealthCheckResult.Healthy("research engine reachable")
            : Microsoft.Extensions.Diagnostics.HealthChecks.HealthCheckResult.Unhealthy("research engine unreachable");
}
