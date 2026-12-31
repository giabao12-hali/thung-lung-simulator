import { describe, expect, it } from 'vitest';
import { spawn } from '../src/sim/animals';
import { distance } from '../src/sim/body';
import { hourFraction } from '../src/sim/calendar';
import { OMEN, SIZE, SPIRIT, TICKS_PER_DAY } from '../src/sim/config';
import { forceActivity } from '../src/sim/debug';
import { heed, mellow, misty, resent, stanceOf, temperOf } from '../src/sim/omens';
import type { Power } from '../src/sim/powerlist';
import { cast, type Aim } from '../src/sim/powers';
import { pack, unpack } from '../src/sim/save';
import type { World } from '../src/sim/types';
import { hunterSight, preySight } from '../src/sim/water';
import { createWorld, step } from '../src/sim/world';

const run = (w: World, ticks: number) => {
  for (let k = 0; k < ticks; k++) step(w);
};
/** Chạy tới giờ này trong ngày, vào một ngày xuân ấm */
const morning = (seed: number, hour = 0.42) => {
  const w = createWorld(seed, 'steppe');
  run(w, TICKS_PER_DAY * 4);
  while (hourFraction(w.tick / TICKS_PER_DAY) < hour || hourFraction(w.tick / TICKS_PER_DAY) > hour + 0.02) step(w);
  return w;
};
const use = (w: World, power: Power, aim: Aim) => {
  w.spirit = SPIRIT.max;
  return cast(w, power, aim, spawn);
};
const fold = (w: World) => ({ x: (w.flock!.fold % SIZE) + 0.5, y: Math.floor(w.flock!.fold / SIZE) + 0.5 });

describe('thái độ và điềm báo', () => {
  it('mỗi người một tính khí; mất cừu thì giận, để yên thì nguôi về tính cũ', () => {
    const tempers = Array.from({ length: 30 }, (_, seed) => temperOf({ seed }));
    expect(Math.min(...tempers)).toBeLessThan(0.2);
    expect(Math.max(...tempers)).toBeGreaterThan(0.36);
    const w = morning(1);
    const s = w.shepherd!;
    resent(w, s, 1);
    expect(stanceOf(s)).toBe('hateful');
    expect(w.chronicle.at(-1)!.text).toMatch(/căm ghét/);
    for (let k = 0; k < 150; k++) mellow(w, s);
    expect(s.grudge).toBeCloseTo(temperOf(w), 1);
  });

  it('gieo cỏ ở bãi làm nguôi giận, dùng lại thì kém thiêng; ở xa thì không ai thấy', () => {
    const w = morning(2);
    const s = w.shepherd!;
    s.grudge = 0.9;
    const near = { x: w.flock!.px, y: w.flock!.py };
    expect(use(w, 'sow', near)).toBeNull();
    const first = 0.9 - s.grudge;
    expect(first).toBeCloseTo(OMEN.calms.sow, 5);
    s.grudge = 0.9;
    use(w, 'sow', near);
    expect(0.9 - s.grudge).toBeCloseTo(first * OMEN.wears, 5);
    s.grudge = 0.9;
    const told = w.chronicle.length;
    heed(w, 'sow', { x: near.x > SIZE / 2 ? 3 : SIZE - 3, y: near.y });
    expect(s.grudge).toBe(0.9);
    expect(w.chronicle.length).toBe(told);
  });

  it('chữa cho sói trước mặt người thì người nguôi giận', () => {
    const w = morning(3);
    const s = w.shepherd!;
    s.grudge = 0.8;
    const wolf = w.animals.find((a) => a.species === 'wolf')!;
    Object.assign(wolf, { x: s.body.x + 3, y: s.body.y });
    expect(use(w, 'heal', { x: -1, y: -1, id: wolf.id })).toBeNull();
    expect(s.grudge).toBeCloseTo(0.8 - OMEN.calms.wolf, 5);
  });

  it('sương mù giữ người ở trong nhà, tan rồi thì lại ra ngoài', () => {
    for (const seed of [1, 2, 5]) {
      const w = morning(seed);
      const s = w.shepherd!;
      expect(use(w, 'mist', s.house)).toBeNull();
      // Từ ngoài đồng đi bộ về nhà có khi mất nửa ngày.
      for (let k = 0; k < 260 && !s.inside; k++) step(w);
      expect(s.inside, `${seed}`).toBe(true);
      while (misty(w, s.house)) {
        step(w);
        expect(s.inside).toBe(true);
      }
      let out = false;
      for (let k = 0; k < 800 && !out; k++) {
        step(w);
        out = !s.inside;
      }
      expect(out, `${seed}`).toBe(true);
    }
  });

  it('sương che mắt thú ở trong đó, không ảnh hưởng ra ngoài', () => {
    const w = createWorld(42);
    const at = { x: 40, y: 40 };
    w.miracles.push({ kind: 'mist', ...at, r: 9, until: w.tick + 100 });
    expect(preySight(w, at)).toBeLessThan(preySight(w, { x: 60, y: 60 }));
    expect(hunterSight(w, at)).toBeLessThan(hunterSight(w, { x: 60, y: 60 }));
    expect(hunterSight(w, { x: 60, y: 60 })).toBe(hunterSight(w));
  });

  it('sét đánh gần làm người trốn trong nhà; đang căm ghét thì còn nghĩ lại', () => {
    for (const grudge of [0.1, 0.9]) {
      const w = morning(5);
      const s = w.shepherd!;
      s.grudge = grudge;
      heed(w, 'bolt', { x: s.house.x + 4, y: s.house.y });
      if (grudge > 0.5) expect(s.grudge).toBeLessThan(grudge);
      else expect(s.grudge).toBe(grudge);
      for (let k = 0; k < 260 && !s.inside; k++) step(w);
      expect(s.inside).toBe(true);
    }
  });

  it('người căm ghét đi tìm bầy sói và xua chúng; không giết khi bầy còn ít', () => {
    let reached = 0;
    for (const seed of [3, 6, 12, 14, 21, 23]) {
      const w = morning(seed, 0.36);
      const s = w.shepherd!;
      const wolves = w.animals.filter((a) => a.species === 'wolf');
      const few = new Set(wolves.slice(OMEN.cull.spares).map((a) => a.id));
      w.animals = w.animals.filter((a) => !few.has(a.id));
      const before = s.driven;
      if (forceActivity(w, 'shepherdRaid') === null) continue;
      expect(stanceOf(s)).toBe('hateful');
      for (let k = 0; k < 160 && s.driven === before; k++) step(w);
      if (s.driven > before) reached++;
      expect(s.culled).toBe(0);
    }
    expect(reached).toBeGreaterThanOrEqual(3);
  });

  it('lưu và mở lại vẫn y nguyên; bản lưu cũ chưa có thái độ thì theo tính khí', () => {
    const w = morning(7);
    resent(w, w.shepherd!, 0.3);
    use(w, 'mist', w.shepherd!.house);
    const again = unpack(structuredClone(pack(w)));
    run(w, 300);
    run(again, 300);
    expect(again.shepherd).toEqual(w.shepherd);
    expect(distance(again.shepherd!.body, w.shepherd!.body)).toBe(0);
    const old = structuredClone(pack(w)) as unknown as { shepherd: Record<string, unknown> };
    for (const k of ['grudge', 'signs', 'sign', 'hideUntil', 'toldStance', 'raided', 'culled']) delete old.shepherd[k];
    const opened = unpack(old as never);
    expect(opened.shepherd!.grudge).toBe(temperOf(w));
    expect(opened.shepherd!.signs).toEqual([]);
    run(opened, 50);
    expect(fold(opened)).toEqual(fold(w));
  });
});
