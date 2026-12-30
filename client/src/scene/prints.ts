import type { Species } from '../sim/types';

/**
 * Dấu chân trên tuyết. Chỉ là hình vẽ: mô phỏng không biết tới chúng, và con thú không lần theo.
 * Các số đo tính cho con trưởng thành cỡ 1, theo ô đất.
 */
interface Gait {
  /** Bước dài bao nhiêu thì đặt chân một lần, và chân lệch khỏi đường giữa bao nhiêu */
  step: number;
  wide: number;
  /** Nửa dài và nửa rộng của một dấu */
  long: number;
  broad: number;
  /** Đi bằng cách nhảy: mỗi lần chạm đất để lại cả cụm bốn chân */
  hops?: boolean;
}
export const GAITS: Record<Species, Gait> = {
  rabbit: { step: 0.75, wide: 0.09, long: 0.135, broad: 0.074, hops: true },
  fox: { step: 0.34, wide: 0.06, long: 0.101, broad: 0.081 },
  deer: { step: 0.5, wide: 0.11, long: 0.135, broad: 0.095 },
  wolf: { step: 0.45, wide: 0.09, long: 0.135, broad: 0.108 },
  sheep: { step: 0.34, wide: 0.13, long: 0.108, broad: 0.088 },
  dog: { step: 0.38, wide: 0.08, long: 0.115, broad: 0.095 },
  frog: { step: 0.5, wide: 0.08, long: 0.068, broad: 0.054, hops: true },
  heron: { step: 0.4, wide: 0.05, long: 0.149, broad: 0.068 },
  buffalo: { step: 0.55, wide: 0.2, long: 0.189, broad: 0.176 },
  goat: { step: 0.36, wide: 0.1, long: 0.108, broad: 0.088 },
};

/** Nhảy xa hơn chừng này trong một khung hình là vừa tua thời gian, không phải đi bộ */
const LEAP = 4;
/** x, y, hướng, nửa dài, nửa rộng */
export const PRINT_STRIDE = 5;

/** Theo dõi từng con để đặt dấu đều theo quãng đường nó đi, không phụ thuộc số khung hình. */
export class Prints {
  private last = new Map<number, { x: number; y: number; left: boolean; seen: number }>();
  private turn = 0;
  data: Float32Array;
  count = 0;

  constructor(readonly most: number) {
    this.data = new Float32Array(most * PRINT_STRIDE);
  }

  clear() {
    this.last.clear();
    this.count = 0;
  }

  /** Gọi mỗi khung hình cho từng con; `marks` = chỗ này có tuyết để in dấu. */
  walk(id: number, species: Species, x: number, y: number, size: number, marks: boolean) {
    const from = this.last.get(id);
    if (!from || Math.hypot(x - from.x, y - from.y) > LEAP) {
      this.last.set(id, { x, y, left: id % 2 === 0, seen: this.turn });
      return;
    }
    from.seen = this.turn;
    const gait = GAITS[species];
    const step = gait.step * size;
    for (let far = Math.hypot(x - from.x, y - from.y); far >= step; far -= step) {
      const cos = (x - from.x) / far;
      const sin = (y - from.y) / far;
      from.x += cos * step;
      from.y += sin * step;
      from.left = !from.left;
      if (!marks) continue;
      const angle = Math.atan2(sin, cos);
      const put = (ahead: number, side: number, scale: number) =>
        this.add(from.x + (cos * ahead - sin * side) * size, from.y + (sin * ahead + cos * side) * size, angle, gait.long * size * scale, gait.broad * size * scale);
      if (gait.hops) {
        // Hai chân sau đáp ngang nhau phía trước, hai chân trước nhỏ hơn và nối đuôi phía sau.
        put(0.14, gait.wide, 1);
        put(0.14, -gait.wide, 1);
        put(-0.1, gait.wide * 0.3, 0.6);
        put(-0.24, -gait.wide * 0.3, 0.6);
      } else put(0, from.left ? gait.wide : -gait.wide, 1);
    }
  }

  private add(...print: [x: number, y: number, angle: number, long: number, broad: number]) {
    if (this.count < this.most) this.data.set(print, this.count++ * PRINT_STRIDE);
  }

  /** Vẽ xong một lượt: bỏ các dấu đã in và quên những con không còn. */
  flush() {
    this.count = 0;
    if (++this.turn % 300 === 0) for (const [id, p] of this.last) if (p.seen < this.turn - 300) this.last.delete(id);
  }
}

/** Dấu mờ đi bao nhiêu phần sau ngần này ngày; tuyết đang rơi thì lấp nhanh hơn nhiều. */
export const fadeOf = (days: number, snowfall: number) => Math.max(0, days) * (0.25 + snowfall * 0.8);
