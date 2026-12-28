/** Tên có sẵn cho mọi con vật; người chơi đặt lại được. */
const NAMES = `Sương Mai|Mây Trắng|Lá Phong|Hạt Dẻ|Gió Đông|Nắng Hạ|Cỏ May|Mưa Bụi|Đá Cuội|Trăng Non|Hoa Mận|Rêu Xanh
Bông Lau|Tuyết Đầu|Suối Nhỏ|Khói Lam|Sao Hôm|Mầm Non|Bồ Công|Quế Chi|Vỏ Sò|Hồ Thu|Nâu Đất|Chớp Bể
Sim Tím|Thông Già|Lửa Than|Ráng Chiều|Mộc Lan|Sỏi Trắng|Bình Minh|Cúc Dại|Hạt Mưa|Gỗ Sồi|Đồi Gió|Mật Ong
Trà My|Đêm Sao|Lúa Mạch|Băng Mỏng|Dẻ Gai|Ban Trắng|Mây Chiều|Sấm Xa|Dương Xỉ|Nấm Hương|Hổ Phách|Sen Cạn
Cát Vàng|Bụi Phấn|Măng Tre|Đào Phai|Vân Sam|Tro Ấm|Sông Con|Nhài Đêm|Gừng Núi|Phù Sa|Mận Gai|Sớm Mai
Bách Tùng|Hạ Vàng|Lông Tơ|Đông Chí|Cánh Bèo|Me Rừng|Than Đá|Lan Rừng|Khoai Lùi|Tầm Xuân|Lá Úa|Núi Sương`.split(/[|\n]/);

/** Tên chưa con nào còn sống đang dùng; hết tên thì thêm số, ví dụ "Gió Đông 2". */
export function freshName(id: number, taken: Set<string>): string {
  for (let round = 1; ; round++) {
    for (let k = 0; k < NAMES.length; k++) {
      const name = NAMES[(id * 31 + k) % NAMES.length] + (round > 1 ? ` ${round}` : '');
      if (!taken.has(name)) return name;
    }
  }
}
