/**
 * Đo vòng nước và sương.
 * Chạy: npx vite build --ssr scripts/water.ts --outDir <thư mục> rồi node water.js <số năm> <hạt giống>...
 * In theo mùa: mực sông và hồ (thấp nhất, trung bình, cao nhất), phần thời gian nước lớn, số buổi sương;
 * sông đạt đỉnh sau mưa bao lâu, hồ sau sông bao lâu; và số con trung bình của từng loài.
 */
import { ALL_BIOMES, residents } from '../src/sim/biomes';
import { dayOf, seasonOf, SEASON_NAMES } from '../src/sim/calendar';
import { DAYS_PER_YEAR, TICKS_PER_DAY } from '../src/sim/config';
import { createWorld, step } from '../src/sim/world';

declare const process: { argv: string[] };
const [, , years, ...seeds] = process.argv;
for (const biome of ALL_BIOMES) {
  for (const seed of seeds) {
    const w = createWorld(Number(seed), biome);
    const by = SEASON_NAMES.map(() => ({ n: 0, river: [9, 0, -9], lake: [9, 0, -9], flood: 0, fogs: 0, foggy: 0 }));
    const lags: number[][] = [[], []];
    let rainPeak = [0, 0], riverPeak = [0, 0], lakePeak = [0, 0];
    let foggy = false;
    while (w.tick < Number(years) * DAYS_PER_YEAR * TICKS_PER_DAY) {
      step(w);
      const now = w.weather;
      const s = by[seasonOf(dayOf(w.tick))];
      s.n++;
      for (const k of ['river', 'lake'] as const) {
        s[k][0] = Math.min(s[k][0], now[k]);
        s[k][1] += now[k];
        s[k][2] = Math.max(s[k][2], now[k]);
      }
      if (now.flood) s.flood++;
      if (now.fog > 0.3) s.foggy++;
      if (now.fog > 0.5 && !foggy) (s.fogs++, (foggy = true));
      if (now.fog < 0.1) foggy = false;
      // Từng trận mưa: từ lúc bắt đầu mưa tới khi trời đã tạnh trọn một ngày.
      if (now.rain > 0.2 && !rainPeak[0]) rainPeak = [w.tick, w.tick], (riverPeak = [0, -9]), (lakePeak = [0, -9]);
      if (rainPeak[0]) {
        if (now.rain > 0.2) rainPeak[1] = w.tick;
        if (now.river > riverPeak[1]) riverPeak = [w.tick, now.river];
        if (now.lake > lakePeak[1]) lakePeak = [w.tick, now.lake];
        if (w.tick - rainPeak[1] > TICKS_PER_DAY * 1.5) {
          lags[0].push((riverPeak[0] - rainPeak[0]) / TICKS_PER_DAY);
          lags[1].push((lakePeak[0] - riverPeak[0]) / TICKS_PER_DAY);
          rainPeak = [0, 0];
        }
      }
    }
    const mean = (a: number[]) => a.reduce((n, v) => n + v, 0) / (a.length || 1);
    const pop = residents(biome).map((x) => `${x} ${mean(w.history.map((h) => h.counts[x])).toFixed(0)} (có ${Math.round(mean(w.history.map((h) => (h.counts[x] ? 100 : 0))))}%)`);
    console.log(
      [
        `${biome} ${seed}: sông đỉnh sau khi bắt đầu mưa ${(mean(lags[0]) * 24).toFixed(0)} giờ, hồ sau sông ${(mean(lags[1]) * 24).toFixed(0)} giờ | ${pop.join(', ')}`,
        ...by.map((s, i) => {
          const r = (v: number[]) => `${v[0].toFixed(2)}/${(v[1] / s.n).toFixed(2)}/${v[2].toFixed(2)}`;
          return `  ${SEASON_NAMES[i]}: sông ${r(s.river)} hồ ${r(s.lake)} nước lớn ${Math.round((s.flood / s.n) * 100)}% sương ${(s.fogs / Number(years)).toFixed(1)} buổi/mùa (${Math.round((s.foggy / s.n) * 100)}% thời gian)`;
        }),
      ].join('\n'),
    );
  }
}
