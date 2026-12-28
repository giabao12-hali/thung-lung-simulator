import { expect, it } from 'vitest';
import { dayOf, seasonOf } from '../src/sim/calendar';
import { DAYS_PER_YEAR, TICKS_PER_DAY } from '../src/sim/config';
import { ALL_ZONES, Zone } from '../src/sim/habits';
import { tileAt } from '../src/sim/terrain';
import type { Species } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';

it('thung lũng nào cũng có đủ bốn vùng sống', () => {
  for (const seed of [1, 7, 42, 99, 2024]) {
    const { land, zone } = createWorld(seed).terrain;
    for (const z of ALL_ZONES) {
      expect(land.filter((i) => zone[i] === z).length / land.length).toBeGreaterThan(0.08);
    }
  }
});

it('động vật đổi vùng sống theo mùa', () => {
  const w = createWorld(42);
  const seen = new Map<string, number>();
  const add = (key: string) => seen.set(key, (seen.get(key) ?? 0) + 1);
  while (w.tick < 4 * DAYS_PER_YEAR * TICKS_PER_DAY) {
    step(w);
    if (w.tick % 20) continue;
    const season = seasonOf(dayOf(w.tick));
    for (const a of w.animals) {
      add(`${a.species}${season}`);
      add(`${a.species}${season}/${w.terrain.zone[tileAt(a.x, a.y)]}`);
    }
  }
  const share = (s: Species, season: number, z: Zone) =>
    (seen.get(`${s}${season}/${z}`) ?? 0) / seen.get(`${s}${season}`)!;
  const [spring, summer, autumn, winter] = [0, 1, 2, 3];
  expect(share('deer', summer, Zone.Highland)).toBeGreaterThan(share('deer', spring, Zone.Highland) * 3);
  expect(share('deer', winter, Zone.Forest)).toBeGreaterThan(share('deer', spring, Zone.Forest) * 2);
  expect(share('rabbit', winter, Zone.Forest)).toBeGreaterThan(share('rabbit', summer, Zone.Forest) * 1.5);
  expect(share('fox', autumn, Zone.Forest)).toBeGreaterThan(share('fox', spring, Zone.Forest) * 2);
}, 60_000);
