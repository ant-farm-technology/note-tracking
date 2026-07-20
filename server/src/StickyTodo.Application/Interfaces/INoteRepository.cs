using StickyTodo.Domain.Entities;

namespace StickyTodo.Application.Interfaces;

public interface INoteRepository
{
    /// <summary>All notes (live and tombstoned) belonging to a user.</summary>
    Task<List<Note>> GetAllForUserAsync(Guid userId, CancellationToken ct = default);

    /// <summary>Notes with the given ids belonging to a user (live and tombstoned).</summary>
    Task<List<Note>> GetByIdsForUserAsync(Guid userId, IReadOnlyCollection<Guid> ids, CancellationToken ct = default);

    Task AddAsync(Note note, CancellationToken ct = default);
    Task SaveChangesAsync(CancellationToken ct = default);
}
