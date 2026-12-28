import { describe, expect, it } from 'vitest';
import { move, setTarget } from '../src/sim/body';
import { inYard } from '../src/sim/obstacles';
import { State } from '../src/sim/types';
import { createWorld } from '../src/sim/world';

/** Đặt một con vào chỗ (x, y) tính từ tâm lán, cho đi một mình tới (tx, ty) trong 300 bước. */
function walk(seed: number, species: 'sheep' | 'wolf' | 'deer', x: number, y: number, tx: number, ty: number) {
  const w = createWorld(seed, 'steppe');
  const c = { x: (w.flock!.fold % 96) + 0.5, y: Math.floor(w.flock!.fold / 96) + 0.5 };
  const a = w.animals.find((b) => b.species === species)!;
  w.animals = [a];
  w.flock!.hay = 1;
  [a.x, a.y] = [c.x + x, c.y + y];
  setTarget(a, State.Travel, c.x + tx, c.y + ty);
  for (let k = 0; k < 300 && Math.hypot(a.x - a.tx, a.y - a.ty) > 0.4; k++) move(w, a, 0.1);
  return { left: Math.hypot(a.x - a.tx, a.y - a.ty), inside: inYard(w, a) };
}

describe('sân lán khi cỏ khô đầy', () => {
  for (const species of ['sheep', 'wolf', 'deer'] as const) {
    it(`${species}: từ sau đống cỏ ra được khỏi sân`, () => {
      for (const seed of [7, 9, 42]) expect(walk(seed, species, -2, -0.5, -4, -2).inside).toBe(false);
    });
    it(`${species}: từ sau đống cỏ tới được máng nước`, () => {
      for (const seed of [7, 9, 42]) expect(walk(seed, species, -2, -0.5, 0.75, 0.9).left).toBeLessThan(0.5);
    });
    it(`${species}: từ trước lán vòng được ra bên hông`, () => {
      for (const seed of [7, 9, 42]) expect(walk(seed, species, 0.4, 0, 2.2, -1.2).left).toBeLessThan(0.5);
    });
  }
});
