import { ALARM, AMBUSH, DREAD, FOOD, RIDE, SIZE, STALK } from './config';
import { visionOf } from './genes';
import { preySight } from './water';
import { arrived, distance, followField, isAdult, landBetween, openWay, setTarget, type Index } from './body';
import { bestFood, fording, habitOf, seekMate, shelter, thirsty, travel, wander } from './needs';
import { dreadAt, shun } from './dread';
import { fleeFire } from './fire';
import { goDrink, keepWarm, leaveIce } from './ice';
import { tileAt } from './terrain';
import { buried, digIn } from './alpine';
import { inYard } from './obstacles';
import { herdCaller, stealth } from './ride';
import { State, type Animal, type World } from './types';
import { shyAway } from './wary';

/** Thú săn đang rượt thì ai cũng thấy; đang rình thì phải lại gần mới lộ; đang nằm thì coi như vô hại. */
export function exposure(h: Animal): number {
  const e = STALK.exposure;
  if (h.state === State.Hunt) return e.hunt;
  if (h.intent === 'ambush') return AMBUSH.exposure;
  if (h.state === State.Stalk) return h.species === 'fox' ? e.foxStalk : e.wolfStalk;
  return h.state === State.Rest ? 0 : e.walking;
}

export function spotEnemy(w: World, a: Animal, index: Index, sight: number): Animal | null {
  const clear = preySight(w, a);
  const seen = (h: Animal) => distance(a, h) < sight * clear * exposure(h) * stealth(w, h) * w.rng.range(0.8, 1.2);
  return (
    index.nearest('wolf', a.x, a.y, sight, seen) ??
    (a.species === 'rabbit' ? index.nearest('fox', a.x, a.y, sight, seen) : null)
  );
}

/** Báo cho đồng loại quanh đây biết có thú săn. */
export function raiseAlarm(w: World, a: Animal, index: Index, enemy: Animal, radius: number) {
  index.near(a.species, a.x, a.y, radius, (b) => {
    b.alarmBy = enemy.id;
    b.alarmUntil = w.tick + ALARM.ticks;
  });
}

/** Con thú săn mà đồng loại vừa báo, nếu nó còn ở gần. */
export function reported(w: World, a: Animal, index: Index): Animal | null {
  if (w.tick >= a.alarmUntil) return null;
  const enemy = index.byId.get(a.alarmBy);
  return enemy && enemy.state !== State.Rest && distance(a, enemy) < 16 ? enemy : null;
}

// ───────────── Thỏ ─────────────

/** Trả về true nếu thỏ đang lo giữ mạng. */
function rabbitDefence(w: World, a: Animal, index: Index): boolean {
  const seen = spotEnemy(w, a, index, a.state === State.Rest || buried(a) ? visionOf(a) * 0.5 : visionOf(a));
  const enemy = seen ?? reported(w, a, index);
  const tile = tileAt(a.x, a.y);
  if (!enemy) {
    // Chưa hết báo động thì chưa ló ra khỏi hang.
    return a.state === State.Hide && w.tick < a.alarmUntil;
  }
  if (w.burrow[tile]) {
    setTarget(a, State.Hide, a.x, a.y, 'burrow');
    return true;
  }
  const hunted = enemy.state === State.Hunt;
  const far = distance(a, enemy);
  const home = w.burrowDist[tile];
  // Tuyết dày mà hang ở xa: vùi mình xuống, trừ khi đã bị rượt sát.
  // Đã nằm dưới tuyết rồi thì tin là chưa bị thấy, chờ tới khi kẻ săn nhảy vào mới vọt lên.
  if (home > 3 && (!hunted || enemy.targetId !== a.id) && (far > 2.5 || buried(a)) && digIn(w, a, 'snowhole')) return true;
  // Còn xa và chưa bị rượt: nằm im cho khó thấy.
  if (!hunted && far > 4 && home > 3) {
    setTarget(a, State.Alert, a.x, a.y, 'freeze');
    return true;
  }
  if (seen && a.state !== State.Flee) raiseAlarm(w, a, index, enemy, ALARM.rabbitRadius);
  if (home <= ALARM.homeRun && followField(w, a, State.Flee, w.toBurrow, seen && a.state !== State.Flee ? 'warn' : 'burrow')) return true;
  // Quá xa hang: chạy zíc zắc, đổi bên liên tục.
  const side = Math.floor((w.tick + a.id) / 12) % 2 ? 0.8 : -0.8;
  const to = openWay(w, a, Math.atan2(a.y - enemy.y, a.x - enemy.x) + side, 4);
  setTarget(a, State.Flee, to.x, to.y, 'zigzag');
  return true;
}

// ───────────── Hươu ─────────────

interface Herd {
  size: number;
  x: number;
  y: number;
}

function herdAround(a: Animal, index: Index): Herd {
  const herd = { size: 0, x: 0, y: 0 };
  index.near('deer', a.x, a.y, 9, (b) => {
    herd.size++;
    herd.x += b.x;
    herd.y += b.y;
  });
  herd.x /= herd.size;
  herd.y /= herd.size;
  return herd;
}

/** Hươu đực khỏe chắn giữa sói và con non, nếu bầy sói không quá đông. */
function guardFawn(w: World, a: Animal, index: Index): boolean {
  if (a.female || !isAdult(a) || a.energy < 0.45) return false;
  const wolves: Animal[] = [];
  index.near('wolf', a.x, a.y, 10, (b) => b.state === State.Hunt && wolves.push(b));
  if (!wolves.length || wolves.length > 2) return false;
  for (const wolf of wolves) {
    const fawn = index.byId.get(wolf.targetId);
    if (!fawn || fawn.species !== 'deer' || isAdult(fawn) || distance(a, fawn) > 8) continue;
    const reach = Math.max(0.1, distance(wolf, fawn));
    const to = { x: fawn.x + ((wolf.x - fawn.x) / reach) * 0.8, y: fawn.y + ((wolf.y - fawn.y) / reach) * 0.8 };
    if (w.blocked[tileAt(to.x, to.y)] || !landBetween(w, a, to)) continue;
    setTarget(a, State.Guard, to.x, to.y, 'guard');
    return true;
  }
  return false;
}

function deerDefence(w: World, a: Animal, index: Index, herd: Herd): boolean {
  const guard = a.state === State.Alert ? ALARM.sentinelSight : a.state === State.Rest ? 0.5 : 1;
  const seen = spotEnemy(w, a, index, visionOf(a) * guard * Math.min(1.3, 0.9 + herd.size * 0.05));
  const enemy = seen ?? reported(w, a, index);
  if (!enemy) return false;
  if (seen) raiseAlarm(w, a, index, enemy, ALARM.deerRadius);
  if (guardFawn(w, a, index)) return true;
  // Chạy ra xa thú săn nhưng vẫn nép về phía đàn; con non nép sát hơn.
  const pull = isAdult(a) ? 0.35 : 0.7;
  const away = distance(a, enemy) || 1;
  const toHerd = distance(a, herd) || 1;
  const near = toHerd < 1.5 ? 0 : pull;
  const dx = (a.x - enemy.x) / away + ((herd.x - a.x) / toHerd) * near;
  const dy = (a.y - enemy.y) / away + ((herd.y - a.y) / toHerd) * near;
  const to = openWay(w, a, Math.atan2(dy, dx) + w.rng.range(-0.25, 0.25), 5);
  setTarget(a, State.Flee, to.x, to.y, 'herdflee');
  return true;
}

/** Các con trưởng thành thay phiên nhau đứng gác khi đàn đang ăn. */
function standsGuard(w: World, a: Animal, herd: Herd) {
  return herd.size >= 4 && isAdult(a) && a.energy > 0.5 && (Math.floor(w.tick / 80) + a.id) % ALARM.sentinelOneIn === 0;
}

/** Con đầu đàn do người chơi điều khiển đang gọi thì đi theo nó. */
function heed(w: World, a: Animal): boolean {
  const lead = herdCaller(w);
  if (!lead || a.energy < 0.35) return false;
  const far = distance(a, lead);
  if (far > RIDE.call.reach || far < RIDE.call.close || !landBetween(w, a, lead)) return false;
  setTarget(a, State.Travel, lead.x, lead.y, 'follow');
  return true;
}

function wanderWithHerd(w: World, a: Animal, index: Index, herd: Herd) {
  if (a.state === State.Wander && !arrived(a) && !w.rng.chance(0.03)) return;
  // Con non bám theo hươu cái gần nhất.
  const mother = isAdult(a) ? null : index.nearest('deer', a.x, a.y, 16, (b) => b.female && isAdult(b));
  const center = mother ?? herd;
  const loose = mother ? 2 : 4;
  const to = { x: center.x + w.rng.range(-loose, loose), y: center.y + w.rng.range(-loose, loose) };
  if (distance(a, center) > loose && !w.blocked[tileAt(to.x, to.y)] && landBetween(w, a, to)) {
    setTarget(a, State.Wander, to.x, to.y, mother ? 'mother' : null);
  } else wander(w, a, 9);
}

// ───────────── Chung ─────────────

/** Dò quanh đây tìm chỗ ăn: ngon, gần, đúng vùng, và không phải nơi đồng loại vừa bị bắt. */
export function findFood(w: World, a: Animal, season: number) {
  const vision = visionOf(a);
  const habit = habitOf(w, a, season);
  let best = -1;
  let spot: { x: number; y: number } | null = null;
  for (let k = 0; k < 12; k++) {
    const x = a.x + w.rng.range(-vision, vision);
    const y = a.y + w.rng.range(-vision, vision);
    if (x < 1 || y < 1 || x >= SIZE - 1 || y >= SIZE - 1) continue;
    const t = tileAt(x, y);
    // Cỏ trong sân lán để dành cho cừu.
    if (w.blocked[t] || w.fire[t] > 0 || inYard(w, { x: (t % SIZE) + 0.5, y: Math.floor(t / SIZE) + 0.5 })) continue;
    const { value } = bestFood(w, a, t, habit);
    if (!value) continue;
    const home = habit.zones.includes(w.terrain.zone[t]) ? 0.15 : 0;
    const fear = dreadAt(w, a, x, y) * DREAD.fear * Math.min(1, a.energy * 1.5);
    // Thỏ không muốn đi ăn quá xa hang.
    const stray = a.species === 'rabbit' ? Math.min(12, w.burrowDist[t]) * 0.012 : 0;
    // Dê đi ăn không muốn rời vách quá xa.
    const low = a.species === 'goat' ? Math.min(20, w.alpine!.toCliff.dist[t]) * 0.03 : 0;
    const score = value + home - fear - stray - low - Math.hypot(x - a.x, y - a.y) * 0.03;
    if (score > best && landBetween(w, a, { x, y })) {
      best = score;
      spot = { x, y };
    }
  }
  return spot;
}

export function decideGrazer(w: World, a: Animal, index: Index, season: number, light: number) {
  if (fleeFire(w, a)) return;
  const tile = tileAt(a.x, a.y);
  const rabbit = a.species === 'rabbit';
  const herd = rabbit ? null : herdAround(a, index);
  if (herd ? deerDefence(w, a, index, herd) : rabbitDefence(w, a, index)) return;

  if (leaveIce(w, a)) return;
  if (thirsty(w, a) && goDrink(w, a)) return;
  if (shyAway(w, a)) return;
  if (shelter(w, a) || fording(w, a)) return;
  const habit = habitOf(w, a, season);
  if (herd && heed(w, a)) return;
  if (light >= 0.2 && shun(w, a)) return;
  // Hươu di cư theo mùa: còn sức thì đi tới vùng mới rồi mới ăn.
  if (herd && light > 0.2 && a.energy > 0.55) {
    if (seekMate(w, a, index, season) || travel(w, a, habit)) return;
  }
  if (herd && standsGuard(w, a, herd)) {
    setTarget(a, State.Alert, a.x, a.y, 'sentinel');
    return;
  }
  const full = a.energy > 0.95 && (!habit.store || a.reserve > FOOD.maxReserve * 0.9);
  const appetite = habit.store && a.reserve < FOOD.maxReserve * 0.9 ? 0.85 : 0.62;
  if (a.energy < appetite || (a.state === State.Eat && !full)) {
    if (a.state === State.Eat && !arrived(a)) return;
    if (bestFood(w, a, tile, habit).food) {
      setTarget(a, State.Eat, a.x, a.y);
      return;
    }
    const spot = findFood(w, a, season);
    if (spot) setTarget(a, State.Eat, spot.x, spot.y);
    else if (!travel(w, a, habit)) wander(w, a, 9);
    return;
  }
  if (seekMate(w, a, index, season)) return;

  if (light < 0.2) {
    if (keepWarm(w, a, index)) return;
    if (rabbit && w.weather.temp < 0 && digIn(w, a, 'snowbed')) return;
    setTarget(a, State.Rest, a.x, a.y);
    // Thỏ thỉnh thoảng đào hang mới ở chỗ xa hang cũ.
    if (rabbit && w.burrowDist[tile] > 5 && w.tree[tile] === 0 && !w.terrain.river[tile] && !inYard(w, a, 6) && w.rng.chance(0.004)) {
      w.burrow[tile] = 1;
      w.burrowsDirty = true;
    }
    return;
  }
  // Trưa hè nắng gắt, thỏ nằm nghỉ.
  if (rabbit && season === 1 && light >= 1 && a.energy > 0.7) {
    setTarget(a, State.Rest, a.x, a.y);
    return;
  }
  if (travel(w, a, habit)) return;
  if (herd) wanderWithHerd(w, a, index, herd);
  else wander(w, a, 5);
}
