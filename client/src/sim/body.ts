import { ALPINE, ICE, MARSH, RIVER, SIZE, SPECIES, TRAIL } from './config';
import { runOf } from './genes';
import { beyondYard, bumps, routeTo, spreadOut, swerve } from './obstacles';
import { tileAt } from './terrain';
import { dreadOf } from './dread';
import { lean, trailAt, tread, wornStep } from './trail';
import { ALL_SPECIES, State, type Animal, type Hunter, type Intent, type Species, type World } from './types';
import { Zone } from './habits';
import { BIOMES } from './biomes';
import { dayOf, snowCover } from './calendar';

const CELL = 8;
export const CELLS = SIZE / CELL;
/** Ô lớn chứa một vị trí, dùng cho bản đồ nguy hiểm */
export const cellAt = (x: number, y: number) =>
  Math.min(CELLS - 1, Math.max(0, Math.floor(y / CELL))) * CELLS + Math.min(CELLS - 1, Math.max(0, Math.floor(x / CELL)));

/** Lưới băm không gian để tìm hàng xóm nhanh. Dùng lại mảng giữa các tick để đỡ tốn bộ nhớ. */
export class Index {
  private cells = Object.fromEntries(
    ALL_SPECIES.map((s) => [s, Array.from({ length: CELLS * CELLS }, () => [])]),
  ) as unknown as Record<Species, Animal[][]>;
  byId = new Map<number, Animal>();

  rebuild(animals: Animal[]) {
    for (const s of ALL_SPECIES) for (const list of this.cells[s]) list.length = 0;
    this.byId.clear();
    for (const a of animals) {
      this.byId.set(a.id, a);
      this.cells[a.species][this.cell(a.y) * CELLS + this.cell(a.x)].push(a);
    }
    return this;
  }

  private cell(v: number) {
    return Math.min(CELLS - 1, Math.max(0, Math.floor(v / CELL)));
  }

  near(species: Species, x: number, y: number, r: number, fn: (a: Animal, d2: number) => void) {
    for (let cy = this.cell(y - r); cy <= this.cell(y + r); cy++) {
      for (let cx = this.cell(x - r); cx <= this.cell(x + r); cx++) {
        for (const a of this.cells[species][cy * CELLS + cx]) {
          const d2 = (a.x - x) ** 2 + (a.y - y) ** 2;
          if (d2 <= r * r) fn(a, d2);
        }
      }
    }
  }

  nearest(species: Species, x: number, y: number, r: number, ok: (a: Animal) => boolean) {
    let best: Animal | null = null;
    let bestD = Infinity;
    this.near(species, x, y, r, (a, d2) => {
      if (d2 < bestD && ok(a)) {
        best = a;
        bestD = d2;
      }
    });
    return best as Animal | null;
  }
}

export type HunterAnimal = Animal & { species: Hunter };
export const isHunter = (a: Animal): a is HunterAnimal => a.species === 'fox' || a.species === 'wolf';

export const zoneOf = (w: World, a: Animal): Zone => w.terrain.zone[tileAt(a.x, a.y)];
export const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
/** Con vật đang đứng trong kết giới của người chơi */
export const warded = (w: World, a: { x: number; y: number }) => w.miracles.some((m) => m.kind === 'ward' && Math.hypot(a.x - m.x, a.y - m.y) < m.r);
export const isAdult = (a: Animal) => a.age >= SPECIES[a.species].adultAge;

export function setTarget(a: Animal, state: State, x: number, y: number, intent: Intent | null = null) {
  a.state = state;
  a.intent = intent;
  a.tx = Math.min(SIZE - 1.01, Math.max(1, x));
  a.ty = Math.min(SIZE - 1.01, Math.max(1, y));
}

export const arrived = (a: Animal) => (a.tx - a.x) ** 2 + (a.ty - a.y) ** 2 < 0.2;

/** Đang đứng trên mặt băng, nơi các bản đồ đường đi không phủ tới, thì vào bờ trước đã. */
export function followField(w: World, a: Animal, state: State, next: Int32Array, intent: Intent | null = null): boolean {
  const here = tileAt(a.x, a.y);
  let n = next[here] < 0 && w.terrain.water[here] ? (w.offIce[here] < 0 ? w.terrain.toLand[here] : w.offIce[here]) : next[here];
  if (n < 0) return false;
  // Đường tới bạn đời chỉ kẻ một lần rồi bỏ, không đáng tính thêm.
  if (n === next[here] && n !== here && state !== State.Mate) n = wornStep(w, next, here, state === State.Flee ? null : dreadOf(w, a.species));
  if (n !== here) n = beyondYard(w, next, n);
  setTarget(a, state, (n % SIZE) + 0.5, Math.floor(n / SIZE) + 0.5, intent);
  return true;
}

/** Nước chặn đường, trừ diệc bay qua được, còn ếch và trâu bơi được chỗ nông. */
function shut(w: World, a: Animal, tile: number): boolean {
  if (!w.blocked[tile]) return false;
  if (!w.marsh || a.species === 'heron') return a.species !== 'heron';
  return !((a.species === 'frog' || a.species === 'buffalo') && w.marsh.shallow[tile]);
}

/** Đi thẳng tới đó có phải lội nước không? */
export function landBetween(w: World, a: Animal, b: { x: number; y: number }): boolean {
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 2);
  for (let k = 1; k < steps; k++) {
    const t = k / steps;
    if (shut(w, a, tileAt(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t))) return false;
  }
  return true;
}

/** Góc xoay người tối đa mỗi tick (radian) */
const MAX_TURN = 0.5;
const TURNS = [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, Math.PI];

/** Điểm cách đây r theo hướng angle; nếu vướng nước hoặc rìa bản đồ thì lệch dần sang hai bên, rồi đi ngắn lại. */
export function openWay(w: World, a: Animal, angle: number, r: number) {
  for (const reach of [r, r * 0.4]) {
    for (const turn of TURNS) {
      const x = a.x + Math.cos(angle + turn) * reach;
      const y = a.y + Math.sin(angle + turn) * reach;
      if (x < 1 || y < 1 || x > SIZE - 1.01 || y > SIZE - 1.01 || shut(w, a, tileAt(x, y))) continue;
      // Không chọn chỗ ở bên kia hàng rào.
      if (w.flock && routeTo(w, a, x, y).x !== x) continue;
      if (landBetween(w, a, { x, y })) return { x, y };
    }
  }
  return { x: a.x, y: a.y };
}

/** Phần tốc độ còn lại ở chỗ đang đứng: trượt trên băng, hoặc lội qua chỗ cạn. */
export function footing(w: World, a: Animal) {
  const here = tileAt(a.x, a.y);
  if (w.marsh) {
    if (a.species === 'heron') return 1;
    if (w.blocked[here]) return MARSH.swim;
    if (w.marsh.mud[here]) return 1 - w.marsh.mud[here] * MARSH.slow[a.species];
  }
  if (w.terrain.water[here]) return ICE.slip[a.species];
  if (w.terrain.river[here]) return RIVER.wade[a.species] * (1 - Math.max(0, w.weather.river) * RIVER.flood);
  if (!w.alpine) return 1;
  const deep = w.terrain.zone[here] === Zone.Forest ? 0 : snowCover(BIOMES[w.biome].cover, dayOf(w.tick)) * ALPINE.sink[a.species] * (1 - TRAIL.packed * trailAt(w, a.x, a.y));
  return 1 - w.alpine.cliff[here] * ALPINE.slow[a.species] - deep;
}

/** Bước ra ngoài rìa bản đồ? Con lỡ đứng sẵn ngoài rìa thì vẫn được bước dần vào trong. */
const offMap = (a: Animal, x: number, y: number) => (x < 1 && x <= a.x) || (y < 1 && y <= a.y) || (x > SIZE - 1 && x >= a.x) || (y > SIZE - 1 && y >= a.y);

/** Đi về phía đích, tự lách sang bên khi gặp nước hoặc mép bản đồ. */
export function move(w: World, a: Animal, speed: number) {
  const dx = a.tx - a.x;
  const dy = a.ty - a.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.001) return;
  const slip = footing(w, a);
  const step = Math.min(speed * slip * (a.age < 2 ? 0.8 : 1), dist);
  const flying = a.species === 'heron' && speed === runOf(a);
  const via = routeTo(w, a, a.tx, a.ty);
  let want = Math.atan2(via.y - a.y, via.x - a.x);
  if (dist > TRAIL.farther && via.x === a.tx && via.y === a.ty && (a.state === State.Wander || a.state === State.Mate) && TRAIL.weight[a.species]) want += lean(w, a, want);
  if (!flying) want += swerve(w, a, want, step, Math.hypot(via.x - a.x, via.y - a.y));
  let wet = false;
  for (const turn of TURNS) {
    const x = a.x + Math.cos(want + turn) * step;
    const y = a.y + Math.sin(want + turn) * step;
    if (offMap(a, x, y) || shut(w, a, tileAt(x, y))) {
      wet = true;
      continue;
    }
    if (!flying && bumps(w, a, x, y)) continue;
    a.x = x;
    a.y = y;
    if (!flying) tread(w, a, step);
    // Xoay người dần chứ không lật tức thì.
    const off = want + turn - a.heading;
    const swing = Math.atan2(Math.sin(off), Math.cos(off));
    a.heading += Math.min(MAX_TURN, Math.max(-MAX_TURN, swing));
    // Bị nước chặn: bỏ đích cũ để không kẹt mãi bên bờ hồ.
    if (wet && (a.state === State.Wander || a.state === State.Eat || a.state === State.Mate)) {
      // Đang tìm bạn đời thì men theo bờ một đoạn rồi thử lại.
      const detour = a.state === State.Mate ? 7 : 0;
      if (detour) a.cooldown = 0.2;
      setTarget(a, State.Wander, a.x + Math.cos(want + turn) * detour, a.y + Math.sin(want + turn) * detour);
    }
    return;
  }
  // Hết đường: đích nằm sát hoặc trong vật cản thì coi như đã tới.
  if (dist < 1.5) {
    a.tx = a.x;
    a.ty = a.y;
  }
}

/** Lệch bao nhiêu để trượt dọc theo vật cản khi người chơi giữ một hướng */
const SLIDES = [0, 0.35, -0.35, 0.75, -0.75, 1.2, -1.2];

/** Bước một bước theo hướng người chơi giữ: vướng thì trượt sang bên, không tự tìm đường vòng. */
export function stride(w: World, a: Animal, angle: number, speed: number, flying = false) {
  const step = speed * footing(w, a) * (a.age < 2 ? 0.8 : 1);
  for (const slide of SLIDES) {
    const x = a.x + Math.cos(angle + slide) * step;
    const y = a.y + Math.sin(angle + slide) * step;
    if (offMap(a, x, y) || shut(w, a, tileAt(x, y)) || (!flying && bumps(w, a, x, y))) continue;
    a.x = x;
    a.y = y;
    if (!flying) tread(w, a, step);
    break;
  }
  const off = angle - a.heading;
  a.heading += Math.min(MAX_TURN, Math.max(-MAX_TURN, Math.atan2(Math.sin(off), Math.cos(off))));
}

/** Các con vật không đứng chồng lên nhau. */
export const jostle = (w: World) => spreadOut(w, (a, x, y) => shut(w, a, tileAt(x, y)));
