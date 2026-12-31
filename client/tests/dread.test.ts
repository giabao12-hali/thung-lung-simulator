import { expect, it } from 'vitest';
import { spawn } from '../src/sim/animals';
import { distance, Index } from '../src/sim/body';
import { DREAD, SIZE, TICKS_PER_DAY, TILES } from '../src/sim/config';
import { dreadAt, forget, grassNear, mourn, shun, shunned, uneasy } from '../src/sim/dread';
import { findFood } from '../src/sim/grazers';
import { pack, unpack } from '../src/sim/save';
import { flowField, tileAt } from '../src/sim/terrain';
import { wornStep } from '../src/sim/trail';
import type { Animal, World } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';
import { worldAt } from './worlds';

/** Đồng cỏ trống, cỏ đều, và điểm giữa của nó */
function meadow() {
  const w = createWorld(42);
  w.animals = [];
  const land = new Set(w.terrain.land);
  const mid = w.terrain.land.find((i) => {
    if (i % SIZE < 14 || i % SIZE > SIZE - 14) return false;
    for (let y = -9; y <= 9; y++) for (let x = -9; x <= 9; x++) if (!land.has(i + y * SIZE + x)) return false;
    return true;
  })!;
  for (let y = -9; y <= 9; y++) for (let x = -9; x <= 9; x++) {
    w.grass[mid + y * SIZE + x] = 0.6;
    w.tree[mid + y * SIZE + x] = 0;
  }
  w.burrowDist.fill(3);
  return { w, x: (mid % SIZE) + 0.5, y: Math.floor(mid / SIZE) + 0.5, mid };
}

function die(w: World, prey: Animal) {
  const index = new Index();
  index.rebuild(w.animals);
  mourn(w, prey, index);
  w.animals = w.animals.filter((a) => a !== prey);
}

it('có con chứng kiến thì nhớ rõ hơn; mỗi nhóm nhớ riêng; lâu dần thì quên', () => {
  const alone = meadow();
  die(alone.w, spawn(alone.w, 'rabbit', alone.x, alone.y, 10));
  const { w, x, y } = meadow();
  const friend = spawn(w, 'rabbit', x + 3, y, 10);
  die(w, spawn(w, 'rabbit', x, y, 10));
  expect(dreadAt(w, friend, x, y)).toBeGreaterThan(alone.w.danger.rabbit[tileAt(x, y)] * 1.3);
  expect(dreadAt(w, friend, x + DREAD.radius + 1, y)).toBe(0);
  expect(dreadAt(w, spawn(w, 'deer', x, y, 10))).toBe(0);
  expect(shunned(w, 'rabbit')).toHaveLength(1);
  expect(shunned(w, 'deer')).toHaveLength(0);
  for (let day = 0; day < 40; day++) forget(w);
  expect(w.graves).toHaveLength(0);
  expect(dreadAt(w, friend, x, y)).toBeLessThan(0.05);
});

it('con no bỏ đi, con đói lả thì đành ở lại ăn', () => {
  const { w, x, y } = meadow();
  spawn(w, 'rabbit', x + 3, y, 10);
  die(w, spawn(w, 'rabbit', x, y, 10));
  const full = spawn(w, 'rabbit', x, y, 10);
  full.energy = 0.9;
  expect(shun(w, full)).toBe(true);
  expect(full.intent).toBe('dread');
  expect(dreadAt(w, full, full.tx, full.ty)).toBeLessThan(dreadAt(w, full) * 0.5);
  const starving = spawn(w, 'rabbit', x, y, 10);
  starving.energy = 0.15;
  expect(uneasy(starving, dreadAt(w, starving))).toBe(false);
  expect(shun(w, starving)).toBe(false);
});

it('tìm chỗ ăn và chọn đường đều né nơi có con bị săn', () => {
  const { w, x, y, mid } = meadow();
  const deer = spawn(w, 'deer', x, y + 3, 10);
  deer.energy = 0.7;
  const inside = () => {
    let n = 0;
    for (let k = 0; k < 200; k++) {
      const at = findFood(w, deer, 0);
      if (at && distance(at, { x, y }) < 3) n++;
    }
    return n;
  };
  const before = inside();
  die(w, spawn(w, 'deer', x, y, 10));
  expect(before).toBeGreaterThan(20);
  expect(inside()).toBeLessThan(before * 0.4);

  // Đi chéo thì có nhiều bước dài như nhau: né được mà không phải đi xa hơn.
  const { next, dist } = flowField(w.terrain.water, [mid + 8 * SIZE + 4]);
  const cost = (dread: Float32Array | null) => {
    let i = mid - 8 * SIZE - 2;
    let sum = 0;
    let steps = 0;
    for (; next[i] !== i && steps < 60; steps++) {
      i = wornStep(w, next, i, dread);
      sum += w.danger.deer[i];
    }
    return { sum, steps };
  };
  const [plain, wary] = [cost(null), cost(w.danger.deer)];
  expect(wary.sum).toBeLessThanOrEqual(plain.sum);
  expect(wary.steps).toBe(plain.steps);
  expect(wary.steps).toBe(dist[mid - 8 * SIZE - 2]);
});

it('thú tránh thì cỏ ở đó mọc cao trở lại hơn hẳn chỗ vẫn bị gặm', () => {
  let calm = 0;
  let feared = 0;
  // Mỗi lần thử chênh nhau nhiều, trung bình 64 lần là 0,05; nên lấy trung bình vài lần.
  const tries = 5;
  for (let n = 0; n < tries * 2; n++) {
    const scared = n % 2 === 1;
    const { w, x, y } = meadow();
    for (let k = 0; k < n >> 1; k++) w.rng.next();
    for (let k = -4; k <= 4; k++) for (let n = -4; n <= 4; n++) w.grass[tileAt(x + k, y + n)] = 0.25;
    for (let k = 0; k < 14; k++) spawn(w, 'rabbit', x + (k % 5) - 2, y + Math.floor(k / 5) - 1, 6);
    if (scared) for (let k = 0; k < 2; k++) die(w, w.animals[0]);
    else w.animals.splice(0, 2);
    for (let k = 0; k < 5 * TICKS_PER_DAY; k++) step(w);
    if (scared) feared += grassNear(w, x, y) / tries;
    else calm += grassNear(w, x, y) / tries;
  }
  expect(feared).toBeGreaterThan(calm + 0.015);
});

it('trong thung lũng thật có con tránh nơi đồng loại bị săn, và bản lưu cũ vẫn mở được', () => {
  const w = worldAt(42, 20 * TICKS_PER_DAY);
  expect(w.graves.length).toBeGreaterThan(0);
  let left = 0;
  for (let k = 0; k < 2 * TICKS_PER_DAY; k++) {
    step(w);
    left += w.animals.filter((a) => a.intent === 'dread').length;
  }
  expect(left).toBeGreaterThan(0);

  const old = structuredClone(pack(w)) as unknown as Record<string, unknown>;
  old.danger = { rabbit: new Float32Array(144), deer: new Float32Array(144) };
  delete old.graves;
  delete old.mourned;
  const back = unpack(old as unknown as Parameters<typeof unpack>[0]);
  for (let k = 0; k < 300; k++) step(back);
  expect(back.danger.rabbit).toHaveLength(TILES);
  expect([...back.danger.rabbit].every(Number.isFinite)).toBe(true);
});
