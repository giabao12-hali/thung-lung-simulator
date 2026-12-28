import * as THREE from 'three';
import { SIZE } from '../sim/config';
import type { WorldInfo } from '../worker/client';

export const RELIEF = 21;
export type Relief = Pick<WorldInfo, 'height' | 'waterLevel'>;

/** Độ cao hiển thị tại tâm ô; mặt nước ở y = 0. */
export function tileY(world: Relief, x: number, y: number): number {
  const cx = Math.min(SIZE - 1, Math.max(0, x));
  const cy = Math.min(SIZE - 1, Math.max(0, y));
  return (world.height[cy * SIZE + cx] - world.waterLevel) * RELIEF;
}

/** Độ cao tại một điểm bất kỳ, nội suy giống hệt lưới địa hình. */
export function groundY(world: WorldInfo, x: number, y: number): number {
  const fx = Math.min(SIZE - 1.001, Math.max(0, x - 0.5));
  const fy = Math.min(SIZE - 1.001, Math.max(0, y - 0.5));
  const xi = Math.floor(fx);
  const yi = Math.floor(fy);
  const u = fx - xi;
  const v = fy - yi;
  const a = tileY(world, xi, yi);
  const b = tileY(world, xi + 1, yi);
  const c = tileY(world, xi, yi + 1);
  const d = tileY(world, xi + 1, yi + 1);
  // Mỗi ô lưới gồm hai tam giác chia theo đường chéo b-c.
  return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
}

/** Mặt sông ở gần một điểm, hoặc -Infinity nếu quanh đó không có sông. */
export function riverY(world: WorldInfo, x: number, y: number): number {
  let best = -Infinity;
  let near = 1;
  for (let ty = Math.max(0, Math.floor(y) - 1); ty <= Math.min(SIZE - 1, Math.floor(y) + 1); ty++) {
    for (let tx = Math.max(0, Math.floor(x) - 1); tx <= Math.min(SIZE - 1, Math.floor(x) + 1); tx++) {
      const i = ty * SIZE + tx;
      const d = Math.hypot(tx + 0.5 - x, ty + 0.5 - y);
      if (!world.river[i] || d >= near) continue;
      near = d;
      best = (world.riverTop[i] - world.waterLevel) * RELIEF;
    }
  }
  return best;
}

const ray = new THREE.Raycaster();
const at = new THREE.Vector3();

/** Điểm trên mặt đất hoặc mặt nước nằm dưới con trỏ (tọa độ -1..1), hoặc null nếu trỏ ra ngoài bản đồ. */
export function groundUnder(world: WorldInfo, camera: THREE.Camera, px: number, py: number): { x: number; y: number } | null {
  ray.setFromCamera(new THREE.Vector2(px, py), camera);
  const { origin, direction } = ray.ray;
  const half = SIZE / 2;
  const above = (t: number) => {
    at.copy(origin).addScaledVector(direction, t);
    return at.y - Math.max(0, groundY(world, at.x + half, at.z + half));
  };
  const inside = () => Math.abs(at.x) < half && Math.abs(at.z) < half;
  // Bước dọc theo tia tới khi chui xuống đất, rồi chia đôi cho chính xác.
  for (let t = 1; t < 400; t += 0.5) {
    if (above(t) > 0 || !inside()) continue;
    let [lo, hi] = [t - 0.5, t];
    for (let k = 0; k < 8; k++) {
      const mid = (lo + hi) / 2;
      if (above(mid) > 0) lo = mid;
      else hi = mid;
    }
    above(hi);
    return inside() ? { x: at.x + half, y: at.z + half } : null;
  }
  return null;
}
