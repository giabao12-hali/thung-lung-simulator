namespace ThungLung.Api;

/// <summary>Các mức chặn để một người, hoặc một kẻ phá, không làm đầy gói database miễn phí. Đổi được trong appsettings.json.</summary>
public class Limits
{
    public int WorldsPerPlayer { get; set; } = 8;
    /// <summary>Một thế giới nặng khoảng 1,8 MB</summary>
    public int WorldBytes { get; set; } = 5 * 1024 * 1024;
    public int SummaryBytes { get; set; } = 64 * 1024;
    /// <summary>Tổng mọi bản lưu; Neon miễn phí cho 1 GB</summary>
    public long TotalBytes { get; set; } = 800L * 1024 * 1024;
    public int NewPlayersPerHour { get; set; } = 10;
    public int RequestsPerMinute { get; set; } = 60;
    /// <summary>Mức chung cho cả máy chủ</summary>
    public int AllNewPlayersPerHour { get; set; } = 200;
    public int AllRequestsPerMinute { get; set; } = 600;
}
