import { describe, expect, it } from 'vitest';
import { ALL_ACTIVITIES, type Activity } from '../src/sim/activities';
import { dayOf, hourFraction, seasonOf } from '../src/sim/calendar';
import { TICKS_PER_DAY } from '../src/sim/config';
import { countActivity, findActivity, forceActivity, ticksUntil } from '../src/sim/debug';
import { tileAt } from '../src/sim/terrain';
import { State, type Animal, type World } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';
import { worldAt } from './worlds';

/** Vài thời điểm khác nhau: ngày và đêm, các mùa, các thế giới */
const MOMENTS = [
  [42, 50],
  [7, 130],
  [1, 7 * TICKS_PER_DAY + 40],
  [99, 14 * TICKS_PER_DAY + 150],
  [2024, 20 * TICKS_PER_DAY + 90],
];

/** Bắt việc xảy ra ở mọi thời điểm rồi đếm số lần thấy kết quả mong đợi trong `within` tick. */
function outcomes(activity: Activity, within: number, seen: (w: World, a: Animal, start: Animal) => boolean) {
  let ok = 0;
  for (const [seed, ticks] of MOMENTS) {
    const w = worldAt(seed, ticks);
    const id = forceActivity(w, activity);
    expect(id, `${activity} ở thế giới ${seed}`).not.toBeNull();
    for (const a of w.animals) expect(w.blocked[tileAt(a.x, a.y)]).toBe(0);
    const start = { ...w.animals.find((a) => a.id === id)! };
    for (let k = 0; k < within; k++) {
      step(w);
      const a = w.animals.find((b) => b.id === id);
      if (a && seen(w, a, start)) {
        ok++;
        break;
      }
    }
  }
  return ok;
}

// Mỗi việc phải chạy lại vài thế giới tới nhiều thời điểm nên lâu hơn mức mặc định.
describe('bảng Debug', () => {
  it('bầy sói vây rồi rượt', () => {
    expect(outcomes('packHunt', 300, (w, a) => w.hunts.some((h) => h.leader === a.id && h.phase === 'chase'))).toBeGreaterThanOrEqual(4);
  });
  it('hươu bị nhắm bỏ chạy', () => {
    expect(outcomes('herdFlee', 40, (_, a) => a.state === State.Flee || a.state === State.Guard)).toBeGreaterThanOrEqual(4);
  });
  it('cáo rình xong thì vồ', () => {
    expect(outcomes('foxHunt', 200, (_, a) => a.state === State.Hunt)).toBeGreaterThanOrEqual(4);
  });
  it('cáo bắt đầu rình từ đủ xa để kịp xem', () => {
    for (const [seed, ticks] of MOMENTS) {
      const w = worldAt(seed, ticks);
      const id = forceActivity(w, 'foxHunt');
      const fox = w.animals.find((a) => a.id === id)!;
      const prey = w.animals.find((a) => a.id === fox.targetId)!;
      expect(Math.hypot(fox.x - prey.x, fox.y - prey.y)).toBeGreaterThan(5.9);
    }
  });
  it('thỏ chạy về hang', () => {
    expect(outcomes('burrow', 30, (_, a) => a.state === State.Flee || a.state === State.Hide)).toBeGreaterThanOrEqual(4);
  });
  // Con mẹ có thể bị săn ngay trước khi sinh, nên cho trượt một lần.
  it.each(['rabbitBirth', 'foxBirth', 'deerBirth', 'wolfBirth'] as const)('%s: sinh con sau vài giây', (activity) => {
    expect(outcomes(activity, 70, (_, a, start) => a.offspring > start.offspring)).toBeGreaterThanOrEqual(4);
  });

  it('nút Xem lần lượt qua từng con, và số đếm khớp', () => {
    const w = createWorld(42);
    for (let k = 0; k < 300; k++) step(w);
    for (const { key } of ALL_ACTIVITIES) {
      const n = countActivity(w, key);
      const visited = new Set<number>();
      let at = 0;
      for (let k = 0; k < n; k++) visited.add((at = findActivity(w, key, at)!));
      expect(visited.size, key).toBe(n);
      if (n === 0) expect(findActivity(w, key, 0)).toBeNull();
    }
  });

  it('nút tua tới đúng mùa và đúng giờ', () => {
    const w = createWorld(5);
    for (const to of [2, 0, 'night', 3, 'morning', 1] as const) {
      w.tick += ticksUntil(w, to);
      const day = dayOf(w.tick);
      if (typeof to === 'number') expect(seasonOf(day)).toBe(to);
      else expect(hourFraction(day) * 24).toBeCloseTo(to === 'morning' ? 8 : 21, 0);
    }
  });

  it('thiếu loài thì báo không có thay vì hỏng', () => {
    const w = createWorld(3);
    w.animals = w.animals.filter((a) => a.species === 'rabbit');
    step(w);
    expect(forceActivity(w, 'packHunt')).toBeNull();
    expect(forceActivity(w, 'foxHunt')).toBeNull();
    expect(forceActivity(w, 'deerBirth')).toBeNull();
  });
});
