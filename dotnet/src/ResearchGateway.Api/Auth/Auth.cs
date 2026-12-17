using System.Security.Claims;
using System.Text;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using ResearchGateway.Api.Data;
using ResearchGateway.Api.Options;

namespace ResearchGateway.Api.Auth;

/// <summary>Claim names in the tokens; inbound claim mapping is off, so these are what handlers see.</summary>
public static class GatewayClaims
{
    public const string UserId = "sub";
    public const string Email = "email";
    public const string Name = "name";
    public const string Role = "role";
}

public static class RateLimits
{
    public const string Auth = "auth";
    public const string ResearchCreate = "research-create";
}

public static class JwtKeys
{
    public static SymmetricSecurityKey Create(string key) => new(Encoding.UTF8.GetBytes(key));
}

public sealed class TokenService(IOptions<JwtOptions> options, TimeProvider clock)
{
    public (string Token, DateTime ExpiresAt) Issue(User user)
    {
        var o = options.Value;
        var now = clock.GetUtcNow().UtcDateTime;
        var expires = now.AddMinutes(o.LifetimeMinutes);
        var token = new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
        {
            Issuer = o.Issuer,
            Audience = o.Audience,
            IssuedAt = now,
            NotBefore = now,
            Expires = expires,
            Claims = new Dictionary<string, object>
            {
                [GatewayClaims.UserId] = user.Id.ToString(),
                [GatewayClaims.Email] = user.Email,
                [GatewayClaims.Name] = user.DisplayName,
                [GatewayClaims.Role] = user.Role,
                ["jti"] = Guid.NewGuid().ToString("N"),
            },
            SigningCredentials = new SigningCredentials(JwtKeys.Create(o.SigningKey), SecurityAlgorithms.HmacSha256),
        });
        return (token, expires);
    }
}

public static class ClaimsPrincipalExtensions
{
    public static Guid GetUserId(this ClaimsPrincipal p) =>
        Guid.TryParse(p.FindFirst(GatewayClaims.UserId)?.Value, out var id)
            ? id
            : throw new InvalidOperationException("the token has no user id");

    public static bool IsAdmin(this ClaimsPrincipal p) => p.IsInRole(Roles.Admin);
}
