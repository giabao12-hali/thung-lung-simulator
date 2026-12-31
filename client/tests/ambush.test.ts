import { expect, it } from 'vitest';
import { goodHaunts, layAmbush, learn, lurking, taught } from '../src/sim/ambush';
import { spawn } from '../src/sim/animals';
import { distance, type HunterAnimal } from '../src/sim/body';
import { AMBUSH, SIZE, TICKS_PER_DAY } from '../src/sim/config';
import { forceActivity } from '../src/sim/debug';
import { exposure } from '../src/sim/grazers';
import { pack, unpack } from '../src/sim/save';
import { tileAt } from '../src/sim/terrain';
import { TRAIL_SIZE } from '../src/sim/trail';
import { State, type Animal, type World } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';
import { worldAt } from './worlds';

const wear = (w: World, tile: number, worn: number) => {
  const at = Math.floor(tile / SIZE) * 2 * TRAIL_SIZE + (tile % SIZE) * 2;
  for (const d of [0, 1, TRAIL_SIZE, TRAIL_SIZE + 1]) w.trail[at + d] = worn;
};

/** Bãi đất trống, xa hang, có hai đoạn lối mòn nằm hai bên con cáo, cách nó như nhau */
function crossroads() {
  const w = createWorld(42);
  w.animals = [];
  w.trail.fill(0);
  w.burrowDist.fill(9);
  const land = new Set(w.terrain.land);
  const mid = w.terrain.land.find((i) => {
    if (i % SIZE < 14 || i % SIZE > SIZE - 14) return false;
    for (let y = -4; y <= 4; y++) for (let x = -11; x <= 11; x++) if (!land.has(i + y * SIZE + x)) return false;
    return true;
  })!;
  const [left, right] = [mid - 7, mid + 7];
  for (const i of [left, right]) for (let y = -2; y <= 2; y++) for (let x = -1; x <= 1; x++) wear(w, i + y * SIZE + x, 0.6);
  const at = (i: number) => ({ x: (i % SIZE) + 0.5, y: Math.floor(i / SIZE) + 0.5 });
  const fox = spawn(w, 'fox', at(mid).x, at(mid).y, 10) as HunterAnimal;
  return { w, fox, left: at(left), right: at(right) };
}
const everywhere = () => 3;

/** Trong nhiều lần chọn, bao nhiêu phần chọn canh ở `spot` */
function picks(w: World, fox: HunterAnimal, spot: { x: number; y: number }) {
  let n = 0;
  for (let k = 0; k < 40; k++) {
    fox.weary = 0;
    if (layAmbush(w, fox, everywhere) && distance({ x: fox.post!.px, y: fox.post!.py }, spot) < 3) n++;
  }
  return n / 40;
}

/** Con vật vừa rình xong ở `spot` */
const lay = (fox: Animal, { x, y }: { x: number; y: number }) => (fox.post = { x, y, px: x, py: y, since: 0, lying: true, sprung: false });

it('chỗ nào bắt được mồi thì quay lại, chỗ nào vắng thì bỏ', () => {
  const { w, fox, left, right } = crossroads();
  lay(fox, right);
  learn(w, fox, 1);
  expect(picks(w, fox, right)).toBe(1);

  // Con khác từng nằm mãi ở đúng chỗ đó mà không thấy gì.
  const other = spawn(w, 'fox', fox.x, fox.y, 10) as HunterAnimal;
  lay(other, right);
  learn(w, other, 0);
  expect(goodHaunts(other)).toHaveLength(0);
  expect(picks(w, other, right)).toBe(0);
  expect(picks(w, other, left)).toBeGreaterThan(0.3);

  // Chỗ quen mà hết mồi thì vài lần cũng chán.
  for (let k = 0; k < 3; k++) {
    lay(fox, right);
    learn(w, fox, 0);
  }
  expect(picks(w, fox, right)).toBe(0);
});

it('không có mùi con mồi hay lối mòn đã mất thì không rình', () => {
  const { w, fox, right } = crossroads();
  expect(layAmbush(w, fox, () => 0)).toBe(false);
  lay(fox, right);
  learn(w, fox, 1);
  w.trail.fill(0);
  fox.weary = 0;
  expect(layAmbush(w, fox, everywhere)).toBe(false);
  expect(fox.haunts).toHaveLength(0);
});

it('con non biết những chỗ mẹ hay rình nhưng chưa tin bằng mẹ', () => {
  const { w, fox, left, right } = crossroads();
  lay(fox, right);
  learn(w, fox, 1);
  lay(fox, left);
  learn(w, fox, 0);
  const [cub, ...more] = taught(fox);
  expect(more).toHaveLength(0);
  expect(distance(cub, right)).toBe(0);
  expect(cub.worth).toBeLessThan(goodHaunts(fox)[0].worth);
  expect(cub.worth).toBeGreaterThan(AMBUSH.guess);
  expect(cub.kills).toBe(0);
});

it('nằm im bên đường thì khó bị thấy, thỏ đi tới sát bên thì vồ', () => {
  let sprung = 0;
  let caught = 0;
  for (let k = 0; k < 40; k++) {
    const { w, fox, right } = crossroads();
    for (let n = 0; n < k; n++) w.rng.range(0, 1);
    Object.assign(fox, { x: right.x, y: right.y + 1.8, energy: 0.5, water: 1 });
    lay(fox, right);
    Object.assign(fox.post!, { x: fox.x, y: fox.y });
    Object.assign(fox, { intent: 'ambush', state: State.Stalk });
    expect(exposure(fox)).toBeLessThan(exposure({ ...fox, intent: 'stalk' }));
    const rabbit = spawn(w, 'rabbit', right.x - 5, right.y, 10);
    Object.assign(rabbit, { energy: 0.9, water: 1 });
    for (let n = 0; n < 120 && !fox.post?.sprung && w.animals.includes(rabbit); n++) {
      Object.assign(rabbit, { state: State.Wander, intent: null, tx: right.x + 5, ty: right.y });
      step(w);
    }
    if (!fox.post?.sprung) continue;
    sprung++;
    expect(fox.reasons[0]).toBe('passing');
    for (let n = 0; n < 80 && fox.post; n++) step(w);
    // Trúng hay trượt thì cũng rút được kinh nghiệm.
    expect(fox.haunts).toHaveLength(1);
    caught += fox.haunts[0].kills;
  }
  expect(sprung).toBeGreaterThan(24);
  // Đo trên 500 lần thì vồ trúng chừng 17-19%.
  expect(caught).toBeGreaterThan(sprung * 0.05);
});

it('trong thung lũng thật, cáo tự tìm chỗ rình và nhớ lại', () => {
  const w = worldAt(42, 2 * 24 * TICKS_PER_DAY);
  const foxes = w.animals.filter((a) => a.species === 'fox' || a.species === 'wolf');
  expect(foxes.some((a) => a.haunts.length > 0)).toBe(true);
  for (const a of w.animals) {
    expect(a.haunts.length).toBeLessThanOrEqual(AMBUSH.memory);
    if (a.species !== 'fox' && a.species !== 'wolf') expect(a.post).toBeNull();
  }
  const id = forceActivity(w, 'ambush')!;
  const fox = w.animals.find((a) => a.id === id)!;
  expect(lurking(fox)).toBe(true);
  expect(w.terrain.water[tileAt(fox.post!.x, fox.post!.y)]).toBe(0);
});

it('bản lưu cũ chưa có trí nhớ này vẫn mở và chạy tiếp được', () => {
  const old = structuredClone(pack(worldAt(42, 400)));
  for (const a of old.animals) for (const key of ['haunts', 'post', 'weary']) delete (a as unknown as Record<string, unknown>)[key];
  const w = unpack(old);
  for (let k = 0; k < 400; k++) step(w);
  expect(w.animals.every((a) => Array.isArray(a.haunts) && a.weary >= 0)).toBe(true);
});
