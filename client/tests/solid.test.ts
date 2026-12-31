import { expect, it } from 'vitest';
import { measure } from '../scripts/solid';
import { SIZE, TICKS_PER_DAY } from '../src/sim/config';
import { YARD, inYard, routeTo } from '../src/sim/obstacles';
import { pack, unpack } from '../src/sim/save';
import { createWorld, step } from '../src/sim/world';

it.each([['steppe', 7], ['steppe', 42], ['marsh', 7], ['forest', 42]] as const)('%s %i: không xuyên rào, không vào thân cây, không kẹt', (biome, seed) => {
  const m = measure(seed, biome, 0.5);
  expect(m.through).toBe(0);
  expect(m.trunk / m.seen).toBeLessThan(0.001);
  expect(m.stuck / m.moving).toBeLessThan(0.03);
  // Cừu và chó ra vào hằng ngày, đều qua cổng.
  if (biome === 'steppe') expect(m.gate).toBeGreaterThan(100);
});

it('con vật sinh ra ở sát mép bản đồ thì đi được vào trong', () => {
  for (const [biome, seed] of [['marsh', 7], ['forest', 1]] as const) {
    const w = createWorld(seed, biome);
    const out = (a: { x: number; y: number }) => a.x < 1 || a.y < 1 || a.x > SIZE - 1 || a.y > SIZE - 1;
    const began = new Set(w.animals.filter(out).map((a) => a.id));
    if (biome === 'marsh') expect(began.size).toBeGreaterThan(0);
    for (let k = 0; k < TICKS_PER_DAY * 4; k++) step(w);
    const left = w.animals.filter((a) => began.has(a.id) && out(a));
    expect(left.length).toBeLessThanOrEqual(began.size / 4);
  }
});

it('vào sân, ra sân và đi ngang đều có đường vòng tới đích', () => {
  for (const seed of [1, 7, 42, 99, 2024, 31337]) {
    const w = createWorld(seed, 'steppe');
    const c = { x: (w.flock!.fold % SIZE) + 0.5, y: Math.floor(w.flock!.fold / SIZE) + 0.5 };
    const at = (r: number, angle: number) => ({ x: c.x + Math.cos(angle) * r, y: c.y + Math.sin(angle) * r });
    for (let k = 0; k < 24; k++) {
      const trips = [[at(6, k), at(1, k * 2)], [at(2, k), at(7, k * 3)], [at(6, k), at(6, k + 3)]];
      for (const [from, to] of trips) {
        const p = { ...from };
        for (let n = 0; n < 1000 && Math.hypot(to.x - p.x, to.y - p.y) > 0.2; n++) {
          const via = routeTo(w, p, to.x, to.y);
          const d = Math.hypot(via.x - p.x, via.y - p.y) || 1;
          const was = inYard(w, p);
          p.x += ((via.x - p.x) / d) * Math.min(0.1, d);
          p.y += ((via.y - p.y) / d) * Math.min(0.1, d);
          if (inYard(w, p) === was) continue;
          const off = Math.atan2(p.y - c.y, p.x - c.x) - YARD.gate;
          expect(Math.abs(Math.atan2(Math.sin(off), Math.cos(off)))).toBeLessThan(YARD.open);
        }
        expect(Math.hypot(to.x - p.x, to.y - p.y)).toBeLessThanOrEqual(0.2);
      }
    }
  }
});

it('bản lưu từ trước khi có vật cản mở được và chạy tiếp', () => {
  const w = createWorld(42, 'steppe');
  while (w.tick < TICKS_PER_DAY) step(w);
  const saved = structuredClone(pack(w));
  delete (saved.terrain as Partial<typeof saved.terrain>).treeSpot;
  const opened = unpack(saved);
  for (let k = 0; k < TICKS_PER_DAY; k++) {
    step(w);
    step(opened);
  }
  expect(opened).toEqual(w);
});
