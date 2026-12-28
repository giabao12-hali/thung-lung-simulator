import { describe, expect, it } from 'vitest';
import { dayOf, seasonOf } from '../src/sim/calendar';
import { DAYS_PER_SEASON, DAYS_PER_YEAR, TICKS_PER_DAY } from '../src/sim/config';
import { forceFire } from '../src/sim/fire';
import { Zone } from '../src/sim/habits';
import { tileAt } from '../src/sim/terrain';
import type { Sky, World } from '../src/sim/types';
import { possible, setWeather } from '../src/sim/weather';
import { createWorld, step } from '../src/sim/world';
import { worldAt } from './worlds';

const run = (w: World, ticks: number, each?: () => void) => {
  for (let k = 0; k < ticks; k++) {
    step(w);
    each?.();
  }
};
const at = (seed: number, day: number) => worldAt(seed, day * TICKS_PER_DAY);
/** Giữ nguyên một kiểu trời trong nhiều ngày */
const hold = (w: World, kind: Sky, days: number, each?: () => void) => {
  setWeather(w, kind);
  w.weather.until = Infinity;
  run(w, days * TICKS_PER_DAY, each);
};
const moisture = (w: World, zone: Zone) => {
  const tiles = w.terrain.land.filter((i) => w.terrain.zone[i] === zone);
  return tiles.reduce((n, i) => n + w.moisture[i], 0) / tiles.length;
};

describe('thời tiết', () => {
  it('chỉ có kiểu trời hợp mùa, và có đủ mọi kiểu', () => {
    const seen = new Set<Sky>();
    const w = createWorld(7);
    run(w, 4 * DAYS_PER_YEAR * TICKS_PER_DAY, () => {
      expect(possible(w.weather.kind, seasonOf(dayOf(w.tick)))).toBe(true);
      seen.add(w.weather.kind);
    });
    expect(seen.size).toBe(5);
  }, 60_000);

  it('hạn làm khô đất, nhưng ven hồ đỡ hơn đồng cỏ; mưa thì làm ẩm lại', () => {
    const dry = at(42, DAYS_PER_SEASON);
    const wet = at(42, DAYS_PER_SEASON);
    const before = [moisture(dry, Zone.Shore), moisture(dry, Zone.Meadow)];
    hold(dry, 'drought', 3);
    hold(wet, 'rain', 1);
    const lost = [before[0] - moisture(dry, Zone.Shore), before[1] - moisture(dry, Zone.Meadow)];
    expect(lost[1]).toBeGreaterThan(0.12);
    expect(lost[1]).toBeGreaterThan(lost[0] * 1.5);
    expect(dry.weather.lake).toBeLessThan(-0.5);
    expect(moisture(wet, Zone.Meadow)).toBeGreaterThan(before[1]);
  }, 20_000);

  it('bão thì thú trú; hạn thì tìm về nước', () => {
    const seen = (kind: Sky, days: number, intent: string) => {
      const species = new Set<string>();
      const w = at(42, DAYS_PER_SEASON + 1);
      hold(w, kind, days, () => w.animals.forEach((a) => a.intent === intent && species.add(a.species)));
      return [...species];
    };
    expect(seen('storm', 0.5, 'shelter')).toEqual(expect.arrayContaining(['rabbit', 'deer']));
    expect(seen('drought', 2, 'waterhole')).toContain('deer');
  });
});

describe('cháy rừng', () => {
  it('lan ra, để lại tro, tự tắt, cỏ mọc lại và thú chạy thoát', () => {
    for (const seed of [42, 7]) {
      const w = at(seed, DAYS_PER_SEASON + 1);
      setWeather(w, 'clear');
      const first = forceFire(w)!;
      expect(w.terrain.zone[first]).toBe(Zone.Forest);
      let fled = 0;
      let died = 0;
      const burnt = new Set<number>();
      let ticks = 0;
      while (w.burning.length && ticks++ < 5 * TICKS_PER_DAY) {
        step(w);
        for (const i of w.burning) burnt.add(i);
        fled += w.animals.filter((a) => a.intent === 'fire').length;
        for (const cause of w.justDied.values()) if (cause === 'fire') died++;
      }
      expect(w.burning.length).toBe(0);
      expect(burnt.size).toBeGreaterThan(30);
      expect(burnt.size).toBeLessThan(1200);
      expect(fled).toBeGreaterThan(0);
      expect(died).toBeLessThan(w.animals.length * 0.1);
      const cover = () => [...burnt].reduce((n, i) => n + w.grass[i], 0) / burnt.size;
      expect([...burnt].some((i) => w.ash[i] > 0.3)).toBe(true);
      const after = cover();
      hold(w, 'rain', 3);
      expect(cover()).toBeGreaterThan(after * 1.5);
    }
  }, 30_000);

  it('mưa dập lửa, và mùa đông không cháy', () => {
    const burnt = (kind: Sky) => {
      const w = at(42, DAYS_PER_SEASON + 1);
      hold(w, kind, 0.4);
      forceFire(w);
      if (kind === 'storm') w.weather.rain = 1;
      run(w, 2 * TICKS_PER_DAY);
      return w.blaze.burnt;
    };
    expect(burnt('storm')).toBeLessThan(burnt('clear') / 4);
    expect(forceFire(at(42, 3 * DAYS_PER_SEASON + 1))).toBeNull();
  }, 20_000);

  it('không có lửa trên mặt nước', () => {
    const w = at(1, DAYS_PER_SEASON);
    forceFire(w);
    run(w, TICKS_PER_DAY, () => {
      for (const i of w.burning) expect(w.terrain.water[i]).toBe(0);
      for (const a of w.animals) expect(w.terrain.water[tileAt(a.x, a.y)]).toBe(0);
    });
  });
});
