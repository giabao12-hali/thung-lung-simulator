import { expect, it } from 'vitest';
import { SIZE, TICKS_PER_DAY } from '../src/sim/config';
import { tileAt } from '../src/sim/terrain';
import { createWorld, step } from '../src/sim/world';

it('cùng hạt giống cho ra cùng một lịch sử', () => {
  const a = createWorld(5);
  const b = createWorld(5);
  for (let t = 0; t < TICKS_PER_DAY * 4; t++) {
    step(a);
    step(b);
  }
  expect(a.animals).toEqual(b.animals);
  expect(a.grass).toEqual(b.grass);
  expect(a.weather).toEqual(b.weather);
});

it('động vật luôn ở trên đất liền và trong bản đồ', () => {
  const w = createWorld(11);
  for (let t = 0; t < TICKS_PER_DAY * 3; t++) {
    step(w);
    for (const a of w.animals) {
      if (a.x < 0 || a.y < 0 || a.x >= SIZE || a.y >= SIZE || w.terrain.water[tileAt(a.x, a.y)]) {
        throw new Error(`con ${a.id} ở (${a.x}, ${a.y})`);
      }
    }
  }
});

it('mọi ô đất đều có đường tới nước', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const { land, toShore } = createWorld(seed).terrain;
    expect(land.every((i) => toShore[i] >= 0)).toBe(true);
  }
});

it('ghi lại nguyên nhân khi một loài tuyệt chủng', () => {
  const w = createWorld(3);
  w.animals = w.animals.filter((a) => a.species === 'rabbit');
  for (let t = 0; t < TICKS_PER_DAY; t++) step(w);
  expect(w.extinct.fox).toBe(true);
  expect(w.chronicle.some((c) => c.kind === 'extinction')).toBe(true);
});
