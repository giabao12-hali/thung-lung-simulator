import { describe, expect, it } from 'vitest';
import { hourFraction, dayOf } from '../src/sim/calendar';
import { DAYS_PER_SEASON, RIVER, SUN_DAYS, TICKS_PER_DAY } from '../src/sim/config';
import { pack, unpack } from '../src/sim/save';
import { hunterSight, preySight } from '../src/sim/water';
import { setWeather } from '../src/sim/weather';
import { step } from '../src/sim/world';
import { worldAt } from './worlds';

const summer = () => {
  const w = worldAt(42, (DAYS_PER_SEASON + 1) * TICKS_PER_DAY);
  Object.assign(w.weather, { river: 0, lake: 0, runoff: 0, heat: 0, flood: false });
  return w;
};

describe('vòng nước', () => {
  it('mưa tạnh rồi sông mới đạt đỉnh, hồ dâng sau sông, rồi cả hai rút', () => {
    const w = summer();
    setWeather(w, 'storm');
    const start = w.tick;
    w.weather.until = start + TICKS_PER_DAY * 0.4;
    let river = [0, -1];
    let lake = [0, -1];
    let rainEnds = 0;
    for (let k = 0; k < 5 * TICKS_PER_DAY; k++) {
      if (w.tick >= start + TICKS_PER_DAY * 0.4 && w.weather.kind !== 'clear') setWeather(w, 'clear', 9);
      step(w);
      if (w.weather.rain > 0.5) rainEnds = w.tick;
      if (w.weather.river > river[1]) river = [w.tick, w.weather.river];
      if (w.weather.lake > lake[1]) lake = [w.tick, w.weather.lake];
    }
    expect(river[1]).toBeGreaterThan(0.3);
    expect(river[0]).toBeGreaterThan(rainEnds);
    expect(lake[0]).toBeGreaterThan(river[0]);
    expect(lake[1]).toBeLessThan(river[1]);
    expect(w.weather.river).toBeLessThan(0.05);
  });

  it('nước lớn thì không con nào quyết định sang sông, kể cả khi mưa đã tạnh', () => {
    const crossings = (river: number) => {
      const w = summer();
      setWeather(w, 'clear', 9);
      // Đủ lâu để thế nào cũng có con muốn sang sông.
      const going = new Set<number>();
      const before = new Set(w.animals.filter((a) => a.intent === 'ford' || a.intent === 'wade').map((a) => a.id));
      for (let k = 0; k < 5 * TICKS_PER_DAY; k++) {
        w.weather.runoff = river;
        w.weather.river = river;
        step(w);
        for (const a of w.animals) if (a.intent === 'ford' && !before.has(a.id)) going.add(a.id);
      }
      return going.size;
    };
    expect(crossings(1)).toBe(0);
    expect(crossings(0)).toBeGreaterThan(0);
    expect(RIVER.tooHigh).toBeLessThan(1);
  });

  it('tuyết đọng cả đông, tan vào xuân và làm sông dâng dù trời không mưa', () => {
    const w = summer();
    setWeather(w, 'clear', 9);
    w.weather.pack = 1.4;
    for (let k = 0; k < TICKS_PER_DAY; k++) step(w);
    expect(w.weather.pack).toBeLessThan(0.3);
    expect(w.weather.river).toBeGreaterThan(0.3);
  });
});

describe('sương mù', () => {
  it('có vào gần sáng khi ẩm và lặng gió, tan trước trưa; gió lớn thì không có', () => {
    const night = (wind: number) => {
      const w = summer();
      setWeather(w, 'clear', 9);
      const seen = new Map<number, number>();
      for (let k = 0; k < SUN_DAYS * TICKS_PER_DAY; k++) {
        Object.assign(w.weather, { humid: 1, dryDays: 0, temp: 12, wind, cloud: 0.1 });
        step(w);
        seen.set(Math.floor(hourFraction(dayOf(w.tick)) * 24), w.weather.fog);
      }
      return seen;
    };
    const calm = night(0.2);
    expect(calm.get(6)).toBeGreaterThan(0.6);
    expect(calm.get(12)).toBeLessThan(0.1);
    expect(calm.get(18)).toBeLessThan(0.1);
    expect(night(0.6).get(6)).toBeLessThan(0.05);
  });

  it('che mắt cả hai phía, và bản lưu cũ chưa có sương vẫn mở được', () => {
    const w = summer();
    w.weather.rain = 0;
    w.weather.fog = 1;
    expect(preySight(w)).toBeLessThan(0.8);
    expect(hunterSight(w)).toBeLessThan(0.8);
    const old = structuredClone(pack(w));
    for (const k of ['river', 'runoff', 'pack', 'flood', 'fog', 'fogUntil'] as const) delete (old.weather as Partial<typeof old.weather>)[k];
    const back = unpack(old);
    for (let k = 0; k < 50; k++) step(back);
    expect(Number.isFinite(back.weather.river + back.weather.lake + back.weather.fog)).toBe(true);
  });
});
