import {
  ALARM,
  MIGRATION_CHANCE,
  DAYS_PER_YEAR,
  SPECIES,
  SIZE,
  TICKS_PER_DAY,
  TILES,
} from './config';
import { CELLS } from './body';
import { refreshBurrows, spawn, updateAnimals } from './animals';
import { SPECIES_NAMES, dayOf } from './calendar';
import { record } from './chronicle';
import { Zone } from './habits';
import { closeDay, enroll, newSaga, updateLives } from './lineage';
import { Rng } from './rng';
import { createTerrain } from './terrain';
import { ALL_SPECIES, type DeathCause, type Sample, type Species, type World } from './types';
import { updateVegetation } from './vegetation';
import { updateFire } from './fire';
import { findSprings, updateIce } from './ice';
import { clearSky, updateWeather } from './weather';

const MAX_HISTORY = DAYS_PER_YEAR * 100;
const noDeaths = (): Record<DeathCause, number> => ({
  hunger: 0,
  thirst: 0,
  hunted: 0,
  age: 0,
  fire: 0,
  ice: 0,
});

export function emptyWorld(seed: number): World {
  const terrain = createTerrain(seed);
  return {
    seed,
    rng: new Rng(seed),
    sky: new Rng(seed ^ 0x3a17),
    weather: clearSky(),
    fire: new Float32Array(TILES),
    burning: [],
    ash: new Float32Array(TILES),
    blaze: { cause: 'lightning', dryDays: 0, limit: 0, burnt: 0, zones: [] },
    litter: new Float32Array(TILES),
    embers: [],
    ice: new Float32Array(TILES),
    blocked: terrain.water.slice(),
    iceShare: 0,
    springs: findSprings(terrain, seed),
    toWater: { next: terrain.toShore, dist: terrain.shoreDist },
    offIce: terrain.toLand,
    toThinIce: { next: terrain.toShore, dist: terrain.shoreDist },
    tick: 0,
    terrain,
    moisture: new Float32Array(TILES),
    nutrients: new Float32Array(TILES),
    grass: new Float32Array(TILES),
    tree: new Float32Array(TILES),
    fruit: new Float32Array(TILES),
    burrow: new Uint8Array(TILES),
    toBurrow: new Int32Array(TILES),
    burrowDist: new Int32Array(TILES),
    burrowsDirty: true,
    animals: [],
    hunts: [],
    danger: { rabbit: new Float32Array(CELLS * CELLS), deer: new Float32Array(CELLS * CELLS) },
    nextId: 1,
    chronicle: [],
    kin: new Map(),
    news: [],
    saga: newSaga(),
    history: [],
    deaths: { rabbit: noDeaths(), fox: noDeaths(), deer: noDeaths(), wolf: noDeaths() },
    extinct: { rabbit: false, fox: false, deer: false, wolf: false },
    justDied: new Map(),
  };
}

export function createWorld(seed: number): World {
  const w = emptyWorld(seed);
  const { rng, terrain } = w;
  const altitude = (i: number) => (terrain.height[i] - terrain.waterLevel) / 0.5;
  for (const i of terrain.land) {
    const low = Math.min(1, Math.max(0, 1 - altitude(i)));
    w.moisture[i] = 0.3 + low * 0.35;
    w.nutrients[i] = rng.range(0.45, 0.8);
    w.grass[i] = low * rng.range(0.35, 0.75);
  }
  for (const i of terrain.land) {
    const density = terrain.zone[i] === Zone.Forest ? 0.5 : 0.015;
    if (altitude(i) < 1 && rng.chance(density)) w.tree[i] = rng.range(0.2, 0.95);
    w.litter[i] = w.tree[i] * 0.3;
  }
  const meadows = terrain.land.filter((i) => terrain.zone[i] === Zone.Meadow && w.tree[i] === 0);
  const forest = terrain.land.filter((i) => terrain.zone[i] === Zone.Forest);
  for (let k = 0; k < 110; k++) w.burrow[rng.pick(meadows)] = 1;
  refreshBurrows(w);

  for (const species of ALL_SPECIES) {
    const s = SPECIES[species];
    // Hươu và sói xuất phát theo đàn, thỏ và cáo rải rác.
    const groups = species === 'deer' ? 4 : species === 'wolf' ? 1 : s.start;
    const centers = Array.from({ length: groups }, () => rng.pick(species === 'wolf' ? forest : meadows));
    for (let k = 0; k < s.start; k++) {
      const c = centers[k % groups];
      const near = groups === s.start ? [c] : terrain.land.filter((i) => Math.hypot((i % SIZE) - (c % SIZE), Math.floor(i / SIZE) - Math.floor(c / SIZE)) < 5);
      const i = rng.pick(near);
      spawn(w, species, (i % SIZE) + 0.5, Math.floor(i / SIZE) + 0.5, rng.range(3, s.maxAge * 0.4));
    }
  }
  for (const a of w.animals) enroll(w, a, 'start');
  w.history.push(sample(w));
  record(w, 'year', 'Thung lũng thức giấc.');
  return w;
}

export function sample(w: World): Sample {
  const counts: Record<Species, number> = { rabbit: 0, fox: 0, deer: 0, wolf: 0 };
  let grass = 0;
  let trees = 0;
  for (const a of w.animals) counts[a.species]++;
  for (const i of w.terrain.land) {
    grass += w.grass[i];
    if (w.tree[i] > 0.2) trees++;
  }
  const n = w.terrain.land.length;
  return {
    day: Math.round(dayOf(w.tick)),
    counts,
    grass: grass / n,
    trees: trees / n,
  };
}

export function step(w: World) {
  w.tick++;
  updateWeather(w);
  updateFire(w);
  updateIce(w);
  updateVegetation(w);
  updateAnimals(w);
  updateLives(w);
  if (w.tick % TICKS_PER_DAY === 0) endOfDay(w);
}

/** Đàn nhỏ từ ngoài núi đi vào bằng một điểm ở rìa thung lũng. */
function migrate(w: World, species: Species, count: number) {
  const s = SPECIES[species];
  if (count >= s.rescueBelow || !w.rng.chance(MIGRATION_CHANCE)) return;
  const edge = w.terrain.land.filter((i) => {
    const d = Math.hypot((i % SIZE) - SIZE / 2, Math.floor(i / SIZE) - SIZE / 2);
    return d > SIZE * 0.4 && d < SIZE * 0.46;
  });
  const from = w.rng.pick(edge);
  for (let k = 0; k < s.migrate; k++) {
    const age = s.adultAge + w.rng.range(0, 6);
    const a = spawn(w, species, (from % SIZE) + 0.5, Math.floor(from / SIZE) + 0.5, age);
    a.female = k % 2 === 0;
    enroll(w, a, 'migrant');
  }
  const name = SPECIES_NAMES[species].toLowerCase();
  record(
    w,
    'migration',
    w.extinct[species]
      ? `${s.migrate} con ${name} băng qua núi, đưa loài này trở lại thung lũng.`
      : `${s.migrate} con ${name} từ ngoài núi nhập đàn.`,
  );
  w.extinct[species] = false;
}

export const CAUSES: Record<DeathCause, string> = {
  hunger: 'chết đói',
  thirst: 'chết khát',
  hunted: 'bị săn',
  age: 'già yếu mà không có lứa kế tục',
  fire: 'chết cháy',
  ice: 'sụt băng',
};

function endOfDay(w: World) {
  for (const map of [w.danger.rabbit, w.danger.deer]) for (let i = 0; i < map.length; i++) map[i] *= ALARM.memory;
  const s = sample(w);
  w.history.push(s);
  if (w.history.length > MAX_HISTORY) w.history.shift();

  for (const species of ALL_SPECIES) {
    const n = s.counts[species];
    const causes = w.deaths[species];
    if (n === 0 && !w.extinct[species]) {
      w.extinct[species] = true;
      const [main] = (Object.entries(causes) as [DeathCause, number][]).sort((a, b) => b[1] - a[1])[0];
      record(w, 'extinction', `${SPECIES_NAMES[species]} đã tuyệt chủng. Nguyên nhân chính: ${CAUSES[main]}.`);
    }
    // Chỉ nhớ những cái chết gần đây để nguyên nhân tuyệt chủng phản ánh đúng giai đoạn cuối.
    for (const c of Object.keys(causes) as DeathCause[]) causes[c] *= 0.85;
  }

  const day = Math.round(dayOf(w.tick));
  closeDay(w, day);
  // Đầu xuân và đầu thu là lúc thú trẻ rời đàn đi tìm đất mới.
  if (day % (DAYS_PER_YEAR / 2) === 0) {
    for (const species of ALL_SPECIES) migrate(w, species, s.counts[species]);
  }
  if (day % DAYS_PER_YEAR === 0) {
    record(w, 'year', `Khép lại với ${ALL_SPECIES.map((x) => `${s.counts[x]} ${SPECIES_NAMES[x].toLowerCase()}`).join(', ')}.`);
    const lastYear = w.history[w.history.length - 1 - DAYS_PER_YEAR];
    if (lastYear && lastYear.counts.rabbit > 20 && s.counts.rabbit > lastYear.counts.rabbit * 2) {
      record(w, 'boom', 'Thỏ bùng nổ số lượng, gấp hơn hai lần năm ngoái.');
    }
  }
}
