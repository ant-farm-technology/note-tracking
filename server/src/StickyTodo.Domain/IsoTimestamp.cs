using System.Globalization;

namespace StickyTodo.Domain;

/// <summary>
/// Timestamps (createdAt / updatedAt / deletedAt) are stored as the raw ISO-8601 strings
/// sent by the client so that last-write-wins comparisons on the server are identical to
/// the comparisons the client performs. Both sides emit zero-padded UTC
/// "YYYY-MM-DDTHH:MM:SS..." strings, so ordinal (lexicographic) comparison is correct.
/// For defence in depth we normalize both operands to a canonical UTC form before
/// comparing whenever they parse as valid timestamps; unparseable values fall back to a
/// raw ordinal comparison.
/// </summary>
public static class IsoTimestamp
{
    public static string UtcNow() =>
        DateTimeOffset.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture);

    /// <summary>Canonical UTC form used for comparisons ("yyyy-MM-ddTHH:mm:ss.fffffffZ").</summary>
    public static string Normalize(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return string.Empty;
        if (DateTimeOffset.TryParse(value, CultureInfo.InvariantCulture,
                DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out var dto))
        {
            return dto.ToString("yyyy-MM-dd'T'HH:mm:ss.fffffff'Z'", CultureInfo.InvariantCulture);
        }
        return value.Trim();
    }

    public static int Compare(string? a, string? b) =>
        string.CompareOrdinal(Normalize(a), Normalize(b));

    /// <summary>True when <paramref name="candidate"/> is strictly newer than <paramref name="current"/>.</summary>
    public static bool IsNewer(string? candidate, string? current) => Compare(candidate, current) > 0;
}
