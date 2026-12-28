import { DAYS_PER_YEAR, SIZE, SPECIES, TICKS_PER_DAY, TICKS_PER_SECOND, TILES } from '../sim/config';
import { forNeighbours, tileAt } from '../sim/terrain';
import { ALL_ACTIVITIES } from '../sim/activities';
import { countActivity, findActivity, forceActivity, ticksUntil } from '../sim/debug';
import { forceFire } from '../sim/fire';
import { freezeLake } from '../sim/ice';
import { packOf } from '../sim/hunters';
import { lifeStory, lovedOnes, rename, setLoved } from '../sim/lineage';
import { setWeather } from '../sim/weather';
import { ALL_SPECIES, State, type Animal, type DeathCause, type World } from '../sim/types';
import { SAVE_VERSION, unpack } from '../sim/save';
import { createWorld, step } from '../sim/world';
import { claim, deleteValley, listValleys, loadValley, saveValley } from './storage';
import { ANIMAL_STRIDE, type FromWorker, type Saving, type ToWorker, type WeatherFrame } from './protocol';

const FIELDS_EVERY_MS = 200;
const DETAIL_EVERY_MS = 150;
const LIFE_EVERY_MS = 1000;
const SAVE_EVERY_MS = 15_000;
let world: World | null = null;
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

const send = (msg: FromWorker, transfer: Transferable[] = []) =>
  (self as unknown as Worker).postMessage(msg, transfer);

const place = (i: number) => ({ x: (i % SIZE) + 0.5, y: Math.floor(i / SIZE) + 0.5 });

function weatherOf(w: World): WeatherFrame {
  const { kind, cause, brewing, temp, humid, dryDays, risk, rain, snow, cloud, wind, angle, heat, lake, bolt } = w.weather;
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
  return { kind, cause, brewing, temp, humid, dryDays, risk, ice, fireCause: w.blaze.cause, rain, snow, cloud, wind, angle, heat, lake, bolt, burning: n, fireAt: n ? place(w.burning[n >> 1]) : null };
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
    out[o++] = a.species === 'deer' && !a.female && grown === 1 ? 1 : 0;
  }
  send({ type: 'frame', tick: w.tick, animals: out, hunt: w.hunts[0]?.leader ?? 0, weather: weatherOf(w) }, [out.buffer]);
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
  }
  send({ type: 'fields', data, scars }, [data.buffer, scars.buffer]);
}

function sendDetail(w: World, a: Animal, died: DeathCause | null) {
  const { id, species, female, age, energy, water, offspring, state, reserve, food, intent } = a;
  const zone = w.terrain.zone[tileAt(a.x, a.y)];
  const prey = state === State.Hunt || state === State.Stalk ? w.animals.find((b) => b.id === a.targetId) : undefined;
  const target = prey ? { id: prey.id, species: prey.species, reasons: a.reasons } : null;
  const mates = species === 'wolf' ? packOf(w, a.leader).filter((b) => b !== a).map((b) => b.id) : [];
  const adult = age >= SPECIES[species].adultAge;
  send({
    type: 'detail',
    detail: { id, species, female, age, adult, energy, water, pregnant: a.pregnant > 0, offspring, state, reserve, food, zone, intent, target, mates, leads: a.leader === id, died },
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
      offspring: k.children.length, state: State.Rest, reserve: 0, food: null, zone: k.zone, intent: null, target: null, mates: [], leads: false, died: k.cause,
    },
  });
}

const sendLoved = (w: World) => send({ type: 'loved', loved: lovedOnes(w) });

/** Gửi tin về những con được yêu thích, nếu có. */
function sendNews(w: World) {
  if (!w.news.length) return;
  send({ type: 'news', news: w.news });
  w.news = [];
  sendLoved(w);
  sendDay(w);
}

function sendDay(w: World) {
  send({
    type: 'day',
    history: w.history.slice(-DAYS_PER_YEAR * 3),
    chronicle: w.chronicle.slice(-80),
  });
}

const sendValleys = async () => send({ type: 'valleys', valleys: await listValleys().catch(() => []), current: valley, saving });

async function save() {
  if (!world || saving === 'elsewhere' || savedTick === world.tick) return;
  lastSave = performance.now();
  savedTick = world.tick;
  const before = saving;
  try {
    await saveValley(valley, world);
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
  if (world && saving !== 'elsewhere' && world.tick < TICKS_PER_DAY && !lovedOnes(world).length) await deleteValley(valley).catch(() => {});
  else await save();
  world = null;
}

async function enter(id: string, w: World) {
  valley = id;
  saving = (await claim(id)) ? 'ok' : 'elsewhere';
  savedTick = -1;
  owed = 0;
  show(w);
  await save();
  await sendValleys();
}

async function openSaved(id: string) {
  const saved = await loadValley(id);
  if (!saved) return false;
  await enter(id, unpack(saved));
  return true;
}

async function resume(seed: number) {
  try {
    for (const v of await listValleys()) if (v.version === SAVE_VERSION && (await openSaved(v.id))) return;
  } catch (e) {
    console.error('Không mở được bản lưu', e);
  }
  await enter(crypto.randomUUID(), createWorld(seed));
}

function show(w: World) {
  world = w;
  watched = null;
  const { seed } = w;
  const { height, waterLevel, land, zone, river, riverTop, downstream } = world.terrain;
  send({ type: 'world', seed, height, waterLevel, land: Int32Array.from(land), zone, river, riverTop, downstream });
  sendFields(world);
  sendFrame(world);
  sendDay(world);
  sendLoved(world);
  if (debugging) sendActivities(world);
}

/** Chạy một số bước, báo ngay nếu con đang được dõi theo chết. */
function advance(w: World, steps: number) {
  let newDay = false;
  for (let k = 0; k < steps; k++) {
    step(w);
    newDay ||= w.tick % TICKS_PER_DAY === 0;
    const died = watched && w.justDied.get(watched.id);
    if (watched && died) {
      sendDetail(w, watched, died);
      sendLife(w, watched.id);
      watched = null;
    }
  }
  if (newDay) sendDay(w);
  sendNews(w);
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
}

async function manage(data: Extract<ToWorker, { type: 'resume' | 'start' | 'open' | 'delete' | 'save' }>) {
  if (data.type === 'save') await save();
  else if (data.type === 'resume') await resume(data.seed);
  else if (data.type === 'start') {
    const w = createWorld(data.seed);
    await leave();
    await enter(crypto.randomUUID(), w);
  } else if (data.id === valley) return;
  else if (data.type === 'open') {
    // Đọc được bản kia rồi mới rời thung lũng đang mở.
    const saved = await loadValley(data.id);
    if (!saved) return sendValleys();
    const w = unpack(saved);
    await leave();
    await enter(data.id, w);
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
  if (data.type === 'resume' || data.type === 'start' || data.type === 'open' || data.type === 'delete' || data.type === 'save') {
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
  } else if (!world) return;
  else if (data.type === 'rename' || data.type === 'love') {
    if (data.type === 'rename') rename(world, data.id, data.name);
    else setLoved(world, data.id, data.loved);
    sendLife(world, data.id);
    sendLoved(world);
    touched();
  } else if (data.type === 'skip') {
    advance(world, ticksUntil(world, data.to));
    refresh(world);
    touched();
  } else if (data.type === 'weather') {
    // Đang mưa mà đòi đốt rừng thì phải cho tạnh trước.
    if (data.kind === 'fire' && world.weather.rain > 0.05) setWeather(world, 'clear', 1.5);
    const tile = data.kind === 'fire' ? forceFire(world) : null;
    if (data.kind === 'ice') freezeLake(world);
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
