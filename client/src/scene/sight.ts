import type { Rideable } from '../sim/config';

/** Một loài nhìn thế giới ra sao, dựa trên những gì người ta biết về mắt của nó */
export interface Sight {
  /** Nửa góc nhìn ngang, radian. Thỏ thật thấy gần trọn vòng, nhưng ép hết lên màn hình phẳng thì méo quá. */
  wide: number;
  /** Loại màu không thấy: 'red' mù đỏ (thỏ, hươu), 'green' lẫn đỏ với lục (chó, cáo, sói), null là thấy đủ */
  blind: 'red' | 'green' | null;
  /** Độ rực của màu, 1 là như mắt người */
  vivid: number;
  /** Màu xanh lam sáng hơn: mắt hươu và chim để lọt cả tia cực tím */
  blue: number;
  /** Độ nhòe ở chỗ nét nhất và ở rìa, theo phần nghìn chiều cao màn hình */
  blur: [center: number, edge: number];
  /** Nét theo một dải ngang chân trời thay vì một điểm ở giữa */
  streak: boolean;
  /** Đêm sáng thêm mấy lần */
  night: number;
  /** Nhìn xuyên mặt nước, bớt chói */
  water: number;
  /** Con nào đang động đậy thì nổi lên, trong tầm này */
  motion: number;
  /** Mắt cao bao nhiêu và nhô ra trước bao nhiêu so với tâm con vật đã lớn */
  high: number;
  front: number;
  /** Cỏ trước mặt rạp xuống bao nhiêu */
  parting: number;
  says: string;
}

const deg = Math.PI / 180;
export const SIGHTS: Record<Rideable, Sight> = {
  rabbit: { wide: 66 * deg, blind: 'red', vivid: 0.9, blue: 1.05, blur: [1.1, 2.4], streak: true, night: 2.2, water: 0, motion: 0, high: 0.85, front: 0.3, parting: 0.8, says: 'Mắt thỏ: thấy rất rộng nhưng hơi nhòe, không thấy màu đỏ, đêm vẫn rõ' },
  deer: { wide: 62 * deg, blind: 'red', vivid: 1, blue: 1.3, blur: [0, 2.6], streak: true, night: 2.8, water: 0, motion: 0, high: 2.2, front: 0.8, parting: 0.5, says: 'Mắt hươu: rộng, nét nhất dọc chân trời, màu xanh lam sáng, không thấy màu đỏ' },
  fox: { wide: 48 * deg, blind: 'green', vivid: 0.85, blue: 1, blur: [0, 3], streak: false, night: 3.4, water: 0, motion: 16, high: 1, front: 0.5, parting: 0.8, says: 'Mắt cáo: nhìn đêm rất tốt, con gì động đậy ở gần thì nổi lên, lẫn đỏ với lục' },
  wolf: { wide: 50 * deg, blind: 'green', vivid: 0.75, blue: 1, blur: [0, 2.2], streak: false, night: 2.6, water: 0, motion: 32, high: 1.45, front: 0.7, parting: 0.6, says: 'Mắt sói: thấy con mồi động đậy từ rất xa, lẫn đỏ với lục' },
  heron: { wide: 52 * deg, blind: null, vivid: 1.25, blue: 1.12, blur: [0, 0], streak: false, night: 0, water: 1, motion: 0, high: 1.9, front: 0.3, parting: 0.6, says: 'Mắt diệc: rất nét, màu rực, nhìn xuyên mặt nước, ếch nổi hẳn lên; đêm thì kém' },
};

/** Màn hình dọc thì thu hẹp góc ngang, để chiều cao không vượt quá chừng này (tang nửa góc) */
const TALLEST = 1.15;
/** Trộn giữa phối cảnh thường (0) và hình trụ (1) theo chiều dọc: giữa hai kiểu thì rìa ít méo nhất */
export const BEND = 0.5;

/**
 * Ống kính phải vẽ rộng bao nhiêu để sau khi uốn thành hình trụ thì vừa kín màn hình.
 * Phối cảnh thường kéo giãn hai bên rất mạnh khi góc rộng, nên phải uốn lại.
 */
export function lensFor(wide: number, aspect: number) {
  const half = Math.min(wide, TALLEST * aspect);
  const tall = half / aspect;
  const top = tall * (1 + BEND * (1 / Math.cos(half) - 1));
  return { half, tall, top, fov: (Math.atan(top) * 2) / deg, aspect: Math.tan(half) / top };
}

/** Điểm trên màn hình (-1..1) lấy màu từ điểm nào của ảnh vừa vẽ; shader làm đúng phép này. */
export function bend(x: number, y: number, lens: { half: number; tall: number; top: number }): [number, number] {
  const a = x * lens.half;
  return [Math.tan(a) / Math.tan(lens.half), (y * lens.tall * (1 + BEND * (1 / Math.cos(a) - 1))) / lens.top];
}
