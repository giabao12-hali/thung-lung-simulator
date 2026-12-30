import { distance, landBetween, openWay, setTarget, type Index } from './body';
import { dayOf } from './calendar';
import { record } from './chronicle';
import { DREAD, SIZE, TILES } from './config';
import { tileAt } from './terrain';
import { State, type Animal, type Grave, type Species, type World } from './types';

/**
 * Ký ức về cái chết: nơi có con bị săn thì đồng loại tránh một thời gian, nhờ vậy cỏ ở đó mọc cao trở lại.
 * Càng nhiều con chứng kiến thì cả loài nhớ càng rõ. Hai nhóm nhớ riêng: thỏ, và các loài ăn cỏ lớn.
 */

const groupOf = (s: Species) => (s === 'rabbit' ? 'rabbit' : s === 'deer' || s === 'sheep' || s === 'buffalo' || s === 'goat' ? 'deer' : null);

/** Bản đồ nỗi sợ của loài này theo ô đất, hoặc null nếu loài đó không có */
export function dreadOf(w: World, species: Species): Float32Array | null {
  const group = groupOf(species);
  return group && w.danger[group];
}
export const dreadAt = (w: World, a: Animal, x = a.x, y = a.y) => dreadOf(w, a.species)?.[tileAt(x, y)] ?? 0;

/** Độ cao trung bình của cỏ quanh một điểm */
export function grassNear(w: World, x: number, y: number) {
  let sum = 0;
  let n = 0;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const [tx, ty] = [Math.floor(x) + dx, Math.floor(y) + dy];
      if (tx < 0 || ty < 0 || tx >= SIZE || ty >= SIZE || w.terrain.water[ty * SIZE + tx]) continue;
      sum += w.grass[ty * SIZE + tx];
      n++;
    }
  }
  return n ? sum / n : 0;
}

/** Cỏ ở vòng ngoài, nơi thú vẫn dám tới ăn */
function grassAround(w: World, g: Grave) {
  let sum = 0;
  for (let k = 0; k < 8; k++) sum += grassNear(w, g.x + Math.cos((k * Math.PI) / 4) * DREAD.radius * 1.6, g.y + Math.sin((k * Math.PI) / 4) * DREAD.radius * 1.6);
  return sum / 8;
}

/** Con `prey` vừa bị săn ở đây. */
export function mourn(w: World, prey: Animal, index: Index) {
  const map = dreadOf(w, prey.species);
  if (!map) return;
  let witnesses = 0;
  index.near(prey.species, prey.x, prey.y, DREAD.witness, (b) => b !== prey && witnesses++);
  // Không con nào thấy thì chỉ còn mùi máu để biết.
  const mark = witnesses ? Math.min(1, DREAD.seen + witnesses * DREAD.each) : DREAD.blood;
  const r = DREAD.radius;
  for (let y = Math.max(0, Math.floor(prey.y - r)); y <= Math.min(SIZE - 1, prey.y + r); y++) {
    for (let x = Math.max(0, Math.floor(prey.x - r)); x <= Math.min(SIZE - 1, prey.x + r); x++) {
      const near = 1 - Math.hypot(x + 0.5 - prey.x, y + 0.5 - prey.y) / r;
      if (near <= 0) continue;
      const i = y * SIZE + x;
      map[i] = Math.min(DREAD.most, map[i] + mark * Math.min(1, near * 1.6));
      // Xương thịt còn lại bón cho đất.
      if (near > 0.7 && !w.terrain.water[i]) w.nutrients[i] = Math.min(1, w.nutrients[i] + DREAD.bones);
    }
  }
  w.graves.push({ x: prey.x, y: prey.y, day: dayOf(w.tick), species: prey.species, grass: grassNear(w, prey.x, prey.y) });
  if (w.graves.length > DREAD.graves) w.graves.shift();
}

/** Mỗi ngày nỗi sợ phai đi một phần; chỗ nào hết sợ thì quên luôn. */
export function forget(w: World) {
  for (const map of [w.danger.rabbit, w.danger.deer]) for (let i = 0; i < TILES; i++) if (map[i]) map[i] = map[i] < 0.02 ? 0 : map[i] * DREAD.memory;
  w.graves = w.graves.filter((g) => graveDread(w, g) > DREAD.gone);
  if (w.mourned) return;
  const now = dayOf(w.tick);
  const grown = w.graves.find((g) => {
    const here = grassNear(w, g.x, g.y);
    return now - g.day >= DREAD.regrown.days && here - g.grass >= DREAD.regrown.by && here - grassAround(w, g) >= DREAD.regrown.by;
  });
  if (!grown) return;
  w.mourned = true;
  record(w, 'life', 'Thú tránh nơi đồng loại từng bị săn, cỏ ở đó mọc cao trở lại.');
}

const graveDread = (w: World, g: Grave) => dreadOf(w, g.species)![tileAt(g.x, g.y)];

/** Những nơi loài này đang tránh, nơi đáng sợ nhất đứng trước */
export const shunned = (w: World, species: Species) =>
  w.graves
    .filter((g) => groupOf(g.species) === groupOf(species))
    .map((g) => ({ x: g.x, y: g.y, worth: Math.min(1, graveDread(w, g)) }))
    .sort((a, b) => b.worth - a.worth);

/** Nỗi sợ thắng cái bụng tới đâu: no thì tránh từ xa, đói lả thì đành liều. */
export const uneasy = (a: Animal, dread: number) => dread > DREAD.calm + (1 - a.energy) * DREAD.hungry;

/** Đang đứng ở nơi có con bị săn thì bỏ đi chỗ khác. */
export function shun(w: World, a: Animal): boolean {
  const here = dreadAt(w, a);
  if (a.intent === 'dread' && distance(a, { x: a.tx, y: a.ty }) > 0.5 && here > 0.05) return true;
  if (!uneasy(a, here)) return false;
  let best: { x: number; y: number } | null = null;
  let least = here * 0.8;
  const from = w.rng.range(0, Math.PI * 2);
  for (let k = 0; k < 8; k++) {
    const to = openWay(w, a, from + (k * Math.PI) / 4, DREAD.leave);
    const there = dreadAt(w, a, to.x, to.y);
    if (there >= least || !landBetween(w, a, to)) continue;
    least = there;
    best = to;
  }
  if (!best) return false;
  setTarget(a, State.Wander, best.x, best.y, 'dread');
  return true;
}
