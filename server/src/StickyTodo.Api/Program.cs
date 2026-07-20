using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using StickyTodo.Application.Dtos;
using StickyTodo.Application.Services;
using StickyTodo.Infrastructure;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddInfrastructure(builder.Configuration);

const string CorsPolicy = "tauri-client";
builder.Services.AddCors(o => o.AddPolicy(CorsPolicy, p => p
    .WithOrigins("http://localhost:1420", "tauri://localhost", "http://tauri.localhost")
    .AllowAnyMethod()
    .AllowAnyHeader()));

builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

// No HTTPS redirect in dev: the Tauri webview talks plain http://localhost:5199.
app.UseCors(CorsPolicy);
app.UseAuthentication();
app.UseAuthorization();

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
