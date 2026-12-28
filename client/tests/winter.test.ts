import { describe, expect, it } from 'vitest';
import { dayOf, hourFraction, seasonOf } from '../src/sim/calendar';
import { DAYS_PER_SEASON, DAYS_PER_YEAR, ICE, TICKS_PER_DAY } from '../src/sim/config';
import { flowField, tileAt } from '../src/sim/terrain';
import type { Intent, World } from '../src/sim/types';
import { step } from '../src/sim/world';
import { worldAt } from './worlds';

const WINTER = 3 * DAYS_PER_SEASON;
const run = (w: World, days: number, each?: () => void) => {
  for (let k = 0; k < days * TICKS_PER_DAY; k++) {
    step(w);
    each?.();
  }
};

describe('mặt hồ mùa đông', () => {
  it('đóng băng từ bờ ra, tan hết khi xuân ấm, và không con nào đứng trên nước', () => {
    const w = worldAt(42, WINTER * TICKS_PER_DAY);
    const { water, offshore } = w.terrain;
    const mean = (near: boolean) => {
      const tiles = [...w.ice.keys()].filter((i) => water[i] && (near ? offshore[i] === 1 : offshore[i] >= 5));
      return tiles.reduce((n, i) => n + w.ice[i], 0) / tiles.length;
    };
    const safe = () => {
      for (const a of w.animals) if (w.blocked[tileAt(a.x, a.y)]) throw new Error(`con ${a.id} đứng trên nước`);
    };
    run(w, 1.5, safe);
    expect(mean(true)).toBeGreaterThan(mean(false) * 1.3);
    run(w, 3, safe);
    expect(mean(true)).toBeGreaterThan(ICE.walk);
    run(w, 4.5, safe);
    expect(seasonOf(dayOf(w.tick))).toBe(0);
    expect(w.iceShare).toBe(0);
  }, 30_000);

  it('mạch nước ấm luôn mở và đi bộ tới được', () => {
    const w = worldAt(42, (WINTER + 4) * TICKS_PER_DAY);
    expect(w.springs.length).toBe(ICE.springs);
    const { dist } = flowField(w.blocked, w.springs);
    for (const i of w.terrain.land) expect(dist[i]).toBeLessThan(9999);
  }, 30_000);

  it('mỗi loài có cách kiếm nước và giữ ấm, hầu như không con nào chết khát', () => {
    const seen = new Map<Intent, Set<string>>();
    let thirst = 0;
    let most = 0;
    for (const seed of [7, 42]) {
      const w = worldAt(seed, WINTER * TICKS_PER_DAY);
      run(w, DAYS_PER_SEASON, () => {
        most = Math.max(most, w.animals.length);
        for (const cause of w.justDied.values()) if (cause === 'thirst') thirst++;
        for (const a of w.animals) if (a.intent) seen.set(a.intent, (seen.get(a.intent) ?? new Set()).add(a.species));
      });
    }
    // Chỉ thú lớn mới phá nổi băng.
    expect(seen.get('breakice')).toContain('deer');
    for (const s of seen.get('breakice')!) expect(['deer', 'wolf']).toContain(s);
    expect([...seen.get('snow')!]).toContain('rabbit');
    expect([...seen.get('warm')!]).toEqual(['rabbit']);
    expect([...seen.get('huddle')!]).toContain('deer');
    expect(seen.has('openwater') && seen.has('crossice')).toBe(true);
    expect(thirst).toBeLessThan(most * 0.05);
  }, 30_000);
});

describe('nguyên nhân thời tiết', () => {
  it('giông nhiệt chỉ nổ ra buổi chiều khi trời nóng ẩm; bão kia do vùng áp thấp mang tới', () => {
    const w = worldAt(42, 0);
    let since = -1;
    let heat = 0;
    let brought = 0;
    run(w, 7 * DAYS_PER_YEAR, () => {
      const now = w.weather;
      if (now.since === since) return;
      since = now.since;
      if (now.kind !== 'storm') return;
      if (now.cause !== 'heat') {
        brought++;
        expect(['low', 'sea', 'front']).toContain(now.cause);
        expect(now.pressure).toBeLessThan(1010);
      } else {
        heat++;
        const hour = hourFraction(dayOf(w.tick)) * 24;
        expect(hour).toBeGreaterThanOrEqual(12.9);
        expect(hour).toBeLessThanOrEqual(21.1);
      }
    });
    expect(heat).toBeGreaterThan(2);
    expect(brought).toBeGreaterThan(2);
  }, 60_000);
});
