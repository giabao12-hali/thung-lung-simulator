/**
 * Đo núi tuyết: số lượng từng loài theo mùa, chết vì gì, thỏ, cáo, dê đang làm gì, dê ở vùng nào.
 * Chạy: npx vite build --ssr scripts/alpine.ts --outDir <thư mục> rồi node alpine.js <số năm> <hạt giống>...
 */
import { residents } from '../src/sim/biomes';
import { dayOf, seasonOf } from '../src/sim/calendar';
import { DAYS_PER_YEAR, TICKS_PER_DAY } from '../src/sim/config';
import { onCliff } from '../src/sim/alpine';
import { tileAt } from '../src/sim/terrain';
import { State } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';
declare const process: { argv: string[] };

const [years, ...seeds] = process.argv.slice(2).map(Number);
const count = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
const list = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ');
for (const seed of seeds) {
  const w = createWorld(seed, 'snow');
  const died = new Map<string, number>();
  const doing = new Map<string, number>();
  const where = [0, 0, 0, 0].map(() => [0, 0, 0, 0]);
  let cliff = 0;
  let seen = 0;
  const bySeason = [0, 1, 2, 3].map(() => residents('snow').map(() => 0));
  while (w.tick < years * DAYS_PER_YEAR * TICKS_PER_DAY) {
    const before = new Map(w.animals.map((a) => [a.id, a.species]));
    step(w);
    for (const [id, cause] of w.justDied) count(died, `${before.get(id)} ${cause}`);
    if (w.tick % 20) continue;
    const s = seasonOf(dayOf(w.tick));
    for (const a of w.animals) {
      if (a.species !== 'goat') continue;
      where[s][w.terrain.zone[tileAt(a.x, a.y)]]++;
      cliff += onCliff(w, a) ? 1 : 0;
      seen++;
    }
    for (const a of w.animals) if (a.species === 'goat' || a.species === 'rabbit' || a.species === 'fox') count(doing, `${a.species}:${a.intent ?? State[a.state] ?? a.state}`);
  }
  const late = w.history.slice(DAYS_PER_YEAR);
  for (const h of late) residents('snow').forEach((x, k) => (bySeason[Math.floor((h.day % 24) / 6)][k] += h.counts[x] / (late.length / 4)));
  console.log(`${seed}: ${residents('snow').map((x) => {
    const n = late.map((h) => h.counts[x]);
    return `${x} ${Math.round((n.filter((v) => v > 0).length / n.length) * 100)}% ${Math.min(...n)}-${Math.round(n.reduce((a, b) => a + b, 0) / n.length)}-${Math.max(...n)}`;
  }).join(' | ')}`);
  console.log(`  theo mua ${bySeason.map((r) => r.map(Math.round).join('/')).join('  ')}`);
  console.log(`  chet: ${list(died)}`);
  console.log(`  de theo mua (bo, co, rung, suon): ${where.map((z) => z.map((n) => Math.round((n / (z.reduce((a, b) => a + b, 0) || 1)) * 100)).join('/')).join(' ')} | tren vach ${Math.round((cliff / (seen || 1)) * 100)}% | co ${late.at(-1)!.grass.toFixed(2)} | nhap dan ${w.chronicle.filter((e) => e.kind === 'migration').length}`);
  console.log(`  lam: ${list(doing)}`);
}
