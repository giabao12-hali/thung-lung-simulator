import { SPECIES, SIZE, SPIRIT, TICKS_PER_DAY } from './config';
import { migrant } from './genes';
import { BIOMES, residents } from './biomes';
import { dayOf, nameIn, seasonOf } from './calendar';
import { record } from './chronicle';
import { endBlaze, flammable, ignite } from './fire';
import { Zone } from './habits';
import { blessed, enroll } from './lineage';
import { inYard } from './obstacles';
import { heed } from './omens';
import { powerOf, type Power } from './powerlist';
import { tileAt } from './terrain';
import type { Animal, DeathCause, Species, World } from './types';

/** Người chơi nhắm vào đâu: một điểm, một con vật (chữa lành), và loài muốn gọi (gọi đàn) */
export interface Aim {
  x: number;
  y: number;
  id?: number;
  species?: Species;
}

type Spawn = (w: World, species: Species, x: number, y: number, age: number) => Animal;

function around(x: number, y: number, r: number, fn: (i: number, d: number) => void) {
  for (let ny = Math.max(0, Math.floor(y - r)); ny <= Math.min(SIZE - 1, y + r); ny++) {
    for (let nx = Math.max(0, Math.floor(x - r)); nx <= Math.min(SIZE - 1, x + r); nx++) {
      const d = Math.hypot(nx + 0.5 - x, ny + 0.5 - y);
      if (d <= r) fn(ny * SIZE + nx, d);
    }
  }
}

/** Linh Khí thêm được mỗi ngày: càng nhiều loài còn sống và đất càng xanh thì càng nhiều. */
export function spiritPerDay(w: World): number {
  const last = w.history[w.history.length - 1];
  if (!last) return SPIRIT.base;
  const all = residents(w.biome);
  const alive = all.filter((s) => last.counts[s] > 0).length / all.length;
  const green = Math.min(1, last.grass / SPIRIT.lush);
  return SPIRIT.base + SPIRIT.thriving * alive ** 2 * (0.6 + 0.4 * green);
}

/** Vì sao chưa dùng được quyền năng này ở đây; null = dùng được. */
export function refusal(w: World, power: Power, aim: Aim): string | null {
  const info = powerOf(power);
  if (w.spirit < info.cost) return `Cần ${info.cost} Linh Khí`;
  if (power === 'heal') return w.animals.some((a) => a.id === aim.id) ? null : 'Hãy bấm vào một con vật';
  if (!(aim.x >= 0 && aim.y >= 0 && aim.x < SIZE && aim.y < SIZE)) return 'Hãy chọn một chỗ trong bản đồ';
  const tile = tileAt(aim.x, aim.y);
  if (power === 'rain') return w.weather.temp < 0 ? 'Trời đang đóng băng, mưa không rơi được' : null;
  if (power === 'ward' || power === 'mist') return null;
  if (w.terrain.water[tile] || w.terrain.river[tile]) return 'Hãy chọn một chỗ trên đất liền';
  if (power !== 'call') return null;
  if (!aim.species || !residents(w.biome).includes(aim.species)) return 'Hãy chọn loài muốn gọi';
  const n = w.animals.filter((a) => a.species === aim.species).length;
  if (n >= BIOMES[w.biome].start[aim.species] * SPIRIT.crowded) return `${nameIn(aim.species, w.biome)} ở đây đã đông rồi`;
  return null;
}

/** Dùng một quyền năng. Trả về lý do nếu không dùng được; khi đó thế giới không đổi gì. */
export function cast(w: World, power: Power, aim: Aim, spawn: Spawn): string | null {
  const no = refusal(w, power, aim);
  if (no) return no;
  const { cost, radius } = powerOf(power);
  const { x, y } = aim;
  const tile = tileAt(x, y);
  const spot = () => BIOMES[w.biome].zones[w.terrain.zone[tile]].toLowerCase();
  const wet = !!w.terrain.water[tile];
  w.spirit -= cost;
  const day = TICKS_PER_DAY;
  if (power === 'rain') {
    w.miracles.push({ kind: 'rain', x, y, r: radius, until: w.tick + SPIRIT.rainDays * day });
    record(w, 'power', `Bạn gọi mưa xuống ${wet ? 'mặt hồ' : spot()}.`);
  } else if (power === 'ward') {
    w.miracles.push({ kind: 'ward', x, y, r: radius, until: w.tick + SPIRIT.wardDays * day });
    record(w, 'power', `Bạn dựng kết giới ở ${wet ? 'mặt hồ' : spot()}.`);
  } else if (power === 'mist') {
    w.miracles.push({ kind: 'mist', x, y, r: radius, until: w.tick + SPIRIT.mistDays * day });
    record(w, 'power', `Bạn thả sương mù xuống ${wet ? 'mặt hồ' : spot()}.`);
  } else if (power === 'meteor') {
    w.miracles.push({ kind: 'meteor', x, y, r: radius, until: w.tick + SPIRIT.meteorTicks });
  } else if (power === 'sow') {
    sow(w, x, y, radius);
    record(w, 'power', `Bạn gieo mầm xuống ${spot()}.`);
  } else if (power === 'heal') {
    const a = w.animals.find((b) => b.id === aim.id)!;
    a.energy = 1;
    a.water = 1;
    blessed(w, a);
  } else if (power === 'bolt') {
    callBolt(w, x, y, tile);
  } else callHerd(w, x, y, aim.species!, spawn);
  const patient = power === 'heal' ? w.animals.find((b) => b.id === aim.id) : undefined;
  heed(w, power, patient ? { ...aim, x: patient.x, y: patient.y } : aim, patient?.species);
  return null;
}

function sow(w: World, x: number, y: number, r: number) {
  const { water, river, zone } = w.terrain;
  around(x, y, r, (i, d) => {
    if (water[i] || river[i] || w.fire[i] > 0) return;
    const near = 1 - (d / r) ** 2 * 0.6;
    w.grass[i] = Math.max(w.grass[i], 0.9 * near * (1 - 0.6 * w.tree[i]));
    w.nutrients[i] = Math.min(1, w.nutrients[i] + 0.25 * near);
    w.moisture[i] = Math.max(w.moisture[i], 0.45);
    const roots = zone[i] === Zone.Forest ? 0.25 : 0.05;
    if (w.tree[i] === 0 && !w.burrow[i] && !inYard(w, { x: (i % SIZE) + 0.5, y: Math.floor(i / SIZE) + 0.5 }, 9) && w.rng.chance(roots)) w.tree[i] = 0.08;
  });
}

function callBolt(w: World, x: number, y: number, tile: number) {
  w.weather.bolt = { x, y, tick: w.tick };
  const dry = flammable(w, tile) > SPIRIT.boltDry && seasonOf(dayOf(w.tick)) < 3;
  if (dry) ignite(w, tile, 'called');
  else if (w.tree[tile] > 0.4) w.embers.push({ tile, until: w.tick + 2 * TICKS_PER_DAY });
  record(w, 'power', dry ? 'Bạn gọi sét xuống, cây cỏ khô bén lửa.' : 'Bạn gọi sét xuống, nhưng chỗ đó không bén lửa.');
}

function callHerd(w: World, x: number, y: number, species: Species, spawn: Spawn) {
  const s = SPECIES[species];
  const free: number[] = [];
  around(x, y, powerOf('call').radius + 1.5, (i) => {
    if (!w.blocked[i] && !w.terrain.water[i] && !w.terrain.river[i]) free.push(i);
  });
  for (let k = 0; k < s.migrate; k++) {
    const i = free.length ? w.rng.pick(free) : tileAt(x, y);
    const a = spawn(w, species, (i % SIZE) + 0.5, Math.floor(i / SIZE) + 0.5, s.adultAge + w.rng.range(0, 6));
    a.female = k % 2 === 0;
    a.genes = migrant(w, a);
    enroll(w, a, 'migrant', undefined, undefined, true);
  }
  const name = nameIn(species, w.biome).toLowerCase();
  record(w, 'power', w.extinct[species] ? `Bạn gọi ${s.migrate} con ${name}, loài này trở lại ${BIOMES[w.biome].place}.` : `Bạn gọi ${s.migrate} con ${name} tới ${BIOMES[w.biome].place}.`);
  w.extinct[species] = false;
}

/** Mỗi tick: góp Linh Khí và cho các phép còn hiệu lực tác động. Gọi trong lúc cập nhật động vật để cái chết được tính như mọi cái chết khác. */
export function updatePowers(w: World, dead: Map<number, DeathCause>) {
  w.spirit = Math.min(SPIRIT.max, w.spirit + spiritPerDay(w) / TICKS_PER_DAY);
  if (!w.miracles.length) return;
  for (const m of w.miracles) {
    if (m.kind === 'rain' && w.tick % 4 === 0) shower(w, m.x, m.y, m.r);
    if (m.kind === 'meteor' && w.tick >= m.until) impact(w, m.x, m.y, m.r, dead);
  }
  w.miracles = w.miracles.filter((m) => w.tick < m.until);
}

function shower(w: World, x: number, y: number, r: number) {
  let doused = false;
  around(x, y, r, (i) => {
    if (w.terrain.water[i] || w.terrain.river[i]) return;
    w.moisture[i] += (SPIRIT.soaked - w.moisture[i]) * 0.12;
    if (w.fire[i] > 0) {
      w.fire[i] = 0;
      doused = true;
    }
  });
  if (!doused) return;
  w.burning = w.burning.filter((i) => w.fire[i] > 0);
  if (!w.burning.length) endBlaze(w);
}

function impact(w: World, x: number, y: number, r: number, dead: Map<number, DeathCause>) {
  let killed = 0;
  for (const a of w.animals) {
    if (dead.has(a.id) || Math.hypot(a.x - x, a.y - y) > r * SPIRIT.crush) continue;
    dead.set(a.id, 'meteor');
    killed++;
  }
  const burns = seasonOf(dayOf(w.tick)) < 3;
  around(x, y, r, (i, d) => {
    if (w.terrain.water[i] || w.terrain.river[i]) return;
    if (d <= r * SPIRIT.crush) {
      if (w.fire[i] > 0) return;
      w.tree[i] = 0;
      w.fruit[i] = 0;
      w.grass[i] = 0;
      w.litter[i] = 0;
      w.ash[i] = 1;
      w.nutrients[i] = Math.min(1, w.nutrients[i] + 0.45);
      if (w.burrow[i]) {
        w.burrow[i] = 0;
        w.burrowsDirty = true;
      }
    } else if (burns && w.tree[i] + w.grass[i] > 0.25 && w.rng.chance(0.6)) {
      // Hơi nóng hong khô vành đất chung quanh.
      w.moisture[i] = Math.min(w.moisture[i], 0.15);
      ignite(w, i, 'meteor');
    }
  });
  const zone = BIOMES[w.biome].zones[w.terrain.zone[tileAt(x, y)]].toLowerCase();
  record(w, 'power', `Sao băng bạn gọi rơi xuống ${zone}${killed ? `, ${killed} con vật chết` : ''}.`);
}

