# Tiến độ

## V1: Map, terrain, cây cối, động vật (hoàn thành)

- [x] Thung lũng 96×96 sinh từ hạt giống: núi, đồng cỏ, hồ
- [x] Cỏ và cây mọc theo độ ẩm, dinh dưỡng, độ cao, mùa; cây gieo hạt và già đi
- [x] Thỏ: gặm cỏ, uống nước, trốn vào hang, đào hang, sinh sản
- [x] Cáo: săn đêm, tìm vùng nhiều mồi, ăn quả khi đói, sinh sản theo lượng mồi
- [x] Tuyệt chủng có ghi nguyên nhân; đàn di cư có thể đưa loài trở lại
- [x] Mùa và ngày đêm ở mức cơ bản (cây và động vật cần đến)
- [x] Mô phỏng chạy trong Web Worker; cỏ, nước, cây, đất vẽ bằng GLSL

- [x] Hươu đi đàn, gặm cả cây non nên ảnh hưởng tới rừng; sói săn theo bầy và chia mồi
- [x] Bấm vào một con vật để xem tình trạng và dõi theo
- [x] Bóng đổ thật theo mặt trời và mặt trăng

- [x] Bốn vùng sống: ven hồ, đồng cỏ, rừng, sườn núi; có ranh giới màu và bảng đếm trên màn hình
- [x] Mỗi loài đổi vùng ở, thức ăn và cách săn theo mùa; tích mỡ hoặc giấu mồi cho mùa đông

- [x] Giảm sinh sản của thỏ: số lượng còn hơn một phần ba so với trước, mô phỏng nhẹ hơn
- [x] Bóng đổ liền mạch suốt ngày đêm: nắng tắt dần ở chân trời rồi trăng mới lên, bóng núi không còn bị thủng
- [x] Tốc độ 0,5× để quan sát chậm; nút Dừng dừng cả nhịp chân, sóng nước và gió
- [x] Hết xoay vòng ở mép hồ: con vật chỉ chọn đích đi tới được bằng đường bộ, và xoay người dần

## V1.5: Tập tính và chiến thuật (hoàn thành)

- [x] Sói: chọn đầu đàn, chấm điểm từng con hươu, chia vai vây hai bên rồi rượt và đón đầu
- [x] Cáo: chọn thỏ xa hang hoặc mải ăn, rình thấp người, vồ bất ngờ, chờ ở miệng hang, tránh sói
- [x] Hươu: thay phiên đứng gác, báo động và chạy theo đàn, con non bám mẹ, hươu đực chắn cho con non
- [x] Thỏ: nằm im khi thú săn còn xa, báo động cho nhau, chạy về hang, chạy zíc zắc khi quá xa hang
- [x] Thỏ và hươu nhớ nơi đồng loại vừa bị bắt và tránh ăn ở đó một thời gian
- [x] Thẻ con vật kể ý định, con mồi, lý do chọn; vòng màu đánh dấu con mồi và cả bầy
- [x] Thông báo khi bầy sói đi săn, bấm để xem
- [x] Bảng Debug: xem hoặc tạo ngay từng hoạt động, tua tới mùa, sáng, đêm

Đã kiểm trên 18 thế giới × 12 năm: 17 giữ được mỗi loài trên 80% thời gian.
Thế giới 109 có cáo 76%. Ở vài thế giới thỏ có lúc biến mất một thời gian ngắn.

## V2: Thời tiết (hoàn thành)

- [x] Trời quang, mưa, bão, hạn hán, tuyết rơi thay nhau theo mùa; cùng hạt giống thì cùng thời tiết
- [x] Độ ẩm đất đến từ mưa thật; mỗi vùng giữ nước và chịu hạn khác nhau, hạn thì nước hồ rút
- [x] Sét đánh chỗ khô gây cháy; lửa lan theo gió, cây cỏ và độ ẩm, mưa dập lửa; tro giúp cỏ và rừng mọc lại
- [x] Động vật chạy tránh lửa, trú bão, dồn về bờ nước khi hạn; mưa làm thú săn khó đánh hơi còn con mồi khó nghe
- [x] Hình ảnh: mưa, tuyết, sét, lửa, khói, đất cháy, cỏ úa, cây nghiêng theo gió, trời u ám
- [x] Bảng Debug đổi thời tiết và đốt rừng; biên niên sử ghi lại hạn hán và cháy lớn
- [x] Thỏ chạy zíc zắc khi cách hang hơn 8 ô (trước là 12 ô nên gần như không bao giờ thấy)

Đã kiểm trên 36 thế giới × 12 năm: cả 36 giữ được mỗi loài trên 80% thời gian, thấp nhất 86%.

### V2.1: Nguyên nhân thật và mùa đông

- [x] Nhiệt độ theo mùa, giờ, mây và khối khí lạnh; hơi nước bốc từ hồ và đất rồi thành mưa
- [x] Bão có hai nguyên nhân: giông nhiệt buổi chiều (thấy mây dồn trước), hoặc khí lạnh gặp khí ấm
- [x] Cháy có nguyên nhân: sét đánh chỗ khô, hoặc thân cây âm ỉ rồi bùng lên; lá khô tích thành mồi lửa; lửa leo dốc nhanh hơn
- [x] Bấm "Vì sao?" để xem lý do và số đo; thông báo cháy và biên niên sử nêu nguyên nhân
- [x] Hồ đóng băng từ bờ ra giữa, đi lên được khi đủ dày, tan vào mùa xuân; có mạch nước ấm không đóng băng
- [x] Hươu và sói phá băng, thỏ và cáo tìm nước mở hoặc ăn tuyết; thỏ giữ ấm trong hang, hươu và sói nằm sát nhau
- [x] Băng trơn làm hươu chậm hẳn nên sói chuộng con đang trên băng; băng mỏng có thể sụt

Đã kiểm lại trên 36 thế giới × 12 năm: cả 36 đứng vững, loài thấp nhất có mặt 81% thời gian.

### V2.2: Sông

- [x] Hai con sông bắt nguồn từ sườn núi, tự tìm đường xuống dốc rồi đổ vào hồ; mỗi thung lũng một dáng khác
- [x] Lòng sông chắn đường, chỉ qua được ở chỗ cạn; lội thì chậm lại, mưa to thì không dám lội
- [x] Bốn loài biết tìm chỗ cạn: thú ăn cỏ sang khi bờ kia nhiều cỏ hơn, thú săn sang để dò mồi
- [x] Sông đóng băng chậm hơn hồ, chỗ cạn không đóng băng nên thành nơi uống nước mùa đông
- [x] Đất ven sông ẩm hơn; nước chảy theo dòng, sủi bọt chỗ dốc, đục khi mưa, cạn bớt khi hạn
- [x] Sửa lỗi con vật đổi ý qua lại khi chuyển vùng ở ranh giới hai vùng

Đã kiểm lại trên 36 thế giới × 12 năm: cả 36 đứng vững.

## V2.3: Gia phả và chuyện từng con (hoàn thành)

- [x] Mỗi con có tên, cha mẹ, ông bà, anh em cùng lứa, con cái; bấm vào tên để chuyển sang con đó, kể cả con đã chết
- [x] Chuyện đời: thoát thú săn, sinh con, mất con, đói lả, sụt băng, lội sông, thành đầu đàn, chết vì đâu
- [x] Đặt tên, đánh dấu yêu thích, báo tin khi con đó bị đuổi, sinh con, đói lả hoặc chết
- [x] Biên niên sử kể thêm về sói đầu đàn, dòng dõi đông nhất, bầy sói tách nhập, mùa đông khắc nghiệt nhất; bấm "Xem hết" để đọc lại
- [x] Chỉ ghi chép, không đổi hành vi: diễn biến trước và sau khi thêm giống hệt nhau

## V2.4: Lưu thung lũng (hoàn thành)

- [x] Tự lưu vào trình duyệt (IndexedDB) mỗi 15 giây, khi ẩn trang và ngay sau mỗi thay đổi của người chơi
- [x] Tải lại trang thì chạy tiếp thung lũng gần nhất, diễn ra y hệt như không hề dừng
- [x] Giữ nhiều thung lũng: mở, xóa (hỏi lại), tạo mới theo hạt giống
- [x] Hai tab cùng mở một thung lũng thì chỉ tab đầu ghi, tab sau báo cho người chơi biết

Chưa có: xuất ra tệp, đồng bộ giữa các máy (dự kiến cùng .NET và PostgreSQL).

## V3: Những vùng đất mới (hoàn thành)

Khung thế giới (hoàn thành):

- [x] Bốn bản đồ riêng: thung lũng rừng, thảo nguyên, đầm lầy, núi tuyết; mỗi nơi có địa hình, khí hậu, màu sắc riêng
- [x] Cả bốn chạy cùng lúc, kể cả khi đang xem nơi khác; lưu chung một bản
- [x] Màn hình toàn cảnh; bấm vào bản đồ để vào xem
- [x] Bản lưu cũ mở được, tự thêm ba bản đồ mới từ đúng ngày đó

Bên trong từng bản đồ:

- [x] V3.1 Thảo nguyên
  - [x] Cừu: sáng ra bãi cỏ, tối về lán, đổi bãi khi cỏ thưa, dồn cụm khi thấy sói, mùa đông ở lán ăn cỏ khô
  - [x] Chó chăn cừu: đi vòng canh đàn, lùa con đi lạc, chặn và đuổi sói; đêm tối và mưa thì khó phát hiện sói hơn
  - [x] Sói: cân nhắc giữa cừu và hươu, cử một con ra nhử chó, bị đuổi thì tránh đi một thời gian
  - [x] Lán có mái, rào, máng nước, đống cỏ khô cao thấp theo lượng còn lại
  - [x] Bảng Debug có nhóm "Đàn cừu và chó"; thế giới lưu từ trước tự có thêm lán và đàn cừu
- [x] V3.2 Đầm lầy
  - [x] Bùn ven nước: mưa làm lan rộng, hạn làm khô, giá lạnh làm cứng; hươu, sói lội chậm, trâu gần như không sao
  - [x] Ếch: bắt côn trùng, kêu gọi bạn, lặn trốn khi thấy diệc hoặc cáo, vùi mình trong bùn ngủ đông
  - [x] Diệc: đứng im rình ếch, lội từng bước, bắt cá khi ếch ngủ, bay giữa các bờ, đêm đậu trên cây
  - [x] Trâu nước: đi theo đàn, trưa nóng đầm bùn, đứng vòng che con non và húc lui sói; sói chỉ nhắm con non, già, yếu, lạc
  - [x] Nhóm Đầm lầy trong Debug, thế giới lưu từ trước được thêm ba loài mới
- [x] Model động vật low poly từ Poly Pizza, có bước chân thật, kèm mục ghi công
- [x] Vật cản thật: hàng rào, vách lán, máng, đống cỏ, thân cây chặn đường; ra vào lán qua cổng; cừu tới máng uống, tới đống cỏ ăn; các con vật nhường chỗ cho nhau
- [x] Thời gian trôi chậm lại một nửa ở mọi mức: 1× giờ là một ngày 20 giây, một năm 8 phút; rê chuột vào nút tốc độ để xem
- [x] V3.3 Núi tuyết
  - [x] Vách đá: dê đi vững, sói, hươu, cáo chậm hẳn; vẽ thành mảng đá lộ ra giữa tuyết
  - [x] Dê núi: thấy sói thì leo vách, đứng trên cao nhìn xuống, ngủ trên vách, ăn địa y; mùa thu dê đực húc nhau, đầu xuân sinh con; đông xuống thấp tìm cỏ thì dễ bị săn
  - [x] Thỏ tuyết: lông nâu mùa hè, trắng mùa đông, hợp màu nền thì khó bị thấy; xa hang thì vùi mình trong tuyết
  - [x] Cáo tuyết: đổi lông, nhảy bổ đầu xuống tuyết bắt thỏ và chuột, bám theo sói và ăn phần mồi sói bỏ lại
  - [x] Nhóm Núi tuyết trong Debug, thế giới lưu từ trước tự có thêm dê

## V4: Quyền năng của người chơi (hoàn thành)

- [x] Linh Khí: mỗi bản đồ có riêng, tối đa 100; đủ loài và đất càng xanh thì đầy càng nhanh
- [x] Giúp đỡ: Mưa lành (ẩm đất, dập lửa), Gieo mầm, Chữa lành một con vật, Kết giới che con mồi, Gọi đàn (đưa loài đã tuyệt chủng trở lại)
- [x] Thử thách: Gọi sét, Sao băng
- [x] Vòng nhắm bám theo mặt đất, hiệu ứng riêng cho từng quyền năng; nhắm sai chỗ thì báo vì sao và không mất Linh Khí
- [x] Biên niên sử và chuyện đời ghi lại việc người chơi làm; phép đang dở được lưu cùng thế giới
- [x] Không dùng quyền năng thì thế giới diễn ra y như trước
- [x] Nhìn thấy cây lớn lên: mầm một chỏm lá, cây non thân mảnh, cây lớn mọc thêm tán; lá ra dần vào xuân, rụng dần vào thu

## Nâng cấp đồ họa

- [x] Thay cây vẽ bằng code bằng 11 dáng cây của Quaternius, có bản gần và bản xa; vẫn lớn dần, đổi màu, rụng lá, phủ tuyết và cháy
- [x] Bỏ phần tính màu thừa trong lượt vẽ bóng để giữ tốc độ
- [x] Đá, bụi cây, hoa, dương xỉ, nấm, lau sậy trên mặt đất, theo mùa và theo từng bản đồ
- [x] Vẽ mặt đất sau cây cỏ, bớt ngọn cỏ và cập nhật bóng thưa hơn khi nhìn xa để giữ tốc độ
- [x] Mặt nước: sóng theo gió, dòng chảy ở cửa sông, soi bóng núi và cây, sóng bạc đầu khi bão
- [x] Vòng nước: mưa và tuyết tan dồn về sông, sông dâng trễ rồi đổ vào hồ; sương mù lúc gần sáng
- [x] Áp suất và bản đồ vùng: bốn bản đồ chung một vùng, bão đi từ nơi này sang nơi khác, có dự báo
- [x] Hướng dẫn cho người mới: tám bước tự làm ngay trong game, và bảng Cách chơi để xem lại
- [x] Gom các bảng theo dõi vào một thanh bên mở bằng nút ba gạch; hướng dẫn chín bước nằm ở góc, thu nhỏ được
- [x] Sửa lỗi con vật kẹt sau đống cỏ khô trong sân lán, khiến cả đàn cừu có thể chết đói
- [ ] Bóng mềm hơn ở gốc cây, thêm vân cho đất và vách núi

## V5.0: Lưu, tải và so sánh các thế giới (xong, máy chủ chạy trên Render và Neon)

- [x] .NET Web API và PostgreSQL: lưu, liệt kê, tải, xóa; test chạy với PostgreSQL thật
- [x] Mã người chơi ngẫu nhiên thay cho tài khoản, dùng được ở nhiều máy
- [x] Bản trên mạng đã đổi từ nơi khác thì hỏi giữ bản nào, không âm thầm ghi đè
- [x] So sánh hai thế giới: đường số con từng loài qua các mùa, loài nào mất vào năm nào
- [x] Giới hạn số bản, dung lượng và số lần gọi để vừa gói miễn phí
- [x] Tạo database trên Neon, máy chủ trên Render, đặt `API_URL` trên GitHub (các bước trong README)

## Giải thích hệ sinh thái (V5.1 xong, V5.2 xong phần không cần AI)

Nguyên tắc chung: **code tính ra bằng chứng, AI chỉ kể lại**. AI không được tự nghĩ ra số liệu hay nguyên nhân, không thay đổi thế giới, và game vẫn chơi đủ khi không có AI. Khóa API chỉ nằm trên máy chủ.

### V5.1 World Analytics: thống kê dữ liệu thế giới (không cần AI)

- [x] 5.1a Ghi sổ mỗi ngày cho từng loài: số sinh, số chết theo từng nguyên nhân, bị loài nào bắt, số di cư tới; kèm nhiệt độ, mưa, độ ẩm đất, băng, cháy. Bản lưu cũ vẫn mở được, sổ bắt đầu từ lúc mở
- [x] 5.1b Gộp sổ theo mùa và năm khi đã cũ, để bản lưu không phình ra
- [x] 5.1c Bảng Thống kê: số con, sinh và chết, nguyên nhân chết, thú săn so với con mồi, thời tiết; chọn được khoảng thời gian
- [x] 5.1d Tự phát hiện sự kiện đáng chú ý: bùng nổ, sụt giảm, tuyệt chủng, phục hồi, lệch cân bằng

Xong khi: số đầu kỳ + sinh + di cư - chết = số cuối kỳ với mọi loài, mọi ngày; và cùng một hạt giống vẫn diễn ra y như trước khi có sổ.

### V5.2 Ecosystem Analyst: giải thích hiện tượng

- [x] 5.2a Bộ tìm nguyên nhân bằng code: với mỗi sự kiện, xếp hạng các nguyên nhân kèm số liệu (ví dụ thỏ giảm 40%: 62% do cáo, cỏ thấp hơn mùa trước)
- [x] 5.2b Nút "Vì sao?" ở mỗi sự kiện, hiện lời giải thích viết sẵn từ bằng chứng; chạy được khi không có mạng
- [ ] 5.2c Máy chủ gọi AI để kể lại bằng chứng đó cho dễ hiểu; nhớ câu trả lời cũ, có trần chi phí mỗi ngày và mỗi người
- [ ] 5.2d Kiểm tra câu trả lời: số không có trong bằng chứng thì bỏ, quay về lời viết sẵn

Xong khi: các tình huống dựng sẵn (hạn hán, cháy, quá nhiều cáo, mùa đông dài) đều được chỉ đúng nguyên nhân chính.

### V5.3 Naturalist Chat: hỏi đáp về thế giới

- [ ] 5.3a Bộ công cụ chỉ đọc cho AI: tra số con, tra sổ, tra sự kiện, tra một con vật, tra thời tiết
- [ ] 5.3b Khung chat, câu trả lời hiện dần, có câu hỏi gợi ý
- [ ] 5.3c Bấm vào tên con vật hoặc mốc thời gian trong câu trả lời để xem trong game
- [ ] 5.3d Ngoài phạm vi hoặc thiếu dữ liệu thì nói không biết; giới hạn số câu mỗi ngày

Xong khi: đạt bộ câu hỏi mẫu có đáp án tính sẵn, gồm cả câu cố tình hỏi điều không có trong dữ liệu.

### V5.4 What-if Simulation: so sánh các kịch bản (phần lõi không cần AI)

- [ ] 5.4a Tách thế giới hiện tại thành bản sao chạy ngầm trong worker riêng, không đụng tới bản đang chơi
- [ ] 5.4b Kịch bản: thêm hoặc bớt một loài, hạn hán, mùa đông khắc nghiệt, cháy, không làm gì
- [ ] 5.4c Chạy mỗi kịch bản nhiều lần với ngẫu nhiên khác nhau, báo khoảng dao động thay vì một con số
- [ ] 5.4d Xem kết quả bằng bảng So sánh của V5.0; AI tóm tắt điểm khác nhau

Xong khi: chạy kịch bản không làm đổi thế giới đang chơi, và "không làm gì" cho kết quả khớp với việc chơi tiếp.

### V5.5 World Chronicle AI: báo cáo lịch sử thế giới

- [ ] 5.5a Chọn cột mốc từ sổ, sự kiện, gia phả và biên niên sử; chia thành các thời kỳ
- [ ] 5.5b AI viết từng chương từ các cột mốc, kèm biểu đồ và nhân vật nổi bật
- [ ] 5.5c Đọc trong game, tải về file, lưu cùng thế giới trên mạng

Xong khi: mỗi chuyện trong báo cáo đều dẫn về một cột mốc có thật.

## V6: Nhập vai

- [x] **6.1** Nhập vai thỏ: camera sau lưng, đi, chạy, ăn, uống, chui hang, thoát ra lúc nào cũng được
  - [x] Mũi tên chỉ hang và nước gần nhất
  - [x] Cây và cỏ che trước con thỏ thì trong đi hoặc rạp xuống
  - [x] Màn hình khi chết, nhập vai tiếp con khác
  - [x] Cần điều khiển và nút bấm trên điện thoại
- [x] **6.2** Cảm giác bị săn: sức bền, tiếng động, cảnh báo hướng nguy hiểm, bụi cỏ để nấp
  - [x] Sức bền: chạy 5 giây thì hụt hơi, nghỉ mới chạy lại được; chạy đỡ tốn sức lực hơn trước
  - [x] Tiếng động và chỗ nấp quyết định thú săn nhận ra từ bao xa
  - [x] Mũi tên chỉ hướng thú săn, ba mức: ở gần, đang rình, đang đuổi
  - [x] Rẽ gấp để né cú vồ, nằm im trong cỏ cao để nó mất dấu
- [x] **6.3** Trọn một đời: tìm bạn đời, sinh con, chết, sống tiếp bằng con mình
  - [x] Mũi tên chỉ bạn đời và con; nói rõ vì sao chưa kết đôi được
  - [x] Chết thì thế giới dừng, chọn con, cháu hoặc bạn đời đang mang thai để sống tiếp
  - [x] Đếm đời thứ mấy của dòng họ
- [x] **6.4** Các loài khác: cáo và sói đi săn, hươu theo đàn, diệc bay
  - [x] Rón rén, vồ, vồ hụt mất sức; dấu trên đầu con mồi báo đã vào tầm
  - [x] Sói đầu đàn gọi bầy vây con mồi, bắt được thì chia
  - [x] Hươu gọi đàn đi theo hoặc báo động có sói
  - [x] Diệc bay qua nước và rừng, tự đáp vào bờ, đứng im rồi mổ ếch
  - [x] Camera, nút bấm và chỉ đường riêng cho từng loài
- [x] **6.5** Góc nhìn từ mắt, mỗi loài thấy một kiểu
  - [x] Phím V hoặc nút bấm để đổi góc nhìn, giữ nguyên khi sống tiếp đời sau
  - [x] Độ rộng, màu, độ nét và mắt đêm riêng cho năm loài
  - [x] Cáo và sói thấy con động đậy, diệc nhìn xuyên nước, thỏ trong hang nhìn qua cửa hang
  - [x] Mắt thường: đứng ở mắt con vật nhưng thấy như người
  - [x] Mép bóng đổ mượt hơn khi nhìn sát đất

## V7 Di truyền

- [x] **7.1** Gen và di truyền: chân, mắt, lông thay đổi qua các đời
  - [x] Con lấy trung bình của cha và mẹ, cộng một chút đột biến
  - [x] Gen nào cũng có lợi và có giá: chân nhanh, mắt tinh thì tốn sức; lông dày thì chịu nóng kém
  - [x] Thẻ con vật cho biết gen so với mức thường của loài
  - [x] Bản lưu cũ mở được, mỗi con được cho một bộ gen
- [x] **7.2** Xem tiến hóa: biểu đồ gen của từng loài qua các năm, so bốn bản đồ, ghi vào biên niên sử
  - [x] Sổ gen ghi ba ngày một lần, giữ khoảng 100 năm
  - [x] Bảng Thống kê: ba biểu đồ chân, mắt, lông, mỗi bản đồ một đường, kèm bảng số
  - [x] Biên niên sử kể khi cả loài đã đổi từ 7% trở lên
- [x] **7.3** Nhìn thấy được: lông dày hay mỏng, chân dài hay ngắn hiện ra trên con vật
  - [x] Chân dài ra hay ngắn lại, thân nâng theo, bàn chân không bị nhấc khỏi mặt đất
  - [x] Lông phồng hay xẹp ở thân, cổ và đuôi, không đụng đầu, sừng và cẳng chân
- [x] **7.4** Chọn giống: thấy gen của bạn đời khi nhập vai, chọn con nối dõi theo gen
  - [x] Bảng so gen của mình với bốn con hợp ở gần và mức của con sinh ra; bấm hoặc phím T để chọn
  - [x] Bảng sống tiếp ghi gen từng con, xếp theo chân, mắt hoặc lông

## V8 Ký ức của đất

- [x] **8.1** Lối mòn: thú đi nhiều thì cỏ rạp thành đường, bỏ lâu thì cỏ mọc lại
  - [x] Từng loài giẫm nặng nhẹ khác nhau; đất ẩm mau lành, mùa đông giữ nguyên
  - [x] Thú ưu tiên đi theo đường có sẵn mà không phải đi xa hơn
  - [x] Đường đất hiện trên mặt đất, cỏ và hoa thưa dần rồi mất
  - [x] Biên niên sử ghi lần đầu có lối mòn; bản lưu cũ mở được
  - [x] Dấu chân in trên tuyết, tuyết rơi thì lấp dần
- [x] **8.2** Thú săn học cách rình bên lối mòn đông thú qua lại
  - [x] Cáo và bầy sói nằm im bên đường, mồi tới gần mới lao ra
  - [x] Mỗi con nhớ chỗ rình tốt, bỏ chỗ vắng; con non học từ mẹ
  - [x] Chỗ rình hiện trên bản đồ và thẻ con vật; xem được trong Debug
- [x] **8.3** Ký ức về cái chết: con mồi tránh nơi đồng loại từng bị săn, cỏ ở đó mọc cao trở lại
  - [x] Càng nhiều con chứng kiến thì nhớ càng rõ, rồi phai dần; đói lả thì đành liều
  - [x] Chỗ ăn, đường đi và bãi thả cừu đều né nơi đó
  - [x] Nơi bị tránh hiện trên bản đồ, thẻ con vật và Debug; biên niên sử ghi lần đầu cỏ mọc lại

## V9 Con người

- [x] **9.1** Người chăn cừu ở thảo nguyên
  - [x] Nhà lớn cách xa lán, có xe nông trại để đi mở cổng, dẫn đàn và chở cỏ
  - [x] Một ngày đêm dài gấp đôi (40 giây ở 1×), một năm vẫn 8 phút, để đàn cừu có trọn buổi ngoài đồng
  - [x] Nếp sống: sáng mở cổng dắt đàn ra, chiều đếm cừu về, tối ngủ
  - [x] Cắt cỏ ngoài đồng gánh về làm cỏ khô cho mùa đông, thay cho cỏ khô tự đầy
  - [x] Mưa to thì về trú, mùa đông ghé chăm đàn, cháy thì chạy
  - [x] Người, nhà, đèn cửa sổ và khói bếp; thẻ thông tin, Debug, biên niên sử; bản lưu cũ mở được
- [x] **9.2** Người và sói
  - [x] Thấy sói hoặc nghe chó sủa thì chạy ra xua; đêm đang ngủ có khi không nghe thấy
  - [x] Đèn canh ở cổng lán: sói ngại, chó thấy xa hơn; mưa to thì không có đèn
  - [x] Đếm đàn mới biết mất cừu; nhớ tên, thức canh mấy đêm, tránh bãi đó
  - [x] Thỏ, hươu, cáo, sói sợ hoặc quen dần với người, truyền một phần cho con
  - [x] Thẻ thông tin, Debug, biên niên sử; bản lưu cũ mở được
- [x] **9.3** Thái độ và điềm báo
  - [x] Mỗi người một tính khí; giận sói tăng khi mất cừu, nguôi dần khi yên ổn; ba mức hiền hòa, dè chừng, căm ghét
  - [x] Căm ghét thì đi tìm bầy sói mà xua, hiếm khi giết, không làm sói tuyệt chủng
  - [x] Người hiểu quyền năng của người chơi thành điềm; lặp lại nhiều thì mất thiêng
  - [x] Quyền năng mới: Sương mù
- [x] **9.4** Tiều phu ở rừng, người đánh cá ở đầm lầy, kiểm lâm ở núi tuyết
  - [x] Tiều phu chặt cây già, vác củi, trồng cây non; đống củi cạnh nhà cao thấp theo kho
  - [x] Người đánh cá chèo thuyền, thả lưới; cá vơi và mọc lại; diệc, ếch tránh thuyền
  - [x] Kiểm lâm đi tuần, theo dấu chân cứu con vật kiệt sức
  - [x] Điềm lạ ở chỗ đang làm thì thành chốn thiêng, một năm không đụng tới
  - [x] Nhà, thẻ thông tin, Debug, biên niên sử; bản lưu cũ mở được
