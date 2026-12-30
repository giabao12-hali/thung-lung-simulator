import { expect, it } from 'vitest';
import { DAYS_PER_YEAR, SPECIES, TICKS_PER_DAY } from '../src/sim/config';
import { packOf } from '../src/sim/hunters';
import { State, type Animal, type Intent } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';

const frail = (a: Animal) => a.age < SPECIES[a.species].adultAge || a.energy < 0.35 || a.age > a.maxAge * 0.8;

it('mỗi loài có chiến thuật riêng và thú săn biết chọn con mồi', () => {
  let caught = 0;
  let caughtFrail = 0;
  let seen = 0;
  let seenFrail = 0;
  let foxHunts = 0;
  let foxUnprepared = 0;
  let packHunts = 0;
  let encircled = 0;
  const intents = { rabbit: new Set<Intent>(), fox: new Set<Intent>(), deer: new Set<Intent>(), wolf: new Set<Intent>(), sheep: new Set<Intent>(), dog: new Set<Intent>(), frog: new Set<Intent>(), heron: new Set<Intent>(), buffalo: new Set<Intent>(), goat: new Set<Intent>() };

  for (const seed of [7, 42]) {
    const w = createWorld(seed);
    const known = new Set<unknown>();
    while (w.tick < 4 * DAYS_PER_YEAR * TICKS_PER_DAY) {
      const before = new Map(w.animals.map((a) => [a.id, a]));
      const states = new Map(w.animals.map((a) => [a.id, a.state]));
      step(w);
      for (const [id, cause] of w.justDied) {
        const a = before.get(id)!;
        if (cause !== 'hunted') continue;
        caught++;
        if (frail(a)) caughtFrail++;
      }
      for (const a of w.animals) {
        if (a.intent) intents[a.species].add(a.intent);
        if (a.species === 'fox' && a.state === State.Hunt && states.get(a.id) !== State.Hunt) {
          foxHunts++;
          if (states.get(a.id) !== State.Stalk) foxUnprepared++;
        }
        if (w.tick % 100 === 0 && (a.species === 'rabbit' || a.species === 'deer')) {
          seen++;
          if (frail(a)) seenFrail++;
        }
      }
      for (const h of w.hunts) {
        if (known.has(h)) continue;
        known.add(h);
        // Lao ra từ chỗ nằm rình thì không vây trước.
        if (h.ambush || packOf(w, h.leader).length < 2) continue;
        packHunts++;
        if (h.phase === 'encircle') encircled++;
      }
    }
  }

  expect(caught).toBeGreaterThan(50);
  // Con non, già, yếu bị bắt nhiều hơn hẳn tỷ lệ của chúng trong quần thể.
  expect(caughtFrail / caught).toBeGreaterThan((seenFrail / seen) * 1.3);
  // Cáo luôn rình trước rồi mới vồ; sói vây trước rồi mới rượt.
  expect(foxHunts).toBeGreaterThan(50);
  expect(foxUnprepared).toBe(0);
  expect(packHunts).toBeGreaterThan(5);
  expect(encircled).toBe(packHunts);

  const has = (own: Set<Intent>, ...list: Intent[]) => expect([...own]).toEqual(expect.arrayContaining(list));
  has(intents.wolf, 'encircle', 'flank', 'chase', 'cutoff', 'follow');
  has(intents.fox, 'stalk', 'pounce', 'wait', 'avoid');
  has(intents.deer, 'sentinel', 'herdflee', 'mother', 'guard');
  has(intents.rabbit, 'freeze', 'warn', 'burrow', 'zigzag');
});
