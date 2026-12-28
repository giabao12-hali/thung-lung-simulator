import { DAYS_PER_YEAR, TICKS_PER_DAY } from '../src/sim/config';
import { tileAt } from '../src/sim/terrain';
import { createWorld, step } from '../src/sim/world';

const STATES = ['Wander', 'Rest', 'Eat', 'Drink', 'Flee', 'Hide', 'Hunt', 'Mate', 'Travel', 'Stalk', 'Alert', 'Guard'];
const WINDOW = 40;

/**
 * Tìm con vật xoay vòng tại chỗ trong năm đầu: trong 4 giây ở tốc độ 1×, hướng đi đổi tổng cộng
 * hơn hai vòng mà hầu như không đi được đâu. Đo theo bước đi thật, không theo hướng thân đã làm mượt.
 */
export function findSpins(seed: number) {
  const w = createWorld(seed);
  const track = new Map<number, { x: number; y: number; px: number; py: number; way: number; turned: number }>();
  const found = new Map<string, number>();
  let seen = 0;
  let spins = 0;
  let ashore = 0;
  while (w.tick < DAYS_PER_YEAR * TICKS_PER_DAY) {
    step(w);
    const fresh = w.tick % WINDOW === 0;
    for (const a of w.animals) {
      const t = track.get(a.id);
      // Gộp ba tick một: bạn đàn xô nhẹ nhau vài phần trăm ô thì không tính là đổi hướng.
      if (t && w.tick % 3 === 0 && Math.hypot(a.x - t.px, a.y - t.py) > 0.06) {
        const way = Math.atan2(a.y - t.py, a.x - t.px);
        t.turned += Math.abs(Math.atan2(Math.sin(way - t.way), Math.cos(way - t.way)));
        t.way = way;
        t.px = a.x;
        t.py = a.y;
      }
      if (!fresh) continue;
      if (t) {
        seen++;
        if (t.turned > 4 * Math.PI && Math.hypot(a.x - t.x, a.y - t.y) < 2) {
          spins++;
          const dist = w.terrain.shoreDist[tileAt(a.x, a.y)];
          if (dist === 0) ashore++;
          const key = `mùa${Math.floor((w.tick / TICKS_PER_DAY / DAYS_PER_YEAR) * 4) % 4} ${a.species} ${STATES[a.state]} ${a.intent ?? ''} ${w.terrain.water[tileAt(a.x, a.y)] ? 'trên băng' : ''} bờ${Math.min(3, dist)}`;
          found.set(key, (found.get(key) ?? 0) + 1);
        }
      }
      track.set(a.id, { x: a.x, y: a.y, px: a.x, py: a.y, way: t?.way ?? a.heading, turned: 0 });
    }
  }
  return { seen, spins, ashore, found };
}
