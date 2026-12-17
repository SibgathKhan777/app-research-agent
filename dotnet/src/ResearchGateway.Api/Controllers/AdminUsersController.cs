using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ResearchGateway.Api.Auth;
using ResearchGateway.Api.Contracts;
using ResearchGateway.Api.Data;

namespace ResearchGateway.Api.Controllers;

/// <summary>Account administration. Admin role only.</summary>
[ApiController]
[Route("api/admin/users")]
[Authorize(Roles = Roles.Admin)]
public sealed class AdminUsersController(GatewayDbContext db) : ControllerBase
{
    [HttpGet]
    public async Task<IReadOnlyList<AdminUserDto>> List(CancellationToken ct) =>
        await db.Users.OrderBy(u => u.Email)
            .Select(u => new AdminUserDto(u.Id, u.Email, u.DisplayName, u.Role, u.CreatedAt, db.Jobs.Count(j => j.OwnerId == u.Id)))
            .ToListAsync(ct);

    /// <summary>Change a user's role. It takes effect in their next token (tokens last Jwt:LifetimeMinutes).</summary>
    [HttpPut("{id:guid}/role")]
    public async Task<ActionResult<UserDto>> SetRole(Guid id, SetRoleRequest body, CancellationToken ct)
    {
        var role = Roles.All.FirstOrDefault(r => string.Equals(r, body.Role, StringComparison.OrdinalIgnoreCase));
        if (role is null)
        {
            ModelState.AddModelError(nameof(body.Role), $"role must be one of: {string.Join(", ", Roles.All)}");
            return ValidationProblem(ModelState);
        }
        if (id == User.GetUserId() && role != Roles.Admin)
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "admins cannot remove their own admin role");

        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == id, ct);
        if (user is null)
            return NotFound();
        user.Role = role;
        await db.SaveChangesAsync(ct);
        return UserDto.From(user);
    }
}
