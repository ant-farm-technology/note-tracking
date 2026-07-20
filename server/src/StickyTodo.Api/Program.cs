using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using StickyTodo.Application.Dtos;
using StickyTodo.Application.Services;
using StickyTodo.Infrastructure;
using StickyTodo.Infrastructure.Persistence;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddInfrastructure(builder.Configuration);

var corsOrigins = builder.Configuration
    .GetSection("Cors:AllowedOrigins")
    .Get<string[]>()
    ?? ParseOrigins(builder.Configuration["Cors:AllowedOrigins"])
    ?? ["http://localhost:1420", "tauri://localhost", "http://tauri.localhost"];

const string CorsPolicy = "tauri-client";
builder.Services.AddCors(o => o.AddPolicy(CorsPolicy, p => p
    .WithOrigins(corsOrigins)
    .AllowAnyMethod()
    .AllowAnyHeader()));

builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

var app = builder.Build();

await ApplyMigrationsAsync(app.Services);

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

// No HTTPS redirect: Tauri webview and reverse proxies terminate TLS outside the app.
app.UseCors(CorsPolicy);
app.UseAuthentication();
app.UseAuthorization();

app.MapGet("/health", async (AppDbContext db, CancellationToken ct) =>
{
    var dbOk = await db.Database.CanConnectAsync(ct);
    return dbOk
        ? Results.Ok(new { status = "healthy", database = "up" })
        : Results.Json(new { status = "degraded", database = "down" }, statusCode: StatusCodes.Status503ServiceUnavailable);
}).AllowAnonymous();

// ---------- Auth ----------
var auth = app.MapGroup("/api/auth").WithTags("Auth");

auth.MapPost("/register", async (RegisterRequest request, AuthService service, CancellationToken ct) =>
    ToResult(await service.RegisterAsync(request, ct)));

auth.MapPost("/login", async (LoginRequest request, AuthService service, CancellationToken ct) =>
    ToResult(await service.LoginAsync(request, ct)));

auth.MapPost("/refresh", async (RefreshRequest request, AuthService service, CancellationToken ct) =>
    ToResult(await service.RefreshAsync(request, ct)));

// ---------- Sync ----------
var sync = app.MapGroup("/api/sync").WithTags("Sync").RequireAuthorization();

sync.MapGet("/notes", async (string? since, ClaimsPrincipal principal, SyncService service, CancellationToken ct) =>
{
    var userId = GetUserId(principal);
    return userId is null
        ? Results.Unauthorized()
        : Results.Ok(await service.PullAsync(userId.Value, since, ct));
});

sync.MapPut("/notes", async (SyncPushRequest request, ClaimsPrincipal principal, SyncService service, CancellationToken ct) =>
{
    var userId = GetUserId(principal);
    return userId is null
        ? Results.Unauthorized()
        : Results.Ok(await service.PushAsync(userId.Value, request, ct));
});

app.Run();

static async Task ApplyMigrationsAsync(IServiceProvider services)
{
    await using var scope = services.CreateAsyncScope();
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    await db.Database.MigrateAsync();
}

static IResult ToResult(AuthResult result) => result.Error switch
{
    AuthError.None => Results.Ok(result.Response),
    AuthError.InvalidInput => Results.BadRequest(new { error = result.Message }),
    AuthError.EmailTaken => Results.Conflict(new { error = result.Message }),
    AuthError.InvalidCredentials => Results.Json(new { error = result.Message }, statusCode: StatusCodes.Status401Unauthorized),
    _ => Results.Problem(result.Message),
};

static Guid? GetUserId(ClaimsPrincipal principal)
{
    var sub = principal.FindFirstValue(ClaimTypes.NameIdentifier)
              ?? principal.FindFirstValue(JwtRegisteredClaimNames.Sub);
    return Guid.TryParse(sub, out var id) ? id : null;
}

static string[]? ParseOrigins(string? raw)
{
    if (string.IsNullOrWhiteSpace(raw)) return null;
    var parts = raw.Split([';', ','], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
    return parts.Length == 0 ? null : parts;
}
