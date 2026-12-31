# Thung Lũng Thở

Mô phỏng một thung lũng tự sống: cỏ và rừng mọc theo độ ẩm, đất và mùa; thỏ và hươu gặm cỏ, cáo săn thỏ, sói săn hươu theo bầy;
các quần thể tự tăng, giảm, tuyệt chủng hoặc được đàn di cư đưa trở lại.

Tiến độ và các giai đoạn tiếp theo: [TIEN_DO.md](TIEN_DO.md)

**Chơi thử:** https://giabao12-hali.github.io/thung-lung-simulator/

Một thế giới gồm bốn bản đồ chạy cùng lúc: thung lũng rừng, thảo nguyên, đầm lầy và núi tuyết. Bấm **Toàn cảnh** để xem cả bốn và chọn nơi muốn vào.

Lần đầu mở game có hướng dẫn chín bước, người chơi tự làm từng việc rồi mới sang bước sau. Thẻ hướng dẫn nằm ở góc, thu nhỏ được, và không chặn việc chơi bình thường. Nút ba gạch ở góc trên bên trái mở thanh bên: số con từng loài, vùng sống, mùa này, biên niên sử, và các nút **Bản đồ vùng**, **Thống kê**, **Cách chơi** (xem lại hướng dẫn). Mã nằm ở `client/src/ui/Sidebar.tsx`. Các bước nằm ở `STEPS` trong `client/src/ui/Guide.tsx`.

## Chạy

Cần Node 22 trở lên.

```powershell
cd client
npm install
npm run dev
```

Mở http://localhost:5173. Thêm `?seed=123` để mở đúng một thung lũng cụ thể.
Kéo chuột trái để di chuyển, chuột phải để xoay, lăn để phóng to.
Bấm vào một con vật để xem tình trạng và dõi theo nó; kéo bản đồ để ngừng theo, Esc để bỏ chọn.

| Lệnh | Việc |
|---|---|
| `npm run dev` | Chạy game, tự cập nhật khi sửa code |
| `npm test` | Chạy toàn bộ test |
| `npm run balance` | Chỉ chạy 6 thế giới × 12 năm và in số lượng từng loài |
| `npm run build` | Kiểm tra kiểu và đóng gói |

Mỗi lần đẩy lên nhánh `main`, GitHub Actions tự đóng gói và cập nhật bản chơi thử trên GitHub Pages (`.github/workflows/pages.yml`).

## Lưu thế giới lên mạng

Phần này không bắt buộc: không có máy chủ thì game vẫn chạy và tự lưu trong trình duyệt như cũ, chỉ ẩn các nút về mạng.

Trong **Thế giới của bạn**, người chơi bấm **Lưu lên mạng** để cất một bản lên máy chủ, và đánh dấu hai thế giới để **so sánh** số con từng loài qua các mùa. Không có tài khoản hay email: lần lưu đầu tiên máy chủ cấp một mã ngẫu nhiên, nhập mã đó ở máy khác là thấy các thế giới của mình. Ai có mã đều mở và xóa được; mất mã thì không lấy lại được.

Chạy thử trên máy, cần .NET SDK 10 và Docker:

```powershell
docker compose -f server/compose.yaml up -d
dotnet run --project server/Api
```

Rồi chạy game như trên. `client/.env.development` đã trỏ sẵn tới `http://localhost:5080`. Test của máy chủ tự mở một PostgreSQL riêng trong Docker:

```powershell
dotnet test server/Tests
```

| Phần | Việc |
|---|---|
| `server/Api/Data.cs` | Hai bảng `players` và `worlds`. Máy chủ chỉ giữ mã đã băm |
| `server/Api/Worlds.cs` | Liệt kê, lưu, tải, xóa; báo xung đột khi bản trên mạng đã đổi từ nơi khác |
| `server/Api/Limits.cs` | Mỗi người 8 thế giới, mỗi bản tối đa 5 MB, tổng 800 MB, số lần gọi |
| `server/Api/Migrations/` | Tự chạy lúc khởi động. Đổi bảng thì tạo thêm bằng `dotnet ef migrations add <Tên> --project server/Api` |
| `client/src/sim/codec.ts` | Gói cả thế giới thành khoảng 1,8 MB |
| `client/src/worker/cloud.ts` | Gọi máy chủ từ game |

### Đưa máy chủ lên mạng

1. **Neon**: tạo project PostgreSQL ở vùng Singapore, chép địa chỉ `postgresql://...`. Địa chỉ này có mật khẩu, đừng ghi vào repo. Dự án này đã nối sẵn bằng Neon CLI: `neon deploy` ở thư mục gốc đọc `neon.ts` và ghi địa chỉ vào `.env.local` (git bỏ qua file này). Dùng `DATABASE_URL`, máy chủ tự đổi sang kết nối trực tiếp khi tạo bảng.
2. **Render**: chọn New, Blueprint, chọn repo này; Render đọc `render.yaml`. Dán địa chỉ ở bước 1 vào `DATABASE_URL`.
3. Mở `https://<tên>.onrender.com/health`, thấy `ok` là máy chủ đã nối được database.
4. **GitHub**: Settings, Secrets and variables, Actions, tab Variables, thêm `API_URL` bằng `https://<tên>.onrender.com`. Chạy lại workflow **Dua game len GitHub Pages**.

Đổi địa chỉ trang game thì sửa `Origins` trong `server/Api/appsettings.json`. Gói miễn phí của Render ngủ sau 15 phút vắng khách, lần gọi đầu sau đó mất tới một phút.

## Cấu trúc

```
client/src/
  sim/      Lõi mô phỏng, TypeScript thuần, không biết gì về đồ họa
    config.ts       Mọi con số cân bằng
    biomes.ts       Địa hình, khí hậu, cây cỏ riêng của từng bản đồ
    terrain.ts      Tạo địa hình, hồ, đường đi tới nước
    vegetation.ts   Cỏ, cây, độ ẩm, dinh dưỡng
    ambush.ts       Cáo và sói nằm rình bên lối mòn, nhớ chỗ nào hay có mồi
    dread.ts        Ký ức về nơi đồng loại bị săn: thú tránh, cỏ mọc lại
    trail.ts        Lối mòn: chân thú giẫm cỏ, đường cũ dẫn con khác đi theo
    weather.ts      Các đợt thời tiết theo mùa, sét
    lineage.ts      Gia phả, tiểu sử, tin về con được yêu thích (chỉ ghi chép)
    genes.ts        Gen, di truyền, đột biến và cái giá của từng gen
    names.ts        Tên có sẵn
    rivers.ts       Khoét sông từ núi xuống hồ, đặt chỗ cạn
    ice.ts          Hồ đóng băng, cách uống nước và giữ ấm mùa đông
    fire.ts         Cháy lan, tro, động vật tránh lửa
    habits.ts       Bốn vùng sống và tập tính từng loài theo mùa
    animals.ts      Vòng đời: đói, khát, già, sinh con; gọi bộ não của từng loài
    obstacles.ts    Vật cản đặc: thân cây, hàng rào, vách lán, máng, đống cỏ; đường vòng qua cổng; các con vật không chồng lên nhau
    hunters.ts      Bộ não sói và cáo: chấm điểm con mồi, vây, rình, rượt
    powerlist.ts    Danh sách quyền năng: giá, tầm, mô tả
    powers.ts       Linh Khí và tác động của từng quyền năng
    alpine.ts       Núi tuyết: vách đá, dê núi, lông đổi màu, thỏ vùi tuyết, cáo ăn phần mồi của sói
    grazers.ts      Bộ não hươu và thỏ: canh gác, báo động, chạy trốn, tìm chỗ ăn
    needs.ts        Nhu cầu chung: ăn, uống, chuyển vùng, tìm bạn đời
    body.ts         Di chuyển, tránh nước, tìm con vật ở gần
    shepherd.ts     Người chăn cừu: nếp sống trong ngày, cắt cỏ, trú mưa, xua sói, thắp đèn, nhớ cừu đã mất
    settlers.ts     Tiều phu, người đánh cá, kiểm lâm; cá trong hồ đầm lầy
    omens.ts        Người giận sói tới đâu, hiểu quyền năng của người chơi thành điềm gì
    wary.ts         Thú hoang sợ hay quen người, ngại đèn canh
    world.ts        Vòng lặp, thống kê, di cư, biên niên sử
  worker/   Web Worker chạy mô phỏng và cầu nối với giao diện
  scene/    React Three Fiber và GLSL: địa hình, nước, cỏ, cây, động vật, ánh sáng, bóng đổ
  ui/       Bảng thông tin
client/scripts/models.py   Tải và gói model động vật thành src/scene/animals.bin
client/scripts/trees.py    Gói model cây thành src/scene/trees.bin và leaves.png
client/scripts/details.py  Gói đá, bụi cây, hoa, nấm, lau sậy thành src/scene/details.bin
client/tests/     Test cân bằng và test tính đúng đắn
client/scripts/   sweep.ts: dò nhiều bộ tham số cùng lúc; flock.ts: đo đàn cừu, chó và sói ở thảo nguyên; marsh.ts: đo bùn, ếch, diệc và trâu ở đầm lầy; alpine.ts: đo thỏ tuyết, cáo tuyết, dê ở núi tuyết; solid.ts: đếm lần xuyên rào, lọt vào thân cây, kẹt đường; spin.ts: tìm con vật kẹt xoay vòng; hunts.ts: đo chiến thuật săn; seasons.ts: ai ở vùng nào, ăn gì, chết vì sao theo mùa; weather.ts: đo thời tiết, độ ẩm, các đám cháy; water.ts: đo mực sông, mực hồ, sương và số con từng loài; region.ts: đo khí hậu theo mùa của bốn bản đồ
```

Luồng dữ liệu: worker gửi vị trí động vật 10 lần/giây và một texture 96×96 (cỏ, cây, độ ẩm, hang)
tối đa 5 lần/giây, kèm một texture lửa và tro, một texture lối mòn 192×192. Shader đọc thẳng các texture đó để vẽ.

## Thời gian

Ở tốc độ 1×, một ngày đêm dài 40 giây và một năm dài 8 phút, tức 12 ngày đêm.

Trong code có hai đơn vị. `TICKS_PER_DAY` là một **nhịp** của hệ sinh thái: tuổi, ăn uống, sinh sản, mùa màng đều tính theo nhịp, một năm có 24 nhịp. `SUN_DAYS` là số nhịp trong một ngày đêm, hiện là 2. Nhờ vậy ngày dài ra mà năm và cân bằng các loài không đổi. Chữ hiện cho người chơi thì đổi từ nhịp sang ngày bằng `inDays` trong `calendar.ts`; giờ trong ngày lấy từ `hourFraction`.

## Vùng sống và mùa

| | Xuân | Hạ | Thu | Đông |
|---|---|---|---|---|
| **Thỏ** | Cỏ non trên đồng | Nghỉ trưa, ăn lúc mát | Ăn nhiều, tích mỡ | Bới cỏ dưới tuyết, gặm vỏ cây trong rừng |
| **Hươu** | Xuống đồng ăn cỏ | Lên sườn núi tránh sói | Vào rừng ăn quả rụng, tích mỡ | Nép trong rừng, gặm vỏ cây |
| **Cáo** | Rình thỏ ban đêm | Thỏ và quả rừng | Săn dư, giấu mồi | Săn cả ngày, vồ chuột dưới tuyết |
| **Sói** | Săn hươu trên đồng | Thiếu hươu nên săn thêm thỏ | Phục kích trong rừng | Họp bầy, săn cả ngày |

Vì sao thú ăn cỏ và thú ăn thịt cùng tồn tại được:

- Con mồi có chỗ trú: hang cho thỏ, sườn núi dốc cho hươu (thú săn chạy chậm hơn 20%), rừng rậm che khuất tầm nhìn.
- Thú săn no thì không săn, và chỉ sinh con khi đủ mồi cho mỗi con.
- Mồi càng thưa càng khó bắt, nên không bị ăn tới con cuối cùng.
- Cáo và sói có con mồi chính khác nhau nên ít tranh nhau.

## Con vật suy nghĩ thế nào

| | Nhìn vào điều gì | Làm gì |
|---|---|---|
| **Sói** | Hươu còn non, già, yếu, lạc đàn, kẹt tuyết, sát nước thì cộng điểm; đàn đông, có hươu đực, ở trên núi, ở xa thì trừ điểm | Đầu đàn chọn con mồi, các con khác vòng ra hai bên và phía sau; khép vòng xong thì con gần nhất rượt, các con khác đón đầu |
| **Cáo** | Thỏ xa hang, mải ăn, còn non, yếu thì cộng điểm; đã cảnh giác hoặc ở xa thì trừ điểm | Rình thấp người tới gần rồi vồ; thỏ xuống hang thì nằm chờ; thấy sói thì tránh |
| **Hươu** | Thú săn đang rượt, đang rình hay đang nghỉ; đàn đông hay ít | Thay phiên đứng gác; một con thấy là cả đàn chạy; hươu đực chắn cho con non nếu chỉ có 1–2 con sói |
| **Thỏ** | Thú săn còn xa hay gần, hang cách bao xa | Xa thì nằm im; gần thì báo động rồi về hang; quá xa hang thì chạy zíc zắc |

Chỉnh ở `config.ts`: `STALK` (rình, vây), `ALARM` (canh gác, báo động), `STRIKE` (cơ hội vồ trúng).

## Di truyền

Mỗi con mang ba gen, tính theo mức thường của loài:

| Gen | Lợi | Giá phải trả |
|---|---|---|
| **Chân** | Đi và chạy nhanh hơn | Tốn sức hơn |
| **Mắt** | Thấy mồi và thú săn từ xa hơn | Tốn sức hơn một chút |
| **Lông** | Đỡ tốn sức khi lạnh | Mau khát và mệt khi nóng |

Con non lấy trung bình của cha và mẹ, cộng một chút đột biến. Không có luật nào bảo loài nào phải tiến hóa ra sao: con nào hợp nơi mình sống thì sống lâu và đẻ nhiều hơn. Chạy thử 8 năm, hươu ở núi tuyết có lông dày lên 6 đến 11% ở cả năm hạt giống. Bầy ít con như sói thì gen trôi nhiều theo may rủi. Muốn xem cả loài thay đổi thì mở **Thống kê**, chọn loài, kéo tới phần **Gen**: ba biểu đồ từ ngày đầu, mỗi bản đồ một đường. Biên niên sử cũng kể vào cuối năm khi một loài đã đổi từ 7% trở lên và còn ít nhất 10 con. Bản lưu cũ thì sổ gen bắt đầu từ ngày mở lại.

Hai gen hiện ra trên thân: gen chân cao thì chân dài, thân được nâng lên; gen lông cao thì thân phồng và hơi xù, thấp thì thân thon lại. Hình vẽ cường điệu hơn số liệu một chút (nhanh hơn 10% thì chân dài hơn 14%), nhưng con lệch ít thì vẫn phải lại gần mới thấy. Diệc lúc đang bay giữ nguyên hình. Gen mắt chỉ xem được trong thẻ con vật. Phần này nằm ở `client/src/scene/figure.ts`, chỉ là hình vẽ nên không đổi diễn biến.

Số liệu chỉnh ở `GENES` trong `client/src/sim/config.ts`.

## Thời tiết

| | Khi nào | Đất và cây | Động vật |
|---|---|---|---|
| **Mưa** | Xuân nhiều nhất, hạ, thu | Đất ẩm lại; sườn núi giữ nước kém nhất | Con mồi khó nghe thú săn, thú săn khó đánh hơi |
| **Bão** | Xuân, hạ, thu | Mưa to, sét | Thỏ xuống hang, các loài khác nép vào rừng, trừ khi đói |
| **Hạn hán** | Hạ, đôi khi thu | Cỏ úa, hồ rút; ven hồ đỡ nhất, sườn núi nặng nhất | Khát nhanh hơn, dồn về bờ nước, thú săn tới phục ở đó |
| **Tuyết rơi** | Đông | | Tốn sức hơn |
| **Cháy** | Sét đánh chỗ khô, chủ yếu khi hạn | Trụi cây cỏ, để lại tro giúp mọc lại nhanh | Chạy tránh lửa, thỏ chui xuống hang |

Vì sao trời đổi (bấm **Vì sao?** trên màn hình để xem số đo lúc đó):

- **Bão:** hoặc nắng nung không khí ẩm cả ngày rồi trút xuống buổi chiều (giông nhiệt), hoặc một vùng áp thấp hay bão biển đi ngang qua.
- **Mưa, tuyết:** áp thấp hút không khí ẩm lên cao rồi trút xuống. **Hạn** thì do áp cao nằm lì một chỗ.
- **Cháy:** cần mồi (lá rụng mùa thu, cỏ úa, cây), đất khô và nguồn lửa. Nguồn lửa là sét, hoặc thân cây bị sét đánh âm ỉ từ nửa ngày tới hai ngày rồi bùng lên.

Hồ mùa đông: băng dày dần từ bờ ra giữa. Hươu và sói phá được băng mỏng, con khác tìm mạch nước ấm hoặc ăn tuyết (tốn sức). Đi được trên băng dày, nhưng hươu trượt nhiều nhất và băng mỏng có thể sụt.

Sông chắn đường, con vật chỉ qua được ở các chỗ cạn (lội chậm, sông dâng cao thì chờ). Nước chảy nên sông đóng băng chậm hơn hồ, còn chỗ cạn thì không đóng băng.

Chỉnh ở `config.ts`: `RIVER` (sông), `CLIMATE` (nhiệt độ), `ICE` (băng), `FIRE` (tốc độ lan, cỡ đám cháy). Ngưỡng mưa, bão, hạn theo mùa của từng bản đồ là `rainAt`, `stormAt`, `droughtAt` trong `biomes.ts`.

## Áp suất và bản đồ vùng

Bốn bản đồ nằm chung một vùng 1000 × 760 km, biển ở phía đông. Áp thấp, áp cao, khối khí lạnh và bão biển trôi qua vùng này, nên một cơn bão tới đầm lầy trước rồi mới tới thung lũng rừng. Bấm **Bản đồ vùng** trong thanh bên để xem, bấm **Vì sao?** để xem áp suất và dự báo tới ngày mai.

- Nằm ở `client/src/sim/region.ts`, chỉnh ở `REGION` trong `config.ts`; vị trí từng bản đồ là `geo` trong `biomes.ts`.
- Mọi thứ tính thẳng từ hạt giống và ngày, nên không cần lưu thêm gì và bốn bản đồ luôn thấy cùng một cơn bão.
- Giông nhiệt mùa hè nổ ra tại chỗ nên không có trong dự báo. Thời tiết gọi từ bảng Debug hay bằng Linh Khí cũng chỉ ở một bản đồ, không hiện trên bản đồ vùng.

## Vòng nước và sương mù

Nằm ở `client/src/sim/water.ts`, chỉnh ở `WATER` và `FOG` trong `config.ts`.

- **Mưa** đọng trên sườn dốc rồi chảy dần xuống sông, sông mới đổ đầy hồ. Vì vậy sông đạt đỉnh sau khi mưa tạnh, hồ dâng sau sông. Đất càng no nước thì mưa trôi đi càng nhiều.
- **Tuyết** đọng lại suốt mùa đông, trời ấm lên thì tan và làm sông dâng dù không mưa.
- **Nước lớn**: không con nào dám sang sông cho tới khi sông rút, kể cả khi trời đã tạnh.
- **Sương mù** đọng ở chỗ thấp lúc gần sáng, khi không khí ẩm, trời quang và lặng gió; nắng lên thì tan. Hay gặp nhất vào mùa thu và ở đầm lầy. Thú săn và con mồi đều khó thấy nhau hơn.

## Mặt nước

Mặt nước đọc gió, mưa, mây và băng từ mô phỏng, nhưng chỉ là phần vẽ, không ảnh hưởng ngược lại:

- **Sóng** chạy theo hướng gió, gió giật thành từng luồng; bão thì có sóng bạc đầu. Mười đợt sóng có hướng cố định, gió chỉ quyết định đợt nào nổi lên.
- **Cửa sông** đẩy một dòng nước lan ra hồ (`lakeCurrent` trong `Terrain.tsx`); sông dâng thì dòng đó đục.
- **Soi bóng** núi, cây và con vật bằng một ảnh nhỏ vẽ từ dưới mặt hồ lên (`Reflection.tsx`), chia khung hình với bóng đổ để nhẹ máy. Cỏ và hoa không soi bóng. Mặt sông dốc nên chỉ soi trời và mây.

## Cây lớn lên

Mầm mọc quanh cây lớn hoặc trên tro sau cháy, và cần khoảng một năm rưỡi trong game để trưởng thành. Cây lớn nhanh vào xuân và hạ, chậm lại vào thu, ngừng hẳn vào đông; đất khô hoặc cằn thì chậm hơn. Hươu có thể ăn trụi cây non, còn cây già thì đổ và nhường chỗ cho cỏ. Tốc độ lớn nằm ở `treeGrowth` và `treeSeason` trong `VEG` (`config.ts`).

## Lối mòn

Chân thú giẫm cỏ rạp xuống. Chỗ nào nhiều con đi qua thì cỏ thưa dần rồi thành đường đất, bỏ lâu thì cỏ mọc lại. Vì vậy mỗi thung lũng có một mạng đường riêng, và mạng đó đổi theo nơi đàn thú đang sống.

- **Để lại dấu:** hươu, dê, trâu giẫm mạnh nhất, rồi tới sói, cừu, chó, cáo; thỏ rất nhẹ. Ếch và diệc không để lại dấu. Đi trên nước hay trên băng cũng không.
- **Đi theo đường cũ:** khi đi tới nước hoặc sang vùng khác, thú chọn bước nằm trên lối mòn trong số các bước đưa tới đích nhanh như nhau, nên không phải đi xa hơn. Lúc đi loanh quanh thì ghé sang đường ở gần. Chạy trốn hoặc săn mồi thì bỏ qua.
- **Ảnh hưởng:** cỏ trên đường mọc thấp nên thú tìm chỗ khác để ăn, và nhập vai thì khó nấp ở đó. Trên núi tuyết, tuyết ở lối mòn đã bị nén nên đỡ lún.
- **Mờ đi** nhanh nhất vào xuân và ở đất ẩm, gần như giữ nguyên vào mùa đông.

**Dấu chân trên tuyết** thì khác: con nào bước qua chỗ có tuyết là in dấu ngay, thỏ nhảy để lại cụm bốn chân, thú lớn để lại hai hàng. Dấu mờ hết sau khoảng hai ngày trong game, tuyết đang rơi thì khoảng nửa ngày. Đây chỉ là hình vẽ (`src/scene/prints.ts`, `Footprints.tsx`): không ảnh hưởng tới mô phỏng, không nằm trong bản lưu, và sang bản đồ khác thì in lại từ đầu.

### Nằm rình bên lối mòn

Cáo và bầy sói đang đói mà không có con mồi nào dễ bắt thì tìm một đoạn lối mòn còn mùi con mồi, nằm im cách đường gần hai ô và chờ. Nằm im thì khó bị thấy. Cáo chờ thỏ tới sát ba ô mới vồ, bầy sói chờ con mồi vào trong tám ô rồi cùng lao ra. Chờ khoảng nửa ngày không được thì bỏ đi săn kiểu khác; đói lả thì không rình nữa.

- **Học:** mỗi con nhớ tối đa sáu chỗ và tự chấm điểm. Bắt được mồi thì điểm tăng mạnh, nằm mãi không thấy gì thì giảm, thấp quá thì bỏ. Lối mòn bị cỏ lấn mất thì quên luôn chỗ đó.
- **Truyền lại:** con non biết sẵn những chỗ mẹ hay rình, nhưng tin ít hơn mẹ. Sói trong bầy cùng rình thì cùng học.
- **Cáo tránh rình gần hang**, vì thỏ chui xuống kịp.
- **Xem:** bấm vào con cáo hay con sói, những chỗ nó nhớ hiện thành ô vuông vàng trên mặt đất, chỗ càng tốt càng rõ. Bảng Debug có dòng **Rình bên lối mòn**.

Phần này ở `src/sim/ambush.ts`, các con số nằm ở `AMBUSH` trong `config.ts`.

### Ký ức về cái chết

Nơi có con bị săn thì đồng loại tránh, trong vòng năm ô quanh đó. Có con chứng kiến thì cả loài nhớ rõ hơn, không con nào thấy thì chỉ còn mùi máu. Ký ức phai dần, khoảng tám ngày thì còn một nửa. Thỏ nhớ riêng; hươu, cừu, trâu và dê nhớ chung.

- **Tránh thế nào:** đang đứng ở đó thì bỏ đi, tìm chỗ ăn và chọn đường cũng né. Càng đói thì càng liều, đói lả thì vẫn vào ăn.
- **Cỏ mọc lại:** vắng thỏ nên cỏ cao dần lên, xương thịt còn lại cũng bón cho đất. Với hươu, dê và trâu thì cỏ gần như không đổi, vì chúng vốn thưa, còn thỏ mới là con gặm nhiều.
- **Xem:** bấm vào một con thú ăn cỏ, những nơi loài đó đang tránh hiện thành ô vuông đỏ, nơi càng đáng sợ càng rõ. Bảng Debug có dòng **Tránh nơi có con bị săn**.

Phần này ở `src/sim/dread.ts`, các con số nằm ở `DREAD` trong `config.ts`.

Lối mòn ở `src/sim/trail.ts`, trên lưới mịn gấp đôi ô đất. Các con số nằm ở `TRAIL` trong `config.ts`.

## Người chăn cừu

Thảo nguyên có một người chăn cừu, ở ngôi nhà cách lán chừng 16 tới 19 ô, có một chiếc xe nông trại nhỏ. Người này không giao nhiệm vụ, chỉ sống theo nếp của mình:

- **Sáng:** lái xe tới mở cổng, chạy chậm dẫn đàn ra bãi cỏ rồi đứng trông tới chiều.
- **Cuối xuân tới hết thu:** những ngày lán chưa đầy thì đi cắt cỏ, chở hoặc gánh về lán. Cỏ ở đó ngắn đi thật. Cỏ khô không còn tự đầy như trước.
- **Chiều:** đứng ở cổng đếm cừu về, rồi về nhà ngủ. Trong nhà có người thì cửa sổ sáng đèn, bếp có khói.
- **Mưa to:** cất gánh cỏ rồi về nhà trú. **Mùa đông:** ghé lán xới cỏ khô, xem từng con rồi về. **Cháy:** chạy tránh lửa.
- **Xe:** đường xa mới lái, gần thì đi bộ. Có con vật trước mũi xe thì chạy chậm lại; kẹt lâu thì xuống đi bộ. Trời tối thì bật đèn.
- Lán còn nhiều cỏ khô thì tối nào đàn cũng được ăn thêm.

Bấm vào người hoặc ngôi nhà để xem đang làm gì, lán còn bao nhiêu cỏ khô. Con vật đi vòng qua nhà.

**Người và sói**

- Thấy sói gần đàn, hoặc nghe chó sủa, thì chạy hay lái xe ra hò hét. Bầy đang rình thì rút cả; đã lao vào rồi thì chỉ những con ở gần chùn lại, sói đói lả lì hơn. Đang ngủ, đang cắt cỏ hay lái xe thì không phải lúc nào cũng nhận ra.
- Chập tối ra cổng lán thắp đèn canh, sáng thì tắt. Trong vùng sáng chó thấy sói từ xa như ban ngày, sói ngại chọn con cừu ở đó, cáo và sói không la cà lại gần. Tối nào mưa to thì không có đèn.
- Cừu bị bắt thì tới lúc đếm đàn người mới biết. Người nhớ tên con đã mất, lo mấy hôm và thức canh ở cổng lán, suốt hai năm ít dắt đàn tới bãi đó, càng lâu càng nguôi.

**Thú quen hay sợ người**

Mỗi con thỏ, hươu, cáo, sói có số `trust` riêng, từ -1 tới 1. Lúc đầu thấy người là tránh. Hay gặp mà không sao thì quen dần và để người tới gần hơn; bị xua hay bị xe lướt sát thì sợ thêm. Lâu không gặp thì quên dần, con non học một phần từ mẹ. Sói thấy đèn mãi mà không thấy người thì cũng bớt ngại đèn.

Đo ở thảo nguyên trong 3 năm: số con từng loài không đổi rõ rệt so với trước (16 thế giới). Số cừu mất vào tay sói giảm từ trung bình 0,8 còn 0,5 con mỗi thế giới (23 thế giới).

**Thái độ và điềm báo**

Người chăn cừu có mức **giận sói** riêng, hiện trên thẻ. Mỗi người một tính khí: có người vốn hiền, có người vốn dè chừng. Mất cừu, phải đi xua sói hay nghe chó đuổi sói thì giận thêm, yên ổn thì nguôi dần.

- **Hiền hòa:** chỉ đuổi khi sói vào sát đàn. **Dè chừng:** thấy gần đàn là đuổi. **Căm ghét:** vào tận nơi bầy sói nằm mà xua, và lâu lâu có thể giết một con. Mỗi năm nhiều nhất một con, và chỉ khi còn trên năm con sói.
- Người chơi không ra lệnh được, nhưng người thấy quyền năng dùng ở gần thì hiểu thành điềm: gieo cỏ hay mưa lành ở bãi, chữa cho sói, kết giới làm nguôi giận; sét và sao băng làm sợ, trốn trong nhà. Dùng mãi một điềm trong một năm thì mất thiêng.
- **Sương mù** giữ người ở trong nhà cho tới khi tan; thú trong sương nhìn gần hơn.

Chỉnh ở `config.ts`: `SHEPHERD`, `OMEN`, `WARY`. Cỡ nhà và xe để tính va chạm là `HOUSE`, `VAN` trong `obstacles.ts`; đổi cỡ nhà thì sửa cả `HOUSE_SCALE` trong `shepherdModel.ts`.

## Nhập vai

Chọn một con thỏ, cáo, sói, hươu hoặc diệc rồi bấm **Nhập vai** để tự điều khiển nó, camera đi thấp sau lưng. Cả thế giới quanh nó vẫn sống như thường.

| Phím | Việc |
|---|---|
| WASD hoặc mũi tên | Đi theo hướng camera |
| Shift | Chạy, tốn sức bền; diệc thì bay |
| C | Bật hoặc tắt rón rén (cáo, sói, diệc) |
| Phím cách | Vồ (cáo, sói), mổ (diệc), chui vào hang (thỏ, khi ở cửa hang) |
| R | Gọi đàn (hươu), gọi bầy vây con mồi (sói đầu đàn) |
| F | Kết đôi, khi có bạn đời hợp ở cạnh |
| E, Q | Ăn, uống (chỉ khi ở đúng chỗ) |
| Kéo chuột, lăn chuột | Nhìn quanh, gần hoặc xa |
| V | Đổi góc nhìn: từ sau lưng, từ mắt của loài, từ mắt nhưng thấy như mắt thường |
| Esc | Thôi nhập vai |

Trên điện thoại có cần điều khiển và nút bấm; đẩy cần hết cỡ thì chạy, đẩy nhẹ thì rón rén. Lúc nhập vai tốc độ luôn là 1×. Việc nhập vai không ghi vào bản lưu.

Mỗi loài một kiểu sống:

- **Cáo**: rón rén tới gần rồi vồ. Mũi nhọn trên đầu con mồi vàng là đang nhắm, đỏ là đã vào tầm. Vồ lúc nó chưa biết dễ trúng hơn nhiều so với lúc nó đang chạy; vồ hụt thì mất sức bền. Mùa đông còn bắt được chuột dưới tuyết.
- **Sói**: đầu đàn gọi được cả bầy vây con mồi, bắt được thì cả bầy cùng ăn. Nhập vai sói trưởng thành thì vài giây sau nó thành đầu đàn. Chó và trâu vẫn đuổi được bạn.
- **Hươu**: gọi thì những con quanh đó đi theo trong 20 giây; có sói ở gần thì tiếng gọi thành báo động. Nước rút nhanh hơn hươu hoang 15%, vì sói vốn nhanh hơn.
- **Diệc**: giữ Shift để bay qua nước và rừng, buông ra thì đáp xuống; giữa hồ sâu thì nó tự bay vào bờ. Đứng im một giây rồi mổ thì chuẩn hơn, đứng im dưới nước thì có lúc tự bắt được cá.

No tới 90% sức lực thì không săn nữa.

Nhìn từ mắt thì mỗi loài thấy một kiểu. Bấm V thêm lần nữa thì vẫn ở chỗ đó nhưng màu, độ nét và độ sáng như mắt người.

| | Thấy gì |
|---|---|
| **Thỏ** | Rất rộng, hơi nhòe, không thấy màu đỏ, đêm vẫn rõ; ở trong hang thì chỉ thấy qua cửa hang |
| **Hươu** | Rộng, nét nhất dọc chân trời, màu xanh lam sáng, không thấy màu đỏ |
| **Cáo** | Đêm rõ nhất, con gì động đậy ở gần thì nổi lên, lẫn đỏ với lục |
| **Sói** | Thấy con động đậy từ xa gấp đôi cáo, lẫn đỏ với lục |
| **Diệc** | Rất nét, đủ màu và rực, nhìn xuyên mặt nước, ếch nổi hẳn lên; đêm thì kém |

Thỏ và hươu thật thấy gần trọn vòng quanh mình; ở đây chỉ khoảng 130 độ, vì ép thêm nữa lên màn hình phẳng thì méo quá. Điện thoại cầm dọc thì hẹp hơn. Số liệu ở `client/src/scene/sight.ts`, phần vẽ ở `Eyes.tsx`.

Khi bị săn (thỏ và hươu):

- **Sức bền**: thỏ chạy liền được 5 giây, cáo 7, sói và hươu 12, rồi hụt hơi, chỉ còn đi được cho tới khi hồi lại 30%. Đứng yên hồi nhanh hơn đi.
- **Lộ mình**: thú săn nhận ra bạn từ xa hay gần. Chạy ồn nhất, đứng im kín nhất. Cỏ cao che thêm khi đứng im hoặc đi, không che khi chạy; ăn hết cỏ thì mất chỗ nấp.
- **Mũi tên quanh con vật**: trắng là có thú săn ở gần, vàng là nó đang rình bạn, đỏ là đang đuổi. Đứng yên nghe được xa hơn; mưa và sương làm nghe kém đi.
- **Cách thoát**: chạy sớm, chạy về hang (thỏ), rẽ gấp lúc nó sắp vồ, hoặc nằm im trong cỏ cao từ khi nó còn ở xa để nó mất dấu.

Sống trọn một đời:

- **Lớn lên**: thỏ sau 2 ngày thì trưởng thành, cáo 4,5, hươu và diệc 5, sói 6.
- **Kết đôi**: vào xuân và hè, mũi tên **Bạn đời** chỉ tới con hợp gần nhất. Đứng cạnh nó, bấm F và đợi 2 giây; bỏ đi giữa chừng thì thôi. Con cái cần trên 60% sức lực và đã nghỉ đủ 2,5 ngày sau lứa trước. Chỗ quá đông hoặc họ hàng gần thì không kết đôi được.
- **Chọn giống**: bảng **Chọn bạn đời** để gen của bạn cạnh gen của tối đa bốn con hợp ở gần, kèm mức mà con sinh ra sẽ xoay quanh. Bấm vào một con hoặc phím T để chọn; mũi tên chỉ tới con đó và chỉ kết đôi với nó. Nó mang thai với con khác hoặc chết thì bảng báo để bạn chọn lại.
- **Sinh con**: sau chừng ba phần tư ngày. Mũi tên **Con** chỉ tới đứa gần nhất. Chúng tự sống như con hoang.
- **Chết**: thế giới dừng lại để bạn chọn sống tiếp bằng con, cháu, hoặc bạn đời đang mang con của nó. Mỗi con có ghi gen, và xếp được theo chân nhanh, mắt tinh hay lông dày. Mỗi lần nối tiếp là thêm một đời của dòng họ.

Các luật này chỉ áp dụng cho con đang nhập vai, những con khác sống như cũ. Bụi cây chỉ là hình vẽ, chưa che được.

Luật chung nằm ở `client/src/sim/ride.ts`, phần đi săn, gọi bầy và bay ở `prowl.ts`, số liệu ở `RIDE` trong `config.ts`, camera và phím ở `client/src/scene/Rider.tsx`, bảng trên màn hình ở `client/src/ui/RideHud.tsx`.

## Tiều phu, người đánh cá, kiểm lâm

Ba bản đồ còn lại mỗi nơi có một người, sáng đi làm, tối về ngủ, mưa bão thì ở nhà. Bấm vào người hoặc ngôi nhà để xem.

- **Tiều phu (rừng):** mỗi năm chọn một khoảnh nhiều cây già, mỗi chuyến chặt ba cây rồi vác củi về. Chỗ trống có nắng nên cỏ mọc. Xuân và thu thì trồng cây non lại ở khoảnh đã chặt.
- **Người đánh cá (đầm lầy):** ra bến chèo thuyền tới khúc hồ còn nhiều cá rồi thả lưới. Cá vơi đi thật và mọc lại dần; chỗ vơi thì diệc cũng khó bắt cá. Diệc bay đi, ếch lặn khi thuyền tới gần. Hồ đóng băng thì ở nhà vá lưới.
- **Kiểm lâm (núi tuyết):** ngày nào cũng đi tuần. Trên tuyết thì lần theo dấu chân nên biết con yếu từ xa hơn. Tới nơi thì cho con vật kiệt sức ăn, con đó quen người thêm.
- Kết giới, sét hay sao băng rơi đúng chỗ họ đang làm thì chỗ đó thành **chốn thiêng**, một năm không ai chặt cây hay thả lưới ở đó. Sương mù giữ họ ở nhà.

Thỏ, hươu, cáo, sói và diệc cũng sợ hoặc quen dần với họ. Mỗi người có bộ may rủi riêng, tính từ hạt giống và thời điểm. Bản lưu cũ mở ra sẽ có người dọn tới. Chỉnh ở `SETTLER` trong `config.ts`.

## Linh Khí và quyền năng

Nút **Linh Khí** mở bảng quyền năng. Chọn một cái rồi bấm vào chỗ muốn dùng trên bản đồ; Esc hoặc **Thôi** để bỏ.

| | Giá | Tác động |
|---|---|---|
| **Mưa lành** | 15 | Mưa một buổi tại một chỗ, đất ẩm lại, lửa tắt; trời dưới 0 độ thì không dùng được |
| **Gieo mầm** | 20 | Cỏ dày lên ngay, thêm vài cây non |
| **Chữa lành** | 8 | Một con vật no và hết khát |
| **Kết giới** | 25 | Một ngày đêm không con mồi nào trong vòng bị săn |
| **Gọi đàn** | 35 | Một đàn nhỏ của loài đã chọn; loài đang đông thì không gọi thêm được |
| **Sương mù** | 12 | Một ngày đêm sương dày tại một chỗ: người ở yên trong nhà, thú nhìn gần hơn |
| **Gọi sét** | 12 | Chỗ khô có cây cỏ thì bốc cháy, trừ mùa đông |
| **Sao băng** | 50 | San phẳng tâm, đốt vành ngoài, để lại tro màu mỡ |

Mỗi bản đồ có Linh Khí riêng, tối đa 100, mỗi ngày thêm từ 4 tới 16 tùy số loài còn sống và độ phủ cỏ. Giá và tầm ở `powerlist.ts`, các số còn lại ở `SPIRIT` trong `config.ts`.

## Bảng Thống kê

Nút **Thống kê** trong thanh bên mở số liệu của bản đồ đang xem, trong một mùa, một năm, ba năm hoặc từ đầu: mỗi loài sinh, chết và tới thêm bao nhiêu, chết vì đâu, bị loài nào săn, thú săn so với con mồi, thời tiết, và những biến động đáng chú ý.

- `src/sim/ledger.ts` ghi sổ mỗi nhịp (nửa ngày đêm). Với mọi loài, số đầu ngày + sinh + tới thêm - chết = số cuối ngày. Sổ chỉ đọc thế giới, không dùng số ngẫu nhiên, nên cùng hạt giống vẫn diễn ra y như khi không có sổ.
- Ba năm gần nhất giữ từng ngày, sau đó gộp theo mùa, quá 20 năm thì gộp theo năm. Bản lưu từ trước khi có sổ bắt đầu ghi từ lúc mở.
- `src/sim/events.ts` tìm bùng nổ, sụt giảm, tuyệt chủng, trở lại, phục hồi và mất cân bằng bằng cách so với cùng ngày năm trước, nên nhịp lên xuống theo mùa không bị báo. Các ngưỡng nằm ở `EVENT`. Đổi ngưỡng thì chạy `scripts/stats.ts` để lấy dữ liệu nhiều năm mà thử.

### Vì sao?

Mỗi sự kiện có câu tóm tắt nguyên nhân và nút **Vì sao?** để xem bằng chứng. Phần này chỉ dùng code, không cần mạng hay AI.

- `src/sim/explain.ts` đếm số sinh và số chết theo từng nguyên nhân trong lúc xảy ra sự kiện, so với số thường thấy ở cùng mùa vào những lúc khác, rồi xếp hạng theo phần lệch. Sau đó nó tìm điều kiện sống khác thường đứng sau: hạn, cháy, rét, quá đông, thiếu cỏ, thiếu mồi, thú săn đông lên. Các ngưỡng nằm ở `EXPLAIN`.
- `src/sim/tell.ts` viết bằng chứng thành câu. Không thấy gì khác thường thì nói là chưa rõ.
- `tests/causes-*.test.ts` gây hạn hán, cháy, quá nhiều cáo và mùa đông dài trong thế giới chạy thật, rồi kiểm tra nguyên nhân tìm được.

## Bảng Debug

Bấm vào một con vật để xem **Gia phả** và **Chuyện đời**. **Yêu thích** hoặc **Đổi tên** một con thì sẽ có tin báo khi nó gặp chuyện. Hồ sơ của con đã chết được giữ khi nó còn là họ hàng gần của con đang sống, được yêu thích hoặc được đặt tên; các con khác bị quên sau khoảng một năm.

Thế giới tự lưu trong trình duyệt. Tải lại trang thì chạy tiếp; bấm **Thế giới của bạn** để mở, xóa hoặc tạo cái khác. Địa chỉ có `?seed=123` luôn tạo thế giới mới từ hạt giống đó. Xóa dữ liệu trình duyệt thì mất bản lưu. Cách đóng gói ở `src/sim/save.ts`, nơi cất ở `src/worker/storage.ts`; đổi cấu trúc cũ thì tăng `SAVE_VERSION`.

Cùng một hạt giống, trình duyệt luôn cho ra cùng diễn biến, nhưng Node (test, script) có thể ra khác vì hai bên làm tròn hàm lượng giác khác nhau.

Nút **Debug** ở góc dưới bên phải. **Xem** đưa camera tới con vật đang làm việc đó, bấm tiếp để qua con khác. **Tạo** bắt việc đó xảy ra ngay, nếu cần thì dời thú săn tới gần con mồi. **Tua tới** chạy nhanh mô phỏng tới mùa hoặc giờ đã chọn. **Thời tiết** đổi trời ngay hoặc đốt một góc rừng; kiểu trời không hợp mùa thì bị mờ.

"Tạo" can thiệp vào thế giới, nên sau đó cùng một hạt giống sẽ diễn biến khác đi. Thêm hoạt động mới ở `activities.ts` và `debug.ts`.

## Model động vật

Model lấy từ [Poly Pizza](https://poly.pizza), đã gộp đỉnh, chỉnh cỡ và độ sáng, nướng sẵn các động tác vào `client/src/scene/animals.bin`. Dê núi được nặn lại từ model trâu của Quaternius. Muốn đổi model: sửa bảng `MODELS` trong `client/scripts/models.py`, cách chạy ghi ở đầu file (cần khóa API riêng trong biến môi trường, đừng commit khóa).

Theo giấy phép [CC-BY 3.0](https://creativecommons.org/licenses/by/3.0/):

- Thỏ: ["Rabbit"](https://poly.pizza/m/9OBTRVYUSmt) của Poly by Google
- Ếch: ["Tree frog"](https://poly.pizza/m/cwyNyIba6WE) của Poly by Google
- Diệc đứng: ["Heron"](https://poly.pizza/m/74guNhJR5Ij) của Poly by Google, thêm bước chân
- Diệc bay: ["Flying Stork"](https://poly.pizza/m/iO3aMS7KK8) của Google Data Arts Team, tô lại màu

CC0, của Quaternius: [cáo](https://poly.pizza/m/Bc97C66HKi), [hươu cái](https://poly.pizza/m/T6Cs7tmMHJ), [hươu đực](https://poly.pizza/m/tQdzbZ1Cmw), [sói](https://poly.pizza/m/P1gU3Qkr9r), [cừu](https://poly.pizza/m/C39AUXUUes) (thêm bước chân), [chó](https://poly.pizza/m/wcWiuEqwzq), [trâu](https://poly.pizza/m/a8PIIYwF7r) (thay sừng).

## Model cây

Cây lấy từ [Stylized Nature MegaKit](https://quaternius.com/packs/stylizednaturemegakit.html) của Quaternius (CC0): bốn cây lá rộng, ba cây thông, hai cây vặn và hai cây khô. `client/scripts/trees.py` rút gọn thân cành, tách lá thành từng tấm rời và làm thêm bản nhìn xa; cách chạy ghi ở đầu file. Tỉ lệ các loài trên từng bản đồ nằm ở bảng `MIX` trong `client/src/scene/trees.ts`.

Đá, bụi cây, hoa, dương xỉ, nấm và lau sậy cũng từ bộ này. Chúng chỉ là hình vẽ, không cản đường và không ảnh hưởng tới mô phỏng, nên đá tảng chỉ đặt dưới nước, còn trên cạn chỉ có đá thấp bước qua được. Hoa nở từ xuân tới hạ ở chỗ cỏ đủ dày và mất khi bị gặm trụi; nấm mọc cạnh gốc cây vào mùa thu; bụi cây đổi màu theo mùa. Số lượng trên từng bản đồ ở bảng `AMOUNT`, mùa của từng loại ở bảng `KINDS` trong `client/src/scene/Details.tsx`.

## Muốn chỉnh thử

Muốn nhiều hay ít thỏ hơn: chỉnh `SPECIES.rabbit.crowdLimit` (mạnh nhất, đang là 4; xuống 3 thì cáo dễ thiếu ăn), rồi `litter` và `birthCooldown`.

Mở `client/src/sim/config.ts`, ví dụ tăng `SPECIES.wolf.start` hoặc giảm `VEG.grassGrowth`, rồi chạy `npm run balance`.
Cùng một hạt giống luôn cho ra cùng một lịch sử, nên so sánh trước và sau được chính xác.
