# Thung Lũng Thở

Mô phỏng một thung lũng tự sống: cỏ và rừng mọc theo độ ẩm, đất và mùa; thỏ và hươu gặm cỏ, cáo săn thỏ, sói săn hươu theo bầy;
các quần thể tự tăng, giảm, tuyệt chủng hoặc được đàn di cư đưa trở lại.

Tiến độ và các giai đoạn tiếp theo: [TIEN_DO.md](TIEN_DO.md)

**Chơi thử:** https://giabao12-hali.github.io/thung-lung-simulator/

Một thế giới gồm bốn bản đồ chạy cùng lúc: thung lũng rừng, thảo nguyên, đầm lầy và núi tuyết. Bấm **Toàn cảnh** để xem cả bốn và chọn nơi muốn vào.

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

## Cấu trúc

```
client/src/
  sim/      Lõi mô phỏng, TypeScript thuần, không biết gì về đồ họa
    config.ts       Mọi con số cân bằng
    biomes.ts       Địa hình, khí hậu, cây cỏ riêng của từng bản đồ
    terrain.ts      Tạo địa hình, hồ, đường đi tới nước
    vegetation.ts   Cỏ, cây, độ ẩm, dinh dưỡng
    weather.ts      Các đợt thời tiết theo mùa, sét
    lineage.ts      Gia phả, tiểu sử, tin về con được yêu thích (chỉ ghi chép)
    names.ts        Tên có sẵn
    rivers.ts       Khoét sông từ núi xuống hồ, đặt chỗ cạn
    ice.ts          Hồ đóng băng, cách uống nước và giữ ấm mùa đông
    fire.ts         Cháy lan, tro, động vật tránh lửa
    habits.ts       Bốn vùng sống và tập tính từng loài theo mùa
    animals.ts      Vòng đời: đói, khát, già, sinh con; gọi bộ não của từng loài
    obstacles.ts    Vật cản đặc: thân cây, hàng rào, vách lán, máng, đống cỏ; đường vòng qua cổng; các con vật không chồng lên nhau
    hunters.ts      Bộ não sói và cáo: chấm điểm con mồi, vây, rình, rượt
    alpine.ts       Núi tuyết: vách đá, dê núi, lông đổi màu, thỏ vùi tuyết, cáo ăn phần mồi của sói
    grazers.ts      Bộ não hươu và thỏ: canh gác, báo động, chạy trốn, tìm chỗ ăn
    needs.ts        Nhu cầu chung: ăn, uống, chuyển vùng, tìm bạn đời
    body.ts         Di chuyển, tránh nước, tìm con vật ở gần
    world.ts        Vòng lặp, thống kê, di cư, biên niên sử
  worker/   Web Worker chạy mô phỏng và cầu nối với giao diện
  scene/    React Three Fiber và GLSL: địa hình, nước, cỏ, cây, động vật, ánh sáng, bóng đổ
  ui/       Bảng thông tin
client/scripts/models.py   Tải và gói model động vật thành src/scene/animals.bin
client/tests/     Test cân bằng và test tính đúng đắn
client/scripts/   sweep.ts: dò nhiều bộ tham số cùng lúc; flock.ts: đo đàn cừu, chó và sói ở thảo nguyên; marsh.ts: đo bùn, ếch, diệc và trâu ở đầm lầy; alpine.ts: đo thỏ tuyết, cáo tuyết, dê ở núi tuyết; solid.ts: đếm lần xuyên rào, lọt vào thân cây, kẹt đường; spin.ts: tìm con vật kẹt xoay vòng; hunts.ts: đo chiến thuật săn; seasons.ts: ai ở vùng nào, ăn gì, chết vì sao theo mùa; weather.ts: đo thời tiết, độ ẩm, các đám cháy
```

Luồng dữ liệu: worker gửi vị trí động vật 10 lần/giây và một texture 96×96 (cỏ, cây, độ ẩm, hang)
tối đa 5 lần/giây, kèm một texture lửa và tro. Shader đọc thẳng các texture đó để vẽ.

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

Chỉnh ở `config.ts`: `STALK` (rình, vây), `ALARM` (canh gác, trí nhớ về nơi nguy hiểm), `STRIKE` (cơ hội vồ trúng).

## Thời tiết

| | Khi nào | Đất và cây | Động vật |
|---|---|---|---|
| **Mưa** | Xuân nhiều nhất, hạ, thu | Đất ẩm lại; sườn núi giữ nước kém nhất | Con mồi khó nghe thú săn, thú săn khó đánh hơi |
| **Bão** | Xuân, hạ, thu | Mưa to, sét | Thỏ xuống hang, các loài khác nép vào rừng, trừ khi đói |
| **Hạn hán** | Hạ, đôi khi thu | Cỏ úa, hồ rút; ven hồ đỡ nhất, sườn núi nặng nhất | Khát nhanh hơn, dồn về bờ nước, thú săn tới phục ở đó |
| **Tuyết rơi** | Đông | | Tốn sức hơn |
| **Cháy** | Sét đánh chỗ khô, chủ yếu khi hạn | Trụi cây cỏ, để lại tro giúp mọc lại nhanh | Chạy tránh lửa, thỏ chui xuống hang |

Vì sao trời đổi (bấm **Vì sao?** trên màn hình để xem số đo lúc đó):

- **Bão:** hoặc nắng nung không khí ẩm cả ngày rồi trút xuống buổi chiều (giông nhiệt), hoặc khối khí lạnh đâm vào khí ấm ẩm.
- **Mưa, tuyết:** hơi nước bốc từ hồ và đất ẩm. Đất càng khô càng ít hơi nước, nên hạn dễ kéo theo hạn.
- **Cháy:** cần mồi (lá rụng mùa thu, cỏ úa, cây), đất khô và nguồn lửa. Nguồn lửa là sét, hoặc thân cây bị sét đánh âm ỉ 1–4 ngày rồi bùng lên.

Hồ mùa đông: băng dày dần từ bờ ra giữa. Hươu và sói phá được băng mỏng, con khác tìm mạch nước ấm hoặc ăn tuyết (tốn sức). Đi được trên băng dày, nhưng hươu trượt nhiều nhất và băng mỏng có thể sụt.

Sông chắn đường, con vật chỉ qua được ở các chỗ cạn (lội chậm, mưa to thì chờ). Nước chảy nên sông đóng băng chậm hơn hồ, còn chỗ cạn thì không đóng băng.

Chỉnh ở `config.ts`: `RIVER` (sông), `CLIMATE` (nhiệt độ), `ICE` (băng), `WEATHER.odds` (tần suất theo mùa), `WEATHER.days` (độ dài), `FIRE` (tốc độ lan, cỡ đám cháy).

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

## Muốn chỉnh thử

Muốn nhiều hay ít thỏ hơn: chỉnh `SPECIES.rabbit.crowdLimit` (mạnh nhất), rồi `litter` và `birthCooldown`.

Mở `client/src/sim/config.ts`, ví dụ tăng `SPECIES.wolf.start` hoặc giảm `VEG.grassGrowth`, rồi chạy `npm run balance`.
Cùng một hạt giống luôn cho ra cùng một lịch sử, nên so sánh trước và sau được chính xác.
