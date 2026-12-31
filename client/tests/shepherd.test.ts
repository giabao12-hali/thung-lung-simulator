import { describe, expect, it } from 'vitest';
import { distance, move, setTarget } from '../src/sim/body';
import { hourFraction, nightsOf } from '../src/sim/calendar';
import { SHEPHERD_ID, SIZE, SUN_DAYS, TICKS_PER_DAY } from '../src/sim/config';
import { findActivity } from '../src/sim/debug';
import { HOUSE, inYard } from '../src/sim/obstacles';
import { State, type ShepherdTask, type World } from '../src/sim/types';
import { pack, unpack } from '../src/sim/save';
import { createWorld, step } from '../src/sim/world';

const until = (w: World, day: number, each?: () => void) => {
  while (w.tick < day * TICKS_PER_DAY) {
    step(w);
    each?.();
  }
};

describe('người chăn cừu', () => {
  it('chỉ thảo nguyên có người và nhà; nhà ở gần lán, trên đất khô', () => {
    for (const biome of ['forest', 'marsh', 'snow'] as const) expect(createWorld(7, biome).shepherd).toBeNull();
    for (let seed = 1; seed <= 12; seed++) {
      const w = createWorld(seed, 'steppe');
      const { house, body } = w.shepherd!;
      const c = { x: (w.flock!.fold % SIZE) + 0.5, y: Math.floor(w.flock!.fold / SIZE) + 0.5 };
      expect(distance(house, c)).toBeGreaterThan(15);
      expect(distance(house, c)).toBeLessThan(20);
      const i = Math.floor(house.y) * SIZE + Math.floor(house.x);
      expect(w.terrain.water[i] || w.terrain.river[i]).toBeFalsy();
      expect(w.animals).not.toContain(body);
    }
  });

  it('một ngày đẹp trời: dậy mở cổng, dắt đàn ra, trông, đếm cừu, tối ngủ trong nhà', () => {
    const w = createWorld(7, 'steppe');
    const order: ShepherdTask[] = [];
    const asleep: boolean[] = [];
    let drove = 0;
    until(w, 4 * SUN_DAYS - 0.5, () => {
      const s = w.shepherd!;
      // Sói tới thì bỏ dở việc để ra xua, xong lại làm tiếp.
      if (s.task !== 'chase' && s.task !== 'light' && order.at(-1) !== s.task) order.push(s.task);
      if (s.driving) drove++;
      const hour = hourFraction(w.tick / TICKS_PER_DAY);
      if (w.tick > TICKS_PER_DAY && hour > 0.07 && hour < 0.1) asleep.push(s.inside);
    });
    expect(order.join(' ')).toContain('gate lead watch count home');
    expect(drove).toBeGreaterThan(50);
    expect(asleep.length).toBeGreaterThan(0);
    expect(asleep.filter((x) => x).length / asleep.length).toBeGreaterThan(0.6);
  });

  it('cỏ khô chỉ tăng khi người gánh cỏ về; cỏ ngoài đồng ngắn đi đúng chỗ cắt', () => {
    const w = createWorld(7, 'steppe');
    let grown = 0;
    let cut = 0;
    let loads = 0;
    let hay = w.flock!.hay;
    let before = w.shepherd!.loads;
    until(w, 14, () => {
      const s = w.shepherd!;
      const now = w.flock!.hay;
      if (now > hay + 1e-9) {
        grown++;
        expect(s.loads).toBeGreaterThan(before);
      }
      if (s.loads > before) loads++;
      if (s.task === 'mow' && s.load > 0) cut = Math.max(cut, s.load);
      [hay, before] = [now, s.loads];
    });
    expect(loads).toBeGreaterThan(1);
    expect(grown).toBeGreaterThan(1);
    expect(cut).toBeGreaterThan(0.05);
  });

  it('cắt tới đâu cỏ ngắn tới đó', () => {
    const w = createWorld(7, 'steppe');
    const s = w.shepherd!;
    const heights: number[] = [];
    until(w, 14, () => {
      if (s.task !== 'mow' || !s.patch || s.load < 0.1) return;
      const i = Math.floor(s.body.y) * SIZE + Math.floor(s.body.x);
      if (w.terrain.river[i] || w.blocked[i]) return;
      heights.push(w.grass[i]);
    });
    expect(heights.length).toBeGreaterThan(3);
    expect(heights.reduce((a, b) => a + b, 0) / heights.length).toBeLessThan(0.3);
  });
  it('mưa to thì bỏ dở việc về trú trong nhà', () => {
    const w = createWorld(7, 'steppe');
    until(w, 1.3);
    expect(w.shepherd!.inside).toBe(false);
    for (let k = 0; k < 200; k++) {
      w.weather.rain = 0.9;
      step(w);
    }
    expect(w.shepherd!.inside).toBe(true);
  });

  it('con vật không đi xuyên qua nhà', () => {
    for (const species of ['sheep', 'wolf', 'deer', 'rabbit'] as const) {
      const w = createWorld(7, 'steppe');
      const { house } = w.shepherd!;
      const a = w.animals.find((b) => b.species === species)!;
      w.animals = [a];
      Object.assign(a, { x: house.x - 4, y: house.y + 0.1 });
      setTarget(a, State.Travel, house.x + 4, house.y + 0.1);
      let near = 9;
      for (let k = 0; k < 200 && Math.hypot(a.x - a.tx, a.y - a.ty) > 0.4; k++) {
        move(w, a, 0.1);
        near = Math.min(near, distance(a, house));
      }
      expect(near).toBeGreaterThan(HOUSE.r);
      expect(Math.hypot(a.x - a.tx, a.y - a.ty)).toBeLessThan(0.5);
    }
  });

  it('đàn cừu có trọn buổi ngoài đồng: từ trưa tới chiều hầu hết đã ra khỏi lán', () => {
    for (const seed of [7, 42, 99]) {
      const w = createWorld(seed, 'steppe');
      const days = new Map<number, { out: number; all: number }>();
      until(w, 5 * SUN_DAYS, () => {
        const day = w.tick / TICKS_PER_DAY;
        const hour = hourFraction(day) * 24;
        if (!w.flock!.out || hour < 11 || hour > 17 || w.tick % 5) return;
        const seen = days.get(nightsOf(day)) ?? { out: 0, all: 0 };
        days.set(nightsOf(day), seen);
        for (const a of w.animals) if (a.species === 'sheep') {
          seen.all++;
          if (!inYard(w, a)) seen.out++;
        }
      });
      // Hôm nào sói rình sát lán thì cả đàn không dám ra, nên chỉ đòi phần lớn các ngày.
      const good = [...days.values()].filter((d) => d.out / d.all > 0.8).length;
      expect(good, `hạt giống ${seed}`).toBeGreaterThanOrEqual(3);
    }
  });

  it('bản lưu từ lúc nhà còn sát lán, chưa có xe: nhà dời ra xa và có xe', () => {
    const w = createWorld(7, 'steppe');
    until(w, 1);
    const saved = structuredClone(pack(w)) as any;
    delete saved.shepherd.van;
    saved.shepherd.house = { x: saved.shepherd.house.x + 9, y: saved.shepherd.house.y, dir: 0 };
    const back = unpack(saved);
    expect(back.shepherd!.van).toBeDefined();
    expect(back.shepherd!.house).toEqual(w.shepherd!.house);
    until(back, 3);
  });

  it('Debug tìm được người đang làm việc', () => {
    const w = createWorld(7, 'steppe');
    until(w, 0.6);
    expect(findActivity(w, 'shepherdOut', 0)).toBe(SHEPHERD_ID);
  });

  it('bản lưu cũ chưa có người thì có người dọn tới; lưu rồi mở lại vẫn y hệt', () => {
    const w = createWorld(7, 'steppe');
    until(w, 3.3);
    const old = structuredClone(pack(w)) as unknown as Record<string, unknown>;
    delete old.shepherd;
    const back = unpack(old as never);
    expect(back.shepherd).not.toBeNull();
    expect(back.chronicle.some((e) => e.text.includes('người chăn cừu'))).toBe(true);
    until(back, 4);

    const again = unpack(structuredClone(pack(w)));
    until(w, 5);
    until(again, 5);
    expect(again.shepherd).toEqual(w.shepherd);
    expect(again.animals.length).toBe(w.animals.length);
  });
});
