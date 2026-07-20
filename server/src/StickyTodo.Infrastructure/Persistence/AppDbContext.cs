using Microsoft.EntityFrameworkCore;
using StickyTodo.Domain.Entities;

namespace StickyTodo.Infrastructure.Persistence;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<Note> Notes => Set<Note>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<User>(user =>
        {
            user.ToTable("users");
            user.HasKey(u => u.Id);
            user.Property(u => u.Email).HasMaxLength(320).IsRequired();
            user.HasIndex(u => u.Email).IsUnique();
            user.Property(u => u.PasswordHash).IsRequired();

            // Owned collection: refresh tokens live in their own table but have no identity
            // outside their owning user (pragmatic DDD choice documented on the User entity).
            user.OwnsMany(u => u.RefreshTokens, rt =>
            {
                rt.ToTable("refresh_tokens");
                rt.WithOwner().HasForeignKey("UserId");
                rt.HasKey(t => t.Id);
                rt.Property(t => t.Token).HasMaxLength(256).IsRequired();
                rt.HasIndex(t => t.Token);
            });
        });

        modelBuilder.Entity<Note>(note =>
        {
            note.ToTable("notes");
            note.HasKey(n => n.Id);
            note.Property(n => n.Id).ValueGeneratedNever(); // client-generated uuid
            note.HasIndex(n => n.UserId);
            note.HasIndex(n => new { n.UserId, n.UpdatedAt });

            note.HasOne<User>()
                .WithMany()
                .HasForeignKey(n => n.UserId)
                .OnDelete(DeleteBehavior.Cascade);

            note.Property(n => n.Color).HasMaxLength(32);
            note.Property(n => n.Tags).HasColumnType("text[]");

            // Timestamps stored as raw ISO strings for client-identical LWW comparison.
            note.Property(n => n.CreatedAt).HasMaxLength(64);
            note.Property(n => n.UpdatedAt).HasMaxLength(64);
            note.Property(n => n.DeletedAt).HasMaxLength(64);

            // Todos as a single jsonb column.
            note.OwnsMany(n => n.Todos, todos =>
            {
                todos.ToJson("todos");
            });
        });
    }
}
