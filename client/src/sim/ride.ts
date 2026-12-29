import { FOOD, RIDE, SIZE, SPECIES } from './config';
import { dayOf, seasonOf } from './calendar';
import { distance, isAdult, isHunter, landBetween, setTarget, stride } from './body';
import { lifeOf, nameOf } from './lineage';
import { bestFood, habitOf } from './needs';
import { drinkable } from './ice';
import { preySight } from './water';
import { tileAt } from './terrain';
import { State, type Animal, type Food, type Species, type World } from './types';

export type Deed = 'eat' | 'drink' | 'hide' | 'mate';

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
  /** Đã ở cạnh bạn đời bao nhiêu tick */
  court: number;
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
  rides.set(w, { id, angle: null, run: false, deed: null, wind: 1, spent: false, jinked: -Infinity, court: 0 });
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

/** Vì sao chưa kết đôi được: còn non, sai mùa, yếu, đang mang thai, vừa sinh, quá đông, không có con nào hợp */
export type Bar = 'young' | 'season' | 'weak' | 'pregnant' | 'resting' | 'crowd' | 'alone';
export interface Courtship {
  bar: Bar | null;
  /** Số ngày còn phải chờ, khi còn non, đang mang thai hoặc vừa sinh */
  days: number;
  /** Con hợp nhất ở gần nhất */
  partner: { id: number; name: string; x: number; y: number } | null;
  /** Đã đủ gần để kết đôi */
  near: boolean;
  /** Đang làm quen tới đâu, 0..1 */
  progress: number;
  old: boolean;
  /** Con cái đang mang con của mình, nếu mình là con đực */
  expecting: string | null;
}

/** Những điều của riêng con cái: khỏe, không mang thai, đã nghỉ đủ sau lứa trước */
const barOf = (a: Animal): Bar | null => (!isAdult(a) ? 'young' : !a.female ? null : a.pregnant > 0 ? 'pregnant' : a.cooldown > 0 ? 'resting' : a.energy < RIDE.fertile ? 'weak' : null);

const inSeason = (w: World, a: Animal) => SPECIES[a.species].breedSeasons[seasonOf(dayOf(w.tick))];

function crowded(w: World, a: Animal) {
  const { crowdRadius, crowdLimit, adultAge } = SPECIES[a.species];
  let n = 0;
  for (const b of w.animals) if (b.species === a.species && b.age >= adultAge && distance(a, b) < crowdRadius) n++;
  return n > crowdLimit;
}

/** Cha mẹ, con cái, anh chị em */
function related(w: World, a: Animal, b: Animal) {
  const [k, o] = [w.kin.get(a.id), w.kin.get(b.id)];
  if (!k || !o) return false;
  const share = (p: number, q: number) => p > 0 && p === q;
  return k.mother === o.id || k.father === o.id || o.mother === k.id || o.father === k.id || share(k.mother, o.mother) || share(k.father, o.father);
}

const suits = (w: World, a: Animal, b: Animal) => b.species === a.species && b.female !== a.female && barOf(b) === null && !related(w, a, b);

/** Con hợp gần nhất trong tầm gọi */
function suitor(w: World, a: Animal): Animal | null {
  let best: Animal | null = null;
  let near = RIDE.court.reach;
  for (const b of w.animals) {
    const d = distance(a, b);
    if (d < near && suits(w, a, b) && b.state !== State.Flee && b.state !== State.Hide && landBetween(w, a, b)) [near, best] = [d, b];
  }
  return best;
}

export function courtship(w: World, a: Animal): Courtship {
  const own = barOf(a) ?? (inSeason(w, a) ? null : 'season');
  const days = own === 'young' ? SPECIES[a.species].adultAge - a.age : own === 'pregnant' ? a.pregnant : own === 'resting' ? a.cooldown : 0;
  const here = own ? null : suitor(w, a);
  let bar: Bar | null = own;
  let partner = here;
  if (!own && here && crowded(w, a)) bar = 'crowd';
  if (!own && (!here || bar === 'crowd')) {
    // Chỉ đường tới con ở chỗ thưa, tới nơi thì kết đôi được ngay.
    const all = w.animals.filter((b) => suits(w, a, b)).sort((p, q) => distance(a, p) - distance(a, q));
    partner = all.find((b) => !crowded(w, b) && landBetween(w, a, b)) ?? all.find((b) => !crowded(w, b)) ?? null;
    if (!partner) bar ??= all.length ? 'crowd' : 'alone';
  }
  const carrier = a.female ? undefined : w.animals.find((b) => b.pregnant > 0 && b.mate === a.id);
  return {
    bar,
    days,
    partner: partner && { id: partner.id, name: nameOf(lifeOf(w, partner)), x: partner.x, y: partner.y },
    near: here !== null && bar === null,
    progress: Math.min(1, (rides.get(w)?.court ?? 0) / RIDE.court.ticks),
    old: a.age > a.maxAge * 0.8,
    expecting: carrier ? nameOf(lifeOf(w, carrier)) : null,
  };
}

/** Một tick làm quen. Trả về false nếu không còn con nào chịu ở lại. */
function woo(w: World, a: Animal, ride: Ride): boolean {
  const b = barOf(a) === null && inSeason(w, a) ? suitor(w, a) : null;
  if (!b || crowded(w, a)) return false;
  setTarget(a, State.Mate, a.x, a.y);
  setTarget(b, State.Mate, a.x, a.y);
  if (distance(a, b) > RIDE.court.close || ++ride.court < RIDE.court.ticks) return true;
  const [mother, father] = a.female ? [a, b] : [b, a];
  mother.pregnant = SPECIES[mother.species].gestation;
  mother.mate = father.id;
  return false;
}

/** Những con có thể sống tiếp thay con vừa chết */
export interface Heir {
  id: number;
  name: string;
  female: boolean;
  age: number;
  bond: 'child' | 'grandchild' | 'mate';
}
const MAX_HEIRS = 5;

/** Con trước, rồi tới cháu, rồi tới bạn đời đang mang con của nó; con lớn đứng trước */
export function heirsOf(w: World, id: number): Heir[] {
  const alive = new Map(w.animals.map((b) => [b.id, b]));
  const out: Heir[] = [];
  const add = (b: Animal | undefined, bond: Heir['bond']) => {
    if (b && b.id !== id && !out.some((h) => h.id === b.id)) out.push({ id: b.id, name: nameOf(lifeOf(w, b)), female: b.female, age: b.age, bond });
  };
  const children = w.kin.get(id)?.children ?? [];
  const older = (ids: number[]) => ids.map((i) => alive.get(i)).sort((p, q) => (q?.age ?? 0) - (p?.age ?? 0));
  for (const b of older(children)) add(b, 'child');
  for (const b of older(children.flatMap((c) => w.kin.get(c)?.children ?? []))) add(b, 'grandchild');
  const mates = w.animals.filter((b) => b.pregnant > 0 && b.mate === id);
  for (const b of mates) add(b, 'mate');
  return out.slice(0, MAX_HEIRS);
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
  if (ride.angle !== null || ride.deed !== 'mate') ride.court = 0;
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
  if (ride.deed === 'mate' && woo(w, a, ride)) return;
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
