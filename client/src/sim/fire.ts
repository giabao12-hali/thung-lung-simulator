import { FIRE, SIZE } from './config';
import { dayOf, inDays, seasonOf } from './calendar';
import { openWay, followField, setTarget } from './body';
import { record } from './chronicle';
import { BIOMES } from './biomes';
import { ALL_ZONES, Zone } from './habits';
import { forNeighbours, tileAt } from './terrain';
import { State, type Animal, type FireCause, type World } from './types';

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** 0 = không cháy được, 1 = bén lửa ngay. Ô ẩm, ô trụi và mặt nước thì chặn lửa. */
export function flammable(w: World, i: number): number {
  if (w.terrain.water[i] || w.fire[i] > 0) return 0;
  const fuel = w.tree[i] * 0.8 + w.grass[i] * 0.7 + w.litter[i] * FIRE.litterFuel;
  if (fuel < 0.12) return 0;
  return clamp01((FIRE.wetAt - w.moisture[i]) / 0.25) * clamp01(0.4 + fuel);
}

export function ignite(w: World, i: number, cause?: FireCause) {
  if (w.fire[i] > 0) return;
  if (!w.burning.length) w.blaze = { cause: cause ?? 'lightning', dryDays: w.weather.dryDays, limit: w.sky.range(FIRE.size[0], FIRE.size[1]), burnt: 0, zones: ALL_ZONES.map(() => 0) };
  w.fire[i] = 1;
  w.burning.push(i);
  w.blaze.burnt++;
  w.blaze.zones[w.terrain.zone[i]]++;
}

export function updateFire(w: World) {
  if (!w.burning.length || w.tick % FIRE.every) return;
  const { rain, wind, angle, humid, temp } = w.weather;
  const { height } = w.terrain;
  const wx = Math.cos(angle) * wind;
  const wy = Math.sin(angle) * wind;
  // Mưa dập lửa; đám cháy cũng yếu dần khi đã lan rộng.
  const air = Math.min(1.25, Math.max(0.6, 1.25 - humid * 0.5 + (temp - 20) * 0.01));
  const vigour = FIRE.spread * air * (1 - rain) ** 2 * Math.max(0, 1 - w.blaze.burnt / w.blaze.limit);
  const alive: number[] = [];
  const caught: number[] = [];
  for (const i of w.burning) {
    const x = i % SIZE;
    const y = Math.floor(i / SIZE);
    forNeighbours(i, (j) => {
      const downwind = ((j % SIZE) - x) * wx + (Math.floor(j / SIZE) - y) * wy;
      if (w.sky.chance(vigour * flammable(w, j) * Math.max(0.15, 1 + downwind) * slope(height[j] - height[i]))) caught.push(j);
    });
    w.fire[i] -= (FIRE.every / (FIRE.grassTicks + w.tree[i] * FIRE.treeTicks)) * (1 + rain * 3);
    if (w.fire[i] > 0) {
      alive.push(i);
      continue;
    }
    w.fire[i] = 0;
    w.ash[i] = 1;
    w.grass[i] = Math.min(w.grass[i], 0.03);
    w.fruit[i] = 0;
    w.litter[i] = 0;
    // Vài cây lớn sống sót và gieo lại rừng.
    if (w.tree[i] < 0.5 || !w.sky.chance(FIRE.survive)) w.tree[i] = 0;
    w.nutrients[i] = Math.min(1, w.nutrients[i] + 0.25);
  }
  w.burning = alive;
  for (const j of caught) ignite(w, j);
  if (!w.burning.length) endBlaze(w);
}

/** Lửa vừa tắt hẳn: kể lại nếu đám cháy đủ lớn. */
export function endBlaze(w: World) {
  if (w.blaze.burnt < FIRE.worthTelling) return;
  const main = w.blaze.zones.indexOf(Math.max(...w.blaze.zones));
  const share = Math.max(1, Math.round((w.blaze.burnt / w.terrain.land.length) * 100));
  record(w, 'fire', `${origin(w)}, thiêu ${share}% ${BIOMES[w.biome].place}, nặng nhất ở ${BIOMES[w.biome].zones[main].toLowerCase()}.`);
}

/** Hơi nóng bốc lên hong khô cây cỏ phía trên dốc, nên lửa leo lên nhanh mà bò xuống chậm. */
const slope = (rise: number) => 1 + Math.max(-0.5, Math.min(1, rise * 20)) * FIRE.uphill;

function origin(w: World) {
  const { cause, dryDays } = w.blaze;
  if (cause === 'forced') return 'Lửa châm từ bảng Debug';
  if (cause === 'called') return 'Sét bạn gọi xuống làm bùng lửa';
  if (cause === 'meteor') return 'Sao băng bạn gọi xuống làm bùng lửa';
  if (cause === 'ember') return 'Than âm ỉ trong thân cây bị sét đánh bùng lên';
  const days = Math.floor(inDays(dryDays));
  return days >= 1 ? `Sét đánh vào cây cỏ khô sau ${days} ngày không mưa` : 'Sét đánh vào chỗ đất khô';
}

/** Mọi loài đều bỏ hết việc đang làm khi lửa tới gần. Trả về true nếu đang tránh lửa. */
export function fleeFire(w: World, a: Animal): boolean {
  if (!w.burning.length) return false;
  const r = FIRE.fearRadius;
  let dx = 0;
  let dy = 0;
  let near = Infinity;
  for (const i of w.burning) {
    const ox = a.x - (i % SIZE) - 0.5;
    const oy = a.y - Math.floor(i / SIZE) - 0.5;
    const d2 = ox * ox + oy * oy;
    if (d2 > r * r) continue;
    near = Math.min(near, d2);
    dx += ox / (d2 + 0.2);
    dy += oy / (d2 + 0.2);
  }
  if (near === Infinity) return false;
  if (a.species === 'rabbit') {
    // Dưới hang thì lửa không với tới.
    if (w.burrow[tileAt(a.x, a.y)]) {
      setTarget(a, State.Hide, a.x, a.y, 'fire');
      return true;
    }
    const tile = tileAt(a.x, a.y);
    const next = w.toBurrow[tile];
    if (w.burrowDist[tile] <= 6 && next >= 0 && !w.fire[next]) return followField(w, a, State.Flee, w.toBurrow, 'fire');
  }
  const to = openWay(w, a, Math.atan2(dy, dx), 6);
  setTarget(a, State.Flee, to.x, to.y, 'fire');
  return true;
}

/** Đốt một góc rừng cho bảng Debug, kể cả khi đất đang ẩm. Trả về ô bắt lửa, hoặc null nếu không cháy được. */
export function forceFire(w: World): number | null {
  if (seasonOf(dayOf(w.tick)) === 3) return null;
  const around = (i: number, r: number, fn: (j: number) => void) => {
    const x = i % SIZE;
    const y = Math.floor(i / SIZE);
    for (let ny = Math.max(0, y - r); ny <= Math.min(SIZE - 1, y + r); ny++) {
      for (let nx = Math.max(0, x - r); nx <= Math.min(SIZE - 1, x + r); nx++) fn(ny * SIZE + nx);
    }
  };
  let best = -1;
  let most = 0;
  for (const i of w.terrain.land) {
    if (w.terrain.zone[i] !== Zone.Forest || w.tree[i] < 0.2 || w.fire[i]) continue;
    let fuel = 0;
    around(i, 3, (j) => (fuel += w.tree[j]));
    if (fuel > most) {
      most = fuel;
      best = i;
    }
  }
  if (best < 0) return null;
  around(best, 14, (j) => (w.moisture[j] = Math.min(w.moisture[j], 0.12)));
  w.weather.rain = 0;
  ignite(w, best, 'forced');
  return best;
}
