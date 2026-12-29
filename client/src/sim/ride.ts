import { FOOD, RIDE, SIZE, SPECIES } from './config';
import { dayOf, seasonOf } from './calendar';
import { distance, isHunter, setTarget, stride } from './body';
import { bestFood, habitOf } from './needs';
import { drinkable } from './ice';
import { preySight } from './water';
import { tileAt } from './terrain';
import { State, type Animal, type Food, type Species, type World } from './types';

export type Deed = 'eat' | 'drink' | 'hide';

/** Người chơi đang nhập vai con nào và đang bảo nó làm gì */
export interface Ride {
  id: number;
  /** Hướng đi, radian; null = đứng yên */
  angle: number | null;
  run: boolean;
  deed: Deed | null;
  /** Sức bền 0..1, và đang hụt hơi hay không */
  wind: number;
  spent: boolean;
  /** Tick vừa rẽ gắt gần nhất */
  jinked: number;
}

/** 1 = có thú săn ở gần, 2 = đang rình hoặc chờ mình, 3 = đang rượt mình */
export type Peril = 1 | 2 | 3;
export interface Threat {
  id: number;
  species: Species;
  x: number;
  y: number;
  peril: Peril;
}

/** Những việc làm được ở chỗ đang đứng */
export interface Chances {
  eat: Food | null;
  drink: 'water' | 'snow' | null;
  hide: boolean;
  wind: number;
  spent: boolean;
  /** Cỏ quanh đây che được bao nhiêu, 0..1 */
  cover: number;
  /** Dễ bị thấy tới mức nào, 0..1 */
  shown: number;
}

/** Để ngoài World nên không lọt vào bản lưu: mở lại thế giới thì con vật tự sống tiếp. */
const rides = new WeakMap<World, Ride>();
export const rideOf = (w: World) => rides.get(w);

export function mount(w: World, id: number): boolean {
  const a = w.animals.find((b) => b.id === id);
  if (!a || a.species !== 'rabbit') return false;
  rides.set(w, { id, angle: null, run: false, deed: null, wind: 1, spent: false, jinked: -Infinity });
  return true;
}

export function dismount(w: World) {
  const a = w.animals.find((b) => b.id === rides.get(w)?.id);
  rides.delete(w);
  // Đang nấp hay đang ăn thì cứ tiếp tục, lượt nghĩ sau nó tự quyết.
  if (a && (a.state === State.Flee || a.state === State.Alert)) setTarget(a, State.Wander, a.x, a.y);
}

/** Ô gần nhất trong tầm với thỏa điều kiện, -1 = không có */
function within(w: World, a: Animal, ok: (tile: number) => boolean): number {
  const here = tileAt(a.x, a.y);
  if (ok(here)) return here;
  let best = -1;
  let near = RIDE.reach;
  for (let y = Math.floor(a.y) - 1; y <= Math.floor(a.y) + 1; y++) {
    for (let x = Math.floor(a.x) - 1; x <= Math.floor(a.x) + 1; x++) {
      if (x < 1 || y < 1 || x >= SIZE - 1 || y >= SIZE - 1) continue;
      const tile = y * SIZE + x;
      const d = Math.hypot(x + 0.5 - a.x, y + 0.5 - a.y);
      if (d < near && !w.blocked[tile] && ok(tile)) [near, best] = [d, tile];
    }
  }
  return best;
}
const hole = (w: World, a: Animal) => within(w, a, (t) => w.burrow[t] === 1);
const brink = (w: World, a: Animal) => within(w, a, (t) => drinkable(w, t));

/** Cỏ cao che được bao nhiêu. Dưới gốc cây lớn cỏ thấp nên không che. */
export function coverAt(w: World, a: { x: number; y: number }): number {
  const tile = tileAt(a.x, a.y);
  const [from, to] = RIDE.cover;
  const tall = Math.min(1, Math.max(0, (w.grass[tile] - from) / (to - from)));
  return w.fire[tile] > 0 || w.tree[tile] > 0.5 ? 0 : tall;
}

const still = (a: Animal) => a.state === State.Alert || a.state === State.Hide || a.state === State.Rest;

/** Thú săn nhận ra con đang nhập vai từ bao xa, nhân với tầm nhìn; tính cả tiếng động lẫn chỗ nấp. */
export function noticed(w: World, a: Animal): number {
  const { notice, hiding } = RIDE;
  if (a.state === State.Flee) return notice.run;
  if (a.state === State.Wander) return notice.walk * (1 - hiding.walk * coverAt(w, a));
  return (still(a) ? notice.still : notice.busy) * (1 - hiding.still * coverAt(w, a));
}

/** Con đang nhập vai nằm im trong cỏ thì thú săn đang bám theo có thể mất dấu nó. */
export function vanished(w: World, prey: Animal, hunter: Animal): boolean {
  if (rides.get(w)?.id !== prey.id || !still(prey) || distance(prey, hunter) < RIDE.lostBeyond) return false;
  return w.rng.chance(RIDE.lost * coverAt(w, prey));
}

/** Vừa rẽ gắt thì cú vồ dễ trượt */
export const jinking = (w: World, prey: Animal) => {
  const ride = rides.get(w);
  return ride?.id === prey.id && w.tick - ride.jinked <= RIDE.jinkTicks;
};

/** Những con thú săn mà con đang nhập vai nghe hoặc thấy được, nguy hiểm nhất đứng trước */
export function threats(w: World): Threat[] {
  const ride = rides.get(w);
  const me = ride && w.animals.find((b) => b.id === ride.id);
  if (!me) return [];
  const { hear } = RIDE;
  const reach = (me.state === State.Flee ? hear.run : me.state === State.Wander ? hear.walk : hear.still) * preySight(w);
  const out: Threat[] = [];
  for (const h of w.animals) {
    if (!isHunter(h)) continue;
    const mine = h.targetId === me.id;
    const peril: Peril = mine && h.state === State.Hunt ? 3 : mine && (h.state === State.Stalk || h.intent === 'wait') ? 2 : 1;
    if (h.state === State.Rest && peril === 1) continue;
    // Đã bị rượt thì lúc nào cũng biết; con rình thì phải lại gần mới nghe được.
    const far = distance(me, h);
    if (peril < 3 && far > reach * (h.state === State.Stalk ? RIDE.sneak : 1)) continue;
    out.push({ id: h.id, species: h.species, x: h.x, y: h.y, peril });
  }
  return out.sort((p, q) => q.peril - p.peril || distance(me, p) - distance(me, q)).slice(0, 4);
}

export function chances(w: World, a: Animal): Chances {
  const tile = tileAt(a.x, a.y);
  const season = seasonOf(dayOf(w.tick));
  const ride = rides.get(w);
  return {
    eat: w.fire[tile] > 0 || w.blocked[tile] ? null : bestFood(w, a, tile, habitOf(w, a, season)).food,
    drink: brink(w, a) >= 0 ? 'water' : w.iceShare > 0 ? 'snow' : null,
    hide: hole(w, a) >= 0,
    wind: ride?.wind ?? 1,
    spent: ride?.spent ?? false,
    cover: coverAt(w, a),
    // Ở trong hang thì không con nào vào được.
    shown: a.state === State.Hide ? 0 : noticed(w, a) / RIDE.notice.run,
  };
}

function breathe(ride: Ride, change: number) {
  ride.wind = Math.min(1, Math.max(0, ride.wind + change));
  if (ride.wind === 0) ride.spent = true;
  else if (ride.wind >= RIDE.secondWind) ride.spent = false;
}

/** Thay cho phần con vật tự nghĩ và tự đi trong một tick. Ăn và uống vẫn do luật chung lo. */
export function steer(w: World, a: Animal, ride: Ride) {
  const s = SPECIES[a.species];
  if (ride.angle !== null) {
    ride.deed = null;
    const run = ride.run && !ride.spent;
    breathe(ride, run ? -RIDE.wind.run : RIDE.wind.walk);
    const turn = ride.angle - a.heading;
    if (run && Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) > RIDE.jink) ride.jinked = w.tick;
    stride(w, a, ride.angle, run ? s.run : s.walk * RIDE.walk);
    setTarget(a, run ? State.Flee : State.Wander, a.x, a.y);
    return;
  }
  breathe(ride, RIDE.wind.still);
  const can = chances(w, a);
  const spot = ride.deed === 'hide' ? hole(w, a) : ride.deed === 'drink' ? brink(w, a) : -1;
  if (spot >= 0 && spot !== tileAt(a.x, a.y)) {
    const from = { x: a.x, y: a.y };
    stride(w, a, Math.atan2(Math.floor(spot / SIZE) + 0.5 - a.y, (spot % SIZE) + 0.5 - a.x), s.walk * RIDE.walk);
    // Vướng gì đó không bước tới được thì thôi.
    if (a.x === from.x && a.y === from.y) ride.deed = null;
    return setTarget(a, State.Wander, a.x, a.y);
  }
  if (ride.deed === 'hide' && can.hide) return setTarget(a, State.Hide, a.x, a.y, 'burrow');
  if (ride.deed === 'drink' && can.drink && a.water < RIDE.full) return setTarget(a, State.Drink, a.x, a.y, can.drink === 'snow' ? 'snow' : null);
  if (ride.deed === 'eat' && can.eat) {
    const { store } = habitOf(w, a, seasonOf(dayOf(w.tick)));
    if (a.energy < RIDE.full || (store && a.reserve < FOOD.maxReserve)) return setTarget(a, State.Eat, a.x, a.y);
  }
  ride.deed = null;
  // Đứng yên thì khó bị thấy hơn, như mọi con thỏ đang nằm im.
  setTarget(a, State.Alert, a.x, a.y);
}
