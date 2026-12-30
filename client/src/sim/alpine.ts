import { ALPINE, DAYS_PER_YEAR, FOOD, SIZE, TICKS_PER_DAY, TILES } from './config';
import { visionOf } from './genes';
import { BIOMES } from './biomes';
import { arrived, distance, followField, isAdult, landBetween, openWay, setTarget, zoneOf, type HunterAnimal, type Index } from './body';
import { coatOf, dayOf, snowCover } from './calendar';
import { record } from './chronicle';
import { shun } from './dread';
import { fleeFire } from './fire';
import { findFood, raiseAlarm, reported, spotEnemy } from './grazers';
import { Zone } from './habits';
import { goDrink, keepWarm, leaveIce } from './ice';
import { bestFood, fording, habitOf, seekMate, thirsty, travel, wander } from './needs';
import { flowField, forNeighbours, tileAt } from './terrain';
import { State, type Alpine, type Animal, type World } from './types';

/**
 * Riêng của núi tuyết: vách đá chỉ dê núi đứng vững, tuyết dày để thỏ vùi mình, lông đổi màu theo mùa,
 * và xác mồi sói bỏ lại cho cáo.
 */
export function buildAlpine(w: World): Alpine {
  const { height, land, water, river } = w.terrain;
  const slope = new Float32Array(TILES);
  for (const i of land) {
    if (river[i]) continue;
    let steep = 0;
    // Bờ hồ, bờ sông dốc không tính là vách.
    let wet = false;
    forNeighbours(i, (j) => {
      if (water[j] || river[j]) wet = true;
      steep = Math.max(steep, Math.abs(height[j] - height[i]));
    });
    if (!wet) slope[i] = steep;
  }
  const order = land.map((i) => slope[i]).sort((a, b) => a - b);
  const [from, to] = ALPINE.steep.map((share) => order[Math.floor((order.length - 1) * share)]);
  const cliff = slope.map((s) => Math.min(1, Math.max(0, (s - from) / (to - from || 1))));
  return (w.alpine = { cliff, toCliff: flowField(water, land.filter((i) => cliff[i] >= ALPINE.foothold)), carrion: [], told: -99, dueled: -99 });
}

export const cliffAt = (w: World, a: { x: number; y: number }) => w.alpine?.cliff[tileAt(a.x, a.y)] ?? 0;
export const onCliff = (w: World, a: { x: number; y: number }) => cliffAt(w, a) >= ALPINE.foothold;

/** Độ dày tuyết ở một ô: phủ theo mùa, còn trên cao thì quanh năm. Khớp với phần tuyết đang vẽ. */
export function snowAt(w: World, tile: number): number {
  const b = BIOMES[w.biome];
  const high = (w.terrain.height[tile] - w.terrain.waterLevel) / 0.5;
  return Math.max(snowCover(b.cover, dayOf(w.tick)), Math.min(1, Math.max(0, (high - b.snowline) / 0.14)));
}

/** Lông cùng màu với nền thì khó thấy, lệch màu thì lộ: phần tầm nhìn mà kẻ tìm nó còn dùng được. */
export function camouflage(w: World, a: Animal): number {
  if (!w.alpine) return 1;
  const off = Math.abs(coatOf(a.id, dayOf(w.tick)) - snowAt(w, tileAt(a.x, a.y)));
  return ALPINE.blend + (ALPINE.stark - ALPINE.blend) * off;
}

// ───────────── Thỏ tuyết ─────────────

export const buried = (a: Animal) => a.intent === 'snowhole' || a.intent === 'snowbed';

/** Tuyết đủ dày, không phải trên hồ hay trong lòng sông, thì vùi mình được. */
const deepSnow = (w: World, a: Animal) => {
  const tile = tileAt(a.x, a.y);
  return !!w.alpine && !w.terrain.water[tile] && !w.terrain.river[tile] && snowAt(w, tile) >= ALPINE.digFrom;
};

/** Hang ở xa mà thú săn chưa để ý thì nằm bẹp xuống tuyết. */
export function digIn(w: World, a: Animal, intent: 'snowhole' | 'snowbed'): boolean {
  if (!deepSnow(w, a)) return false;
  setTarget(a, State.Hide, a.x, a.y, intent);
  return true;
}

// ───────────── Cáo tuyết ─────────────

/** Sói ăn xong một con to thì còn lại phần cho cáo. */
export function leaveCarrion(w: World, prey: Animal) {
  if (!w.alpine) return;
  const tile = tileAt(prey.x, prey.y);
  if (w.terrain.water[tile]) return;
  w.alpine.carrion.push({ x: prey.x, y: prey.y, meat: isAdult(prey) ? ALPINE.meat : ALPINE.meat * 0.4, until: w.tick + ALPINE.rots * TICKS_PER_DAY, way: flowField(w.terrain.water, [tile]).next });
}

export function updateAlpine(w: World) {
  const alpine = w.alpine;
  if (alpine?.carrion.length) alpine.carrion = alpine.carrion.filter((c) => c.meat > 0.01 && w.tick < c.until);
}

/** Đói thì tìm xác mồi của sói; sói còn ở đó thì ngồi chờ từ xa. */
export function scavenge(w: World, a: HunterAnimal, index: Index): boolean {
  if (!w.alpine?.carrion.length || a.energy > ALPINE.scavengeBelow) return false;
  let best = null;
  let near: number = ALPINE.smell;
  for (const c of w.alpine.carrion) {
    const d = distance(a, c);
    if (d >= near) continue;
    // Đã có đủ cáo ở gần xác hơn thì nhường, kẻo cả vùng bỏ săn kéo tới một chỗ.
    let ahead = 0;
    index.near('fox', c.x, c.y, d, (b) => b !== a && ahead++);
    if (ahead < ALPINE.guests) {
      near = d;
      best = c;
    }
  }
  if (!best) return false;
  if (near < 0.7) {
    a.food = 'carrion';
    setTarget(a, State.Eat, a.x, a.y, 'scavenge');
    return true;
  }
  if (near < ALPINE.waitAt + 1.5 && index.nearest('wolf', best.x, best.y, ALPINE.waitAt - 1, () => true)) {
    setTarget(a, State.Alert, a.x, a.y, 'waitkill');
    return true;
  }
  if (landBetween(w, a, best)) setTarget(a, State.Travel, best.x, best.y, 'tocarrion');
  else return followField(w, a, State.Travel, best.way, 'tocarrion');
  return true;
}

/** Ăn một miếng ở xác mồi dưới chân; trả về phần thịt lấy được. */
export function biteCarrion(w: World, a: Animal): number {
  const c = w.alpine?.carrion.find((x) => distance(a, x) < 1.2);
  if (!c) return 0;
  const bite = Math.min(ALPINE.carrionBite, c.meat);
  c.meat -= bite;
  return bite;
}

/** Mùa đông không có gì ăn thì bám theo bầy sói từ xa, chờ phần thừa. */
export function shadowWolves(w: World, a: HunterAnimal, index: Index, season: number): boolean {
  if (!w.alpine || season !== 3) return false;
  const wolf = index.nearest('wolf', a.x, a.y, ALPINE.smell, (b) => b.leader === b.id);
  if (!wolf) return false;
  const far = distance(a, wolf);
  if (far < ALPINE.tailAt || !landBetween(w, a, wolf)) return false;
  const reach = far - ALPINE.tailAt + 1;
  const to = { x: a.x + ((wolf.x - a.x) / far) * reach, y: a.y + ((wolf.y - a.y) / far) * reach };
  if (w.blocked[tileAt(to.x, to.y)]) return false;
  setTarget(a, State.Wander, to.x, to.y, 'tail');
  return true;
}

/** Cú nhảy bổ đầu xuống tuyết đang tới đâu, 0 = không nhảy; chỉ để vẽ */
export function leap(w: World, a: Animal): number {
  if (!w.alpine || a.species !== 'fox') return 0;
  if (a.intent === 'plunge' && a.state === State.Hunt) return Math.min(0.99, a.chase / ALPINE.leapTicks);
  if (a.state !== State.Eat || a.food !== 'mice' || !arrived(a) || snowAt(w, tileAt(a.x, a.y)) < ALPINE.digFrom) return 0;
  const beat = (w.tick + a.id * 17) % ALPINE.mouseEvery;
  return beat < ALPINE.leapTicks ? beat / ALPINE.leapTicks : 0;
}

// ───────────── Dê núi ─────────────

interface Herd {
  x: number;
  y: number;
  size: number;
}

/** Thấy sói thì leo lên vách; đã ở trên vách thì đứng nhìn xuống, chỉ đổi chỗ khi sói mò lên tận nơi. */
function goatDefence(w: World, a: Animal, index: Index): boolean {
  const safe = onCliff(w, a);
  const sight = visionOf(a) * (a.state === State.Rest ? 0.6 : safe ? ALPINE.lookout : 1);
  const seen = spotEnemy(w, a, index, sight);
  const enemy = seen ?? reported(w, a, index);
  if (!enemy) return false;
  if (seen) raiseAlarm(w, a, index, enemy, ALPINE.alarm);
  const far = distance(a, enemy);
  if (safe && far > ALPINE.tooClose) {
    // Sói chỉ đi ngang thì cứ gặm tiếp; nó rình hoặc đuổi thì mới đứng im canh chừng.
    if (enemy.state !== State.Hunt && enemy.state !== State.Stalk && far > ALPINE.tooClose * 2) return false;
    setTarget(a, State.Alert, a.x, a.y, 'perch');
    return true;
  }
  if (!safe && w.alpine!.toCliff.dist[tileAt(a.x, a.y)] <= ALPINE.climbFrom) {
    // Sói chắn ngay trên đường lên vách thì phải vòng ra đã.
    const next = w.alpine!.toCliff.next[tileAt(a.x, a.y)];
    const step = { x: (next % SIZE) + 0.5, y: Math.floor(next / SIZE) + 0.5 };
    if (far > 3 || distance(step, enemy) >= far - 0.3) return followField(w, a, State.Flee, w.alpine!.toCliff.next, 'climb');
  }
  const away = Math.atan2(a.y - enemy.y, a.x - enemy.x);
  // Trên vách thì chuyền sang mỏm khác, chọn hướng vẫn còn là vách.
  if (safe) {
    for (const turn of [0, 0.6, -0.6, 1.2, -1.2]) {
      const to = { x: a.x + Math.cos(away + turn) * 3, y: a.y + Math.sin(away + turn) * 3 };
      if (to.x < 1 || to.y < 1 || to.x > SIZE - 1.01 || to.y > SIZE - 1.01 || !onCliff(w, to) || !landBetween(w, a, to)) continue;
      setTarget(a, State.Flee, to.x, to.y, 'climb');
      return true;
    }
  }
  const to = openWay(w, a, away + w.rng.range(-0.25, 0.25), 5);
  setTarget(a, State.Flee, to.x, to.y, 'herdflee');
  return true;
}

const strength = (a: Animal) => a.energy + Math.min(a.age, a.maxAge * 0.6) / a.maxAge;
const fighting = (a: Animal) => a.intent === 'backoff' || a.intent === 'butt';
const face = (a: Animal, b: Animal) => (a.heading = Math.atan2(b.y - a.y, b.x - a.x));

/** Thỏ này đang ở chỗ vùi mình được, cách hang đủ xa? */
export const canBury = (w: World, a: Animal) => a.species === 'rabbit' && w.burrowDist[tileAt(a.x, a.y)] > 3 && deepSnow(w, a);

export function startDuel(w: World, a: Animal, b: Animal) {
  for (const [me, other] of [[a, b], [b, a]]) {
    me.targetId = other.id;
    me.since = w.tick;
    setTarget(me, State.Alert, me.x, me.y, 'backoff');
  }
  const day = dayOf(w.tick);
  if (day - w.alpine!.dueled < DAYS_PER_YEAR * 0.75) return;
  w.alpine!.dueled = day;
  record(w, 'life', 'Dê đực bắt đầu húc nhau giành bạn.', a.id);
}

/** Mùa thu dê đực lùi lại rồi lao vào húc nhau vài hiệp; con yếu hơn bỏ đi. */
function duel(w: World, a: Animal, index: Index, season: number, light: number): boolean {
  if (a.female || !isAdult(a)) return false;
  if (!fighting(a)) {
    if (season !== 2 || light < 0.4 || a.cooldown > 0 || a.energy < 0.5 || !w.rng.chance(ALPINE.duelChance)) return false;
    const rival = index.nearest('goat', a.x, a.y, 5, (b) => b !== a && !b.female && isAdult(b) && b.cooldown <= 0 && b.energy > 0.5 && !fighting(b) && b.state !== State.Flee && landBetween(w, a, b));
    if (!rival) return false;
    startDuel(w, a, rival);
  }
  const rival = index.byId.get(a.targetId);
  if (!rival || !fighting(rival) || rival.targetId !== a.id || distance(a, rival) > 8) {
    setTarget(a, State.Wander, a.x, a.y);
    return false;
  }
  const spent = w.tick - a.since;
  if (spent >= ALPINE.round * ALPINE.rounds) {
    const lost = strength(a) < strength(rival) || (strength(a) === strength(rival) && a.id > rival.id);
    for (const [me, other, loser] of [[a, rival, lost], [rival, a, !lost]] as const) {
      me.cooldown = ALPINE.truce;
      me.energy = Math.max(0.3, me.energy - 0.03);
      const to = loser ? openWay(w, me, Math.atan2(me.y - other.y, me.x - other.x), 6) : me;
      setTarget(me, loser ? State.Travel : State.Alert, to.x, to.y, loser ? 'yield' : 'won');
    }
    return true;
  }
  if (spent % ALPINE.round < ALPINE.windup) {
    // Lùi ra hai bên một điểm ở giữa.
    const far = distance(a, rival) || 1;
    const x = (a.x + rival.x) / 2 + ((a.x - rival.x) / far) * ALPINE.runup;
    const y = (a.y + rival.y) / 2 + ((a.y - rival.y) / far) * ALPINE.runup;
    if (far < ALPINE.runup * 2 - 0.3 && !w.blocked[tileAt(x, y)] && landBetween(w, a, { x, y })) setTarget(a, State.Travel, x, y, 'backoff');
    else {
      setTarget(a, State.Alert, a.x, a.y, 'backoff');
      face(a, rival);
    }
  } else setTarget(a, State.Guard, rival.x, rival.y, 'butt');
  return true;
}

export function decideGoat(w: World, a: Animal, index: Index, season: number, light: number) {
  if (fleeFire(w, a)) return;
  if (goatDefence(w, a, index)) return;
  if (leaveIce(w, a)) return;
  if ((a.water < ALPINE.eatSnow || (a.intent === 'snow' && a.water < 0.9)) && deepSnow(w, a)) return setTarget(a, State.Drink, a.x, a.y, 'snow');
  if (thirsty(w, a) && goDrink(w, a)) return;
  if (fording(w, a)) return;
  const { dist, next } = w.alpine!.toCliff;
  const tile = tileAt(a.x, a.y);
  const safe = onCliff(w, a);
  // Bão thì nép vào vách chứ không xuống rừng như hươu.
  if (w.weather.kind === 'storm' && w.weather.rain > 0.5 && a.energy > 0.45) {
    if (safe) return setTarget(a, State.Rest, a.x, a.y, 'shelter');
    if (dist[tile] < 14 && followField(w, a, State.Travel, next, 'shelter')) return;
  }
  if (light >= 0.2 && !safe && shun(w, a)) return;
  if (duel(w, a, index, season, light)) return;
  if ((a.intent === 'yield' || a.intent === 'won') && !arrived(a)) return;
  if (seekMate(w, a, index, season)) return;

  const herd: Herd = { x: 0, y: 0, size: 0 };
  index.near('goat', a.x, a.y, 10, (b) => {
    herd.x += b.x;
    herd.y += b.y;
    herd.size++;
  });
  herd.x /= herd.size;
  herd.y /= herd.size;

  const habit = habitOf(w, a, season);
  const full = a.energy > 0.95 && (!habit.store || a.reserve > FOOD.maxReserve * 0.9);
  const appetite = habit.store && a.reserve < FOOD.maxReserve * 0.9 ? 0.85 : 0.66;
  if (a.energy < appetite || (a.state === State.Eat && !full)) {
    if (a.state === State.Eat && !arrived(a)) return;
    if (dist[tile] > ALPINE.tooLow && a.energy > ALPINE.peckish && followField(w, a, State.Travel, next, 'ledge')) return;
    if (bestFood(w, a, tile, habit).food) return setTarget(a, State.Eat, a.x, a.y);
    const spot = findFood(w, a, season);
    if (spot) return setTarget(a, State.Eat, spot.x, spot.y);
    if (!travel(w, a, habit)) wander(w, a, 9);
    return;
  }
  // Đêm về ngủ trên vách.
  if (light < 0.2) {
    if (!safe && dist[tile] < ALPINE.climbFrom && followField(w, a, State.Travel, next, 'ledge')) return;
    if (!keepWarm(w, a, index)) setTarget(a, State.Rest, a.x, a.y, safe ? 'ledge' : null);
    return;
  }
  if (herd.size < 3) {
    const friend = index.nearest('goat', a.x, a.y, 45, (b) => distance(a, b) > 10);
    if (friend && landBetween(w, a, friend)) return setTarget(a, State.Travel, friend.x, friend.y, 'rejoin');
  }
  if (zoneOf(w, a) !== Zone.Highland && dist[tile] > ALPINE.stray && travel(w, a, habit)) return;
  if (dist[tile] > ALPINE.stray && followField(w, a, State.Travel, next, 'ledge')) return;
  if (a.state === State.Wander && !arrived(a)) return;
  const to = { x: herd.x + w.rng.range(-3, 3), y: herd.y + w.rng.range(-3, 3) };
  if (herd.size > 1 && distance(a, herd) > 4 && !w.blocked[tileAt(to.x, to.y)] && landBetween(w, a, to)) setTarget(a, State.Wander, to.x, to.y);
  else wander(w, a, 5);
}
