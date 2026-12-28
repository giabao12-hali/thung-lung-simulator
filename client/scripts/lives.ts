/** In biên niên sử và cuộc đời dài nhất của vài con: node lives.js <seed> <số năm> */
import { DAYS_PER_YEAR, TICKS_PER_DAY } from '../src/sim/config';
import { yearOf } from '../src/sim/calendar';
import { lifeStory } from '../src/sim/lineage';
import { createWorld, step } from '../src/sim/world';

declare const process: { argv: string[] };
const w = createWorld(Number(process.argv[2] ?? 42));
const end = Number(process.argv[3] ?? 6) * DAYS_PER_YEAR * TICKS_PER_DAY;
while (w.tick < end) step(w);
console.log(`hạt giống ${w.seed}: ${w.animals.length} con sống, ${w.kin.size} hồ sơ, ${w.nextId - 1} con từng sinh ra`);
for (const e of w.chronicle) if (e.kind !== 'weather') console.log(`  Năm ${yearOf(Math.max(0, e.day - 0.01))} [${e.kind}] ${e.text}`);
const rich = [...w.kin.values()].sort((a, b) => b.events.length - a.events.length);
for (const s of ['rabbit', 'fox', 'deer', 'wolf']) {
  const k = rich.find((x) => x.species === s);
  const l = k && lifeStory(w, k.id);
  if (!l) continue;
  console.log(`${s} ${l.name}, đời ${l.generation}, mẹ ${l.mother?.name}, cha ${l.father?.name}, ông bà ${l.grandparents.length}, anh em ${l.siblings.length}, con ${l.children.length}, hậu duệ ${l.descendants}, thoát ${l.escapes}, mồi ${l.kills}, đông ${l.winters}`);
  for (const e of l.events.slice(0, 9)) console.log(`    ${e.day.toFixed(1)} ${e.text}`);
}
