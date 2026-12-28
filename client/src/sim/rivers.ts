import { RIVER, SIZE, TILES } from './config';
import { flowField, forNeighbours, forSteps } from './terrain';

export const enum River {
  None,
  /** Lòng sông, không lội qua được */
  Deep,
  /** Chỗ cạn: nước nông chảy xiết, đi qua được */
  Ford,
}

export interface Rivers {
  river: Uint8Array;
  /** Độ cao mặt nước của ô sông, cùng đơn vị với height */
  riverTop: Float32Array;
  /** Ô kế tiếp ở hạ lưu, -1 nếu không phải sông */
  downstream: Int32Array;
  fords: number[];
}

const xy = (i: number) => [i % SIZE, Math.floor(i / SIZE)] as const;
const apart = (i: number, j: number) => {
  const [ax, ay] = xy(i);
  const [bx, by] = xy(j);
  return Math.hypot(ax - bx, ay - by);
};

/**
 * Khoét các con sông từ sườn núi xuống hồ. Sửa thẳng `height` và `water`.
 * Phải gọi sau khi đã có hồ và trước khi tính vùng sống, đường đi.
 */
export function carveRivers(
  height: Float32Array,
  water: Uint8Array,
  waterLevel: number,
  noise: (x: number, y: number) => number,
  count: number = RIVER.count,
  riverFrom: number = RIVER.source[0],
): Rivers {
  const river = new Uint8Array(TILES);
  const riverTop = new Float32Array(TILES);
  const downstream = new Int32Array(TILES).fill(-1);
  const lake = water.slice();
  const shore: number[] = [];
  for (let i = 0; i < TILES; i++) {
    if (lake[i]) continue;
    let wet = false;
    forNeighbours(i, (j) => (wet ||= lake[j] === 1));
    if (wet) shore.push(i);
  }
  const { dist } = flowField(lake, shore);

  const sources: number[] = [];
  for (let n = 0; n < count; n++) {
    let best = -1;
    let most = -Infinity;
    for (let i = 0; i < TILES; i++) {
      const [x, y] = xy(i);
      const rise = height[i] - waterLevel;
      const edge = Math.min(x, y, SIZE - 1 - x, SIZE - 1 - y);
      if (lake[i] || dist[i] > 999 || edge < RIVER.fromEdge || rise < riverFrom || rise > RIVER.source[1]) continue;
      if (sources.some((s) => apart(s, i) < RIVER.apart)) continue;
      const score = dist[i] + noise(x * 0.3 + 60, y * 0.3) * 6;
      if (score > most) {
        most = score;
        best = i;
      }
    }
    if (best < 0) break;
    sources.push(best);
    const path = widen(descend(best, height, lake, river, noise), height);
    let top = Infinity;
    path.forEach((i, k) => {
      if (lake[i] || river[i]) return;
      // Mặt nước chỉ có đi xuống; bờ hai bên không được thấp hơn mặt nước.
      top = Math.max(waterLevel, Math.min(top - 0.0004, height[i] - RIVER.sunk));
      const next = path[k + 1];
      if (river[next]) top = Math.max(top, riverTop[next]);
      river[i] = River.Deep;
      riverTop[i] = top;
      downstream[i] = next;
      water[i] = 1;
    });
    // Chỗ cạn cách đều nhau, tính từ cửa sông lên.
    let since = RIVER.fordEvery - RIVER.fordFromMouth;
    for (let k = path.length - 2; k > 1; k--) {
      if (++since < RIVER.fordEvery || river[path[k]] !== River.Deep || !crossable(path[k])) continue;
      ford(path[k]);
      since = 0;
    }
  }

  /** Đoạn sông thẳng, hai bên đều là đất: lội ngang qua được */
  function crossable(i: number) {
    const free = (a: number, b: number) => !water[a] && !water[b] && !river[a] && !river[b];
    return free(i - 1, i + 1) !== free(i - SIZE, i + SIZE);
  }

  function ford(i: number) {
    river[i] = River.Ford;
    water[i] = 0;
  }

  // Mảnh đất nào bị sông cắt rời thì mở thêm chỗ cạn dẫn vào đó.
  for (let round = 0; round < 6; round++) {
    const cut = cutOff(water);
    if (!cut.length) break;
    for (const group of cut) {
      const gate = group.flatMap((i) => {
        const near: number[] = [];
        forNeighbours(i, (j) => river[j] === River.Deep && near.push(j));
        return near;
      });
      const straight = gate.filter(crossable);
      const pick = straight.length ? straight : gate;
      if (pick.length) ford(pick[pick.length >> 1]);
    }
  }

  for (let i = 0; i < TILES; i++) {
    if (!river[i]) continue;
    height[i] = riverTop[i] - (river[i] === River.Ford ? RIVER.fordDepth : RIVER.depth);
    forNeighbours(i, (j) => {
      if (!river[j] && !lake[j]) height[j] = Math.max(height[j], riverTop[i] + RIVER.bank);
    });
  }
  for (let i = 0; i < TILES; i++) {
    if (river[i] !== River.Ford) continue;
    for (const j of [i - 1, i + 1, i - SIZE, i + SIZE]) {
      if (river[j] || lake[j]) continue;
      let top = riverTop[i];
      forNeighbours(j, (k) => river[k] && (top = Math.max(top, riverTop[k])));
      height[j] = Math.min(height[j], top + RIVER.fordBank);
    }
  }
  return { river, riverTop, downstream, fords: [...river.keys()].filter((i) => river[i] === River.Ford) };
}

/** Đường nước chảy: rẻ khi xuống dốc, rất đắt khi phải leo lên, và hơi ngẫu nhiên để sông uốn khúc. */
function descend(from: number, height: Float32Array, lake: Uint8Array, river: Uint8Array, noise: (x: number, y: number) => number) {
  const cost = new Float64Array(TILES).fill(Infinity);
  const back = new Int32Array(TILES).fill(-1);
  const done = new Uint8Array(TILES);
  const open = new Set([from]);
  cost[from] = 0;
  while (open.size) {
    let i = -1;
    for (const k of open) if (i < 0 || cost[k] < cost[i]) i = k;
    open.delete(i);
    done[i] = 1;
    if (lake[i] || river[i]) {
      const path = [i];
      while (back[path[0]] >= 0) path.unshift(back[path[0]]);
      return path;
    }
    const [x, y] = xy(i);
    forNeighbours(i, (j) => {
      const [nx, ny] = xy(j);
      if (done[j] || nx < 2 || ny < 2 || nx > SIZE - 3 || ny > SIZE - 3) return;
      const climb = Math.max(0, height[j] - height[i]) * RIVER.climbCost;
      const bend = noise(nx * 0.32 + 500, ny * 0.32 + 500) ** 2 * RIVER.meander;
      const c = cost[i] + Math.hypot(nx - x, ny - y) * (0.4 + bend) + climb;
      if (c < cost[j]) {
        cost[j] = c;
        back[j] = i;
        open.add(j);
      }
    });
  }
  return [from];
}

/** Chèn thêm ô ở mỗi bước chéo để lòng sông luôn liền cạnh, nếu không bờ đất sẽ cắt ngang dòng nước. */
function widen(path: number[], height: Float32Array) {
  return path.flatMap((i, k) => {
    const next = path[k + 1];
    if (next === undefined) return [i];
    const [x, y] = xy(i);
    const [nx, ny] = xy(next);
    if (x === nx || y === ny) return [i];
    const a = y * SIZE + nx;
    const b = ny * SIZE + x;
    return [i, height[a] < height[b] ? a : b];
  });
}

/** Các mảnh đất không nối được với mảnh lớn nhất */
function cutOff(water: Uint8Array): number[][] {
  const seen = new Uint8Array(TILES);
  const groups: number[][] = [];
  for (let s = 0; s < TILES; s++) {
    if (water[s] || seen[s]) continue;
    const group = [s];
    seen[s] = 1;
    for (let q = 0; q < group.length; q++) {
      forSteps(water, group[q], (j) => {
        if (seen[j]) return;
        seen[j] = 1;
        group.push(j);
      });
    }
    groups.push(group);
  }
  return groups.sort((a, b) => b.length - a.length).slice(1);
}
