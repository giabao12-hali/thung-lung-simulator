import { residents, BIOMES } from './biomes';
import { dayOf, nameIn } from './calendar';
import { record } from './chronicle';
import { DAYS_PER_YEAR, GENES, SPECIES } from './config';
import { Rng } from './rng';
import type { Animal, GeneSample, Species, World } from './types';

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

function average(list: Animal[]): Genes {
  const mean = (g: keyof Genes) => list.reduce((n, b) => n + b.genes[g], 0) / list.length;
  return { speed: mean('speed'), sight: mean('sight'), coat: mean('coat') };
}

/** Đàn từ ngoài núi tới là họ hàng của đàn còn sống ở đây, nên gen cũng gần giống; không còn con nào thì như lúc đầu. */
export function migrant(w: World, a: Animal): Genes {
  const kin = w.animals.filter((b) => b.species === a.species && b !== a);
  return kin.length ? inherit(w, a.id, average(kin), null) : a.genes;
}

/** Gen con sinh ra sẽ xoay quanh mức này */
export const blend = (p: Genes, q: Genes): Genes => ({ speed: (p.speed + q.speed) / 2, sight: (p.sight + q.sight) / 2, coat: (p.coat + q.coat) / 2 });

/** Trung bình của cha và mẹ, cộng một chút đột biến. Không rõ cha thì lấy theo mẹ. */
export function inherit(w: World, id: number, mother: Genes, father: Genes | null): Genes {
  const off = dice(w, id);
  const mean = blend(mother, father ?? mother);
  const mix = (g: keyof Genes) => limit(mean[g] + off(GENES.mutation));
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

const round = (v: number) => Math.round(v * 1000) / 1000;

export function geneSample(w: World): GeneSample {
  const means: GeneSample['means'] = {};
  for (const s of residents(w.biome)) {
    const list = w.animals.filter((a) => a.species === s);
    if (!list.length) continue;
    const { speed, sight, coat } = average(list);
    means[s] = { speed: round(speed), sight: round(sight), coat: round(coat) };
  }
  return { day: Math.round(dayOf(w.tick)), means };
}

const TURNED: Record<keyof Genes, [more: string, less: string]> = {
  speed: ['chạy nhanh hơn', 'chạy chậm hơn'],
  sight: ['mắt tinh hơn', 'mắt kém hơn'],
  coat: ['lông dày hơn', 'lông mỏng hơn'],
};

/** Mỗi cuối ngày: ghi sổ gen. Chỉ đọc con vật và không dùng số ngẫu nhiên, nên không đổi diễn biến. */
export function logGenes(w: World, day: number) {
  if (day % GENES.logEvery) return;
  const now = geneSample(w);
  w.evolution.push(now);
  if (w.evolution.length > GENES.logKept) w.evolution.shift();
}

const marks = (day: number, g: Genes) => ({ speed: { day, value: g.speed }, sight: { day, value: g.sight }, coat: { day, value: g.coat } });

/** Mỗi cuối năm: với mỗi loài, kể gen nào đã đổi hẳn so với lần cuối kể về gen đó; nhiều gen cùng đổi thì kể gen đổi nhiều nhất trước */
export function tellGenes(w: World, day: number) {
  const now = geneSample(w).means;
  for (const s of residents(w.biome)) {
    const genes = now[s];
    const told = w.told[s];
    if (!genes) delete w.told[s];
    else if (!told) w.told[s] = marks(day, genes);
    else if (w.animals.filter((a) => a.species === s).length >= GENES.tellCrowd) {
      const off = (g: keyof Genes) => genes[g] / told[g].value - 1;
      const [g] = [...ALL_GENES].sort((p, q) => Math.abs(off(q)) - Math.abs(off(p)));
      if (Math.abs(off(g)) < GENES.tellFrom) continue;
      const turned = TURNED[g][off(g) > 0 ? 0 : 1];
      const ago = Math.max(1, Math.round((day - told[g].day) / DAYS_PER_YEAR));
      record(w, 'evolution', `${nameIn(s, w.biome)} ở ${BIOMES[w.biome].place} giờ ${s === 'frog' ? turned.replace('lông', 'da') : turned} ${Math.round(Math.abs(off(g)) * 100)}% so với ${ago} năm trước.`);
      told[g] = { day, value: genes[g] };
    }
  }
}

/** Lấy mốc so sánh cho những loài chưa có */
export function startTelling(w: World) {
  const { day, means } = geneSample(w);
  if (!w.evolution.length) w.evolution.push({ day, means });
  for (const s of Object.keys(means) as Species[]) w.told[s] ??= marks(day, means[s]!);
}
