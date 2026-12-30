import { record } from './chronicle';
import { dayOf, seasonOf } from './calendar';
import { SIZE, TICKS_PER_DAY, TILES, TRAIL, VEG_SLICES } from './config';
import { forSteps } from './terrain';
import type { Animal, World } from './types';

/**
 * Lối mòn: chân thú giẫm cỏ rạp xuống, chỗ nào đi nhiều thì thành đường, bỏ lâu thì cỏ mọc lại.
 * Dấu chân ghi trên lưới mịn gấp đôi ô đất, để đường chỉ rộng bằng thân con thú.
 */
export const FINE = 2;
export const TRAIL_SIZE = SIZE * FINE;
export const TRAIL_CELLS = TRAIL_SIZE * TRAIL_SIZE;

const fineAt = (x: number, y: number) =>
  Math.min(TRAIL_SIZE - 1, Math.max(0, Math.floor(y * FINE))) * TRAIL_SIZE + Math.min(TRAIL_SIZE - 1, Math.max(0, Math.floor(x * FINE)));

/** Độ mòn 0..1 ở đúng chỗ này */
export const trailAt = (w: World, x: number, y: number) => w.trail[fineAt(x, y)];

/** Độ mòn trung bình của cả ô đất */
export function wornTile(w: World, tile: number): number {
  const at = Math.floor(tile / SIZE) * FINE * TRAIL_SIZE + (tile % SIZE) * FINE;
  return (w.trail[at] + w.trail[at + 1] + w.trail[at + TRAIL_SIZE] + w.trail[at + TRAIL_SIZE + 1]) / 4;
}

const SIDES = [1, -1, TRAIL_SIZE, -TRAIL_SIZE];
const press = (w: World, i: number, by: number) => {
  if (i >= 0 && i < TRAIL_CELLS) w.trail[i] += by * (1 - w.trail[i]);
};

/** Con vật vừa bước một đoạn `step` tới chỗ đang đứng. Con to giẫm nặng hơn; đi trên nước, trên băng hay bay thì không để lại dấu. */
export function tread(w: World, a: Animal, step: number) {
  const weight = TRAIL.weight[a.species] * (a.age < 2 ? 0.4 : 1);
  if (!weight) return;
  const tile = Math.floor(a.y) * SIZE + Math.floor(a.x);
  if (w.terrain.water[tile] || w.terrain.river[tile]) return;
  const i = fineAt(a.x, a.y);
  const push = weight * TRAIL.press * step;
  press(w, i, push);
  // Thân thú rộng hơn một ô mịn nên cỏ hai bên cũng rạp một phần.
  for (const side of SIDES) press(w, i + side, push * TRAIL.beside);
}

/** Đất tơi lại và cỏ lấn dần vào đường cũ, nhanh nhất khi ấm và ẩm. */
export function fadeTrails(w: World) {
  const fade = (TRAIL.fade[seasonOf(dayOf(w.tick))] * VEG_SLICES) / TICKS_PER_DAY;
  for (let i = w.tick % VEG_SLICES; i < TRAIL_CELLS; i += VEG_SLICES) {
    const t = w.trail[i];
    if (!t) continue;
    const tile = Math.floor(i / TRAIL_SIZE / FINE) * SIZE + Math.floor((i % TRAIL_SIZE) / FINE);
    w.trail[i] = t < 0.004 ? 0 : t * (1 - fade * (TRAIL.dry + w.moisture[tile] * TRAIL.moist));
  }
}

/** Khoảng cách tới đích của mỗi bản đồ đường đi, suy ra từ chính các bước kế tiếp */
const lengths = new WeakMap<Int32Array, Int32Array>();
function lengthsOf(next: Int32Array): Int32Array {
  let dist = lengths.get(next);
  if (dist) return dist;
  dist = new Int32Array(TILES).fill(-1);
  const path: number[] = [];
  for (let s = 0; s < TILES; s++) {
    let i = s;
    while (dist[i] < 0 && next[i] >= 0 && next[i] !== i) {
      path.push(i);
      i = next[i];
    }
    if (dist[i] < 0 && next[i] === i) dist[i] = 0;
    for (let d = dist[i]; path.length; ) dist[path.pop()!] = d < 0 ? -1 : ++d;
  }
  lengths.set(next, dist);
  return dist;
}

/**
 * Giữa các bước đều đưa tới đích nhanh như nhau, chọn bước nằm trên lối mòn, nhìn trước hai bước.
 * Nơi đồng loại từng bị săn (`dread`) thì né. Quãng đường không dài thêm, nên thú không phải trả giá gì khi đi theo đường cũ.
 */
export function wornStep(w: World, next: Int32Array, here: number, dread: Float32Array | null = null): number {
  const dist = lengthsOf(next);
  const d = dist[here];
  if (d < 2) return next[here];
  const { water } = w.terrain;
  const appeal = (i: number) => wornTile(w, i) - (dread ? dread[i] : 0);
  const worth = (i: number) => {
    let ahead = -Infinity;
    forSteps(water, i, (j) => {
      if (dist[j] === d - 2) ahead = Math.max(ahead, appeal(j));
    });
    return appeal(i) + (ahead === -Infinity ? 0 : ahead) * 0.7;
  };
  let best = next[here];
  let most = worth(best) + TRAIL.notice;
  forSteps(water, here, (j) => {
    if (dist[j] !== d - 1 || j === next[here]) return;
    const v = worth(j);
    if (v > most) {
      most = v;
      best = j;
    }
  });
  return best;
}

const LEANS = [0.25, -0.25, 0.5, -0.5];
/** Đang đi thong thả tới một chỗ còn xa: ghé sang lối mòn ở gần hướng đi. Trả về góc lệch. */
export function lean(w: World, a: Animal, want: number): number {
  const at = (turn: number) => {
    const x = a.x + Math.cos(want + turn) * TRAIL.ahead;
    const y = a.y + Math.sin(want + turn) * TRAIL.ahead;
    if (x < 1 || y < 1 || x > SIZE - 1 || y > SIZE - 1 || w.blocked[Math.floor(y) * SIZE + Math.floor(x)]) return -1;
    return trailAt(w, x, y);
  };
  let best = 0;
  let most = at(0) + TRAIL.notice;
  for (const turn of LEANS) {
    const v = at(turn) - Math.abs(turn) * TRAIL.stray;
    if (v > most) {
      most = v;
      best = turn;
    }
  }
  return best;
}

/** Phần diện tích đất đã thành lối mòn rõ */
export function wornShare(w: World): number {
  let n = 0;
  for (const i of w.terrain.land) if (wornTile(w, i) > TRAIL.clear) n++;
  return n / w.terrain.land.length;
}

/** Biên niên sử ghi lần đầu thung lũng có lối mòn. */
export function tellTrails(w: World) {
  if (w.trodden || wornShare(w) < TRAIL.firstAt) return;
  w.trodden = true;
  record(w, 'life', 'Thú đi lại nhiều tới mức cỏ rạp hẳn, những lối mòn đầu tiên hiện ra.');
}
