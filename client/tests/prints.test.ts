import { expect, it } from 'vitest';
import { fadeOf, PRINT_STRIDE, Prints } from '../src/scene/prints';

/** Đi thẳng 10 ô về bên phải, chia thành `frames` khung hình */
function stroll(frames: number, marks = true) {
  const p = new Prints(500);
  for (let k = 0; k <= frames; k++) p.walk(1, 'wolf', 10 + (10 * k) / frames, 20, 1, marks);
  return p;
}

it('dấu chân cách đều nhau, không phụ thuộc số khung hình', () => {
  const [fast, slow] = [stroll(4), stroll(400)];
  expect(fast.count).toBeGreaterThan(15);
  expect(Math.abs(fast.count - slow.count)).toBeLessThanOrEqual(1);
  for (let k = 1; k < fast.count; k++) {
    const [a, b] = [k - 1, k].map((n) => fast.data.subarray(n * PRINT_STRIDE, n * PRINT_STRIDE + 2));
    expect(b[0] - a[0]).toBeCloseTo(0.45, 3);
    // Chân trái và chân phải thay phiên nhau.
    expect(Math.sign(b[1] - 20)).toBe(-Math.sign(a[1] - 20));
  }
});

it('không có tuyết thì không in, tua thời gian thì không kéo vệt dài', () => {
  expect(stroll(50, false).count).toBe(0);
  const p = new Prints(500);
  p.walk(1, 'deer', 10, 10, 1, true);
  p.walk(1, 'deer', 60, 60, 1, true);
  expect(p.count).toBe(0);
});

it('thỏ nhảy để lại cụm bốn dấu; ảnh đầy thì thôi chứ không lỗi', () => {
  const p = new Prints(6);
  p.walk(1, 'rabbit', 10, 10, 1, true);
  p.walk(1, 'rabbit', 10.8, 10, 1, true);
  expect(p.count).toBe(4);
  p.walk(1, 'rabbit', 13, 10, 1, true);
  expect(p.count).toBe(6);
});

it('tuyết đang rơi thì lấp dấu nhanh hơn', () => {
  expect(fadeOf(1, 1)).toBeGreaterThan(fadeOf(1, 0) * 3);
  expect(fadeOf(-5, 1)).toBe(0);
});
