import { expect, it } from 'vitest';
import { RIDE, SIZE } from '../src/sim/config';
import { walkOf } from '../src/sim/genes';
import { chances, dismount, mount, rideOf } from '../src/sim/ride';
import { pack } from '../src/sim/save';
import { tileAt } from '../src/sim/terrain';
import { State, type Animal, type World } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';
import { worldAt } from './worlds';

const centre = (i: number) => ({ x: (i % SIZE) + 0.5, y: Math.floor(i / SIZE) + 0.5 });

/** Một con thỏ khỏe được nhập vai, đứng ở ô cho trước, không có thú săn nào */
function ridden(tile?: (w: World) => number): { w: World; a: Animal } {
  const w = worldAt(42, 400);
  w.animals = w.animals.filter((b) => b.species === 'rabbit');
  w.hunts = [];
  const a = w.animals.find((b) => b.age > 5 && b.age < 20)!;
  a.energy = 0.5;
  a.water = 0.5;
  if (tile) Object.assign(a, centre(tile(w)));
  expect(mount(w, a.id)).toBe(true);
  return { w, a };
}
/** Bãi trống rộng, không vướng cây hay nước */
const open = (w: World) =>
  w.terrain.land.find((i) => {
    for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) {
      const j = i + y * SIZE + x;
      if (w.blocked[j] !== 0 || w.tree[j] > 0 || w.terrain.river[j]) return false;
    }
    return w.terrain.zone[i] === 1;
  })!;

it('chỉ nhập vai được con còn sống thuộc năm loài', () => {
  const w = createWorld(42);
  const sheep = { ...w.animals[0], id: 90_000, species: 'sheep' as const };
  w.animals.push(sheep);
  expect(mount(w, sheep.id)).toBe(false);
  expect(mount(w, 999_999)).toBe(false);
  expect(rideOf(w)).toBeUndefined();
  for (const s of ['rabbit', 'fox', 'wolf', 'deer'] as const) expect(mount(w, w.animals.find((a) => a.species === s)!.id)).toBe(true);
});

it('đi theo đúng hướng, chạy nhanh hơn đi, không giữ phím thì đứng yên', () => {
  const { w, a } = ridden(open);
  const ride = rideOf(w)!;
  const go = (run: boolean) => {
    const from = { x: a.x, y: a.y };
    Object.assign(ride, { angle: 0, run });
    for (let k = 0; k < 10; k++) step(w);
    expect(Math.abs(a.y - from.y)).toBeLessThan(0.3);
    return a.x - from.x;
  };
  expect(go(false)).toBeCloseTo(walkOf(a) * RIDE.walk.rabbit * 10, 0);
  expect(a.state).toBe(State.Wander);
  expect(go(true)).toBeGreaterThan(1);
  expect(a.state).toBe(State.Flee);
  ride.angle = null;
  const still = a.x;
  for (let k = 0; k < 30; k++) step(w);
  expect(Math.abs(a.x - still)).toBeLessThan(0.3);
  expect(a.state).toBe(State.Alert);
});

it('không đi xuống nước hay ra khỏi bản đồ dù giữ phím mãi', () => {
  for (const angle of [0, 1.57, 3.14, -1.57, 0.8, 2.4]) {
    const { w, a } = ridden(open);
    Object.assign(rideOf(w)!, { angle, run: true });
    for (let k = 0; k < 600 && w.animals.includes(a); k++) {
      a.energy = a.water = 0.9;
      step(w);
      expect(w.blocked[tileAt(a.x, a.y)]).toBe(0);
      expect(Math.min(a.x, a.y, SIZE - a.x, SIZE - a.y)).toBeGreaterThan(0.9);
    }
  }
});

it('ăn, uống và chui hang chỉ khi đứng đúng chỗ; bước đi thì thôi', () => {
  const eat = ridden((w) => w.terrain.land.reduce((b, i) => (w.grass[i] > w.grass[b] && !w.blocked[i] && w.terrain.shoreDist[i] > 2 ? i : b)));
  expect(chances(eat.w, eat.a).eat).toBe('grass');
  expect(chances(eat.w, eat.a).drink).toBeNull();
  rideOf(eat.w)!.deed = 'eat';
  for (let k = 0; k < 15; k++) step(eat.w);
  expect(eat.a.energy).toBeGreaterThan(0.55);
  Object.assign(rideOf(eat.w)!, { angle: 1 });
  step(eat.w);
  expect(rideOf(eat.w)!.deed).toBeNull();

  const drink = ridden((w) => w.terrain.land.find((i) => w.terrain.shoreDist[i] === 0 && !w.burrow[i])!);
  rideOf(drink.w)!.deed = 'drink';
  for (let k = 0; k < 15; k++) step(drink.w);
  expect(drink.a.water).toBeGreaterThan(0.8);
  rideOf(drink.w)!.deed = 'hide';
  step(drink.w);
  expect(drink.a.state).toBe(State.Alert);

  const hide = ridden((w) => w.burrow.indexOf(1));
  rideOf(hide.w)!.deed = 'hide';
  for (let k = 0; k < 20; k++) step(hide.w);
  expect(hide.a.state).toBe(State.Hide);
});

it('hang ở ngay cạnh thì tự bước nốt vào', () => {
  const { w, a } = ridden((w) => w.burrow.indexOf(1));
  const home = tileAt(a.x, a.y);
  const side = [1, -1, SIZE, -SIZE].map((d) => home + d).find((t) => !w.blocked[t] && !w.burrow[t] && !w.tree[t])!;
  // Con được chọn có thể đang nấp sẵn từ trước.
  Object.assign(a, centre(side), { state: State.Alert });
  expect(chances(w, a).hide).toBe(true);
  rideOf(w)!.deed = 'hide';
  for (let k = 0; k < 40 && a.state !== State.Hide; k++) step(w);
  expect(a.state).toBe(State.Hide);
  expect(w.burrow[tileAt(a.x, a.y)]).toBe(1);
});

it('không lọt vào bản lưu; thoát ra thì con thỏ tự sống tiếp', () => {
  const { w, a } = ridden(open);
  expect(JSON.stringify(Object.keys(pack(w)))).not.toContain('ride');
  Object.assign(rideOf(w)!, { angle: 0, run: true });
  step(w);
  dismount(w);
  expect(rideOf(w)).toBeUndefined();
  a.water = 0.1;
  for (let k = 0; k < 20; k++) step(w);
  expect(a.state).toBe(State.Drink);
});

it('đứng giữa bãi trống không chịu chạy thì bị thú săn bắt', () => {
  const { w, a } = ridden(open);
  const wild = worldAt(42, 400).animals.filter((b) => b.species === 'fox').slice(0, 3);
  w.animals = [a];
  wild.forEach((f, k) => w.animals.push(Object.assign(f, { x: a.x + 5, y: a.y + k - 1, energy: 0.3, water: 1, state: State.Wander, tx: a.x + 5, ty: a.y, chase: 0, targetId: -1 })));
  for (let k = 0; k < 4000 && w.animals.includes(a); k++) {
    a.energy = a.water = 0.9;
    // Cỏ cao thì nấp được, nên để trụi.
    w.grass[tileAt(a.x, a.y)] = 0;
    step(w);
  }
  expect(w.kin.get(a.id)?.cause).toBe('hunted');
});

it('vẫn chết đói như thường', () => {
  const { w, a } = ridden(open);
  a.energy = 0.001;
  a.reserve = 0;
  for (let k = 0; k < 20; k++) step(w);
  expect(w.animals).not.toContain(a);
  expect(w.kin.get(a.id)?.cause).toBe('hunger');
});
