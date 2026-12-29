import { expect, it } from 'vitest';
import { SIGHTS, bend, lensFor } from '../src/scene/sight';
import { RIDEABLE } from '../src/sim/config';

const SCREENS = { rộng: 21 / 9, 'máy tính': 16 / 10, vuông: 1, 'điện thoại': 375 / 812 };

it('ảnh uốn cong vừa kín màn hình, không lấy màu ngoài ảnh, ở mọi cỡ màn hình', () => {
  for (const aspect of Object.values(SCREENS)) for (const s of RIDEABLE) {
    const lens = lensFor(SIGHTS[s].wide, aspect);
    expect(lens.fov).toBeGreaterThan(20);
    expect(lens.fov).toBeLessThan(140);
    for (let x = -1; x <= 1; x += 0.1) for (const y of [-1, -0.4, 0, 0.7, 1]) {
      const [u, v] = bend(x, y, lens);
      expect(Math.abs(u)).toBeLessThanOrEqual(1 + 1e-9);
      expect(Math.abs(v)).toBeLessThanOrEqual(1 + 1e-9);
    }
    const corner = bend(1, 1, lens);
    expect(corner[0]).toBeCloseTo(1);
    expect(corner[1]).toBeCloseTo(1);
  }
});

it('giữa màn hình không méo: ngang và dọc cùng một tỉ lệ', () => {
  for (const aspect of Object.values(SCREENS)) {
    const lens = lensFor(SIGHTS.rabbit.wide, aspect);
    const e = 1e-4;
    // Một bước nhỏ sang phải và lên trên, tính bằng độ dài thật trên màn hình, phải thấy cùng một góc.
    const across = (bend(e / aspect, 0, lens)[0] * Math.tan(lens.half)) / e;
    const up = (bend(0, e, lens)[1] * lens.top) / e;
    expect(across).toBeCloseTo(up, 5);
  }
});

it('mỗi loài thấy một kiểu: thú bị săn thấy rộng hơn thú săn, chỉ diệc thấy đủ màu', () => {
  expect(Math.min(SIGHTS.rabbit.wide, SIGHTS.deer.wide)).toBeGreaterThan(Math.max(SIGHTS.fox.wide, SIGHTS.wolf.wide));
  expect(RIDEABLE.filter((s) => SIGHTS[s].blind === null)).toEqual(['heron']);
  expect(new Set(RIDEABLE.map((s) => SIGHTS[s].says)).size).toBe(RIDEABLE.length);
});
