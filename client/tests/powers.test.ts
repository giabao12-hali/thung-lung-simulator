import { describe, expect, it } from 'vitest';
import { spawn } from '../src/sim/animals';
import { ALL_BIOMES, BIOMES, residents } from '../src/sim/biomes';
import { SIZE, SPIRIT, TICKS_PER_DAY } from '../src/sim/config';
import { ignite } from '../src/sim/fire';
import { POWERS, powerOf, type Power } from '../src/sim/powerlist';
import { cast, refusal, spiritPerDay, type Aim } from '../src/sim/powers';
import { pack, unpack } from '../src/sim/save';
import { forceActivity } from '../src/sim/debug';
import { tileAt } from '../src/sim/terrain';
import type { World } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';
import { worldAt } from './worlds';

const at = (i: number) => ({ x: (i % SIZE) + 0.5, y: Math.floor(i / SIZE) + 0.5 });
const run = (w: World, ticks: number) => {
  for (let k = 0; k < ticks; k++) step(w);
};
/** Ô đất nằm giữa một khoảnh đất liền, xa nước */
const inland = (w: World) => w.terrain.land.filter((i) => w.terrain.shoreDist[i] >= 6 && !w.terrain.river[i] && [at(i)].every(({ x, y }) => x > 12 && y > 12 && x < SIZE - 12 && y < SIZE - 12));
const use = (w: World, power: Power, aim: Aim) => {
  w.spirit = SPIRIT.max;
  return cast(w, power, aim, spawn);
};

describe('quyền năng', { timeout: 60_000 }, () => {
  it('Linh Khí đầy dần, không vượt trần, và ít đi khi mất loài', () => {
    const w = createWorld(42);
    const full = spiritPerDay(w);
    run(w, TICKS_PER_DAY);
    expect(w.spirit).toBeGreaterThan(SPIRIT.start + SPIRIT.base);
    w.history.at(-1)!.counts.wolf = 0;
    expect(spiritPerDay(w)).toBeLessThan(full);
    w.spirit = SPIRIT.max;
    run(w, 10);
    expect(w.spirit).toBe(SPIRIT.max);
  });

  it('thiếu Linh Khí hoặc nhắm sai chỗ thì từ chối và không đổi gì', () => {
    const w = worldAt(42, 300);
    const land = at(inland(w)[0]);
    const lake = at(w.terrain.water.indexOf(1));
    w.spirit = 7;
    for (const { key } of POWERS) expect(refusal(w, key, { ...land, id: w.animals[0].id, species: 'fox' }), key).toMatch(/Linh Khí/);
    w.spirit = SPIRIT.max;
    const before = structuredClone(pack(w));
    expect(cast(w, 'sow', lake, spawn)).not.toBeNull();
    expect(cast(w, 'meteor', { x: -3, y: 5 }, spawn)).not.toBeNull();
    expect(cast(w, 'heal', { ...land, id: 999_999 }, spawn)).not.toBeNull();
    expect(cast(w, 'call', land, spawn)).not.toBeNull();
    expect(cast(w, 'call', { ...land, species: 'goat' }, spawn)).not.toBeNull();
    expect(structuredClone(pack(w))).toEqual(before);
  });

  it('dùng xong thì trừ đúng giá và ghi vào biên niên sử', () => {
    const w = worldAt(42, 300);
    const land = at(inland(w)[0]);
    for (const { key, cost } of POWERS.filter((p) => p.key !== 'meteor' && p.key !== 'heal')) {
      const told = w.chronicle.length;
      expect(use(w, key, { ...land, species: 'fox' }), key).toBeNull();
      expect(w.spirit, key).toBe(SPIRIT.max - cost);
      expect(w.chronicle.length, key).toBe(told + 1);
    }
  });

  it('mưa lành làm ẩm đất và dập lửa', () => {
    const w = worldAt(42, 7 * TICKS_PER_DAY);
    const i = inland(w).find((t) => w.tree[t] > 0.5)!;
    for (const j of w.terrain.land) w.moisture[j] = 0.1;
    ignite(w, i, 'forced');
    expect(use(w, 'rain', at(i))).toBeNull();
    run(w, 60);
    expect(w.moisture[i]).toBeGreaterThan(0.5);
    expect(w.burning.length).toBe(0);
  });

  it('gieo mầm làm cỏ dày lên', () => {
    const w = worldAt(42, 300);
    const i = inland(w).find((t) => w.tree[t] === 0 && w.grass[t] < 0.3)!;
    use(w, 'sow', at(i));
    expect(w.grass[i]).toBeGreaterThan(0.8);
  });

  it('chữa lành con sắp chết', () => {
    const w = worldAt(42, 300);
    const a = w.animals[0];
    a.energy = a.water = 0.01;
    expect(use(w, 'heal', { ...a, id: a.id })).toBeNull();
    expect([a.energy, a.water]).toEqual([1, 1]);
  });

  it('kết giới: bầy sói bỏ cuộc và không con nào bên trong bị săn', () => {
    const w = worldAt(42, 300);
    const wolf = forceActivity(w, 'packHunt');
    const hunt = w.hunts.find((h) => h.leader === wolf)!;
    const prey = w.animals.find((a) => a.id === hunt.prey)!;
    use(w, 'ward', prey);
    const [m] = w.miracles;
    step(w);
    expect(w.hunts.some((h) => h.prey === prey.id)).toBe(false);
    let hunted = 0;
    while (w.miracles.length) {
      const inside = new Set(w.animals.filter((a) => Math.hypot(a.x - m.x, a.y - m.y) < m.r - 1).map((a) => a.id));
      step(w);
      for (const [id, cause] of w.justDied) if (cause === 'hunted' && inside.has(id)) hunted++;
    }
    expect(hunted).toBe(0);
  });

  it('gọi đàn đưa loài đã tuyệt chủng trở lại, nhưng không gọi thêm loài đã đông', () => {
    for (const biome of ALL_BIOMES) {
      const w = createWorld(7, biome);
      const land = at(inland(w)[0]);
      for (const species of residents(biome)) {
        w.animals = w.animals.filter((a) => a.species !== species);
        w.extinct[species] = true;
        expect(use(w, 'call', { ...land, species }), `${biome} ${species}`).toBeNull();
        expect(w.extinct[species]).toBe(false);
        expect(w.animals.filter((a) => a.species === species).every((a) => !w.blocked[tileAt(a.x, a.y)] && w.kin.has(a.id))).toBe(true);
      }
      run(w, 100);
      for (let k = w.animals.filter((a) => a.species === 'fox').length; k < BIOMES[biome].start.fox * SPIRIT.crowded; k++) spawn(w, 'fox', land.x, land.y, 5);
      expect(use(w, 'call', { ...land, species: 'fox' })).toMatch(/đông/);
    }
  });

  it('sét chỉ bén lửa ở chỗ khô', () => {
    for (const [wet, lit] of [[0.9, false], [0.05, true]] as const) {
      const w = worldAt(42, 7 * TICKS_PER_DAY);
      w.burning = [];
      w.fire.fill(0);
      const i = inland(w).find((t) => w.tree[t] > 0.5)!;
      w.moisture[i] = wet;
      use(w, 'bolt', at(i));
      expect(w.fire[i] > 0).toBe(lit);
      expect(w.weather.bolt?.tick).toBe(w.tick);
    }
  });

  it('sao băng: chạm đất sau vài giây, giết con ở tâm, để lại tro', () => {
    const w = worldAt(42, 300);
    const i = inland(w)[0];
    const victim = spawn(w, 'deer', at(i).x, at(i).y, 10);
    use(w, 'meteor', at(i));
    run(w, SPIRIT.meteorTicks - 1);
    expect(w.justDied.size && w.justDied.get(victim.id)).not.toBe('meteor');
    victim.x = at(i).x;
    victim.y = at(i).y;
    step(w);
    expect(w.justDied.get(victim.id)).toBe('meteor');
    expect(w.kin.get(victim.id)?.cause).toBe('meteor');
    expect(w.ash[i]).toBeGreaterThan(0.9);
    expect(w.tree[i]).toBe(0);
    expect(w.miracles.length).toBe(0);
  });

  it('phép đang dở được lưu lại; bản lưu cũ có sẵn Linh Khí ban đầu', () => {
    const w = worldAt(42, 300);
    use(w, 'rain', at(inland(w)[0]));
    const again = unpack(structuredClone(pack(w)));
    run(w, 200);
    run(again, 200);
    expect(again).toEqual(w);
    const old: Partial<ReturnType<typeof pack>> = structuredClone(pack(w));
    delete old.spirit;
    delete old.miracles;
    for (const d of Object.values(old.deaths!)) delete (d as Partial<typeof d>).meteor;
    const opened = unpack(old as ReturnType<typeof pack>);
    expect(opened.spirit).toBe(SPIRIT.start);
    expect(opened.deaths.fox.meteor).toBe(0);
    run(opened, 50);
  });

  it('không quyền năng nào đắt hơn mức chứa được', () => {
    for (const { key } of POWERS) expect(powerOf(key).cost).toBeLessThanOrEqual(SPIRIT.max);
  });
});
