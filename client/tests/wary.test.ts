import { describe, expect, it } from 'vitest';
import { distance, landBetween } from '../src/sim/body';
import { daylight, hourFraction } from '../src/sim/calendar';
import { SIZE, TICKS_PER_DAY, WARY } from '../src/sim/config';
import { forceActivity } from '../src/sim/debug';
import { pack, unpack } from '../src/sim/save';
import { badMemory, grieve } from '../src/sim/shepherd';
import { State, type Animal, type World } from '../src/sim/types';
import { deterred, getUsed, nerves, shift, shyAway } from '../src/sim/wary';
import { createWorld, step } from '../src/sim/world';

const until = (w: World, day: number, each?: () => void) => {
  while (w.tick < day * TICKS_PER_DAY) {
    step(w);
    each?.();
  }
};
const fold = (w: World) => ({ x: (w.flock!.fold % SIZE) + 0.5, y: Math.floor(w.flock!.fold / SIZE) + 0.5 });
const of = (w: World, species: Animal['species']) => w.animals.filter((a) => a.species === species);

describe('người và sói', () => {
  it('sói rình đàn cừu lúc người đang trông: người chạy ra xua được trong đa số trường hợp, sói sợ người hơn', () => {
    let driven = 0;
    let afraid = 0;
    let chased = 0;
    const seeds = [1, 2, 3, 4, 5, 7];
    for (const seed of seeds) {
      const w = createWorld(seed, 'steppe');
      until(w, 0.5);
      // Không có chó để thấy đúng phần việc của người.
      w.animals = w.animals.filter((a) => a.species !== 'dog');
      const s = w.shepherd!;
      Object.assign(s.body, { x: w.flock!.x, y: w.flock!.y });
      Object.assign(s, { driving: false, inside: false, opened: true });
      expect(forceActivity(w, 'sheepHunt')).not.toBeNull();
      let ran = false;
      for (let k = 0; k < 220 && !s.driven; k++) {
        step(w);
        ran ||= s.task === 'chase';
      }
      if (ran) chased++;
      if (s.driven) driven++;
      if (of(w, 'wolf').some((a) => a.trust < -0.3)) afraid++;
    }
    expect(chased).toBeGreaterThanOrEqual(4);
    expect(driven).toBeGreaterThanOrEqual(3);
    expect(afraid).toBe(driven);
  });

  it('đèn canh sáng ban đêm, tắt ban ngày; mưa to thì tắt', () => {
    const w = createWorld(7, 'steppe');
    let nights = 0;
    let lit = 0;
    until(w, 16, () => {
      const day = w.tick / TICKS_PER_DAY;
      if (hourFraction(day) > 0.4 && hourFraction(day) < 0.7) expect(w.shepherd!.lamp).toBe(false);
      if (w.tick % 400 !== 300) return;
      expect(daylight(day)).toBe(0);
      nights++;
      if (w.shepherd!.lamp) lit++;
    });
    expect(lit).toBeGreaterThanOrEqual(nights / 2);
    w.shepherd!.lamp = true;
    for (let k = 0; k < 12; k++) {
      w.weather.rain = 0.95;
      step(w);
    }
    expect(w.shepherd!.lamp).toBe(false);
  });

  it('sói ngại con cừu trong vùng đèn; quen đèn rồi thì bớt ngại', () => {
    const w = createWorld(7, 'steppe');
    const wolf = of(w, 'wolf')[0];
    const near = fold(w);
    expect(deterred(w, wolf, near)).toBe(0);
    w.shepherd!.lamp = true;
    const fresh = deterred(w, wolf, near);
    expect(fresh).toBeGreaterThan(0);
    expect(deterred(w, wolf, { x: near.x + WARY.lamp + 1, y: near.y })).toBe(0);
    Object.assign(wolf, { x: near.x + 5, y: near.y });
    for (let k = 0; k < 400; k++) getUsed(w, 4);
    expect(deterred(w, wolf, near)).toBeLessThan(fresh * 0.7);
  });

  it('mất cừu: tối đếm đàn mới biết, nhớ tên, thức canh đêm và tránh bãi đó', () => {
    const w = createWorld(7, 'steppe');
    until(w, 0.5);
    const s = w.shepherd!;
    const sheep = of(w, 'sheep')[0];
    const name = w.kin.get(sheep.id)!.given;
    grieve(w, sheep);
    w.animals = w.animals.filter((a) => a !== sheep);
    expect(s.lost).toBe(0);
    expect(badMemory(w, sheep.x, sheep.y)).toBe(0);
    let guarded = 0;
    until(w, 5, () => {
      w.weather.rain = 0;
      if (s.task === 'guard') guarded++;
    });
    expect(s.lost).toBe(1);
    expect(s.losses[0].name).toBe(name);
    expect(w.chronicle.some((e) => e.text.includes('đếm thiếu') && e.text.includes(name))).toBe(true);
    expect(guarded).toBeGreaterThan(40);
    expect(badMemory(w, sheep.x, sheep.y)).toBeGreaterThan(0.1);
    // Vài ngày sau thì nguôi, nhưng vẫn nhớ số đã mất.
    until(w, 14);
    if (!s.missing.length && s.lost === 1) expect(s.worry).toBeLessThan(0.2);
  });
});

describe('thú quen hoặc sợ người', () => {
  /** Người đứng yên ngoài đồng, con vật đứng cách đó `gap` ô */
  function meet(gap: number, species: Animal['species'] = 'deer') {
    const w = createWorld(7, 'steppe');
    const s = w.shepherd!;
    Object.assign(s, { inside: false, driving: false, task: 'watch' });
    Object.assign(s.body, { x: s.house.x + 3, y: s.house.y });
    const a = of(w, species)[0];
    for (let k = 0; k < 16; k++) {
      Object.assign(a, { x: s.body.x + Math.cos(k / 2.5) * gap, y: s.body.y + Math.sin(k / 2.5) * gap, energy: 0.8 });
      if (landBetween(w, a, s.body) && distance(a, s.house) > 3) break;
    }
    return { w, a, s };
  }

  it('lạ người thì tránh, quen rồi thì để người tới gần, bị xua thì tránh từ xa hơn', () => {
    const { w, a } = meet(4);
    expect(shyAway(w, a)).toBe(true);
    expect(a.intent).toBe('shy');
    expect(distance({ x: a.tx, y: a.ty }, w.shepherd!.body)).toBeGreaterThan(4);
    a.trust = 0.9;
    expect(shyAway(w, a)).toBe(false);
    const far = meet(8);
    expect(shyAway(far.w, far.a)).toBe(false);
    far.a.trust = -0.9;
    expect(shyAway(far.w, far.a)).toBe(true);
  });

  it('gặp người nhiều lần mà yên ổn thì quen dần; bị xe lướt sát thì sợ thêm; lâu ngày thì quên', () => {
    const { w, a, s } = meet(8);
    for (let k = 0; k < 120; k++) getUsed(w, 4);
    expect(a.trust).toBeGreaterThan(0.4);
    expect(nerves(a)).toBeLessThan(0.75);
    Object.assign(a, { x: s.body.x + 2, y: s.body.y });
    const before = a.trust;
    s.driving = true;
    for (let k = 0; k < 10; k++) getUsed(w, 4);
    expect(a.trust).toBeLessThan(before);
    shift(a, 5);
    expect(a.trust).toBe(WARY.most.deer);
  });

  it('chạy thật: có thú quen dần với người, và nơi không có người thì không con nào đổi', () => {
    const w = createWorld(2, 'steppe');
    until(w, 24);
    expect(w.animals.some((a) => a.trust > 0.3)).toBe(true);
    expect([...of(w, 'sheep'), ...of(w, 'dog')].every((a) => a.trust === 0)).toBe(true);
    const f = createWorld(2, 'forest');
    until(f, 3);
    expect(f.animals.every((a) => a.trust === 0)).toBe(true);
  });

  it('bản lưu 9.1 chưa có đèn và nỗi lo thì vẫn mở và chạy tiếp được', () => {
    const w = createWorld(7, 'steppe');
    until(w, 1);
    const saved = structuredClone(pack(w)) as any;
    for (const k of ['foe', 'rested', 'lamp', 'worry', 'driven', 'missing', 'losses', 'lost', 'told', 'befriended']) delete saved.shepherd[k];
    for (const a of saved.animals) delete a.trust;
    const back = unpack(saved);
    expect(back.shepherd).toMatchObject({ foe: 0, lamp: false, worry: 0, lost: 0, losses: [] });
    until(back, 3);
    expect(back.animals.every((a) => Number.isFinite(a.trust) && a.state !== (undefined as unknown as State))).toBe(true);
    expect(Number.isFinite(back.shepherd!.worry)).toBe(true);
  });
});
