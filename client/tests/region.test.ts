import { describe, expect, it } from 'vitest';
import { ALL_BIOMES, BIOMES, type Biome } from '../src/sim/biomes';
import { seasonOf } from '../src/sim/calendar';
import { DAYS_PER_YEAR, TICKS_PER_DAY } from '../src/sim/config';
import { airAt, cameFrom, forecast, massesAt, pressureAt, stormNumber, type AirMass } from '../src/sim/region';
import { pack, unpack } from '../src/sim/save';
import { createLands, createWorld, step } from '../src/sim/world';

const SEEDS = [1, 7, 42, 99];

/** Mỗi bão biển làm bản đồ nào thành bão, và lúc nào */
function visits(seed: number, years: number) {
  const hit = new Map<number, { storm: AirMass; at: Map<Biome, number> }>();
  for (let day = 0; day < years * DAYS_PER_YEAR; day += 0.05) {
    for (const b of ALL_BIOMES) {
      const { wet, lead } = airAt(seed, day, b);
      if (lead?.kind !== 'sea' || wet < BIOMES[b].stormAt[seasonOf(day)]) continue;
      const v = hit.get(lead.id) ?? { storm: lead, at: new Map() };
      if (!v.at.has(b)) v.at.set(b, day);
      hit.set(lead.id, v);
    }
  }
  return [...hit.values()];
}

describe('vùng chung', () => {
  it('bão biển đi từ bản đồ này sang bản đồ khác, tới nơi trễ hơn', () => {
    const storms = SEEDS.flatMap((s) => visits(s, 6).map((v) => ({ ...v, seed: s })));
    const travelled = storms.filter((v) => v.at.size > 1);
    expect(travelled.length).toBeGreaterThan(2);
    for (const { storm, at } of travelled) {
      const [first, second] = [...at].sort((a, b) => a[1] - b[1]);
      expect(second[1]).toBeGreaterThan(first[1]);
      expect(first[1]).toBeGreaterThan(storm.born);
    }
    // Đầm lầy gần biển nhất nên hứng nhiều bão nhất, núi tuyết ở sâu trong đất liền thì ít nhất.
    const count = (b: Biome) => storms.filter((v) => v.at.has(b)).length;
    expect(count('marsh')).toBeGreaterThan(count('steppe'));
    expect(count('marsh')).toBeGreaterThan(count('snow'));
    expect(travelled.some(({ storm, at }) => [...at].some(([b, day]) => cameFrom(storm, b, day) !== null))).toBe(true);
    expect(storms.every(({ storm, seed }) => stormNumber(seed, storm) >= 1)).toBe(true);
  }, 30_000);

  it('gió xoáy ngược chiều kim đồng hồ quanh áp thấp, và áp suất thấp nhất ở tâm', () => {
    let checked = 0;
    for (let day = 0; day < 200 && checked < 20; day += 0.5) {
      const list = massesAt(7, day);
      const low = list.find((a) => a.mass.kind === 'low' && a.amp > 12);
      if (!low || list.length > 1) continue;
      for (const b of ALL_BIOMES) {
        const { x, y } = BIOMES[b].geo;
        const far = Math.hypot(x - low.x, y - low.y);
        if (far < 30 || far > 250) continue;
        const { angle } = airAt(7, day, b);
        // Tích có hướng giữa vị trí và gió, trục y về nam: âm là ngược chiều kim đồng hồ.
        expect((x - low.x) * Math.sin(angle) - (y - low.y) * Math.cos(angle)).toBeLessThan(0);
        expect(pressureAt(list, low.x, low.y)).toBeLessThan(pressureAt(list, x, y));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(3);
  });

  it('cùng thời điểm thì bốn bản đồ thấy cùng một vùng, và trời đi theo vùng', () => {
    const lands = createLands(42);
    let wetInLow = 0;
    let wet = 0;
    for (let k = 0; k < 8 * TICKS_PER_DAY; k++) {
      for (const w of lands) {
        step(w);
        if (w.weather.kind !== 'rain') continue;
        wet++;
        if (w.weather.pressure < 1013) wetInLow++;
      }
    }
    expect(wet).toBeGreaterThan(100);
    expect(wetInLow / wet).toBeGreaterThan(0.75);
  }, 30_000);

  it('dự báo mưa đúng với lúc mưa thật', () => {
    const w = createWorld(7);
    let good = 0;
    let all = 0;
    while (w.tick < DAYS_PER_YEAR * TICKS_PER_DAY) {
      step(w);
      if (w.tick % 40 || w.weather.kind !== 'clear' || w.weather.brewing) continue;
      const day = w.tick / TICKS_PER_DAY;
      const f = forecast(7, day, 'forest', 'dry');
      if (!f || f.kind === 'drought' || f.after > 0.8) continue;
      const later = createLater(w, f.after + 0.1);
      all++;
      if (later !== 'clear') good++;
    }
    expect(all).toBeGreaterThan(5);
    expect(good / all).toBeGreaterThan(0.8);
  }, 60_000);

  it('bản lưu cũ chưa có áp suất vẫn mở được', () => {
    const old = structuredClone(pack(createWorld(3)));
    delete (old.weather as Partial<typeof old.weather>).pressure;
    delete (old.weather as Partial<typeof old.weather>).lift;
    const w = unpack(old);
    for (let k = 0; k < 300; k++) step(w);
    expect(w.weather.pressure).toBeGreaterThan(960);
    expect(Number.isFinite(w.weather.angle + w.weather.temp)).toBe(true);
  });
});

function createLater(w: ReturnType<typeof createWorld>, days: number) {
  const copy = unpack(structuredClone(pack(w)));
  for (let k = 0; k < days * TICKS_PER_DAY; k++) step(copy);
  return copy.weather.kind;
}
