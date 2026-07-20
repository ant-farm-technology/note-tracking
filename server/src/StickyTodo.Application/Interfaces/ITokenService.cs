using StickyTodo.Domain.Entities;

namespace StickyTodo.Application.Interfaces;

public interface ITokenService
{
    /// <summary>Signed JWT access token (30 min lifetime, configured).</summary>
    string CreateAccessToken(User user);

    /// <summary>Opaque random refresh token value.</summary>
    string CreateRefreshTokenValue();

    /// <summary>Configured refresh token lifetime (30 days).</summary>
    TimeSpan RefreshTokenLifetime { get; }
}
