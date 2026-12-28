import { expect, it } from 'vitest';
import { DAYS_PER_YEAR, TICKS_PER_DAY } from '../src/sim/config';
import { residents } from '../src/sim/biomes';
import { type Species } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';

const YEARS = 12;

/**
 * Mỗi hạt giống nằm ở một file balance-*.test.ts vì Vitest chạy song song theo file.
 * Một loài có thể tạm biến mất rồi được đàn di cư đưa trở lại, nhưng mỗi loài
 * phải có mặt trong ít nhất 80% thời gian.
 */
export function balanceTest(seed: number) {
  it(`hạt giống ${seed}: hệ sinh thái đứng vững ${YEARS} năm`, () => {
    const w = createWorld(seed);
    const t0 = performance.now();
    while (w.tick < YEARS * DAYS_PER_YEAR * TICKS_PER_DAY) step(w);
    const ms = (performance.now() - t0) / w.tick;
    const h = w.history.filter((s) => s.day % (DAYS_PER_YEAR / 2) === 0);
    console.log(
      [
        `hạt giống ${seed} (${ms.toFixed(3)} ms/tick)`,
        ...residents('forest').map((x) => `  ${x.padEnd(7)}${h.map((s) => s.counts[x]).join(' ')}`),
        `  cỏ%  ${h.map((s) => Math.round(s.grass * 100)).join(' ')}`,
        `  cây% ${h.map((s) => Math.round(s.trees * 100)).join(' ')}`,
      ].join('\n'),
    );
    const last = w.history.at(-1)!;
    const present = (x: Species) => w.history.filter((s) => s.counts[x] > 0).length / w.history.length;
    console.log(`  có mặt % ${residents('forest').map((x) => `${x} ${Math.round(present(x) * 100)}`).join(', ')}`);
    for (const x of residents('forest')) expect(present(x), x).toBeGreaterThan(0.8);
    expect(Math.max(...w.history.map((s) => s.counts.rabbit))).toBeLessThan(2000);
    expect(last.trees).toBeGreaterThan(0.03);
    expect(last.trees).toBeLessThan(0.35);
  }, 120_000);
}
