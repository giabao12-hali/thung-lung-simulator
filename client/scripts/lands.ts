/**
 * So các bản đồ: node lands.js <số năm> <bản đồ> <seed>...
 * In địa hình, rồi mỗi loài: % thời gian có mặt / số trung bình nửa sau.
 */
import { BIOMES, type Biome } from '../src/sim/biomes';
import { TICKS_PER_DAY, DAYS_PER_YEAR, TILES } from '../src/sim/config';
import { residents } from '../src/sim/biomes';
import { createWorld, step } from '../src/sim/world';

declare const process: { argv: string[] };
const [, , years, biome, ...seeds] = process.argv;
const pct = (v: number) => `${Math.round(v * 100)}%`;
for (const seed of seeds) {
  const w = createWorld(Number(seed), biome as Biome);
  const { land, zone, fords, river } = w.terrain;
  const zones = BIOMES[w.biome].zones.map((_, z) => pct(land.filter((i) => zone[i] === z).length / land.length));
  const t0 = performance.now();
  while (w.tick < Number(years) * DAYS_PER_YEAR * TICKS_PER_DAY) step(w);
  const ms = (performance.now() - t0) / w.tick;
  const late = w.history.slice(w.history.length >> 1);
  const stats = residents(biome).map((x) => `${x} ${pct(w.history.filter((s) => s.counts[x] > 0).length / w.history.length)}/${Math.round(late.reduce((n, s) => n + s.counts[x], 0) / late.length)}`);
  const last = w.history.at(-1)!;
  const g = late.reduce((n, s) => n + s.grass, 0) / late.length;
  console.log(`${biome} ${seed}: đất ${pct(land.length / TILES)} vùng ${zones.join(' ')} sông ${river.filter((r) => r).length} chỗ cạn ${fords.length} | ${stats.join(', ')} | cỏ ${pct(g)} cây ${pct(last.trees)} thỏ đỉnh ${Math.max(...w.history.map((s) => s.counts.rabbit))} ${ms.toFixed(2)}ms`);
}
