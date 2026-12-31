import { describe, expect, it } from 'vitest';
import { spawn } from '../src/sim/animals';
import { distance } from '../src/sim/body';
import { hourFraction } from '../src/sim/calendar';
import { SETTLER, SIZE, SPIRIT, TICKS_PER_DAY } from '../src/sim/config';
import { cast } from '../src/sim/powers';
import { pack, unpack } from '../src/sim/save';
import { spawnFish, takeFish } from '../src/sim/settlers';
import { tileAt } from '../src/sim/terrain';
import { State, type World } from '../src/sim/types';
import { shyAway } from '../src/sim/wary';
import { createWorld, step } from '../src/sim/world';

const run = (w: World, ticks: number) => {
  for (let k = 0; k < ticks; k++) step(w);
};
const until = (w: World, ok: () => boolean, most = TICKS_PER_DAY * 16) => {
  for (let k = 0; k < most; k++) {
    if (ok()) return true;
    step(w);
  }
  return ok();
};
const LANDS = ['forest', 'marsh', 'snow'] as const;
const hour = (w: World) => hourFraction(w.tick / TICKS_PER_DAY);

describe('tiều phu, người đánh cá, kiểm lâm', () => {
  it('mỗi bản đồ một người, nhà ở chỗ khô ráo; thảo nguyên thì vẫn là người chăn cừu', () => {
    const kinds = { forest: 'woodcutter', marsh: 'fisher', snow: 'ranger' };
    for (const biome of LANDS) {
      for (const seed of [1, 2, 3, 4]) {
        const w = createWorld(seed, biome);
        const s = w.settler!;
        expect(s.kind).toBe(kinds[biome]);
        expect(w.terrain.water[tileAt(s.house.x, s.house.y)]).toBe(0);
        expect(!!s.pier, `${biome} ${seed}`).toBe(biome === 'marsh');
      }
    }
    const w = createWorld(1, 'steppe');
    expect(w.settler).toBeNull();
    expect(w.shepherd).not.toBeNull();
  });

  it('đêm nào cũng ngủ ở nhà, và không ai đứng dưới nước', () => {
    for (const biome of LANDS) {
      const w = createWorld(5, biome);
      let late = 0;
      let nights = 0;
      for (let k = 0; k < TICKS_PER_DAY * 24; k++) {
        step(w);
        const s = w.settler!;
        if (!s.inside && !s.afloat) expect(w.blocked[tileAt(s.body.x, s.body.y)]).toBe(0);
        if (s.afloat) expect(w.terrain.water[tileAt(s.body.x, s.body.y)]).toBe(1);
        if (hour(w) < 0.004) {
          nights++;
          if (!s.inside) late++;
        }
      }
      expect(nights).toBeGreaterThan(5);
      expect(late, biome).toBeLessThanOrEqual(1);
    }
  });

  it('tiều phu chỉ chặt cây già, mang củi về, rồi trồng cây non ở chỗ đã chặt', () => {
    const w = createWorld(1, 'forest');
    const s = w.settler!;
    let before = Float32Array.from(w.tree);
    let felled = 0;
    let count = 0;
    until(w, () => {
      if (s.count > count) {
        const at = tileAt(s.body.x + Math.cos(s.body.heading), s.body.y + Math.sin(s.body.heading));
        const gone = [...before.keys()].filter((i) => before[i] > 0.3 && w.tree[i] === 0 && distance({ x: (i % SIZE) + 0.5, y: Math.floor(i / SIZE) + 0.5 }, s.body) < 1.6);
        expect(at).toBeGreaterThan(0);
        for (const i of gone) expect(before[i]).toBeGreaterThanOrEqual(SETTLER.wood.ripe - 0.02);
        felled += gone.length;
        count = s.count;
      }
      before = Float32Array.from(w.tree);
      return s.count >= 3;
    });
    expect(felled).toBeGreaterThanOrEqual(3);
    expect(s.load).toBeGreaterThan(0);
    const stock = s.stock;
    expect(until(w, () => s.inside)).toBe(true);
    expect(s.stock).toBeGreaterThan(stock);
    expect(until(w, () => s.task === 'plant' && s.patient >= 1)).toBe(true);
    let young = 0;
    for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) if (Math.abs(w.tree[tileAt(s.bare!.x + x, s.bare!.y + y)] - 0.07) < 0.03) young++;
    expect(young).toBeGreaterThan(0);
  });

  it('người đánh cá chèo thuyền ra hồ, vớt bớt cá rồi về; hồ đóng băng thì ở nhà vá lưới', () => {
    const w = createWorld(1, 'marsh');
    const s = w.settler!;
    expect(until(w, () => s.task === 'fish')).toBe(true);
    expect(distance(s.body, s.pier!)).toBeGreaterThan(3);
    const { stock } = s;
    expect(until(w, () => s.load > 0)).toBe(true);
    expect(Math.min(...w.marsh!.fish)).toBeLessThan(0.8);
    expect(until(w, () => s.inside)).toBe(true);
    expect(s.stock).toBeGreaterThan(stock - 0.05);
    expect(s.boat).toMatchObject({ x: s.pier!.bx, y: s.pier!.by });
    let mended = 0;
    for (let k = 0; k < TICKS_PER_DAY * 24; k++) {
      step(w);
      if (s.task === 'mend') mended++;
      if (s.task === 'row' || s.task === 'fish') expect(w.iceShare).toBe(0);
    }
    expect(mended).toBeGreaterThan(0);
  });

  it('cá vơi đi khi bị bắt, để yên thì sinh sôi lại', () => {
    const w = createWorld(2, 'marsh');
    const at = w.settler!.boat!;
    for (let k = 0; k < 6; k++) takeFish(w, at, 0.3);
    const low = Math.min(...w.marsh!.fish);
    expect(low).toBeLessThan(0.15);
    for (let k = 0; k < 60; k++) spawnFish(w);
    expect(Math.min(...w.marsh!.fish)).toBeGreaterThan(0.95);
  });

  it('diệc và ếch tránh người', () => {
    const w = createWorld(3, 'marsh');
    const s = w.settler!;
    s.inside = false;
    const heron = w.animals.find((a) => a.species === 'heron')!;
    Object.assign(s.body, { x: heron.x + 2, y: heron.y });
    expect(shyAway(w, heron)).toBe(true);
    expect(heron.state).toBe(State.Flee);
    expect(distance({ x: heron.tx, y: heron.ty }, s.body)).toBeGreaterThan(distance(heron, s.body));
    s.inside = true;
    expect(shyAway(w, heron)).toBe(false);
  });

  it('kiểm lâm tìm tới con vật kiệt sức và cho nó ăn', () => {
    let saved = 0;
    for (const seed of [1, 2, 3, 5]) {
      const w = createWorld(seed, 'snow');
      const s = w.settler!;
      until(w, () => !s.inside && s.task === 'patrol' && hour(w) < 0.4);
      const deer = w.animals.filter((a) => a.species === 'deer').sort((a, b) => distance(a, s.body) - distance(b, s.body))[0];
      Object.assign(deer, { x: s.body.x + 3, y: s.body.y, energy: 0.1, water: 0.8, state: State.Rest, tx: s.body.x + 3, ty: s.body.y });
      if (w.blocked[tileAt(deer.x, deer.y)]) continue;
      until(w, () => s.total > 0, 90);
      if (s.last && deer.energy > 0.5) {
        saved++;
        expect(deer.trust).toBeGreaterThan(0);
        expect(w.kin.get(deer.id)!.events.some((e) => e.text.includes(s.name))).toBe(true);
      }
    }
    expect(saved).toBeGreaterThanOrEqual(3);
  });

  it('điềm lạ ở chỗ đang làm khiến nơi đó thành chốn thiêng, một năm không ai đụng tới', () => {
    const w = createWorld(1, 'forest');
    const s = w.settler!;
    until(w, () => s.count >= 1);
    const grove = { ...s.patch! };
    w.spirit = SPIRIT.max;
    expect(cast(w, 'ward', grove, spawn)).toBeNull();
    expect(s.taboo).toHaveLength(1);
    expect(w.chronicle.some((e) => e.text.includes('thiêng'))).toBe(true);
    const { r } = s.taboo[0];
    run(w, SETTLER.every);
    for (let k = 0; k < TICKS_PER_DAY * 14; k++) {
      step(w);
      if (s.task === 'fell' && s.goal) expect(distance(s.goal, grove)).toBeGreaterThanOrEqual(r);
    }
  });

  it('sương mù giữ họ ở trong nhà', () => {
    for (const biome of LANDS) {
      const w = createWorld(2, biome);
      const s = w.settler!;
      expect(s.inside).toBe(true);
      w.spirit = SPIRIT.max;
      expect(cast(w, 'mist', s.house, spawn)).toBeNull();
      for (let k = 0; k < SPIRIT.mistDays * TICKS_PER_DAY - 5; k++) {
        step(w);
        expect(s.inside, biome).toBe(true);
      }
    }
  });

  it('lưu và mở lại vẫn y nguyên; bản lưu cũ chưa có người thì có người dọn tới', () => {
    for (const biome of LANDS) {
      const w = createWorld(4, biome);
      run(w, 500);
      const again = unpack(structuredClone(pack(w)));
      run(w, 300);
      run(again, 300);
      expect(again.settler).toEqual(w.settler);
      expect(again.animals.length).toBe(w.animals.length);
      const old = structuredClone(pack(w)) as unknown as { settler?: unknown; marsh: { fish?: unknown } | null };
      delete old.settler;
      if (old.marsh) delete old.marsh.fish;
      const opened = unpack(old as never);
      expect(opened.settler!.name).toBe(w.settler!.name);
      expect(opened.chronicle.at(-1)!.text).toMatch(/dọn tới sống/);
      run(opened, 200);
    }
  });
});
