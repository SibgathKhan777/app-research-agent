namespace ResearchGateway.Api.Options;

/// <summary>Signing and lifetime of the access tokens the gateway issues.</summary>
public sealed class JwtOptions
{
    public const string Section = "Jwt";
    public string Issuer { get; set; } = "research-gateway";
    public string Audience { get; set; } = "research-gateway-clients";
    /// <summary>HMAC-SHA256 key, at least 32 bytes. Never commit a real one: set Jwt__SigningKey in the environment.</summary>
    public string SigningKey { get; set; } = "";
    public int LifetimeMinutes { get; set; } = 60;
}

public sealed class AuthOptions
{
    public const string Section = "Auth";
    /// <summary>When false, only existing accounts can sign in.</summary>
    public bool AllowRegistration { get; set; } = true;
    /// <summary>Accounts registered with one of these emails get the Admin role.</summary>
    public string[] AdminEmails { get; set; } = [];
    /// <summary>Register and login attempts allowed per client IP per minute.</summary>
    public int AttemptsPerMinute { get; set; } = 10;
}

/// <summary>Where the Python research engine (backend/main.py) runs and how the gateway talks to it.</summary>
public sealed class EngineOptions
{
    public const string Section = "Engine";
    public string BaseUrl { get; set; } = "http://localhost:8000";
    /// <summary>Sent as X-API-Key; must match API_KEY on the engine when that is set.</summary>
    public string ApiKey { get; set; } = "";
    public int SubmitTimeoutSeconds { get; set; } = 30;
    public int SubmitAttempts { get; set; } = 3;
    public int SubmitRetryDelayMs { get; set; } = 2000;
    /// <summary>The engine sends a keep-alive every ~15 s; a stream silent for longer than this is treated as dropped.</summary>
    public int StreamIdleTimeoutSeconds { get; set; } = 120;
    public int ReconnectDelayMs { get; set; } = 2000;
    /// <summary>Consecutive reconnects that bring no new event before the job is marked failed.</summary>
    public int MaxReconnects { get; set; } = 10;
}

public sealed class JobOptions
{
    public const string Section = "Jobs";
    /// <summary>Research runs the gateway submits and follows at the same time; the rest wait in the queue.</summary>
    public int MaxConcurrentJobs { get; set; } = 4;
    public int CreateLimitPerWindow { get; set; } = 20;
    public int CreateWindowSeconds { get; set; } = 3600;
}
