import { FOOD, RIDE, SIZE, SPECIES } from './config';
import { dayOf, seasonOf } from './calendar';
import { setTarget, stride } from './body';
import { bestFood, habitOf } from './needs';
import { drinkable } from './ice';
import { tileAt } from './terrain';
import { State, type Animal, type Food, type World } from './types';

export type Deed = 'eat' | 'drink' | 'hide';

/** Người chơi đang nhập vai con nào và đang bảo nó làm gì */
export interface Ride {
  id: number;
  /** Hướng đi, radian; null = đứng yên */
  angle: number | null;
  run: boolean;
  deed: Deed | null;
}

/** Những việc làm được ở chỗ đang đứng */
export interface Chances {
  eat: Food | null;
  drink: 'water' | 'snow' | null;
  hide: boolean;
}

/** Để ngoài World nên không lọt vào bản lưu: mở lại thế giới thì con vật tự sống tiếp. */
const rides = new WeakMap<World, Ride>();
export const rideOf = (w: World) => rides.get(w);

export function mount(w: World, id: number): boolean {
  const a = w.animals.find((b) => b.id === id);
  if (!a || a.species !== 'rabbit') return false;
  rides.set(w, { id, angle: null, run: false, deed: null });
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

export function chances(w: World, a: Animal): Chances {
  const tile = tileAt(a.x, a.y);
  const season = seasonOf(dayOf(w.tick));
  return {
    eat: w.fire[tile] > 0 || w.blocked[tile] ? null : bestFood(w, a, tile, habitOf(w, a, season)).food,
    drink: brink(w, a) >= 0 ? 'water' : w.iceShare > 0 ? 'snow' : null,
    hide: hole(w, a) >= 0,
  };
}

/** Thay cho phần con vật tự nghĩ và tự đi trong một tick. Ăn và uống vẫn do luật chung lo. */
export function steer(w: World, a: Animal, ride: Ride) {
  const s = SPECIES[a.species];
  if (ride.angle !== null) {
    ride.deed = null;
    stride(w, a, ride.angle, ride.run ? s.run : s.walk * RIDE.walk);
    setTarget(a, ride.run ? State.Flee : State.Wander, a.x, a.y);
    return;
  }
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
