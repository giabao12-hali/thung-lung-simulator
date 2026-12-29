using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Npgsql;

namespace ThungLung.Api;

public static class Worlds
{
    /// <summary>Phần thông tin gửi kèm khi lưu. Base: bản trên máy chủ mà trình duyệt biết lần cuối, 0 = chưa từng lưu.</summary>
    public record Upload(int Seed, int Tick, int Version, int Base, JsonElement Summary);
    public record Entry(Guid Id, int Seed, int Tick, int Version, int Revision, DateTimeOffset SavedAt, int Size, JsonElement Summary);

    public static void MapWorlds(this IEndpointRouteBuilder app)
    {
        var worlds = app.MapGroup("/api/worlds").RequirePlayer();

        worlds.MapGet("", async (HttpContext http, ValleyDb db, CancellationToken stop) =>
        {
            var player = http.PlayerId();
            var rows = await db.Worlds.Where(w => w.PlayerId == player).OrderByDescending(w => w.SavedAt)
                .Select(w => new { w.Id, w.Seed, w.Tick, w.Version, w.Revision, w.SavedAt, w.Size, w.Summary }).ToListAsync(stop);
            return rows.Select(w => new Entry(w.Id, w.Seed, w.Tick, w.Version, w.Revision, w.SavedAt, w.Size, JsonElement.Parse(w.Summary)));
        });

        worlds.MapGet("{id:guid}/data", async (Guid id, HttpContext http, ValleyDb db, CancellationToken stop) =>
        {
            var player = http.PlayerId();
            var data = await db.Worlds.Where(w => w.PlayerId == player && w.Id == id).Select(w => w.Data).FirstOrDefaultAsync(stop);
            return data is null ? NotFound() : Results.Bytes(data, "application/octet-stream");
        });

        worlds.MapPut("{id:guid}", Save).DisableAntiforgery();

        worlds.MapDelete("{id:guid}", async (Guid id, HttpContext http, ValleyDb db, CancellationToken stop) =>
        {
            var player = http.PlayerId();
            var gone = await db.Worlds.Where(w => w.PlayerId == player && w.Id == id).ExecuteDeleteAsync(stop);
            return gone == 0 ? NotFound() : Results.NoContent();
        });
    }

    private static async Task<IResult> Save(Guid id, [FromForm] string info, IFormFile data, HttpContext http, ValleyDb db, IOptions<Limits> options, CancellationToken stop)
    {
        var limits = options.Value;
        Upload? up;
        try
        {
            up = JsonSerializer.Deserialize<Upload>(info, JsonSerializerOptions.Web);
        }
        catch (JsonException)
        {
            up = null;
        }
        if (up is null || up.Tick < 0 || up.Version < 1 || up.Base < 0 || up.Summary.ValueKind != JsonValueKind.Object) return Bad("Thông tin bản lưu không hợp lệ");
        var summary = up.Summary.GetRawText();
        if (summary.Length > limits.SummaryBytes) return Bad("Thông tin bản lưu không hợp lệ");
        if (data.Length > limits.WorldBytes) return Results.Problem("Bản lưu quá lớn", statusCode: StatusCodes.Status413PayloadTooLarge);

        var bytes = new byte[data.Length];
        await using (var stream = data.OpenReadStream()) await stream.ReadExactlyAsync(bytes, stop);
        if (bytes is not [0x1f, 0x8b, ..]) return Bad("Bản lưu không đúng định dạng");

        try
        {
            return await Store(id, up, summary, bytes, http.PlayerId(), db, limits, stop);
        }
        catch (Exception e) when ((e as PostgresException ?? e.InnerException as PostgresException)?.SqlState.StartsWith("22") == true)
        {
            // Nhóm lỗi 22 là dữ liệu hỏng, ví dụ jsonb không nhận ký tự NUL.
            return Bad("Thông tin bản lưu không hợp lệ");
        }
    }

    private static async Task<IResult> Store(Guid id, Upload up, string summary, byte[] bytes, Guid player, ValleyDb db, Limits limits, CancellationToken stop)
    {
        var now = DateTimeOffset.UtcNow;
        var used = await db.Worlds.Where(w => !(w.PlayerId == player && w.Id == id)).SumAsync(w => (long)w.Size, stop);
        if (used + bytes.Length > limits.TotalBytes) return Results.Problem("Máy chủ đã hết chỗ", statusCode: StatusCodes.Status507InsufficientStorage);

        if (up.Base > 0)
        {
            var updated = await db.Worlds.Where(w => w.PlayerId == player && w.Id == id && w.Revision == up.Base).ExecuteUpdateAsync(set => set
                .SetProperty(w => w.Seed, up.Seed).SetProperty(w => w.Tick, up.Tick).SetProperty(w => w.Version, up.Version)
                .SetProperty(w => w.Revision, up.Base + 1).SetProperty(w => w.SavedAt, now)
                .SetProperty(w => w.Summary, summary).SetProperty(w => w.Data, bytes).SetProperty(w => w.Size, bytes.Length), stop);
            if (updated > 0) return Results.Ok(new { revision = up.Base + 1, savedAt = now });
        }

        var current = await db.Worlds.Where(w => w.PlayerId == player && w.Id == id).Select(w => (int?)w.Revision).FirstOrDefaultAsync(stop);
        if (current is not null) return Conflict(current.Value);
        if (await db.Worlds.CountAsync(w => w.PlayerId == player, stop) >= limits.WorldsPerPlayer)
            return Results.Problem($"Mỗi người chỉ lưu được {limits.WorldsPerPlayer} thế giới trên mạng, hãy xóa bớt", statusCode: StatusCodes.Status403Forbidden);

        db.Worlds.Add(new SavedWorld { PlayerId = player, Id = id, Seed = up.Seed, Tick = up.Tick, Version = up.Version, Revision = 1, SavedAt = now, Summary = summary, Data = bytes, Size = bytes.Length });
        try
        {
            await db.SaveChangesAsync(stop);
        }
        catch (DbUpdateException e) when (e.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            // Máy khác vừa lưu cùng thế giới này trong tích tắc.
            return Conflict(1);
        }
        return Results.Ok(new { revision = 1, savedAt = now });
    }

    private static IResult Bad(string why) => Results.Problem(why, statusCode: StatusCodes.Status400BadRequest);
    private static IResult NotFound() => Results.Problem("Không tìm thấy thế giới này", statusCode: StatusCodes.Status404NotFound);

    /// <summary>Kèm số bản hiện có, để người chơi chọn ghi đè thì gửi lại đúng số đó.</summary>
    private static IResult Conflict(int revision) => Results.Problem("Bản trên mạng đã được lưu từ nơi khác", statusCode: StatusCodes.Status409Conflict, extensions: new Dictionary<string, object?> { ["revision"] = revision });
}
