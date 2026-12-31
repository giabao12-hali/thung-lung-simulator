import { ALPINE, AMBUSH, DAYS_PER_YEAR, FLOCK, HUNT, MARSH, RIDE, SIZE, SPECIES, STALK, STRIKE, WEATHER, ZONES } from './config';
import { runOf, visionOf } from './genes';
import { jinking, noticed, rideOf, vanished } from './ride';
import { dayOf, daylight, seasonOf } from './calendar';
import { Zone, type Habit } from './habits';
import {
  arrived,
  distance,
  followField,
  isAdult,
  landBetween,
  move,
  openWay,
  setTarget,
  warded,
  zoneOf,
  type HunterAnimal,
  type Index,
} from './body';
import { buried, camouflage, cliffAt, leaveCarrion, onCliff, scavenge, shadowWolves } from './alpine';
import { bestFood, fording, feed, habitOf, seekMate, shelter, thirsty, travel, wander } from './needs';
import { joinAmbush, keepAmbush, layAmbush, learn, lurking } from './ambush';
import { mourn } from './dread';
import { fleeFire } from './fire';
import { repelled } from './flock';
import { goDrink, keepWarm, leaveIce, onIce } from './ice';
import { caught, escaped } from './lineage';
import { mudAt } from './marsh';
import { hunterSight } from './water';
import { record } from './chronicle';
import { flowField, tileAt } from './terrain';
import { State, type Animal, type DeathCause, type Hunt, type Reason, type World } from './types';
import { grieve } from './shepherd';
import { deterred, shyAway } from './wary';

/** Mùi đàn cừu lẫn mùi chó nên kém hấp dẫn hơn mùi hươu */
const FLOCK_SMELL = 0.3;

interface Choice {
  prey: Animal;
  score: number;
  reasons: Reason[];
}

const isOld = (a: Animal) => a.age > a.maxAge * 0.8;
const isWeak = (a: Animal) => a.energy < 0.35;

/** Cộng dồn điểm; điều nào có lợi cho thú săn thì ghi lại làm lý do. */
class Score {
  total = 0;
  private notes: [number, Reason][] = [];
  add(when: boolean, points: number, reason: Reason) {
    if (!when) return this;
    this.total += points;
    this.notes.push([points, reason]);
    return this;
  }
  reasons() {
    const top = this.notes.sort((a, b) => b[0] - a[0]).slice(0, 3).map(([, r]) => r);
    return top.length ? top : (['near'] as Reason[]);
  }
}

// ───────────── Bầy sói ─────────────

/** Con trưởng thành từng trải và khỏe nhất dẫn bầy; những con ở gần đi theo. */
export function organisePacks(w: World, index: Index) {
  // Con lớn do người chơi điều khiển thì dẫn bầy.
  const player = rideOf(w)?.id;
  const rank = (a: Animal) => Math.min(a.age, a.maxAge * 0.7) / a.maxAge + a.energy * 0.3 + (a.id === player && isAdult(a) ? 10 : 0);
  const wolves = w.animals.filter((a) => a.species === 'wolf').sort((a, b) => rank(b) - rank(a) || a.id - b.id);
  const placed = new Set<number>();
  // Đang vây mồi thì giữ nguyên bầy cho tới khi xong.
  for (const a of wolves) if (w.hunts.some((h) => h.leader === a.leader)) placed.add(a.id);
  for (const a of wolves) {
    if (placed.has(a.id)) continue;
    index.near('wolf', a.x, a.y, STALK.packRadius, (b) => {
      if (placed.has(b.id)) return;
      placed.add(b.id);
      b.leader = a.id;
    });
  }
}

export function packOf(w: World, leader: number) {
  return leader ? w.animals.filter((a) => a.species === 'wolf' && a.leader === leader) : [];
}

/** Sói chấm điểm từng con hươu: non, già, yếu, lạc đàn thì dễ; đàn đông, có hươu đực, ở trên dốc thì khó. */
export function judgeDeer(w: World, d: Animal, index: Index, far: number, season: number): Choice {
  let herd = 0;
  let bucks = 0;
  index.near('deer', d.x, d.y, 7, (b) => {
    herd++;
    if (!b.female && isAdult(b)) bucks++;
  });
  const zone = zoneOf(w, d);
  const s = new Score()
    .add(!isAdult(d), 0.3, 'young')
    .add(isOld(d), 0.25, 'old')
    .add(isWeak(d), 0.3, 'weak')
    .add(herd <= 2, 0.35, 'lone')
    .add(season === 3 && zone !== Zone.Forest, 0.2, 'snow')
    .add(onIce(w, d), 0.35, 'ice')
    .add(!w.iceShare && w.terrain.shoreDist[tileAt(d.x, d.y)] <= 1, 0.12, 'cornered')
    .add(mudAt(w, d) > 0.4, 0.2, 'mud');
  const score = s.total - herd * 0.02 - bucks * 0.03 - far * 0.025 - (zone === Zone.Highland ? 0.35 : 0);
  return { prey: d, score, reasons: s.reasons() };
}

/** Cừu chậm và khờ, nhưng gần chó hay gần lán thì nguy hiểm. */
export function judgeSheep(w: World, s: Animal, index: Index, far: number, light = daylight(dayOf(w.tick))): Choice {
  let dogs = 0;
  let flock = 0;
  index.near('dog', s.x, s.y, 9, (d) => isAdult(d) && dogs++);
  index.near('sheep', s.x, s.y, 6, () => flock++);
  const score = new Score()
    .add(!isAdult(s), 0.25, 'young')
    .add(isOld(s), 0.2, 'old')
    .add(isWeak(s), 0.25, 'weak')
    .add(flock <= 3, 0.4, 'lone')
    .add(dogs === 0, 0.3, 'unguarded');
  const nearFold = w.flock && w.flock.toFold.dist[tileAt(s.x, s.y)] < 7 ? 0.1 : 0;
  // Mưa và đêm che bớt tiếng chân nên sói bạo hơn.
  const cover = w.weather.rain * 0.2 + (light < 0.3 ? 0.15 : 0);
  return { prey: s, score: score.total + cover - dogs * 0.18 - nearFold - far * 0.025, reasons: score.reasons() };
}

/** Trâu khỏe trong đàn thì sói chịu; chỉ dám nhắm con non, già, yếu hoặc lạc đàn. */
export function judgeBuffalo(b: Animal, index: Index, far: number): Choice {
  let horns = 0;
  index.near('buffalo', b.x, b.y, 7, (o) => o !== b && isAdult(o) && horns++);
  const s = new Score()
    .add(!isAdult(b), 0.45, 'young')
    .add(isOld(b), 0.25, 'old')
    .add(isWeak(b), 0.35, 'weak')
    .add(horns === 0, 0.35, 'lone');
  return { prey: b, score: s.total - (isAdult(b) && !isOld(b) && !isWeak(b) ? 0.7 : 0) - horns * 0.09 - far * 0.025, reasons: s.reasons() };
}

/** Dê đứng trên vách thì chịu; chỉ đáng nhắm khi nó xuống thấp, còn non, già yếu hoặc đi lẻ. */
export function judgeGoat(w: World, g: Animal, index: Index, far: number): Choice {
  let herd = 0;
  index.near('goat', g.x, g.y, 7, () => herd++);
  const down = w.alpine!.toCliff.dist[tileAt(g.x, g.y)];
  const s = new Score()
    .add(down > 5, 0.35, 'offcliff')
    .add(!isAdult(g), 0.25, 'young')
    .add(isOld(g), 0.25, 'old')
    .add(isWeak(g), 0.3, 'weak')
    .add(herd <= 2, 0.25, 'lone');
  return { prey: g, score: s.total - (down < 2 ? 1 : 0) - herd * 0.02 - far * 0.025, reasons: s.reasons() };
}

function chooseDeer(w: World, pack: Animal[], index: Index, season: number): Choice | null {
  let best: Choice | null = null;
  const seen = new Set<number>();
  const player = rideOf(w)?.id;
  for (const wolf of pack) {
    const vision = visionOf(wolf) * hunterSight(w, wolf);
    index.near('deer', wolf.x, wolf.y, vision, (d) => {
      if (seen.has(d.id) || warded(w, d)) return;
      const far = distance(wolf, d);
      if (zoneOf(w, d) === Zone.Forest && far > vision * ZONES.hunterSightInForest) return;
      if (d.id === player && far > vision * noticed(w, d)) return;
      if (!landBetween(w, wolf, d)) return;
      seen.add(d.id);
      const choice = judgeDeer(w, d, index, far, season);
      if (!best || choice.score > best.score) best = choice;
    });
    if (repelled(w, wolf)) continue;
    if (w.marsh) {
      index.near('buffalo', wolf.x, wolf.y, vision, (b, d2) => {
        if (seen.has(b.id) || warded(w, b) || !landBetween(w, wolf, b)) return;
        seen.add(b.id);
        const choice = judgeBuffalo(b, index, Math.sqrt(d2));
        if (!best || choice.score > best.score) best = choice;
      });
    }
    if (w.alpine) {
      index.near('goat', wolf.x, wolf.y, vision, (g, d2) => {
        if (seen.has(g.id) || warded(w, g) || !landBetween(w, wolf, g)) return;
        seen.add(g.id);
        // Con đang ở trên vách thì đói mấy cũng đừng phí sức.
        if (w.alpine!.toCliff.dist[tileAt(g.x, g.y)] < 2) return;
        const choice = judgeGoat(w, g, index, Math.sqrt(d2));
        if (!best || choice.score > best.score) best = choice;
      });
    }
    if (!w.flock) continue;
    index.near('sheep', wolf.x, wolf.y, vision, (s, d2) => {
      if (seen.has(s.id) || warded(w, s) || !landBetween(w, wolf, s)) return;
      seen.add(s.id);
      const choice = judgeSheep(w, s, index, Math.sqrt(d2));
      choice.score -= deterred(w, wolf, s);
      if (!best || choice.score > best.score) best = choice;
    });
  }
  return best;
}

/** Đàn có chó canh: bầy từ ba con trở lên cử một con ra mặt dụ chó đi. */
export function pickDecoy(pack: Animal[], leader: number, prey: Animal, index: Index): number | undefined {
  if (prey.species !== 'sheep' || pack.length < 3 || !index.nearest('dog', prey.x, prey.y, 14, isAdult)) return undefined;
  return pack.filter((b) => b.id !== leader).sort((a, b) => b.energy - a.energy || a.id - b.id)[0].id;
}

/** Mỗi tick: chuyển giai đoạn hoặc kết thúc các cuộc săn. */
export function updateHunts(w: World, index: Index) {
  if (!w.hunts.length) return;
  const player = rideOf(w)?.id;
  w.hunts = w.hunts.filter((h) => {
    const prey = index.byId.get(h.prey);
    const pack = packOf(w, h.leader);
    const active = pack.filter((a) => a.chase >= 0 && a.state !== State.Drink && !repelled(w, a));
    const stop = (rest: boolean) => {
      for (const a of pack) {
        if (a.state !== State.Hunt && a.state !== State.Stalk) continue;
        setTarget(a, State.Rest, a.x, a.y);
        a.chase = rest ? -HUNT.wolf.restTicks : 0;
      }
      return false;
    };
    if (!active.length) return false;
    if (!prey) return stop(true);
    if (warded(w, prey)) {
      escaped(w, prey, 'wolf');
      return stop(false);
    }
    const nearest = Math.min(...active.map((a) => distance(a, prey)));
    if (h.phase === 'chase') {
      if (w.tick - h.since <= HUNT.wolf.maxChaseTicks) return true;
      escaped(w, prey, 'wolf');
      return stop(true);
    }
    if (nearest > SPECIES.wolf.vision * 1.8) return stop(false);
    const ready = active.every((a) => a.id === h.decoy || a.id === player || Math.abs(slotTurn(a, prey, pack, h)) < 0.45 && distance(a, prey) < STALK.wolf.launchAt + 2);
    const spotted = prey.state === State.Flee && nearest < STALK.rushWithin;
    if (h.ambush || ready || spotted || w.tick - h.since > STALK.wolf.maxTicks) {
      h.phase = 'chase';
      h.since = w.tick;
    }
    return true;
  });
}

/** Vị trí quanh con mồi: đầu đàn giữ hướng đang đứng, các con khác tỏa sang hai bên rồi chặn phía sau. */
const SLOTS = [0, 2.1, -2.1, Math.PI, 1.05, -1.05];
const angleFrom = (prey: Animal, a: Animal) => Math.atan2(a.y - prey.y, a.x - prey.x);
const wrap = (v: number) => Math.atan2(Math.sin(v), Math.cos(v));

/** Còn phải vòng bao nhiêu radian nữa mới tới vị trí của mình. */
function slotTurn(a: Animal, prey: Animal, pack: Animal[], h: Hunt) {
  const leader = pack.find((b) => b.id === h.leader);
  if (!leader || a === leader) return 0;
  const k = pack.filter((b) => b !== leader).indexOf(a) + 1;
  return wrap(angleFrom(prey, leader) + SLOTS[k % SLOTS.length] - angleFrom(prey, a));
}

function followPlan(w: World, a: HunterAnimal, index: Index, h: Hunt) {
  const prey = index.byId.get(h.prey);
  if (!prey) return;
  const pack = packOf(w, h.leader);
  a.targetId = prey.id;
  a.reasons = h.reasons;
  const chasing = h.phase === 'chase';
  if (a.id === h.decoy) {
    const dog = index.nearest('dog', a.x, a.y, 20, isAdult);
    if (dog && distance(dog, prey) < FLOCK.leash) {
      // Đứng ngay tầm mắt chó, ở phía xa con mồi, giữ khoảng cách để nhử.
      const off = distance(dog, prey) || 1;
      const to = { x: dog.x + ((dog.x - prey.x) / off) * 6, y: dog.y + ((dog.y - prey.y) / off) * 6 };
      if (!w.blocked[tileAt(to.x, to.y)] && landBetween(w, a, to)) return setTarget(a, State.Stalk, to.x, to.y, 'lure');
    }
  }
  if (!landBetween(w, a, prey)) {
    const way = flowField(w.blocked, [tileAt(prey.x, prey.y)]).next;
    followField(w, a, State.Stalk, way, chasing ? 'cutoff' : 'flank');
    return;
  }
  if (chasing) {
    const closest = pack.every((b) => b === a || b.chase < 0 || distance(b, prey) >= distance(a, prey));
    a.state = State.Hunt;
    a.intent = closest ? 'chase' : 'cutoff';
    if (a.chase <= 0) a.chase = 1;
    return;
  }
  const turn = slotTurn(a, prey, pack, h);
  const far = distance(a, prey);
  // Đi theo vòng cung quanh con mồi chứ không cắt ngang qua nó.
  const r = far > STALK.wolf.launchAt * 2 ? far - 4 : STALK.wolf.launchAt;
  const angle = angleFrom(prey, a) + Math.max(-0.7, Math.min(0.7, turn));
  const x = prey.x + Math.cos(angle) * r;
  const y = prey.y + Math.sin(angle) * r;
  const intent = a.id === h.leader ? 'encircle' : 'flank';
  const open = x > 1 && y > 1 && x < SIZE - 1 && y < SIZE - 1 && !w.blocked[tileAt(x, y)] && landBetween(w, a, { x, y });
  if (open) setTarget(a, State.Stalk, x, y, intent);
  else if (far > STALK.wolf.launchAt) setTarget(a, State.Stalk, prey.x, prey.y, intent);
  else setTarget(a, State.Stalk, a.x, a.y, intent);
}

function decideWolf(w: World, a: HunterAnimal, index: Index, season: number, light: number) {
  if (a.intent === 'repelled' && a.state === State.Flee && !arrived(a)) return;
  const plan = w.hunts.find((h) => h.leader === a.leader);
  // Vừa bị chó đuổi thì nằm chờ cho hoàn hồn, để đồng bọn làm tiếp.
  if (plan && repelled(w, a)) return setTarget(a, State.Rest, a.x, a.y, 'repelled');
  if (plan) return followPlan(w, a, index, plan);

  if (a.leader === a.id && lurking(a) && packAmbush(w, a, index, season, light < 0.55)) return;

  const h = HUNT.wolf;
  const habit = habitOf(w, a, season);
  const night = light < 0.55 || !!habit.day;
  const appetite = habit.store ? 0.78 : h.hungryBelow;
  const leads = a.leader === a.id;
  const pack = leads ? packOf(w, a.id) : [];
  const desperate = leads ? pack.some((b) => b.energy < h.desperateBelow) : a.energy < h.desperateBelow;
  const hungry = leads ? pack.reduce((n, b) => n + b.energy, 0) / pack.length < appetite : a.energy < appetite;

  const chief = leads ? undefined : index.byId.get(a.leader);
  if (chief && a.energy >= h.desperateBelow && joinAmbush(w, a, chief)) return;

  if (desperate || (hungry && night)) {
    const choice = leads ? chooseDeer(w, pack, index, season) : null;
    if (!desperate && leads && !headed(a) && (choice?.score ?? -1) < AMBUSH.poor.wolf && layAmbush(w, a, smellOf(w, a, index))) return;
    if (choice && (desperate || choice.score > STALK.worthIt)) {
      const next: Hunt = { leader: a.id, prey: choice.prey.id, phase: 'encircle', since: w.tick, reasons: choice.reasons, decoy: pickDecoy(pack, a.id, choice.prey, index) };
      w.hunts.push(next);
      return followPlan(w, a, index, next);
    }
    // Không có hươu vừa ý thì từng con tự bắt thỏ, khi đói lả hoặc vào mùa hươu lên núi.
    if (a.energy < h.desperateBelow || (habit.smallPrey && a.energy < appetite)) {
      const rabbit = chooseRabbit(w, a, index);
      if (rabbit) return launch(w, a, rabbit);
    }
    if (leads) return followScent(w, a, index);
  }
  if (seekMate(w, a, index, season)) return;
  if (chief && distance(a, chief) > 6) {
    const to = { x: chief.x + w.rng.range(-3, 3), y: chief.y + w.rng.range(-3, 3) };
    // Đầu đàn ở bên kia vịnh nước thì đi theo đường vòng, kẻo lúc nhắm thẳng lúc đi vòng mà xoay tại chỗ.
    if (landBetween(w, a, chief) && !w.blocked[tileAt(to.x, to.y)] && landBetween(w, a, to)) setTarget(a, State.Travel, to.x, to.y, 'follow');
    else followField(w, a, State.Travel, flowField(w.blocked, [tileAt(chief.x, chief.y)]).next, 'follow');
    return;
  }
  if (!night) {
    if (!keepWarm(w, a, index)) setTarget(a, State.Rest, a.x, a.y);
  } else if (leads && travel(w, a, habit)) return;
  else wander(w, a, leads ? 14 : 6);
}

/** Bầy sói nằm bên lối mòn: mồi tới gần thì cả bầy cùng lao ra, chờ mãi không được thì đi. */
function packAmbush(w: World, a: HunterAnimal, index: Index, season: number, night: boolean): boolean {
  const pack = packOf(w, a.id);
  if (pack.some((b) => b.energy < HUNT.wolf.desperateBelow)) return leaveAmbush(a);
  const waited = keepAmbush(w, a);
  const choice = chooseDeer(w, pack, index, season);
  const near = choice && Math.min(...pack.map((b) => distance(b, choice.prey)));
  if (choice && near! < AMBUSH.spring.wolf && waited > 0) {
    for (const b of pack) if (b.post) b.post.sprung = true;
    const next: Hunt = { leader: a.id, prey: choice.prey.id, phase: 'chase', since: w.tick, reasons: ['passing', ...choice.reasons.filter((r) => r !== 'near')], ambush: true };
    w.hunts.push(next);
    followPlan(w, a, index, next);
    return true;
  }
  // Đang trên đường tới chỗ nằm mà gặp mồi thì săn luôn.
  if (waited < 0) return night && choice && choice.score > AMBUSH.poor.wolf + AMBUSH.tempted ? leaveAmbush(a) : true;
  if (waited < AMBUSH.patience.wolf) return true;
  for (const b of pack) if (b.post) learn(w, b, choice ? AMBUSH.sighted : 0);
  return leaveAmbush(a);
}

/** Đếm con mồi quanh một điểm; thú có mùi chó canh thì kém hấp dẫn hơn. */
export const smellOf = (w: World, a: HunterAnimal, index: Index) => (at: { x: number; y: number }) => {
  let n = 0;
  index.near(HUNT[a.species].prey, at.x, at.y, AMBUSH.nose, (b) => (n += a.species === 'fox' && w.burrowDist[tileAt(b.x, b.y)] < AMBUSH.burrowSafe ? 0.2 : 1));
  if (a.species === 'wolf' && !repelled(w, a)) for (const s of ['sheep', 'buffalo', 'goat'] as const) index.near(s, at.x, at.y, AMBUSH.nose, () => (n += FLOCK_SMELL));
  return Math.min(8, n);
};

function leaveAmbush(a: HunterAnimal) {
  a.post = null;
  setTarget(a, State.Wander, a.x, a.y);
  return false;
}

/** Đang lần theo mùi tới một chỗ thì cứ đi cho tới nơi đã. */
const headed = (a: Animal) => a.state === State.Wander && a.intent === 'scent' && !arrived(a);

// ───────────── Cáo ─────────────

/** Cáo chấm điểm thỏ: xa hang, mải ăn, còn non hoặc yếu thì đáng rình; con đã cảnh giác thì thôi. */
export function judgeRabbit(w: World, r: Animal, far: number): Choice {
  const home = Math.min(8, w.burrowDist[tileAt(r.x, r.y)]);
  const s = new Score()
    .add(home >= 4, home * 0.05, 'exposed')
    .add(r.state === State.Eat || r.state === State.Mate, 0.15, 'distracted')
    .add(!isAdult(r), 0.12, 'young')
    .add(isWeak(r), 0.2, 'weak')
    .add(camouflage(w, r) > 1.05, 0.15, 'stark');
  const wary = r.state === State.Alert || r.state === State.Flee ? 0.35 : 0;
  return { prey: r, score: s.total - wary - far * 0.06, reasons: s.reasons() };
}

function chooseRabbit(w: World, a: HunterAnimal, index: Index): Choice | null {
  let best: Choice | null = null;
  const vision = visionOf(a) * hunterSight(w, a);
  const ride = rideOf(w);
  index.near('rabbit', a.x, a.y, vision * (ride ? RIDE.notice.run : 1), (r, d2) => {
    const ridden = r.id === ride?.id;
    const t = tileAt(r.x, r.y);
    const far = Math.sqrt(d2);
    if (w.burrow[t] || warded(w, r) || (!ridden && far >= vision)) return;
    // Rừng che khuất; con thỏ nằm im cũng khó thấy.
    const sight = (w.terrain.zone[t] === Zone.Forest ? ZONES.hunterSightInForest : 1) * (ridden ? noticed(w, r) : r.state === State.Alert ? 0.6 : 1) * (buried(r) && r.state === State.Hide ? ALPINE.hearing : camouflage(w, r));
    if (far > vision * sight) return;
    const choice = judgeRabbit(w, r, far);
    if (ridden && r.state === State.Flee) choice.score += RIDE.loud;
    if ((!best || choice.score > best.score) && landBetween(w, a, r)) best = choice;
  });
  // Ở đầm lầy cáo bắt thêm ếch, miễn là nó chưa xuống nước.
  if (w.marsh && a.species === 'fox') {
    index.near('frog', a.x, a.y, vision * 0.5, (f, d2) => {
      if (f.state === State.Hide || warded(w, f) || w.blocked[tileAt(f.x, f.y)]) return;
      const score = 0.1 - Math.sqrt(d2) * 0.06;
      if ((!best || score > best.score) && landBetween(w, a, f)) best = { prey: f, score, reasons: ['near'] };
    });
  }
  return best;
}

function launch(w: World, a: HunterAnimal, { prey, reasons }: Pick<Choice, 'prey' | 'reasons'>) {
  a.state = State.Hunt;
  a.targetId = prey.id;
  a.reasons = reasons;
  a.chase = 1;
  // Con do người chơi điều khiển đứng im thì chưa chắc đã biết có thú săn, nên vẫn bị vồ bất ngờ.
  const wary = prey.state === State.Alert && rideOf(w)?.id !== prey.id;
  a.intent = prey.state === State.Flee || wary ? 'chase' : 'pounce';
}

function decideFox(w: World, a: HunterAnimal, index: Index, season: number, light: number) {
  const wolf = index.nearest('wolf', a.x, a.y, 5, (b) => b.state !== State.Rest);
  if (wolf) {
    const to = openWay(w, a, Math.atan2(a.y - wolf.y, a.x - wolf.x), 6);
    setTarget(a, State.Flee, to.x, to.y, 'avoid');
    return;
  }
  if (lurking(a) && foxAmbush(w, a, index, light < 0.55)) return;
  if (a.state === State.Stalk) {
    const prey = index.byId.get(a.targetId);
    const far = prey ? distance(a, prey) : Infinity;
    if (prey && vanished(w, prey, a)) {
      // Mất dấu: đi tới chỗ thấy lần cuối rồi tìm con khác.
      escaped(w, prey, a.species);
      return loseTrack(w, a);
    }
    const ok = prey && !w.burrow[tileAt(prey.x, prey.y)] && far < visionOf(a) * 1.2 && landBetween(w, a, prey);
    if (ok && w.tick - a.since < STALK.fox.maxTicks) {
      // Tới gần hoặc bị lộ thì vồ ngay; còn xa mà mồi đã chạy thì bỏ.
      if (buried(prey) && prey.state === State.Hide) {
        // Con mồi nằm dưới tuyết: nghe cho đúng chỗ rồi nhảy bổ đầu xuống.
        if (far >= ALPINE.plungeAt) return setTarget(a, State.Stalk, prey.x, prey.y, 'stalk');
        launch(w, a, { prey, reasons: a.reasons });
        a.intent = 'plunge';
        return;
      }
      if (far < STALK.fox.launchAt || (prey.state === State.Flee && far < 6)) return launch(w, a, { prey, reasons: a.reasons });
      if (prey.state !== State.Flee) {
        setTarget(a, State.Stalk, prey.x, prey.y, 'stalk');
        return;
      }
    }
  }

  if (scavenge(w, a, index)) return;
  const h = HUNT.fox;
  const habit = habitOf(w, a, season);
  const night = light < 0.55 || !!habit.day;
  const appetite = habit.store ? 0.78 : h.hungryBelow;
  if (a.energy < h.desperateBelow || (a.energy < appetite && night)) {
    const choice = chooseRabbit(w, a, index);
    if (a.energy >= h.desperateBelow && !headed(a) && (choice?.score ?? -1) < AMBUSH.poor.fox && layAmbush(w, a, smellOf(w, a, index))) return;
    if (choice) {
      a.targetId = choice.prey.id;
      a.reasons = choice.reasons;
      a.since = w.tick;
      setTarget(a, State.Stalk, choice.prey.x, choice.prey.y, 'stalk');
      return;
    }
    if (forage(w, a, habit) || shadowWolves(w, a, index, season)) return;
    return followScent(w, a, index);
  }
  if (seekMate(w, a, index, season)) return;
  if (!night) setTarget(a, State.Rest, a.x, a.y);
  else if (!travel(w, a, habit)) wander(w, a, 12);
}

/** Cáo nằm bên lối mòn chờ thỏ đi ngang. Trả về false nếu thôi rình. */
function foxAmbush(w: World, a: HunterAnimal, index: Index, night: boolean): boolean {
  if (a.energy < HUNT.fox.desperateBelow) return leaveAmbush(a);
  const waited = keepAmbush(w, a);
  const choice = chooseRabbit(w, a, index);
  // Con nào chưa hay biết gì mà tới sát bên thì vồ, dù nơi khác có con ngon hơn.
  const prey = waited <= 0 ? null : index.nearest('rabbit', a.x, a.y, AMBUSH.spring.fox, (r) => r.state !== State.Flee && r.state !== State.Alert && r.state !== State.Hide && w.burrowDist[tileAt(r.x, r.y)] >= AMBUSH.burrowSafe && !warded(w, r) && landBetween(w, a, r));
  if (prey) {
    a.post!.sprung = true;
    launch(w, a, { prey, reasons: ['passing', ...judgeRabbit(w, prey, 0).reasons.filter((r) => r !== 'near')] });
    return true;
  }
  if (waited < 0) return night && choice && choice.score > AMBUSH.poor.fox + AMBUSH.tempted ? leaveAmbush(a) : true;
  if (waited < AMBUSH.patience.fox) return true;
  learn(w, a, choice ? AMBUSH.sighted : 0);
  return leaveAmbush(a);
}

/** Quay đi hướng khác và một lúc sau mới tìm mồi lại */
function loseTrack(w: World, a: HunterAnimal) {
  const to = openWay(w, a, a.heading + w.rng.range(1.5, 4.7), 6);
  a.targetId = 0;
  a.chase = -HUNT[a.species].restTicks;
  setTarget(a, State.Wander, to.x, to.y, 'scent');
}

/** Không thấy mồi thì xoay sang quả rừng hoặc chuột, tùy mùa. */
function forage(w: World, a: HunterAnimal, habit: Habit) {
  const here = tileAt(a.x, a.y);
  const mice = habit.foods.includes('mice') && habit.zones.includes(w.terrain.zone[here]);
  if (a.energy >= 0.6 || !(mice || bestFood(w, a, here, habit).food)) return false;
  setTarget(a, State.Eat, a.x, a.y);
  return true;
}

// ───────────── Chung ─────────────

export function decideHunter(w: World, a: HunterAnimal, index: Index, season: number, light: number) {
  if (fleeFire(w, a)) return;
  const planned = a.species === 'wolf' && w.hunts.some((h) => h.leader === a.leader);
  // Đã lao ra mà không bắt được thì vẫn biết là chỗ này có mồi qua lại; bị việc khác cắt ngang thì không tính.
  if (a.post && !planned && a.state !== State.Hunt && !lurking(a)) {
    if (a.post.sprung) learn(w, a, AMBUSH.missed);
    else a.post = null;
  }
  if (a.state === State.Hunt && a.chase > 0 && !planned) return;
  if (!planned && a.state !== State.Stalk && leaveIce(w, a)) return;
  if (a.state !== State.Hunt && thirsty(w, a) && goDrink(w, a)) return;
  if (!planned && a.state !== State.Stalk && a.intent !== 'repelled' && shyAway(w, a)) return;
  if (a.chase < 0) {
    // Vừa mất dấu con mồi thì đi hẳn ra chỗ khác rồi mới nghỉ.
    if (a.state === State.Wander && a.intent === 'scent' && !arrived(a)) return;
    setTarget(a, State.Rest, a.x, a.y, a.intent === 'wait' ? 'wait' : null);
    return;
  }
  if (!planned && (a.state !== State.Stalk || lurking(a)) && (shelter(w, a) || fording(w, a))) return;
  if (a.species === 'wolf') decideWolf(w, a, index, season, light);
  else decideFox(w, a, index, season, light);
}

/** Đánh hơi vài hướng rồi đi về phía có nhiều mồi nhất. */
function followScent(w: World, a: HunterAnimal, index: Index) {
  if (a.state === State.Wander && !arrived(a)) return;
  // Mưa cuốn trôi mùi nên chỉ đánh hơi được gần hơn.
  const reach = 24 * (1 - w.weather.rain * WEATHER.rainScent);
  let best = 0;
  let bx = 0;
  let by = 0;
  for (let k = 0; k < 6; k++) {
    const x = a.x + w.rng.range(-reach, reach);
    const y = a.y + w.rng.range(-reach, reach);
    if (x < 1 || y < 1 || x > SIZE - 1 || y > SIZE - 1 || w.blocked[tileAt(x, y)]) continue;
    let n = 0;
    index.near(HUNT[a.species].prey, x, y, 8, () => n++);
    if (a.species === 'wolf' && !repelled(w, a)) for (const s of ['sheep', 'buffalo', 'goat'] as const) index.near(s, x, y, 8, () => (n += FLOCK_SMELL));
    if (n > best && landBetween(w, a, { x, y })) {
      best = n;
      bx = x;
      by = y;
    }
  }
  if (best) setTarget(a, State.Wander, bx, by, 'scent');
  else wander(w, a, 20);
}

export function pursue(w: World, a: HunterAnimal, index: Index, dead: Map<number, DeathCause>) {
  const h = HUNT[a.species];
  const giveUp = (wait = false) => {
    a.state = State.Rest;
    a.intent = wait ? 'wait' : null;
    a.chase = -h.restTicks;
  };
  const prey = index.byId.get(a.targetId);
  if (!prey || dead.has(prey.id)) return giveUp();
  if (a.chase > h.maxChaseTicks) {
    escaped(w, prey, a.species);
    return giveUp();
  }
  if (warded(w, prey) || vanished(w, prey, a)) {
    escaped(w, prey, a.species);
    return giveUp();
  }
  // Thỏ chui xuống hang: cáo nằm chờ ngay miệng hang.
  if (prey.species === 'rabbit' && w.burrow[tileAt(prey.x, prey.y)]) {
    escaped(w, prey, a.species);
    return giveUp(a.species === 'fox');
  }
  if (!landBetween(w, a, prey)) {
    // Mồi đã vòng qua bên kia nước: bỏ con này, tìm con khác ngay chứ không phải nằm nghỉ.
    a.chase = 0;
    setTarget(a, State.Wander, a.x, a.y);
    return;
  }

  // Dê đã lên tới vách thì sói chỉ còn đứng dưới nhìn.
  if (prey.species === 'goat' && onCliff(w, prey) && (a.chase > 25 || cliffAt(w, a) > 0.2) && w.rng.chance(ALPINE.baffled)) {
    escaped(w, prey, a.species);
    const day = dayOf(w.tick);
    if (w.alpine && day - w.alpine.told > DAYS_PER_YEAR) {
      w.alpine.told = day;
      record(w, 'life', 'Dê núi leo lên vách, bầy sói đành bỏ cuộc.', prey.id);
    }
    return giveUp();
  }
  a.chase++;
  a.tx = prey.x;
  a.ty = prey.y;
  const far = distance(a, prey);
  if (a.intent === 'cutoff' && far > 2) {
    // Chạy đón đầu chỗ con mồi sắp tới.
    const lead = Math.min(5, far * 0.5);
    const to = { x: prey.x + Math.cos(prey.heading) * lead, y: prey.y + Math.sin(prey.heading) * lead };
    if (!w.blocked[tileAt(to.x, to.y)] && landBetween(w, a, to)) {
      a.tx = Math.min(SIZE - 1.01, Math.max(1, to.x));
      a.ty = Math.min(SIZE - 1.01, Math.max(1, to.y));
    }
  }
  const slope = zoneOf(w, a) === Zone.Highland ? ZONES.hunterOnSlope : 1;
  const burst = (a.intent === 'pounce' || a.intent === 'plunge') && a.chase < STALK[a.species].burstTicks ? (a.post?.sprung ? AMBUSH.burst : STALK[a.species].burst) : 1;
  move(w, a, runOf(a) * slope * burst);
  if (distance(a, prey) >= 0.55) return;
  bite(w, a, prey, index, dead);
  giveUp();
}

/** Đã tới sát: bắt được hay trượt. Bắt được thì ăn và chia cho cả bầy. */
export function bite(w: World, a: HunterAnimal, prey: Animal, index: Index, dead: Map<number, DeathCause>, odds = 1): boolean {
  const h = HUNT[a.species];
  let around = 0;
  let guards = 0;
  index.near(prey.species, a.x, a.y, h.scarceRadius, (b, d2) => {
    around++;
    if (b.state === State.Guard && d2 < 12) guards++;
  });
  if (prey.species === 'sheep') index.near('dog', prey.x, prey.y, 3.5, (b) => b.state === State.Guard && guards++);
  const pack: Animal[] = [];
  if (h.share) index.near(a.species, a.x, a.y, 12, (b) => b !== a && !dead.has(b.id) && pack.push(b));
  // Sói đơn độc khó hạ hươu; có bầy thì dễ hơn nhiều.
  const teamwork = prey.species === 'deer' || prey.species === 'goat' ? Math.min(1, 0.55 + pack.length * 0.2) : prey.species === 'buffalo' && isAdult(prey) ? Math.min(0.8, 0.1 + pack.length * 0.15) : 1;
  const habit = habitOf(w, a, seasonOf(dayOf(w.tick)));
  const frail = !isAdult(prey) ? STRIKE.young : isWeak(prey) ? STRIKE.weak : isOld(prey) ? STRIKE.old : STRIKE.healthy;
  const surprise = a.intent === 'plunge' ? ALPINE.plungeHit : (a.intent === 'pounce' || a.post?.sprung) && prey.state !== State.Flee ? STRIKE.unaware : 1;
  const perched = prey.species === 'goat' && onCliff(w, prey) ? ALPINE.perched : 1;
  const dodge = jinking(w, prey) ? RIDE.dodge : prey.intent === 'zigzag' ? STRIKE.zigzag : 1;
  const chance = odds * (habit.strike ?? 1) * h.catchChance * teamwork * frail * surprise * dodge * perched * STRIKE.guard ** guards;
  if (w.rng.chance((chance * around) / (around + h.scarceAt))) {
    dead.set(prey.id, 'hunted');
    caught(w, prey, a);
    for (const b of [a, ...pack]) if (b.post?.sprung) learn(w, b, 1);
    mourn(w, prey, index);
    if (prey.species === 'sheep' && w.flock) {
      w.flock.lost++;
      grieve(w, prey);
    }
    if (a.species === 'wolf' && prey.species !== 'rabbit') leaveCarrion(w, prey);
    const feast = prey.species === h.prey || prey.species === 'goat' || prey.species === 'sheep' || prey.species === 'buffalo' ? 1 : prey.species === 'frog' ? MARSH.frogForFox : 0.4;
    feed(a, h.meal * feast, habit);
    a.water = Math.min(1, a.water + 0.2);
    if (feast === 1) {
      pack.sort((p, q) => p.energy - q.energy);
      for (const b of pack.slice(0, h.shareWith)) feed(b, h.share, habit);
    }
    return true;
  }
  escaped(w, prey, a.species);
  if (guards) a.energy = Math.max(0.02, a.energy - 0.03);
  return false;
}
