import { GENES, SPECIES } from './config';
import { Rng } from './rng';
import type { Animal, World } from './types';

/**
 * Mỗi con vật mang ba gen, 1 là mức thường của loài. Gen nào cũng có cái giá của nó, nên không có hướng nào
 * lúc nào cũng tốt: con nào hợp nơi mình sống thì đẻ được nhiều hơn, và cả đàn đổi dần theo.
 */
export interface Genes {
  /** Đi và chạy nhanh hơn, nhưng tốn sức hơn */
  speed: number;
  /** Thấy xa hơn, nhưng tốn sức hơn một chút */
  sight: number;
  /** Lông dày: đỡ tốn sức khi lạnh, nhưng mau khát khi nóng */
  coat: number;
}
export const ALL_GENES = ['speed', 'sight', 'coat'] as const satisfies readonly (keyof Genes)[];

const limit = (v: number) => Math.min(GENES.max, Math.max(GENES.min, v));

/** Gen được bốc bằng bộ ngẫu nhiên riêng, tính từ hạt giống và số của con vật, nên không làm lệch thời tiết hay cây cỏ. */
function dice(w: World, id: number) {
  const rng = new Rng(Math.imul(w.seed ^ 0x6e3a, 0x9e3779b1) ^ Math.imul(id, 0x85ebca6b) ^ (w.biome.charCodeAt(0) << 16));
  /** Gần giống phân phối chuẩn: lệch ít thì hay gặp, lệch nhiều thì hiếm */
  return (spread: number) => (rng.next() + rng.next() + rng.next() + rng.next() - 2) * Math.sqrt(3) * spread;
}

/** Con đầu tiên của dòng họ: có từ đầu hoặc từ ngoài núi tới */
export function founder(w: World, id: number): Genes {
  const off = dice(w, id);
  return { speed: limit(1 + off(GENES.founder)), sight: limit(1 + off(GENES.founder)), coat: limit(1 + off(GENES.founder)) };
}

/** Đàn từ ngoài núi tới là họ hàng của đàn còn sống ở đây, nên gen cũng gần giống; không còn con nào thì như lúc đầu. */
export function migrant(w: World, a: Animal): Genes {
  const kin = w.animals.filter((b) => b.species === a.species && b !== a);
  if (!kin.length) return a.genes;
  const mean = (g: keyof Genes) => kin.reduce((n, b) => n + b.genes[g], 0) / kin.length;
  return inherit(w, a.id, { speed: mean('speed'), sight: mean('sight'), coat: mean('coat') }, null);
}

/** Trung bình của cha và mẹ, cộng một chút đột biến. Không rõ cha thì lấy theo mẹ. */
export function inherit(w: World, id: number, mother: Genes, father: Genes | null): Genes {
  const off = dice(w, id);
  const mix = (g: keyof Genes) => limit((mother[g] + (father ?? mother)[g]) / 2 + off(GENES.mutation));
  return { speed: mix('speed'), sight: mix('sight'), coat: mix('coat') };
}

export const walkOf = (a: Animal) => SPECIES[a.species].walk * a.genes.speed;
export const runOf = (a: Animal) => SPECIES[a.species].run * a.genes.speed;
export const visionOf = (a: Animal) => SPECIES[a.species].vision * a.genes.sight;

/** Sức tốn thêm để nuôi đôi chân nhanh và đôi mắt tinh; 1 là mức thường */
export const upkeep = (g: Genes) => g.speed ** GENES.speedCost * g.sight ** GENES.sightCost;
/** Phần cái lạnh còn lọt qua lông */
export const chill = (g: Genes) => Math.max(0, 1 - (g.coat - 1) * GENES.warmth);
/** Mức khát và mệt khi trời nóng: lông dày thì nhiều hơn, lông mỏng thì đỡ */
export const swelter = (g: Genes, temp: number) => Math.max(0.5, 1 + (g.coat - 1) * GENES.stuffy * Math.min(1, Math.max(0, (temp - GENES.hotFrom) / 10)));
