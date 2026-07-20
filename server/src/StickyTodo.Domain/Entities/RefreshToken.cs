namespace StickyTodo.Domain.Entities;

/// <summary>Owned by <see cref="User"/>. One row per issued (still-live) refresh token.</summary>
public class RefreshToken
{
    // Left unset (Guid.Empty) so EF Core's client-side Guid generator assigns it on Add.
    // Setting it here would make change-detection treat tokens appended to an already
    // tracked User as pre-existing (Modified) instead of Added.
    public Guid Id { get; set; }

    /// <summary>Opaque random token value (base64url of 64 random bytes).</summary>
    public string Token { get; set; } = string.Empty;

    public DateTimeOffset ExpiresAt { get; set; }

    public DateTimeOffset? RevokedAt { get; set; }

    public bool IsActive => RevokedAt is null && ExpiresAt > DateTimeOffset.UtcNow;

    public void Revoke() => RevokedAt = DateTimeOffset.UtcNow;
}
