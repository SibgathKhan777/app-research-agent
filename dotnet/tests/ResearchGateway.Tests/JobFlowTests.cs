using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using ResearchGateway.Api.Contracts;
using ResearchGateway.Api.Data;
using ResearchGateway.Api.Engine;

namespace ResearchGateway.Tests;

public sealed class JobFlowTests
{
    [Fact]
    public async Task A_job_runs_end_to_end_with_live_progress_over_signalr()
    {
        using var f = new GatewayFactory();
        var (client, auth) = await f.SignUpAsync("ada@example.com");
        await using var hub = await f.ConnectHubAsync(auth.Token);

        var progress = new ConcurrentQueue<JobProgressMessage>();
        var statuses = new ConcurrentQueue<JobStatus>();
        var completed = new TaskCompletionSource<ResearchCompletedNotification>(TaskCreationOptions.RunContinuationsAsynchronously);
        hub.On<JobProgressMessage>("JobProgress", progress.Enqueue);
        hub.On<JobDto>("JobStatusChanged", j => statuses.Enqueue(j.Status));
        hub.On<ResearchCompletedNotification>("ResearchCompleted", n => completed.TrySetResult(n));

        var job = await client.CreateJobAsync("Linear", "https://www.Linear.app/docs/");
        Assert.Equal(JobStatus.Queued, job.Status);
        Assert.Equal("linear.app/docs", job.Domain);

        var run = await f.Engine.NextStartedAsync();
        Assert.Equal(("Linear", "linear.app/docs"), (run.Name, run.Domain));
        var snapshot = await hub.InvokeAsync<JobDto>("SubscribeToJob", job.Id);
        Assert.Equal(job.Id, snapshot.Id);

        run.Status("running");
        run.Stage(1, "input", "completed", "Linear (linear.app/docs)");
        run.Stage(2, "discovery", "started");
        run.Stage(3, "discovery", "completed");
        await Wait.UntilAsync(async () => (await client.GetJsonAsync<JobDto>($"/api/research/jobs/{job.Id}")).LastEventSeq == 3, "three events");
        var midway = await client.GetJsonAsync<JobDto>($"/api/research/jobs/{job.Id}");
        Assert.Equal(JobStatus.Running, midway.Status);
        Assert.Equal(2 * 100 / 14, midway.Percent);
        Assert.Equal("Application discovery", midway.CurrentStageLabel);

        run.Stage(4, "store", "completed", "stored; 0 claim(s) waiting for review");
        run.Status("done");

        var done = await Wait.ForAsync(completed.Task);
        Assert.Equal(JobStatus.Completed, done.Status);
        Assert.Equal(run.Id, done.EngineRunId);

        var final = await client.GetJsonAsync<JobDto>($"/api/research/jobs/{job.Id}");
        Assert.Equal(JobStatus.Completed, final.Status);
        Assert.Equal(100, final.Percent);
        Assert.NotNull(final.StartedAt);
        Assert.NotNull(final.CompletedAt);

        var events = await client.GetJsonAsync<JobEventsDto>($"/api/research/jobs/{job.Id}/events");
        Assert.Equal([1, 2, 3, 4], events.Events.Select(e => e.Seq));
        Assert.Equal("Final result", events.Events[^1].StageLabel);
        var later = await client.GetJsonAsync<JobEventsDto>($"/api/research/jobs/{job.Id}/events?after=2");
        Assert.Equal([3, 4], later.Events.Select(e => e.Seq));

        await Wait.UntilAsync(() => Task.FromResult(progress.Any(p => p.Kind == "status" && p.JobStatus == JobStatus.Completed)), "final progress");
        Assert.Equal([1, 2, 3, 4], progress.Where(p => p.Kind == "stage").Select(p => p.Seq!.Value));
        Assert.Equal([JobStatus.Queued, JobStatus.Submitting, JobStatus.Running, JobStatus.Completed], statuses);
    }

    [Fact]
    public async Task An_engine_refusal_fails_the_job_with_the_engines_reason()
    {
        using var f = new GatewayFactory();
        f.Engine.Reject = (_, _) => new ResearchEngineException("the research engine rejected the job (422): domain does not resolve: nope.example", 422, false);
        var (client, auth) = await f.SignUpAsync("ada@example.com");
        await using var hub = await f.ConnectHubAsync(auth.Token);
        var completed = new TaskCompletionSource<ResearchCompletedNotification>(TaskCreationOptions.RunContinuationsAsynchronously);
        hub.On<ResearchCompletedNotification>("ResearchCompleted", n => completed.TrySetResult(n));

        var job = await client.CreateJobAsync("Nope", "nope.example");
        var n = await Wait.ForAsync(completed.Task);
        Assert.Equal(JobStatus.Failed, n.Status);
        Assert.Contains("does not resolve", n.Error);

        var stored = await client.GetJsonAsync<JobDto>($"/api/research/jobs/{job.Id}");
        Assert.Equal(JobStatus.Failed, stored.Status);
        Assert.Null(stored.EngineRunId);
    }

    [Fact]
    public async Task Transient_submit_errors_are_retried()
    {
        using var f = new GatewayFactory();
        var attempts = 0;
        f.Engine.Reject = (_, _) => Interlocked.Increment(ref attempts) < 3
            ? new ResearchEngineException("the research engine could not be reached", null, true)
            : null;
        var (client, _) = await f.SignUpAsync("ada@example.com");
        var job = await client.CreateJobAsync();

        var run = await f.Engine.NextStartedAsync();
        Assert.Equal(3, attempts);
        await Wait.UntilAsync(async () => (await client.GetJsonAsync<JobDto>($"/api/research/jobs/{job.Id}")).EngineRunId == run.Id, "run id stored");
    }

    [Fact]
    public async Task A_dropped_stream_resumes_after_the_last_stored_event_without_duplicates()
    {
        using var f = new GatewayFactory();
        var (client, _) = await f.SignUpAsync("ada@example.com");
        var job = await client.CreateJobAsync();
        var run = await f.Engine.NextStartedAsync();

        run.Stage(1, "input", "completed");
        run.Stage(2, "discovery", "started");
        run.DropConnection();
        await Wait.UntilAsync(() => Task.FromResult(run.StreamCalls.Count == 2), "a reconnect");
        run.Stage(2, "discovery", "started"); // replayed by the engine: must not be stored twice
        run.Stage(3, "discovery", "completed");
        run.Status("done");

        await Wait.UntilAsync(async () => (await client.GetJsonAsync<JobDto>($"/api/research/jobs/{job.Id}")).Status == JobStatus.Completed, "completion");
        Assert.Equal([0, 2], run.StreamCalls);
        var events = await client.GetJsonAsync<JobEventsDto>($"/api/research/jobs/{job.Id}/events");
        Assert.Equal([1, 2, 3], events.Events.Select(e => e.Seq));
    }

    [Fact]
    public async Task Losing_the_engine_for_good_fails_the_job_and_says_the_run_may_continue()
    {
        using var f = new GatewayFactory(maxReconnects: 2);
        var (client, _) = await f.SignUpAsync("ada@example.com");
        var job = await client.CreateJobAsync();
        var run = await f.Engine.NextStartedAsync();
        for (var i = 0; i < 4; i++)
            run.DropConnection();

        await Wait.UntilAsync(async () => (await client.GetJsonAsync<JobDto>($"/api/research/jobs/{job.Id}")).Status == JobStatus.Failed, "failure");
        var failed = await client.GetJsonAsync<JobDto>($"/api/research/jobs/{job.Id}");
        Assert.Contains("lost contact", failed.Error);
        Assert.Contains($"engine run {run.Id}", failed.Error);
    }

    [Fact]
    public async Task A_failed_engine_run_fails_the_job()
    {
        using var f = new GatewayFactory();
        var (client, _) = await f.SignUpAsync("ada@example.com");
        var job = await client.CreateJobAsync();
        var run = await f.Engine.NextStartedAsync();
        run.Stage(1, "extraction", "failed", "no extraction key");
        run.Status("failed", "RuntimeError: no extraction key configured");

        await Wait.UntilAsync(async () => (await client.GetJsonAsync<JobDto>($"/api/research/jobs/{job.Id}")).Status == JobStatus.Failed, "failure");
        var failed = await client.GetJsonAsync<JobDto>($"/api/research/jobs/{job.Id}");
        Assert.Equal("RuntimeError: no extraction key configured", failed.Error);
        Assert.True(failed.Percent < 100);
    }

    [Fact]
    public async Task Users_only_see_their_own_jobs_and_admins_see_all()
    {
        using var f = new GatewayFactory();
        var (ada, _) = await f.SignUpAsync("ada@example.com");
        var (bob, bobAuth) = await f.SignUpAsync("bob@example.com");
        var (admin, _) = await f.SignUpAsync(GatewayFactory.AdminEmail);

        var adaJob = await ada.CreateJobAsync("Linear", "linear.app");
        await bob.CreateJobAsync("Notion", "notion.so");

        Assert.Equal(HttpStatusCode.NotFound, (await bob.GetAsync($"/api/research/jobs/{adaJob.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await bob.GetAsync($"/api/research/jobs/{adaJob.Id}/events")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await bob.PostAsync($"/api/research/jobs/{adaJob.Id}/cancel", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await bob.GetAsync("/api/research/jobs?scope=all")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await bob.GetAsync("/api/research/stats?scope=all")).StatusCode);

        var bobs = await bob.GetJsonAsync<JobPage>("/api/research/jobs");
        Assert.Equal(["Notion"], bobs.Items.Select(j => j.AppName));

        await using var bobHub = await f.ConnectHubAsync(bobAuth.Token);
        await Assert.ThrowsAsync<HubException>(() => bobHub.InvokeAsync<JobDto>("SubscribeToJob", adaJob.Id));

        Assert.Equal(HttpStatusCode.OK, (await admin.GetAsync($"/api/research/jobs/{adaJob.Id}")).StatusCode);
        var all = await admin.GetJsonAsync<JobPage>("/api/research/jobs?scope=all");
        Assert.Equal(2, all.Total);
        Assert.Contains(all.Items, j => j.OwnerEmail == "ada@example.com");
        var mine = await admin.GetJsonAsync<JobPage>("/api/research/jobs");
        Assert.Equal(0, mine.Total);
    }

    [Fact]
    public async Task History_filters_and_pages()
    {
        using var f = new GatewayFactory();
        var (client, _) = await f.SignUpAsync("ada@example.com");
        foreach (var (name, domain) in new[] { ("Linear", "linear.app"), ("Notion", "notion.so"), ("Stripe", "stripe.com") })
            await client.CreateJobAsync(name, domain);

        var page1 = await client.GetJsonAsync<JobPage>("/api/research/jobs?pageSize=2");
        Assert.Equal(3, page1.Total);
        Assert.Equal(["Stripe", "Notion"], page1.Items.Select(j => j.AppName)); // newest first
        var page2 = await client.GetJsonAsync<JobPage>("/api/research/jobs?pageSize=2&page=2");
        Assert.Equal(["Linear"], page2.Items.Select(j => j.AppName));

        var search = await client.GetJsonAsync<JobPage>("/api/research/jobs?q=NOTION");
        Assert.Equal(["Notion"], search.Items.Select(j => j.AppName));

        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync("/api/research/jobs?pageSize=500")).StatusCode);
    }

    [Fact]
    public async Task Only_queued_jobs_can_be_cancelled_and_cancelled_jobs_are_never_sent()
    {
        using var f = new GatewayFactory(maxConcurrentJobs: 1);
        var (client, _) = await f.SignUpAsync("ada@example.com");
        var first = await client.CreateJobAsync("Linear", "linear.app");
        var run = await f.Engine.NextStartedAsync(); // holds the only slot
        var second = await client.CreateJobAsync("Notion", "notion.so");

        var cancel = await client.PostAsync($"/api/research/jobs/{second.Id}/cancel", null);
        Assert.Equal(HttpStatusCode.OK, cancel.StatusCode);
        Assert.Equal(JobStatus.Cancelled, (await cancel.Content.ReadFromJsonAsync<JobDto>(GatewayFactory.Json))!.Status);

        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsync($"/api/research/jobs/{first.Id}/cancel", null)).StatusCode);

        run.Status("done");
        await Wait.UntilAsync(async () => (await client.GetJsonAsync<JobDto>($"/api/research/jobs/{first.Id}")).Status == JobStatus.Completed, "first job");
        await Task.Delay(200);
        Assert.Single(f.Engine.Runs);
        Assert.Equal(JobStatus.Cancelled, (await client.GetJsonAsync<JobDto>($"/api/research/jobs/{second.Id}")).Status);
    }

    [Fact]
    public async Task Failed_jobs_can_be_retried_and_finished_ones_cannot()
    {
        using var f = new GatewayFactory();
        var (client, _) = await f.SignUpAsync("ada@example.com");
        var job = await client.CreateJobAsync();
        var run = await f.Engine.NextStartedAsync();
        run.Status("failed", "TimeoutError");
        await Wait.UntilAsync(async () => (await client.GetJsonAsync<JobDto>($"/api/research/jobs/{job.Id}")).Status == JobStatus.Failed, "failure");

        var retry = await client.PostAsync($"/api/research/jobs/{job.Id}/retry", null);
        Assert.Equal(HttpStatusCode.Accepted, retry.StatusCode);
        var again = (await retry.Content.ReadFromJsonAsync<JobDto>(GatewayFactory.Json))!;
        Assert.Equal(job.Id, again.RetryOfJobId);
        Assert.Equal((job.AppName, job.Domain), (again.AppName, again.Domain));

        var secondRun = await f.Engine.NextStartedAsync();
        secondRun.Status("done");
        await Wait.UntilAsync(async () => (await client.GetJsonAsync<JobDto>($"/api/research/jobs/{again.Id}")).Status == JobStatus.Completed, "retry done");
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsync($"/api/research/jobs/{again.Id}/retry", null)).StatusCode);

        var stats = await client.GetJsonAsync<JobStatsDto>("/api/research/stats");
        Assert.Equal(2, stats.Total);
        Assert.Equal(1, stats.ByStatus["Completed"]);
        Assert.Equal(1, stats.ByStatus["Failed"]);
        Assert.NotNull(stats.AverageDurationSeconds);
    }

    [Theory]
    [InlineData("Linear", "localhost")]
    [InlineData("Linear", "10.0.0.1")]
    [InlineData("Linear", "https://user@linear.app")]
    [InlineData("Linear", "linear.app:8080")]
    [InlineData("Linear", "printer.local")]
    [InlineData("Linear", "")]
    [InlineData("!!!", "linear.app")]
    public async Task Bad_job_input_is_rejected_before_anything_is_queued(string name, string domain)
    {
        using var f = new GatewayFactory();
        var (client, _) = await f.SignUpAsync("ada@example.com");
        var res = await client.PostAsJsonAsync("/api/research/jobs", new { name, domain });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        Assert.Equal(0, (await client.GetJsonAsync<JobPage>("/api/research/jobs")).Total);
    }

    [Fact]
    public async Task After_a_gateway_restart_running_jobs_are_followed_again_from_the_last_event()
    {
        var db = GatewayFactory.NewDbPath();
        Guid jobId;
        HttpClient client;
        try
        {
            using (var first = new GatewayFactory(dbPath: db, keepDb: true))
            {
                (client, _) = await first.SignUpAsync("ada@example.com");
                jobId = (await client.CreateJobAsync()).Id;
                var run = await first.Engine.NextStartedAsync();
                run.Stage(1, "input", "completed");
                run.Stage(2, "discovery", "completed");
                await Wait.UntilAsync(async () => (await client.GetJsonAsync<JobDto>($"/api/research/jobs/{jobId}")).LastEventSeq == 2, "two events");
            } // the gateway stops; the job is left Running

            using var second = new GatewayFactory(dbPath: db, keepDb: true);
            var resumed = new FakeRun(1, "Linear", "linear.app");
            second.Engine.Runs[1] = resumed;
            resumed.Stage(3, "store", "completed");
            resumed.Status("done");

            var login = await second.CreateClient().PostAsJsonAsync("/api/auth/login", new { email = "ada@example.com", password = "correct-horse-battery" });
            var auth = (await login.Content.ReadFromJsonAsync<AuthResponse>(GatewayFactory.Json))!;
            client = second.CreateClient();
            client.DefaultRequestHeaders.Authorization = new("Bearer", auth.Token);

            await Wait.UntilAsync(async () => (await client.GetJsonAsync<JobDto>($"/api/research/jobs/{jobId}")).Status == JobStatus.Completed, "resumed completion");
            Assert.Equal([2], resumed.StreamCalls);
            var events = await client.GetJsonAsync<JobEventsDto>($"/api/research/jobs/{jobId}/events");
            Assert.Equal([1, 2, 3], events.Events.Select(e => e.Seq));
        }
        finally
        {
            GatewayFactory.DeleteDb(db);
        }
    }
}
