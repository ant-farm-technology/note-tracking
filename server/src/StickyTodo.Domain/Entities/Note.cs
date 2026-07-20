namespace StickyTodo.Domain.Entities;

/// <summary>
/// Note aggregate root, owned by a <see cref="User"/>.
/// Id is the client-generated uuid. CreatedAt / UpdatedAt / DeletedAt are kept as the raw
/// ISO strings the client sent (see <see cref="IsoTimestamp"/>) so last-write-wins
/// comparisons match the client exactly. A non-null <see cref="DeletedAt"/> makes the row a
/// tombstone; an update with a newer updatedAt resurrects it.
/// </summary>
public class Note
{
    public static readonly IReadOnlySet<string> AllowedColors =
        new HashSet<string> { "yellow", "green", "pink", "purple", "blue", "charcoal" };

    public Guid Id { get; set; }
    public Guid UserId { get; set; }

    public string Title { get; set; } = string.Empty;
    public string Content { get; set; } = string.Empty;
    public List<string> Tags { get; set; } = [];

    /// <summary>yellow | green | pink | purple | blue | charcoal</summary>
    public string Color { get; set; } = "yellow";

    /// <summary>Persisted as a jsonb column (EF OwnsMany + ToJson).</summary>
    public List<TodoItem> Todos { get; set; } = [];

    public double X { get; set; }
    public double Y { get; set; }
    public double Width { get; set; }
    public double Height { get; set; }

    public bool AlwaysOnTop { get; set; }
    public bool Popped { get; set; }

    public string CreatedAt { get; set; } = string.Empty;
    public string UpdatedAt { get; set; } = string.Empty;

    /// <summary>Tombstone marker; ISO string, null while the note is alive.</summary>
    public string? DeletedAt { get; set; }

    public bool IsDeleted => DeletedAt is not null;

    /// <summary>
    /// LWW tombstone: applies iff <paramref name="deletedAt"/> is strictly newer than the
    /// stored UpdatedAt. UpdatedAt is advanced to the deletion time so a later client update
    /// (newer than the tombstone) can resurrect the note through the normal LWW path.
    /// </summary>
    public bool TryTombstone(string deletedAt)
    {
        if (!IsoTimestamp.IsNewer(deletedAt, UpdatedAt)) return false;
        DeletedAt = deletedAt;
        UpdatedAt = deletedAt;
        return true;
    }

    public static string SanitizeColor(string? color) =>
        color is not null && AllowedColors.Contains(color) ? color : "yellow";
}
