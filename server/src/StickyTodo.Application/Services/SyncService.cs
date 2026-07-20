using StickyTodo.Application.Dtos;
using StickyTodo.Application.Interfaces;
using StickyTodo.Domain;
using StickyTodo.Domain.Entities;

namespace StickyTodo.Application.Services;

/// <summary>
/// Last-write-wins sync over ISO timestamp strings (see <see cref="IsoTimestamp"/>).
/// Notes are scoped to the authenticated user. Timestamp filtering is done in memory after
/// loading the user's notes: per-user note counts are small (a desktop sticky-notes app) and
/// this keeps the comparison semantics byte-for-byte identical to the client instead of
/// delegating string ordering to the database collation.
/// </summary>
public class SyncService(INoteRepository notes)
{
    public async Task<SyncPullResponse> PullAsync(Guid userId, string? since, CancellationToken ct = default)
    {
        var all = await notes.GetAllForUserAsync(userId, ct);
        var hasSince = !string.IsNullOrWhiteSpace(since);

        var live = all
            .Where(n => !n.IsDeleted && (!hasSince || IsoTimestamp.IsNewer(n.UpdatedAt, since)))
            .Select(ToDto)
            .ToList();

        var deleted = all
            .Where(n => n.IsDeleted && (!hasSince || IsoTimestamp.IsNewer(n.DeletedAt, since)))
            .Select(n => new DeletedNoteDto(n.Id, n.DeletedAt!))
            .ToList();

        return new SyncPullResponse(IsoTimestamp.UtcNow(), live, deleted);
    }

    public async Task<SyncPushResponse> PushAsync(Guid userId, SyncPushRequest request, CancellationToken ct = default)
    {
        var incomingNotes = request.Notes ?? [];
        var incomingDeleted = request.Deleted ?? [];

        var ids = incomingNotes.Select(n => n.Id)
            .Concat(incomingDeleted.Select(d => d.Id))
            .Distinct()
            .ToList();

        var stored = (await notes.GetByIdsForUserAsync(userId, ids, ct)).ToDictionary(n => n.Id);
        var applied = 0;

        foreach (var dto in incomingNotes)
        {
            if (string.IsNullOrWhiteSpace(dto.UpdatedAt)) continue;

            if (!stored.TryGetValue(dto.Id, out var note))
            {
                note = new Note { Id = dto.Id, UserId = userId };
                Apply(dto, note);
                await notes.AddAsync(note, ct);
                stored[dto.Id] = note;
                applied++;
            }
            else if (IsoTimestamp.IsNewer(dto.UpdatedAt, note.UpdatedAt))
            {
                // A newer update also resurrects a tombstoned note (Apply clears DeletedAt).
                Apply(dto, note);
                applied++;
            }
        }

        foreach (var del in incomingDeleted)
        {
            if (string.IsNullOrWhiteSpace(del.DeletedAt)) continue;

            if (!stored.TryGetValue(del.Id, out var note))
            {
                // Persist an empty tombstone so other devices learn about the deletion.
                note = new Note
                {
                    Id = del.Id,
                    UserId = userId,
                    CreatedAt = del.DeletedAt,
                    UpdatedAt = del.DeletedAt,
                    DeletedAt = del.DeletedAt,
                };
                await notes.AddAsync(note, ct);
                stored[del.Id] = note;
                applied++;
            }
            else if (note.TryTombstone(del.DeletedAt))
            {
                applied++;
            }
        }

        await notes.SaveChangesAsync(ct);
        return new SyncPushResponse(IsoTimestamp.UtcNow(), applied);
    }

    private static void Apply(NoteDto dto, Note note)
    {
        note.Title = dto.Title ?? string.Empty;
        note.Content = dto.Content ?? string.Empty;
        note.Tags = dto.Tags ?? [];
        note.Color = Note.SanitizeColor(dto.Color);
        note.Todos = (dto.Todos ?? []).Select(ToEntity).ToList();
        note.X = dto.X;
        note.Y = dto.Y;
        note.Width = dto.Width;
        note.Height = dto.Height;
        note.AlwaysOnTop = dto.AlwaysOnTop;
        note.Popped = dto.Popped;
        note.CreatedAt = dto.CreatedAt ?? note.CreatedAt;
        note.UpdatedAt = dto.UpdatedAt ?? string.Empty; // stored verbatim, as sent by the client
        note.DeletedAt = null;
    }

    private static TodoItem ToEntity(TodoItemDto dto) => new()
    {
        Id = dto.Id,
        Title = dto.Title,
        Content = dto.Content,
        Status = dto.Status,
        Priority = dto.Priority,
        Tags = dto.Tags ?? [],
        StartDate = dto.StartDate,
        DueDate = dto.DueDate,
        DueTime = dto.DueTime,
        CreatedAt = dto.CreatedAt,
        UpdatedAt = dto.UpdatedAt,
    };

    private static NoteDto ToDto(Note n) => new(
        n.Id, n.Title, n.Content, n.Tags, n.Color,
        n.Todos.Select(t => new TodoItemDto(
            t.Id, t.Title, t.Content, t.Status, t.Priority, t.Tags,
            t.StartDate, t.DueDate, t.DueTime, t.CreatedAt, t.UpdatedAt)).ToList(),
        n.X, n.Y, n.Width, n.Height, n.AlwaysOnTop, n.Popped, n.CreatedAt, n.UpdatedAt);
}
