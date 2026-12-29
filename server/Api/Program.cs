using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;
using ThungLung.Api;

var builder = WebApplication.CreateBuilder(args);
var config = builder.Configuration;

// Render cho biết phải nghe ở cổng nào qua biến PORT.
if (config["PORT"] is { Length: > 0 } port) builder.WebHost.UseUrls($"http://0.0.0.0:{port}");

builder.Services.AddDbContext<ValleyDb>((_, o) => o.UseNpgsql(
    Database.ToConnectionString(config["DATABASE_URL"] ?? config.GetConnectionString("Valley") ?? throw new InvalidOperationException("Thiếu DATABASE_URL")),
    // Neon ngủ khi không ai dùng, lần kết nối đầu có thể hỏng.
    p => p.EnableRetryOnFailure(3)));
builder.Services.Configure<Limits>(config.GetSection("Limits"));
var limits = config.GetSection("Limits").Get<Limits>() ?? new Limits();
var bodyLimit = limits.WorldBytes + limits.SummaryBytes + 16 * 1024;
builder.WebHost.ConfigureKestrel(k => k.Limits.MaxRequestBodySize = bodyLimit);
builder.Services.Configure<FormOptions>(f => f.MultipartBodyLengthLimit = bodyLimit);
builder.Services.AddProblemDetails();
// Thiếu trường thì trả 400 như trên máy chủ thật, kể cả khi chạy ở chế độ Development.
builder.Services.Configure<RouteHandlerOptions>(r => r.ThrowOnBadRequest = false);

builder.Services.AddCors(c => c.AddDefaultPolicy(p => p
    .WithOrigins(config.GetSection("Origins").Get<string[]>() ?? [])
    .WithMethods("GET", "POST", "PUT", "DELETE").WithHeaders("Authorization", "Content-Type")
    .SetPreflightMaxAge(TimeSpan.FromHours(1))));

// Sau proxy của nhà cung cấp thì địa chỉ người gọi là mục đầu của X-Forwarded-For. Mục này giả mạo được,
// nên ngoài mức chặn theo địa chỉ còn có mức chặn chung cho cả máy chủ.
builder.Services.Configure<ForwardedHeadersOptions>(f =>
{
    f.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    f.ForwardLimit = null;
    f.KnownIPNetworks.Clear();
    f.KnownProxies.Clear();
});
builder.Services.AddRateLimiter(r =>
{
    PartitionedRateLimiter<HttpContext> Limit(Func<HttpContext, string> who, int players, int requests) => PartitionedRateLimiter.Create<HttpContext, string>(http =>
    {
        if (!http.Request.Path.StartsWithSegments("/api")) return RateLimitPartition.GetNoLimiter("");
        var signUp = http.Request.Path.StartsWithSegments("/api/players");
        return RateLimitPartition.GetFixedWindowLimiter((signUp ? "new " : "") + who(http), _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = signUp ? players : requests,
            Window = signUp ? TimeSpan.FromHours(1) : TimeSpan.FromMinutes(1),
        });
    });
    // Mức riêng đứng trước: người bị chặn ở đó không làm hao mức chung.
    r.GlobalLimiter = PartitionedRateLimiter.CreateChained(
        Limit(http => http.Connection.RemoteIpAddress?.ToString() ?? "", limits.NewPlayersPerHour, limits.RequestsPerMinute),
        Limit(_ => "all", limits.AllNewPlayersPerHour, limits.AllRequestsPerMinute));
    r.OnRejected = async (context, stop) => await Results.Problem("Gọi quá nhiều lần, hãy chờ một lát", statusCode: StatusCodes.Status429TooManyRequests).ExecuteAsync(context.HttpContext);
});

var app = builder.Build();

app.UseForwardedHeaders();
app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseCors();
app.UseRateLimiter();

app.MapGet("/health", () => "ok");
app.MapPlayers();
app.MapWorlds();

// Chỉ chạy một máy chủ nên tự cập nhật bảng lúc khởi động là đủ.
await using (var scope = app.Services.CreateAsyncScope())
{
    var db = scope.ServiceProvider.GetRequiredService<ValleyDb>();
    db.Database.SetConnectionString(Database.Direct(db.Database.GetConnectionString()!));
    await db.Database.MigrateAsync();
}

app.Run();

public partial class Program;
