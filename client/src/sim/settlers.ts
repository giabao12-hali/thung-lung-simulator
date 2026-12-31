import { arrived, cellAt, CELLS, distance, followField, landBetween, move, openWay, setTarget } from './body';
import { dayOf, hourFraction, nightsOf, seasonOf, snowCover } from './calendar';
import { BIOMES } from './biomes';
import { record } from './chronicle';
import { SETTLER, SIZE, TICKS_PER_DAY, TILES } from './config';
import { fleeFire } from './fire';
import { Zone } from './habits';
import { leaveIce } from './ice';
import { lifeOf, nameOf, rescued } from './lineage';
import { HOUSE } from './obstacles';
import { kept } from './omens';
import { Rng } from './rng';
import { flowField, forNeighbours, tileAt } from './terrain';
import { State, type Animal, type Settler, type World } from './types';
import { isWary, shift } from './wary';

/**
 * Ba người ở ba bản đồ còn lại: tiều phu trong rừng, người đánh cá ở đầm lầy, kiểm lâm trên núi tuyết.
 * Cùng một nếp sống (sáng đi làm, tối hay mưa bão thì về nhà), khác nhau ở việc làm và ở dấu vết để lại.
 * Họ có bộ may rủi riêng, tính từ hạt giống và tick, nên không làm xáo trộn bộ ngẫu nhiên của thú.
 */

type Spot = { x: number; y: number };
const NAMES: Record<Settler['kind'], string[]> = {
  woodcutter: ['Bác Lâm', 'Chú Mộc', 'Cô Tùng', 'Bác Gỗ', 'Cô Trầm', 'Chú Sồi'],
  fisher: ['Bác Chài', 'Cô Sen', 'Chú Lưới', 'Bác Đăng', 'Cô Bèo', 'Chú Vịnh'],
  ranger: ['Chú Phong', 'Cô Tuyết', 'Bác Vân', 'Cô Đỉnh', 'Chú Kha', 'Bác Sương'],
};
const JOB = { forest: 'woodcutter', marsh: 'fisher', snow: 'ranger' } as const;
export const JOB_NAMES: Record<Settler['kind'], string> = { woodcutter: 'tiều phu', fisher: 'người đánh cá', ranger: 'kiểm lâm' };

const centre = (i: number): Spot => ({ x: (i % SIZE) + 0.5, y: Math.floor(i / SIZE) + 0.5 });
const dice = (w: World, salt: number) => new Rng(w.seed ^ Math.imul(w.tick + salt * 7919, 0x9e3779b1));
const doorOf = (s: Settler): Spot => ({ x: s.house.x + Math.cos(s.house.dir) * HOUSE.door, y: s.house.y + Math.sin(s.house.dir) * HOUSE.door });
const near = (s: Settler, to: Spot, r = 0.7) => distance(s.body, to) < r;
/** Chỗ người này coi là thiêng, không đụng tới nữa */
const sacred = (w: World, s: Settler, at: Spot) => s.taboo.some((t) => w.tick < t.until && distance(t, at) < t.r);

// ───────────── Dọn tới ─────────────

/** Nước liền với ô này, tính theo đường thuyền đi được */
function boatField(w: World, goal: number) {
  const { water } = w.terrain;
  const shut = new Uint8Array(TILES);
  for (let i = 0; i < TILES; i++) shut[i] = water[i] ? 0 : 1;
  return flowField(shut, [goal]);
}

/** Hồ lớn nhất của bản đồ */
function bigLake(w: World): Uint8Array {
  const { water } = w.terrain;
  const seen = new Uint8Array(TILES);
  let best = new Uint8Array(TILES);
  let most = 0;
  for (let i = 0; i < TILES; i++) {
    if (!water[i] || seen[i]) continue;
    const { dist } = boatField(w, i);
    const mask = new Uint8Array(TILES);
    let n = 0;
    for (let j = 0; j < TILES; j++) {
      if (dist[j] >= 9999) continue;
      seen[j] = mask[j] = 1;
      n++;
    }
    if (n > most) [most, best] = [n, mask];
    if (most > TILES * 0.15) break;
  }
  return best;
}

function buildHouse(w: World, kind: Settler['kind']): { house: Settler['house']; pier: Settler['pier'] } {
  const { land, zone, water, river, shoreDist } = w.terrain;
  const lake = kind === 'fisher' ? bigLake(w) : null;
  let best = land[0];
  let most = -Infinity;
  for (const i of land) {
    const at = centre(i);
    if (Math.min(at.x, at.y, SIZE - at.x, SIZE - at.y) < 9) continue;
    let wood = 0;
    let wet = 0;
    let steep = 0;
    let shore = 99;
    for (let y = -8; y <= 8; y += 2) for (let x = -8; x <= 8; x += 2) {
      const j = tileAt(at.x + x, at.y + y);
      const d = Math.hypot(x, y);
      if (zone[j] === Zone.Forest && d > 4) wood++;
      if (d > 4.5) continue;
      if (water[j] || river[j]) wet++;
      steep += w.alpine?.cliff[j] ?? 0;
    }
    if (wet || zone[i] === Zone.Highland) continue;
    if (lake) {
      for (let y = -8; y <= 8; y++) for (let x = -8; x <= 8; x++) if (lake[tileAt(at.x + x, at.y + y)]) shore = Math.min(shore, Math.hypot(x, y));
      if (shore > 8) continue;
    }
    const off = distance(at, { x: SIZE / 2, y: SIZE / 2 });
    const score = (zone[i] === Zone.Meadow ? 8 : 0) - off * (lake ? 0.15 : 0.35) - steep * 6 + (lake ? -shore * 1.5 : Math.min(wood, 22) * 0.6) - (kind === 'woodcutter' && shoreDist[i] < 6 ? 4 : 0);
    if (score > most) [most, best] = [score, i];
  }
  const at = centre(best);
  let pier: Settler['pier'] = null;
  let toward: Spot = { x: SIZE / 2, y: SIZE / 2 };
  if (lake) {
    // Bến là mép nước gần nhà nhất mà đi bộ thẳng tới được.
    let close = Infinity;
    for (const i of land) {
      const shore = centre(i);
      const d = distance(shore, at);
      if (d >= close || river[i] || (d > 0.1 && !landBetween(w, { ...at, species: 'dog' } as Animal, shore))) continue;
      let wet = -1;
      forNeighbours(i, (j) => {
        if (lake[j] && (j % SIZE === i % SIZE || Math.floor(j / SIZE) === Math.floor(i / SIZE))) wet = j;
      });
      if (wet < 0) continue;
      close = d;
      pier = { ...shore, bx: centre(wet).x, by: centre(wet).y };
    }
    if (pier) toward = pier;
  } else {
    // Cửa quay về phía rừng.
    let n = 0;
    const sum = { x: 0, y: 0 };
    for (const i of land) {
      const p = centre(i);
      if (zone[i] !== Zone.Forest || distance(p, at) > 14) continue;
      sum.x += p.x;
      sum.y += p.y;
      n++;
    }
    if (n) toward = { x: sum.x / n, y: sum.y / n };
  }
  return { house: { ...at, dir: Math.atan2(toward.y - at.y, toward.x - at.x) }, pier };
}

/** Người mới dọn tới. Trả về null ở thảo nguyên, nơi đã có người chăn cừu. */
export function welcome(w: World, id: number): Settler | null {
  if (w.biome === 'steppe') return null;
  const kind = JOB[w.biome];
  const { house, pier } = buildHouse(w, kind);
  const like = w.animals[0];
  // Thân để đi lại, mượn cách bước của con chó; không nằm trong danh sách con vật.
  const body: Animal = { ...like, id, species: 'dog', female: false, age: 20, maxAge: 999, energy: 1, water: 1, pregnant: 0, state: State.Rest, intent: null, targetId: -1, haunts: [], reasons: [], post: null, trust: 0, veer: 0, leader: 0, genes: { speed: 1, sight: 1, coat: 1 }, sire: null, heading: house.dir };
  const names = NAMES[kind];
  const s: Settler = {
    kind, name: names[w.seed % names.length], house, body, pier, task: 'sleep', inside: true, since: w.tick, done: -1, load: 0, stock: 0.5, count: 0, total: 0, stuck: 0, dodge: 0, was: { x: body.x, y: body.y },
    goal: null, way: null, toHome: new Int32Array(0), toPier: null, patch: null, patchYear: -1, bare: null,
    afloat: false, boat: pier ? { x: pier.bx, y: pier.by, dir: Math.atan2(pier.by - pier.y, pier.bx - pier.x) } : null, patient: 0, last: null, told: -99, taboo: [], signs: [], sign: null, hideUntil: 0,
  };
  Object.assign(body, doorOf(s));
  s.toHome = flowField(w.terrain.water, [tileAt(body.x, body.y)]).next;
  if (pier) s.toPier = boatField(w, tileAt(pier.bx, pier.by)).next;
  setTarget(body, State.Rest, body.x, body.y);
  tidy(w, s);
  return s;
}

/** Quanh nhà không có cây, hang thỏ hay cỏ cao. */
function tidy(w: World, s: Settler) {
  for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) {
    if (Math.hypot(x, y) > 4.3) continue;
    const i = tileAt(s.house.x + x, s.house.y + y);
    w.tree[i] = 0;
    w.litter[i] = 0;
    if (Math.hypot(x, y) < 2.4) w.grass[i] = 0;
    if (w.burrow[i]) w.burrowsDirty = true;
    w.burrow[i] = 0;
  }
}

// ───────────── Một ngày ─────────────

export function updateSettler(w: World) {
  const s = w.settler;
  if (!s) return;
  const b = s.body;
  if (w.tick % TICKS_PER_DAY === 0) {
    tidy(w, s);
    s.taboo = s.taboo.filter((t) => w.tick < t.until);
    // Bếp lửa và bữa ăn; trời lạnh thì tốn hơn.
    s.stock = Math.max(0, s.stock - SETTLER.eats - Math.max(0, SETTLER.coldFrom - w.weather.temp) * SETTLER.warms);
    if (dayOf(w.tick) % 24 === 0) yearEnd(w, s);
  }
  if (w.tick % SETTLER.every === 0) {
    // Muốn đi mà mãi không nhích được thì bỏ đó, lách ra hướng khác một đoạn rồi mới nghĩ tiếp.
    if (s.inside || s.afloat || b.state !== State.Travel || distance(b, s.was) > 0.12) s.stuck = 0;
    else if (++s.stuck >= 5) {
      s.stuck = 0;
      s.dodge = w.tick + 24;
      if (s.kind === 'ranger') s.goal = null;
      const to = openWay(w, b, dice(w, 1).range(-Math.PI, Math.PI), 2.5);
      setTarget(b, State.Travel, to.x, to.y);
    }
    s.was = { x: b.x, y: b.y };
    if (w.tick >= s.dodge) decide(w, s);
  }
  if (s.inside || s.afloat || arrived(b)) return;
  move(w, b, b.state === State.Flee ? SETTLER.pace.run : s.load > 0 ? SETTLER.pace.laden : SETTLER.pace[s.kind]);
}

function decide(w: World, s: Settler) {
  const b = s.body;
  const now = dayOf(w.tick);
  const hour = hourFraction(now);
  const today = nightsOf(now);
  // Đang tìm cứu một con thì làm cho xong rồi mới về.
  const saving = s.patient > 0 && (s.task === 'track' || s.task === 'aid') && hour < SETTLER.care.latest && distance(b, s.house) < SETTLER.care.at[1];
  const up = saving || hour > (seasonOf(now) === 3 ? SETTLER.wakeWinter : SETTLER.wake) && hour < Math.min(SETTLER.dusk, SETTLER.homeBy - distance(b, s.house) * SETTLER.perTile[s.kind]);
  const held = kept(w, s);
  const foul = held || w.weather.rain >= (s.task === 'shelter' ? 0.35 : 0.55) || (w.weather.snow > 0.85 && s.kind !== 'ranger');
  if (s.inside) {
    s.task = !up ? 'sleep' : held ? 'hide' : s.kind === 'fisher' && w.iceShare > 0 ? 'mend' : 'indoors';
    // Trễ quá thì để mai, kẻo tối chưa về kịp.
    if (!up || foul || hour > SETTLER.lastStart || s.done === today || !ready(w, s)) return;
    s.inside = false;
    s.goal = null;
    Object.assign(b, doorOf(s), { heading: s.house.dir });
  }
  if (!s.afloat && offIce(w, s)) return;
  if (!s.afloat && fleeFire(w, b)) return begin(w, s, 'fire');
  if (foul || !up || s.done === today || !work(w, s, today)) goHome(w, s, held ? 'hide' : foul ? 'shelter' : 'home');
}

/** Đang ở trên hồ băng mà băng yếu thì vào bờ ngay; lỡ băng tan dưới chân thì ngoi lên bờ gần nhất. */
function offIce(w: World, s: Settler) {
  const b = s.body;
  const { water, toLand } = w.terrain;
  let at = tileAt(b.x, b.y);
  if (!water[at]) return false;
  if (!w.blocked[at]) return leaveIce(w, b);
  for (let k = 0; k < TILES && water[at]; k++) at = toLand[at];
  Object.assign(b, centre(at));
  setTarget(b, State.Alert, b.x, b.y);
  s.goal = null;
  return true;
}

function begin(w: World, s: Settler, task: Settler['task']) {
  if (s.task !== task) s.since = w.tick;
  s.task = task;
}

/** Hôm nay có việc gì đáng ra khỏi nhà không */
function ready(w: World, s: Settler) {
  if (s.kind === 'ranger') return true;
  if (s.kind === 'fisher') return !!s.pier && !w.iceShare && s.stock < SETTLER.enough;
  return s.stock < SETTLER.enough || planting(w, s);
}

const work = (w: World, s: Settler, today: number) => (s.kind === 'woodcutter' ? cutWood(w, s, today) : s.kind === 'fisher' ? goFishing(w, s, today) : patrol(w, s, today));

/** Đi bộ tới đâu đó: thấy đường thẳng thì đi thẳng, không thì theo bản đồ đường đi đã kẻ tới đúng chỗ đó. */
function walk(w: World, s: Settler, task: Settler['task'], to: Spot, next: Int32Array | null) {
  begin(w, s, task);
  const b = s.body;
  if (landBetween(w, b, to) || !next || !followField(w, b, State.Travel, next)) setTarget(b, State.Travel, to.x, to.y);
}

/** Chọn nơi tới và kẻ đường tới đó */
function aimAt(w: World, s: Settler, to: Spot) {
  s.goal = to;
  s.way = flowField(w.terrain.water, [tileAt(to.x, to.y)]).next;
}

function goHome(w: World, s: Settler, task: Settler['task']) {
  if (s.afloat) {
    begin(w, s, task === 'home' ? 'rowback' : task);
    if (row(w, s, { x: s.pier!.bx, y: s.pier!.by }, s.toPier!)) land(s);
    return;
  }
  const door = doorOf(s);
  if (!near(s, door)) return walk(w, s, task === 'home' && s.load > 0 ? 'haul' : task, door, s.toHome);
  s.stock = Math.min(1, s.stock + s.load);
  s.load = 0;
  s.inside = true;
  s.task = 'indoors';
}

// ───────────── Tiều phu ─────────────

/** Xuân và thu là mùa trồng: ngày trồng, ngày chặt xen kẽ. */
const planting = (w: World, s: Settler) => !!s.bare && !sacred(w, s, s.bare) && seasonOf(dayOf(w.tick)) % 2 === 0 && nightsOf(dayOf(w.tick)) % 2 === 0;

function around(at: Spot, r: number, fn: (i: number) => void) {
  const n = Math.ceil(r);
  for (let y = -n; y <= n; y++) for (let x = -n; x <= n; x++) if (Math.hypot(x, y) <= r) fn(tileAt(at.x + x, at.y + y));
}

const timber = (w: World, i: number) => w.tree[i] >= SETTLER.wood.ripe && !w.fire[i] && !w.terrain.river[i];

/** Khoảnh rừng nhiều cây già, không xa nhà; mỗi năm một khoảnh, chặt xong thì trồng lại. */
function chooseCoupe(w: World, s: Settler, farther = 0): Spot | null {
  const { zone, land } = w.terrain;
  const min = SETTLER.wood.at[0];
  const max = SETTLER.wood.at[1] + farther;
  let best: Spot | null = null;
  let most = SETTLER.wood.worth;
  for (let k = 0; k < land.length; k += 2) {
    const i = land[k];
    const at = centre(i);
    const far = distance(at, s.house);
    if (zone[i] !== Zone.Forest || far < min || far > max || sacred(w, s, at) || (s.bare && distance(at, s.bare) < SETTLER.wood.coupe * 1.5) || !landBetween(w, { ...at, species: 'dog' } as Animal, doorOf(s))) continue;
    let n = 0;
    around(at, SETTLER.wood.coupe, (j) => (n += timber(w, j) ? w.tree[j] : 0));
    if (n - far * 0.15 > most) [most, best] = [n - far * 0.15, at];
  }
  // Gần nhà hết cây già thì đi xa hơn.
  return best ?? (farther ? null : chooseCoupe(w, s, 6));
}

function nearestIn(s: Settler, at: Spot, r: number, ok: (i: number) => boolean) {
  let best: Spot | null = null;
  around(at, r, (i) => {
    if (ok(i) && (!best || distance(centre(i), s.body) < distance(best, s.body))) best = centre(i);
  });
  return best as Spot | null;
}

function cutWood(w: World, s: Settler, today: number): boolean {
  const { trees, saplings, chop, dig, coupe, log, spare } = SETTLER.wood;
  const b = s.body;
  const year = Math.floor(dayOf(w.tick) / 24);
  const plants = s.task === 'plant' || (s.task !== 'fell' && planting(w, s));
  if (plants) {
    const bareSpot = (i: number) => w.tree[i] === 0 && !w.burrow[i] && !w.blocked[i] && !w.terrain.river[i] && !w.fire[i] && (i % 2 ^ Math.floor(i / SIZE) % 2) === 0;
    if (!s.goal || !bareSpot(tileAt(s.goal.x, s.goal.y))) {
      const next = s.bare && nearestIn(s, s.bare, coupe, bareSpot);
      if (!next) return finish(s, today);
      aimAt(w, s, next);
    }
    if (!near(s, s.goal!, 0.9)) return walk(w, s, 'plant', s.goal!, s.way), rest(w, s);
    if (!busy(w, s, 'plant', dig)) return true;
    w.tree[tileAt(s.goal!.x, s.goal!.y)] = 0.07;
    s.goal = null;
    if (++s.patient >= saplings) return finish(s, today);
    return true;
  }
  if (!s.patch || s.patchYear !== year || sacred(w, s, s.patch)) {
    s.patch = chooseCoupe(w, s);
    s.patchYear = year;
    s.goal = null;
    if (!s.patch) return finish(s, today);
  }
  // Mỗi khoảnh chừa lại vài cây giống, và chừa cây đang cháy.
  if (!s.goal || !timber(w, tileAt(s.goal.x, s.goal.y))) {
    let left = 0;
    around(s.patch, coupe, (i) => (left += timber(w, i) ? 1 : 0));
    const next = left > spare ? nearestIn(s, s.patch, coupe, (i) => timber(w, i) && !sacred(w, s, centre(i))) : null;
    if (!next) {
      s.bare = s.patch;
      s.patch = null;
      return finish(s, today);
    }
    aimAt(w, s, next);
  }
  if (!near(s, s.goal!, 1.15)) return walk(w, s, 'fell', s.goal!, s.way), rest(w, s);
  b.heading = Math.atan2(s.goal!.y - b.y, s.goal!.x - b.x);
  if (!busy(w, s, 'fell', chop)) return true;
  const tile = tileAt(s.goal!.x, s.goal!.y);
  w.tree[tile] = 0;
  w.fruit[tile] = 0;
  w.nutrients[tile] = Math.min(1, w.nutrients[tile] + 0.08);
  // Cành khô quanh đó cũng nhặt về đun, rừng bớt mồi lửa.
  around(s.goal!, 2, (i) => (w.litter[i] *= 0.6));
  s.bare = { ...s.patch };
  s.load += log;
  s.count++;
  s.total++;
  s.goal = null;
  return s.load >= log * trees - 1e-6 ? finish(s, today) : true;
}

/** Đang đi thì chưa bắt đầu làm; trả về true để vẫn tính là đang bận. */
function rest(w: World, s: Settler) {
  s.since = w.tick;
  return true;
}
/** Đứng làm một chỗ cho đủ lâu */
function busy(w: World, s: Settler, task: Settler['task'], ticks: number) {
  begin(w, s, task);
  setTarget(s.body, State.Alert, s.body.x, s.body.y);
  if (w.tick - s.since < ticks) return false;
  s.since = w.tick;
  return true;
}
function finish(s: Settler, today: number) {
  s.done = today;
  s.goal = null;
  s.patient = 0;
  return false;
}

// ───────────── Người đánh cá ─────────────

/** Cá trong khúc hồ này còn bao nhiêu, 1 = đầy */
export const fishAt = (w: World, at: Spot) => w.marsh?.fish[cellAt(at.x, at.y)] ?? 1;
/** Khúc hồ này so với lúc đầy còn bao nhiêu cá: lấy chỗ vơi nhất, vì cả hồ thì gần như lúc nào cũng đầy */
export const fishLeft = (w: World) => (w.marsh ? Math.min(...w.marsh.fish) : 1);
/** Bắt bớt cá ở đây; trả về phần bắt được */
export function takeFish(w: World, at: Spot, share: number) {
  if (!w.marsh) return 0;
  const cell = cellAt(at.x, at.y);
  const got = w.marsh.fish[cell] * share;
  w.marsh.fish[cell] -= got;
  return got;
}
export const noFishYet = () => new Float32Array(CELLS * CELLS).fill(1);
/** Mỗi nhịp cá sinh sôi trở lại; vớt cạn thì lâu đầy hơn. */
export function spawnFish(w: World) {
  const { fish } = w.marsh!;
  for (let k = 0; k < fish.length; k++) fish[k] = Math.min(1, fish[k] + SETTLER.fish.regrow * (0.15 + fish[k]) * (1.15 - fish[k]));
}

const waterBetween = (w: World, a: Spot, b: Spot) => {
  const steps = Math.ceil(distance(a, b) * 3);
  for (let k = 1; k <= steps; k++) if (!w.terrain.water[tileAt(a.x + ((b.x - a.x) * k) / steps, a.y + ((b.y - a.y) * k) / steps)]) return false;
  return true;
};

/** Chèo tới `to`; trả về true khi tới nơi. Gọi mỗi lần nghĩ nên đi luôn mấy tick một lúc. */
function row(w: World, s: Settler, to: Spot, next: Int32Array): boolean {
  const b = s.body;
  for (let k = 0; k < SETTLER.every; k++) {
    if (distance(b, to) < 0.35) return true;
    const here = tileAt(b.x, b.y);
    const via = waterBetween(w, b, to) ? to : next[here] >= 0 ? centre(next[here]) : to;
    const want = Math.atan2(via.y - b.y, via.x - b.x);
    const off = Math.atan2(Math.sin(want - b.heading), Math.cos(want - b.heading));
    b.heading += Math.max(-0.09, Math.min(0.09, off));
    // Quay mũi thuyền trước rồi mới chèo mạnh.
    const step = Math.min(distance(b, via), SETTLER.pace.row * Math.max(0.15, Math.cos(off)));
    b.x += Math.cos(want) * step;
    b.y += Math.sin(want) * step;
  }
  Object.assign(s.boat!, { x: b.x, y: b.y, dir: b.heading });
  return false;
}

function land(s: Settler) {
  const p = s.pier!;
  s.afloat = false;
  Object.assign(s.boat!, { x: p.bx, y: p.by });
  Object.assign(s.body, { x: p.x, y: p.y });
  setTarget(s.body, State.Alert, p.x, p.y);
}

/** Khúc nước còn nhiều cá, không quá xa bến; đánh ở đâu nhiều thì lần sau dời đi chỗ khác. */
function chooseWater(w: World, s: Settler): Spot | null {
  const rng = dice(w, 3);
  const { reach } = SETTLER.fish;
  const field = boatField(w, tileAt(s.pier!.bx, s.pier!.by)).dist;
  let best: Spot | null = null;
  let most = -Infinity;
  for (let i = 0; i < TILES; i++) {
    if (field[i] < reach[0] || field[i] > reach[1]) continue;
    const at = centre(i);
    if (sacred(w, s, at)) continue;
    const score = fishAt(w, at) * 5 - field[i] * 0.05 - (w.marsh!.shallow[i] ? 1 : 0) + rng.next();
    if (score > most) [most, best] = [score, at];
  }
  return best;
}

function goFishing(w: World, s: Settler, today: number): boolean {
  if (w.iceShare) return finish(s, today);
  if (!s.goal || sacred(w, s, s.goal)) {
    const spot = chooseWater(w, s);
    if (!spot) return finish(s, today);
    s.goal = spot;
    s.way = boatField(w, tileAt(spot.x, spot.y)).next;
  }
  if (!s.afloat) {
    if (!near(s, s.pier!, 0.9)) return walk(w, s, 'launch', s.pier!, null), true;
    s.afloat = true;
    Object.assign(s.body, { x: s.boat!.x, y: s.boat!.y, heading: s.boat!.dir });
  }
  if (s.task !== 'fish') {
    begin(w, s, 'row');
    if (!row(w, s, s.goal, s.way!)) return true;
  }
  if (!busy(w, s, 'fish', SETTLER.fish.cast)) return true;
  s.load = takeFish(w, s.body, SETTLER.fish.share) * SETTLER.fish.worth;
  s.count++;
  s.total++;
  return finish(s, today);
}

// ───────────── Kiểm lâm ─────────────

/** Con yếu nhất gần đây mà người này nhận ra; có tuyết thì lần theo dấu chân nên biết từ xa hơn. */
function weakest(w: World, s: Settler): Animal | null {
  const { sees, tracks, weak, size } = SETTLER.care;
  const snowy = snowCover(BIOMES[w.biome].cover, dayOf(w.tick)) > 0.3;
  const reach = snowy ? tracks : sees;
  let best: Animal | null = null;
  let most = 0;
  for (const a of w.animals) {
    const d = distance(a, s.body);
    if (d > reach || a.energy > (a.id === s.patient ? weak * 2.3 : weak) || a.state === State.Hide || a.state === State.Hunt || distance(a, s.house) > SETTLER.care.range || sacred(w, s, a)) continue;
    const worth = (size[a.species] ?? 0) * (1 - a.energy) * (1.2 - d / reach) * (a.id === s.patient ? 2 : 1);
    if (worth > most && landBetween(w, s.body, a)) [most, best] = [worth, a];
  }
  return best;
}

function patrol(w: World, s: Settler, today: number): boolean {
  const { at, meal, tend } = SETTLER.care;
  const found = weakest(w, s);
  s.patient = found?.id ?? 0;
  if (found) {
    if (!near(s, found, 1.3)) {
      walk(w, s, 'track', found, null);
      return true;
    }
    if (!busy(w, s, 'aid', tend)) {
      // Con yếu nằm yên cho người ta đỡ.
      setTarget(found, State.Rest, found.x, found.y);
      return true;
    }
    found.energy = Math.max(found.energy, meal);
    found.water = Math.max(found.water, 0.7);
    if (isWary(found)) shift(found, SETTLER.care.trust);
    const name = nameOf(lifeOf(w, found));
    rescued(w, found, s.name);
    s.last = { name, species: found.species, day: dayOf(w.tick) };
    s.count++;
    s.total++;
    if (dayOf(w.tick) - s.told >= 12) {
      s.told = dayOf(w.tick);
      record(w, 'life', `${s.name} lần theo dấu chân, cho ${name} đang lả ăn lại sức.`, found.id);
    }
    return finish(s, today);
  }
  if (!s.goal) {
    // Mỗi ngày đi tuần một phía.
    const rng = dice(w, 5);
    const door = { ...doorOf(s), species: 'dog' } as Animal;
    for (let k = 0; k < 40 && !s.goal; k++) {
      const angle = rng.range(-Math.PI, Math.PI);
      const r = rng.range(at[0], at[1]);
      const to = { x: s.house.x + Math.cos(angle) * r, y: s.house.y + Math.sin(angle) * r };
      if (to.x < 3 || to.y < 3 || to.x > SIZE - 3 || to.y > SIZE - 3 || sacred(w, s, to) || (w.alpine?.cliff[tileAt(to.x, to.y)] ?? 0) > 0.4 || !landBetween(w, door, to)) continue;
      aimAt(w, s, to);
    }
    if (!s.goal) return finish(s, today);
  }
  if (!near(s, s.goal, 1)) return walk(w, s, 'patrol', s.goal, s.way), true;
  return finish(s, today);
}

// ───────────── Cuối năm ─────────────

function yearEnd(w: World, s: Settler) {
  const n = s.count;
  s.count = 0;
  if (!n) return;
  if (s.kind === 'woodcutter') record(w, 'life', `${s.name} chặt ${n} cây già trong năm, mở thêm một khoảng trống cho cỏ.`);
  else if (s.kind === 'fisher') record(w, 'life', `${s.name} chèo thuyền ra hồ ${n} chuyến trong năm.`);
  else record(w, 'life', `${s.name} cứu ${n} con vật kiệt sức trong năm.`);
}
