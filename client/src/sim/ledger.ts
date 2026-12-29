import { residents } from './biomes';
import { dayOf } from './calendar';
import { DAYS_PER_SEASON, DAYS_PER_YEAR, TICKS_PER_DAY } from './config';
import type { DeathCause, Kin, Sample, Species, World } from './types';

/** Một loài trong một khoảng thời gian. Luôn đúng: from + born + came + called - (tổng died) = to */
export interface Tally {
  from: number;
  to: number;
  born: number;
  /** Tự tìm tới */
  came: number;
  /** Người chơi gọi tới */
  called: number;
  died: Partial<Record<DeathCause, number>>;
  /** Trong số bị săn: bị loài nào bắt */
  by: Partial<Record<Species, number>>;
}

/** Trời đất trong khoảng đó; là mức trung bình, trừ `low`, `high` và `burnt` */
export interface Climate {
  temp: number;
  low: number;
  high: number;
  rain: number;
  snow: number;
  /** Phần thời gian có hạn, có bão, 0..1 */
  drought: number;
  storm: number;
  soil: number;
  /** Phần mặt nước đóng băng */
  ice: number;
  /** Số ô bị cháy */
  burnt: number;
  grass: number;
  trees: number;
}

export interface Row {
  /** Ngày bắt đầu và kết thúc */
  from: number;
  to: number;
  species: Partial<Record<Species, Tally>>;
  climate: Climate;
}

export interface Books {
  rows: Row[];
  /** Ngày đang chạy; `climate` của nó là tổng theo tick, tới cuối ngày mới chia trung bình */
  open: Row;
  /** Số ô cháy của đám cháy hiện tại đã được tính */
  burnt: number;
}

/** Giữ từng ngày trong chừng này ngày, sau đó gộp theo mùa, cũ hơn nữa thì gộp theo năm */
export const DAILY = DAYS_PER_YEAR * 3;
export const SEASONAL = DAYS_PER_YEAR * 20;
const OLDEST = DAYS_PER_YEAR * 100;

const MEANS = ['temp', 'rain', 'snow', 'drought', 'storm', 'soil', 'ice', 'grass', 'trees'] as const;
/** Những số lấy từ thời tiết ở mỗi tick */
const TICKING = MEANS.slice(0, 7);

const newTally = (n: number): Tally => ({ from: n, to: n, born: 0, came: 0, called: 0, died: {}, by: {} });
const newClimate = (): Climate => ({ temp: 0, low: Infinity, high: -Infinity, rain: 0, snow: 0, drought: 0, storm: 0, soil: 0, ice: 0, burnt: 0, grass: 0, trees: 0 });

function newRow(day: number, w: World, counts: (s: Species) => number): Row {
  return { from: day, to: day, species: Object.fromEntries(residents(w.biome).map((s) => [s, newTally(counts(s))])), climate: newClimate() };
}

/** Mở sổ với số con đang có. Bản lưu từ trước khi có sổ thì bắt đầu ghi từ lúc này. */
export function openBooks(w: World): Books {
  const counts = new Map<Species, number>();
  for (const a of w.animals) counts.set(a.species, (counts.get(a.species) ?? 0) + 1);
  return { rows: [], open: newRow(dayOf(w.tick), w, (s) => counts.get(s) ?? 0), burnt: w.blaze.burnt };
}

const entry = (w: World, s: Species) => w.books && (w.books.open.species[s] ??= newTally(0));

export function noteArrival(w: World, species: Species, origin: Kin['origin'], called: boolean) {
  const t = origin !== 'start' && entry(w, species);
  if (t) t[origin === 'born' ? 'born' : called ? 'called' : 'came']++;
}

export function noteDeath(w: World, species: Species, cause: DeathCause, killer: Species | null) {
  const t = entry(w, species);
  if (!t) return;
  t.died[cause] = (t.died[cause] ?? 0) + 1;
  if (cause === 'hunted' && killer) t.by[killer] = (t.by[killer] ?? 0) + 1;
}

/** Mỗi tick: cộng dồn thời tiết */
export function noteWeather(w: World) {
  if (!w.books) return;
  const c = w.books.open.climate;
  const { temp, rain, snow, soil, kind } = w.weather;
  c.temp += temp;
  c.low = Math.min(c.low, temp);
  c.high = Math.max(c.high, temp);
  c.rain += rain;
  c.snow += snow;
  c.soil += soil;
  c.ice += w.iceShare;
  if (kind === 'drought') c.drought++;
  if (kind === 'storm') c.storm++;
  // Đám cháy mới thì đếm lại từ 0.
  const { burnt } = w.blaze;
  c.burnt += burnt >= w.books.burnt ? burnt - w.books.burnt : burnt;
  w.books.burnt = burnt;
}

/** Cuối ngày: chốt sổ của ngày rồi mở trang mới */
export function closeBooks(w: World, s: Sample) {
  const { books } = w;
  if (!books) return;
  const row = books.open;
  row.to = s.day;
  const ticks = Math.max(1, Math.round((row.to - row.from) * TICKS_PER_DAY));
  for (const k of TICKING) row.climate[k] /= ticks;
  row.climate.grass = s.grass;
  row.climate.trees = s.trees;
  for (const [k, t] of Object.entries(row.species)) t.to = s.counts[k as Species];
  books.rows.push(row);
  books.open = newRow(s.day, w, (k) => s.counts[k]);
  tidy(books, s.day);
}

/** Gộp các trang đã cũ để bản lưu không phình ra mãi */
function tidy(books: Books, today: number) {
  const bin = (r: Row) => {
    const age = today - r.to;
    if (age < DAILY) return null;
    return age < SEASONAL ? `s${Math.floor(r.from / DAYS_PER_SEASON)}` : `y${Math.floor(r.from / DAYS_PER_YEAR)}`;
  };
  const out: Row[] = [];
  let last: string | null = null;
  for (const r of books.rows) {
    if (today - r.to > OLDEST) continue;
    const key = bin(r);
    if (key && key === last) out[out.length - 1] = merge(out[out.length - 1], r);
    else out.push(r);
    last = key;
  }
  books.rows = out;
}

const add = <K extends string>(a: Partial<Record<K, number>>, b: Partial<Record<K, number>>) => {
  const sum = { ...a };
  for (const k in b) sum[k] = (sum[k] ?? 0) + b[k]!;
  return sum;
};

/** Gộp hai khoảng liền nhau */
export function merge(a: Row, b: Row): Row {
  const [m, n] = [a.to - a.from, b.to - b.from];
  const climate = { ...a.climate };
  for (const k of MEANS) climate[k] = (a.climate[k] * m + b.climate[k] * n) / (m + n);
  climate.low = Math.min(a.climate.low, b.climate.low);
  climate.high = Math.max(a.climate.high, b.climate.high);
  climate.burnt += b.climate.burnt;
  const species: Row['species'] = { ...a.species };
  for (const [key, y] of Object.entries(b.species)) {
    const k = key as Species;
    const x = species[k];
    species[k] = x ? { from: x.from, to: y.to, born: x.born + y.born, came: x.came + y.came, called: x.called + y.called, died: add(x.died, y.died), by: add(x.by, y.by) } : y;
  }
  return { from: a.from, to: b.to, species, climate };
}

export const deathsOf = (t: Tally) => Object.values(t.died).reduce((n, v) => n + v, 0);

/** Gộp các trang chạm vào khoảng [from, to]; trang cũ đã gộp theo mùa hay năm nên khoảng trả về có thể rộng hơn. null nếu sổ không có gì ở đó */
export function sumUp(rows: Row[], from: number, to: number): Row | null {
  const inside = rows.filter((r) => r.to > from + 1e-6 && r.from < to - 1e-6);
  return inside.length ? inside.reduce(merge) : null;
}
