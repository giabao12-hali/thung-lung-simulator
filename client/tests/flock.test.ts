import { describe, expect, it } from 'vitest';
import { createWorld, step } from '../src/sim/world';
import { DAYS_PER_YEAR, TICKS_PER_DAY } from '../src/sim/config';
import { dayOf, hourFraction, seasonOf } from '../src/sim/calendar';
import { countActivity, forceActivity } from '../src/sim/debug';
import { pack, unpack } from '../src/sim/save';
import { tileAt } from '../src/sim/terrain';
import type { Animal, Intent, World } from '../src/sim/types';

const of = (w: World, species: Animal['species']) => w.animals.filter((a) => a.species === species);

describe('thảo nguyên', () => {
  it('chỉ thảo nguyên có cừu, chó và lán; lán nào cũng về được', () => {
    for (const b of ['forest', 'marsh', 'snow'] as const) {
      const w = createWorld(7, b);
      expect(w.flock).toBeNull();
      expect(of(w, 'sheep').length + of(w, 'dog').length).toBe(0);
    }
    for (const seed of [1, 7, 42, 99, 2024, 31337]) {
      const w = createWorld(seed, 'steppe');
      expect(of(w, 'sheep')).toHaveLength(24);
      expect(of(w, 'dog')).toHaveLength(3);
      for (const a of [...of(w, 'sheep'), ...of(w, 'dog')]) {
        expect(w.blocked[tileAt(a.x, a.y)]).toBe(0);
        expect(w.flock!.toFold.next[tileAt(a.x, a.y)]).not.toBe(-1);
      }
    }
  });

  it('ngày ra đồng, đêm và mùa đông ở lán; chó có việc để làm', () => {
    const intents = new Set<Intent>();
    const away = { day: [] as number[], night: [] as number[], winter: [] as number[] };
    let drivenOff = 0;
    for (const seed of [2, 42]) {
      const w = createWorld(seed, 'steppe');
      let last = 0;
      while (w.tick < 3 * DAYS_PER_YEAR * TICKS_PER_DAY) {
        step(w);
        const f = w.flock!;
        if (f.repelled > last) drivenOff += f.repelled - last;
        last = f.repelled;
        if (w.tick % 20) continue;
        for (const a of w.animals) if ((a.species === 'sheep' || a.species === 'dog' || a.species === 'wolf') && a.intent) intents.add(a.intent);
        const hour = hourFraction(dayOf(w.tick));
        const sheep = of(w, 'sheep');
        const mean = sheep.reduce((n, a) => n + f.toFold.dist[tileAt(a.x, a.y)], 0) / sheep.length;
        if (seasonOf(dayOf(w.tick)) === 3) away.winter.push(mean);
        else if (hour > 0.45 && hour < 0.65) away.day.push(mean);
        else if (hour > 0.9 || hour < 0.15) away.night.push(mean);
      }
      expect(of(w, 'sheep').length).toBeGreaterThan(8);
      expect(of(w, 'dog').length).toBeGreaterThan(0);
    }
    const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
    expect(mean(away.day)).toBeGreaterThan(mean(away.night) * 1.3);
    expect(mean(away.winter)).toBeLessThan(5);
    expect(drivenOff).toBeGreaterThan(3);
    expect([...intents]).toEqual(expect.arrayContaining(['patrol', 'herd', 'intercept', 'bark', 'bunch', 'hay', 'trough', 'bowl', 'repelled', 'lure']));
  });

  it('Debug: tạo được cảnh sói rình đàn cừu', () => {
    const w = createWorld(7, 'steppe');
    while (w.tick < 300) step(w);
    const leader = forceActivity(w, 'sheepHunt');
    expect(leader).not.toBeNull();
    expect(countActivity(w, 'sheepHunt')).toBe(1);
    let met = false;
    for (let k = 0; k < 400 && !met; k++) {
      step(w);
      met = countActivity(w, 'bark') > 0 || countActivity(w, 'bunch') > 0;
    }
    expect(met).toBe(true);
    expect(forceActivity(w, 'dogBirth')).not.toBeNull();
  });

  it('bản lưu từ trước khi có cừu mở được, có thêm lán và đàn cừu', () => {
    const w = createWorld(42, 'steppe');
    while (w.tick < TICKS_PER_DAY * 2) step(w);
    const saved = structuredClone(pack(w)) as any;
    saved.animals = saved.animals.filter((a: Animal) => a.species !== 'sheep' && a.species !== 'dog');
    delete saved.flock;
    for (const r of [saved.deaths, saved.extinct, saved.saga.lineage, ...saved.history.map((h: any) => h.counts)]) for (const s of ['sheep', 'dog']) delete r[s];
    const opened = unpack(saved);
    expect(of(opened, 'sheep')).toHaveLength(24);
    expect(opened.history[0].counts.sheep).toBe(0);
    for (let k = 0; k < TICKS_PER_DAY * 2; k++) step(opened);
    expect(opened.history.at(-1)!.counts.sheep).toBeGreaterThan(15);
    expect(opened.saga.lineage.dog).toBe(0);
  });

  it('lưu rồi mở lại thì thảo nguyên chạy tiếp y hệt', () => {
    const a = createWorld(99, 'steppe');
    while (a.tick < TICKS_PER_DAY * 3.4) step(a);
    const b = unpack(structuredClone(pack(a)));
    for (let k = 0; k < TICKS_PER_DAY; k++) {
      step(a);
      step(b);
    }
    expect(b).toEqual(a);
  });
});
