import { FOOD, MARSH, SETTLER, SIZE, WARY, TICKS_PER_DAY, TILES } from './config';
import { visionOf } from './genes';
import { arrived, distance, followField, isAdult, landBetween, openWay, setTarget, warded, zoneOf, type Index } from './body';
import { dayOf, hourFraction, seasonOf } from './calendar';
import { record } from './chronicle';
import { shun } from './dread';
import { fleeFire } from './fire';
import { findFood } from './grazers';
import { Zone } from './habits';
import { goDrink, keepWarm, leaveIce, onIce } from './ice';
import { caught, escaped } from './lineage';
import { bestFood, fording, habitOf, seekMate, shelter, thirsty, travel, wander } from './needs';
import { rideOf } from './ride';
import { fishAt, noFishYet, spawnFish, takeFish } from './settlers';
import { tileAt } from './terrain';
import { State, type Animal, type DeathCause, type Marsh, type World } from './types';
import { personNear, shyAway } from './wary';

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const centreOf = (tile: number) => ({ x: (tile % SIZE) + 0.5, y: Math.floor(tile / SIZE) + 0.5 });

// ───────────── Bùn ─────────────

export function buildMarsh(w: World): Marsh {
  const { water, river, land } = w.terrain;
  // Vùng nước nông sát bờ, nơi ếch bơi và trâu đầm mình.
  const shallow = new Uint8Array(TILES);
  for (const i of land) {
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) {
      const nx = (i % SIZE) + x;
      const ny = Math.floor(i / SIZE) + y;
      if (nx < 1 || ny < 1 || nx >= SIZE - 1 || ny >= SIZE - 1) continue;
      const j = ny * SIZE + nx;
      if (water[j] && !river[j]) shallow[j] = 1;
    }
  }
  const marsh: Marsh = { mud: new Float32Array(TILES), shallow, fish: noFishYet(), eaten: 0, told: -99, sang: -1 };
  w.marsh = marsh;
  soak(w, marsh);
  return marsh;
}

/** Bùn nằm sát mép nước; mưa làm nó lan rộng, nắng hạn làm khô, giá lạnh làm cứng lại. */
function soak(w: World, m: Marsh) {
  const { land, shoreDist, river } = w.terrain;
  const thawed = clamp01((w.weather.temp + 1) / 4) * (1 - w.weather.heat * 0.6);
  for (const i of land) {
    const near = MARSH.reach[shoreDist[i]] ?? 0;
    m.mud[i] = river[i] || !near ? 0 : near * thawed * clamp01((w.moisture[i] - MARSH.dry) / (MARSH.soaked - MARSH.dry));
  }
}

export function updateMarsh(w: World) {
  const m = w.marsh;
  if (!m || w.tick % MARSH.every) return;
  soak(w, m);
  if (w.tick % TICKS_PER_DAY === 0) spawnFish(w);
  const day = dayOf(w.tick);
  const year = Math.floor(day / 24);
  if (m.sang < year && seasonOf(day) === 0 && w.weather.rain > 0.4 && w.animals.some((a) => a.species === 'frog')) {
    m.sang = year;
    record(w, 'life', 'Cơn mưa đầu xuân, ếch kêu ran khắp đầm.');
  }
  if (w.tick % TICKS_PER_DAY === 0 && day % 24 === 0 && m.eaten) {
    record(w, 'life', `Năm qua diệc bắt được ${m.eaten} con ếch.`);
    m.eaten = 0;
  }
}

export const mudAt = (w: World, a: { x: number; y: number }) => w.marsh?.mud[tileAt(a.x, a.y)] ?? 0;

// ───────────── Ếch ─────────────

export const wet = (w: World, tile: number) => !!w.terrain.water[tile] || w.terrain.shoreDist[tile] <= 1;

/** Mặt nước nông gần nhất trong vài ô */
function pool(w: World, a: Animal) {
  let best: { x: number; y: number } | null = null;
  for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) {
    const to = { x: Math.floor(a.x) + x + 0.5, y: Math.floor(a.y) + y + 0.5 };
    if (to.x < 1 || to.y < 1 || to.x > SIZE - 1 || to.y > SIZE - 1) continue;
    const t = tileAt(to.x, to.y);
    if (!w.marsh!.shallow[t] || !w.blocked[t]) continue;
    if (!best || distance(a, to) < distance(a, best)) best = to;
  }
  return best;
}

export function decideFrog(w: World, a: Animal, index: Index, season: number, light: number) {
  const tile = tileAt(a.x, a.y);
  // Da ẩm: ở gần nước thì không bao giờ khát.
  if (wet(w, tile) || w.weather.rain > 0.3 || mudAt(w, a) > 0.2) a.water = 1;
  if (w.weather.temp < MARSH.sleepBelow) {
    // Vùi mình trong bùn ngủ qua mùa lạnh.
    if (a.intent !== 'hibernate' && w.terrain.shoreDist[tile] > 1 && !w.terrain.water[tile] && followField(w, a, State.Travel, w.terrain.toShore)) return;
    if (w.terrain.water[tile] && followField(w, a, State.Travel, w.terrain.toLand)) return;
    return setTarget(a, State.Hide, a.x, a.y, 'hibernate');
  }
  if (fleeFire(w, a)) return;
  const sight = visionOf(a);
  // Diệc đứng im như khúc cây thì ếch khó nhận ra.
  const seen = (still: number) => (h: Animal) =>
    h.state !== State.Rest && distance(a, h) < sight * (h.state === State.Alert ? still : h.state === State.Stalk ? still * 2 : 1) * w.rng.range(0.6, 1.2);
  const enemy = index.nearest('heron', a.x, a.y, sight, seen(MARSH.stillness)) ?? index.nearest('fox', a.x, a.y, sight, seen(1)) ?? personNear(w, a, WARY.frog);
  if (enemy) {
    a.alarmUntil = w.tick + 50;
    if (w.terrain.water[tile] && w.blocked[tile]) return setTarget(a, State.Hide, a.x, a.y, 'dive');
    const to = pool(w, a);
    if (to) return setTarget(a, State.Flee, to.x, to.y, 'dive');
    const away = openWay(w, a, Math.atan2(a.y - enemy.y, a.x - enemy.x), 3);
    return setTarget(a, State.Flee, away.x, away.y, 'dive');
  }
  if (a.state === State.Hide && w.tick < a.alarmUntil) return;
  if (!wet(w, tile) && w.terrain.shoreDist[tile] > 4 && followField(w, a, State.Travel, w.terrain.toShore)) return;
  if (seekMate(w, a, index, season)) return;
  if (a.energy < 0.7 || (a.state === State.Eat && a.energy < 0.95)) return setTarget(a, State.Eat, a.x, a.y);
  // Đêm xuân, ếch đực ngồi gọi bạn.
  if (!a.female && isAdult(a) && season < 2 && (light < 0.3 || w.weather.rain > 0.3) && w.rng.chance(0.8)) return setTarget(a, State.Alert, a.x, a.y, 'croak');
  if (w.rng.chance(0.7)) return a.state === State.Wander && !arrived(a) ? undefined : setTarget(a, State.Rest, a.x, a.y);
  const to = openWay(w, a, w.rng.range(-Math.PI, Math.PI), w.rng.range(1.5, 4));
  if (w.terrain.water[tileAt(to.x, to.y)] || w.terrain.shoreDist[tileAt(to.x, to.y)] <= 3) setTarget(a, State.Wander, to.x, to.y);
}

/** Côn trùng nhiều khi trời ấm và đất ẩm; đông ếch thì chia nhau. */
export function catchInsects(w: World, a: Animal, index: Index) {
  let crowd = 0;
  index.near('frog', a.x, a.y, 4, () => crowd++);
  const warm = clamp01((w.weather.temp - 4) / 16);
  a.food = 'insects';
  a.energy = Math.min(1, a.energy + (MARSH.insects * warm * (0.5 + w.moisture[tileAt(a.x, a.y)])) / (1 + crowd * 0.08));
}

// ───────────── Diệc ─────────────

const fly = (a: Animal, to: { x: number; y: number }) => setTarget(a, State.Travel, to.x, to.y, 'fly');

/** Bờ nước nhiều ếch, vắng diệc khác */
function fishingSpot(w: World, a: Animal, index: Index) {
  const { shoreDist, river } = w.terrain;
  let best: { x: number; y: number } | null = null;
  let score = -Infinity;
  for (let k = 0; k < 40; k++) {
    // Tìm quanh đây trước, càng về sau càng nhìn xa hơn.
    const r = 6 + k * 0.4;
    const x = a.x + w.rng.range(-r, r);
    const y = a.y + w.rng.range(-r, r);
    if (x < 2 || y < 2 || x > SIZE - 2 || y > SIZE - 2) continue;
    const i = tileAt(x, y);
    if (shoreDist[i] > 0 || river[i]) continue;
    const at = centreOf(i);
    let frogs = 0;
    let rivals = 0;
    index.near('frog', at.x, at.y, 5, (f) => f.state !== State.Hide && frogs++);
    index.near('heron', at.x, at.y, 6, (h) => h !== a && rivals++);
    const s = Math.min(6, frogs) - rivals * 3 - distance(a, at) * 0.12;
    if (s > score) {
      score = s;
      best = at;
    }
  }
  return best;
}

export function decideHeron(w: World, a: Animal, index: Index, season: number, light: number) {
  const tile = tileAt(a.x, a.y);
  if (wet(w, tile)) a.water = 1;
  if (fleeFire(w, a)) return;
  const flying = a.state === State.Travel || a.state === State.Flee;
  const awake = (h: Animal) => h.state !== State.Rest;
  const enemy = flying || a.intent === 'roost' ? null : index.nearest('fox', a.x, a.y, 4, awake) ?? index.nearest('wolf', a.x, a.y, 6, awake);
  if (enemy) {
    const to = openWay(w, a, Math.atan2(a.y - enemy.y, a.x - enemy.x) + w.rng.range(-0.6, 0.6), 12);
    return setTarget(a, State.Flee, to.x, to.y, 'takeoff');
  }
  if (flying && !arrived(a)) return;
  if (shyAway(w, a)) return;
  // Đang bay mà tới nơi là mặt nước sâu thì tìm chỗ đậu trên bờ.
  if (w.terrain.water[tile] && !w.marsh!.shallow[tile]) return fly(a, centreOf(w.terrain.toLand[tile]));
  if (light < 0.2 || (w.weather.kind === 'storm' && w.weather.rain > 0.5)) {
    if (w.tree[tile] > 0.4) return setTarget(a, State.Rest, a.x, a.y, 'roost');
    for (let k = 0; k < 30; k++) {
      const x = a.x + w.rng.range(-12, 12);
      const y = a.y + w.rng.range(-12, 12);
      if (x > 1 && y > 1 && x < SIZE - 1 && y < SIZE - 1 && w.tree[tileAt(x, y)] > 0.4) return fly(a, centreOf(tileAt(x, y)));
    }
    return setTarget(a, State.Rest, a.x, a.y, 'roost');
  }
  if (seekMate(w, a, index, season)) return;
  if (a.energy > 0.92 && a.state === State.Rest) return;
  if (a.energy > 0.97) return setTarget(a, State.Rest, a.x, a.y);
  const fishing = a.state === State.Alert || a.state === State.Stalk;
  const ashore = !wet(w, tile);
  if (ashore || (fishing && w.tick - a.since > MARSH.patience)) {
    const to = fishingSpot(w, a, index);
    a.since = w.tick;
    if (to && distance(a, to) > 1) return fly(a, to);
    if (ashore && !to && followField(w, a, State.Travel, w.terrain.toShore, 'fly')) return;
  }
  if (!fishing) a.since = w.tick;
  const frog = index.nearest('frog', a.x, a.y, 4, (f) => f.state !== State.Hide && landBetween(w, a, f));
  if (frog && distance(a, frog) > MARSH.beak) {
    // Lội từng bước thật chậm tới gần.
    a.targetId = frog.id;
    a.reasons = ['near'];
    return setTarget(a, State.Stalk, frog.x, frog.y, 'wadestalk');
  }
  setTarget(a, State.Alert, a.x, a.y, 'stand');
}

/** Mỗi tick khi đang rình: mổ con ếch trong tầm mỏ, hoặc thỉnh thoảng được con cá. */
export function strike(w: World, a: Animal, index: Index, dead: Map<number, DeathCause>) {
  if (a.state !== State.Alert && a.state !== State.Stalk) return;
  const tile = tileAt(a.x, a.y);
  // Mặt nước đóng băng thì chỉ còn mạch nước ấm là có cá.
  if (wet(w, tile) && (!w.iceShare || w.weather.temp > 0 || w.rng.chance(0.5)) && w.rng.chance(MARSH.fishChance * fishAt(w, a))) {
    takeFish(w, a, SETTLER.fish.byHeron);
    a.food = 'fish';
    a.energy = Math.min(1, a.energy + MARSH.fish);
  }
  // Con do người chơi điều khiển thì chờ người chơi bảo mới mổ.
  if (rideOf(w)?.id === a.id || a.cooldown < 0 || w.tick < a.alarmUntil || a.energy > 0.95) return;
  const frog = index.nearest('frog', a.x, a.y, MARSH.beak, (f) => f.state !== State.Hide && !dead.has(f.id) && !warded(w, f));
  if (!frog) return;
  a.alarmUntil = w.tick + MARSH.recover;
  peck(w, a, frog, a.state === State.Alert ? MARSH.strikeStill : MARSH.strikeMoving, dead);
}

export function peck(w: World, a: Animal, frog: Animal, chance: number, dead: Map<number, DeathCause>): boolean {
  if (!w.rng.chance(chance)) {
    escaped(w, frog, 'heron');
    frog.alarmUntil = w.tick + 50;
    return false;
  }
  dead.set(frog.id, 'hunted');
  caught(w, frog, a);
  w.marsh!.eaten++;
  a.food = 'frog';
  a.energy = Math.min(1, a.energy + MARSH.frogMeal);
  return true;
}

// ───────────── Trâu nước ─────────────

function driveBack(w: World, a: Animal, wolf: Animal) {
  wolf.energy = Math.max(0.03, wolf.energy - MARSH.gore);
  wolf.chase = 0;
  wolf.alarmUntil = w.tick + MARSH.scaredFor;
  const to = openWay(w, wolf, Math.atan2(wolf.y - a.y, wolf.x - a.x), 11);
  setTarget(wolf, State.Flee, to.x, to.y, 'repelled');
  const day = dayOf(w.tick);
  if (day - w.marsh!.told < 8) return;
  w.marsh!.told = day;
  record(w, 'life', 'Trâu nước quay lại húc lui bầy sói.', a.id);
}

/** Con khỏe đứng thành vòng quay sừng ra ngoài, con non và con yếu lùi vào giữa. */
function standTogether(w: World, a: Animal, index: Index, herd: { x: number; y: number; strong: number }): boolean {
  const wolf = index.nearest('wolf', a.x, a.y, visionOf(a), (h) => h.state !== State.Rest && h.alarmUntil <= w.tick);
  if (!wolf) return false;
  const strong = isAdult(a) && a.energy > 0.3;
  if (strong && herd.strong >= 2) {
    const far = distance(a, wolf);
    if (far < 1.1) driveBack(w, a, wolf);
    // Chỉ húc khi sói vào gần, không để bị nhử ra xa đàn.
    if (far < MARSH.charge && distance(wolf, herd) < 9 && landBetween(w, a, wolf)) {
      a.targetId = wolf.id;
      setTarget(a, State.Guard, wolf.x, wolf.y, 'charge');
      return true;
    }
    const angle = Math.atan2(wolf.y - herd.y, wolf.x - herd.x) + ((a.id % 5) - 2) * 0.5;
    const to = { x: herd.x + Math.cos(angle) * 2.2, y: herd.y + Math.sin(angle) * 2.2 };
    if (distance(a, to) > 1 && !w.blocked[tileAt(to.x, to.y)] && landBetween(w, a, to)) setTarget(a, State.Travel, to.x, to.y, 'ring');
    else setTarget(a, State.Alert, a.x, a.y, 'ring');
    return true;
  }
  if (herd.strong >= 2) {
    if (distance(a, herd) > 1 && landBetween(w, a, herd)) setTarget(a, State.Flee, herd.x, herd.y, 'inside');
    else setTarget(a, State.Alert, a.x, a.y, 'inside');
    return true;
  }
  const to = openWay(w, a, Math.atan2(a.y - wolf.y, a.x - wolf.x) + w.rng.range(-0.3, 0.3), 5);
  setTarget(a, State.Flee, to.x, to.y, 'herdflee');
  return true;
}

/** Trưa nóng thì xuống bùn hoặc nước nông nằm. */
function wallow(w: World, a: Animal, light: number): boolean {
  const tile = tileAt(a.x, a.y);
  const hour = hourFraction(dayOf(w.tick));
  if (w.weather.temp < MARSH.wallowAbove || light < 1 || hour < 0.4 || hour > 0.66 || a.energy < 0.4) return false;
  if (mudAt(w, a) > 0.4 || w.marsh!.shallow[tile]) {
    a.water = Math.min(1, a.water + 0.05);
    // Đàn trâu quần nát làm chỗ ấy càng lầy.
    if (!w.terrain.water[tile]) w.moisture[tile] = Math.min(1, w.moisture[tile] + 0.02);
    setTarget(a, State.Rest, a.x, a.y, 'wallow');
    return true;
  }
  const { shoreDist, toShore } = w.terrain;
  if (shoreDist[tile] > 16) return false;
  if (shoreDist[tile] === 0) {
    const to = pool(w, a);
    if (!to) return false;
    setTarget(a, State.Travel, to.x, to.y, 'towallow');
    return true;
  }
  return followField(w, a, State.Travel, toShore, 'towallow');
}

export function decideBuffalo(w: World, a: Animal, index: Index, season: number, light: number) {
  if (fleeFire(w, a)) return;
  const herd = { x: 0, y: 0, size: 0, strong: 0 };
  index.near('buffalo', a.x, a.y, 11, (b) => {
    herd.x += b.x;
    herd.y += b.y;
    herd.size++;
    if (isAdult(b) && b.energy > 0.3) herd.strong++;
  });
  herd.x /= herd.size;
  herd.y /= herd.size;
  if (standTogether(w, a, index, herd)) return;
  const tile = tileAt(a.x, a.y);
  const swimming = onIce(w, a);
  if (swimming && w.iceShare && leaveIce(w, a)) return;
  if (wallow(w, a, light)) return;
  if (swimming) {
    followField(w, a, State.Travel, w.terrain.toLand);
    return;
  }
  if (thirsty(w, a) && goDrink(w, a)) return;
  if (shelter(w, a) || fording(w, a)) return;
  const habit = habitOf(w, a, season);
  if (light >= 0.2 && shun(w, a)) return;
  if (seekMate(w, a, index, season)) return;
  // Lạc khỏi đàn thì đi tìm đàn.
  if (herd.size < 3) {
    const friend = index.nearest('buffalo', a.x, a.y, 40, (b) => distance(a, b) > 11);
    if (friend && landBetween(w, a, friend)) return setTarget(a, State.Travel, friend.x, friend.y, 'rejoin');
  }
  const full = a.energy > 0.95 && (!habit.store || a.reserve > FOOD.maxReserve * 0.9);
  if (a.energy < 0.7 || (a.state === State.Eat && !full)) {
    if (a.state === State.Eat && !arrived(a)) return;
    if (bestFood(w, a, tile, habit).food) return setTarget(a, State.Eat, a.x, a.y);
    const spot = findFood(w, a, season);
    if (spot) return setTarget(a, State.Eat, spot.x, spot.y);
    if (!travel(w, a, habit)) wander(w, a, 9);
    return;
  }
  if (light < 0.2) {
    if (!keepWarm(w, a, index)) setTarget(a, State.Rest, a.x, a.y);
    return;
  }
  if (zoneOf(w, a) === Zone.Highland && travel(w, a, habit)) return;
  if (a.state === State.Wander && !arrived(a)) return;
  const to = { x: herd.x + w.rng.range(-4, 4), y: herd.y + w.rng.range(-4, 4) };
  if (herd.size > 1 && distance(a, herd) > 4 && !w.blocked[tileAt(to.x, to.y)] && landBetween(w, a, to)) setTarget(a, State.Wander, to.x, to.y);
  else wander(w, a, 6);
}
