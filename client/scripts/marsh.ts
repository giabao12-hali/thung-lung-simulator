/**
 * Đo đầm lầy: số lượng từng loài, chết vì gì, bùn rộng bao nhiêu, các loài riêng của đầm đang làm gì.
 * Chạy: npx vite build --ssr scripts/marsh.ts --outDir <thư mục> rồi node marsh.js <số năm> <hạt giống>...
 */
import { residents } from '../src/sim/biomes';
import { dayOf, seasonOf } from '../src/sim/calendar';
import { DAYS_PER_YEAR, TICKS_PER_DAY } from '../src/sim/config';
import { State } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';
declare const process: { argv: string[] };

const [years, ...seeds] = process.argv.slice(2).map(Number);
const count = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
const list = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ');
for (const seed of seeds) {
  const w = createWorld(seed, 'marsh');
  const died = new Map<string, number>();
  const doing = new Map<string, number>();
  const mud = [0, 0, 0, 0].map(() => [0, 0]);
  const bySeason = [0, 1, 2, 3].map(() => residents('marsh').map(() => 0));
  while (w.tick < years * DAYS_PER_YEAR * TICKS_PER_DAY) {
    const before = new Map(w.animals.map((a) => [a.id, a.species]));
    step(w);
    for (const [id, cause] of w.justDied) count(died, `${before.get(id)} ${cause}`);
    if (w.tick % 20) continue;
    const s = seasonOf(dayOf(w.tick));
    mud[s][0] += w.terrain.land.filter((i) => w.marsh!.mud[i] > 0.4).length / w.terrain.land.length;
    mud[s][1]++;
    for (const a of w.animals) if (a.species === 'frog' || a.species === 'heron' || a.species === 'buffalo') count(doing, `${a.species}:${a.intent ?? State[a.state] ?? a.state}`);
  }
  const late = w.history.slice(DAYS_PER_YEAR);
  for (const h of late) residents('marsh').forEach((x, k) => (bySeason[Math.floor((h.day % 24) / 6)][k] += h.counts[x] / (late.length / 4)));
  console.log(`${seed}: ${residents('marsh').map((x) => {
    const n = late.map((h) => h.counts[x]);
    return `${x} ${Math.round((n.filter((v) => v > 0).length / n.length) * 100)}% ${Math.min(...n)}-${Math.round(n.reduce((a, b) => a + b, 0) / n.length)}-${Math.max(...n)}`;
  }).join(' | ')}`);
  console.log(`  chet: ${list(died)}`);
  console.log(`  bun ${mud.map(([a, n]) => `${Math.round((a / n) * 100)}%`).join(' ')} | co ${late.at(-1)!.grass.toFixed(2)} | nhap dan ${w.chronicle.filter((e) => e.kind === 'migration').length}`);
  console.log(`  lam: ${list(doing)}`);
}
