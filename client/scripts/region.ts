/**
 * Đo khí hậu bốn bản đồ.
 * Chạy: npx vite build --ssr scripts/region.ts --outDir <thư mục> rồi node region.js <số năm> <hạt giống>... [--sky]
 * In theo mùa: phần thời gian của mỗi kiểu trời và số đợt mỗi mùa, nhiệt độ, độ ẩm đất; số con trung bình từng loài.
 * --sky: bỏ qua con vật và cháy, chỉ chạy thời tiết và cây cỏ cho nhanh.
 */
import { ALL_BIOMES, residents } from '../src/sim/biomes';
import { dayOf, seasonOf, SEASON_NAMES } from '../src/sim/calendar';
import { DAYS_PER_YEAR, TICKS_PER_DAY } from '../src/sim/config';
import { updateIce } from '../src/sim/ice';
import { updateVegetation } from '../src/sim/vegetation';
import { updateWater } from '../src/sim/water';
import { updateWeather } from '../src/sim/weather';
import { createWorld, step } from '../src/sim/world';

declare const process: { argv: string[] };
const args = process.argv.slice(2);
const only = args.includes('--sky');
const [years, ...seeds] = args.filter((a) => a !== '--sky').map(Number);
const KINDS = ['clear', 'rain', 'storm', 'drought', 'snow'] as const;
const mean = (a: number[]) => a.reduce((n, v) => n + v, 0) / (a.length || 1);

for (const biome of ALL_BIOMES) {
  const by = SEASON_NAMES.map(() => ({ n: 0, share: KINDS.map(() => 0), spells: KINDS.map(() => 0), temp: 0, soil: 0, wind: 0 }));
  const pops: string[] = [];
  for (const seed of seeds) {
    const w = createWorld(seed, biome);
    let was = '';
    while (w.tick < years * DAYS_PER_YEAR * TICKS_PER_DAY) {
      if (only) {
        w.tick++;
        updateWeather(w);
        updateWater(w);
        updateIce(w);
        updateVegetation(w);
        w.burning = [];
        w.fire.fill(0);
        w.embers = [];
      } else step(w);
      const s = by[seasonOf(dayOf(w.tick))];
      const k = KINDS.indexOf(w.weather.kind);
      s.n++;
      s.share[k]++;
      if (was !== w.weather.kind) s.spells[k]++;
      was = w.weather.kind;
      s.temp += w.weather.temp;
      s.soil += w.weather.soil;
      s.wind += w.weather.wind;
    }
    if (!only) pops.push(`  ${seed}: ${residents(biome).map((x) => `${x} ${mean(w.history.map((h) => h.counts[x])).toFixed(0)} (${Math.round(mean(w.history.map((h) => (h.counts[x] ? 100 : 0))))}%)`).join(', ')}`);
  }
  console.log(
    [
      biome,
      ...by.map((s, i) => `  ${SEASON_NAMES[i]}: ${KINDS.map((k, j) => `${k} ${((s.share[j] / s.n) * 100).toFixed(1)}% (${(s.spells[j] / years / seeds.length).toFixed(1)})`).join(' ')} | ${(s.temp / s.n).toFixed(1)}° ẩm ${(s.soil / s.n).toFixed(2)} gió ${(s.wind / s.n).toFixed(2)}`),
      ...pops,
    ].join('\n'),
  );
}
