import { expect, it } from 'vitest';
import { RIDE, SIZE, SPECIES, TICKS_PER_DAY } from '../src/sim/config';
import { courtship, heirsOf, mount, rideOf } from '../src/sim/ride';
import { State, type Animal, type World } from '../src/sim/types';
import { step } from '../src/sim/world';
import { worldAt } from './worlds';

/** Con đang nhập vai và một con khác giới ở ngay cạnh, giữa bãi trống, không còn con nào khác. Tick 400 là mùa xuân. */
function pair(female = true): { w: World; a: Animal; b: Animal } {
  const w = worldAt(42, 400);
  const at = w.terrain.land.find((i) => {
    for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) if (w.blocked[i + y * SIZE + x] !== 0 || w.terrain.river[i + y * SIZE + x]) return false;
    return true;
  })!;
  const [a, b] = w.animals.filter((r) => r.species === 'rabbit');
  const x = (at % SIZE) + 0.5;
  const y = Math.floor(at / SIZE) + 0.5;
  for (const [r, sex, dx] of [[a, female, 0], [b, !female, 1.5]] as const) Object.assign(r, { x: x + dx, y, female: sex, age: 10, maxAge: 50, energy: 0.9, water: 0.9, pregnant: 0, cooldown: 0, state: State.Wander, tx: x + dx, ty: y });
  w.animals = [a, b];
  w.hunts = [];
  expect(mount(w, a.id)).toBe(true);
  return { w, a, b };
}
const run = (w: World, ticks: number) => {
  for (let k = 0; k < ticks; k++) {
    for (const r of w.animals) r.energy = r.water = Math.max(0.8, r.energy);
    step(w);
  }
};

it('đứng cạnh nhau một lúc thì con cái mang thai, dù người chơi là con nào', () => {
  for (const female of [true, false]) {
    const { w, a, b } = pair(female);
    expect(courtship(w, a)).toMatchObject({ bar: null, near: true, partner: { id: b.id } });
    rideOf(w)!.deed = 'mate';
    run(w, RIDE.court.ticks + 25);
    const [mother, father] = female ? [a, b] : [b, a];
    expect(mother.pregnant).toBeGreaterThan(0);
    expect(mother.mate).toBe(father.id);
    expect(rideOf(w)!.deed).toBeNull();
    if (female) expect(courtship(w, a).bar).toBe('pregnant');
    else expect(courtship(w, a).expecting).not.toBeNull();
  }
});

it('không bấm thì con cái đang nhập vai không tự kết đôi; bỏ đi giữa chừng thì thôi', () => {
  const { w, a } = pair();
  run(w, 60);
  expect(a.pregnant).toBe(0);
  const ride = rideOf(w)!;
  ride.deed = 'mate';
  run(w, 8);
  Object.assign(ride, { angle: Math.PI, run: true });
  run(w, 5);
  expect(ride).toMatchObject({ deed: null, court: 0 });
  expect(a.pregnant).toBe(0);
});

it('nói đúng vì sao chưa kết đôi được', () => {
  const { w, a, b } = pair();
  const bar = () => courtship(w, a).bar;
  a.age = 1;
  expect(courtship(w, a)).toMatchObject({ bar: 'young', days: SPECIES.rabbit.adultAge - 1 });
  a.age = 10;
  a.energy = 0.4;
  expect(bar()).toBe('weak');
  a.energy = 0.9;
  a.cooldown = 2;
  expect(courtship(w, a)).toMatchObject({ bar: 'resting', days: 2 });
  a.cooldown = 0;
  // Anh em cùng mẹ thì không.
  const [k, o] = [w.kin.get(a.id)!, w.kin.get(b.id)!];
  k.mother = o.mother = 777;
  expect(bar()).toBe('alone');
  k.mother = o.mother = 0;
  expect(bar()).toBeNull();
  w.animals.push(...Array.from({ length: 6 }, (_, n) => ({ ...b, id: 90_000 + n })));
  expect(bar()).toBe('crowd');
  w.animals.length = 2;
  const { tick } = w;
  // Mùa thu
  w.tick = tick + 2 * 6 * TICKS_PER_DAY;
  for (let t = 0; t < 40 && bar() !== 'season'; t++) w.tick += TICKS_PER_DAY;
  expect(bar()).toBe('season');
});

it('sinh con xong thì sống tiếp được bằng con mình', () => {
  const { w, a } = pair();
  rideOf(w)!.deed = 'mate';
  run(w, RIDE.court.ticks + 25 + SPECIES.rabbit.gestation * TICKS_PER_DAY + 5);
  const heirs = heirsOf(w, a.id);
  expect(heirs.length).toBeGreaterThanOrEqual(2);
  expect(heirs.every((h) => h.bond === 'child' && h.age < 1)).toBe(true);
  a.age = a.maxAge + 1;
  step(w);
  expect(w.animals).not.toContain(a);
  expect(heirsOf(w, a.id).map((h) => h.id)).toEqual(heirs.map((h) => h.id));
  expect(mount(w, heirs[0].id)).toBe(true);
  expect(courtship(w, w.animals.find((r) => r.id === heirs[0].id)!).bar).toBe('young');
});

it('con đực chết khi bạn đời còn mang thai thì dòng họ chưa dứt', () => {
  const { w, a, b } = pair(false);
  rideOf(w)!.deed = 'mate';
  run(w, RIDE.court.ticks + 25);
  w.animals = [b];
  expect(heirsOf(w, a.id)).toMatchObject([{ id: b.id, bond: 'mate' }]);
});
