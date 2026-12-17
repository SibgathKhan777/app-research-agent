using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace ResearchGateway.Api.Data;

public sealed class GatewayDbContext(DbContextOptions<GatewayDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<ResearchJob> Jobs => Set<ResearchJob>();
    public DbSet<JobEvent> JobEvents => Set<JobEvent>();

    protected override void ConfigureConventions(ModelConfigurationBuilder b)
    {
        // SQLite has no time zone type: everything is stored as UTC and read back as UTC.
        b.Properties<DateTime>().HaveConversion<UtcDateTimeConverter>();
        b.Properties<JobStatus>().HaveConversion<string>().HaveMaxLength(16);
    }

    protected override void OnModelCreating(ModelBuilder m)
    {
        m.Entity<User>(e =>
        {
            e.HasIndex(u => u.Email).IsUnique();
            e.Property(u => u.Email).HasMaxLength(254);
            e.Property(u => u.DisplayName).HasMaxLength(100);
            e.Property(u => u.Role).HasMaxLength(32);
        });
        m.Entity<ResearchJob>(e =>
        {
            e.HasOne(j => j.Owner).WithMany().HasForeignKey(j => j.OwnerId).OnDelete(DeleteBehavior.Restrict);
            e.HasMany(j => j.Events).WithOne().HasForeignKey(ev => ev.JobId).OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(j => new { j.OwnerId, j.CreatedAt });
            e.HasIndex(j => j.Status);
            e.Property(j => j.AppName).HasMaxLength(200);
            e.Property(j => j.Domain).HasMaxLength(300);
            e.Property(j => j.CurrentStage).HasMaxLength(64);
            e.Property(j => j.Error).HasMaxLength(2000);
        });
        m.Entity<JobEvent>(e =>
        {
            // a replayed event can never be stored twice
            e.HasIndex(ev => new { ev.JobId, ev.Seq }).IsUnique();
            e.Property(ev => ev.Stage).HasMaxLength(64);
            e.Property(ev => ev.Status).HasMaxLength(16);
            e.Property(ev => ev.Message).HasMaxLength(2000);
        });
    }
}

public sealed class UtcDateTimeConverter() : ValueConverter<DateTime, DateTime>(
    v => v.Kind == DateTimeKind.Utc ? v : v.ToUniversalTime(),
    v => DateTime.SpecifyKind(v, DateTimeKind.Utc));
