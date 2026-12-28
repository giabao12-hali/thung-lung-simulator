import { ALL_BIOMES, BIOMES, type Biome } from './biomes';
import { seasonOf } from './calendar';
import { DAYS_PER_YEAR, REGION, WEATHER } from './config';
import { Rng } from './rng';

/**
 * Vùng chung của bốn bản đồ: các vùng áp thấp, bão, khối khí lạnh và áp cao di chuyển trên đó.
 * Đây là hàm thuần của (hạt giống, ngày): bản đồ nào hỏi cũng nhận cùng một câu trả lời, nên không cần lưu
 * và không cần các bản đồ báo cho nhau. Tọa độ tính bằng km, x về đông, y về nam.
 */
export type SystemKind = 'low' | 'sea' | 'cold' | 'ridge';

/** Một khối khí, từ lúc sinh ra tới lúc tan */
export interface AirMass {
  /** Ngày sinh × 8 + thứ tự trong ngày */
  id: number;
  kind: SystemKind;
  born: number;
  life: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Gia tốc: bão biển cong dần lên phía bắc */
  ay: number;
  /** Chênh áp ở tâm (hPa), luôn dương; áp thấp và bão thì trừ đi */
  amp: number;
  r: number;
}

/** Khối khí tại một thời điểm: đã tính chỗ đang đứng và phần mạnh còn lại */
export interface Active {
  mass: AirMass;
  x: number;
  y: number;
  amp: number;
}

export interface Air {
  /** hPa quy về mực biển */
  pressure: number;
  /** Mức mây mưa mà vùng mang tới; so với `rainAt` và `stormAt` của từng bản đồ */
  wet: number;
  /** Áp cao nóng khô đang đứng ngay trên đầu, hPa */
  ridge: number;
  /** Khí lạnh tràn tới, độ C */
  cold: number;
  /** Hướng gió thổi tới (radian, 0 = đông, π/2 = nam) và độ mạnh, 1 = mức thường gặp */
  angle: number;
  wind: number;
  /** Khối khí ảnh hưởng nhiều nhất tới mưa ở đây */
  lead: AirMass | null;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const isLow = (m: AirMass) => m.kind === 'low' || m.kind === 'sea';

const births = new Map<string, AirMass[]>();

/** Các khối khí sinh ra trong một ngày. */
function bornOn(seed: number, day: number): AirMass[] {
  const key = `${seed}:${day}`;
  const known = births.get(key);
  if (known) return known;
  const rng = new Rng((Math.imul(seed, 0x9e3779b1) ^ Math.imul(day + 1000, 0x85ebca6b)) | 0);
  rng.next();
  const season = seasonOf(Math.max(0, day));
  const list: AirMass[] = [];
  for (const kind of ['low', 'sea', 'cold', 'ridge'] as const) {
    const k = REGION.kinds[kind];
    // Rút đủ số lần dù khối khí có sinh ra hay không, để đổi tần suất một loại không xáo trộn loại khác.
    const roll = rng.next();
    const mass: AirMass = {
      id: day * 8 + list.length,
      kind,
      born: day + rng.next(),
      life: rng.range(k.life[0], k.life[1]),
      x: rng.range(k.x[0], k.x[1]),
      y: rng.range(k.y[0], k.y[1]),
      vx: rng.range(k.vx[0], k.vx[1]),
      vy: rng.range(k.vy[0], k.vy[1]),
      ay: k.ay,
      amp: rng.range(k.amp[0], k.amp[1]),
      r: rng.range(k.r[0], k.r[1]),
    };
    // Trước ngày đầu tiên thì chưa có bão, để bão số 1 là cơn đầu tiên người chơi thấy.
    if (roll < k.perDay[season] && !(kind === 'sea' && day < 0)) list.push(mass);
  }
  if (births.size > 400) births.clear();
  births.set(key, list);
  return list;
}

/** Các khối khí đang có trên vùng */
export function massesAt(seed: number, day: number): Active[] {
  const out: Active[] = [];
  for (let d = Math.floor(day) - REGION.longest; d <= day; d++) {
    for (const mass of bornOn(seed, d)) {
      const t = day - mass.born;
      if (t <= 0 || t >= mass.life) continue;
      const x = mass.x + mass.vx * t;
      const y = mass.y + mass.vy * t + mass.ay * t * t;
      // Mạnh dần lúc mới sinh, yếu dần lúc sắp tan; bão biển vào đất liền thì mất nguồn hơi nước.
      let amp = mass.amp * Math.min(1, t / 0.5, (mass.life - t) / 0.7);
      if (mass.kind === 'sea') amp *= Math.exp(-Math.max(0, REGION.coast - x) / REGION.inland);
      out.push({ mass, x, y, amp });
    }
  }
  return out;
}

const share = (a: Active, x: number, y: number) => Math.exp(-((x - a.x) ** 2 + (y - a.y) ** 2) / (2 * a.mass.r ** 2));

export function pressureAt(list: Active[], x: number, y: number): number {
  let p = REGION.normal;
  for (const a of list) p += share(a, x, y) * a.amp * (isLow(a.mass) ? -1 : 1);
  return p;
}

/** Áp thấp hút hơi nước từ biển, nên càng gần biển càng nhiều mưa. */
const moistOf = (a: Active) => (a.mass.kind === 'sea' ? 1.25 : 0.75 + 0.4 * clamp01(a.x / REGION.coast));

export function airAt(seed: number, day: number, biome: Biome): Air {
  const { x, y } = BIOMES[biome].geo;
  const list = massesAt(seed, day);
  let pressure: number = REGION.normal;
  let wet = 0;
  let ridge = 0;
  let cold = 0;
  let gx = 0;
  let gy = 0;
  let lead: AirMass | null = null;
  let most = 0;
  for (const a of list) {
    const part = share(a, x, y) * a.amp;
    const sign = isLow(a.mass) ? -1 : 1;
    pressure += part * sign;
    // Độ dốc của áp suất tại đây
    gx += (part * sign * (a.x - x)) / a.mass.r ** 2;
    gy += (part * sign * (a.y - y)) / a.mass.r ** 2;
    if (sign < 0) {
      const rain = part * moistOf(a);
      wet += rain;
      if (rain > most) (most = rain), (lead = a.mass);
    } else {
      wet -= part * REGION.dries;
      if (a.mass.kind === 'ridge') ridge += part;
      else cold += (part / a.mass.amp) * REGION.chill;
    }
  }
  // Gió đi từ áp cao sang áp thấp nhưng bị Trái Đất quay làm lệch sang phải, nên xoáy quanh tâm bão ngược chiều kim đồng hồ.
  const angle = Math.atan2(-gy, -gx) + REGION.turn;
  return { pressure, wet, ridge, cold, angle, wind: Math.min(2, Math.hypot(gx, gy) / REGION.slope), lead };
}

/** Bão biển thứ mấy trong năm: "bão số 2" */
export function stormNumber(seed: number, storm: AirMass): number {
  const first = Math.floor(storm.born / DAYS_PER_YEAR) * DAYS_PER_YEAR;
  let n = 0;
  for (let d = first; d <= Math.floor(storm.born); d++) for (const m of bornOn(seed, d)) if (m.kind === 'sea' && m.born <= storm.born) n++;
  return n;
}

/** Trước khi tới đây, tâm bão đã đi sát bản đồ nào gần nhất? null = từ biển vào thẳng. */
export function cameFrom(storm: AirMass, biome: Biome, day: number): Biome | null {
  let found: Biome | null = null;
  let latest = 0;
  for (const b of ALL_BIOMES) {
    if (b === biome) continue;
    const { x, y } = BIOMES[b].geo;
    let near = Infinity;
    let when = 0;
    for (let t = 0; t < day - storm.born; t += 0.05) {
      const d = Math.hypot(storm.x + storm.vx * t - x, storm.y + storm.vy * t + storm.ay * t * t - y);
      if (d < near) (near = d), (when = t);
    }
    // Vẫn đang tới gần thì chưa tính là đã qua.
    if (near < storm.r && when < day - storm.born - 0.1 && when > latest) (latest = when), (found = b);
  }
  return found;
}

export interface Forecast {
  kind: 'storm' | 'wet' | 'drought' | 'clear';
  /** Bao nhiêu ngày nữa */
  after: number;
  lead: AirMass | null;
  /** Mưa trước rồi mới thành bão: bão tới sau bao nhiêu ngày nữa */
  stormAfter?: number;
}

/** Trời đổi lần tới do vùng mang đến, trong một ngày rưỡi. Giông nhiệt hình thành tại chỗ nên không báo trước được. */
export function forecast(seed: number, day: number, biome: Biome, now: 'dry' | 'wet' | 'drought'): Forecast | null {
  const { rainAt, stormAt, droughtAt } = BIOMES[biome];
  for (let after = 0.05; after < 1.5; after += 0.05) {
    const season = seasonOf(day + after);
    const air = airAt(seed, day + after, biome);
    if (now === 'wet') {
      if (air.wet < rainAt[season] * WEATHER.ease) return { kind: 'clear', after, lead: null };
    } else if (air.wet > rainAt[season]) {
      // Mưa bắt đầu rồi mới tới lúc nặng nhất, nên nhìn thêm một ngày xem có thành bão không.
      for (let t = after; t < after + 1; t += 0.05) {
        const later = airAt(seed, day + t, biome);
        if (later.wet > stormAt[seasonOf(day + t)]) return { kind: 'storm', after, stormAfter: t, lead: later.lead };
        if (later.wet < rainAt[seasonOf(day + t)] * WEATHER.ease) break;
      }
      return { kind: 'wet', after, lead: air.lead };
    } else if (now === 'dry' && air.ridge > droughtAt[season]) return { kind: 'drought', after, lead: null };
  }
  return null;
}
