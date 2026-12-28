import { describe, expect, it } from 'vitest';
import { DAYS_PER_SEASON, RIVER, SIZE, TICKS_PER_DAY } from '../src/sim/config';
import { createTerrain, flowField, tileAt } from '../src/sim/terrain';
import { step } from '../src/sim/world';
import { worldAt } from './worlds';

const SEEDS = [1, 7, 42, 99, 109, 2024, 5, 13, 21, 500];

describe('sông', () => {
  it('chảy xuống dốc, liền cạnh, từ núi tới hồ', () => {
    for (const seed of SEEDS) {
      const t = createTerrain(seed);
      const isRiver = [...t.river.keys()].filter((i) => t.river[i]);
      const heads = isRiver.filter((i) => !isRiver.some((j) => t.downstream[j] === i));
      expect(heads.length).toBe(RIVER.count);
      for (const head of heads) {
        let i = head;
        for (let n = 0; t.river[i]; n++) {
          if (n > 500) throw new Error(`hạt giống ${seed}: sông chảy vòng tròn`);
          const next = t.downstream[i];
          expect([1, SIZE]).toContain(Math.abs(next - i));
          if (t.river[next]) expect(t.riverTop[next]).toBeLessThanOrEqual(t.riverTop[i]);
          i = next;
        }
        expect(t.water[i]).toBe(1);
      }
    }
  });

  it('không cắt rời mảnh đất nào, mỗi con sông đều có chỗ cạn', () => {
    for (const seed of SEEDS) {
      const t = createTerrain(seed);
      const { dist } = flowField(t.water, [t.land[0]]);
      for (const i of [...t.land, ...t.fords]) expect(dist[i]).toBeLessThan(9999);
      expect(t.fords.length).toBeGreaterThanOrEqual(RIVER.count);
    }
  });

  it('con vật lội qua chỗ cạn, không đứng giữa lòng sông; cây không mọc dưới nước', () => {
    // Xuân đầu của thế giới này không có nước lớn chặn đường.
    const w = worldAt(7, 0);
    const crossed = new Set<number>();
    for (let k = 0; k < DAYS_PER_SEASON * TICKS_PER_DAY; k++) {
      step(w);
      for (const a of w.animals) {
        const r = w.terrain.river[tileAt(a.x, a.y)];
        if (r === 1) throw new Error(`con ${a.id} đứng giữa lòng sông`);
        if (r === 2) crossed.add(a.id);
      }
    }
    expect(crossed.size).toBeGreaterThan(5);
    for (const i of w.terrain.fords) expect(w.tree[i] + w.grass[i]).toBe(0);
  }, 30_000);

  it('mùa đông sông đóng băng chậm hơn hồ, chỗ cạn vẫn chảy', () => {
    const w = worldAt(42, 3 * DAYS_PER_SEASON * TICKS_PER_DAY);
    for (let k = 0; k < 2 * TICKS_PER_DAY; k++) step(w);
    const { water, river, fords, offshore } = w.terrain;
    const mean = (r: number) => {
      const tiles = [...w.ice.keys()].filter((i) => water[i] && river[i] === r && offshore[i] === 1);
      return tiles.reduce((n, i) => n + w.ice[i], 0) / tiles.length;
    };
    expect(mean(1)).toBeLessThan(mean(0) * 0.7);
    for (const i of fords) expect(w.ice[i]).toBe(0);
  }, 30_000);
});
