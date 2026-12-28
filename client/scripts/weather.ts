/**
 * Đo thời tiết và cháy: node weather.js <số năm> <seed>...
 * In phần thời gian của mỗi kiểu trời theo mùa, độ ẩm trung bình từng vùng theo mùa,
 * số đợt hạn, các đám cháy (số ô), số con chết cháy, và phần đất có cỏ / có cây lúc cuối.
 */
import { dayOf, seasonOf, SEASON_NAMES } from '../src/sim/calendar';
import { DAYS_PER_YEAR, TICKS_PER_DAY } from '../src/sim/config';
import { ALL_ZONES } from '../src/sim/habits';
import { createWorld, step } from '../src/sim/world';

declare const process: { argv: string[] };
const [, , years, ...seeds] = process.argv;
for (const seed of seeds) {
  const w = createWorld(Number(seed));
  const sky = SEASON_NAMES.map(() => new Map<string, number>());
  const wet = SEASON_NAMES.map(() => ALL_ZONES.map(() => [0, 0]));
  const fires: number[] = [];
  let droughts = 0;
  let burntAnimals = 0;
  let was = 'clear';
  let burning = false;
  let intents = 0;
  const why = new Map<string, number>();
  const winter = new Map<string, number>();
  const temps = SEASON_NAMES.map(() => ({ sum: 0, n: 0, min: 99, max: -99, humid: 0, ice: 0, risk: 0 }));
  const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
  let since = -1;
  while (w.tick < Number(years) * DAYS_PER_YEAR * TICKS_PER_DAY) {
    step(w);
    const s = seasonOf(dayOf(w.tick));
    const { kind } = w.weather;
    sky[s].set(kind, (sky[s].get(kind) ?? 0) + 1);
    const t = temps[s];
    t.sum += w.weather.temp;
    t.n++;
    t.min = Math.min(t.min, w.weather.temp);
    t.max = Math.max(t.max, w.weather.temp);
    t.humid += w.weather.humid;
    t.risk += w.weather.risk;
    t.ice = Math.max(t.ice, w.blocked.reduce((n, v) => n - v, 0) / w.terrain.water.reduce((n, v) => n + v, 0) + 1);
    if (w.weather.since !== since && kind !== 'clear') bump(why, `${kind}:${w.weather.cause}`);
    since = w.weather.since;
    if (kind === 'drought' && was !== kind) droughts++;
    was = kind;
    if (burning && !w.burning.length) fires.push(w.blaze.burnt), bump(why, `cháy:${w.blaze.cause}`);
    burning = w.burning.length > 0;
    for (const cause of w.justDied.values()) {
      if (cause === 'fire') burntAnimals++;
      if (cause === 'ice' || cause === 'thirst') bump(winter, `chết ${cause}`);
    }
    if (w.tick % 100) continue;
    for (const a of w.animals) {
      if (['openwater', 'breakice', 'snow', 'crossice', 'thinice', 'warm', 'huddle'].includes(a.intent ?? '')) bump(winter, `${a.species} ${a.intent}`);
    }
    intents += w.animals.filter((a) => a.intent === 'shelter' || a.intent === 'waterhole').length;
    for (const i of w.terrain.land) {
      const c = wet[s][w.terrain.zone[i]];
      c[0] += w.moisture[i];
      c[1]++;
    }
  }
  const last = w.history.at(-1)!;
  console.log(
    [
      `hạt giống ${seed}: ${droughts} đợt hạn, ${fires.length} đám cháy [${fires.join(' ')}], ${burntAnimals} con chết cháy, trú/tìm nước ${intents}, cỏ ${Math.round(last.grass * 100)}% cây ${Math.round(last.trees * 100)}%`,
      ...SEASON_NAMES.map((name, s) => {
        const all = [...sky[s].values()].reduce((n, v) => n + v, 0);
        const kinds = [...sky[s]].map(([k, n]) => `${k} ${Math.round((n / all) * 100)}%`).join(' ');
        const t = temps[s];
        const air = `${(t.sum / t.n).toFixed(0)}° (${t.min.toFixed(0)}..${t.max.toFixed(0)}) khí ẩm ${(t.humid / t.n).toFixed(2)} nguy cơ ${(t.risk / t.n).toFixed(2)} băng đi được ${Math.round(t.ice * 100)}%`;
        return `  ${name}: ${air} | ${kinds} | ẩm ${wet[s].map(([sum, n]) => (sum / n).toFixed(2)).join(' ')}`;
      }),
      `  vì sao: ${[...why].map(([k, n]) => `${k} ${n}`).join(', ')}`,
      `  mùa đông: ${[...winter].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')}`,
    ].join('\n'),
  );
}
