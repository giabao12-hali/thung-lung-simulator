/**
 * Đo đàn cừu ở thảo nguyên: số lượng từng loài, cừu chết vì gì, chó đuổi được sói mấy lần.
 * Chạy: npx vite build --ssr scripts/flock.ts --outDir <thư mục> rồi node flock.js <số năm> <hạt giống>...
 */
import { residents } from '../src/sim/biomes';
import { dayOf, daylight, seasonOf } from '../src/sim/calendar';
import { tileAt } from '../src/sim/terrain';
import { DAYS_PER_YEAR, TICKS_PER_DAY } from '../src/sim/config';
import { createWorld, step } from '../src/sim/world';
import type { Intent } from '../src/sim/types';
declare const process: { argv: string[] };

const [years, ...seeds] = process.argv.slice(2).map(Number);
const WATCH: Intent[] = ['bunch', 'herd', 'driven', 'intercept', 'bark', 'lure', 'repelled', 'hay', 'bowl', 'patrol'];
for (const seed of seeds) {
  const w = createWorld(seed, 'steppe');
  const seen = new Map<string, number>();
  let repelled = 0;
  let last = 0;
  let sheepHunts = 0;
  let hunts = 0;
  let known = new Set<object>();
  let minHay = 1;
  const where = Array.from({ length: 8 }, () => [0, 0, 0]);
  const died = new Map<string, number>();
  const doing: string[] = [];
  while (w.tick < years * DAYS_PER_YEAR * TICKS_PER_DAY) {
    const before = new Map(w.animals.filter((a) => a.species === 'sheep' || a.species === 'dog').map((a) => [a.id, a]));
    step(w);
    for (const [id, cause] of w.justDied) {
      const a = before.get(id);
      if (!a) continue;
      const key = `${a.species} ${cause} ${cause === 'hunger' ? 'mùa ' + seasonOf(dayOf(w.tick)) : ''}`;
      died.set(key, (died.get(key) ?? 0) + 1);
      if (a.species === 'dog' && cause === 'hunger') doing.push(`${a.intent}/${a.state} cách lán ${w.flock!.toFold.dist[tileAt(a.x, a.y)]} tuổi ${a.age.toFixed(0)} nước ${a.water.toFixed(2)}`);
    }
    const f = w.flock!;
    if (f.repelled > last) repelled += f.repelled - last;
    last = f.repelled;
    if (w.tick % 20 === 0) {
      const s = seasonOf(dayOf(w.tick));
      const sheep = w.animals.filter((a) => a.species === 'sheep');
      const far = sheep.reduce((n, a) => n + f.toFold.dist[tileAt(a.x, a.y)], 0) / Math.max(1, sheep.length);
      const k = daylight(dayOf(w.tick)) > 0.5 ? s : s + 4;
      where[k][0] += far;
      where[k][1]++;
      where[k][2] += f.out ? 1 : 0;
    }
    minHay = Math.min(minHay, f.hay);
    for (const h of w.hunts) if (!known.has(h)) {
      hunts++;
      if (w.kin.get(h.prey)?.species === 'sheep') sheepHunts++;
    }
    known = new Set(w.hunts);
    if (w.tick % 10 === 0) for (const a of w.animals) if (a.intent) seen.set(a.intent, (seen.get(a.intent) ?? 0) + 1);
  }
  const late = w.history.slice(DAYS_PER_YEAR);
  const stats = residents('steppe').map((x) => {
    const n = late.map((s) => s.counts[x]);
    return `${x} ${Math.round((n.filter((v) => v > 0).length / n.length) * 100)}% ${Math.min(...n)}-${Math.round(n.reduce((a, b) => a + b, 0) / n.length)}-${Math.max(...n)}`;
  });
  console.log(`${seed}: ${stats.join(' | ')}`);
  console.log(`  chet: ${[...died].map(([k, n]) => `${k} ${n}`).join(', ')} | ${doing.join('; ')} | san ${hunts}, nham cuu ${sheepHunts}, duoi soi ${repelled}, co kho thap nhat ${minHay.toFixed(2)}`);
  console.log(`  ${WATCH.map((i) => `${i} ${seen.get(i) ?? 0}`).join(', ')} | nhap dan ${w.chronicle.filter((e) => e.text.startsWith('Lán nhận')).length}`);
  console.log(`  cach lan (o/% ngoai dong) ngay ${where.slice(0, 4).map(([d, n, o]) => `${(d / n).toFixed(1)}/${Math.round((o / n) * 100)}`).join(' ')} dem ${where.slice(4).map(([d, n]) => (d / n).toFixed(1)).join(' ')}`);
}
