import { expect, it } from 'vitest';
import { DAYS_PER_YEAR, TICKS_PER_DAY } from '../src/sim/config';
import { createWorld, step } from '../src/sim/world';

/** Số cừu bị sói bắt trong hai năm */
function lost(seed: number, dogs: boolean) {
  const w = createWorld(seed, 'steppe');
  let n = 0;
  let last = 0;
  // Chỉ đo phần việc của chó: người chăn cừu không xua sói, không thắp đèn.
  w.shepherd!.rested = Infinity;
  while (w.tick < 2 * DAYS_PER_YEAR * TICKS_PER_DAY) {
    if (!dogs && w.tick % 20 === 0) w.animals = w.animals.filter((a) => a.species !== 'dog');
    step(w);
    w.shepherd!.lamp = false;
    const now = w.flock!.lost;
    if (now > last) n += now - last;
    last = now;
  }
  return n;
}

it('có chó thì đàn cừu ít bị bắt hơn hẳn', () => {
  const seeds = [4, 10, 12, 15];
  const sum = (dogs: boolean) => seeds.reduce((n, s) => n + lost(s, dogs), 0);
  const alone = sum(false);
  expect(alone).toBeGreaterThan(8);
  expect(sum(true)).toBeLessThan(alone / 2);
});
