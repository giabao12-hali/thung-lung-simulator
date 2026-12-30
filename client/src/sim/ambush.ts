import { distance, landBetween, setTarget, type HunterAnimal } from './body';
import { record } from './chronicle';
import { AMBUSH, SIZE } from './config';
import { waylaid } from './lineage';
import { tileAt } from './terrain';
import { wornTile } from './trail';
import { State, type Animal, type Haunt, type World } from './types';

/**
 * Nằm rình bên lối mòn. Mỗi con thú săn tự nhớ vài chỗ và đánh giá theo những gì đã gặp ở đó:
 * bắt được mồi thì lần sau quay lại, nằm mãi không thấy gì thì thôi. Mẹ truyền trí nhớ này cho con.
 */

type Spot = { x: number; y: number };
/** Ngửi thấy bao nhiêu con mồi quanh một điểm */
export type Smell = (at: Spot) => number;
const centre = (i: number): Spot => ({ x: (i % SIZE) + 0.5, y: Math.floor(i / SIZE) + 0.5 });

/** Chỗ quen ở ngay gần điểm này, nếu có */
const known = (a: Animal, at: Spot) => a.haunts.find((h) => distance(h, at) < AMBUSH.same);

/**
 * Chọn đoạn lối mòn để canh: so các chỗ quen với vài ô dò thử quanh đây. Chỗ nào cũng phải đang có mùi con mồi;
 * chỗ quen được tính theo những gì đã gặp ở đó, chỗ lạ thì chỉ đoán theo độ mòn của đường.
 */
function choosePath(w: World, a: HunterAnimal, smell: Smell): Spot | null {
  a.haunts = a.haunts.filter((h) => wornTile(w, tileAt(h.x, h.y)) > AMBUSH.gone);
  let best: Spot | null = null;
  let most = 0;
  const weigh = (at: Spot, worth: number) => {
    const scent = smell(at);
    const score = worth + scent * AMBUSH.scent - distance(a, at) * AMBUSH.effort;
    if (!scent || score <= most || !landBetween(w, a, at)) return;
    most = score;
    best = at;
  };
  for (const h of a.haunts) if (h.worth >= AMBUSH.dull && distance(a, h) < AMBUSH.recall) weigh(h, h.worth);
  const reach = AMBUSH.reach[a.species];
  for (let k = 0; k < AMBUSH.looks; k++) {
    const x = a.x + w.rng.range(-reach, reach);
    const y = a.y + w.rng.range(-reach, reach);
    if (x < 2 || y < 2 || x > SIZE - 2 || y > SIZE - 2) continue;
    const tile = tileAt(x, y);
    const worn = wornTile(w, tile);
    if (worn < AMBUSH.worn || w.blocked[tile] || (a.species === 'fox' && w.burrowDist[tile] < AMBUSH.burrowSafe)) continue;
    if (!known(a, centre(tile))) weigh(centre(tile), AMBUSH.guess * (0.7 + worn * 0.6));
  }
  return best;
}

/** Chỗ nằm cách lối mòn vài bước, ưu tiên có cây che. */
function cover(w: World, a: Animal, path: Spot): Spot | null {
  let best: Spot | null = null;
  let most = -Infinity;
  const from = w.rng.range(0, Math.PI * 2);
  for (let k = 0; k < 8; k++) {
    const angle = from + (k * Math.PI) / 4;
    const at = { x: path.x + Math.cos(angle) * AMBUSH.aside, y: path.y + Math.sin(angle) * AMBUSH.aside };
    if (at.x < 1 || at.y < 1 || at.x > SIZE - 1 || at.y > SIZE - 1) continue;
    const tile = tileAt(at.x, at.y);
    if (w.blocked[tile] || w.terrain.river[tile] || !landBetween(w, a, at) || !landBetween(w, a, path)) continue;
    let trees = 0;
    for (const d of [0, 1, -1, SIZE, -SIZE]) trees += w.tree[tile + d] ?? 0;
    const score = trees + w.grass[tile] * 0.5 - wornTile(w, tile) * 2 - distance(a, at) * 0.02;
    if (score > most) {
      most = score;
      best = at;
    }
  }
  return best;
}

/** Không thấy con mồi nào dễ bắt: tới nằm rình bên một lối mòn. Trả về false nếu quanh đây không có chỗ đáng rình. */
export function layAmbush(w: World, a: HunterAnimal, smell: Smell): boolean {
  if (w.tick < a.weary) return false;
  const path = choosePath(w, a, smell);
  if (path && lieBeside(w, a, path)) return true;
  a.weary = w.tick + AMBUSH.retry;
  return false;
}

/** Tới nằm bên đúng đoạn đường này; false nếu không có chỗ nằm. */
export function lieBeside(w: World, a: HunterAnimal, path: Spot): boolean {
  const at = cover(w, a, path);
  if (!at) return false;
  a.post = { ...at, px: path.x, py: path.y, since: w.tick, lying: false, sprung: false };
  setTarget(a, State.Travel, at.x, at.y, 'toambush');
  return true;
}

export const lurking = (a: Animal) => !!a.post && (a.intent === 'ambush' || a.intent === 'toambush');

/** Đi tiếp tới chỗ nằm, hoặc nằm im quay mặt ra lối mòn. Trả về số tick đã nằm chờ, -1 = còn đang đi. */
export function keepAmbush(w: World, a: HunterAnimal): number {
  const p = a.post!;
  if (!p.lying) {
    const late = w.tick - p.since > AMBUSH.walkTicks;
    if (distance(a, p) > 0.7 && !late) {
      setTarget(a, State.Travel, p.x, p.y, 'toambush');
      return -1;
    }
    p.lying = true;
    p.since = w.tick;
  }
  setTarget(a, State.Stalk, a.x, a.y, 'ambush');
  a.targetId = 0;
  const off = Math.atan2(p.py - a.y, p.px - a.x) - a.heading;
  a.heading += Math.min(0.4, Math.max(-0.4, Math.atan2(Math.sin(off), Math.cos(off))));
  return w.tick - p.since;
}

/** Con trong bầy nằm cùng chỗ với đầu đàn, mỗi con lệch ra một chút. */
export function joinAmbush(w: World, a: HunterAnimal, leader: Animal): boolean {
  const p = leader.post;
  if (!p || p.sprung || !lurking(leader)) return false;
  if (!a.post || a.post.px !== p.px || a.post.py !== p.py) {
    const angle = a.id * 2.4;
    const to = { x: p.x + Math.cos(angle) * 1.8, y: p.y + Math.sin(angle) * 1.8 };
    const free = to.x > 1 && to.y > 1 && to.x < SIZE - 1 && to.y < SIZE - 1 && !w.blocked[tileAt(to.x, to.y)] && landBetween(w, a, to);
    if (!free && !landBetween(w, a, p)) return false;
    a.post = { ...p, ...(free ? to : { x: p.x, y: p.y }), since: w.tick, lying: false };
  }
  keepAmbush(w, a);
  return true;
}

/** Rút kinh nghiệm từ lần rình vừa xong. `luck`: 1 = bắt được, 0 = nằm mãi không thấy gì. */
export function learn(w: World, a: Animal, luck: number) {
  const p = a.post;
  a.post = null;
  if (!p) return;
  // Vừa rình xong thì đi săn kiểu khác một lúc.
  a.weary = w.tick + AMBUSH.weary;
  const at = { x: p.px, y: p.py };
  let h = known(a, at);
  if (!h) {
    h = { ...at, worth: AMBUSH.guess, tries: 0, kills: 0 };
    a.haunts.push(h);
    // Đầy trí nhớ thì quên chỗ lâu nhất trong những chỗ kém nhất.
    if (a.haunts.length > AMBUSH.memory) {
      const worst = a.haunts.slice(0, -1).reduce((m, b) => (b.worth < m.worth ? b : m));
      a.haunts = a.haunts.filter((b) => b !== worst);
    }
  }
  h.tries++;
  h.worth += (luck - h.worth) * AMBUSH.learning;
  if (luck < 1) return;
  h.kills++;
  waylaid(w, a);
  if (w.lurked) return;
  w.lurked = true;
  record(w, 'life', a.species === 'wolf' ? 'Bầy sói biết nằm rình bên lối mòn, chờ con mồi tự đi tới.' : 'Một con cáo biết nằm rình bên lối mòn, chờ con mồi tự đi tới.', a.id);
}

/** Những chỗ con vật còn muốn quay lại, chỗ tốt nhất đứng trước */
export const goodHaunts = (a: Animal) => a.haunts.filter((h) => h.worth >= AMBUSH.dull).sort((p, q) => q.worth - p.worth);

/** Con non lớn lên bên mẹ nên biết sẵn những chỗ mẹ hay rình, chỉ là chưa tin hẳn. */
export const taught = (mother: Animal): Haunt[] =>
  goodHaunts(mother).map((h) => ({ ...h, worth: AMBUSH.guess + (h.worth - AMBUSH.guess) * AMBUSH.taught, tries: 0, kills: 0 }));
