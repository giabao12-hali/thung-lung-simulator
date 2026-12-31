import type { Activity, SkipTo } from './activities';
import { Index, distance, isAdult, landBetween, setTarget, type HunterAnimal } from './body';
import { dayOf, hourFraction, nightsOf, seasonOf } from './calendar';
import { AMBUSH, DAYS_PER_YEAR, SETTLER, SHEPHERD_ID, SUN_DAYS, SIZE, TICKS_PER_DAY } from './config';
import { onIce } from './ice';
import { kept, resent, stanceOf } from './omens';
import { raid } from './shepherd';
import { mudAt } from './marsh';
import { buried, canBury, digIn, leap, startDuel } from './alpine';
import { judgeBuffalo, judgeDeer, judgeGoat, judgeRabbit, judgeSheep, organisePacks, packOf, pickDecoy, smellOf } from './hunters';
import { layAmbush, lieBeside, lurking } from './ambush';
import { wornTile } from './trail';
import { tileAt } from './terrain';
import { State, type Animal, type Hunt, type SettlerTask, type ShepherdTask, type Species, type World } from './types';

/** Thời gian mang thai còn lại khi bấm "Tạo", đủ để camera kịp tới nơi */
const BIRTH_IN = 0.3;

const expecting = (species: Species) => (_: World, a: Animal) => a.species === species && a.pregnant > 0;
/** Việc của người chăn cừu, không phải của con vật */
const CHORES: Partial<Record<Activity, ShepherdTask[]>> = { shepherdOut: ['gate', 'lead', 'watch'], shepherdMow: ['mow', 'carry'], shepherdCount: ['count'], shepherdChase: ['chase'], shepherdRaid: ['raid'], shepherdGuard: ['light', 'guard'] };
const JOBS: Partial<Record<Activity, SettlerTask[]>> = { woodFell: ['fell', 'haul'], woodPlant: ['plant'], fisherRow: ['row', 'rowback'], fisherNet: ['fish'], rangerPatrol: ['patrol'], rangerAid: ['track', 'aid'] };
const atWork = (w: World, activity: Activity) => (!!w.settler && !!JOBS[activity]?.includes(w.settler.task)) || !!w.shepherd && !!CHORES[activity]?.includes(w.shepherd.task);
const DOING: Partial<Record<Activity, (w: World, a: Animal) => boolean>> = {
  packHunt: (w, a) => a.species === 'wolf' && w.hunts.some((h) => h.leader === a.id),
  foxHunt: (_, a) => a.species === 'fox' && !lurking(a) && (a.state === State.Stalk || a.state === State.Hunt),
  foxWait: (_, a) => a.intent === 'wait',
  dread: (_, a) => a.intent === 'dread',
  ambush: (_, a) => lurking(a),
  sentinel: (_, a) => a.intent === 'sentinel',
  herdFlee: (_, a) => a.intent === 'herdflee',
  guard: (_, a) => a.intent === 'guard',
  freeze: (_, a) => a.intent === 'freeze',
  burrow: (_, a) => a.species === 'rabbit' && a.state === State.Flee && a.intent !== 'fire',
  rabbitBirth: expecting('rabbit'),
  foxBirth: expecting('fox'),
  deerBirth: expecting('deer'),
  wolfBirth: expecting('wolf'),
  sheepHunt: (w, a) => a.species === 'wolf' && w.hunts.some((h) => h.leader === a.id && w.kin.get(h.prey)?.species === 'sheep'),
  buffaloHunt: (w, a) => a.species === 'wolf' && w.hunts.some((h) => h.leader === a.id && w.kin.get(h.prey)?.species === 'buffalo'),
  charge: (_, a) => a.intent === 'charge',
  ring: (_, a) => a.intent === 'ring' || a.intent === 'inside',
  wallow: (_, a) => a.intent === 'wallow',
  heronFish: (_, a) => a.intent === 'stand' || a.intent === 'wadestalk',
  heronFly: (_, a) => a.species === 'heron' && (a.intent === 'fly' || a.intent === 'takeoff'),
  dive: (_, a) => a.intent === 'dive',
  croak: (_, a) => a.intent === 'croak',
  hibernate: (_, a) => a.intent === 'hibernate',
  mired: (w, a) => (a.species === 'deer' || a.species === 'wolf') && mudAt(w, a) > 0.35,
  frogBirth: expecting('frog'),
  heronBirth: expecting('heron'),
  buffaloBirth: expecting('buffalo'),
  goatHunt: (w, a) => a.species === 'wolf' && w.hunts.some((h) => h.leader === a.id && w.kin.get(h.prey)?.species === 'goat'),
  climb: (_, a) => a.intent === 'climb',
  perch: (_, a) => a.intent === 'perch',
  duel: (_, a) => a.intent === 'butt' || a.intent === 'backoff',
  snowhole: (_, a) => buried(a),
  plunge: (w, a) => leap(w, a) > 0,
  scavenge: (_, a) => a.intent === 'scavenge' || a.intent === 'tocarrion' || a.intent === 'waitkill',
  tail: (_, a) => a.intent === 'tail',
  goatBirth: expecting('goat'),
  shy: (_, a) => a.intent === 'shy',
  bunch: (_, a) => a.intent === 'bunch',
  bark: (_, a) => a.intent === 'bark' || a.intent === 'intercept',
  herd: (_, a) => a.intent === 'herd',
  lure: (_, a) => a.intent === 'lure',
  atFold: (_, a) => a.intent === 'fold' || a.intent === 'hay' || a.intent === 'trough' || a.intent === 'bowl',
  sheepBirth: expecting('sheep'),
  dogBirth: expecting('dog'),
  mate: (_, a) => a.state === State.Mate,
  drink: (_, a) => a.state === State.Drink,
  fleeFire: (_, a) => a.intent === 'fire',
  shelter: (_, a) => a.intent === 'shelter',
  ford: (w, a) => a.intent === 'ford' || a.intent === 'wade' || w.terrain.river[tileAt(a.x, a.y)] === 2,
  openWater: (_, a) => a.intent === 'openwater',
  breakIce: (_, a) => a.intent === 'breakice',
  eatSnow: (_, a) => a.intent === 'snow',
  onIce,
  warm: (_, a) => a.intent === 'warm' || a.intent === 'huddle',
  waterhole: (_, a) => a.intent === 'waterhole',
  travel: (_, a) => a.state === State.Travel && a.intent !== 'follow' && a.intent !== 'toambush',
};

export const countActivity = (w: World, activity: Activity) => (atWork(w, activity) ? 1 : w.animals.filter((a) => DOING[activity]?.(w, a)).length);

/** Con kế tiếp đang làm việc này; bấm nhiều lần thì lần lượt qua từng con. */
export function findActivity(w: World, activity: Activity, after: number): number | null {
  if (atWork(w, activity)) return SHEPHERD_ID;
  const ids = w.animals.filter((a) => DOING[activity]?.(w, a)).map((a) => a.id).sort((a, b) => a - b);
  // Sắp sinh thì con gần ngày nhất đáng xem nhất.
  if (activity.endsWith('Birth')) {
    const due = new Map(w.animals.map((a) => [a.id, a.pregnant]));
    ids.sort((a, b) => due.get(a)! - due.get(b)!);
    return ids[(ids.indexOf(after) + 1) % ids.length] ?? null;
  }
  return ids.find((id) => id > after) ?? ids[0] ?? null;
}

/** Bắt một hoạt động xảy ra ngay. Trả về id con vật nên xem, hoặc null nếu thiếu loài cần thiết. */
export function forceActivity(w: World, activity: Activity): number | null {
  const index = new Index();
  index.rebuild(w.animals);
  if (activity === 'packHunt') return forcePackHunt(w, index)?.leader ?? null;
  if (activity === 'herdFlee') {
    const hunt = forcePackHunt(w, index);
    if (hunt) hunt.phase = 'chase';
    return hunt?.prey ?? null;
  }
  if (activity === 'rangerAid') return forceAid(w);
  if (activity === 'shepherdRaid') return forceRaid(w);
  if (activity === 'sheepHunt') return forcePackHunt(w, index, 'sheep')?.leader ?? null;
  if (activity === 'buffaloHunt') return forcePackHunt(w, index, 'buffalo')?.leader ?? null;
  if (activity === 'goatHunt') return forcePackHunt(w, index, 'goat')?.leader ?? null;
  if (activity === 'duel') return forceDuel(w);
  if (activity === 'plunge') return forcePlunge(w);
  if (activity === 'goatBirth') return forceBirth(w, 'goat');
  if (activity === 'frogBirth') return forceBirth(w, 'frog');
  if (activity === 'heronBirth') return forceBirth(w, 'heron');
  if (activity === 'buffaloBirth') return forceBirth(w, 'buffalo');
  if (activity === 'sheepBirth') return forceBirth(w, 'sheep');
  if (activity === 'dogBirth') return forceBirth(w, 'dog');
  if (activity === 'foxHunt') return forceFox(w, index, false)?.fox ?? null;
  if (activity === 'ambush') return forceAmbush(w, index);
  if (activity === 'burrow') return forceFox(w, index, true)?.rabbit ?? null;
  if (activity === 'rabbitBirth') return forceBirth(w, 'rabbit');
  if (activity === 'foxBirth') return forceBirth(w, 'fox');
  if (activity === 'deerBirth') return forceBirth(w, 'deer');
  if (activity === 'wolfBirth') return forceBirth(w, 'wolf');
  return null;
}

/** Làm người chăn cừu căm ghét sói và lên đường ngay; ban đêm, mưa hay đàn không ra đồng thì không đi. */
function forceRaid(w: World): number | null {
  const { shepherd: s, flock: f } = w;
  if (!s || !f?.out || s.inside || kept(w, s)) return null;
  if (stanceOf(s) !== 'hateful') resent(w, s, 1);
  Object.assign(s, { raided: -1, mown: -1, load: 0, patch: null });
  for (const a of w.animals) if (a.species === 'wolf') a.alarmUntil = Math.min(a.alarmUntil, w.tick);
  return raid(w, s, f, nightsOf(dayOf(w.tick)), hourFraction(dayOf(w.tick))) ? SHEPHERD_ID : null;
}

/** Để một con ở gần kiệt sức, cho kiểm lâm đi cứu ngay; ban đêm hay lúc phải ở nhà thì không đi. */
function forceAid(w: World): number | null {
  const s = w.settler;
  const hour = hourFraction(dayOf(w.tick));
  if (s?.kind !== 'ranger' || hour < SETTLER.wakeWinter || hour > SETTLER.lastStart + 0.1 || kept(w, s)) return null;
  const near = w.animals.filter((a) => (a.species === 'deer' || a.species === 'goat' || a.species === 'fox') && a.state !== State.Hide && distance(a, s.body) < SETTLER.care.tracks && landBetween(w, s.body, a));
  if (!near.length) return null;
  const weak = closest(near, s.body)!;
  weak.energy = SETTLER.care.weak * 0.6;
  Object.assign(s, { inside: false, done: -1, goal: null, patient: weak.id, task: 'track', since: w.tick });
  return SHEPHERD_ID;
}

const closest = <T extends Animal>(list: T[], to: { x: number; y: number }) =>
  list.reduce<T | null>((best, a) => (!best || distance(a, to) < distance(best, to) ? a : best), null);

/** Chỗ đất gần con vật nhất, cách con mồi trong khoảng cho trước và nhìn thẳng thấy nó. */
function spotNear(w: World, a: Animal, prey: Animal, min: number, max: number) {
  let best: { x: number; y: number } | null = null;
  for (const i of w.terrain.land) {
    const at = { x: (i % SIZE) + 0.5, y: Math.floor(i / SIZE) + 0.5 };
    const d = distance(at, prey);
    if (d < min || d > max || at.x < 1 || at.y < 1 || at.x > SIZE - 1 || at.y > SIZE - 1) continue;
    if ((!best || distance(at, a) < distance(best, a)) && landBetween(w, prey, at)) best = at;
  }
  return best;
}

function wake(a: Animal, x: number, y: number) {
  a.x = x;
  a.y = y;
  a.chase = 0;
  // Đủ đói để muốn săn, đủ nước để không bỏ dở đi uống.
  a.energy = Math.min(0.6, Math.max(0.45, a.energy));
  a.water = Math.max(0.85, a.water);
  setTarget(a, State.Wander, x, y);
}

function forcePackHunt(w: World, index: Index, target: 'deer' | 'sheep' | 'buffalo' | 'goat' = 'deer') {
  organisePacks(w, index);
  const wolves = w.animals.filter((a) => a.species === 'wolf');
  const sizes = new Map<number, number>();
  for (const a of wolves) sizes.set(a.leader, (sizes.get(a.leader) ?? 0) + 1);
  const leader = wolves
    .filter((a) => a.leader === a.id)
    .sort((a, b) => sizes.get(b.id)! - sizes.get(a.id)! || a.id - b.id)[0];
  if (!leader) return null;
  const running = w.hunts.find((h) => h.leader === leader.id);
  // Đang săn con khác loài thì bỏ, để xem đúng cảnh vừa chọn.
  if (running && w.kin.get(running.prey)?.species === target) return running;
  if (running) w.hunts = w.hunts.filter((h) => h !== running);

  const season = seasonOf(dayOf(w.tick));
  const judged = w.animals
    .filter((a) => a.species === target)
    .map((d) => (target === 'sheep' ? judgeSheep(w, d, index, distance(leader, d)) : target === 'buffalo' ? judgeBuffalo(d, index, distance(leader, d)) : target === 'goat' ? judgeGoat(w, d, index, distance(leader, d)) : judgeDeer(w, d, index, distance(leader, d), season)))
    .sort((a, b) => b.score - a.score);
  for (const { prey, reasons } of judged) {
    const near = distance(leader, prey) < 16 && landBetween(w, leader, prey);
    const spot = near ? leader : spotNear(w, leader, prey, 12, 15);
    if (!spot) continue;
    const pack = packOf(w, leader.id);
    for (const a of pack) {
      // Quên lần bị chó đuổi trước đó.
      a.alarmUntil = 0;
      // Bầy ở xa thì đưa cả bầy tới gần, mỗi con lệch nhau một chút.
      const to = { x: spot.x + w.rng.range(-2, 2), y: spot.y + w.rng.range(-2, 2) };
      const free = a !== leader && !w.blocked[tileAt(to.x, to.y)] && landBetween(w, prey, to);
      const at = near ? a : free ? to : spot;
      wake(a, Math.min(SIZE - 1.01, Math.max(1, at.x)), Math.min(SIZE - 1.01, Math.max(1, at.y)));
    }
    const hunt: Hunt = { leader: leader.id, prey: prey.id, phase: 'encircle', since: w.tick, reasons, decoy: pickDecoy(pack, leader.id, prey, index) };
    w.hunts.push(hunt);
    return hunt;
  }
  return null;
}

function forceFox(w: World, index: Index, spooked: boolean) {
  const foxes = w.animals.filter((a): a is HunterAnimal => a.species === 'fox');
  const fox = foxes.filter(isAdult).sort((a, b) => b.energy - a.energy || a.id - b.id)[0] ?? foxes[0];
  if (!fox) return null;
  // Tránh chỗ có thú săn khác, kẻo nó cướp mất con mồi trước khi kịp xem.
  const quiet = (a: Animal) =>
    !index.nearest('wolf', a.x, a.y, 9, () => true) && !index.nearest('fox', a.x, a.y, 7, (b) => b !== fox);
  const rabbits = w.animals.filter((r) => {
    const home = w.burrowDist[tileAt(r.x, r.y)];
    return r.species === 'rabbit' && home >= 2 && home <= 12;
  });
  const rabbit = closest(rabbits.filter(quiet), fox) ?? closest(rabbits, fox);
  if (!rabbit) return null;
  // Luôn bắt đầu từ đủ xa để xem trọn cảnh rình.
  const far = distance(fox, rabbit);
  const ready = !spooked && far > 6 && far < 9 && landBetween(w, fox, rabbit) && quiet(fox);
  const spot = ready ? fox : spotNear(w, fox, rabbit, spooked ? 5 : 6.5, spooked ? 6.5 : 9);
  if (!spot) return null;
  wake(fox, spot.x, spot.y);
  fox.targetId = rabbit.id;
  fox.reasons = judgeRabbit(w, rabbit, distance(fox, rabbit)).reasons;
  fox.since = w.tick;
  if (spooked) {
    fox.state = State.Hunt;
    fox.intent = 'chase';
    fox.chase = 1;
  } else setTarget(fox, State.Stalk, rabbit.x, rabbit.y, 'stalk');
  return { fox: fox.id, rabbit: rabbit.id };
}

/** Một con cáo tới nằm bên lối mòn; quanh nó không có chỗ nào thì đưa nó tới gần đoạn đường nhiều thỏ nhất. */
function forceAmbush(w: World, index: Index): number | null {
  const foxes = w.animals.filter((a): a is HunterAnimal => a.species === 'fox' && isAdult(a)).sort((a, b) => b.energy - a.energy || a.id - b.id);
  const lay = (fox: HunterAnimal, x: number, y: number) => {
    wake(fox, x, y);
    fox.weary = 0;
    fox.post = null;
    return layAmbush(w, fox, smellOf(w, fox, index));
  };
  if (!foxes.length) return null;
  const [fox] = foxes;
  if (lay(fox, fox.x, fox.y)) return fox.id;
  const smell = smellOf(w, fox, index);
  const paths = w.terrain.land
    .filter((i) => wornTile(w, i) >= AMBUSH.worn && w.burrowDist[i] >= AMBUSH.burrowSafe)
    .map((i) => ({ x: (i % SIZE) + 0.5, y: Math.floor(i / SIZE) + 0.5 }))
    .map((at) => ({ at, scent: smell(at) }))
    .sort((a, b) => b.scent - a.scent)
    .slice(0, 40);
  for (const { at } of paths) {
    if (w.blocked[tileAt(at.x, at.y)]) continue;
    wake(fox, at.x, at.y);
    if (lieBeside(w, fox, at)) return fox.id;
  }
  return null;
}

/** Một con thỏ vùi mình trong tuyết và một con cáo đang nghe ngóng cách đó vài bước. */
function forcePlunge(w: World): number | null {
  const fox = w.animals.filter((a): a is HunterAnimal => a.species === 'fox').sort((a, b) => b.energy - a.energy || a.id - b.id)[0];
  if (!fox) return null;
  const hares = w.animals.filter((a) => canBury(w, a)).sort((a, b) => distance(a, fox) - distance(b, fox));
  for (const hare of hares) {
    const spot = spotNear(w, fox, hare, 4.5, 6.5);
    if (!spot || !digIn(w, hare, 'snowhole')) continue;
    hare.alarmBy = fox.id;
    hare.alarmUntil = w.tick + 200;
    wake(fox, spot.x, spot.y);
    fox.targetId = hare.id;
    fox.reasons = ['near'];
    fox.since = w.tick;
    setTarget(fox, State.Stalk, hare.x, hare.y, 'stalk');
    return fox.id;
  }
  return null;
}

/** Hai dê đực gần nhau nhất; ở xa thì đưa con thứ hai tới trước mặt con thứ nhất. */
function forceDuel(w: World): number | null {
  const bucks = w.animals.filter((a) => a.species === 'goat' && !a.female && isAdult(a));
  let pair: [Animal, Animal] | null = null;
  for (const a of bucks) for (const b of bucks) if (a.id < b.id && (!pair || distance(a, b) < distance(...pair))) pair = [a, b];
  if (!pair) return null;
  const [a, b] = pair;
  if (distance(a, b) > 5 || !landBetween(w, a, b)) {
    const spot = spotNear(w, b, a, 2, 3.5);
    if (!spot) return null;
    wake(b, spot.x, spot.y);
  }
  for (const g of pair) g.energy = Math.max(0.6, g.energy);
  startDuel(w, a, b);
  return a.id;
}

function forceBirth(w: World, species: Species): number | null {
  const adults = w.animals.filter((a) => a.species === species && a.female && isAdult(a));
  // Bỏ qua con vừa được cho mang thai ở lần bấm trước, để mỗi lần bấm là một lứa mới.
  const mother = adults.filter((a) => a.pregnant === 0 || a.pregnant > BIRTH_IN).sort((a, b) => b.energy - a.energy || a.id - b.id)[0];
  if (!mother) return null;
  mother.pregnant = BIRTH_IN;
  mother.energy = Math.max(0.7, mother.energy);
  mother.water = Math.max(0.6, mother.water);
  mother.maxAge = Math.max(mother.maxAge, mother.age + 2);
  return mother.id;
}

/** Số tick còn lại tới đích của nút tua. */
export function ticksUntil(w: World, to: SkipTo): number {
  const day = dayOf(w.tick);
  if (typeof to === 'string') {
    const hour = to === 'morning' ? 8 / 24 : 21 / 24;
    const wait = (((hour - hourFraction(day)) % 1) + 1) % 1;
    return Math.max(1, Math.round(wait * SUN_DAYS * TICKS_PER_DAY));
  }
  const start = (to * DAYS_PER_YEAR) / 4;
  const wait = (((start - (day % DAYS_PER_YEAR)) % DAYS_PER_YEAR) + DAYS_PER_YEAR) % DAYS_PER_YEAR;
  return Math.max(1, Math.round((wait || DAYS_PER_YEAR) * TICKS_PER_DAY));
}
