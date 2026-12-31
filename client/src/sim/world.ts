import {
  MIGRATION_CHANCE,
  DAYS_PER_YEAR,
  SHEPHERD_ID,
  SPECIES,
  SIZE,
  SPIRIT,
  TICKS_PER_DAY,
  TILES,
} from './config';
import { ALL_BIOMES, BIOMES, type Biome, residents } from './biomes';
import { refreshBurrows, spawn, updateAnimals } from './animals';
import { dayOf, nameIn } from './calendar';
import { record } from './chronicle';
import { founder, logGenes, migrant, startTelling, tellGenes } from './genes';
import { closeBooks, noteWeather, openBooks } from './ledger';
import { buildFold, clearYard } from './flock';
import { Zone } from './habits';
import { buildMarsh } from './marsh';
import { buildAlpine } from './alpine';
import { closeDay, enroll, newSaga, updateLives } from './lineage';
import { treeSpots } from './obstacles';
import { Rng } from './rng';
import { createTerrain } from './terrain';
import { ALL_SPECIES, type DeathCause, type Sample, type Species, type World } from './types';
import { forget } from './dread';
import { fadeTrails, tellTrails, TRAIL_CELLS } from './trail';
import { JOB_NAMES, noFishYet, welcome } from './settlers';
import { calmLife, settleIn } from './shepherd';
import { updateVegetation } from './vegetation';
import { updateFire } from './fire';
import { findSprings, updateIce } from './ice';
import { updateWater } from './water';
import { clearSky, seasonTemp, updateWeather } from './weather';

const MAX_HISTORY = DAYS_PER_YEAR * 100;
const noDeaths = (): Record<DeathCause, number> => ({
  hunger: 0,
  thirst: 0,
  hunted: 0,
  age: 0,
  fire: 0,
  ice: 0,
  meteor: 0,
  culled: 0,
});

const NONE_EXTINCT: Record<Species, boolean> = { rabbit: false, fox: false, deer: false, wolf: false, sheep: false, dog: false, frog: false, heron: false, buffalo: false, goat: false };
const NO_ONE: Record<Species, number> = { rabbit: 0, fox: 0, deer: 0, wolf: 0, sheep: 0, dog: 0, frog: 0, heron: 0, buffalo: 0, goat: 0 };
const isTame = (s: Species) => s === 'sheep' || s === 'dog';
const isMarshy = (s: Species) => s === 'frog' || s === 'heron' || s === 'buffalo';

export function emptyWorld(seed: number, biome: Biome = 'forest'): World {
  const terrain = createTerrain(seed, biome);
  const own = seed ^ BIOMES[biome].salt;
  return {
    seed,
    biome,
    rng: new Rng(own),
    sky: new Rng(own ^ 0x3a17),
    weather: clearSky(),
    fire: new Float32Array(TILES),
    burning: [],
    ash: new Float32Array(TILES),
    trail: new Float32Array(TRAIL_CELLS),
    trodden: false,
    lurked: false,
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
    flock: null,
    shepherd: null,
    settler: null,
    marsh: null,
    alpine: null,
    danger: { rabbit: new Float32Array(TILES), deer: new Float32Array(TILES) },
    graves: [],
    mourned: false,
    nextId: 1,
    chronicle: [],
    kin: new Map(),
    news: [],
    saga: newSaga(),
    history: [],
    evolution: [],
    told: {},
    books: null,
    deaths: Object.fromEntries(ALL_SPECIES.map((s) => [s, noDeaths()])) as World['deaths'],
    extinct: { ...NONE_EXTINCT },
    spirit: SPIRIT.start,
    miracles: [],
    justDied: new Map(),
  };
}

/** tick: bắt đầu từ lúc nào, để bản đồ thêm vào sau vẫn cùng ngày với các bản đồ đang chạy */
export function createWorld(seed: number, biome: Biome = 'forest', tick = 0): World {
  const w = emptyWorld(seed, biome);
  const b = BIOMES[biome];
  w.tick = tick;
  // Thung lũng rừng giữ nguyên mức khởi đầu cũ.
  if (biome !== 'forest') w.weather.temp = seasonTemp(dayOf(tick), biome);
  const { rng, terrain } = w;
  const altitude = (i: number) => (terrain.height[i] - terrain.waterLevel) / 0.5;
  for (const i of terrain.land) {
    const low = Math.min(1, Math.max(0, 1 - altitude(i)));
    w.moisture[i] = 0.3 + low * 0.35;
    w.nutrients[i] = rng.range(0.45, 0.8);
    w.grass[i] = low * rng.range(0.35, 0.75);
  }
  for (const i of terrain.land) {
    const density = terrain.zone[i] === Zone.Forest ? b.trees[0] : b.trees[1];
    if (altitude(i) < 1 && rng.chance(density)) w.tree[i] = rng.range(0.2, 0.95);
    w.litter[i] = w.tree[i] * 0.3;
  }
  const meadows = terrain.land.filter((i) => terrain.zone[i] === Zone.Meadow && w.tree[i] === 0);
  const forest = terrain.land.filter((i) => terrain.zone[i] === Zone.Forest);
  for (let k = 0; k < 110; k++) w.burrow[rng.pick(meadows)] = 1;
  refreshBurrows(w);

  for (const species of ALL_SPECIES) {
    if (isTame(species) || isMarshy(species) || species === 'goat') continue;
    const s = SPECIES[species];
    // Hươu và sói xuất phát theo đàn, thỏ và cáo rải rác.
    const groups = species === 'deer' ? 4 : species === 'wolf' ? 1 : b.start[species];
    const centers = Array.from({ length: groups }, () => rng.pick(species === 'wolf' ? forest : meadows));
    for (let k = 0; k < b.start[species]; k++) {
      const c = centers[k % groups];
      const near = groups === b.start[species] ? [c] : terrain.land.filter((i) => Math.hypot((i % SIZE) - (c % SIZE), Math.floor(i / SIZE) - Math.floor(c / SIZE)) < 5);
      const i = rng.pick(near);
      spawn(w, species, (i % SIZE) + 0.5, Math.floor(i / SIZE) + 0.5, rng.range(3, s.maxAge * 0.4));
    }
  }
  if (b.start.sheep) settleFlock(w);
  if (b.start.frog) settleMarsh(w);
  if (b.start.goat) settleAlpine(w);
  w.settler = welcome(w, SHEPHERD_ID);
  for (const a of w.animals) enroll(w, a, 'start');
  w.books = openBooks(w);
  w.history.push(sample(w));
  startTelling(w);
  record(w, 'year', `${b.place[0].toUpperCase()}${b.place.slice(1)} thức giấc.`);
  return w;
}

/** Dựng lán và thả đàn cừu cùng chó quanh đó. */
function settleFlock(w: World) {
  const f = (w.flock = buildFold(w));
  const x = (f.fold % SIZE) + 0.5;
  const y = Math.floor(f.fold / SIZE) + 0.5;
  clearYard(w, f.fold);
  const { sheep, dog } = BIOMES[w.biome].start;
  for (let k = 0; k < sheep; k++) {
    const a = spawn(w, 'sheep', x + Math.cos(k * 2.4) * 2.5, y + Math.sin(k * 2.4) * 2.5, w.rng.range(4, 60));
    a.female = k % 4 > 0;
  }
  for (let k = 0; k < dog; k++) spawn(w, 'dog', x + k - 1, y, w.rng.range(12, 50)).female = k % 2 === 0;
  welcomeShepherd(w);
}

/** Người chăn cừu dọn tới ở cạnh lán. Thân mượn dáng con chó để đi, nhưng không tính là con vật nào. */
function welcomeShepherd(w: World) {
  const body = spawn(w, 'dog', 0, 0, 20);
  w.animals.pop();
  body.id = SHEPHERD_ID;
  w.shepherd = settleIn(w, w.flock!, body);
}

/** Thả ếch, diệc ven nước và đàn trâu trên bãi cỏ gần bờ. */
function settleMarsh(w: World) {
  buildMarsh(w);
  const { land, shoreDist, zone, river } = w.terrain;
  const { frog, heron, buffalo } = BIOMES[w.biome].start;
  const shore = land.filter((i) => shoreDist[i] <= 1 && !river[i]);
  const put = (species: Species, i: number) => spawn(w, species, (i % SIZE) + 0.5, Math.floor(i / SIZE) + 0.5, w.rng.range(3, SPECIES[species].maxAge * 0.5));
  for (let k = 0; k < frog; k++) put('frog', w.rng.pick(shore)).female = k % 2 === 0;
  for (let k = 0; k < heron; k++) put('heron', w.rng.pick(shore)).female = k % 2 === 0;
  const pasture = land.filter((i) => zone[i] === Zone.Meadow && shoreDist[i] >= 2 && shoreDist[i] < 7);
  const centre = w.rng.pick(pasture);
  const near = land.filter((i) => !river[i] && Math.hypot((i % SIZE) - (centre % SIZE), Math.floor(i / SIZE) - Math.floor(centre / SIZE)) < 4);
  for (let k = 0; k < buffalo; k++) put('buffalo', w.rng.pick(near)).female = k % 3 > 0;
}

/** Thả hai đàn dê núi dưới chân vách. */
function settleAlpine(w: World) {
  const { toCliff } = buildAlpine(w);
  const { land, zone, river } = w.terrain;
  const base = land.filter((i) => zone[i] === Zone.Highland && toCliff.dist[i] < 4 && !river[i]);
  const { goat } = BIOMES[w.biome].start;
  const centres = [0, 1].map(() => w.rng.pick(base));
  for (let k = 0; k < goat; k++) {
    const c = centres[k % 2];
    const near = base.filter((i) => Math.hypot((i % SIZE) - (c % SIZE), Math.floor(i / SIZE) - Math.floor(c / SIZE)) < 5);
    const i = w.rng.pick(near);
    spawn(w, 'goat', (i % SIZE) + 0.5, Math.floor(i / SIZE) + 0.5, w.rng.range(4, SPECIES.goat.maxAge * 0.5)).female = k % 5 > 1;
  }
}

/** Bổ sung cho thế giới lưu từ trước khi có các loài riêng của từng bản đồ. */
export function upgrade(w: World): World {
  w.terrain.treeSpot ??= treeSpots(w.seed);
  w.books ??= openBooks(w);
  w.weather = { ...clearSky(), ...w.weather };
  // Bản lưu cũ nhớ nơi nguy hiểm theo ô lớn: bỏ đi, vì vài ngày là thú nhớ lại những nơi mới.
  if (w.danger.rabbit.length !== TILES) w.danger = { rabbit: new Float32Array(TILES), deer: new Float32Array(TILES) };
  for (const a of w.animals) {
    a.veer ??= 0;
    a.trust ??= 0;
    a.genes ??= founder(w, a.id);
    a.sire ??= null;
    a.haunts ??= [];
    a.weary ??= 0;
    a.post ??= null;
  }
  for (const s of w.history) s.counts = { ...NO_ONE, ...s.counts };
  w.extinct = { ...NONE_EXTINCT, ...w.extinct };
  w.deaths = Object.fromEntries(ALL_SPECIES.map((s) => [s, { ...noDeaths(), ...w.deaths[s] }])) as World['deaths'];
  w.saga.lineage = { ...NO_ONE, ...w.saga.lineage };
  if (BIOMES[w.biome].start.sheep && !w.flock) {
    settleFlock(w);
    for (const a of w.animals) if (isTame(a.species)) enroll(w, a, 'migrant');
    record(w, 'migration', `Một cái lán được dựng lên giữa ${BIOMES[w.biome].place}, cùng đàn cừu và chó chăn cừu.`);
  }
  // Bản lưu từ lúc nhà còn sát lán và chưa có xe: dời nhà ra xa.
  if (w.flock && w.shepherd && !w.shepherd.van) welcomeShepherd(w);
  if (w.shepherd) w.shepherd = { ...w.shepherd, ...calmLife(w), ...w.shepherd };
  if (w.flock && !w.shepherd) {
    welcomeShepherd(w);
    record(w, 'migration', `${w.shepherd!.name}, người chăn cừu, cất nhà cạnh lán. Từ nay cỏ khô do người này cắt về.`);
  }
  if (BIOMES[w.biome].start.frog && !w.marsh) {
    settleMarsh(w);
    for (const a of w.animals) if (isMarshy(a.species)) enroll(w, a, 'migrant');
    record(w, 'migration', `Ếch, diệc và một đàn trâu nước tìm tới ${BIOMES[w.biome].place}.`);
  }
  if (BIOMES[w.biome].start.goat && !w.alpine) {
    settleAlpine(w);
    for (const a of w.animals) if (a.species === 'goat') enroll(w, a, 'migrant');
    record(w, 'migration', 'Hai đàn dê núi tới sống trên các vách đá. Thỏ và cáo ở đây giờ đổi lông theo mùa.');
  }
  if (w.marsh) w.marsh.fish ??= noFishYet();
  if (!w.settler && w.animals.length) {
    w.settler = welcome(w, SHEPHERD_ID);
    if (w.settler) record(w, 'migration', `${w.settler.name}, ${JOB_NAMES[w.settler.kind]}, dọn tới sống ở ${BIOMES[w.biome].place}.`);
  }
  startTelling(w);
  return w;
}

/** Bốn bản đồ của một thế giới, cùng hạt giống và cùng ngày */
export const createLands = (seed: number, tick = 0, known: World[] = []): World[] =>
  ALL_BIOMES.map((b) => known.find((w) => w.biome === b) ?? createWorld(seed, b, tick));

export function sample(w: World): Sample {
  const counts: Record<Species, number> = { ...NO_ONE };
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
  updateWater(w);
  updateFire(w);
  updateIce(w);
  updateVegetation(w);
  fadeTrails(w);
  updateAnimals(w);
  updateLives(w);
  noteWeather(w);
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
  const tame = isTame(species);
  const from = tame ? w.flock!.fold : w.rng.pick(species === 'frog' ? w.terrain.land.filter((i) => w.terrain.shoreDist[i] === 0) : edge);
  for (let k = 0; k < s.migrate; k++) {
    const age = s.adultAge + w.rng.range(0, 6);
    const a = spawn(w, species, (from % SIZE) + 0.5, Math.floor(from / SIZE) + 0.5, age);
    a.female = k % 2 === 0;
    a.genes = migrant(w, a);
    enroll(w, a, 'migrant');
  }
  const name = nameIn(species, w.biome).toLowerCase();
  if (tame) record(w, 'migration', `Lán nhận thêm ${s.migrate} con ${name}.`);
  else if (species === 'frog' || species === 'heron') record(w, 'migration', species === 'frog' ? `${s.migrate} con ếch theo dòng nước trôi về đầm.` : `${s.migrate} con diệc bay tới đầm.`);
  else record(
    w,
    'migration',
    w.extinct[species]
      ? `${s.migrate} con ${name} băng qua núi, đưa loài này trở lại ${BIOMES[w.biome].place}.`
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
  meteor: 'sao băng rơi trúng',
  culled: 'bị người chăn cừu giết',
};

function endOfDay(w: World) {
  forget(w);
  const s = sample(w);
  w.history.push(s);
  if (w.history.length > MAX_HISTORY) w.history.shift();
  closeBooks(w, s);

  for (const species of residents(w.biome)) {
    const n = s.counts[species];
    const causes = w.deaths[species];
    if (n === 0 && !w.extinct[species]) {
      w.extinct[species] = true;
      delete w.told[species];
      const [main] = (Object.entries(causes) as [DeathCause, number][]).sort((a, b) => b[1] - a[1])[0];
      record(w, 'extinction', `${nameIn(species, w.biome)} đã tuyệt chủng. Nguyên nhân chính: ${CAUSES[main]}.`);
    }
    // Chỉ nhớ những cái chết gần đây để nguyên nhân tuyệt chủng phản ánh đúng giai đoạn cuối.
    for (const c of Object.keys(causes) as DeathCause[]) causes[c] *= 0.85;
  }

  const day = Math.round(dayOf(w.tick));
  closeDay(w, day);
  logGenes(w, day);
  tellTrails(w);
  // Đầu xuân và đầu thu là lúc thú trẻ rời đàn đi tìm đất mới.
  if (day % (DAYS_PER_YEAR / 2) === 0) {
    for (const species of residents(w.biome)) migrate(w, species, s.counts[species]);
  }
  if (day % DAYS_PER_YEAR === 0) {
    record(w, 'year', `Khép lại với ${residents(w.biome).map((x) => `${s.counts[x]} ${nameIn(x, w.biome).toLowerCase()}`).join(', ')}.`);
    const lastYear = w.history[w.history.length - 1 - DAYS_PER_YEAR];
    if (lastYear && lastYear.counts.rabbit > 20 && s.counts.rabbit > lastYear.counts.rabbit * 2) {
      record(w, 'boom', 'Thỏ bùng nổ số lượng, gấp hơn hai lần năm ngoái.');
    }
    tellGenes(w, day);
  }
}
