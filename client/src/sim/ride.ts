import { exposure } from './grazers';
import { ALARM, FOOD, MARSH, RIDE, SIZE, SPECIES, isRideable, ridePace, type Gait, type Rideable } from './config';
import { dayOf, seasonOf } from './calendar';
import { distance, isAdult, isHunter, landBetween, setTarget, stride } from './body';
import { lifeOf, nameOf } from './lineage';
import type { Genes } from './genes';
import { bestFood, habitOf } from './needs';
import { drinkable } from './ice';
import { preySight } from './water';
import { tileAt } from './terrain';
import { State, type Animal, type Food, type Species, type World } from './types';

/** strike: vồ hoặc mổ con mồi trước mặt; call: gọi đàn, gọi bầy */
export type Deed = 'eat' | 'drink' | 'hide' | 'mate' | 'strike' | 'call';

/** Người chơi đang nhập vai con nào và đang bảo nó làm gì */
export interface Ride {
  id: number;
  /** Hướng đi, radian; null = đứng yên */
  angle: number | null;
  run: boolean;
  /** Đi rón rén, cho khó bị thấy */
  sneak: boolean;
  deed: Deed | null;
  /** Sức bền 0..1, và đang hụt hơi hay không */
  wind: number;
  spent: boolean;
  /** Tick vừa rẽ gắt gần nhất */
  jinked: number;
  /** Đã ở cạnh bạn đời bao nhiêu tick */
  court: number;
  /** Bạn đời người chơi đã chọn; null = con hợp gần nhất */
  fancy: number | null;
  /** Đã đứng im bao nhiêu tick */
  calm: number;
  /** Cú vồ còn bao nhiêu tick, và từ tick nào mới vồ tiếp được */
  lunge: number;
  ready: number;
  /** Tiếng gọi đàn còn hiệu lực tới tick nào */
  calling: number;
  /** Diệc đang ở trên không */
  aloft: boolean;
  /** Kết quả cú vồ gần nhất */
  last: { hit: boolean; species: Species; tick: number } | null;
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
  /** Vồ hoặc mổ được ngay bây giờ */
  strike: boolean;
  /** Gọi đàn hay gọi bầy được không */
  call: boolean;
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
  if (!a || !isRideable(a.species)) return false;
  if (isHunter(a)) a.chase = 0;
  a.post = null;
  rides.set(w, { id, angle: null, run: false, sneak: false, calm: 0, lunge: 0, ready: 0, calling: 0, aloft: false, last: null, deed: null, wind: 1, spent: false, jinked: -Infinity, court: 0, fancy: null });
  return true;
}

export function dismount(w: World) {
  const a = w.animals.find((b) => b.id === rides.get(w)?.id);
  rides.delete(w);
  // Đang nấp hay đang ăn thì cứ tiếp tục, lượt nghĩ sau nó tự quyết.
  if (a && [State.Flee, State.Alert, State.Hunt, State.Stalk, State.Travel].includes(a.state)) setTarget(a, State.Wander, a.x, a.y);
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
/** Con càng lớn thì cỏ càng ít che được */
const concealed = (w: World, a: Animal) => coverAt(w, a) * RIDE.small[a.species as Rideable];

/** Con mồi khó thấy con thú săn đang được nhập vai tới đâu; những con khác luôn là 1. */
export function stealth(w: World, h: Animal): number {
  if (rides.get(w)?.id !== h.id || h.state === State.Hunt) return 1;
  return (h.state === State.Alert ? RIDE.stealth.still : 1) * (1 - RIDE.stealth.cover * concealed(w, h));
}

/** Con hươu đang được nhập vai, nếu nó đang gọi đàn */
export function herdCaller(w: World): Animal | null {
  const ride = rides.get(w);
  if (!ride || w.tick >= ride.calling) return null;
  return w.animals.find((b) => b.id === ride.id && b.species === 'deer') ?? null;
}

const still = (a: Animal) => a.state === State.Alert || a.state === State.Hide || a.state === State.Rest;

/** Thú săn nhận ra con đang nhập vai từ bao xa, nhân với tầm nhìn; tính cả tiếng động lẫn chỗ nấp. */
export function noticed(w: World, a: Animal): number {
  const { notice, hiding } = RIDE;
  if (a.state === State.Flee) return notice.run;
  if (a.state === State.Wander) return notice.walk * (1 - hiding.walk * concealed(w, a));
  return (still(a) ? notice.still : notice.busy) * (1 - hiding.still * concealed(w, a));
}

/** Con đang nhập vai nằm im trong cỏ thì thú săn đang bám theo có thể mất dấu nó. */
export function vanished(w: World, prey: Animal, hunter: Animal): boolean {
  if (rides.get(w)?.id !== prey.id || !still(prey) || distance(prey, hunter) < RIDE.lostBeyond) return false;
  return w.rng.chance(RIDE.lost * concealed(w, prey));
}

/** Vừa rẽ gắt thì cú vồ dễ trượt */
export const jinking = (w: World, prey: Animal) => {
  const ride = rides.get(w);
  return ride?.id === prey.id && w.tick - ride.jinked <= RIDE.jinkTicks;
};

/** Loài nào săn loài nào, trong các loài nhập vai được */
const FOES: Partial<Record<Species, readonly Species[]>> = { rabbit: ['fox', 'wolf'], deer: ['wolf'] };

/** Những con thú săn mà con đang nhập vai nghe hoặc thấy được, nguy hiểm nhất đứng trước */
export function threats(w: World): Threat[] {
  const ride = rides.get(w);
  const me = ride && w.animals.find((b) => b.id === ride.id);
  const foes = me && FOES[me.species];
  if (!me || !foes) return [];
  const { hear } = RIDE;
  const reach = (me.state === State.Flee ? hear.run : me.state === State.Wander ? hear.walk : hear.still) * preySight(w, me);
  const out: Threat[] = [];
  for (const h of w.animals) {
    if (!foes.includes(h.species)) continue;
    const mine = h.targetId === me.id;
    const peril: Peril = mine && h.state === State.Hunt ? 3 : mine && (h.state === State.Stalk || h.intent === 'wait') ? 2 : 1;
    if (h.state === State.Rest && peril === 1) continue;
    // Đã bị rượt thì lúc nào cũng biết; con rình thì phải lại gần mới nghe được.
    const far = distance(me, h);
    // Đồng loại vừa báo động thì biết cả con mình chưa nghe thấy.
    const told = w.tick < me.alarmUntil && me.alarmBy === h.id;
    if (peril < 3 && !told && far > reach * (h.state === State.Stalk ? RIDE.sneak : 1)) continue;
    out.push({ id: h.id, species: h.species, x: h.x, y: h.y, peril });
  }
  return out.sort((p, q) => q.peril - p.peril || distance(me, p) - distance(me, q)).slice(0, 4);
}

/** Vì sao chưa kết đôi được: còn non, sai mùa, yếu, đang mang thai, vừa sinh, quá đông, không có con nào hợp */
export type Bar = 'young' | 'season' | 'weak' | 'pregnant' | 'resting' | 'crowd' | 'alone';
/** Một con có thể làm bạn đời */
export interface Suitor {
  id: number;
  name: string;
  x: number;
  y: number;
  far: number;
  genes: Genes;
}
export interface Courtship {
  bar: Bar | null;
  /** Số ngày còn phải chờ, khi còn non, đang mang thai hoặc vừa sinh */
  days: number;
  /** Con người chơi đã chọn, chưa chọn thì là con hợp gần nhất */
  partner: Suitor | null;
  /** Vài con hợp ở gần để chọn, gồm cả `partner`; xếp theo số để danh sách không nhảy lung tung khi chúng đi lại */
  choices: Suitor[];
  /** Tên con người chơi đã chọn mà giờ không còn hợp: đã mang thai, đã chết */
  lost: string | null;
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

/** Cha mẹ, con cái; riêng thỏ đông nên tính cả anh chị em */
function related(w: World, a: Animal, b: Animal) {
  const [k, o] = [w.kin.get(a.id), w.kin.get(b.id)];
  if (!k || !o) return false;
  const share = (p: number, q: number) => p > 0 && p === q;
  return k.mother === o.id || k.father === o.id || o.mother === k.id || o.father === k.id || (a.species === 'rabbit' && (share(k.mother, o.mother) || share(k.father, o.father)));
}

const suits = (w: World, a: Animal, b: Animal) => b.species === a.species && b.female !== a.female && barOf(b) === null && !related(w, a, b);

/** Con người chơi đã chọn, nếu nó vẫn còn hợp */
function fancied(w: World, a: Animal): Animal | null {
  const ride = rides.get(w);
  if (ride?.id !== a.id || ride.fancy === null) return null;
  return w.animals.find((b) => b.id === ride.fancy && suits(w, a, b)) ?? null;
}

function lostFancy(w: World, a: Animal): string | null {
  const id = rides.get(w)?.fancy ?? null;
  const life = id === null || fancied(w, a) ? undefined : w.kin.get(id);
  return life ? nameOf(life) : null;
}

/** Con hợp gần nhất trong tầm gọi; đã chọn một con thì chỉ con đó */
function suitor(w: World, a: Animal): Animal | null {
  const only = fancied(w, a);
  let best: Animal | null = null;
  let near = RIDE.court.reach;
  for (const b of w.animals) {
    const d = distance(a, b);
    if (d < near && (only ? b === only : suits(w, a, b)) && b.state !== State.Flee && b.state !== State.Hide && landBetween(w, a, b)) [near, best] = [d, b];
  }
  return best;
}

const MAX_CHOICES = 4;

export function courtship(w: World, a: Animal): Courtship {
  const own = barOf(a) ?? (inSeason(w, a) ? null : 'season');
  const days = own === 'young' ? SPECIES[a.species].adultAge - a.age : own === 'pregnant' ? a.pregnant : own === 'resting' ? a.cooldown : 0;
  const here = own ? null : suitor(w, a);
  let bar: Bar | null = own;
  let partner = here;
  const choices: Animal[] = [];
  if (!own) {
    if (here && crowded(w, a)) bar = 'crowd';
    const all = w.animals.filter((b) => suits(w, a, b)).sort((p, q) => distance(a, p) - distance(a, q));
    // Chỉ đường tới con ở chỗ thưa, tới nơi thì kết đôi được ngay. Con đi thẳng tới được đứng trước.
    const apart: Animal[] = [];
    for (const b of all) {
      if (choices.length === MAX_CHOICES) break;
      if (!crowded(w, b)) (landBetween(w, a, b) ? choices : apart).push(b);
    }
    choices.push(...apart);
    if (!here || bar === 'crowd') partner = fancied(w, a) ?? choices[0] ?? null;
    if (!partner) bar ??= all.length ? 'crowd' : 'alone';
    else if (!choices.slice(0, MAX_CHOICES).includes(partner)) choices.unshift(partner);
    choices.length = Math.min(choices.length, MAX_CHOICES);
    choices.sort((p, q) => p.id - q.id);
  }
  const known = (b: Animal): Suitor => ({ id: b.id, name: nameOf(lifeOf(w, b)), x: b.x, y: b.y, far: distance(a, b), genes: b.genes });
  const carrier = a.female ? undefined : w.animals.find((b) => b.pregnant > 0 && b.mate === a.id);
  return {
    bar,
    days,
    partner: partner && known(partner),
    choices: choices.map(known),
    lost: own ? null : lostFancy(w, a),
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
  mother.sire = father.genes;
  return false;
}

/** Những con có thể sống tiếp thay con vừa chết */
export interface Heir {
  id: number;
  name: string;
  female: boolean;
  age: number;
  bond: 'child' | 'grandchild' | 'mate';
  genes: Genes;
}
/** Đủ để người chơi xếp lại theo gen; bảng trên màn hình chỉ hiện vài con đầu */
const MAX_HEIRS = 40;

/** Con trước, rồi tới cháu, rồi tới bạn đời đang mang con của nó; con lớn đứng trước */
export function heirsOf(w: World, id: number): Heir[] {
  const alive = new Map(w.animals.map((b) => [b.id, b]));
  const out: Heir[] = [];
  const add = (b: Animal | undefined, bond: Heir['bond']) => {
    if (b && b.id !== id && !out.some((h) => h.id === b.id)) out.push({ id: b.id, name: nameOf(lifeOf(w, b)), female: b.female, age: b.age, bond, genes: b.genes });
  };
  const children = w.kin.get(id)?.children ?? [];
  const older = (ids: number[]) => ids.map((i) => alive.get(i)).sort((p, q) => (q?.age ?? 0) - (p?.age ?? 0));
  for (const b of older(children)) add(b, 'child');
  for (const b of older(children.flatMap((c) => w.kin.get(c)?.children ?? []))) add(b, 'grandchild');
  const mates = w.animals.filter((b) => b.pregnant > 0 && b.mate === id);
  for (const b of mates) add(b, 'mate');
  return out.slice(0, MAX_HEIRS);
}

/** Con mồi dễ thấy con đi săn này tới đâu, 1 là thấy từ xa hết tầm mắt */
function betrayed(w: World, a: Animal): number {
  if (isHunter(a)) return exposure(a) * stealth(w, a);
  return a.state === State.Alert ? MARSH.stillness : a.state === State.Stalk ? MARSH.stillness * 2 : 1;
}

/** Ăn được gì ngay tại chỗ, ngoài con mồi */
function morsel(w: World, a: Animal, tile: number, season: number): Food | null {
  if (a.species === 'fox' && w.alpine?.carrion.some((c) => distance(a, c) < 1.2)) return 'carrion';
  const habit = habitOf(w, a, season);
  if (isHunter(a) && habit.foods.includes('mice')) return habit.zones.includes(w.terrain.zone[tile]) ? 'mice' : null;
  return bestFood(w, a, tile, habit).food;
}

export function chances(w: World, a: Animal): Chances {
  const tile = tileAt(a.x, a.y);
  const season = seasonOf(dayOf(w.tick));
  const ride = rides.get(w);
  const hunter = isHunter(a) || a.species === 'heron';
  return {
    eat: ride?.aloft || w.fire[tile] > 0 || w.blocked[tile] ? null : morsel(w, a, tile, season),
    drink: ride?.aloft ? null : brink(w, a) >= 0 ? 'water' : w.iceShare > 0 ? 'snow' : null,
    hide: a.species === 'rabbit' && hole(w, a) >= 0,
    strike: hunter && !!ride && a.energy < RIDE.sated && !ride.spent && !ride.aloft && w.tick >= ride.ready && w.tick >= a.alarmUntil,
    call: a.species === 'deer',
    wind: ride?.wind ?? 1,
    spent: ride?.spent ?? false,
    cover: coverAt(w, a),
    // Ở trong hang thì không con nào vào được.
    shown: a.state === State.Hide ? 0 : hunter ? betrayed(w, a) : noticed(w, a) / RIDE.notice.run,
  };
}

export function breathe(ride: Ride, change: number) {
  ride.wind = Math.min(1, Math.max(0, ride.wind + change));
  if (ride.wind === 0) ride.spent = true;
  else if (ride.wind >= RIDE.secondWind) ride.spent = false;
}

/** Dáng đi thành trạng thái, để những con quanh đây phản ứng như với một con hoang */
const GAITS = {
  prey: { sneak: State.Wander, walk: State.Wander, run: State.Flee },
  hunter: { sneak: State.Stalk, walk: State.Wander, run: State.Hunt },
} as const;

/** Hươu: có thú săn thì báo động cho đàn, không thì gọi đàn đi theo. */
function cry(w: World, a: Animal, ride: Ride) {
  const [foe] = threats(w);
  if (!foe) return void (ride.calling = w.tick + RIDE.call.ticks);
  for (const b of w.animals) if (b.species === a.species && b !== a && distance(a, b) < ALARM.deerRadius) [b.alarmBy, b.alarmUntil] = [foe.id, w.tick + ALARM.ticks];
}

/** Thay cho phần con vật tự nghĩ và tự đi trong một tick. Ăn và uống vẫn do luật chung lo. */
export function steer(w: World, a: Animal, ride: Ride) {
  const kind = a.species as Rideable;
  ride.calm = ride.angle === null ? ride.calm + 1 : 0;
  if (ride.deed === 'call' && kind === 'deer') {
    cry(w, a, ride);
    ride.deed = null;
  }
  if (ride.angle !== null || ride.deed !== 'mate') ride.court = 0;
  if (ride.angle !== null) {
    ride.deed = null;
    const run = ride.run && !ride.spent;
    breathe(ride, run ? -RIDE.tire[kind] : RIDE.wind.walk);
    const turn = ride.angle - a.heading;
    if (run && Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) > RIDE.jink) ride.jinked = w.tick;
    const gait: Gait = run ? 'run' : ride.sneak ? 'sneak' : 'walk';
    stride(w, a, ride.angle, ridePace(kind, gait) * a.genes.speed);
    setTarget(a, GAITS[isHunter(a) ? 'hunter' : 'prey'][gait], a.x, a.y);
    return;
  }
  breathe(ride, RIDE.wind.still);
  if (ride.deed === 'mate' && woo(w, a, ride)) return;
  const can = chances(w, a);
  const spot = ride.deed === 'hide' ? hole(w, a) : ride.deed === 'drink' ? brink(w, a) : -1;
  if (spot >= 0 && spot !== tileAt(a.x, a.y)) {
    const from = { x: a.x, y: a.y };
    stride(w, a, Math.atan2(Math.floor(spot / SIZE) + 0.5 - a.y, (spot % SIZE) + 0.5 - a.x), ridePace(kind, 'walk') * a.genes.speed);
    // Vướng gì đó không bước tới được thì thôi.
    if (a.x === from.x && a.y === from.y) ride.deed = null;
    return setTarget(a, State.Wander, a.x, a.y);
  }
  if (ride.deed === 'hide' && can.hide) return setTarget(a, State.Hide, a.x, a.y, 'burrow');
  if (ride.deed === 'drink' && can.drink && a.water < RIDE.full) return setTarget(a, State.Drink, a.x, a.y, can.drink === 'snow' ? 'snow' : null);
  if (ride.deed === 'eat' && can.eat) {
    const { store } = habitOf(w, a, seasonOf(dayOf(w.tick)));
    if (a.energy < RIDE.full || (store && a.reserve < FOOD.maxReserve)) return setTarget(a, State.Eat, a.x, a.y, can.eat === 'carrion' ? 'scavenge' : null);
  }
  ride.deed = null;
  // Đứng yên thì khó bị thấy hơn, như mọi con thỏ đang nằm im.
  setTarget(a, State.Alert, a.x, a.y);
}
