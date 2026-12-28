import { describe, expect, it } from 'vitest';
import { Index, footing } from '../src/sim/body';
import { dayOf, seasonOf } from '../src/sim/calendar';
import { DAYS_PER_YEAR, MARSH, TICKS_PER_DAY } from '../src/sim/config';
import { countActivity, forceActivity } from '../src/sim/debug';
import { judgeBuffalo } from '../src/sim/hunters';
import { pack, unpack, type SavedWorld } from '../src/sim/save';
import { tileAt } from '../src/sim/terrain';
import type { Animal, Intent, World } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';

const seen = (animals: Animal[]) => {
  const index = new Index();
  index.rebuild(animals);
  return index;
};
const of = (w: World, species: Animal['species']) => w.animals.filter((a) => a.species === species);

describe('đầm lầy', () => {
  it('chỉ đầm lầy có bùn, ếch, diệc, trâu', () => {
    for (const b of ['forest', 'steppe', 'snow'] as const) {
      const w = createWorld(7, b);
      expect(w.marsh).toBeNull();
      expect(of(w, 'frog').length + of(w, 'heron').length + of(w, 'buffalo').length).toBe(0);
    }
    for (const seed of [1, 7, 42, 99, 2024, 31337]) {
      const w = createWorld(seed, 'marsh');
      expect(of(w, 'frog')).toHaveLength(70);
      expect(of(w, 'heron')).toHaveLength(7);
      expect(of(w, 'buffalo')).toHaveLength(14);
      for (const a of w.animals) expect(w.blocked[tileAt(a.x, a.y)]).toBe(0);
    }
  });

  it('bùn làm chậm sói, hươu; trâu gần như không sao, ếch và diệc thì không', () => {
    const w = createWorld(7, 'marsh');
    const { land } = w.terrain;
    const deep = land.reduce((a, b) => (w.marsh!.mud[b] > w.marsh!.mud[a] ? b : a));
    expect(w.marsh!.mud[deep]).toBeGreaterThan(0.6);
    const pace = (species: Animal['species']) => {
      const a = of(w, species)[0];
      a.x = (deep % 96) + 0.5;
      a.y = Math.floor(deep / 96) + 0.5;
      return footing(w, a);
    };
    expect(pace('wolf')).toBeLessThan(0.75);
    expect(pace('deer')).toBeLessThan(0.75);
    expect(pace('buffalo')).toBeGreaterThan(0.88);
    expect(pace('frog')).toBe(1);
    expect(pace('heron')).toBe(1);
  });

  it('sói chê trâu khỏe trong đàn, chỉ nhắm con non lạc', () => {
    const w = createWorld(7, 'marsh');
    const [a, ...rest] = of(w, 'buffalo');
    a.age = 40;
    a.energy = 1;
    const herd = judgeBuffalo(a, seen([a, ...rest]), 3).score;
    a.age = 2;
    const calf = judgeBuffalo(a, seen([a]), 3).score;
    expect(calf).toBeGreaterThan(herd + 0.8);
  });

  it('mỗi loài sống đúng nếp của mình qua hai năm', () => {
    const intents = new Set<Intent>();
    const mud = [0, 0, 0, 0];
    let winterFrogs = 0;
    let asleep = 0;
    let flewOverWater = false;
    const w = createWorld(42, 'marsh');
    while (w.tick < 2 * DAYS_PER_YEAR * TICKS_PER_DAY) {
      step(w);
      if (w.tick % 10) continue;
      const season = seasonOf(dayOf(w.tick));
      for (const i of w.terrain.land) mud[season] += w.marsh!.mud[i];
      for (const a of w.animals) {
        const tile = tileAt(a.x, a.y);
        if (a.species === 'heron' && w.terrain.water[tile] && !w.marsh!.shallow[tile]) flewOverWater = true;
        if (a.species !== 'frog' && a.species !== 'heron' && a.species !== 'buffalo') continue;
        if (a.intent) intents.add(a.intent);
        if (a.species === 'frog' && w.weather.temp < MARSH.sleepBelow - 1) {
          winterFrogs++;
          if (a.intent === 'hibernate') asleep++;
        }
      }
    }
    // Sói có tìm tới đàn trâu hay không là tùy thế giới, nên xem thêm hai thế giới nữa.
    for (const seed of [7, 1]) {
      const other = createWorld(seed, 'marsh');
      while (other.tick < 2 * DAYS_PER_YEAR * TICKS_PER_DAY) {
        step(other);
        if (other.tick % 10 === 0) for (const b of of(other, 'buffalo')) if (b.intent) intents.add(b.intent);
      }
    }
    expect([...intents]).toEqual(expect.arrayContaining(['dive', 'croak', 'hibernate', 'fly', 'takeoff', 'roost', 'stand', 'wadestalk', 'charge', 'ring', 'inside', 'wallow']));
    expect(asleep / winterFrogs).toBeGreaterThan(0.85);
    expect(mud[3]).toBeLessThan(mud[0] * 0.7);
    expect(flewOverWater).toBe(true);
    for (const s of ['frog', 'heron', 'buffalo'] as const) expect(of(w, s).length).toBeGreaterThan(3);
  }, 180_000);

  it('Debug: sói vây đàn trâu, và ép được ba loài sinh con', () => {
    const w = createWorld(7, 'marsh');
    while (w.tick < 300) step(w);
    expect(forceActivity(w, 'buffaloHunt')).not.toBeNull();
    expect(countActivity(w, 'buffaloHunt')).toBe(1);
    for (const k of ['frogBirth', 'heronBirth', 'buffaloBirth'] as const) expect(forceActivity(w, k)).not.toBeNull();
  });

  it('lưu rồi mở lại vẫn chạy y hệt; bản lưu cũ được thêm loài mới', () => {
    const w = createWorld(7, 'marsh');
    while (w.tick < 700) step(w);
    const back = unpack(structuredClone(pack(w)));
    for (let k = 0; k < 500; k++) {
      step(w);
      step(back);
    }
    expect(back.animals).toEqual(w.animals);

    const old = structuredClone(pack(createWorld(7, 'marsh'))) as unknown as Record<string, unknown> & SavedWorld;
    delete (old as Record<string, unknown>).marsh;
    old.animals = old.animals.filter((a) => !['frog', 'heron', 'buffalo'].includes(a.species));
    const up = unpack(old);
    expect(of(up, 'frog')).toHaveLength(70);
    expect(of(up, 'buffalo')).toHaveLength(14);
    expect(new Set(up.animals.map((a) => a.id)).size).toBe(up.animals.length);
    for (let k = 0; k < 300; k++) step(up);
  }, 30_000);
});
