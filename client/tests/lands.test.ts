import { describe, expect, it } from 'vitest';
import { ALL_BIOMES, BIOMES, residents, type Biome } from '../src/sim/biomes';
import { DAYS_PER_YEAR, TICKS_PER_DAY } from '../src/sim/config';
import { ALL_ZONES } from '../src/sim/habits';
import { pack, unpack } from '../src/sim/save';
import { createTerrain } from '../src/sim/terrain';
import { createLands, createWorld, step } from '../src/sim/world';

const NEW = ALL_BIOMES.filter((b) => b !== 'forest');

describe('bốn bản đồ', () => {
  it.each(NEW)('%s: địa hình dùng được với mọi hạt giống', (biome) => {
    for (const seed of [1, 7, 42, 99, 2024, 31337]) {
      const t = createTerrain(seed, biome);
      expect(t.river.some((r) => r > 0), `sông, hạt giống ${seed}`).toBe(true);
      for (const z of ALL_ZONES) {
        const tiles = t.land.filter((i) => t.zone[i] === z);
        expect(tiles.length, `${BIOMES[biome].zones[z]}, hạt giống ${seed}`).toBeGreaterThan(100);
        // Vùng nào cũng đi tới được.
        expect(t.toZone[z][t.land[0]]).not.toBe(-1);
      }
      // Không có chỗ nào bị nước cắt rời khỏi bờ uống nước.
      expect(t.land.every((i) => t.toShore[i] !== -1)).toBe(true);
    }
  });

  it('cùng hạt giống nhưng mỗi bản đồ một dáng, một khí hậu', () => {
    const [forest, steppe, marsh, snow] = ALL_BIOMES.map((b) => createTerrain(42, b));
    expect(marsh.land.length).toBeLessThan(forest.land.length);
    expect(steppe.land.length).toBeGreaterThan(forest.land.length);
    const winter = (b: Biome) => BIOMES[b].temp[3];
    expect(winter('snow')).toBeLessThan(winter('forest'));
    expect(winter('marsh')).toBeGreaterThan(winter('forest'));
    expect(snow.height).not.toEqual(forest.height);
  });

  it('mở bản lưu cũ chỉ có thung lũng: giữ nguyên nó, thêm ba bản đồ cùng ngày', () => {
    const old = createWorld(42);
    while (old.tick < 3.5 * TICKS_PER_DAY) step(old);
    const saved: Partial<ReturnType<typeof pack>> = structuredClone(pack(old));
    delete saved.biome;
    const valley = unpack(saved as ReturnType<typeof pack>);
    const lands = createLands(valley.seed, valley.tick, [valley]);
    expect(lands.map((w) => w.biome)).toEqual([...ALL_BIOMES]);
    expect(lands[0]).toEqual(old);
    for (let k = 0; k < TICKS_PER_DAY; k++) for (const w of lands) step(w);
    expect(new Set(lands.map((w) => w.tick)).size).toBe(1);
  }, 30_000);

  it('các bản đồ không ảnh hưởng nhau khi chạy xen kẽ', () => {
    const alone = createWorld(7, 'marsh');
    const together = createLands(7);
    for (let k = 0; k < 3 * TICKS_PER_DAY; k++) {
      step(alone);
      for (const w of together) step(w);
    }
    expect(together.find((w) => w.biome === 'marsh')).toEqual(alone);
  }, 30_000);

  it.each(NEW)('%s: các loài sống ở đây trụ được 6 năm', (biome) => {
    const w = createWorld(7, biome);
    while (w.tick < 6 * DAYS_PER_YEAR * TICKS_PER_DAY) step(w);
    for (const x of residents(biome)) expect(w.history.filter((s) => s.counts[x] > 0).length / w.history.length, x).toBeGreaterThan(0.7);
    expect(Math.max(...w.history.map((s) => s.counts.rabbit))).toBeLessThan(2000);
  }, 60_000);
});
