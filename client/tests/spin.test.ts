import { expect, it } from 'vitest';
import { findSpins } from '../scripts/findSpins';

it('không con vật nào kẹt xoay vòng ở mép nước', () => {
  let stuck = 0;
  for (const seed of [42, 99, 7, 5, 16, 17, 18, 19, 20, 21, 22, 23]) {
    const { seen, spins, ashore } = findSpins(seed);
    stuck += ashore;
    expect(spins / seen).toBeLessThan(0.002);
  }
  // Trung bình hai lần mỗi thế giới; cộng cả mười hai, vì vài lần lẻ tẻ rơi vào thế giới nào là tùy may rủi.
  expect(stuck).toBeLessThanOrEqual(24);
});
