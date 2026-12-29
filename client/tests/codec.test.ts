import { describe, expect, it } from 'vitest';
import { decode, encode, squeeze, unsqueeze } from '../src/sim/codec';
import { DAYS_PER_SEASON, TICKS_PER_DAY } from '../src/sim/config';
import { pack, unpack, type SavedWorld } from '../src/sim/save';
import { storyOf } from '../src/sim/story';
import { createLands, step } from '../src/sim/world';

describe('gói bản lưu để gửi lên mạng', () => {
  it('cả bốn bản đồ giữa mùa đông: lấy về chạy tiếp y hệt', async () => {
    const lands = createLands(42);
    for (const w of lands) while (w.tick < (3 * DAYS_PER_SEASON + 2.3) * TICKS_PER_DAY) step(w);
    const bytes = await squeeze(lands.map(pack));
    // Máy chủ nhận tối đa 5 MB.
    expect(bytes.length).toBeLessThan(3 * 1024 * 1024);
    const again = ((await unsqueeze(bytes)) as SavedWorld[]).map(unpack);
    // So chuỗi byte, vì so từng phần tử của các mảng lớn rất chậm.
    const same = () => {
      const [a, b] = [again, lands].map((l) => encode(l.map(pack)));
      return a.length === b.length && a.every((x, k) => x === b[k]);
    };
    expect(same()).toBe(true);
    for (let k = 0; k < 2 * TICKS_PER_DAY; k++) for (const w of [...lands, ...again]) step(w);
    expect(same()).toBe(true);
  }, 60_000);

  it('giữ đúng các giá trị JSON không ghi được', () => {
    const shared = Float32Array.of(1.5, NaN);
    const value = { a: [Infinity, -Infinity, NaN, -0, null], m: new Map([[7, { x: Uint8Array.of(1, 2, 3) }]]), empty: new Int32Array(0), s1: shared, s2: shared };
    const again = decode(encode(value)) as typeof value;
    expect(again).toEqual(value);
    expect(again.s1).toBe(again.s2);
  });

  it('dữ liệu hỏng thì báo lỗi chứ không trả bừa', () => {
    expect(() => decode(new Uint8Array(3))).toThrow();
    expect(() => decode(new Uint8Array(100))).toThrow();
    const good = encode({ a: new Float32Array(100) });
    expect(() => decode(good.slice(0, good.length - 40))).toThrow();
    expect(() => encode({ d: new Date() })).toThrow();
  });

  it('diễn biến theo mùa cộng cả bốn bản đồ và không phình ra mãi', () => {
    const lands = createLands(7);
    for (const w of lands) while (w.tick < (DAYS_PER_SEASON + 2) * TICKS_PER_DAY) step(w);
    const story = storyOf(lands.map((w) => w.history));
    expect(story.days).toEqual([0, DAYS_PER_SEASON, DAYS_PER_SEASON + 2]);
    const now = lands.reduce((n, w) => n + w.animals.filter((a) => a.species === 'rabbit').length, 0);
    expect(story.counts.rabbit!.at(-1)).toBe(now);
    const sample = lands[0].history[0];
    const long = storyOf([Array.from({ length: 2400 }, (_, day) => ({ ...sample, day }))]);
    expect(long.days.length).toBeLessThanOrEqual(120);
    expect(long.days.at(-1)).toBe(2399);
  }, 60_000);
});
