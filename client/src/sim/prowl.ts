import { HUNT, MARSH, RIDE, SIZE, STALK, ZONES, SPECIES } from './config';
import { runOf, visionOf } from './genes';
import { distance, isAdult, isHunter, landBetween, setTarget, stride, warded, type HunterAnimal, type Index } from './body';
import { buried } from './alpine';
import { seasonOf, dayOf } from './calendar';
import { repelled } from './flock';
import { Zone } from './habits';
import { bite, judgeBuffalo, judgeDeer, judgeGoat, judgeRabbit, judgeSheep, packOf } from './hunters';
import { peck, wet } from './marsh';
import { breathe, rideOf, steer, type Ride } from './ride';
import { tileAt } from './terrain';
import { hunterSight } from './water';
import { State, type Animal, type DeathCause, type Reason, type Species, type World } from './types';

/** Con mồi mà con thú săn đang được nhập vai nhắm tới */
export interface Quarry {
  id: number;
  species: Species;
  far: number;
  /** Đã biết có thú săn chưa: chưa, đang nghe ngóng, đang chạy */
  mood: 'calm' | 'wary' | 'fleeing';
  /** Vì sao dễ bắt */
  reasons: Reason[];
  /** Đủ gần để vồ hoặc mổ */
  reach: boolean;
}

export interface Company {
  /** Đàn hay bầy có bao nhiêu con kể cả mình, tâm ở đâu */
  size: number;
  x: number;
  y: number;
  /** Mình đang dẫn bầy sói */
  leads: boolean;
  /** Bầy đang vây hoặc đuổi con mồi */
  hunting: 'encircle' | 'chase' | null;
  /** Đàn hươu đang đi theo tiếng gọi */
  following: boolean;
}

const PREY = {
  fox: ['rabbit', 'frog'],
  wolf: ['deer', 'sheep', 'buffalo', 'goat', 'rabbit'],
  heron: ['frog'],
} as const;
type Killer = keyof typeof PREY;
const isKiller = (s: Species): s is Killer => s in PREY;

const turn = (a: number) => Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
const aside = (a: Animal, b: Animal) => turn(Math.atan2(b.y - a.y, b.x - a.x) - a.heading);

/** Trong hang, trong kết giới, dưới nước hay dưới tuyết thì không bắt được */
function safe(w: World, p: Animal) {
  const tile = tileAt(p.x, p.y);
  if (warded(w, p)) return true;
  if (p.species === 'rabbit') return w.burrow[tile] === 1 || (buried(p) && p.state === State.Hide);
  return p.species === 'frog' && (p.state === State.Hide || w.blocked[tile] > 0);
}

/** Gần và ở trước mặt thì được nhắm trước */
export function quarryOf(w: World, a: Animal): Animal | null {
  if (!isKiller(a.species)) return null;
  const kinds: readonly Species[] = PREY[a.species];
  const plan = a.species === 'wolf' ? w.hunts.find((h) => h.leader === a.leader) : undefined;
  const chosen = plan && w.animals.find((b) => b.id === plan.prey);
  const vision = visionOf(a) * hunterSight(w, a);
  let best: Animal | null = null;
  let score = Infinity;
  for (const p of w.animals) {
    if (!kinds.includes(p.species)) continue;
    const far = distance(a, p);
    const hidden = w.terrain.zone[tileAt(p.x, p.y)] === Zone.Forest ? ZONES.hunterSightInForest : 1;
    if (far > vision * hidden || safe(w, p)) continue;
    // Con cả bầy đang vây thì ưu tiên; sói chỉ để ý thỏ khi không có gì lớn hơn.
    const s = far + aside(a, p) * 2 - (p === chosen ? 6 : 0) + (a.species === 'wolf' && p.species === 'rabbit' ? 5 : 0);
    if (s < score && landBetween(w, a, p)) [score, best] = [s, p];
  }
  return best;
}

function appraise(w: World, a: Animal, p: Animal, index: Index): Reason[] {
  const far = distance(a, p);
  if (p.species === 'deer') return judgeDeer(w, p, index, far, seasonOf(dayOf(w.tick))).reasons;
  if (p.species === 'sheep') return judgeSheep(w, p, index, far).reasons;
  if (p.species === 'buffalo') return judgeBuffalo(p, index, far).reasons;
  if (p.species === 'goat') return judgeGoat(w, p, index, far).reasons;
  return p.species === 'rabbit' ? judgeRabbit(w, p, far).reasons : ['near'];
}

/**
 * Cú vồ là sức bật chứ không phải sức chạy: con mồi nhanh hay con săn chậm hơn thường một chút cũng không làm nó hụt chắc,
 * còn con săn nhanh thì được lợi thêm. Gen chỉ quyết định có áp sát được để vồ hay không.
 */
const leap = (a: HunterAnimal, p: Animal | null) =>
  Math.max(SPECIES[a.species].run, runOf(a)) * RIDE.lunge.speed + (p ? Math.max(0, runOf(p) - SPECIES[p.species].run) : 0);

/** Vồ được từ bao xa: con mồi đang chạy thì phải tới gần hơn nhiều */
export function lungeReach(a: HunterAnimal, p: Animal) {
  const { ticks, hit } = RIDE.lunge;
  const away = p.state === State.Flee ? runOf(p) : 0;
  return hit + Math.max(0, leap(a, p) - away) * ticks * 0.9;
}

export function quarryView(w: World, a: Animal, index: Index): Quarry | null {
  const p = quarryOf(w, a);
  if (!p) return null;
  const far = distance(a, p);
  return {
    id: p.id,
    species: p.species,
    far,
    mood: p.state === State.Flee ? 'fleeing' : p.state === State.Alert || p.state === State.Guard || w.tick < p.alarmUntil ? 'wary' : 'calm',
    reasons: appraise(w, a, p, index),
    reach: isHunter(a) ? far < lungeReach(a, p) && aside(a, p) < RIDE.lunge.aim : far < MARSH.beak,
  };
}

export function companyOf(w: World, a: Animal): Company | null {
  if (a.species !== 'wolf' && a.species !== 'deer') return null;
  const near = a.species === 'wolf' ? packOf(w, a.leader) : w.animals.filter((b) => b.species === 'deer' && distance(a, b) < 9);
  const others = near.filter((b) => b !== a);
  const mean = (get: (b: Animal) => number) => others.reduce((n, b) => n + get(b), 0) / Math.max(1, others.length);
  return {
    size: others.length + 1,
    x: mean((b) => b.x),
    y: mean((b) => b.y),
    leads: a.species === 'wolf' && a.leader === a.id,
    hunting: a.species === 'wolf' ? (w.hunts.find((h) => h.leader === a.leader)?.phase ?? null) : null,
    following: a.species === 'deer' && w.tick < (rideOf(w)?.calling ?? 0),
  };
}

/** Gọi được bầy: phải là đầu đàn, có con khác đi cùng, và có con mồi đáng để cả bầy săn */
export function canRally(w: World, a: Animal, prey: { species: Species } | null) {
  return a.species === 'wolf' && a.leader === a.id && isAdult(a) && a.energy < RIDE.sated && prey !== null && prey.species !== 'rabbit' && !w.hunts.some((h) => h.leader === a.id) && packOf(w, a.id).length > 1;
}

function rally(w: World, a: Animal, index: Index) {
  const prey = quarryOf(w, a);
  if (!prey || !canRally(w, a, prey)) return;
  for (const b of packOf(w, a.id)) if (b !== a && b.chase < 0) b.chase = 0;
  w.hunts.push({ leader: a.id, prey: prey.id, phase: 'encircle', since: w.tick, reasons: appraise(w, a, prey, index) });
}

/** Lao tới con mồi trước mặt; chạm được thì mới xét bắt được hay trượt. */
function lunge(w: World, a: HunterAnimal, ride: Ride, index: Index, dead: Map<number, DeathCause>) {
  const prey = index.byId.get(a.targetId);
  const alive = prey && !dead.has(prey.id) && !safe(w, prey) ? prey : null;
  const homing = alive && aside(a, alive) < RIDE.lunge.aim && distance(a, alive) < 4;
  const far = alive ? distance(a, alive) : Infinity;
  const pace = leap(a, alive);
  stride(w, a, homing ? Math.atan2(alive.y - a.y, alive.x - a.x) : a.heading, homing ? Math.min(pace, far) : pace);
  setTarget(a, State.Hunt, a.x, a.y, 'pounce');
  ride.lunge--;
  const close = alive && distance(a, alive) < RIDE.lunge.hit && landBetween(w, a, alive);
  if (!close && ride.lunge > 0) return;
  ride.lunge = 0;
  const hit = !!close && bite(w, a, alive, index, dead, alive.state === State.Flee ? RIDE.onTheRun : 1);
  ride.ready = w.tick + (hit ? RIDE.feast : RIDE.lunge.rest);
  if (alive) ride.last = { hit, species: alive.species, tick: w.tick };
  if (!hit) breathe(ride, -RIDE.missed);
}

function prowl(w: World, a: HunterAnimal, ride: Ride, index: Index, dead: Map<number, DeathCause>) {
  if (ride.lunge > 0) return lunge(w, a, ride, index, dead);
  if (ride.deed === 'call') {
    rally(w, a, index);
    ride.deed = null;
  }
  const prey = quarryOf(w, a);
  a.targetId = prey?.id ?? -1;
  if (ride.deed === 'strike') {
    ride.deed = null;
    if (!ride.spent && a.energy < RIDE.sated && w.tick >= ride.ready && !repelled(w, a)) {
      ride.lunge = RIDE.lunge.ticks;
      breathe(ride, -RIDE.lunge.cost);
      return lunge(w, a, ride, index, dead);
    }
  }
  steer(w, a, ride);
  // Đầu đàn đã lao lên thì cả bầy cùng đuổi.
  const plan = a.state === State.Hunt ? w.hunts.find((h) => h.leader === a.id && h.phase === 'encircle') : undefined;
  if (plan && prey?.id === plan.prey && distance(a, prey) < STALK.wolf.launchAt + 2) Object.assign(plan, { phase: 'chase', since: w.tick });
}

/** Diệc: lội từng bước ở chỗ nông, giữ phím chạy thì bay. Trên nước sâu thì không đậu được. */
function wade(w: World, a: Animal, ride: Ride, dead: Map<number, DeathCause>) {
  const deep = (x: number, y: number) => w.terrain.water[tileAt(x, y)] === 1 && !w.marsh?.shallow[tileAt(x, y)] && w.blocked[tileAt(x, y)] > 0;
  const tile = tileAt(a.x, a.y);
  if (wet(w, tile)) a.water = 1;
  ride.aloft = (ride.run && ride.angle !== null) || deep(a.x, a.y);
  if (ride.aloft) {
    ride.calm = ride.court = 0;
    ride.deed = null;
    const land = w.terrain.toLand[tile];
    const home = land >= 0 ? Math.atan2(Math.floor(land / SIZE) + 0.5 - a.y, (land % SIZE) + 0.5 - a.x) : a.heading;
    stride(w, a, ride.angle ?? home, runOf(a), true);
    return setTarget(a, State.Travel, a.x, a.y, 'fly');
  }
  if (ride.deed === 'strike') {
    ride.deed = null;
    const frog = quarryOf(w, a);
    if (frog && a.energy < RIDE.sated && !dead.has(frog.id) && w.tick >= a.alarmUntil && distance(a, frog) < MARSH.beak) {
      const hit = peck(w, a, frog, ride.calm >= RIDE.heron.calm ? MARSH.strikeStill : MARSH.strikeMoving, dead);
      ride.last = { hit, species: 'frog', tick: w.tick };
      a.alarmUntil = w.tick + RIDE.heron.recover;
      a.heading = Math.atan2(frog.y - a.y, frog.x - a.x);
    }
  }
  const from = { x: a.x, y: a.y };
  steer(w, a, ride);
  if (deep(a.x, a.y)) Object.assign(a, from);
  if (ride.angle !== null && ride.sneak) setTarget(a, State.Stalk, a.x, a.y, 'wadestalk');
}

/** Một tick của con đang được nhập vai */
export function control(w: World, a: Animal, ride: Ride, index: Index, dead: Map<number, DeathCause>) {
  if (isHunter(a)) prowl(w, a, ride, index, dead);
  else if (a.species === 'heron') wade(w, a, ride, dead);
  else steer(w, a, ride);
}

/** Mồi quanh đây trong tầm đánh hơi, để chỉ đường khi chưa thấy con nào */
export function scentOf(w: World, a: Animal): { x: number; y: number; species: Species } | null {
  if (!isKiller(a.species)) return null;
  const kinds: readonly Species[] = a.species === 'wolf' ? PREY.wolf.slice(0, 4) : [HUNT_FIRST[a.species]];
  let best: Animal | null = null;
  let near = a.species === 'heron' ? 30 : 40;
  for (const p of w.animals) {
    if (!kinds.includes(p.species) || safe(w, p)) continue;
    const d = distance(a, p) + (landBetween(w, a, p) ? 0 : 12);
    if (d < near) [near, best] = [d, p];
  }
  return best && { x: best.x, y: best.y, species: best.species };
}
const HUNT_FIRST = { fox: HUNT.fox.prey, heron: 'frog' } as const;

/** Tất cả những gì màn hình nhập vai cần biết về việc săn và về đàn */
export interface Beast {
  quarry: Quarry | null;
  scent: { x: number; y: number; species: Species } | null;
  company: Company | null;
  /** Gọi bầy vây con đang nhắm được */
  rally: boolean;
  last: { hit: boolean; species: Species; tick: number } | null;
  /** Vừa bị chó hoặc trâu đuổi nên chưa dám vồ */
  repelled: boolean;
  aloft: boolean;
  /** Diệc đã đứng im đủ lâu để mổ chuẩn */
  steady: boolean;
}

export function beastOf(w: World, a: Animal, index: Index): Beast {
  const ride = rideOf(w);
  const quarry = ride?.aloft ? null : quarryView(w, a, index);
  return {
    quarry,
    scent: quarry ? null : scentOf(w, a),
    company: companyOf(w, a),
    rally: canRally(w, a, quarry),
    last: ride?.last ?? null,
    repelled: a.species === 'wolf' && repelled(w, a),
    aloft: ride?.aloft ?? false,
    steady: (ride?.calm ?? 0) >= RIDE.heron.calm,
  };
}
