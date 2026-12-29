import { expect } from 'vitest';
import type { Biome } from '../src/sim/biomes';
import { TICKS_PER_DAY } from '../src/sim/config';
import { explain, type Explanation } from '../src/sim/explain';
import type { Species, World } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';

/** Chạy thế giới thật tới `from`, gây chuyện mỗi tick, rồi hỏi vì sao loài đó giảm */
export function staged(seed: number, biome: Biome, species: Species, from: number, days: number, each: (w: World, tick: number) => void): Explanation {
  const w = createWorld(seed, biome);
  while (w.tick < from * TICKS_PER_DAY) step(w);
  for (let k = 0; k < days * TICKS_PER_DAY; k++) {
    each(w, k);
    step(w);
  }
  const at = (day: number) => w.history.find((h) => h.day === day)!.counts[species];
  const x = explain({ kind: 'crash', species, from, to: from + days, before: at(from), after: at(from + days) }, w.history, w.books!.rows)!;
  expect(x.compared).toBe(true);
  return x;
}
export const daily = (k: number) => k % TICKS_PER_DAY === 0;
