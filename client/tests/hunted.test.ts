import { expect, it } from 'vitest';
import { RIDE, SIZE, SPECIES } from '../src/sim/config';
import { chances, coverAt, mount, noticed, rideOf, threats } from '../src/sim/ride';
import { State, type Animal, type World } from '../src/sim/types';
import { step } from '../src/sim/world';
import { worldAt } from './worlds';

const centre = (i: number) => ({ x: (i % SIZE) + 0.5, y: Math.floor(i / SIZE) + 0.5 });

/** Một con thỏ được nhập vai giữa bãi trống, cỏ cao hoặc trụi, kèm vài con cáo đói cách đó một quãng */
function meadow({ seed = 42, grass, foxes = 1, far = 5 }: { seed?: number; grass: number; foxes?: number; far?: number }): { w: World; a: Animal; hunters: Animal[] } {
  const w = worldAt(seed, 400);
  const at = w.terrain.land.find((i) => {
    for (let y = -7; y <= 7; y++) for (let x = -7; x <= 7; x++) {
      const j = i + y * SIZE + x;
      if (w.blocked[j] !== 0 || w.terrain.river[j] || w.terrain.zone[j] === 2) return false;
    }
    return true;
  })!;
  for (let y = -9; y <= 9; y++) for (let x = -9; x <= 9; x++) {
    const j = at + y * SIZE + x;
    if (j < 0 || j >= SIZE * SIZE) continue;
    w.grass[j] = grass;
    w.tree[j] = 0;
    w.burrow[j] = 0;
  }
  w.burrowsDirty = true;
  const a = w.animals.find((b) => b.species === 'rabbit' && b.age > 5 && b.age < 20)!;
  Object.assign(a, centre(at), { energy: 0.9, water: 0.9, heading: 0 });
  const hunters = w.animals.filter((b) => b.species === 'fox').slice(0, foxes);
  hunters.forEach((f, k) => Object.assign(f, { x: a.x - far, y: a.y + k, energy: 0.25, water: 1, age: 10, state: State.Wander, intent: null, tx: a.x - far, ty: a.y, chase: 0, targetId: -1 }));
  w.animals = [a, ...hunters];
  w.hunts = [];
  expect(mount(w, a.id)).toBe(true);
  return { w, a, hunters };
}
const keepFed = (a: Animal, hunters: Animal[]) => {
  a.energy = a.water = 0.9;
  for (const f of hunters) Object.assign(f, { energy: 0.25, water: 1 });
};

it('chạy mãi thì hụt hơi, chỉ còn đi được; nghỉ một lúc thì chạy lại', () => {
  const { w, a } = meadow({ grass: 0.3, foxes: 0 });
  const ride = rideOf(w)!;
  const go = (n: number) => {
    let far = 0;
    for (let k = 0; k < n; k++) {
      // Chạy vòng tròn cho khỏi ra khỏi bãi trống.
      Object.assign(ride, { angle: k * 0.12, run: true });
      const from = { x: a.x, y: a.y };
      step(w);
      far += Math.hypot(a.x - from.x, a.y - from.y);
    }
    return far / n;
  };
  expect(go(40)).toBeCloseTo(SPECIES.rabbit.run, 2);
  go(12);
  expect(ride.spent).toBe(true);
  expect(go(10)).toBeCloseTo(SPECIES.rabbit.walk * RIDE.walk.rabbit, 2);
  expect(a.state).toBe(State.Wander);
  ride.angle = null;
  for (let k = 0; k < 30; k++) step(w);
  expect(ride.spent).toBe(false);
  expect(go(5)).toBeCloseTo(SPECIES.rabbit.run, 2);
});

it('càng ồn càng lộ; cỏ cao che được, nhưng đang chạy thì không', () => {
  const tall = meadow({ grass: 0.9, foxes: 0 });
  const bare = meadow({ grass: 0.2, foxes: 0 });
  expect(coverAt(tall.w, tall.a)).toBe(1);
  expect(coverAt(bare.w, bare.a)).toBe(0);
  const shown = ({ w, a }: typeof tall, state: State) => {
    a.state = state;
    return noticed(w, a);
  };
  for (const m of [tall, bare]) {
    expect(shown(m, State.Flee)).toBeGreaterThan(shown(m, State.Wander));
    expect(shown(m, State.Wander)).toBeGreaterThan(shown(m, State.Alert));
  }
  expect(shown(tall, State.Alert)).toBeLessThan(shown(bare, State.Alert) * 0.5);
  expect(shown(tall, State.Flee)).toBe(shown(bare, State.Flee));
  // Ăn hết cỏ thì mất chỗ nấp.
  tall.w.grass[Math.floor(tall.a.y) * SIZE + Math.floor(tall.a.x)] = 0.2;
  expect(chances(tall.w, tall.a).cover).toBe(0);
});

/** Bao nhiêu lần trong số các lần thử con thỏ bị bắt */
function caughtIn(grass: number, act: (w: World, a: Animal, hunters: Animal[], k: number) => void, tries = 24) {
  let caught = 0;
  for (let n = 0; n < tries; n++) {
    const { w, a, hunters } = meadow({ grass, far: 4 });
    w.rng.state = (n * 7919 + 13) >>> 0;
    for (let k = 0; k < 150 && w.animals.includes(a); k++) {
      keepFed(a, hunters);
      act(w, a, hunters, k);
      step(w);
    }
    if (!w.animals.includes(a)) caught++;
  }
  return caught;
}

it('nấp trong cỏ cao sống sót nhiều hơn đứng giữa chỗ trống', () => {
  const stay = () => {};
  const [hidden, open] = [caughtIn(0.9, stay), caughtIn(0.2, stay)];
  console.log(`bị bắt trong 24 lần: nấp ${hidden}, chỗ trống ${open}`);
  expect(hidden).toBeLessThan(open * 0.7);
}, 60_000);

it('bỏ chạy sớm và rẽ gắt cứu được nhiều hơn đứng yên', () => {
  const flee = caughtIn(0.2, (w, a, [f], k) => {
    const near = Math.hypot(f.x - a.x, f.y - a.y);
    const away = Math.atan2(a.y - f.y, a.x - f.x);
    const chased = f.state === State.Hunt || near < 3;
    Object.assign(rideOf(w)!, { angle: chased ? away + (near < 1.2 ? (Math.floor(k / 6) % 2 ? 1.2 : -1.2) : 0) : null, run: true });
  });
  const open = caughtIn(0.2, () => {});
  console.log(`bị bắt trong 24 lần: chạy ${flee}, đứng ${open}`);
  expect(flee).toBeLessThan(open);
}, 60_000);

it('báo đúng con nào nguy hiểm, và đứng yên thì nghe xa hơn', () => {
  const { w, a, hunters: [f] } = meadow({ grass: 0.2, far: 8 });
  a.state = State.Alert;
  expect(threats(w)).toMatchObject([{ id: f.id, species: 'fox', peril: 1 }]);
  a.state = State.Flee;
  expect(threats(w)).toEqual([]);
  a.state = State.Alert;
  Object.assign(f, { state: State.Stalk, targetId: a.id, x: a.x - 5 });
  expect(threats(w)[0].peril).toBe(2);
  // Đang rượt thì chạy ồn tới đâu cũng biết.
  Object.assign(f, { state: State.Hunt, x: a.x - 8 });
  a.state = State.Flee;
  expect(threats(w)[0].peril).toBe(3);
  Object.assign(f, { state: State.Rest, targetId: -1 });
  a.state = State.Alert;
  expect(threats(w)).toEqual([]);
});
