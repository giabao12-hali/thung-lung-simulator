import { expect, it } from 'vitest';
import packed from '../src/scene/animals.bin?inline';
import { CREATURES, unpackCreatures } from '../src/scene/creatures';
import { furOf, legsOf } from '../src/scene/figure';
import { GENES } from '../src/sim/config';

const models = unpackCreatures(await (await fetch(packed)).arrayBuffer());

it('lông phồng ra ở thân, không đụng tới bàn chân, và thân không bị nứt', () => {
  for (const name of CREATURES) {
    const { geometry, far, material } = models[name];
    const fur = geometry.attributes.aFur.array;
    const poses = material.uniforms.uPoses.value.image.data as Float32Array;
    expect(far.attributes.aFur).toBe(geometry.attributes.aFur);
    expect([...fur].every(Number.isFinite)).toBe(true);
    const seen = new Map<string, string>();
    let puffed = 0;
    for (let i = 0; i < fur.length / 3; i++) {
      const push = [fur[i * 3], fur[i * 3 + 1], fur[i * 3 + 2]];
      const size = Math.hypot(...push);
      if (size > 0.01) puffed++;
      if (poses[i * 4 + 1] < 0.05) expect(size).toBe(0);
      const at = [0, 1, 2].map((k) => Math.round(poses[i * 4 + k] * 2000)).join();
      expect(seen.get(at) ?? push.join()).toBe(push.join());
      seen.set(at, push.join());
    }
    // Diệc đang bay giữ nguyên hình cánh.
    if (name === 'stork') expect(puffed).toBe(0);
    else expect(puffed).toBeGreaterThan(40);
  }
});

it('gen mức thường thì giữ nguyên hình, gen nhanh thì chân dài, lông dày thì phồng', () => {
  expect([legsOf(1), furOf(1)]).toEqual([0, 0]);
  expect(legsOf(1.1)).toBeGreaterThan(0.1);
  expect(legsOf(GENES.min)).toBeGreaterThan(-0.6);
  expect(furOf(1.1)).toBeGreaterThan(0.1);
  expect(furOf(0.9)).toBeLessThan(-0.05);
});
