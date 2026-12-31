import { expect, it } from 'vitest';
import { RIDE, SIZE } from '../src/sim/config';
import { runOf } from '../src/sim/genes';
import { Index } from '../src/sim/body';
import { packOf } from '../src/sim/hunters';
import { beastOf } from '../src/sim/prowl';
import { chances, dismount, mount, rideOf, stealth, threats } from '../src/sim/ride';
import { State, type Animal, type Species, type World } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';
import { worldAt } from './worlds';

const around = new Index();
const look = (w: World, a: Animal) => beastOf(w, a, around.rebuild(w.animals));

/** Giữa bãi trống, chỉ có những con nêu ra, cách con đầu một quãng về phía đông; con đầu được nhập vai và nhìn về phía đông */
function scene(who: Species, others: [Species, number, number?][], grass = 0.2): { w: World; a: Animal; rest: Animal[] } {
  const w = worldAt(42, 400);
  const at = w.terrain.land.find((i) => {
    for (let y = -7; y <= 7; y++) for (let x = -7; x <= 7; x++) if (w.blocked[i + y * SIZE + x] !== 0 || w.terrain.river[i + y * SIZE + x] || w.terrain.zone[i + y * SIZE + x] === 2) return false;
    return true;
  })!;
  for (let y = -9; y <= 9; y++) for (let x = -9; x <= 9; x++) {
    const j = at + y * SIZE + x;
    if (j >= 0 && j < SIZE * SIZE) [w.grass[j], w.tree[j], w.burrow[j]] = [grass, 0, 0];
  }
  const place = (species: Species, dx: number, dy = 0) => {
    const b = w.animals.find((c) => c.species === species && !picked.includes(c))!;
    const [x, y] = [(at % SIZE) + 0.5 + dx, Math.floor(at / SIZE) + 0.5 + dy];
    Object.assign(b, { x, y, tx: x, ty: y, heading: 0, energy: 0.6, water: 0.9, age: 15, maxAge: 100, state: State.Eat, intent: null, chase: 0, targetId: -1, alarmUntil: 0, leader: 0, pregnant: 0 });
    picked.push(b);
    return b;
  };
  const picked: Animal[] = [];
  const a = place(who, 0);
  const rest = others.map(([s, dx, dy]) => place(s, dx, dy));
  w.animals = [...picked];
  w.hunts = [];
  expect(mount(w, a.id)).toBe(true);
  return { w, a, rest };
}

it('cáo nhắm con thỏ trước mặt, tới gần mới vồ được, bắt được thì no', () => {
  const { w, a, rest } = scene('fox', [['rabbit', 4], ['rabbit', -3]]);
  expect(look(w, a).quarry).toMatchObject({ id: rest[0].id, reach: false });
  rest[0].x = a.x + 1.2;
  expect(look(w, a).quarry).toMatchObject({ reach: true, mood: 'calm' });
  expect(chances(w, a).strike).toBe(true);
  // Đo trên 480 lần thì trúng chừng 30%.
  let caught = 0;
  for (let n = 0; n < 36; n++) {
    const s = scene('fox', [['rabbit', 1.2], ['rabbit', -6], ['rabbit', -6, 1], ['rabbit', -6, 2], ['rabbit', -6, 3], ['rabbit', -6, 4]]);
    s.w.rng.state = n * 7919 + 13;
    const before = s.a.energy;
    rideOf(s.w)!.deed = 'strike';
    for (let k = 0; k < RIDE.lunge.ticks + 2; k++) step(s.w);
    const { last } = rideOf(s.w)!;
    if (!last?.hit) continue;
    caught++;
    expect(s.w.animals).not.toContain(s.rest[0]);
    expect(s.a.energy).toBeGreaterThan(before + 0.2);
  }
  expect(caught).toBeGreaterThan(3);
  expect(caught).toBeLessThan(30);
});

/** Dấu báo vào tầm rồi thì vồ phải có cơ hội trúng, dù cáo chậm hay thỏ nhanh hơn thường */
it.each([[1, 1], [0.85, 1.2], [0.75, 1.35], [1.2, 0.9]])('cáo chân %s vồ thỏ chân %s', (fox, rabbit) => {
  let caught = 0;
  for (let n = 0; n < 24; n++) {
    const s = scene('fox', [['rabbit', 1.2], ['rabbit', -6], ['rabbit', -6, 1], ['rabbit', -6, 2], ['rabbit', -6, 3], ['rabbit', -6, 4]]);
    s.w.rng.state = n * 7919 + 13;
    s.a.genes = { speed: fox, sight: 1, coat: 1 };
    s.rest[0].genes = { speed: rabbit, sight: 1, coat: 1 };
    expect(chances(s.w, s.a).strike).toBe(true);
    rideOf(s.w)!.deed = 'strike';
    for (let k = 0; k < RIDE.lunge.ticks + 2; k++) step(s.w);
    if (rideOf(s.w)!.last?.hit) caught++;
  }
  expect(caught).toBeGreaterThan(4);
  expect(caught).toBeLessThan(24);
});

it('vồ vào chỗ trống thì chỉ mất sức bền; no rồi thì không vồ nữa', () => {
  const { w, a } = scene('fox', []);
  const ride = rideOf(w)!;
  ride.deed = 'strike';
  step(w);
  expect(a.state).toBe(State.Hunt);
  for (let k = 0; k < RIDE.lunge.ticks; k++) step(w);
  expect(ride.wind).toBeLessThan(0.85);
  expect(ride.last).toBeNull();
  a.energy = 0.95;
  ride.ready = 0;
  expect(chances(w, a).strike).toBe(false);
  ride.deed = 'strike';
  step(w);
  expect(ride.lunge).toBe(0);
});

it('rón rén và nấp trong cỏ thì con mồi khó thấy hơn', () => {
  const [tall, bare] = [scene('fox', [], 0.9), scene('fox', [], 0.2)];
  tall.a.state = bare.a.state = State.Stalk;
  expect(stealth(tall.w, tall.a)).toBeLessThan(stealth(bare.w, bare.a));
  tall.a.state = State.Hunt;
  expect(stealth(tall.w, tall.a)).toBe(1);
  const ride = rideOf(bare.w)!;
  Object.assign(ride, { angle: 0, sneak: true });
  step(bare.w);
  expect(bare.a.state).toBe(State.Stalk);
  Object.assign(ride, { run: true });
  step(bare.w);
  expect(bare.a.state).toBe(State.Hunt);
});

it('sói đầu đàn gọi cả bầy vây con hươu đang nhắm', () => {
  const { w, a, rest } = scene('wolf', [['deer', 7], ['wolf', -2], ['wolf', -2, 2]]);
  for (let k = 0; k < 31; k++) step(w);
  expect(packOf(w, a.id)).toHaveLength(3);
  Object.assign(rest[0], { x: a.x + 7, y: a.y, state: State.Eat, energy: 0.5 });
  a.heading = 0;
  expect(look(w, a)).toMatchObject({ rally: true, company: { size: 3, leads: true, hunting: null } });
  rideOf(w)!.deed = 'call';
  step(w);
  expect(w.hunts).toMatchObject([{ leader: a.id, prey: rest[0].id }]);
  for (let k = 0; k < 6; k++) step(w);
  expect(rest.slice(1).every((b) => b.state === State.Stalk || b.state === State.Hunt)).toBe(true);
  expect(look(w, a).rally).toBe(false);
});

it('hươu gọi thì đàn đi theo; có sói thì tiếng gọi thành báo động', () => {
  const calm = scene('deer', [['deer', -7], ['deer', -7, 2], ['deer', -6, -2]]);
  rideOf(calm.w)!.deed = 'call';
  const gap = () => calm.rest.reduce((n, b) => n + Math.hypot(b.x - calm.a.x, b.y - calm.a.y), 0) / 3;
  const before = gap();
  for (let k = 0; k < 60; k++) step(calm.w);
  expect(gap()).toBeLessThan(before - 1.5);
  expect(look(calm.w, calm.a).company?.following).toBe(true);

  const { w, a, rest } = scene('deer', [['wolf', 8], ['deer', -4]]);
  Object.assign(rest[0], { state: State.Hunt, targetId: a.id, chase: 1 });
  expect(threats(w)[0]).toMatchObject({ species: 'wolf', peril: 3 });
  rideOf(w)!.deed = 'call';
  step(w);
  expect(rest[1].alarmBy).toBe(rest[0].id);
});

it('cáo không phải lo thú săn nào, hươu chỉ lo sói', () => {
  const fox = scene('fox', [['wolf', 4]]);
  fox.rest[0].state = State.Wander;
  expect(threats(fox.w)).toEqual([]);
  const deer = scene('deer', [['fox', 3], ['wolf', 4]]);
  for (const h of deer.rest) h.state = State.Wander;
  deer.a.state = State.Alert;
  expect(threats(deer.w).map((t) => t.species)).toEqual(['wolf']);
});

it('diệc bay qua nước sâu, buông phím giữa hồ thì tự bay vào bờ, đi bộ thì không ra chỗ sâu', () => {
  const w = createWorld(42, 'marsh');
  for (let k = 0; k < 60; k++) step(w);
  const a = w.animals.find((b) => b.species === 'heron')!;
  a.energy = 0.8;
  const deep = (i: number) => w.terrain.water[i] === 1 && !w.marsh!.shallow[i];
  const here = () => Math.floor(a.y) * SIZE + Math.floor(a.x);
  const middle = w.terrain.water.findIndex((_, i) => deep(i) && deep(i + 1) && deep(i + 2) && deep(i - 1) && deep(i + SIZE) && deep(i - SIZE));
  expect(middle).toBeGreaterThan(0);
  Object.assign(a, { x: (middle % SIZE) + 0.5, y: Math.floor(middle / SIZE) + 0.5 });
  mount(w, a.id);
  const ride = rideOf(w)!;
  Object.assign(ride, { angle: 0, run: true });
  const x = a.x;
  step(w);
  expect(a.x - x).toBeCloseTo(runOf(a), 1);
  expect(a.intent).toBe('fly');
  Object.assign(ride, { angle: null, run: false });
  for (let k = 0; k < 200 && ride.aloft; k++) step(w);
  expect(ride.aloft).toBe(false);
  expect(deep(here())).toBe(false);
  for (let k = 0; k < 150; k++) {
    Object.assign(ride, { angle: k * 0.05, run: false });
    step(w);
    expect(deep(here())).toBe(false);
  }
});

it('diệc chỉ mổ khi người chơi bảo', () => {
  const w = createWorld(42, 'marsh');
  for (let k = 0; k < 20; k++) step(w);
  const a = w.animals.find((b) => b.species === 'heron')!;
  const shore = w.terrain.land.find((i) => w.terrain.shoreDist[i] === 0 && !w.terrain.river[i])!;
  const frogs = w.animals.filter((b) => b.species === 'frog').slice(0, 1);
  w.animals = [a, ...frogs];
  const [x, y] = [(shore % SIZE) + 0.5, Math.floor(shore / SIZE) + 0.5];
  mount(w, a.id);
  let pecks = 0;
  for (let k = 0; k < 40; k++) {
    Object.assign(a, { x, y, energy: 0.5, alarmUntil: 0 });
    Object.assign(frogs[0], { x: x + 0.4, y, state: State.Eat, alarmUntil: 0, energy: 0.8, water: 1 });
    if (k === 20) rideOf(w)!.deed = 'strike';
    step(w);
    if (k < 20) expect(rideOf(w)!.last).toBeNull();
    else if (rideOf(w)!.last) pecks++;
    if (!w.animals.includes(frogs[0])) break;
  }
  expect(pecks).toBeGreaterThan(0);
});

it('thôi nhập vai giữa lúc săn thì con thú tự sống tiếp', () => {
  const { w, a } = scene('wolf', [['deer', 5]]);
  Object.assign(rideOf(w)!, { angle: 0, run: true });
  for (let k = 0; k < 5; k++) step(w);
  dismount(w);
  expect(a.state).toBe(State.Wander);
  for (let k = 0; k < 100; k++) step(w);
  expect(w.animals).toContain(a);
});
