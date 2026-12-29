using System.IO.Compression;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Testcontainers.PostgreSql;
using ThungLung.Api;

namespace ThungLung.Tests;

/// <summary>API thật nối với PostgreSQL thật trong Docker, dùng chung cho cả lớp test.</summary>
public class ApiFixture : IAsyncLifetime
{
    private readonly PostgreSqlContainer postgres = new PostgreSqlBuilder("postgres:18-alpine").Build();
    private WebApplicationFactory<Program> app = null!;

    public async Task InitializeAsync()
    {
        await postgres.StartAsync();
        app = Start();
    }

    /// <summary>Mở API với vài cấu hình khác mặc định, vẫn trên cùng database.</summary>
    public WebApplicationFactory<Program> Start(params (string Key, string Value)[] settings) => new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
    {
        b.UseSetting("DATABASE_URL", postgres.GetConnectionString());
        b.UseSetting("Limits:NewPlayersPerHour", "1000");
        b.UseSetting("Limits:RequestsPerMinute", "1000");
        b.UseSetting("Limits:AllNewPlayersPerHour", "1000");
        b.UseSetting("Limits:AllRequestsPerMinute", "1000");
        foreach (var (key, value) in settings) b.UseSetting(key, value);
    });

    public HttpClient Anyone() => app.CreateClient();
    public Task<HttpClient> NewPlayer() => NewPlayer(app);

    public static async Task<HttpClient> NewPlayer(WebApplicationFactory<Program> app)
    {
        var client = app.CreateClient();
        var made = await (await client.PostAsync("/api/players", null)).Content.ReadFromJsonAsync<Players.NewPlayer>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", made!.Key);
        return client;
    }

    public async Task DisposeAsync()
    {
        await app.DisposeAsync();
        await postgres.DisposeAsync();
    }
}

public class ApiTests(ApiFixture api) : IClassFixture<ApiFixture>
{
    private static byte[] Zip(int bytes = 5000)
    {
        var raw = new byte[bytes];
        Random.Shared.NextBytes(raw);
        using var to = new MemoryStream();
        using (var gzip = new GZipStream(to, CompressionLevel.Fastest)) gzip.Write(raw);
        return to.ToArray();
    }

    private static Task<HttpResponseMessage> Put(HttpClient client, Guid id, byte[] data, int revision = 0, int tick = 100, string summary = """{"counts":{"rabbit":3},"loved":["Bông"]}""")
    {
        var form = new MultipartFormDataContent
        {
            { new StringContent($$"""{"seed":42,"tick":{{tick}},"version":2,"base":{{revision}},"summary":{{summary}}}"""), "info" },
            { new ByteArrayContent(data), "data", "world" },
        };
        return client.PutAsync($"/api/worlds/{id}", form);
    }

    private static async Task<List<Worlds.Entry>> List(HttpClient client) => (await client.GetFromJsonAsync<List<Worlds.Entry>>("/api/worlds"))!;

    [Fact]
    public async Task Luu_roi_tai_ve_dung_tung_byte()
    {
        var me = await api.NewPlayer();
        var (id, data) = (Guid.NewGuid(), Zip(2_000_000));
        (await Put(me, id, data)).EnsureSuccessStatusCode();

        var entry = Assert.Single(await List(me));
        Assert.Equal((id, 42, 100, 2, 1, data.Length), (entry.Id, entry.Seed, entry.Tick, entry.Version, entry.Revision, entry.Size));
        Assert.Equal("Bông", entry.Summary.GetProperty("loved")[0].GetString());
        Assert.Equal(data, await me.GetByteArrayAsync($"/api/worlds/{id}/data"));
    }

    [Fact]
    public async Task Khong_co_ma_hoac_ma_sai_thi_bi_chan()
    {
        foreach (var key in new[] { null, "", "ABC", "22222-22222-22222-22222" })
        {
            var client = api.Anyone();
            if (key is not null) client.DefaultRequestHeaders.TryAddWithoutValidation("Authorization", $"Bearer {key}");
            Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/worlds")).StatusCode);
            Assert.Equal(HttpStatusCode.Unauthorized, (await Put(client, Guid.NewGuid(), Zip())).StatusCode);
        }
    }

    [Fact]
    public async Task Ma_chep_tay_chu_thuong_khong_gach_van_dung()
    {
        var me = await api.NewPlayer();
        var id = Guid.NewGuid();
        await Put(me, id, Zip());
        var other = api.Anyone();
        other.DefaultRequestHeaders.Authorization = new("Bearer", me.DefaultRequestHeaders.Authorization!.Parameter!.Replace("-", "").ToLowerInvariant());
        Assert.Equal(id, Assert.Single(await List(other)).Id);
    }

    [Fact]
    public async Task Khong_dung_duoc_toi_the_gioi_cua_nguoi_khac()
    {
        var (me, other) = (await api.NewPlayer(), await api.NewPlayer());
        var (id, mine) = (Guid.NewGuid(), Zip());
        await Put(me, id, mine);

        Assert.Empty(await List(other));
        Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync($"/api/worlds/{id}/data")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.DeleteAsync($"/api/worlds/{id}")).StatusCode);
        // Trùng mã thế giới thì là bản riêng của người kia, không đè lên bản của mình.
        (await Put(other, id, Zip())).EnsureSuccessStatusCode();
        Assert.Equal(mine, await me.GetByteArrayAsync($"/api/worlds/{id}/data"));
    }

    [Fact]
    public async Task Hai_may_cung_luu_thi_may_cu_hon_duoc_bao()
    {
        var me = await api.NewPlayer();
        var id = Guid.NewGuid();
        await Put(me, id, Zip());
        (await Put(me, id, Zip(), revision: 1, tick: 200)).EnsureSuccessStatusCode();

        foreach (var known in new[] { 0, 1 })
        {
            var late = await Put(me, id, Zip(), revision: known, tick: 150);
            Assert.Equal(HttpStatusCode.Conflict, late.StatusCode);
            Assert.Equal(2, (await late.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("revision").GetInt32());
        }
        Assert.Equal(200, Assert.Single(await List(me)).Tick);
        // Người chơi chọn ghi đè.
        (await Put(me, id, Zip(), revision: 2, tick: 150)).EnsureSuccessStatusCode();
        Assert.Equal(150, Assert.Single(await List(me)).Tick);
    }

    [Fact]
    public async Task Luu_cung_luc_thi_chi_mot_ban_thang()
    {
        var me = await api.NewPlayer();
        var id = Guid.NewGuid();
        var codes = (await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => Put(me, id, Zip())))).Select(r => r.StatusCode).ToList();
        Assert.Equal(1, codes.Count(c => c == HttpStatusCode.OK));
        Assert.Equal(5, codes.Count(c => c == HttpStatusCode.Conflict));
    }

    [Fact]
    public async Task Xoa_roi_thi_luu_lai_duoc()
    {
        var me = await api.NewPlayer();
        var id = Guid.NewGuid();
        await Put(me, id, Zip());
        Assert.Equal(HttpStatusCode.NoContent, (await me.DeleteAsync($"/api/worlds/{id}")).StatusCode);
        Assert.Empty(await List(me));
        // Máy kia vẫn nhớ bản cũ, lưu lại thì thành bản mới.
        (await Put(me, id, Zip(), revision: 1)).EnsureSuccessStatusCode();
        Assert.Equal(1, Assert.Single(await List(me)).Revision);
    }

    [Fact]
    public async Task Tu_choi_du_lieu_hong()
    {
        var me = await api.NewPlayer();
        var id = Guid.NewGuid();
        Assert.Equal(HttpStatusCode.BadRequest, (await Put(me, id, [1, 2, 3])).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Put(me, id, [])).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Put(me, id, Zip(), tick: -1)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Put(me, id, Zip(), summary: "[]")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Put(me, id, Zip(), summary: "{")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Put(me, id, Zip(), summary: "{\"a\":\"\\u0000\"}")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Put(me, id, Zip(), summary: "{\"a\":\"\\ud800\"}")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Put(me, id, Zip(), summary: $$"""{"a":"{{new string('x', 70_000)}}"}""")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await me.PutAsync($"/api/worlds/{id}", new MultipartFormDataContent { { new StringContent("{}"), "info" } })).StatusCode);
        Assert.Empty(await List(me));
    }

    [Fact]
    public async Task Chan_so_luong_va_dung_luong()
    {
        await using var small = api.Start(("Limits:WorldsPerPlayer", "2"), ("Limits:WorldBytes", "20000"));
        var me = await ApiFixture.NewPlayer(small);
        var first = Guid.NewGuid();
        (await Put(me, first, Zip())).EnsureSuccessStatusCode();
        (await Put(me, Guid.NewGuid(), Zip())).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Forbidden, (await Put(me, Guid.NewGuid(), Zip())).StatusCode);
        // Đã đủ số lượng vẫn cập nhật được thế giới đang có.
        (await Put(me, first, Zip(), revision: 1)).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.RequestEntityTooLarge, (await Put(me, first, Zip(30_000), revision: 2)).StatusCode);

        await using var full = api.Start(("Limits:TotalBytes", "100"));
        Assert.Equal(HttpStatusCode.InsufficientStorage, (await Put(await ApiFixture.NewPlayer(full), Guid.NewGuid(), Zip())).StatusCode);
    }

    [Fact]
    public async Task Goi_qua_nhieu_thi_bi_chan()
    {
        await using var strict = api.Start(("Limits:NewPlayersPerHour", "2"), ("Limits:AllNewPlayersPerHour", "3"));
        var client = strict.CreateClient();
        async Task<HttpStatusCode> SignUp(string address)
        {
            var ask = new HttpRequestMessage(HttpMethod.Post, "/api/players");
            ask.Headers.Add("X-Forwarded-For", $"{address}, 10.0.0.1");
            return (await client.SendAsync(ask)).StatusCode;
        }
        Assert.Equal(HttpStatusCode.OK, await SignUp("1.1.1.1"));
        Assert.Equal(HttpStatusCode.OK, await SignUp("1.1.1.1"));
        Assert.Equal(HttpStatusCode.TooManyRequests, await SignUp("1.1.1.1"));
        // Người khác sau cùng proxy không bị vạ lây, cho tới khi chạm mức chung.
        Assert.Equal(HttpStatusCode.OK, await SignUp("2.2.2.2"));
        Assert.Equal(HttpStatusCode.TooManyRequests, await SignUp("3.3.3.3"));
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/health")).StatusCode);
    }

    [Fact]
    public async Task Chi_trang_cua_game_goi_duoc_tu_trinh_duyet()
    {
        foreach (var (origin, allowed) in new[] { ("https://giabao12-hali.github.io", true), ("https://example.com", false) })
        {
            await using var app = api.Start(("Origins:0", "https://giabao12-hali.github.io"));
            var ask = new HttpRequestMessage(HttpMethod.Options, "/api/worlds");
            ask.Headers.Add("Origin", origin);
            ask.Headers.Add("Access-Control-Request-Method", "PUT");
            ask.Headers.Add("Access-Control-Request-Headers", "authorization");
            Assert.Equal(allowed, (await app.CreateClient().SendAsync(ask)).Headers.Contains("Access-Control-Allow-Origin"));
        }
    }

    [Theory]
    [InlineData("postgresql://an:p%40ss@ep-x.neon.tech/valley?sslmode=require", "ep-x.neon.tech", 5432, "p@ss", Npgsql.SslMode.VerifyFull)]
    [InlineData("postgres://an:pw@localhost:5433/valley", "localhost", 5433, "pw", Npgsql.SslMode.Prefer)]
    [InlineData("Host=db;Port=1;Username=an;Password=pw;Database=valley", "db", 1, "pw", Npgsql.SslMode.Prefer)]
    public void Doc_duoc_dia_chi_database(string value, string host, int port, string password, Npgsql.SslMode ssl)
    {
        var b = new Npgsql.NpgsqlConnectionStringBuilder(Database.ToConnectionString(value));
        Assert.Equal((host, port, "an", password, "valley", ssl), (b.Host, b.Port, b.Username, b.Password, b.Database, b.SslMode));
    }

    [Theory]
    [InlineData("postgresql://an:p%40ss@ep-x-pooler.c-7.ap-southeast-1.aws.neon.tech/valley", "ep-x.c-7.ap-southeast-1.aws.neon.tech")]
    [InlineData("postgresql://an:p%40ss@ep-x.c-7.ap-southeast-1.aws.neon.tech/valley", "ep-x.c-7.ap-southeast-1.aws.neon.tech")]
    [InlineData("postgresql://an:p%40ss@db-pooler.example.com/valley", "db-pooler.example.com")]
    public void Doi_bang_thi_noi_thang_toi_neon(string value, string host)
    {
        var b = new Npgsql.NpgsqlConnectionStringBuilder(Database.Direct(Database.ToConnectionString(value)));
        Assert.Equal((host, "an", "p@ss", "valley", Npgsql.SslMode.VerifyFull), (b.Host, b.Username, b.Password, b.Database, b.SslMode));
    }
}
