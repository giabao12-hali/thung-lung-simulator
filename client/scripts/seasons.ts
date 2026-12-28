/**
 * Thống kê mỗi loài ở vùng nào, ăn gì và chết vì sao theo từng mùa: node seasons.js <seed> [số năm]
 */
import { seasonOf, dayOf } from '../src/sim/calendar';
import { DAYS_PER_YEAR, TICKS_PER_DAY } from '../src/sim/config';
import { ALL_ZONES } from '../src/sim/habits';
import { tileAt } from '../src/sim/terrain';
import { ALL_SPECIES, State } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';

declare const process: { argv: string[] };
const seed = Number(process.argv[2]);
const years = Number(process.argv[3] ?? 6);
const w = createWorld(seed);
const make = () => ({ n: 0, zones: ALL_ZONES.map(() => 0), foods: {} as Record<string, number>, died: {} as Record<string, number>, energy: 0 });
const table = ALL_SPECIES.map(() => [0, 1, 2, 3].map(make));
const land = ALL_ZONES.map((z) => w.terrain.land.filter((i) => w.terrain.zone[i] === z).length);
const kind = new Map<number, number>();

while (w.tick < years * DAYS_PER_YEAR * TICKS_PER_DAY) {
  for (const a of w.animals) kind.set(a.id, ALL_SPECIES.indexOf(a.species));
  step(w);
  const season = seasonOf(dayOf(w.tick));
  for (const [id, cause] of w.justDied) {
    const { died } = table[kind.get(id)!][season];
    died[cause] = (died[cause] ?? 0) + 1;
  }
  if (w.tick % 20) continue;
  for (const a of w.animals) {
    const t = table[ALL_SPECIES.indexOf(a.species)][season];
    t.n++;
    t.energy += a.energy;
    t.zones[w.terrain.zone[tileAt(a.x, a.y)]]++;
    if (a.state === State.Eat && a.food) t.foods[a.food] = (t.foods[a.food] ?? 0) + 1;
  }
}
const share = (v: number, n: number) => Math.round((100 * v) / Math.max(1, n));
console.log(`hạt giống ${seed}; ô đất ven hồ/đồng cỏ/rừng/núi: ${land.join('/')}`);
ALL_SPECIES.forEach((s, k) =>
  table[k].forEach((t, season) => {
    const eating = Object.values(t.foods).reduce((a, b) => a + b, 0);
    const foods = Object.entries(t.foods).map(([f, v]) => `${f} ${share(v, eating)}%`);
    const count = Math.round(t.n / ((years * 6 * TICKS_PER_DAY) / 20));
    console.log(
      `${s.padEnd(7)}${['xuân', 'hạ', 'thu', 'đông'][season].padEnd(5)} tb ${count} con, sức ${share(t.energy, t.n)}%, vùng ${t.zones.map((z) => share(z, t.n)).join('/')}, ăn ${foods.join(' ') || '-'}, chết ${JSON.stringify(t.died)}`,
    );
  }),
);
