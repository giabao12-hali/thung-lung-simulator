import { expect, it } from 'vitest';
import packed from '../src/scene/animals.bin?inline';
import { CREATURES, Motion, unpackCreatures } from '../src/scene/creatures';

const models = unpackCreatures(await (await fetch(packed)).arrayBuffer());

it('file model đủ các con vật, tư thế nằm trong bảng, chân chạm đất', () => {
  for (const name of CREATURES) {
    const { geometry, material, clips } = models[name];
    const { width, height, data } = material.uniforms.uPoses.value.image as { width: number; height: number; data: Float32Array };
    const index = geometry.index!.array as Uint16Array;
    const far = models[name].far.index!.array as Uint16Array;
    expect(far.length).toBeGreaterThan(400);
    expect(far.length).toBeLessThan(index.length * 0.5);
// Không đỉnh nào thừa, không chỉ số nào vượt bảng.
    expect(index.length % 3).toBe(0);
    expect(new Set([...index, ...far]).size).toBe(width);
    expect([...index, ...far].reduce((a, b) => Math.max(a, b), 0)).toBe(width - 1);
    let low = Infinity;
    for (let i = 0; i < width; i++) low = Math.min(low, data[i * 4 + 1]);
    expect(Math.abs(low)).toBeLessThan(0.02);
    for (const c of Object.values(clips)) expect(c.row + c.count).toBeLessThanOrEqual(height);
  }
  for (const name of ['fox', 'deer', 'stag', 'wolf', 'dog', 'buffalo', 'goat'] as const) {
    expect(Object.keys(models[name].clips).sort()).toEqual(['eat', 'idle', 'run', 'walk']);
    expect(models[name].clips.walk!.stride).toBeGreaterThan(0.4);
  }
});

it('bước chân đi đúng một chu kỳ khi con vật đi hết một sải', () => {
  const { walk, idle } = models.wolf.clips;
  const m = new Motion(0, 0, 3, 0);
  m.step(walk!, 0, 1, 0.016);
  const start = m.phase;
  for (let k = 0; k < 50; k++) m.step(walk!, walk!.stride / 50, 1, 0.016);
  expect(Math.abs(m.phase - start) % 1).toBeCloseTo(0, 5);
  m.step(idle!, 0, 1, 0.016);
  expect(m.blend).toBeLessThan(1);
  const now = new Float32Array(4);
  m.write(now, new Float32Array(4), 0);
  expect(now[0]).toBeGreaterThanOrEqual(idle!.row);
  expect(now[1]).toBeLessThan(idle!.row + idle!.count);
});
