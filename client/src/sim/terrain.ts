import { BIOMES, type Biome, type BiomeSettings } from './biomes';
import { SIZE, TILES } from './config';
import { carveRivers } from './rivers';
import { ALL_ZONES, Zone } from './habits';
import { Rng } from './rng';
import { treeSpots } from './obstacles';
import type { Terrain } from './types';

export const tileAt = (x: number, y: number) =>
  Math.min(SIZE - 1, Math.max(0, Math.floor(y))) * SIZE +
  Math.min(SIZE - 1, Math.max(0, Math.floor(x)));

const DX = [1, -1, 0, 0, 1, 1, -1, -1];
const DY = [0, 0, 1, -1, 1, -1, 1, -1];

export function forNeighbours(i: number, fn: (j: number) => void) {
  const x = i % SIZE;
  const y = (i / SIZE) | 0;
  for (let k = 0; k < 8; k++) {
    const nx = x + DX[k];
    const ny = y + DY[k];
    if (nx >= 0 && ny >= 0 && nx < SIZE && ny < SIZE) fn(ny * SIZE + nx);
  }
}

/** Các ô kề đi sang được mà không cắt góc qua mặt nước. */
export function forSteps(water: Uint8Array, i: number, fn: (j: number) => void) {
  const x = i % SIZE;
  forNeighbours(i, (j) => {
    if (water[j]) return;
    const nx = j % SIZE;
    const sameColumn = i - x + nx;
    const sameRow = j - nx + x;
    if (!water[sameColumn] && !water[sameRow]) fn(j);
  });
}

function valueNoise(rng: Rng) {
  const perm = new Float32Array(4096);
  for (let i = 0; i < 4096; i++) perm[i] = rng.next();
  const at = (x: number, y: number) => perm[(x * 73 + y * 1031) & 4095];
  const smooth = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const u = smooth(x - xi);
    const v = smooth(y - yi);
    const top = at(xi, yi) * (1 - u) + at(xi + 1, yi) * u;
    const bottom = at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u;
    return top * (1 - v) + bottom * v;
  };
}

/** Lòng chảo có hồ, đất cao bao quanh, sông chảy từ trên cao xuống hồ; dáng cụ thể tùy bản đồ. */
export function createTerrain(seed: number, biome: Biome = 'forest'): Terrain {
  const b = BIOMES[biome];
  const noise = valueNoise(new Rng(seed ^ b.salt ^ 0x5eed));
  const height = new Float32Array(TILES);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const nx = (x / (SIZE - 1)) * 2 - 1;
      const ny = (y / (SIZE - 1)) * 2 - 1;
      const edge = Math.min(1.25, Math.hypot(nx, ny));
      const n =
        noise(x * 0.055 * b.grain, y * 0.055 * b.grain) * b.layers[0] +
        noise(x * 0.12 * b.grain + 40, y * 0.12 * b.grain + 40) * b.layers[1] +
        noise(x * 0.28 + 90, y * 0.28 + 90) * b.layers[2];
      height[y * SIZE + x] = n * b.rough + edge ** 4 * b.rim;
    }
  }

  // Chọn mực nước theo phân vị để hạt giống nào cũng có cùng tỷ lệ mặt nước.
  const waterLevel = Float32Array.from(height).sort()[Math.floor(TILES * b.water)];
  const water = new Uint8Array(TILES);
  for (let i = 0; i < TILES; i++) water[i] = height[i] < waterLevel ? 1 : 0;
  sinkIslands(height, water, waterLevel);
  const rivers = carveRivers(height, water, waterLevel, noise, b.rivers, b.riverFrom);
  sinkIslands(height, water, waterLevel);

  const land: number[] = [];
  const shore: number[] = [];
  for (let i = 0; i < TILES; i++) {
    if (water[i]) continue;
    // Đứng ngay chỗ cạn cũng uống được, nhưng đó không phải đất trồng cây hay đào hang.
    if (rivers.river[i]) {
      shore.push(i);
      continue;
    }
    land.push(i);
    let wet = false;
    forNeighbours(i, (j) => (wet ||= water[j] === 1));
    if (wet) shore.push(i);
  }
  const field = flowField(water, shore);
  const zone = createZones(b, height, waterLevel, land, field.dist, noise);
  const toZone = ALL_ZONES.map((z) => {
    // Nhắm vào lõi của vùng để con vật đi hẳn vào trong chứ không dừng ngay ranh giới.
    const all = land.filter((i) => zone[i] === z);
    const core = all.filter((i) => {
      let same = 0;
      forNeighbours(i, (j) => (same += zone[j] === z && !water[j] ? 1 : 0));
      return same >= 7;
    });
    return flowField(water, core.length ? core : all).next;
  });
  const inland = flowField(new Uint8Array(TILES), [...land, ...rivers.fords]);
  return {
    ...rivers,
    height,
    waterLevel,
    water,
    land,
    toShore: field.next,
    shoreDist: field.dist,
    zone,
    toZone,
    toLand: inland.next,
    offshore: inland.dist,
    treeSpot: treeSpots(seed),
  };
}

function createZones(
  b: BiomeSettings,
  height: Float32Array,
  waterLevel: number,
  land: number[],
  shoreDist: Int32Array,
  noise: (x: number, y: number) => number,
) {
  const zone = new Uint8Array(TILES);
  const lowland: { i: number; n: number }[] = [];
  for (const i of land) {
    if ((height[i] - waterLevel) / 0.5 > b.highlandFrom) zone[i] = Zone.Highland;
    else if (shoreDist[i] < b.shoreWidth) zone[i] = Zone.Shore;
    else {
      const x = i % SIZE;
      const y = Math.floor(i / SIZE);
      lowland.push({ i, n: noise(x * 0.06 + 200, y * 0.06 + 200) + noise(x * 0.2 + 300, y * 0.2) * 0.18 });
    }
  }
  lowland.sort((a, b) => b.n - a.n);
  const forest = Math.floor(lowland.length * b.forestShare);
  lowland.forEach(({ i }, k) => (zone[i] = k < forest ? Zone.Forest : Zone.Meadow));
  return zone;
}

/** Dìm các đảo nhỏ để động vật không kẹt trên đó. */
function sinkIslands(height: Float32Array, water: Uint8Array, waterLevel: number) {
  const seen = new Uint8Array(TILES);
  const groups: number[][] = [];
  for (let s = 0; s < TILES; s++) {
    if (water[s] || seen[s]) continue;
    const group = [s];
    seen[s] = 1;
    for (let q = 0; q < group.length; q++) {
      forSteps(water, group[q], (j) => {
        if (!seen[j]) {
          seen[j] = 1;
          group.push(j);
        }
      });
    }
    groups.push(group);
  }
  groups.sort((a, b) => b.length - a.length);
  for (const group of groups.slice(1)) {
    for (const i of group) {
      water[i] = 1;
      height[i] = waterLevel - 0.02;
    }
  }
}

/** Loang từ các ô đích; next[i] là ô kế tiếp trên đường về đích gần nhất (-1 nếu không tới được). */
export function flowField(water: Uint8Array, goals: number[]) {
  const next = new Int32Array(TILES).fill(-1);
  const dist = new Int32Array(TILES).fill(9999);
  const queue = [...goals];
  for (const g of goals) {
    next[g] = g;
    dist[g] = 0;
  }
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q];
    forSteps(water, i, (j) => {
      if (next[j] === -1) {
        next[j] = i;
        dist[j] = dist[i] + 1;
        queue.push(j);
      }
    });
  }
  return { next, dist };
}
