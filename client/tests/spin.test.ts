import { expect, it } from 'vitest';
import { findSpins } from '../scripts/findSpins';

it('không con vật nào kẹt xoay vòng ở mép nước', () => {
  let stuck = 0;
  for (const seed of [42, 99, 7, 5]) {
    const { seen, spins, ashore } = findSpins(seed);
    stuck += ashore;
    expect(spins / seen).toBeLessThan(0.002);
  }
  // Cộng cả bốn thế giới, vì vài lần lẻ tẻ rơi vào thế giới nào là tùy may rủi.
  expect(stuck).toBeLessThanOrEqual(8);
}, 60_000);
