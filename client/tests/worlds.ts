import { pack, unpack } from '../src/sim/save';
import type { World } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';

const ready = new Map<string, World>();
const copy = (w: World): World => unpack(structuredClone(pack(w)));

/** Thế giới đã chạy tới một tick; chỉ phải chạy một lần, sau đó mỗi test nhận một bản sao riêng. */
export function worldAt(seed: number, ticks: number): World {
  const key = `${seed}@${ticks}`;
  let w = ready.get(key);
  if (!w) {
    w = createWorld(seed);
    while (w.tick < ticks) step(w);
    ready.set(key, w);
  }
  return copy(w);
}
