import { ALPINE, FLOCK, FOOD, GRAZE, HUNT, ICE, RIVER, SIZE, SPECIES, TICKS_PER_DAY, WEATHER } from './config';
import { walkOf } from './genes';
import { dayOf, seasonOf } from './calendar';
import { DROUGHT_ZONES, HABITS, Zone, type Habit } from './habits';
import { arrived, distance, followField, isHunter, landBetween, openWay, setTarget, zoneOf, type Index } from './body';
import { dreadAt, uneasy } from './dread';
import { biteCarrion } from './alpine';
import { flowField, tileAt } from './terrain';
import { State, type Animal, type Food, type Species, type World } from './types';

export function wander(w: World, a: Animal, reach: number) {
  if (a.state === State.Wander && !arrived(a) && !w.rng.chance(0.03)) return;
  if (seekFord(w, a)) return;
  let to = openWay(w, a, a.heading + w.rng.range(-1.3, 1.3), w.rng.range(reach * 0.4, reach));
  // Đừng đi lạc vào nơi đồng loại vừa bị săn.
  for (let k = 0; k < 3 && uneasy(a, dreadAt(w, a, to.x, to.y)); k++) to = openWay(w, a, a.heading + w.rng.range(-3, 3), w.rng.range(reach * 0.4, reach));
  setTarget(a, State.Wander, to.x, to.y);
}

const centre = (tile: number) => ({ x: (tile % SIZE) + 0.5, y: Math.floor(tile / SIZE) + 0.5 });

/** Hai bờ của một chỗ cạn, bờ gần con vật đứng trước; null nếu chỗ đó không lội ngang được. */
function banks(w: World, a: Animal, ford: number): [number, number] | null {
  const { water, river } = w.terrain;
  for (const d of [1, SIZE]) {
    const p = ford - d;
    const q = ford + d;
    if (water[p] || water[q] || river[p] || river[q]) continue;
    return distance(a, centre(p)) < distance(a, centre(q)) ? [p, q] : [q, p];
  }
  return null;
}

function grassAround(w: World, tile: number) {
  let sum = 0;
  for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) sum += w.grass[tile + y * SIZE + x] ?? 0;
  return sum / 25;
}

/** Đang đi loanh quanh mà phía trước có chỗ cạn: thú ăn cỏ sang nếu bờ kia nhiều cỏ hơn, thú săn sang để dò mồi. */
function seekFord(w: World, a: Animal): boolean {
  if (w.weather.river > RIVER.tooHigh) return false;
  for (const ford of w.terrain.fords) {
    const at = centre(ford);
    if (distance(a, at) > RIVER.scout) continue;
    // Chỉ xét chỗ ở phía trước mặt, để không vừa sang đã quay lại.
    if (Math.cos(Math.atan2(at.y - a.y, at.x - a.x) - a.heading) < 0.2) continue;
    const sides = banks(w, a, ford);
    if (!sides || !w.rng.chance(RIVER.crossChance[a.species])) continue;
    const [near, far] = sides;
    if (!isHunter(a) && grassAround(w, far + (far - ford) * 2) < grassAround(w, tileAt(a.x, a.y)) + RIVER.greener) continue;
    const to = centre(near);
    if (!landBetween(w, a, to)) continue;
    setTarget(a, State.Wander, to.x, to.y, 'ford');
    return true;
  }
  return false;
}

/** Đã chọn qua sông thì đi cho trọn: tới bờ gần, rồi lội thẳng sang bờ kia. */
export function fording(w: World, a: Animal): boolean {
  if (a.state !== State.Wander || (a.intent !== 'ford' && a.intent !== 'wade')) return false;
  if (!arrived(a)) return true;
  if (a.intent === 'wade') return false;
  const here = tileAt(a.x, a.y);
  const ford = w.terrain.fords.find((f) => Math.abs(f - here) === 1 || Math.abs(f - here) === SIZE);
  const sides = ford === undefined ? null : banks(w, a, ford);
  if (!sides) return false;
  const to = centre(sides[1]);
  setTarget(a, State.Wander, to.x, to.y, 'wade');
  return true;
}

const IN_DROUGHT = Object.fromEntries(
  Object.entries(HABITS).map(([s, list]) => [s, list.map((h) => ({ ...h, zones: DROUGHT_ZONES[s as Species] }))]),
) as unknown as Record<Species, Habit[]>;

export const parched = (w: World) => w.weather.heat > 0.6;
export const habitOf = (w: World, a: Animal, season: number): Habit => (parched(w) ? IN_DROUGHT : HABITS)[a.species][season];

/** Trú bão: thỏ xuống hang, hươu và thú săn nép dưới tán rừng. Đói quá thì mặc kệ mưa gió. */
export function shelter(w: World, a: Animal): boolean {
  if (w.weather.kind !== 'storm' || w.weather.rain < 0.5 || a.energy < 0.45) return false;
  const tile = tileAt(a.x, a.y);
  if (a.species === 'rabbit') {
    if (!w.burrow[tile]) return w.burrowDist[tile] <= 14 && followField(w, a, State.Travel, w.toBurrow, 'shelter');
    setTarget(a, State.Hide, a.x, a.y, 'shelter');
    return true;
  }
  const { zone, toZone } = w.terrain;
  if (zone[tile] !== Zone.Forest) return followField(w, a, State.Travel, toZone[Zone.Forest], 'shelter');
  setTarget(a, State.Rest, a.x, a.y, 'shelter');
  return true;
}

/** Chuyển tới vùng hợp mùa nếu đang ở nhầm chỗ. */
export function travel(w: World, a: Animal, habit: Habit): boolean {
  const zone = zoneOf(w, a);
  const next = w.terrain.toZone;
  const here = tileAt(a.x, a.y);
  const intent = parched(w) ? 'waterhole' : null;
  // Đang trên đường thì giữ nguyên vùng đã chọn, dù phải băng qua vùng khác hay chỗ cạn.
  const going = a.state === State.Travel && a.intent === intent;
  const fits = habit.zones.includes(zone);
  if (fits && a.state !== State.Travel) return false;
  if (!going || !habit.zones.includes(a.bound)) a.bound = fits ? zone : habit.zones[0];
  // Tới lõi của vùng rồi thì thôi.
  if (next[a.bound][here] === here) return false;
  return followField(w, a, State.Travel, next[a.bound], intent);
}

/** Cộng năng lượng; mùa thu phần dư thành dự trữ cho mùa đông. */
export function feed(a: Animal, gain: number, habit: Habit) {
  a.energy += gain;
  if (a.energy > 1) {
    if (habit.store) a.reserve = Math.min(FOOD.maxReserve, a.reserve + a.energy - 1);
    a.energy = 1;
  }
}

/** Độ hấp dẫn của món ăn ở một ô, 0 = không có gì. */
export function foodValue(w: World, a: Animal, tile: number, food: Food): number {
  if (food === 'grass') return w.grass[tile] > GRAZE.minGrass * 1.5 ? w.grass[tile] : 0;
  if (food === 'fruit') return w.fruit[tile] > 0.05 ? 0.5 + w.fruit[tile] : 0;
  if (food === 'sapling') return w.tree[tile] > 0 && w.tree[tile] < GRAZE.sapling ? 0.35 : 0;
  if (food === 'lichen') return (w.alpine?.cliff[tile] ?? 0) >= ALPINE.foothold ? 0.22 : 0;
  if (food === 'bark') return w.tree[tile] > FOOD.barkFrom ? (a.species === 'deer' ? 0.45 : a.species === 'buffalo' ? 0.2 : 0.3) : 0;
  return 0;
}

export function bestFood(w: World, a: Animal, tile: number, habit: Habit) {
  let food: Food | null = null;
  let value = 0;
  for (const f of habit.foods) {
    const v = foodValue(w, a, tile, f);
    if (v > value) {
      value = v;
      food = f;
    }
  }
  return { food, value };
}

/** Ở càng xa nước càng phải lên đường sớm. */
export function thirsty(w: World, a: Animal): boolean {
  if (a.state === State.Drink) return a.water < 0.95;
  const s = SPECIES[a.species];
  // Mùa đông xa nước thì còn tuyết để ăn, nên không phải lo quãng đường dài hơn mức đáng đi.
  const far = w.toWater.dist[tileAt(a.x, a.y)];
  const tripDays = (w.iceShare ? Math.min(ICE.worthWalk, far) : far) / (walkOf(a) * TICKS_PER_DAY);
  return a.water < 0.2 + tripDays * s.thirstPerDay * (1 + w.weather.heat * WEATHER.droughtThirst) * 1.6;
}

/** Trả về true nếu con vật đang bận tìm bạn đời. */
export function seekMate(w: World, a: Animal, index: Index, season: number): boolean {
  const s = SPECIES[a.species];
  if (!a.female || a.pregnant > 0 || a.cooldown > 0 || a.age < s.adultAge) return false;
  if (!s.breedSeasons[season] || a.energy < 0.6) return false;
  let crowd = 0;
  // Chỉ tính con trưởng thành; đàn con mới sinh không chặn cha mẹ sinh tiếp.
  index.near(a.species, a.x, a.y, s.crowdRadius, (b) => b.age >= s.adultAge && crowd++);
  if (crowd > s.crowdLimit) return false;
  // Đã lên đường tìm bạn thì đi cho trọn, không đổi ý theo số mồi thấy dọc đường.
  if (isHunter(a) && a.state !== State.Mate) {
    const h = HUNT[a.species];
    let prey = 0;
    index.near(h.prey, a.x, a.y, h.preyRadius, () => prey++);
    let hunters = 0;
    index.near(a.species, a.x, a.y, h.preyRadius, (b) => b.age >= s.adultAge && hunters++);
    if (prey < h.preyPerHunter * hunters) return false;
  }
  // Thú săn mồi thưa thớt nên lần theo mùi bạn đời trên khắp thung lũng.
  const reach = isHunter(a) ? SIZE : a.species === 'deer' ? 30 : a.species === 'heron' || a.species === 'buffalo' || a.species === 'goat' ? 45 : 12;
  const mate = index.nearest(a.species, a.x, a.y, reach, (b) => !b.female && b.age >= s.adultAge);
  if (!mate) return false;
  if (landBetween(w, a, mate)) setTarget(a, State.Mate, mate.x, mate.y);
  else followField(w, a, State.Mate, flowField(w.blocked, [tileAt(mate.x, mate.y)]).next);
  if ((mate.x - a.x) ** 2 + (mate.y - a.y) ** 2 < 1) {
    a.pregnant = s.gestation;
    a.mate = mate.id;
    a.sire = mate.genes;
  }
  return true;
}

export function eat(w: World, a: Animal, tile: number) {
  if (a.intent === 'hay' && w.flock) {
    a.food = 'hay';
    a.energy = Math.min(1, a.energy + FLOCK.hayBite);
    w.flock.hay = Math.max(0, w.flock.hay - FLOCK.hayBite / FLOCK.hayStore);
    return;
  }
  if (a.intent === 'bowl') {
    a.food = 'bowl';
    a.energy = Math.min(1, a.energy + FLOCK.bowl);
    a.water = Math.min(1, a.water + FLOCK.bowl);
    return;
  }
  const season = seasonOf(dayOf(w.tick));
  const habit = habitOf(w, a, season);
  if (a.intent === 'scavenge') {
    a.food = 'carrion';
    // Ăn no rồi thì tha phần còn lại đi giấu.
    return feed(a, biteCarrion(w, a), { ...habit, store: true });
  }
  const food = isHunter(a) && habit.foods.includes('mice') ? 'mice' : bestFood(w, a, tile, habit).food;
  a.food = food;
  if (food === 'mice') feed(a, FOOD.miceEnergy, habit);
  else if (food === 'lichen') feed(a, ALPINE.lichen, habit);
  else if (food === 'fruit') {
    const bite = Math.min(FOOD.fruitBite, w.fruit[tile]);
    w.fruit[tile] -= bite;
    feed(a, bite * FOOD.fruitEnergy, habit);
  } else if (food === 'sapling') {
    w.tree[tile] = 0;
    feed(a, GRAZE.saplingEnergy, habit);
  } else if (food === 'bark') {
    w.tree[tile] -= FOOD.barkDamage;
    feed(a, FOOD.barkEnergy[a.species === 'rabbit' ? 'rabbit' : 'deer'], habit);
  } else if (food === 'grass') {
    const g = GRAZE[a.species as 'rabbit' | 'deer' | 'sheep' | 'buffalo' | 'goat'];
    const snow = season < 3 ? 1 : w.terrain.zone[tile] === Zone.Forest ? FOOD.grassInSnowyForest : FOOD.grassInSnow;
    const bite = Math.min(g.bite * snow, w.grass[tile] - GRAZE.minGrass);
    w.grass[tile] -= bite;
    feed(a, bite * g.energyPerGrass, habit);
    a.water = Math.min(1, a.water + bite * GRAZE.waterPerGrass);
    // Phân trả một phần dinh dưỡng về đất.
    w.nutrients[tile] = Math.min(1, w.nutrients[tile] + bite * 0.12);
  }
}
