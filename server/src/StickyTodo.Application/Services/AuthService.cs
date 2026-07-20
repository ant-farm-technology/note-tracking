using System.Text.RegularExpressions;
using StickyTodo.Application.Dtos;
using StickyTodo.Application.Interfaces;
using StickyTodo.Domain.Entities;

namespace StickyTodo.Application.Services;

public enum AuthError
{
    None = 0,
    InvalidInput,      // 400
    EmailTaken,        // 409
    InvalidCredentials // 401
}

public record AuthResult(AuthResponse? Response, AuthError Error, string? Message)
{
    public static AuthResult Ok(AuthResponse response) => new(response, AuthError.None, null);
    public static AuthResult Fail(AuthError error, string message) => new(null, error, message);
}

public partial class AuthService(IUserRepository users, IPasswordHasher hasher, ITokenService tokens)
{
    private const int MinPasswordLength = 6;

    // Identifier may be a plain username ("admin") or an email address; the wire field
    // stays named "email" for client compatibility.
    private const int MinIdentifierLength = 3;
    private const int MaxIdentifierLength = 64;

    [GeneratedRegex("^[a-zA-Z0-9@._-]+$")]
    private static partial Regex IdentifierRegex();

    public async Task<AuthResult> RegisterAsync(RegisterRequest request, CancellationToken ct = default)
    {
        var email = User.NormalizeEmail(request.Email ?? string.Empty);
        if (email.Length < MinIdentifierLength || email.Length > MaxIdentifierLength || !IdentifierRegex().IsMatch(email))
            return AuthResult.Fail(AuthError.InvalidInput, "Invalid username: must be 3-64 characters using letters, digits, or @ . _ -");
        if (request.Password is null || request.Password.Length < MinPasswordLength)
            return AuthResult.Fail(AuthError.InvalidInput, $"Password must be at least {MinPasswordLength} characters.");

        if (await users.GetByEmailAsync(email, ct) is not null)
            return AuthResult.Fail(AuthError.EmailTaken, "An account with this username already exists.");

        var user = new User
        {
            Email = email,
            PasswordHash = hasher.Hash(request.Password),
            CreatedAt = DateTimeOffset.UtcNow,
        };
        await users.AddAsync(user, ct);

        var response = IssueTokens(user);
        await users.SaveChangesAsync(ct);
        return AuthResult.Ok(response);
    }

    public async Task<AuthResult> LoginAsync(LoginRequest request, CancellationToken ct = default)
    {
        var email = User.NormalizeEmail(request.Email ?? string.Empty);
        var user = await users.GetByEmailAsync(email, ct);
        if (user is null || request.Password is null || !hasher.Verify(request.Password, user.PasswordHash))
            return AuthResult.Fail(AuthError.InvalidCredentials, "Invalid username or password.");

        var response = IssueTokens(user);
        await users.SaveChangesAsync(ct);
        return AuthResult.Ok(response);
    }

    /// <summary>Rotating refresh: the presented token is revoked and a new pair is issued.</summary>
    public async Task<AuthResult> RefreshAsync(RefreshRequest request, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(request.RefreshToken))
            return AuthResult.Fail(AuthError.InvalidCredentials, "Refresh token is required.");

        var user = await users.GetByRefreshTokenAsync(request.RefreshToken, ct);
        var stored = user?.RefreshTokens.FirstOrDefault(t => t.Token == request.RefreshToken);
        if (user is null || stored is null || !stored.IsActive)
            return AuthResult.Fail(AuthError.InvalidCredentials, "Refresh token is invalid or expired.");

        stored.Revoke();
        var response = IssueTokens(user);
        await users.SaveChangesAsync(ct);
        return AuthResult.Ok(response);
    }

    private AuthResponse IssueTokens(User user)
    {
        var refreshValue = tokens.CreateRefreshTokenValue();
        user.IssueRefreshToken(refreshValue, tokens.RefreshTokenLifetime);
        return new AuthResponse(tokens.CreateAccessToken(user), refreshValue, user.Email);
    }
}
