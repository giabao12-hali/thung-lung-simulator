using Microsoft.EntityFrameworkCore;

namespace ThungLung.Api;

/// <summary>Một người chơi. Không có tên hay email: ai giữ mã thì mở được các thế giới của mã đó.</summary>
public class Player
{
    public Guid Id { get; set; }
    /// <summary>SHA-256 của mã; mã thật không nằm trong database.</summary>
    public required byte[] KeyHash { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public class SavedWorld
{
    public Guid PlayerId { get; set; }
    /// <summary>Mã do trình duyệt đặt lúc tạo thế giới</summary>
    public Guid Id { get; set; }
    public int Seed { get; set; }
    public int Tick { get; set; }
    /// <summary>Phiên bản cấu trúc bản lưu của game</summary>
    public int Version { get; set; }
    /// <summary>Tăng một mỗi lần ghi, để hai máy không âm thầm ghi đè lên nhau</summary>
    public int Revision { get; set; }
    public DateTimeOffset SavedAt { get; set; }
    /// <summary>Phần tóm tắt để liệt kê và so sánh: số con, con yêu thích, diễn biến theo mùa. Game tự định nghĩa.</summary>
    public required string Summary { get; set; }
    /// <summary>Cả thế giới, game đã đóng gói và nén</summary>
    public required byte[] Data { get; set; }
    public int Size { get; set; }
}

public class ValleyDb(DbContextOptions<ValleyDb> options) : DbContext(options)
{
    public DbSet<Player> Players => Set<Player>();
    public DbSet<SavedWorld> Worlds => Set<SavedWorld>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        model.Entity<Player>(e =>
        {
            e.ToTable("players");
            e.HasIndex(p => p.KeyHash).IsUnique();
        });
        model.Entity<SavedWorld>(e =>
        {
            e.ToTable("worlds");
            e.HasKey(w => new { w.PlayerId, w.Id });
            e.Property(w => w.Summary).HasColumnType("jsonb");
            e.HasOne<Player>().WithMany().HasForeignKey(w => w.PlayerId).OnDelete(DeleteBehavior.Cascade);
        });
    }
}

public static class Database
{
    /// <summary>Neon và Render đưa địa chỉ dạng postgresql://tên:mật-khẩu@máy/database, còn Npgsql cần dạng Host=...;Username=...</summary>
    public static string ToConnectionString(string value)
    {
        if (!value.StartsWith("postgres://") && !value.StartsWith("postgresql://")) return value;
        var uri = new Uri(value);
        var user = uri.UserInfo.Split(':', 2);
        var b = new Npgsql.NpgsqlConnectionStringBuilder
        {
            Host = uri.Host,
            Port = uri.Port > 0 ? uri.Port : 5432,
            Database = Uri.UnescapeDataString(uri.AbsolutePath.TrimStart('/')),
            Username = Uri.UnescapeDataString(user[0]),
            Password = user.Length > 1 ? Uri.UnescapeDataString(user[1]) : null,
        };
        var local = uri.Host is "localhost" or "127.0.0.1";
        if (!local) b.SslMode = Npgsql.SslMode.VerifyFull;
        return b.ConnectionString;
    }

    /// <summary>
    /// Địa chỉ pooled của Neon đi qua PgBouncer, hợp cho việc hằng ngày nhưng không hợp để đổi bảng.
    /// Bỏ đuôi "-pooler" là ra địa chỉ trực tiếp của cùng database; nơi khác thì giữ nguyên.
    /// </summary>
    public static string Direct(string connection)
    {
        var b = new Npgsql.NpgsqlConnectionStringBuilder(connection);
        if (b.Host is not { } host || !host.EndsWith(".neon.tech")) return connection;
        var name = host.Split('.', 2);
        if (!name[0].EndsWith("-pooler")) return connection;
        b.Host = $"{name[0][..^"-pooler".Length]}.{name[1]}";
        return b.ConnectionString;
    }
}
