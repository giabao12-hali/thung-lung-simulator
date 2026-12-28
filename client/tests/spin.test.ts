import { expect, it } from 'vitest';
import { findSpins } from '../scripts/findSpins';

it('không con vật nào kẹt xoay vòng ở mép nước', () => {
  for (const seed of [42, 99, 7, 5]) {
    const { seen, spins, ashore } = findSpins(seed);
    expect(ashore).toBeLessThanOrEqual(3);
    expect(spins / seen).toBeLessThan(0.002);
  }
}, 60_000);
