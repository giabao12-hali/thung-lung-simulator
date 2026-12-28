/**
 * Đo chiến thuật: node hunts.js <seed>... (6 năm mỗi hạt giống)
 * - Con bị bắt gồm bao nhiêu % non, già, yếu so với tỷ lệ đó trong cả quần thể: thú săn có biết chọn không?
 * - Tỷ lệ thành công của các cuộc săn, độ lớn bầy, số lần mỗi ý định xuất hiện.
 */
import { DAYS_PER_YEAR, SPECIES, TICKS_PER_DAY } from '../src/sim/config';
import { packOf } from '../src/sim/hunters';
import { State, type Animal, type Hunt } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';

declare const process: { argv: string[] };
const kind = (a: Animal) =>
  a.age < SPECIES[a.species].adultAge ? 'non' : a.energy < 0.35 ? 'yếu' : a.age > a.maxAge * 0.8 ? 'già' : 'khỏe';
const share = (m: Map<string, number>) => {
  const all = [...m.values()].reduce((n, v) => n + v, 0) || 1;
  return ['non', 'yếu', 'già', 'khỏe'].map((k) => `${k} ${Math.round(((m.get(k) ?? 0) / all) * 100)}%`).join(' ');
};
const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);

for (const seed of process.argv.slice(2)) {
  const w = createWorld(Number(seed));
  const herd = { rabbit: new Map<string, number>(), deer: new Map<string, number>() };
  const caught = { rabbit: new Map<string, number>(), deer: new Map<string, number>() };
  const intents = new Map<string, number>();
  const why = new Map<string, number>();
  const plans = new Map<Hunt, { size: number; vây: number }>();
  const before = new Map<number, State>();
  let pounces = 0;
  let foxKills = 0;
  let packKills = 0;
  while (w.tick < 6 * DAYS_PER_YEAR * TICKS_PER_DAY) {
    const was = new Map(w.animals.map((a) => [a.id, a]));
    step(w);
    for (const [id, cause] of w.justDied) {
      const a = was.get(id);
      if (cause !== 'hunted' || !a || (a.species !== 'rabbit' && a.species !== 'deer')) continue;
      bump(caught[a.species], kind(a));
      if (a.species === 'deer') packKills++;
      else foxKills++;
    }
    for (const h of w.hunts) {
      if (!plans.has(h)) {
        plans.set(h, { size: packOf(w, h.leader).length, vây: 0 });
        bump(why, h.reasons[0]);
      }
      if (h.phase === 'encircle') plans.get(h)!.vây++;
    }
    for (const a of w.animals) {
      if (a.species === 'fox' && a.state === State.Hunt && before.get(a.id) !== State.Hunt) pounces++;
      before.set(a.id, a.state);
      if (w.tick % 50) continue;
      if (a.species === 'rabbit' || a.species === 'deer') bump(herd[a.species], kind(a));
      if (a.intent) bump(intents, a.intent);
    }
  }
  const list = [...plans.values()];
  const mean = (f: (p: (typeof list)[number]) => number) => (list.reduce((n, p) => n + f(p), 0) / (list.length || 1)).toFixed(1);
  console.log(
    [
      `hạt giống ${seed}`,
      `  hươu: trong đàn  ${share(herd.deer)}\n        bị bắt     ${share(caught.deer)}`,
      `  thỏ:  quần thể   ${share(herd.rabbit)}\n        bị bắt     ${share(caught.rabbit)}`,
      `  sói: ${list.length} cuộc săn, hạ ${packKills} hươu, bầy ${mean((p) => p.size)} con, vây ${mean((p) => p.vây)} tick`,
      `  cáo và sói lẻ: ${pounces} lần cáo vồ, ${foxKills} thỏ bị bắt`,
      `  lý do chọn hươu: ${[...why].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')}`,
      `  ý định: ${[...intents].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')}`,
    ].join('\n'),
  );
}
