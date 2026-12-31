import { goodHaunts } from '../sim/ambush';
import { dayOf } from '../sim/calendar';
import { shunned } from '../sim/dread';
import { DAYS_PER_YEAR, SHEPHERD, SIZE, SPECIES, TICKS_PER_DAY, TICKS_PER_SECOND, TILES, WARY } from '../sim/config';
import { fishLeft } from '../sim/settlers';
import { isWary } from '../sim/wary';
import { forNeighbours, tileAt } from '../sim/terrain';
import { ALL_ACTIVITIES } from '../sim/activities';
import { countActivity, findActivity, forceActivity, ticksUntil } from '../sim/debug';
import { forceFire } from '../sim/fire';
import { freezeLake } from '../sim/ice';
import { packOf } from '../sim/hunters';
import { lifeStory, lovedOnes, rename, setLoved } from '../sim/lineage';
import { forceFog } from '../sim/water';
import { setWeather } from '../sim/weather';
import { leap } from '../sim/alpine';
import { mudAt } from '../sim/marsh';
import { stanceOf } from '../sim/omens';
import { cast, spiritPerDay } from '../sim/powers';
import { spawn } from '../sim/animals';
import { Index, arrived } from '../sim/body';
import { beastOf } from '../sim/prowl';
import { chances, courtship, dismount, heirsOf, mount, rideOf, threats } from '../sim/ride';
import { ALL_SPECIES, State, type Animal, type DeathCause, type World } from '../sim/types';
import { ALL_BIOMES, residents, type Biome } from '../sim/biomes';
import { findEvents } from '../sim/events';
import { SAVE_VERSION, unpack, type SavedWorld } from '../sim/save';
import { createLands, step } from '../sim/world';
import { claim, deleteValley, exportValley, importValley, listValleys, loadValley, saveValley, whileFree } from './storage';
import type { ValleyInfo } from './storage';
import { ANIMAL_STRIDE, type FromWorker, type LandPulse, type Saving, type ToWorker, type WeatherFrame } from './protocol';

const FIELDS_EVERY_MS = 200;
const DETAIL_EVERY_MS = 150;
const LIFE_EVERY_MS = 1000;
const SAVE_EVERY_MS = 15_000;
const PULSE_EVERY_MS = 500;
/** Bốn bản đồ luôn chạy cùng nhau; `world` là cái đang xem */
let lands: World[] = [];
let world: World | null = null;
let overview = false;
let showStats = false;
let lastPulse = 0;
let speed = 1;
/** Phần bước còn dư khi chạy chậm hơn 1×: ở 0,5× cứ hai nhịp mới đủ một bước */
let owed = 0;
let lastFields = 0;
let lastDetail = 0;
let lastLife = 0;
let watched: Animal | null = null;
let valley = '';
let saving: Saving = 'ok';
/** Tick và lúc của bản lưu gần nhất; tick -1 = có thay đổi chưa lưu */
let savedTick = -1;
let lastSave = 0;
/** Các việc mở, lưu, xóa xếp hàng để không chen vào nhau */
let queue: Promise<unknown> = Promise.resolve();
let debugging = false;
/** Lưới tìm hàng xóm riêng cho thẻ con đang nhập vai */
const around = new Index();

const send = (msg: FromWorker, transfer: Transferable[] = []) =>
  (self as unknown as Worker).postMessage(msg, transfer);

const place = (i: number) => ({ x: (i % SIZE) + 0.5, y: Math.floor(i / SIZE) + 0.5 });

function weatherOf(w: World): WeatherFrame {
  const { kind, cause, brewing, temp, humid, dryDays, risk, rain, snow, cloud, wind, angle, heat, lake, river, pack, flood, fog, bolt, pressure } = w.weather;
  const n = w.burning.length;
  let wet = 0;
  let firm = 0;
  if (w.iceShare) {
    for (let i = 0; i < TILES; i++) {
      if (!w.terrain.water[i]) continue;
      wet++;
      if (!w.blocked[i]) firm++;
    }
  }
  const ice = wet ? firm / wet : 0;
  return { kind, cause, brewing, temp, humid, dryDays, risk, ice, fireCause: w.blaze.cause, rain, snow, cloud, wind, angle, heat, lake, river, pack, flood, fog, fogCalled: w.tick < w.weather.fogUntil, pressure, bolt, burning: n, fireAt: n ? place(w.burning[n >> 1]) : null };
}

function sendFrame(w: World) {
  const out = new Float32Array(w.animals.length * ANIMAL_STRIDE);
  let o = 0;
  for (const a of w.animals) {
    const grown = Math.min(1, a.age / SPECIES[a.species].adultAge);
    out[o++] = a.id;
    out[o++] = ALL_SPECIES.indexOf(a.species);
    out[o++] = a.x;
    out[o++] = a.y;
    out[o++] = a.heading;
    out[o++] = a.state;
    out[o++] = 0.45 + 0.55 * grown;
    const flying = a.species === 'heron' && ((a.state === State.Mate && !arrived(a)) || a.state === State.Flee || a.intent === 'fly');
    out[o++] = flying || (a.species === 'deer' && !a.female && grown === 1) ? 1 : leap(w, a);
    out[o++] = a.genes.speed;
    out[o++] = a.genes.coat;
  }
  const hunt = w.hunts[0];
  const quarry = hunt ? (w.kin.get(hunt.prey)?.species ?? null) : null;
  const flock = w.flock && { out: w.flock.out, hay: w.flock.hay };
  const count = (s: Animal['species']) => w.animals.reduce((n, a) => n + (a.species === s ? 1 : 0), 0);
  const p = w.shepherd;
  const shepherd = p && { name: p.name, x: p.body.x, y: p.body.y, heading: p.body.heading, task: p.task, inside: p.inside, driving: p.driving, van: { ...p.van }, cutting: p.load > 0 && !p.driving, load: p.load, most: SHEPHERD.most, loads: p.loads, lamp: p.lamp, worried: p.worry > SHEPHERD.anxious, driven: p.driven, grudge: p.grudge, stance: stanceOf(p), sign: p.sign && { text: p.sign.text, ago: dayOf(w.tick) - p.sign.day }, culled: p.culled, lost: p.lost, last: p.losses.length ? { name: p.losses.at(-1)!.name, ago: dayOf(w.tick) - p.losses.at(-1)!.day } : null, tame: w.animals.reduce((n, a) => n + (a.trust >= WARY.tame ? 1 : 0), 0), sheep: count('sheep'), dogs: count('dog') };
  const e = w.settler;
  const settler = e && { kind: e.kind, name: e.name, x: e.body.x, y: e.body.y, heading: e.body.heading, task: e.task, inside: e.inside, afloat: e.afloat, boat: e.boat && { ...e.boat }, load: e.load, stock: e.stock, fish: fishLeft(w), count: e.count, total: e.total, last: e.last && { name: e.last.name, species: e.last.species, ago: dayOf(w.tick) - e.last.day }, sign: e.sign && { text: e.sign.text, ago: dayOf(w.tick) - e.sign.day }, taboo: e.taboo.length, tame: w.animals.reduce((n, a) => n + (a.trust >= WARY.tame ? 1 : 0), 0) };
  send({ type: 'frame', tick: w.tick, animals: out, hunt: hunt?.leader ?? 0, quarry, weather: weatherOf(w), flock, shepherd, settler, carrion: w.alpine?.carrion.flatMap((c) => [c.x, c.y, c.meat]) ?? [], spirit: w.spirit, spiritPerDay: spiritPerDay(w), miracles: w.miracles, threats: threats(w) }, [out.buffer]);
}

function sendFields(w: World) {
  const data = new Uint8Array(TILES * 4);
  const scars = new Uint8Array(TILES * 4);
  for (let i = 0; i < TILES; i++) {
    data[i * 4] = w.grass[i] * 255;
    data[i * 4 + 1] = w.tree[i] * 255;
    data[i * 4 + 2] = w.moisture[i] * 255;
    data[i * 4 + 3] = w.burrow[i] * 255;
    scars[i * 4] = Math.ceil(w.fire[i] * 255);
    scars[i * 4 + 1] = w.ash[i] * 255;
    let ice = w.ice[i];
    // Texture được làm mượt giữa các ô, nên ô đất sát hồ mượn độ băng của hồ để mép băng liền với bờ.
    if (w.iceShare && !w.terrain.water[i] && !w.terrain.river[i] && w.terrain.shoreDist[i] === 0) forNeighbours(i, (j) => (ice = Math.max(ice, w.ice[j])));
    scars[i * 4 + 2] = ice * 255;
    scars[i * 4 + 3] = (w.marsh?.mud[i] ?? w.alpine?.cliff[i] ?? 0) * 255;
  }
  const trails = Uint8Array.from(w.trail, (t) => t * 255);
  send({ type: 'fields', data, scars, trails }, [data.buffer, scars.buffer, trails.buffer]);
}

function sendDetail(w: World, a: Animal, died: DeathCause | null) {
  const { id, species, female, age, energy, water, offspring, state, reserve, food, intent } = a;
  const zone = w.terrain.zone[tileAt(a.x, a.y)];
  const prey = state === State.Hunt || state === State.Stalk ? w.animals.find((b) => b.id === a.targetId) : undefined;
  const target = prey ? { id: prey.id, species: prey.species, reasons: a.reasons } : null;
  const mates = species === 'wolf' ? packOf(w, a.leader).filter((b) => b !== a).map((b) => b.id) : [];
  const adult = age >= SPECIES[species].adultAge;
  const ridden = rideOf(w)?.id === id;
  send({
    type: 'detail',
    detail: { id, species, female, age, adult, energy, water, pregnant: a.pregnant > 0, offspring, state, reserve, food, zone, mired: a.species !== 'frog' && a.species !== 'heron' && mudAt(w, a) > 0.35, intent, target, haunts: goodHaunts(a), shunned: shunned(w, species), mates, leads: a.leader === id, can: !died && ridden ? chances(w, a) : null, love: !died && ridden ? courtship(w, a) : null, beast: !died && ridden ? beastOf(w, a, around.rebuild(w.animals)) : null, heirs: died && ridden ? heirsOf(w, id) : [], trust: (w.shepherd || w.settler) && isWary(a) ? a.trust : null, genes: a.genes, died },
  });
}

function sendLife(w: World, id: number) {
  const life = lifeStory(w, id);
  if (life) send({ type: 'life', life });
}

/** Con đã chết thì dựng lại thẻ từ hồ sơ. */
function sendMemory(w: World, id: number) {
  const k = w.kin.get(id);
  if (!k || k.died === null) return;
  const age = k.died - k.born;
  send({
    type: 'detail',
    detail: {
      id, species: k.species, female: k.female, age, adult: age >= SPECIES[k.species].adultAge, energy: 0, water: 0, pregnant: false,
      offspring: k.children.length, state: State.Rest, reserve: 0, food: null, zone: k.zone, mired: false, intent: null, target: null, haunts: [], shunned: [], mates: [], leads: false, can: null, love: null, beast: null, heirs: [], trust: null, genes: k.genes ?? null, died: k.cause,
    },
  });
}

const sendLoved = () => send({ type: 'loved', loved: lands.flatMap((w) => lovedOnes(w).map((r) => ({ ...r, biome: w.biome }))) });

/** Gửi tin về những con được yêu thích, nếu có. */
function sendNews(w: World) {
  if (!w.news.length) return;
  send({ type: 'news', biome: w.biome, news: w.news });
  w.news = [];
  sendLoved();
  if (w === world) sendDay(w);
}

function sendDay(w: World) {
  send({
    type: 'day',
    history: w.history.slice(-DAYS_PER_YEAR * 3),
    chronicle: w.chronicle.slice(-80),
  });
  if (showStats) sendStats(w);
}

function sendStats(w: World) {
  const rows = w.books?.rows ?? [];
  send({ type: 'stats', stats: { biome: w.biome, history: w.history, rows, events: findEvents(w.history, rows, residents(w.biome)), evolution: lands.map(({ biome, evolution }) => ({ biome, log: evolution })) } });
}

const sendValleys = async () => send({ type: 'valleys', valleys: await listValleys().catch(() => []), current: valley, saving });

async function save() {
  if (!world || saving === 'elsewhere' || savedTick === world.tick) return;
  lastSave = performance.now();
  savedTick = world.tick;
  const before = saving;
  try {
    await saveValley(valley, lands, world.biome);
    saving = 'ok';
  } catch (e) {
    console.error('Không lưu được thung lũng', e);
    saving = 'failed';
    savedTick = -1;
  }
  if (saving !== before || saving === 'ok') await sendValleys();
}

/** Lưu xong thung lũng đang mở rồi mới chuyển sang thung lũng khác. */
async function leave() {
  // Mới tạo, chưa được một ngày và chưa quý con nào thì không cần giữ.
  if (world && saving !== 'elsewhere' && world.tick < TICKS_PER_DAY && !lands.some((w) => lovedOnes(w).length)) await deleteValley(valley).catch(() => {});
  else await save();
  world = null;
  lands = [];
}

async function enter(id: string, all: World[], biome: Biome, fresh: boolean) {
  valley = id;
  saving = (await claim(id)) ? 'ok' : 'elsewhere';
  savedTick = -1;
  owed = 0;
  lands = all;
  send({
    type: 'lands',
    lands: lands.map(({ biome, flock, terrain: { height, waterLevel, land, zone, river } }) => ({ biome, height, waterLevel, land: Int32Array.from(land), zone, river, fold: flock?.fold ?? null })),
  });
  show(lands.find((w) => w.biome === biome)!, fresh);
  await save();
  await sendValleys();
}

/** Bản lưu cũ chỉ có thung lũng rừng: ba bản đồ kia được thêm vào, bắt đầu từ đúng ngày đó. */
function rebuild(saved: SavedWorld[]) {
  const known = saved.map(unpack);
  return createLands(known[0].seed, known[0].tick, known);
}

const biomeOf = async (id: string): Promise<Biome> => (await listValleys()).find((v) => v.id === id)?.biome ?? ALL_BIOMES[0];

async function openSaved(id: string) {
  const saved = await loadValley(id);
  if (!saved?.length) return false;
  await enter(id, rebuild(saved), await biomeOf(id), false);
  return true;
}

async function resume(seed: number) {
  try {
    for (const v of await listValleys()) if (v.version <= SAVE_VERSION && (await openSaved(v.id))) return;
  } catch (e) {
    console.error('Không mở được bản lưu', e);
  }
  await enter(crypto.randomUUID(), createLands(seed), ALL_BIOMES[0], true);
}

function show(w: World, fresh = false) {
  for (const land of lands) dismount(land);
  world = w;
  watched = null;
  const { seed } = w;
  const { height, waterLevel, land, zone, river, riverTop, downstream } = world.terrain;
  send({ type: 'world', fresh, biome: w.biome, seed, height, waterLevel, land: Int32Array.from(land), zone, river, riverTop, downstream, fold: w.flock?.fold ?? null, house: w.shepherd?.house ?? null, settler: w.settler && { kind: w.settler.kind, house: w.settler.house, pier: w.settler.pier } });
  sendFields(world);
  sendFrame(world);
  sendDay(world);
  sendLoved();
  if (debugging) sendActivities(world);
}

/** Chạy một số bước, báo ngay nếu con đang được dõi theo chết. */
function advance(w: World, steps: number) {
  let newDay = false;
  for (let k = 0; k < steps; k++) {
    for (const land of lands) step(land);
    newDay ||= w.tick % TICKS_PER_DAY === 0;
    const died = watched && w.justDied.get(watched.id);
    if (watched && died) {
      sendDetail(w, watched, died);
      sendLife(w, watched.id);
      if (rideOf(w)?.id === watched.id) dismount(w);
      watched = null;
    }
  }
  if (newDay) sendDay(w);
  for (const land of lands) sendNews(land);
}

function sendPulse() {
  lastPulse = performance.now();
  send({
    type: 'pulse',
    lands: lands.map((w) => {
      const counts = Object.fromEntries(ALL_SPECIES.map((s) => [s, 0])) as LandPulse['counts'];
      const animals = new Float32Array(w.animals.length * 3);
      w.animals.forEach((a, k) => {
        counts[a.species]++;
        animals.set([ALL_SPECIES.indexOf(a.species), a.x, a.y], k * 3);
      });
      return {
        biome: w.biome, tick: w.tick, counts, sky: w.weather.kind, temp: w.weather.temp, burning: w.burning.length > 0, hunting: w.hunts.length > 0, ice: w.iceShare,
        grass: Uint8Array.from(w.grass, (v) => v * 255), tree: Uint8Array.from(w.tree, (v) => v * 255), animals,
      };
    }),
  });
}

function sendActivities(w: World) {
  send({ type: 'activities', counts: Object.fromEntries(ALL_ACTIVITIES.map(({ key }) => [key, countActivity(w, key)])) });
}

function refresh(w: World) {
  sendFrame(w);
  sendFields(w);
  if (watched) {
    sendDetail(w, watched, null);
    sendLife(w, watched.id);
  }
  if (debugging) sendActivities(w);
  if (overview) sendPulse();
}

async function exportFor(id: string) {
  if (id === valley) await save();
  const pack = await exportValley(id).catch(() => null);
  send({ type: 'exported', id, pack }, pack ? [pack.data.buffer] : []);
}

async function take(info: ValleyInfo, data: Uint8Array<ArrayBuffer>) {
  try {
    if (info.id !== valley) {
      if (!(await whileFree(info.id, () => importValley(info, data)))) return 'busy';
      await sendValleys();
      return null;
    }
    if (saving === 'elsewhere') return 'busy';
    // Đang mở đúng thế giới này: ghi bản mới rồi mở lại, không lưu đè bản đang chạy lên nó.
    await importValley(info, data);
    world = null;
    await openSaved(info.id);
    return null;
  } catch (e) {
    console.error('Không đọc được bản lưu lấy từ mạng', e);
    return 'broken';
  }
}

async function manage(data: Extract<ToWorker, { type: 'resume' | 'start' | 'open' | 'delete' | 'save' | 'export' | 'import' }>) {
  if (data.type === 'save') await save();
  else if (data.type === 'export') await exportFor(data.id);
  else if (data.type === 'import') send({ type: 'imported', id: data.info.id, trouble: await take(data.info, data.data) });
  else if (data.type === 'resume') await resume(data.seed);
  else if (data.type === 'start') {
    const all = createLands(data.seed);
    await leave();
    await enter(crypto.randomUUID(), all, ALL_BIOMES[0], true);
  } else if (data.id === valley) return;
  else if (data.type === 'open') {
    // Đọc được bản kia rồi mới rời thung lũng đang mở.
    const saved = await loadValley(data.id);
    if (!saved?.length) return sendValleys();
    const all = rebuild(saved);
    const biome = await biomeOf(data.id);
    await leave();
    await enter(data.id, all, biome, false);
  } else {
    await deleteValley(data.id);
    await sendValleys();
  }
}

/** Người chơi vừa đổi gì đó: lưu sớm, kể cả khi đang dừng. */
function touched() {
  savedTick = -1;
  queue = queue.then(save);
}

self.onmessage = ({ data }: MessageEvent<ToWorker>) => {
  if (data.type === 'resume' || data.type === 'start' || data.type === 'open' || data.type === 'delete' || data.type === 'save' || data.type === 'export' || data.type === 'import') {
    queue = queue.then(() => manage(data)).catch((e) => console.error('Không mở, lưu hoặc xóa được thung lũng', e));
  } else if (data.type === 'speed') speed = data.speed;
  else if (data.type === 'watch') {
    watched = world?.animals.find((a) => a.id === data.id) ?? null;
    if (!world || data.id === null) return;
    if (watched) sendDetail(world, watched, null);
    else sendMemory(world, data.id);
    sendLife(world, data.id);
  } else if (data.type === 'debug') {
    debugging = data.open;
    if (world && debugging) sendActivities(world);
  } else if (data.type === 'stats') {
    showStats = data.open;
    if (world && showStats) sendStats(world);
  } else if (data.type === 'overview') {
    overview = data.open;
    if (overview && lands.length) sendPulse();
  } else if (!world) return;
  else if (data.type === 'visit') {
    show(lands.find((w) => w.biome === data.biome)!);
    touched();
  }
  else if (data.type === 'ride') {
    dismount(world);
    if (data.id !== null && mount(world, data.id) && watched) sendDetail(world, watched, null);
  } else if (data.type === 'steer') {
    const ride = rideOf(world);
    if (ride) Object.assign(ride, { angle: data.angle, run: data.run, sneak: data.sneak });
  } else if (data.type === 'deed') {
    const ride = rideOf(world);
    // Bấm lại việc đang làm thì thôi.
    if (ride) ride.deed = ride.deed === data.deed ? null : data.deed;
  } else if (data.type === 'fancy') {
    const ride = rideOf(world);
    if (ride && ride.fancy !== data.id) Object.assign(ride, { fancy: data.id, court: 0 });
    // Đang tạm dừng cũng phải thấy ngay con vừa chọn.
    if (ride && watched) sendDetail(world, watched, null);
  } else if (data.type === 'rename' || data.type === 'love') {
    if (data.type === 'rename') rename(world, data.id, data.name);
    else setLoved(world, data.id, data.loved);
    sendLife(world, data.id);
    sendLoved();
    touched();
  } else if (data.type === 'skip') {
    advance(world, ticksUntil(world, data.to));
    refresh(world);
    touched();
  } else if (data.type === 'cast') {
    const { power, aim } = data;
    const target = world.animals.find((a) => a.id === aim.id);
    const refused = cast(world, power, aim, spawn);
    send({ type: 'cast', power, x: target?.x ?? aim.x, y: target?.y ?? aim.y, id: target?.id ?? null, refused });
    if (refused) return;
    refresh(world);
    sendDay(world);
    sendNews(world);
    touched();
  } else if (data.type === 'weather') {
    // Đang mưa mà đòi đốt rừng thì phải cho tạnh trước.
    if (data.kind === 'fire' && world.weather.rain > 0.05) setWeather(world, 'clear', 1.5);
    const tile = data.kind === 'fire' ? forceFire(world) : null;
    if (data.kind === 'ice') freezeLake(world);
    else if (data.kind === 'fog') forceFog(world, 0.5);
    else if (data.kind !== 'fire') setWeather(world, data.kind, 1.5);
    refresh(world);
    sendDay(world);
    touched();
    if (tile !== null) send({ type: 'spot', ...place(tile) });
  } else {
    const { activity, force, after } = data;
    const id = force ? forceActivity(world, activity) : findActivity(world, activity, after);
    if (force) {
      refresh(world);
      touched();
    }
    send({ type: 'found', activity, id });
  }
};

setInterval(() => {
  if (!world || speed === 0) return;
  owed += speed;
  const steps = Math.floor(owed);
  if (steps === 0) return;
  owed -= steps;
  advance(world, steps);
  sendFrame(world);
  const now = performance.now();
  if (now - lastSave > SAVE_EVERY_MS) {
    lastSave = now;
    queue = queue.then(save);
  }
  if (overview && now - lastPulse > PULSE_EVERY_MS) sendPulse();
  if (now - lastDetail > DETAIL_EVERY_MS) {
    lastDetail = now;
    if (watched) sendDetail(world, watched, null);
    if (debugging) sendActivities(world);
  }
  if (watched && now - lastLife > LIFE_EVERY_MS) {
    lastLife = now;
    sendLife(world, watched.id);
  }
  if (now - lastFields > FIELDS_EVERY_MS) {
    lastFields = now;
    sendFields(world);
  }
}, 1000 / TICKS_PER_SECOND);
