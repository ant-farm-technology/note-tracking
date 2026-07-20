namespace StickyTodo.Domain.Entities;

/// <summary>
/// User aggregate root.
/// Design choice (documented per spec): refresh tokens are modelled as an owned collection
/// (<see cref="RefreshToken"/>) rather than a single CurrentRefreshTokenHash. This allows a
/// user to stay signed in from several devices (each device holds its own refresh token) and
/// supports rotation + revocation of individual tokens. Tokens are opaque random strings;
/// they are stored verbatim (dev-pragmatic; hashing them at rest would be the production
/// hardening step).
/// </summary>
public class User
{
    public Guid Id { get; set; } = Guid.NewGuid();

    /// <summary>
    /// Unique login identifier — a plain username or an email address — always normalized
    /// to trimmed lower-case. Kept named Email because the wire format and DB column use it.
    /// </summary>
    public string Email { get; set; } = string.Empty;

    public string PasswordHash { get; set; } = string.Empty;

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    public List<RefreshToken> RefreshTokens { get; set; } = [];

    /// <summary>Normalizes a login identifier (username or email): trim + lower-case.</summary>
    public static string NormalizeEmail(string email) => email.Trim().ToLowerInvariant();

    public RefreshToken IssueRefreshToken(string token, TimeSpan lifetime)
    {
        var rt = new RefreshToken
        {
            Token = token,
            ExpiresAt = DateTimeOffset.UtcNow.Add(lifetime),
        };
        RefreshTokens.Add(rt);
        PruneRefreshTokens();
        return rt;
    }

    /// <summary>Drop expired / revoked tokens so the collection does not grow unbounded.</summary>
    private void PruneRefreshTokens()
    {
        var now = DateTimeOffset.UtcNow;
        RefreshTokens.RemoveAll(t => t.ExpiresAt <= now || t.RevokedAt is not null);
    }
}
