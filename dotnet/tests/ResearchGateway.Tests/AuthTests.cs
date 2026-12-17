using System.Net;
using System.Net.Http.Json;
using ResearchGateway.Api.Contracts;

namespace ResearchGateway.Tests;

public sealed class AuthTests
{
    [Fact]
    public async Task Protected_endpoints_need_a_token_and_public_ones_do_not()
    {
        using var f = new GatewayFactory();
        var anon = f.CreateClient();

        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync("/api/research/jobs")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.PostAsJsonAsync("/api/research/jobs", new { name = "x", domain = "x.com" })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync("/api/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await anon.GetAsync("/api/research/stages")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await anon.GetAsync("/health")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await anon.GetAsync("/health/ready")).StatusCode);
    }

    [Fact]
    public async Task Register_login_and_me()
    {
        using var f = new GatewayFactory();
        var (client, auth) = await f.SignUpAsync("Ada@Example.com");
        Assert.Equal("ada@example.com", auth.User.Email);
        Assert.Equal("Researcher", auth.User.Role);
        Assert.True(auth.ExpiresAt > DateTime.UtcNow);

        var me = await client.GetJsonAsync<UserDto>("/api/auth/me");
        Assert.Equal(auth.User.Id, me.Id);

        var anon = f.CreateClient();
        var login = await anon.PostAsJsonAsync("/api/auth/login", new { email = "ADA@example.com", password = "correct-horse-battery" });
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);

        var wrong = await anon.PostAsJsonAsync("/api/auth/login", new { email = "ada@example.com", password = "wrong-password!" });
        Assert.Equal(HttpStatusCode.Unauthorized, wrong.StatusCode);
        var unknown = await anon.PostAsJsonAsync("/api/auth/login", new { email = "nobody@example.com", password = "wrong-password!" });
        Assert.Equal(HttpStatusCode.Unauthorized, unknown.StatusCode);

        var duplicate = await anon.PostAsJsonAsync("/api/auth/register", new { email = "ada@EXAMPLE.com", password = "another-password" });
        Assert.Equal(HttpStatusCode.Conflict, duplicate.StatusCode);
    }

    [Theory]
    [InlineData("not-an-email", "long-enough-password")]
    [InlineData("short@example.com", "short")]
    public async Task Register_rejects_bad_input(string email, string password)
    {
        using var f = new GatewayFactory();
        var res = await f.CreateClient().PostAsJsonAsync("/api/auth/register", new { email, password });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task A_forged_token_is_rejected()
    {
        using var f = new GatewayFactory();
        var (client, auth) = await f.SignUpAsync("eve@example.com");
        var parts = auth.Token.Split('.');
        // swap the payload for one claiming the Admin role; the signature no longer matches
        var payload = Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes(
                $"{{\"sub\":\"{auth.User.Id}\",\"role\":\"Admin\",\"iss\":\"research-gateway\",\"aud\":\"research-gateway-clients\",\"exp\":{DateTimeOffset.UtcNow.AddHours(1).ToUnixTimeSeconds()}}}"))
            .TrimEnd('=').Replace('+', '-').Replace('/', '_');
        client.DefaultRequestHeaders.Authorization = new("Bearer", $"{parts[0]}.{payload}.{parts[2]}");
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/admin/users")).StatusCode);
    }

    [Fact]
    public async Task Admin_endpoints_are_for_admins_only()
    {
        using var f = new GatewayFactory();
        var (researcher, r) = await f.SignUpAsync("researcher@example.com");
        var (admin, a) = await f.SignUpAsync(GatewayFactory.AdminEmail);
        Assert.Equal("Admin", a.User.Role);

        Assert.Equal(HttpStatusCode.Forbidden, (await researcher.GetAsync("/api/admin/users")).StatusCode);
        var users = await admin.GetJsonAsync<List<AdminUserDto>>("/api/admin/users");
        Assert.Equal(2, users.Count);

        var promote = await admin.PutAsJsonAsync($"/api/admin/users/{r.User.Id}/role", new { role = "admin" });
        Assert.Equal(HttpStatusCode.OK, promote.StatusCode);
        var demoteSelf = await admin.PutAsJsonAsync($"/api/admin/users/{a.User.Id}/role", new { role = "Researcher" });
        Assert.Equal(HttpStatusCode.Conflict, demoteSelf.StatusCode);
        var bogus = await admin.PutAsJsonAsync($"/api/admin/users/{r.User.Id}/role", new { role = "Owner" });
        Assert.Equal(HttpStatusCode.BadRequest, bogus.StatusCode);
    }

    [Fact]
    public async Task The_hub_refuses_anonymous_connections()
    {
        using var f = new GatewayFactory();
        _ = f.CreateClient();
        await Assert.ThrowsAnyAsync<Exception>(() => f.ConnectHubAsync(""));
    }
}
