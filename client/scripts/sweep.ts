/**
 * Dò tham số cân bằng: node sweep.js '<json ghi đè>' <seed>...
 * Ví dụ: '{"HUNT":{"wolf":{"preyPerHunter":5}},"SPECIES":{"deer":{"crowdLimit":7}}}' 1 7 42
 * Mỗi loài in: % thời gian có mặt / số lượng trung bình 6 năm cuối, theo từng hạt giống,
 * kèm số thỏ lúc đông nhất và thời gian tính mỗi tick.
 */
import { ALARM, CLIMATE, DAYS_PER_YEAR, FIRE, FOOD, GRAZE, HUNT, ICE, RIVER, SPECIES, STALK, STRIKE, TICKS_PER_DAY, VEG, WEATHER, ZONES } from '../src/sim/config';
import { residents } from '../src/sim/biomes';
import { createWorld, step } from '../src/sim/world';

declare const process: { argv: string[] };
const [, , json, ...seeds] = process.argv;

type Tree = { [key: string]: Tree | unknown };
const merge = (into: Tree, from: Tree) => {
  for (const [k, v] of Object.entries(from)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) merge(into[k] as Tree, v as Tree);
    else into[k] = v;
  }
};
merge({ HUNT, SPECIES, GRAZE, FOOD, ZONES, STALK, ALARM, STRIKE, VEG, WEATHER, FIRE, CLIMATE, ICE, RIVER } as unknown as Tree, JSON.parse(json));

let passed = 0;
const cells = seeds.map((seed) => {
  const w = createWorld(Number(seed));
  const t0 = performance.now();
  while (w.tick < 12 * DAYS_PER_YEAR * TICKS_PER_DAY) step(w);
  const late = w.history.slice(-DAYS_PER_YEAR * 6);
  const present = residents('forest').map((x) => w.history.filter((s) => s.counts[x] > 0).length / w.history.length);
  if (present.every((p) => p > 0.8)) passed++;
  const stats = residents('forest').map(
    (x, k) => `${Math.round(present[k] * 100)}/${Math.round(late.reduce((n, s) => n + s.counts[x], 0) / late.length)}`,
  );
  const peak = Math.max(...w.history.map((s) => s.counts.rabbit));
  const ms = (performance.now() - t0) / w.tick;
  return `${stats.join(' ')} cây${Math.round(late.at(-1)!.trees * 100)} đỉnh${peak} ${ms.toFixed(2)}ms`;
});
console.log(`${passed}/${seeds.length} ${json}\n   ${cells.join(' | ')}`);
