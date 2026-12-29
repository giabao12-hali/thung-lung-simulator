using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;

namespace ThungLung.Api;

public static class Players
{
    // Bỏ 0, 1, I, L, O, U cho khỏi đọc nhầm khi chép tay.
    private const string Letters = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
    private const int Length = 20;

    public record NewPlayer(string Key);

    public static void MapPlayers(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/players", async (ValleyDb db, CancellationToken stop) =>
        {
            var key = RandomNumberGenerator.GetString(Letters, Length);
            db.Players.Add(new Player { Id = Guid.CreateVersion7(), KeyHash = Hash(key), CreatedAt = DateTimeOffset.UtcNow });
            await db.SaveChangesAsync(stop);
            return new NewPlayer(string.Join('-', key.Chunk(5).Select(c => new string(c))));
        });
    }

    /// <summary>Chỉ cho qua khi có mã đúng; endpoint lấy người chơi bằng <see cref="PlayerId"/>.</summary>
    public static RouteGroupBuilder RequirePlayer(this RouteGroupBuilder group) => group.AddEndpointFilter(async (context, next) =>
    {
        var http = context.HttpContext;
        var header = http.Request.Headers.Authorization.ToString();
        if (header.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
        {
            var key = header[7..].Replace("-", "").Replace(" ", "").ToUpperInvariant();
            if (key.Length == Length)
            {
                var hash = Hash(key);
                var id = await http.RequestServices.GetRequiredService<ValleyDb>().Players
                    .Where(p => p.KeyHash == hash).Select(p => (Guid?)p.Id).FirstOrDefaultAsync(http.RequestAborted);
                if (id is not null)
                {
                    http.Items[typeof(Player)] = id.Value;
                    return await next(context);
                }
            }
        }
        return Results.Problem("Mã người chơi không đúng", statusCode: StatusCodes.Status401Unauthorized);
    });

    public static Guid PlayerId(this HttpContext http) => (Guid)http.Items[typeof(Player)]!;

    // Mã đã là 20 ký tự ngẫu nhiên (khoảng 98 bit) nên băm một lần là đủ, không cần băm chậm như mật khẩu.
    private static byte[] Hash(string key) => SHA256.HashData(Encoding.ASCII.GetBytes(key));
}
