import { beforeEach, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => ({
  now: 0,
  live: { receivedAt: 0, steering: { angle: 0 as number | null, run: false, pace: 0.072, at: -1 } },
  getState: () => ({ speed: 1 }),
  progress: () => Math.min(1, (fake.now - fake.live.receivedAt) / 100),
}));
vi.mock('../src/worker/client', () => ({ sim: fake }));
const { pose, predict } = await import('../src/scene/Rider');

beforeEach(() => {
  pose.ready = false;
  fake.now = fake.live.receivedAt = 0;
});

/** Vẽ 60 hình mỗi giây trong khi mô phỏng bước 10 lần mỗi giây; trả về tốc độ của từng khung hình */
function speeds(step: number, turning: boolean) {
  let x = 0;
  const out: number[] = [];
  for (let f = 0; f < 180; f++) {
    fake.now = (f * 1000) / 60;
    while (fake.now - fake.live.receivedAt >= 100) {
      fake.live.receivedAt += 100;
      x += step;
    }
    // Camera tự xoay nên hướng được báo lại liên tục, giữa hai bước mô phỏng.
    fake.live.steering = { angle: turning ? Math.sin(f) * 0.01 : 0, run: false, pace: 0.072, at: turning && f % 3 ? fake.now + 1 : -1 };
    const before = pose.x;
    predict(x, 0, 0, step, 0, 1 / 60);
    if (f > 60) out.push((pose.x - before) * 60);
  }
  return out;
}

it.each([['đường thường', 0.072], ['bùn hoặc tuyết', 0.04]])('đi đều thì hình cũng đi đều: %s', (_, step) => {
  for (const turning of [false, true]) {
    const v = speeds(step, turning);
    expect(Math.min(...v)).toBeGreaterThan(step * 10 * 0.9);
    expect(Math.max(...v)).toBeLessThan(step * 10 * 1.1);
  }
});
