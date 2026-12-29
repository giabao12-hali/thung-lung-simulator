import type { Creature } from './creatures';

/** Gen hiện ra trên thân mạnh hơn trong số liệu một chút, để nhìn từ trên cao vẫn nhận ra: chân nhanh hơn 10% thì dài hơn 14%. */
const LEGS = 1.4;
const COAT = 1.4;
/** Lông mỏng thì chỉ xẹp đi một ít, xẹp hẳn thì thân bị lộn ra ngoài */
const SHED = 1.1;

interface Figure {
  /** Chân dài tới độ cao này; phía trên chỉ được nâng lên chứ không dài ra */
  hip: number;
  /** Lông dày phủ từ mức này trở lên, không phủ cẳng chân */
  belly: number;
  /** Từ đây ra trước là đầu, không phủ lông dày */
  face: number;
  /** Trên mức này là tai, sừng, gạc */
  top: number;
}
const FIGURES: Record<Creature, Figure> = {
  rabbit: { hip: 0.15, belly: 0.12, face: 0.16, top: 0.45 },
  fox: { hip: 0.3, belly: 0.3, face: 0.42, top: 0.9 },
  deer: { hip: 0.68, belly: 0.72, face: 0.42, top: 1.45 },
  wolf: { hip: 0.36, belly: 0.38, face: 0.58, top: 1.15 },
  sheep: { hip: 0.27, belly: 0.27, face: 0.3, top: 0.95 },
  dog: { hip: 0.38, belly: 0.42, face: 0.42, top: 1.3 },
  frog: { hip: 0.07, belly: 0.1, face: 0.1, top: 0.4 },
  heron: { hip: 0.45, belly: 0.6, face: 0.12, top: 1.2 },
  buffalo: { hip: 0.42, belly: 0.5, face: 0.5, top: 1.3 },
  goat: { hip: 0.3, belly: 0.32, face: 0.3, top: 0.95 },
  stag: { hip: 0.7, belly: 0.8, face: 0.55, top: 1.6 },
  // Đang bay thì chân duỗi ra sau và cánh phải giữ nguyên bề dày.
  stork: { hip: 0, belly: 0, face: -9, top: 0 },
};

export const hipOf = (name: Creature) => FIGURES[name].hip;

/** Chân dài thêm mấy phần và lông phồng thêm mấy phần, từ gen của con vật */
export const legsOf = (speed: number) => (speed - 1) * LEGS;
export const furOf = (coat: number) => (coat - 1) * (coat > 1 ? COAT : SHED);

const ramp = (from: number, to: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/**
 * Mỗi đỉnh sẽ bị đẩy về đâu khi lông dày gấp đôi, tính từ tư thế đầu tiên (`poses` có bốn số mỗi đỉnh).
 * Các đỉnh trùng chỗ được đẩy như nhau, nếu không thân sẽ nứt ra ở chỗ đổi màu.
 */
export function furMap(name: Creature, poses: Float32Array, count: number, index: ArrayLike<number> | null): Float32Array {
  const { belly, face, top } = FIGURES[name];
  const spot = new Map<string, number>();
  const group = new Uint32Array(count);
  for (let i = 0; i < count; i++) {
    const key = [0, 1, 2].map((k) => Math.round(poses[i * 4 + k] * 2000)).join();
    group[i] = spot.get(key) ?? i;
    spot.set(key, group[i]);
  }
  const normal = new Float32Array(count * 3);
  const corners = index?.length ?? count;
  for (let t = 0; t < corners; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => group[index ? index[t + k] : t + k]);
    const edge = (p: number, k: number) => poses[p * 4 + k] - poses[a * 4 + k];
    for (let k = 0; k < 3; k++) {
      const [u, v] = [(k + 1) % 3, (k + 2) % 3];
      const n = edge(b, u) * edge(c, v) - edge(b, v) * edge(c, u);
      for (const p of [a, b, c]) normal[p * 3 + k] += n;
    }
  }
  const cover = (i: number) => {
    const [x, y] = [poses[i * 4], poses[i * 4 + 1]];
    return ramp(belly, belly * 1.4, y) * (1 - ramp(face - 0.14, face + 0.08, x)) * (1 - ramp(top * 0.92, top, y));
  };
  // Lông dày theo bề ngang của thân ở chỗ đó, nên thỏ và trâu phồng cùng tỉ lệ, và đuôi mảnh không xẹp quá bề dày của nó.
  const near = top * 0.08;
  const girth = (i: number) => {
    let wide = 0;
    for (let j = 0; j < count; j++) {
      if (Math.abs(poses[j * 4] - poses[i * 4]) < near && Math.abs(poses[j * 4 + 1] - poses[i * 4 + 1]) < near) wide = Math.max(wide, Math.abs(poses[j * 4 + 2]));
    }
    return wide;
  };
  const fur = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const g = group[i];
    const size = Math.hypot(normal[g * 3], normal[g * 3 + 1], normal[g * 3 + 2]);
    const amount = cover(g);
    if (!size || !amount) continue;
    // Chỗ nhiều chỗ ít cho ra vẻ xù.
    const tuft = 0.7 + 0.6 * ((g * 0.618) % 1);
    const thick = amount * girth(g) * tuft;
    for (let k = 0; k < 3; k++) fur[i * 3 + k] = (normal[g * 3 + k] / size) * thick;
  }
  return fur;
}
