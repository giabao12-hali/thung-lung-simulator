import { seasonOf } from './calendar';
import { DAYS_PER_SEASON, DAYS_PER_YEAR, TILES } from './config';
import { mainPrey, type WorldEvent } from './events';
import { sumUp, type Row, type Tally } from './ledger';
import type { DeathCause, Sample, Species } from './types';

/** Điều kiện sống đứng sau một nguyên nhân. `now` là lúc xảy ra sự kiện, `usual` là cùng mùa ở những lúc khác */
export interface Root {
  kind: 'drought' | 'fire' | 'cold' | 'mild' | 'crowd' | 'grassLess' | 'grassMore' | 'preyLess' | 'preyMore' | 'huntersMore' | 'huntersLess' | 'winter';
  /** Loài thú săn hoặc con mồi được nhắc tới */
  species?: Species;
  now: number;
  usual: number;
  /** Lệch khỏi bình thường tới đâu; 1 là rất rõ */
  weight: number;
}

export interface Cause {
  /** 'died': chết nhiều hơn; 'fewBirths': sinh ít đi; 'births': sinh nhiều hơn; 'spared': chết ít đi; 'huntersUp' và 'preyDown' chỉ có ở sự kiện mất cân bằng */
  kind: 'died' | 'fewBirths' | 'births' | 'came' | 'called' | 'spared' | 'huntersUp' | 'preyDown';
  death?: DeathCause;
  /** Bị loài nào săn */
  by?: Species;
  /** Số con thật, và số con nếu mọi thứ như thường lệ; null = chưa có gì để so */
  count: number;
  usual: number | null;
  /** Phần đóng góp vào sự kiện, 0..1 */
  share: number;
  roots: Root[];
  /** Ở 'preyDown': con mồi vơi đi chủ yếu vì đâu. Ở 'fewBirths': cái chết nhiều nhất mà số sinh không bù được */
  top?: Pick<Cause, 'kind' | 'death' | 'by'>;
}

export interface Explanation {
  /** Lớn nhất đứng trước */
  causes: Cause[];
  /** So được với cùng mùa ở những lúc khác, hay chỉ xếp theo số đếm */
  compared: boolean;
  /** Khoảng ngày thật sự tra trong sổ; có thể rộng hơn sự kiện nếu sổ đã gộp */
  from: number;
  to: number;
}

const HUNTERS: Species[] = ['fox', 'wolf', 'heron'];
const GRAZERS: Species[] = ['rabbit', 'deer', 'sheep', 'buffalo', 'goat'];

/** Điều kiện phải lệch ít nhất chừng này mới đáng gọi là gốc rễ của sự kiện */
export const CLEAR = 0.5;

const EXPLAIN = {
  /** Phần lệch so với thường lệ phải bằng chừng này số con thay đổi thì mới xếp hạng theo nó */
  telling: 0.25,
  /** Nguyên nhân góp ít hơn mức này thì bỏ qua */
  least: 0.08,
  most: 3,
  /** Điều kiện lệch ít hơn mức này thì coi như bình thường */
  rootLeast: 0.35,
  /** Lệch chừng này thì `weight` = 1 */
  drought: 0.3,
  burnt: 0.08,
  temp: 4,
  crowd: 0.8,
  grass: 0.35,
  prey: 0.6,
  hunters: 0.8,
};

const length = (r: Row) => r.to - r.from;
const herd = (r: Row, s: Species) => (r.species[s] ? (r.species[s].from + r.species[s].to) / 2 : 0);
/** Chỉ so mùa với cùng mùa; trang đã gộp cả năm thì so với trang gộp cả năm */
const bucket = (r: Row) => (length(r) <= DAYS_PER_SEASON ? seasonOf(r.from) : 4);

/** Các trang thuộc về sự kiện, và các trang còn lại để so */
function split(rows: Row[], from: number, to: number) {
  const overlap = (r: Row) => Math.min(r.to, to) - Math.max(r.from, from);
  let inside = rows.filter((r) => overlap(r) >= length(r) / 2 - 1e-6);
  if (!inside.length) inside = rows.filter((r) => overlap(r) > 1e-6);
  const others = rows.filter((r) => overlap(r) <= 1e-6);
  return { inside, others };
}

/** Giá trị trung bình mỗi ngày của `read` trong sự kiện, và ở cùng mùa lúc khác */
function compare(inside: Row[], others: Row[], read: (r: Row) => number) {
  let [now, usual, days] = [0, 0, 0];
  for (const r of inside) {
    const same = others.filter((o) => bucket(o) === bucket(r));
    const span = same.reduce((n, o) => n + length(o), 0);
    if (!span) continue;
    now += read(r) * length(r);
    usual += (same.reduce((n, o) => n + read(o) * length(o), 0) / span) * length(r);
    days += length(r);
  }
  return days ? { now: now / days, usual: usual / days } : null;
}

/** Số con sẽ sinh hoặc chết trong sự kiện nếu mỗi con vẫn sinh, chết với nhịp thường thấy của mùa đó */
function expected(inside: Row[], others: Row[], s: Species, read: (t: Tally) => number): number | null {
  let [sum, known, all] = [0, 0, 0];
  for (const r of inside) {
    const lived = herd(r, s) * length(r);
    all += lived;
    let [events, days] = [0, 0];
    for (const o of others) {
      if (bucket(o) !== bucket(r) || !o.species[s]) continue;
      events += read(o.species[s]);
      days += herd(o, s) * length(o);
    }
    // Vài con sống vài ngày thì chưa đủ để gọi là thường lệ.
    if (days < 20) continue;
    known += lived;
    sum += (events / days) * lived;
  }
  // Quá nửa khoảng này không có gì để so thì đừng đoán.
  return known > all / 2 ? (sum * all) / known : null;
}

type Bad = 'hunger' | 'thirst' | 'hunted' | 'births' | 'other';

/** Điều kiện sống nào lệch khỏi thường lệ theo hướng làm cho đời sống khó hơn (hard) hoặc dễ hơn */
function rootsOf(inside: Row[], others: Row[], s: Species, about: Bad, hard: boolean, by?: Species, prey?: Species | null): Root[] {
  const out: Root[] = [];
  const put = (kind: Root['kind'], c: { now: number; usual: number } | null, weight: (now: number, usual: number) => number, species?: Species) => {
    if (!c) return;
    const w = weight(c.now, c.usual);
    if (w >= EXPLAIN.rootLeast) out.push({ kind, now: c.now, usual: c.usual, weight: Math.min(1.5, w), ...(species && { species }) });
  };
  const ratio = (now: number, usual: number) => (usual > 0 ? now / usual - 1 : now > 0 ? 1 : 0);
  const count = (k: Species) => compare(inside, others, (r) => herd(r, k));

  if (about === 'hunted') {
    if (by) put(hard ? 'huntersMore' : 'huntersLess', count(by), (n, u) => (hard ? 1 : -1.6) * (ratio(n, u) / EXPLAIN.hunters), by);
    return out;
  }
  if (about === 'other') return out;

  const climate = (k: keyof Row['climate']) => compare(inside, others, (r) => r.climate[k]);
  const grazer = GRAZERS.includes(s);
  // Ấm sẵn rồi thì mát hay nóng thêm vài độ không làm con vật tốn sức; cỏ thì mọc chậm lại từ sớm hơn.
  const chilly = grazer ? 14 : 8;
  if (hard) {
    if (grazer || about === 'thirst') put('drought', climate('drought'), (n, u) => (n - u) / EXPLAIN.drought);
    if (grazer) put('fire', burnt(inside, others), (n, u) => (n - u) / EXPLAIN.burnt);
    if (about !== 'thirst') {
      put('cold', climate('temp'), (n, u) => (n < chilly ? (u - n) / EXPLAIN.temp : 0));
      if (HUNTERS.includes(s) && prey) put('preyLess', count(prey), (n, u) => -ratio(n, u) / EXPLAIN.prey, prey);
      // Đông miệng ăn: so với lúc đông của những năm khác, nên lấy đầu sự kiện.
      if (grazer) put('crowd', compare(inside.slice(0, Math.ceil(inside.length / 2)), others, (r) => herd(r, s)), (n, u) => ratio(n, u) / EXPLAIN.crowd);
      // Cỏ ít thường là hệ quả của hạn, cháy, rét hay đông con, nên xếp sau chúng.
      if (grazer) put('grassLess', climate('grass'), (n, u) => (-ratio(n, u) / EXPLAIN.grass) * 0.6);
    }
  } else {
    put('mild', climate('temp'), (n, u) => (u < chilly ? (n - u) / EXPLAIN.temp : 0));
    if (HUNTERS.includes(s) && prey) put('preyMore', count(prey), (n, u) => ratio(n, u) / EXPLAIN.crowd, prey);
    if (grazer) put('grassMore', climate('grass'), (n, u) => ratio(n, u) / EXPLAIN.grass);
  }
  out.sort((a, b) => b.weight - a.weight);
  // Không có gì lạ, nhưng con vật chết đói ngay giữa mùa đông thì vẫn nói được.
  if (!out.some((r) => r.weight >= CLEAR) && hard && about === 'hunger') {
    const starved = (rows: Row[]) => rows.reduce((n, r) => n + (r.species[s]?.died.hunger ?? 0), 0);
    const all = starved(inside);
    const cold = starved(inside.filter((r) => bucket(r) === 3));
    if (all && cold / all >= 0.5) out.unshift({ kind: 'winter', now: cold, usual: all, weight: cold / all });
  }
  return out;
}

/** Phần đất bị cháy, tính cả mùa ngay trước sự kiện thì đã nằm trong `inside` */
function burnt(inside: Row[], others: Row[]) {
  const now = inside.reduce((n, r) => n + r.climate.burnt, 0) / TILES;
  const days = (rows: Row[]) => rows.reduce((n, r) => n + length(r), 0);
  const rest = days(others);
  return { now, usual: rest ? ((others.reduce((n, r) => n + r.climate.burnt, 0) / TILES) * days(inside)) / rest : 0 };
}

const CAUSES: DeathCause[] = ['hunger', 'thirst', 'age', 'fire', 'ice', 'meteor', 'culled'];

/** Nguyên nhân làm một loài giảm (down) hoặc tăng trong khoảng [from, to] */
function change(rows: Row[], s: Species, from: number, to: number, down: boolean, arrivals = false): Explanation | null {
  const { inside, others } = split(rows, from, to);
  const total = inside.length ? sumUp(inside, inside[0].from, inside.at(-1)!.to) : null;
  const t = total?.species[s];
  if (!total || !t) return null;
  const prey = HUNTERS.includes(s) ? mainPrey(rows, s) : null;

  const found: (Cause & { extra: number; raw: number })[] = [];
  const add = (cause: Omit<Cause, 'share' | 'usual' | 'roots'>, read: (t: Tally) => number, sign: 1 | -1, roots: () => Root[], raw: number) => {
    const usual = expected(inside, others, s, read);
    found.push({ ...cause, usual, share: 0, roots: roots(), extra: usual === null ? 0 : (cause.count - usual) * sign, raw });
  };
  const deaths: { death: DeathCause; by?: Species; read: (t: Tally) => number }[] = CAUSES.map((death) => ({ death, read: (x) => x.died[death] ?? 0 }));
  const hunters = new Set(rows.flatMap((r) => Object.keys(r.species[s]?.by ?? {}) as Species[]));
  for (const by of hunters) deaths.push({ death: 'hunted', by, read: (x) => x.by[by] ?? 0 });
  const about = (d: DeathCause): Bad => (d === 'hunger' || d === 'thirst' || d === 'hunted' ? d : 'other');

  for (const d of deaths) {
    const count = d.read(t);
    if (down && !count) continue;
    const cause = { kind: down ? ('died' as const) : ('spared' as const), death: d.death, count, ...(d.by && { by: d.by }) };
    add(cause, d.read, down ? 1 : -1, () => rootsOf(inside, others, s, about(d.death), down, d.by, prey), down ? count : 0);
  }
  add({ kind: down ? 'fewBirths' : 'births', count: t.born }, (x) => x.born, down ? -1 : 1, () => rootsOf(inside, others, s, 'births', down, undefined, prey), down ? 0 : t.born);
  if (!down) {
    // Di cư và Gọi đàn là chuyện riêng của lúc đó, không có nhịp thường lệ để trừ.
    for (const kind of ['came', 'called'] as const) if (t[kind]) found.push({ kind, count: t[kind], usual: null, share: 0, roots: [], extra: t[kind], raw: t[kind] });
  }

  // Đang không có con nào thì chỉ có thể trở lại nhờ đàn từ nơi khác.
  if (arrivals) found.splice(0, found.length, ...found.filter((c) => c.kind === 'came' || c.kind === 'called'));

  const sum = (key: 'extra' | 'raw') => found.reduce((n, c) => n + Math.max(0, c[key]), 0);
  const known = expected(inside, others, s, (x) => x.born) !== null;
  // Lệch quá ít so với số con đã đổi thì không nên dựa vào nó: chỉ là nhịp thường ngày kéo dài.
  const compared = known && sum('extra') >= Math.max(2, Math.abs(t.to - t.from) * EXPLAIN.telling);
  const key = compared ? 'extra' : 'raw';
  const all = sum(key);
  if (!all) return null;
  const causes = found
    .map(({ extra, raw, ...c }) => ({ ...c, share: Math.max(0, key === 'extra' ? extra : raw) / all }))
    .filter((c) => c.share >= EXPLAIN.least)
    .sort((a, b) => b.share - a.share)
    .slice(0, EXPLAIN.most);
  const [worst] = found.filter((c) => c.kind === 'died').sort((a, b) => b.count - a.count);
  for (const c of causes) if (c.kind === 'fewBirths' && worst) c.top = { kind: 'died', death: worst.death, by: worst.by };
  return { causes, compared, from: inside[0].from, to: inside.at(-1)!.to };
}

/** Thú săn đông lên hay con mồi vơi đi: so với trung bình ba năm trước đó */
function imbalance(e: WorldEvent, history: Sample[], rows: Row[]): Explanation | null {
  const prey = e.prey!;
  const before = history.filter((h) => h.day <= e.from && h.day > e.from - DAYS_PER_YEAR * 3 && h.counts[e.species] > 0);
  const during = history.filter((h) => h.day > e.from && h.day <= e.to);
  if (!before.length || !during.length) return null;
  const mean = (list: Sample[], s: Species) => list.reduce((n, h) => n + h.counts[s], 0) / list.length;
  const [h0, h1, p0, p1] = [mean(before, e.species), mean(during, e.species), mean(before, prey), mean(during, prey)];
  const up = Math.max(0, Math.log(Math.max(h1, 0.5) / h0));
  const down = Math.max(0, Math.log(Math.max(p0, 0.5) / Math.max(p1, 0.5)));
  if (up + down === 0) return null;
  const causes: Cause[] = [
    { kind: 'huntersUp' as const, by: e.species, count: h1, usual: h0, share: up / (up + down), roots: [] },
    { kind: 'preyDown' as const, by: prey, count: p1, usual: p0, share: down / (up + down), roots: [] },
  ];
  // Con mồi vơi đi vì đâu: nối thêm nguyên nhân lớn nhất của chính nó.
  const why = change(rows, prey, e.from - DAYS_PER_SEASON, e.to, true);
  const kept = causes.filter((c) => c.share >= EXPLAIN.least).sort((a, b) => b.share - a.share);
  const shrunk = kept.find((c) => c.kind === 'preyDown');
  if (shrunk && why) {
    const { kind, death, by, roots } = why.causes[0];
    shrunk.top = { kind, death, by };
    shrunk.roots = roots;
  }
  return { causes: kept, compared: true, from: e.from, to: e.to };
}

/** Vì sao sự kiện này xảy ra, tính hoàn toàn từ sổ. null = sổ không ghi gì về lúc đó */
export function explain(e: WorldEvent, history: Sample[], rows: Row[]): Explanation | null {
  // Sổ mở giữa chừng thì phần chưa ghi không giải thích được.
  const start = rows[0]?.from ?? Infinity;
  if (start > e.from + (e.to - e.from) / 2) return null;
  if (e.kind === 'imbalance') return imbalance(e, history, rows);
  return change(rows, e.species, e.from, e.to, e.kind === 'crash' || e.kind === 'extinct', e.kind === 'return');
}
