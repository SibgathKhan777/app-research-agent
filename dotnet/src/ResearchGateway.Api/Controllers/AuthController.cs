using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using ResearchGateway.Api.Auth;
using ResearchGateway.Api.Contracts;
using ResearchGateway.Api.Data;
using ResearchGateway.Api.Options;

namespace ResearchGateway.Api.Controllers;

[ApiController]
[Route("api/auth")]
public sealed class AuthController(
    GatewayDbContext db,
    TokenService tokens,
    IPasswordHasher<User> hasher,
    IOptions<AuthOptions> authOptions,
    TimeProvider clock) : ControllerBase
{
    // Verified against when the email is unknown, so a miss takes as long as a wrong password.
    private static readonly Lazy<string> DummyHash = new(() => new PasswordHasher<User>().HashPassword(new User(), Guid.NewGuid().ToString()));

    /// <summary>Create an account and sign in. Emails listed in Auth:AdminEmails get the Admin role.</summary>
    [HttpPost("register")]
    [AllowAnonymous]
    [EnableRateLimiting(RateLimits.Auth)]
    [ProducesResponseType<AuthResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<AuthResponse>> Register(RegisterRequest body, CancellationToken ct)
    {
        if (!authOptions.Value.AllowRegistration)
            return Problem(statusCode: StatusCodes.Status403Forbidden, title: "registration is closed");

        var email = NormalizeEmail(body.Email);
        if (await db.Users.AnyAsync(u => u.Email == email, ct))
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "an account with this email already exists");

        var admin = authOptions.Value.AdminEmails.Any(a => NormalizeEmail(a) == email);
        var user = new User
        {
            Id = Guid.NewGuid(),
            Email = email,
            DisplayName = string.IsNullOrWhiteSpace(body.DisplayName) ? email.Split('@')[0] : body.DisplayName.Trim(),
            Role = admin ? Roles.Admin : Roles.Researcher,
            CreatedAt = clock.GetUtcNow().UtcDateTime,
        };
        user.PasswordHash = hasher.HashPassword(user, body.Password);
        db.Users.Add(user);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "an account with this email already exists");
        }
        return CreatedAtAction(nameof(Me), Issue(user));
    }

    /// <summary>Exchange email and password for a bearer token.</summary>
    [HttpPost("login")]
    [AllowAnonymous]
    [EnableRateLimiting(RateLimits.Auth)]
    [ProducesResponseType<AuthResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<AuthResponse>> Login(LoginRequest body, CancellationToken ct)
    {
        var email = NormalizeEmail(body.Email);
        var user = await db.Users.FirstOrDefaultAsync(u => u.Email == email, ct);
        var result = hasher.VerifyHashedPassword(user ?? new User(), user?.PasswordHash ?? DummyHash.Value, body.Password);
        if (user is null || result == PasswordVerificationResult.Failed)
            return Problem(statusCode: StatusCodes.Status401Unauthorized, title: "invalid email or password");

        if (result == PasswordVerificationResult.SuccessRehashNeeded)
        {
            user.PasswordHash = hasher.HashPassword(user, body.Password);
            await db.SaveChangesAsync(ct);
        }
        return Issue(user);
    }

    /// <summary>The signed-in account, read from the database (so a role change shows here before the token expires).</summary>
    [HttpGet("me")]
    [Authorize]
    public async Task<ActionResult<UserDto>> Me(CancellationToken ct)
    {
        var id = User.GetUserId();
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == id, ct);
        return user is null ? NotFound() : UserDto.From(user);
    }

    private AuthResponse Issue(User user)
    {
        var (token, expires) = tokens.Issue(user);
        return new AuthResponse(token, expires, UserDto.From(user));
    }

    private static string NormalizeEmail(string email) => email.Trim().ToLowerInvariant();
}
