using System.Text;
using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using ResearchGateway.Api.Auth;
using ResearchGateway.Api.Data;
using ResearchGateway.Api.Engine;
using ResearchGateway.Api.Hubs;
using ResearchGateway.Api.Jobs;
using ResearchGateway.Api.Options;

var builder = WebApplication.CreateBuilder(args);
var config = builder.Configuration;

// ---- configuration (bound lazily, so environment variables and test settings always apply) ----
builder.Services.AddOptions<JwtOptions>().Bind(config.GetSection(JwtOptions.Section))
    .Validate(o => Encoding.UTF8.GetByteCount(o.SigningKey) >= 32,
        "Jwt:SigningKey must be at least 32 bytes; set it with the Jwt__SigningKey environment variable")
    .Validate(o => o.LifetimeMinutes is > 0 and <= 24 * 60, "Jwt:LifetimeMinutes must be between 1 and 1440")
    .ValidateOnStart();
builder.Services.AddOptions<AuthOptions>().Bind(config.GetSection(AuthOptions.Section));
builder.Services.AddOptions<EngineOptions>().Bind(config.GetSection(EngineOptions.Section))
    .Validate(o => Uri.TryCreate(o.BaseUrl, UriKind.Absolute, out var u) && u.Scheme is "http" or "https",
        "Engine:BaseUrl must be an absolute http(s) URL")
    .ValidateOnStart();
builder.Services.AddOptions<JobOptions>().Bind(config.GetSection(JobOptions.Section));

// ---- data ----
builder.Services.AddDbContext<GatewayDbContext>((sp, o) =>
    o.UseSqlite(sp.GetRequiredService<IConfiguration>().GetConnectionString("Gateway") ?? "Data Source=gateway.db"));

// ---- authentication and authorization ----
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<IPasswordHasher<User>, PasswordHasher<User>>();
builder.Services.AddSingleton<TokenService>();
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer();
builder.Services.AddOptions<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme)
    .Configure<IOptions<JwtOptions>>((o, jwt) =>
    {
        o.MapInboundClaims = false;
        o.TokenValidationParameters = new TokenValidationParameters
        {
            ValidIssuer = jwt.Value.Issuer,
            ValidAudience = jwt.Value.Audience,
            IssuerSigningKey = JwtKeys.Create(jwt.Value.SigningKey),
            ValidateIssuerSigningKey = true,
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromSeconds(30),
            NameClaimType = GatewayClaims.Name,
            RoleClaimType = GatewayClaims.Role,
        };
        o.Events = new JwtBearerEvents
        {
            // Browsers cannot set headers on WebSocket or EventSource requests, so SignalR sends ?access_token=.
            OnMessageReceived = ctx =>
            {
                var token = ctx.Request.Query["access_token"];
                if (!string.IsNullOrEmpty(token) && ctx.HttpContext.Request.Path.StartsWithSegments("/hubs"))
                    ctx.Token = token;
                return Task.CompletedTask;
            },
        };
    });
builder.Services.AddAuthorizationBuilder()
    // every endpoint needs a signed-in user unless it says [AllowAnonymous]
    .SetFallbackPolicy(new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build());

builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    o.AddPolicy(RateLimits.Auth, ctx =>
    {
        var perMinute = ctx.RequestServices.GetRequiredService<IOptions<AuthOptions>>().Value.AttemptsPerMinute;
        return RateLimitPartition.GetFixedWindowLimiter(ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions { PermitLimit = Math.Max(1, perMinute), Window = TimeSpan.FromMinutes(1) });
    });
    o.AddPolicy(RateLimits.ResearchCreate, ctx =>
    {
        var jobs = ctx.RequestServices.GetRequiredService<IOptions<JobOptions>>().Value;
        return RateLimitPartition.GetFixedWindowLimiter(ctx.User.FindFirst(GatewayClaims.UserId)?.Value ?? "anonymous",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = Math.Max(1, jobs.CreateLimitPerWindow),
                Window = TimeSpan.FromSeconds(Math.Max(1, jobs.CreateWindowSeconds)),
            });
    });
});

// ---- research engine, jobs, real-time ----
builder.Services.AddHttpClient<IResearchEngine, FastApiResearchEngine>((sp, http) =>
{
    var o = sp.GetRequiredService<IOptions<EngineOptions>>().Value;
    http.BaseAddress = new Uri(o.BaseUrl.TrimEnd('/') + "/");
    http.Timeout = Timeout.InfiniteTimeSpan; // event streams stay open for the whole run; calls set their own timeouts
});
builder.Services.AddSingleton<JobQueue>();
builder.Services.AddSingleton<JobNotifier>();
builder.Services.AddScoped<JobService>();
builder.Services.AddHostedService<JobRunner>();

builder.Services.AddSignalR()
    .AddJsonProtocol(o => o.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddControllers()
    .AddJsonOptions(o => o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddProblemDetails();
builder.Services.AddOpenApi();
builder.Services.AddHealthChecks().AddCheck<EngineHealthCheck>("engine", tags: ["ready"]);

var origins = config.GetSection("Cors:Origins").Get<string[]>() ?? ["http://localhost:5173"];
builder.Services.AddCors(o => o.AddDefaultPolicy(p => p
    .WithOrigins(origins)
    .AllowAnyHeader()
    .WithMethods("GET", "POST", "PUT")
    .AllowCredentials())); // SignalR's negotiate request is credentialed

var app = builder.Build();

using (var scope = app.Services.CreateScope())
{
    // The gateway owns a small database of its own (users, jobs, relayed events); it never touches the engine's.
    var db = scope.ServiceProvider.GetRequiredService<GatewayDbContext>();
    db.Database.EnsureCreated();
    db.Database.ExecuteSqlRaw("PRAGMA journal_mode=WAL;");
}

app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseCors();
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();

if (app.Environment.IsDevelopment())
    app.MapOpenApi().AllowAnonymous();

app.MapHealthChecks("/health", new HealthCheckOptions { Predicate = _ => false }).AllowAnonymous();
app.MapHealthChecks("/health/ready", new HealthCheckOptions { Predicate = c => c.Tags.Contains("ready") }).AllowAnonymous();
app.MapControllers();
app.MapHub<ResearchHub>("/hubs/research");

app.Run();

public partial class Program;
