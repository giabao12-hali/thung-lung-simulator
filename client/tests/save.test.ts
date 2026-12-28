import { describe, expect, it } from 'vitest';
import { DAYS_PER_SEASON, DAYS_PER_YEAR, TICKS_PER_DAY } from '../src/sim/config';
import { nameOf, rename } from '../src/sim/lineage';
import { pack, unpack } from '../src/sim/save';
import type { World } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';

/** Thế giới chạy thẳng, không qua bản lưu nào */
function fresh(seed: number, ticks: number) {
  const w = createWorld(seed);
  while (w.tick < ticks) step(w);
  return w;
}
const run = (w: World, ticks: number) => {
  for (let k = 0; k < ticks; k++) step(w);
};

describe('lưu và mở lại', () => {
  // Giữa mùa đông có băng, bầy săn, mang thai: nhiều trạng thái dở dang nhất.
  it.each([
    [42, 3 * DAYS_PER_SEASON + 2.3],
    [7, DAYS_PER_YEAR + DAYS_PER_SEASON + 1.7],
  ])('hạt giống %i: chạy tiếp từ bản lưu ra y hệt như không hề dừng', (seed, day) => {
    const w = fresh(seed, Math.round(day * TICKS_PER_DAY));
    // structuredClone đúng là cách IndexedDB cất dữ liệu.
    const again = unpack(structuredClone(pack(w)));
    expect(again).toEqual(w);
    run(w, 3 * TICKS_PER_DAY);
    run(again, 3 * TICKS_PER_DAY);
    expect(again).toEqual(w);
  }, 60_000);

  it('giữ tên đã đặt và biên niên sử', () => {
    const w = fresh(42, TICKS_PER_DAY);
    const { id } = w.animals[0];
    rename(w, id, 'Bông');
    const again = unpack(structuredClone(pack(w)));
    expect(nameOf(again.kin.get(id)!)).toBe('Bông');
    expect(again.kin.get(id)!.loved).toBe(true);
    expect(again.chronicle).toEqual(w.chronicle);
  });

  it('bản lưu cũ thiếu trường mới vẫn mở và chạy được', () => {
    const saved: Partial<ReturnType<typeof pack>> = structuredClone(pack(fresh(42, 100)));
    delete saved.saga;
    delete saved.litter;
    const again = unpack(saved as ReturnType<typeof pack>);
    expect(again.saga.packs).toBe(1);
    run(again, TICKS_PER_DAY);
  });
});
