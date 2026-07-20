namespace StickyTodo.Application.Dtos;

/// <summary>Wire shape of a todo item — matches the client JSON contract exactly (camelCase).</summary>
public record TodoItemDto(
    string Id,
    string Title,
    string Content,
    string Status,
    string Priority,
    List<string>? Tags,
    string? StartDate,
    string? DueDate,
    string? DueTime,
    string CreatedAt,
    string UpdatedAt);

/// <summary>Wire shape of a note — matches the client JSON contract exactly (camelCase).</summary>
public record NoteDto(
    Guid Id,
    string? Title,
    string? Content,
    List<string>? Tags,
    string? Color,
    List<TodoItemDto>? Todos,
    double X,
    double Y,
    double Width,
    double Height,
    bool AlwaysOnTop,
    bool Popped,
    string? CreatedAt,
    string? UpdatedAt);

public record DeletedNoteDto(Guid Id, string DeletedAt);

public record SyncPullResponse(string ServerTime, List<NoteDto> Notes, List<DeletedNoteDto> Deleted);

public record SyncPushRequest(List<NoteDto>? Notes, List<DeletedNoteDto>? Deleted);

public record SyncPushResponse(string ServerTime, int Applied);
