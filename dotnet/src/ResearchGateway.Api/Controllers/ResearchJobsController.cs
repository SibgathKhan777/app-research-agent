using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using ResearchGateway.Api.Auth;
using ResearchGateway.Api.Contracts;
using ResearchGateway.Api.Data;
using ResearchGateway.Api.Jobs;

namespace ResearchGateway.Api.Controllers;

/// <summary>Research jobs: start, follow, list, cancel and retry. Users see their own jobs; admins can see all.</summary>
[ApiController]
[Route("api/research")]
[Authorize]
public sealed class ResearchJobsController(JobService jobs, GatewayDbContext db) : ControllerBase
{
    /// <summary>The pipeline stages a run reports, in order.</summary>
    [HttpGet("stages")]
    [AllowAnonymous]
    public IEnumerable<StageDto> GetStages() => Stages.All.Select(s => new StageDto(s.Key, s.Label));

    /// <summary>Queue a research job. Returns at once; follow it over SignalR or poll GET jobs/{id}.</summary>
    [HttpPost("jobs")]
    [EnableRateLimiting(RateLimits.ResearchCreate)]
    [ProducesResponseType<JobDto>(StatusCodes.Status202Accepted)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<JobDto>> Create(CreateJobRequest body, CancellationToken ct)
    {
        if (!JobInputs.TryNormalizeName(body.Name, out var name, out var error))
            ModelState.AddModelError(nameof(body.Name), error);
        if (!JobInputs.TryNormalizeDomain(body.Domain, out var domain, out error))
            ModelState.AddModelError(nameof(body.Domain), error);
        if (!ModelState.IsValid)
            return ValidationProblem(ModelState);

        var job = await jobs.CreateAsync(User.GetUserId(), name, domain, null, ct);
        return AcceptedAtAction(nameof(Get), new { id = job.Id }, JobDto.From(job));
    }

    /// <summary>Research history, newest first, with filters and paging.</summary>
    [HttpGet("jobs")]
    public async Task<ActionResult<JobPage>> List([FromQuery] JobQuery query, CancellationToken ct)
    {
        var all = string.Equals(query.Scope, "all", StringComparison.OrdinalIgnoreCase);
        if (all && !User.IsAdmin())
            return Forbid();

        var q = jobs.Query(User, all);
        if (query.Status is { } status)
            q = q.Where(j => j.Status == status);
        if (!string.IsNullOrWhiteSpace(query.Q))
        {
            var text = query.Q.Trim().ToLower();
            q = q.Where(j => j.AppName.ToLower().Contains(text) || j.Domain.Contains(text));
        }
        if (query.From is { } from)
            q = q.Where(j => j.CreatedAt >= from.ToUniversalTime());
        if (query.To is { } to)
            q = q.Where(j => j.CreatedAt < to.ToUniversalTime());

        var total = await q.CountAsync(ct);
        var items = await q.Include(j => j.Owner)
            .OrderByDescending(j => j.CreatedAt)
            .Skip((query.Page - 1) * query.PageSize).Take(query.PageSize)
            .ToListAsync(ct);
        return new JobPage(total, query.Page, query.PageSize, items.Select(JobDto.From).ToList());
    }

    /// <summary>Current status and progress of one job.</summary>
    [HttpGet("jobs/{id:guid}")]
    public async Task<ActionResult<JobDto>> Get(Guid id, CancellationToken ct) =>
        await jobs.FindVisibleAsync(id, User, ct) is { } job ? JobDto.From(job) : NotFound();

    /// <summary>The stored stage events after <paramref name="after"/>, in order.</summary>
    [HttpGet("jobs/{id:guid}/events")]
    public async Task<ActionResult<JobEventsDto>> Events(Guid id, [FromQuery] int after = 0, CancellationToken ct = default)
    {
        var job = await jobs.FindVisibleAsync(id, User, ct);
        if (job is null)
            return NotFound();
        var events = await db.JobEvents.Where(e => e.JobId == id && e.Seq > after).OrderBy(e => e.Seq).ToListAsync(ct);
        return new JobEventsDto(JobDto.From(job), events.Select(JobEventDto.From).ToList());
    }

    /// <summary>Cancel a job that is still queued. A job already sent to the engine cannot be cancelled (409).</summary>
    [HttpPost("jobs/{id:guid}/cancel")]
    [ProducesResponseType<JobDto>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<JobDto>> Cancel(Guid id, CancellationToken ct)
    {
        var job = await jobs.FindVisibleAsync(id, User, ct);
        if (job is null)
            return NotFound();
        var by = User.FindFirst(GatewayClaims.Email)?.Value ?? "the user";
        if (!await jobs.TryCancelAsync(job, by, ct))
            return Problem(statusCode: StatusCodes.Status409Conflict,
                title: $"only queued jobs can be cancelled; this one is {job.Status}");
        return JobDto.From(job);
    }

    /// <summary>Start a new job with the same inputs as a failed or cancelled one.</summary>
    [HttpPost("jobs/{id:guid}/retry")]
    [EnableRateLimiting(RateLimits.ResearchCreate)]
    [ProducesResponseType<JobDto>(StatusCodes.Status202Accepted)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<JobDto>> Retry(Guid id, CancellationToken ct)
    {
        var old = await jobs.FindVisibleAsync(id, User, ct);
        if (old is null)
            return NotFound();
        if (old.Status is not (JobStatus.Failed or JobStatus.Cancelled))
            return Problem(statusCode: StatusCodes.Status409Conflict,
                title: $"only failed or cancelled jobs can be retried; this one is {old.Status}");
        var job = await jobs.CreateAsync(old.OwnerId, old.AppName, old.Domain, old.Id, ct);
        return AcceptedAtAction(nameof(Get), new { id = job.Id }, JobDto.From(job));
    }

    /// <summary>Counts by status and the average duration of completed runs.</summary>
    [HttpGet("stats")]
    public async Task<ActionResult<JobStatsDto>> Stats([FromQuery] string? scope, CancellationToken ct)
    {
        var all = string.Equals(scope, "all", StringComparison.OrdinalIgnoreCase);
        if (all && !User.IsAdmin())
            return Forbid();
        var q = jobs.Query(User, all);

        var counts = await q.GroupBy(j => j.Status).Select(g => new { g.Key, Count = g.Count() }).ToListAsync(ct);
        var byStatus = Enum.GetValues<JobStatus>().ToDictionary(s => s.ToString(), s => counts.FirstOrDefault(c => c.Key == s)?.Count ?? 0);
        var spans = await q.Where(j => j.Status == JobStatus.Completed && j.StartedAt != null && j.CompletedAt != null)
            .Select(j => new { j.StartedAt, j.CompletedAt }).ToListAsync(ct);
        double? average = spans.Count == 0 ? null : Math.Round(spans.Average(s => (s.CompletedAt!.Value - s.StartedAt!.Value).TotalSeconds), 1);
        var last = await q.OrderByDescending(j => j.CreatedAt).Select(j => (DateTime?)j.CreatedAt).FirstOrDefaultAsync(ct);
        return new JobStatsDto(counts.Sum(c => c.Count), byStatus, average, last);
    }
}
