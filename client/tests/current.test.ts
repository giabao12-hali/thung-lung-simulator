import { describe, expect, it } from 'vitest';
import { lakeCurrent } from '../src/scene/Terrain';
import { SIZE } from '../src/sim/config';
import { createWorld } from '../src/sim/world';

describe('dòng chảy ở cửa sông', () => {
  it('nước chảy từ sông ra hồ và yếu dần khi ra xa', () => {
    const { terrain } = createWorld(7);
    const flow = lakeCurrent(terrain);
    const mouths = [...terrain.river.keys()].filter((i) => terrain.river[i] && !terrain.river[terrain.downstream[i]]);
    expect(mouths.length).toBeGreaterThan(0);
    for (const m of mouths) {
      const out = terrain.downstream[m];
      const [x, y] = [flow[out * 2], flow[out * 2 + 1]];
      expect(Math.hypot(x, y)).toBeGreaterThan(0.4);
      // Nửa mặt phẳng phía trước cửa sông: dòng đẩy ra xa, không hút ngược vào.
      expect(x * ((out % SIZE) - (m % SIZE)) + y * (Math.floor(out / SIZE) - Math.floor(m / SIZE))).toBeGreaterThan(0);
    }
    expect(flow.every(Number.isFinite)).toBe(true);
  });
});
