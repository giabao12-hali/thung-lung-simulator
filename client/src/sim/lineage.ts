import { DAYS_PER_YEAR, SPECIES, TICKS_PER_DAY } from './config';
import { dayOf, inDays, nameIn } from './calendar';
import { record } from './chronicle';
import { noteArrival, noteDeath } from './ledger';
import { freshName } from './names';
import { tileAt } from './terrain';
import { ALL_SPECIES, State, type Animal, type DeathCause, type Kin, type LifeEvent, type Species, type World } from './types';

/**
 * Gia phả và tiểu sử. Phần này chỉ ghi chép: không dùng bộ ngẫu nhiên và không sửa con vật nào,
 * nên có hay không có nó thì thung lũng vẫn diễn ra y hệt.
 */

const EVERY = 20;
const MAX_EVENTS = 30;
const MAX_NEWS = 40;
/** Bầy từ chừng này con mới tính là bầy, và phải dẫn liền chừng này ngày mới là đầu đàn */
const PACK = 3;
const LEAD_DAYS = 1.5;
const ANCESTORS_KEPT = 3;

const DIED: Record<DeathCause, string> = {
  hunger: 'chết đói',
  thirst: 'chết khát',
  hunted: 'bị ăn thịt',
  age: 'chết già',
  fire: 'chết cháy',
  ice: 'chết vì sụt băng',
  meteor: 'chết vì sao băng rơi trúng',
  culled: 'bị người chăn cừu giết',
};
const lower = (w: World, s: Species) => nameIn(s, w.biome).toLowerCase();
const upperFirst = (s: string) => s[0].toUpperCase() + s.slice(1);
const lowerFirst = (s: string) => s[0].toLowerCase() + s.slice(1);

export const nameOf = (k: Kin) => k.name ?? k.given;
export const years = (days: number) => (days < DAYS_PER_YEAR ? `${Math.floor(inDays(days))} ngày` : `${(days / DAYS_PER_YEAR).toFixed(1).replace('.', ',')} năm`);

export function enroll(w: World, a: Animal, origin: Kin['origin'], mother?: Kin, father?: Kin, called = false): Kin {
  noteArrival(w, a.species, origin, called);
  const taken = new Set<string>();
  for (const other of w.kin.values()) if (other.died === null) taken.add(nameOf(other));
  const k: Kin = {
    id: a.id,
    species: a.species,
    female: a.female,
    given: freshName(a.id, taken),
    name: null,
    loved: false,
    origin,
    born: dayOf(w.tick) - a.age,
    died: null,
    cause: null,
    killer: null,
    zone: 0,
    mother: mother?.id ?? 0,
    father: father?.id ?? 0,
    children: [],
    generation: Math.max(mother?.generation ?? 0, father?.generation ?? 0) + 1,
    events: [],
    escapes: 0,
    kills: 0,
    winters: 0,
    ledTicks: 0,
    alpha: false,
    low: null,
    forded: false,
    warned: -1,
    genes: a.genes,
  };
  w.kin.set(a.id, k);
  mother?.children.push(a.id);
  father?.children.push(a.id);
  return k;
}

export const lifeOf = (w: World, a: Animal) => w.kin.get(a.id) ?? enroll(w, a, 'start');

function tell(w: World, k: Kin, text: string) {
  if (!k.loved) return;
  w.news.push({ id: k.id, text });
  if (w.news.length > MAX_NEWS) w.news.shift();
}

/** Ghi một chuyện vào tiểu sử. `gap`: chuyện cùng loại trong chừng này ngày thì coi là một. */
function note(w: World, k: Kin, kind: LifeEvent['kind'], text: string, gap = 0): boolean {
  const day = dayOf(w.tick);
  if (gap && k.events.some((e) => e.kind === kind && day - e.day < gap)) return false;
  const last = k.events.at(-1);
  if (last?.text === text) {
    last.day = day;
    last.times++;
  } else k.events.push({ day, kind, text, times: 1 });
  if (k.events.length > MAX_EVENTS) {
    // Bỏ chuyện thoát chết cũ trước; số lần thì vẫn được đếm riêng.
    const old = k.events.findIndex((e) => e.kind === 'escape');
    k.events.splice(Math.max(0, old), 1);
  }
  tell(w, k, `${nameOf(k)} vừa ${lowerFirst(text)}`);
  return true;
}

export function escaped(w: World, prey: Animal, by: Species) {
  const k = lifeOf(w, prey);
  if (note(w, k, 'escape', `Thoát khỏi ${lower(w, by)}`, 0.25)) k.escapes++;
}

export function caught(w: World, prey: Animal, hunter: Animal) {
  const k = lifeOf(w, hunter);
  lifeOf(w, prey).killer = { id: k.id, species: k.species };
  if (++k.kills === 1) note(w, k, 'kill', `Hạ được con mồi đầu tiên, một con ${lower(w, prey.species)}`);
}

/** Nằm rình bên lối mòn mà bắt được mồi; chỉ kể lần đầu */
export function waylaid(w: World, hunter: Animal) {
  const text = 'Nằm rình bên lối mòn và bắt được mồi';
  const k = lifeOf(w, hunter);
  if (!k.events.some((e) => e.text === text)) note(w, k, 'kill', text);
}

/** Chó đuổi được sói khỏi đàn cừu */
export const drove = (w: World, dog: Animal) => note(w, lifeOf(w, dog), 'guard', 'Đuổi được sói khỏi đàn cừu', 0.25);

export const climbedOut = (w: World, a: Animal) => note(w, lifeOf(w, a), 'ice', 'Sụt băng nhưng ngoi lên được', 0.1);

export const blessed = (w: World, a: Animal) => note(w, lifeOf(w, a), 'blessing', 'Được bạn chữa lành', 0.1);

export const rescued = (w: World, a: Animal, who: string) => note(w, lifeOf(w, a), 'blessing', `Kiệt sức, được ${who} cứu`, 0.1);

/** Gọi sau khi đàn con đã sinh xong và đã biết con nào đực, con nào cái. */
export function gaveBirth(w: World, mother: Animal, litter: Animal[]) {
  const m = lifeOf(w, mother);
  const f = w.kin.get(mother.mate);
  for (const child of litter) enroll(w, child, 'born', m, f);
  note(w, m, 'birth', `Sinh ${litter.length} con${f ? ` với ${nameOf(f)}` : ''}`);
  if (f && f.died === null) note(w, f, 'birth', `Có ${litter.length} con với ${nameOf(m)}`);
}

export function descendants(w: World, k: Kin): number {
  const seen = new Set<number>();
  const queue = [...k.children];
  let alive = 0;
  for (const id of queue) {
    const c = w.kin.get(id);
    if (!c || seen.has(id)) continue;
    seen.add(id);
    if (c.died === null) alive++;
    queue.push(...c.children);
  }
  return alive;
}

export function howDied(w: World, k: Kin): string {
  if (!k.cause) return '';
  if (k.cause !== 'hunted' || !k.killer) return DIED[k.cause];
  const killer = w.kin.get(k.killer.id);
  return `bị ${lower(w, k.killer.species)}${killer ? ` ${nameOf(killer)}` : ''} bắt`;
}

export function bury(w: World, a: Animal, cause: DeathCause, winter: boolean) {
  const k = lifeOf(w, a);
  const day = dayOf(w.tick);
  k.died = day;
  k.cause = cause;
  noteDeath(w, a.species, cause, k.killer?.species ?? null);
  k.zone = w.terrain.zone[tileAt(a.x, a.y)];
  if (winter) w.saga.toll++;
  const how = howDied(w, k);
  k.events.push({ day, kind: 'death', text: upperFirst(how), times: 1 });

  const mother = w.kin.get(k.mother);
  if (mother && mother.died === null && a.age < SPECIES[a.species].adultAge) note(w, mother, 'loss', `Mất con non ${nameOf(k)}, ${how}`);

  const age = years(a.age);
  if (k.loved) {
    tell(w, k, `${nameOf(k)} đã ${how}, thọ ${age}`);
    record(w, 'life', `${nameOf(k)}, con ${lower(w, k.species)} bạn yêu thích, ${how}, thọ ${age}.`, k.id);
  } else if (k.alpha && a.leader === a.id) {
    record(w, 'life', `Sói đầu đàn ${nameOf(k)} ${how} sau ${Math.max(1, Math.round(inDays(k.ledTicks / TICKS_PER_DAY)))} ngày dẫn bầy.`, k.id);
  } else if (k.children.length >= 8) {
    // Chỉ kể những con để lại dòng dõi đông hơn mọi con cùng loài trước đó.
    const alive = descendants(w, k);
    if (alive >= 12 && alive >= w.saga.lineage[k.species] * 1.3) {
      w.saga.lineage[k.species] = alive;
      record(w, 'life', `${nameIn(k.species, w.biome)} ${k.female ? 'cái' : 'đực'} ${nameOf(k)} ${how}, để lại ${alive} con cháu còn sống.`, k.id);
    }
  }
}

/** Vài lần mỗi giây: để ý những chuyện kéo dài, như đói lả, tránh lửa, dẫn bầy, bị săn. */
export function updateLives(w: World) {
  if (w.tick % EVERY) return;
  const packs = new Map<number, number>();
  for (const a of w.animals) if (a.species === 'wolf') packs.set(a.leader, (packs.get(a.leader) ?? 0) + 1);
  for (const a of w.animals) {
    const k = lifeOf(w, a);
    if (!k.low && (a.energy < 0.1 || a.water < 0.08)) {
      k.low = a.energy < 0.1 ? 'hunger' : 'thirst';
      tell(w, k, `${nameOf(k)} sắp ${DIED[k.low]}`);
    } else if (k.low && a.energy > 0.4 && a.water > 0.4) {
      note(w, k, 'spared', k.low === 'hunger' ? 'Qua được cơn đói lả' : 'Qua được cơn khát');
      k.low = null;
    }
    if (a.intent === 'fire') note(w, k, 'fire', 'Chạy khỏi đám cháy', 4);
    if (!k.forded && w.terrain.river[tileAt(a.x, a.y)] === 2 && a.intent === 'wade') {
      k.forded = true;
      note(w, k, 'ford', 'Lội qua sông lần đầu');
    }
    if (a.species === 'wolf' && a.leader === a.id && packs.get(a.id)! >= PACK) {
      k.ledTicks += EVERY;
      if (!k.alpha && k.ledTicks >= LEAD_DAYS * TICKS_PER_DAY) {
        k.alpha = true;
        note(w, k, 'lead', 'Trở thành sói đầu đàn');
      }
    }
    if (a.state === State.Hunt) {
      const prey = w.kin.get(a.targetId);
      if (prey?.loved && prey.died === null && dayOf(w.tick) - prey.warned > 0.5) {
        prey.warned = dayOf(w.tick);
        tell(w, prey, `${nameOf(prey)} đang bị ${lower(w, a.species)} đuổi`);
      }
    }
  }
}

/** Cuối ngày: bầy sói tách, nhập. Cuối mùa đông: tổng kết, rồi quên bớt những con đã chết từ lâu. */
export function closeDay(w: World, day: number) {
  const { saga } = w;
  const sizes = new Map<number, number>();
  for (const a of w.animals) if (a.species === 'wolf') sizes.set(a.leader, (sizes.get(a.leader) ?? 0) + 1);
  const packs = [...sizes.values()].filter((n) => n >= PACK).sort((a, b) => b - a);
  // Bầy hay tản ra rồi gặp lại, nên phải giữ nguyên vài ngày mới tính.
  saga.steady = packs.length === saga.seen ? saga.steady + 1 : 1;
  saga.seen = packs.length;
  if (saga.steady >= 4 && packs.length !== saga.packs) {
    if (packs.length > saga.packs && saga.packs > 0) record(w, 'life', `Bầy sói tách ra, giờ có ${packs.length} bầy: ${packs.join(', ')} con.`);
    else if (packs.length > 0 && packs.length < saga.packs) record(w, 'life', packs.length === 1 ? `Sói nhập lại thành một bầy ${packs[0]} con.` : `Chỉ còn ${packs.length} bầy sói.`);
    saga.packs = packs.length;
  }
  if (day % DAYS_PER_YEAR) return;
  for (const a of w.animals) lifeOf(w, a).winters++;
  if (saga.worst > 0 && saga.toll > saga.worst * 1.1) record(w, 'life', `Mùa đông khắc nghiệt nhất từ trước tới nay: ${saga.toll} con không qua khỏi.`);
  saga.worst = Math.max(saga.worst, saga.toll);
  saga.toll = 0;
  forget(w);
}

/** Giữ con còn sống, tổ tiên vài đời gần nhất cùng con cái của họ, và những con được yêu thích hay đặt tên. */
function forget(w: World) {
  const keep = new Set<number>();
  const climb = (id: number, left: number) => {
    const k = w.kin.get(id);
    if (!k) return;
    keep.add(id);
    if (!left) return;
    for (const p of [k.mother, k.father]) if (p) climb(p, left - 1);
  };
  for (const a of w.animals) climb(a.id, ANCESTORS_KEPT);
  for (const k of w.kin.values()) if (k.loved || k.name) climb(k.id, ANCESTORS_KEPT);
  for (const e of w.chronicle) if (e.who) keep.add(e.who);
  // Con chết trong năm vừa rồi vẫn còn được nhắc tới.
  const recent = dayOf(w.tick) - DAYS_PER_YEAR;
  for (const k of w.kin.values()) if (k.died !== null && k.died > recent) keep.add(k.id);
  for (const id of w.kin.keys()) if (!keep.has(id)) w.kin.delete(id);
}

export const newSaga = (): World['saga'] => ({
  toll: 0,
  worst: 0,
  packs: 1,
  seen: 1,
  steady: 0,
  lineage: Object.fromEntries(ALL_SPECIES.map((s) => [s, 0])) as Record<Species, number>,
});

export interface Relative {
  id: number;
  name: string;
  species: Species;
  female: boolean;
  alive: boolean;
}

/** Tất cả những gì thẻ con vật cần để kể về một cuộc đời */
export interface Life {
  id: number;
  name: string;
  loved: boolean;
  origin: Kin['origin'];
  generation: number;
  mother: Relative | null;
  father: Relative | null;
  /** Ông bà ngoại rồi ông bà nội, chỉ những con còn được nhớ */
  grandparents: Relative[];
  siblings: Relative[];
  /** Con mới sinh đứng trước */
  children: Relative[];
  descendants: number;
  events: LifeEvent[];
  escapes: number;
  kills: number;
  winters: number;
}

export function relative(w: World, id: number): Relative | null {
  const k = w.kin.get(id);
  return k ? { id, name: nameOf(k), species: k.species, female: k.female, alive: k.died === null } : null;
}

export function lifeStory(w: World, id: number): Life | null {
  const k = w.kin.get(id);
  if (!k) return null;
  const all = (ids: number[]) => ids.map((i) => relative(w, i)).filter((r) => r !== null);
  const mother = w.kin.get(k.mother);
  const father = w.kin.get(k.father);
  const litter = mother?.children.filter((i) => i !== id && w.kin.get(i)?.born === k.born) ?? [];
  return {
    id,
    name: nameOf(k),
    loved: k.loved,
    origin: k.origin,
    generation: k.generation,
    mother: relative(w, k.mother),
    father: relative(w, k.father),
    grandparents: all([mother?.mother, mother?.father, father?.mother, father?.father].map((i) => i ?? 0)),
    siblings: all(litter),
    children: all([...k.children].reverse()),
    descendants: descendants(w, k),
    events: k.events.map((e) => ({ ...e })).reverse(),
    escapes: k.escapes,
    kills: k.kills,
    winters: k.winters,
  };
}

/** Đặt tên thì coi như yêu thích luôn. Tên trống = trở về tên có sẵn. */
export function rename(w: World, id: number, name: string) {
  const k = w.kin.get(id);
  if (!k) return;
  k.name = name.trim().slice(0, 24) || null;
  if (k.name) k.loved = true;
}

export function setLoved(w: World, id: number, loved: boolean) {
  const k = w.kin.get(id);
  if (k) k.loved = loved;
}

/** Con còn sống đứng trước */
export const lovedOnes = (w: World): Relative[] =>
  [...w.kin.values()]
    .filter((k) => k.loved)
    .sort((a, b) => Number(a.died !== null) - Number(b.died !== null) || (b.died ?? 0) - (a.died ?? 0))
    .map((k) => relative(w, k.id)!);
