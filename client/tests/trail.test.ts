import { expect, it } from 'vitest';
import { move, setTarget } from '../src/sim/body';
import { SIZE, TICKS_PER_DAY, TILES, TRAIL } from '../src/sim/config';
import { pack, unpack } from '../src/sim/save';
import { spawn } from '../src/sim/animals';
import { flowField, tileAt } from '../src/sim/terrain';
import { fadeTrails, lean, TRAIL_CELLS, TRAIL_SIZE, trailAt, wornShare, wornStep, wornTile } from '../src/sim/trail';
import { updateVegetation } from '../src/sim/vegetation';
import { State, type Species, type World } from '../src/sim/types';
import { createWorld } from '../src/sim/world';
import { worldAt } from './worlds';

/** Thung lũng vắng thú, và một dải đất trống dài 12 ô để đi qua đi lại */
function strip() {
  const w = createWorld(42);
  w.animals = [];
  const clear = (i: number) => {
    for (let y = -3; y <= 3; y++) for (let x = -1; x <= 13; x++) if (!w.terrain.land.includes(i + y * SIZE + x)) return false;
    return true;
  };
  const from = w.terrain.land.find((i) => i % SIZE > 4 && i % SIZE < SIZE - 18 && clear(i))!;
  for (let y = -3; y <= 3; y++) for (let x = -1; x <= 13; x++) {
    const i = from + y * SIZE + x;
    w.tree[i] = 0;
    w.grass[i] = 0.5;
    w.moisture[i] = 0.6;
  }
  return { w, x: (from % SIZE) + 0.5, y: Math.floor(from / SIZE) + 0.5, from };
}

function walk(w: World, species: Species, x: number, y: number, times: number) {
  const a = spawn(w, species, x, y, 10);
  for (let k = 0; k < times; k++) {
    a.x = x;
    a.y = y;
    for (let n = 0; n < 400 && a.x < x + 11.5; n++) {
      setTarget(a, State.Travel, x + 12, y);
      move(w, a, 0.1);
    }
  }
  w.animals = [];
  return a;
}
const mown = (w: World, days: number) => {
  for (let k = 0; k < days * TICKS_PER_DAY; k++) {
    w.tick++;
    updateVegetation(w);
    fadeTrails(w);
  }
};

it('đi nhiều thì cỏ rạp thành đường, bỏ lâu thì mọc lại', () => {
  const { w, x, y, from } = strip();
  walk(w, 'deer', x, y, 2);
  expect(trailAt(w, x + 6, y)).toBeLessThan(TRAIL.clear);
  for (let day = 0; day < 4; day++) {
    walk(w, 'deer', x, y, 12);
    mown(w, 1);
  }
  const [on, off] = [from + 6, from + 6 - 3 * SIZE];
  expect(trailAt(w, x + 6, y)).toBeGreaterThan(TRAIL.clear);
  expect(w.grass[on]).toBeLessThan(w.grass[off] * 0.85);
  const worn = wornTile(w, on);
  mown(w, 72);
  expect(wornTile(w, on)).toBeLessThan(worn * 0.2);
});

it('con to để lại dấu đậm hơn, ếch và diệc không để lại dấu', () => {
  const mark = (s: Species) => {
    const { w, x, y } = strip();
    walk(w, s, x, y, 3);
    return trailAt(w, x + 6, y);
  };
  expect(mark('buffalo')).toBeGreaterThan(mark('deer'));
  expect(mark('deer')).toBeGreaterThan(mark('fox'));
  expect(mark('fox')).toBeGreaterThan(mark('rabbit'));
  expect(mark('rabbit')).toBeGreaterThan(0);
  expect(mark('frog') + mark('heron')).toBe(0);
});

it('chọn bước nằm trên lối mòn mà quãng đường không dài thêm', () => {
  const w = worldAt(42, 6 * TICKS_PER_DAY);
  const goal = w.terrain.land[Math.floor(w.terrain.land.length / 2)];
  const { next, dist } = flowField(w.terrain.water, [goal]);
  let turned = 0;
  for (const start of w.terrain.land.filter((_, k) => k % 37 === 0)) {
    if (next[start] < 0) continue;
    let at = start;
    for (let k = 0; k < dist[start]; k++) {
      const to = wornStep(w, next, at);
      expect(dist[to]).toBe(dist[at] - 1);
      if (to !== next[at]) turned++;
      at = to;
    }
    expect(at).toBe(goal);
  }
  expect(turned).toBeGreaterThan(20);
});

it('đi thong thả thì ghé sang lối mòn ở gần, không có thì đi thẳng', () => {
  const { w, x, y } = strip();
  w.trail.fill(0);
  const a = spawn(w, 'deer', x, y, 10);
  expect(lean(w, a, 0)).toBe(0);
  for (let k = 0; k < 24; k++) for (const row of [1, 2]) w.trail[Math.floor(y * 2 + row) * TRAIL_SIZE + Math.floor(x * 2) + k] = 0.6;
  expect(lean(w, a, 0)).toBeGreaterThan(0);
});

it('thung lũng tự có mạng đường mòn, và thú đi trên đó nhiều hơn hẳn ngẫu nhiên', () => {
  const w = worldAt(42, 24 * TICKS_PER_DAY);
  expect(w.trodden).toBe(true);
  expect(w.chronicle.some((e) => e.text.includes('lối mòn'))).toBe(true);
  const share = wornShare(w);
  expect(share).toBeGreaterThan(0.004);
  expect(share).toBeLessThan(0.2);
  const walkers = w.animals.filter((a) => a.species === 'deer');
  const mean = (list: number[]) => list.reduce((s, v) => s + v, 0) / list.length;
  expect(mean(walkers.map((a) => wornTile(w, tileAt(a.x, a.y))))).toBeGreaterThan(mean(w.terrain.land.map((i) => wornTile(w, i))) * 1.3);
  for (let i = 0; i < TILES; i++) if (w.terrain.water[i]) expect(wornTile(w, i)).toBeLessThan(TRAIL.clear);
});

it('bản lưu từ trước khi có lối mòn vẫn mở được', () => {
  const saved: Partial<ReturnType<typeof pack>> = structuredClone(pack(createWorld(7)));
  delete saved.trail;
  delete saved.trodden;
  const w = unpack(saved as ReturnType<typeof pack>);
  expect(w.trail.length).toBe(TRAIL_CELLS);
  expect(w.trodden).toBe(false);
});
