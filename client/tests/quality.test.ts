import { describe, expect, it } from 'vitest';
import { Quality, STEPS } from '../src/scene/quality';

/** Chạy `seconds` giây; `fps` cho biết máy vẽ được bao nhiêu khung ở nấc đang dùng. */
function play(q: Quality, seconds: number, fps: (step: number) => number) {
  let changes = 0;
  for (let t = 0; t < seconds; ) {
    const dt = 1 / fps(q.step);
    t += dt;
    if (q.tick(dt)) changes++;
  }
  return changes;
}

describe('độ nét tự chỉnh', () => {
  it('máy đủ nhanh thì giữ nguyên nét nhất', () => {
    const q = new Quality();
    expect(play(q, 120, () => 60)).toBe(0);
    expect(q.step).toBe(0);
  });

  it('chậm thì giảm tới khi đủ nhanh, không giảm quá nấc cuối', () => {
    const q = new Quality();
    play(q, 8, (s) => (s >= 2 ? 60 : 40));
    expect(q.step).toBe(2);
    const worst = new Quality();
    play(worst, 60, () => 20);
    expect(worst.step).toBe(STEPS.length - 1);
  });

  it('hết chậm thì nét trở lại', () => {
    const q = new Quality();
    play(q, 5, (s) => (s ? 60 : 40));
    expect(q.step).toBe(1);
    play(q, 60, () => 60);
    expect(q.step).toBe(0);
  });

  it('máy chỉ vừa đủ thì không cứ nét rồi mờ', () => {
    const q = new Quality();
    expect(play(q, 600, (s) => (s ? 60 : 42))).toBeLessThan(14);
  });

  it('khựng một nhịp khi đổi thẻ hay dựng bản đồ thì không tính', () => {
    const q = new Quality();
    for (let k = 0; k < 20; k++) {
      play(q, 1.5, () => 60);
      expect(q.tick(3)).toBe(false);
    }
    expect(q.step).toBe(0);
  });
});
