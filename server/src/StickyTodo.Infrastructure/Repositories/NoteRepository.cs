using Microsoft.EntityFrameworkCore;
using StickyTodo.Application.Interfaces;
using StickyTodo.Domain.Entities;
using StickyTodo.Infrastructure.Persistence;

namespace StickyTodo.Infrastructure.Repositories;

public class NoteRepository(AppDbContext db) : INoteRepository
{
    public Task<List<Note>> GetAllForUserAsync(Guid userId, CancellationToken ct = default) =>
        db.Notes.Where(n => n.UserId == userId).ToListAsync(ct);

    public Task<List<Note>> GetByIdsForUserAsync(Guid userId, IReadOnlyCollection<Guid> ids, CancellationToken ct = default) =>
        db.Notes.Where(n => n.UserId == userId && ids.Contains(n.Id)).ToListAsync(ct);

    public async Task AddAsync(Note note, CancellationToken ct = default) =>
        await db.Notes.AddAsync(note, ct);

    public Task SaveChangesAsync(CancellationToken ct = default) => db.SaveChangesAsync(ct);
}
