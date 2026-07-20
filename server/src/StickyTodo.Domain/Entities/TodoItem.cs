namespace StickyTodo.Domain.Entities;

/// <summary>
/// Owned member of <see cref="Note"/>; persisted inside the note's jsonb "todos" column.
/// Property shapes deliberately mirror the client JSON contract 1:1 (camelCase over the
/// wire, ISO strings for all dates) so sync round-trips are lossless.
/// </summary>
public class TodoItem
{
    public string Id { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Content { get; set; } = string.Empty;

    /// <summary>todo | doing | done</summary>
    public string Status { get; set; } = "todo";

    /// <summary>low | medium | high</summary>
    public string Priority { get; set; } = "medium";

    public List<string> Tags { get; set; } = [];

    public string? StartDate { get; set; }
    public string? DueDate { get; set; }
    public string? DueTime { get; set; }

    public string CreatedAt { get; set; } = string.Empty;
    public string UpdatedAt { get; set; } = string.Empty;
}
