import { describe, expect, it } from 'vitest';
import { ALL_BIOMES } from '../src/sim/biomes';
import { DAYS_PER_YEAR, SPIRIT, TICKS_PER_DAY } from '../src/sim/config';
import { DAILY, deathsOf, merge, SEASONAL, sumUp, type Row, type Tally } from '../src/sim/ledger';
import { cast } from '../src/sim/powers';
import { pack, unpack } from '../src/sim/save';
import { spawn } from '../src/sim/animals';
import type { World } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';

const run = (w: World, days: number) => {
  for (const end = w.tick + Math.round(days * TICKS_PER_DAY); w.tick < end; ) step(w);
};
const balanced = (t: Tally) => t.from + t.born + t.came + t.called - deathsOf(t) === t.to;

/** Mọi trang đều khớp, nối liền nhau và khớp với số đếm mỗi ngày */
function check(w: World) {
  const { rows } = w.books!;
  rows.forEach((r, k) => {
    for (const [s, t] of Object.entries(r.species)) {
      expect(balanced(t), `${w.biome} ${s} ngày ${r.from}-${r.to}: ${JSON.stringify(t)}`).toBe(true);
      expect(Object.values(t.by).reduce((n, v) => n + v, 0)).toBe(t.died.hunted ?? 0);
      if (k) expect(t.from).toBe(rows[k - 1].species[s as 'rabbit']!.to);
      expect(t.to).toBe(w.history.find((h) => h.day === r.to)!.counts[s as 'rabbit']);
    }
    if (k) expect(r.from).toBe(rows[k - 1].to);
  });
}

describe('sổ sinh tử', () => {
  it.each(ALL_BIOMES)('%s: mỗi ngày, số đầu + sinh + tới - chết = số cuối', (biome) => {
    const w = createWorld(42, biome);
    run(w, DAYS_PER_YEAR + 2);
    expect(w.books!.rows.length).toBe(DAYS_PER_YEAR + 2);
    check(w);
    const year = sumUp(w.books!.rows, 0, DAYS_PER_YEAR)!;
    for (const t of Object.values(year.species)) expect(balanced(t)).toBe(true);
    expect(year.climate.low).toBeLessThan(year.climate.temp);
    expect(year.climate.high).toBeGreaterThan(year.climate.temp);
  }, 60_000);

  it('ghi sổ không làm đổi diễn biến của thế giới', () => {
    const [a, b] = [createWorld(7, 'steppe'), createWorld(7, 'steppe')];
    b.books = null;
    run(a, 20);
    run(b, 20);
    expect({ ...a, books: null }).toEqual(b);
  }, 60_000);

  it('đàn người chơi gọi tới được ghi riêng', () => {
    const w = createWorld(42);
    run(w, 1.5);
    w.spirit = SPIRIT.max;
    const i = w.terrain.land[Math.floor(w.terrain.land.length / 2)];
    expect(cast(w, 'call', { x: (i % 96) + 0.5, y: Math.floor(i / 96) + 0.5, species: 'wolf' }, spawn)).toBeNull();
    run(w, 1);
    check(w);
    expect(w.books!.rows.at(-1)!.species.wolf!.called).toBeGreaterThan(0);
  });

  it('bản lưu chưa có sổ: bắt đầu ghi từ lúc mở, giữa ngày vẫn khớp', () => {
    const w = createWorld(42);
    run(w, 2.4);
    const saved = structuredClone(pack(w)) as Partial<ReturnType<typeof pack>>;
    delete saved.books;
    const again = unpack(saved as ReturnType<typeof pack>);
    run(again, 2);
    expect(again.books!.rows.map((r) => [r.from, r.to])).toEqual([[2.4, 3], [3, 4]]);
    check(again);
  });

  it('gộp sổ cũ: không mất con nào và số trang không tăng mãi', () => {
    const w = createWorld(42);
    run(w, 1);
    const day = w.books!.rows[0];
    // Giả làm 60 năm bằng cách chép lại một ngày, để khỏi phải chạy thật.
    const days = 60 * DAYS_PER_YEAR;
    const long: Row[] = Array.from({ length: days - 1 }, (_, k) => ({ ...structuredClone(day), from: k, to: k + 1 }));
    const births = (all: Row[]) => all.reduce((n, r) => n + r.species.rabbit!.born, 0);
    const before = births(long);
    w.books!.rows = long;
    w.tick = (days - 1) * TICKS_PER_DAY;
    w.books!.open.from = days - 1;
    run(w, 1);
    const { rows } = w.books!;
    expect(rows.length).toBeLessThan(DAILY + SEASONAL / 6 + 45);
    expect([rows[0].from, rows.at(-1)!.to]).toEqual([0, days]);
    rows.forEach((r, k) => k && expect(r.from).toBe(rows[k - 1].to));
    expect(births(rows)).toBe(before + rows.at(-1)!.species.rabbit!.born);
    // Trung bình phải tính theo độ dài từng khoảng.
    const warm = merge({ ...day, from: 0, to: 3, climate: { ...day.climate, temp: 10 } }, { ...day, from: 3, to: 4, climate: { ...day.climate, temp: 2 } });
    expect(warm.climate.temp).toBe(8);
  });
});
