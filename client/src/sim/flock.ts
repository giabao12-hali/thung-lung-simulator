import { DREAD, FLOCK, FOOD, SIZE, TICKS_PER_DAY, SHEPHERD, OMEN } from './config';
import { visionOf } from './genes';
import { arrived, distance, followField, isAdult, landBetween, openWay, setTarget, type Index } from './body';
import { dayOf, daylight, seasonOf } from './calendar';
import { record } from './chronicle';
import { fleeFire } from './fire';
import { findFood, raiseAlarm, reported, spotEnemy } from './grazers';
import { Zone } from './habits';
import { goDrink, leaveIce } from './ice';
import { drove } from './lineage';
import { HAY, TROUGH, YARD, besideYardThing, inYard, restingSpot } from './obstacles';
import { bestFood, habitOf, seekMate, thirsty, wander } from './needs';
import { badMemory, gateOpen, shepherdYear } from './shepherd';
import { resent } from './omens';
import { lit } from './wary';
import { flowField, tileAt } from './terrain';
import { hunterSight } from './water';
import { State, type Animal, type Flock, type World } from './types';

const centreOf = (tile: number) => ({ x: (tile % SIZE) + 0.5, y: Math.floor(tile / SIZE) + 0.5 });
const between = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

/** Dựng lán ở giữa đồng cỏ rộng, gần nước nhưng không sát bờ. */
export function buildFold(w: World): Flock {
  const { land, zone, shoreDist, river, water } = w.terrain;
  let fold = land[0];
  let best = -Infinity;
  for (const i of land) {
    if (zone[i] !== Zone.Meadow || shoreDist[i] < 5) continue;
    const at = centreOf(i);
    if (Math.min(at.x, at.y, SIZE - at.x, SIZE - at.y) < 16) continue;
    let open = 0;
    for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) {
      const j = i + y * SIZE + x;
      if (zone[j] === Zone.Meadow && !water[j] && !river[j]) open++;
    }
    const score = open - Math.abs(shoreDist[i] - 8) * 2 - Math.hypot(at.x - SIZE / 2, at.y - SIZE / 2) * 0.8;
    if (score > best) {
      best = score;
      fold = i;
    }
  }
  const { x, y } = centreOf(fold);
  return { fold, toFold: flowField(water, [fold]), x, y, px: x, py: y, out: false, hay: 0.6, told: -99, repelled: 0, lost: 0 };
}

/** Nhổ cây và lấp hang trong vòng rào và sát rào. */
export function clearYard(w: World, fold: number) {
  for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) {
    const i = fold + y * SIZE + x;
    w.tree[i] = 0;
    if (w.burrow[i]) w.burrowsDirty = true;
    w.burrow[i] = 0;
  }
}

/** Đàn cừu ở đâu, hôm nay ăn ở bãi nào, còn bao nhiêu cỏ khô. */
export function updateFlock(w: World) {
  const f = w.flock;
  if (!f || w.tick % FLOCK.every) return;
  const day = dayOf(w.tick);
  const season = seasonOf(day);
  const home = centreOf(f.fold);
  const sheep = w.animals.filter((a) => a.species === 'sheep');
  // Con đi lạc không được kéo lệch tâm đàn.
  let core = sheep.filter((a) => between(a, f) < 12);
  if (core.length < sheep.length / 3) core = sheep;
  if (core.length) {
    f.x = core.reduce((n, a) => n + a.x, 0) / core.length;
    f.y = core.reduce((n, a) => n + a.y, 0) / core.length;
  } else [f.x, f.y] = [home.x, home.y];

  const wasOut = f.out;
  const fair = season < 3 && daylight(day) > FLOCK.outFrom && w.weather.rain < 0.6 && gateOpen(w);
  // Sáng ra chọn bãi mới; trong ngày chỉ thỉnh thoảng mới đổi, và phải đổi được bãi tốt hơn hẳn.
  const settled = wasOut && (w.tick % FLOCK.rethink !== 0 || pastureLeft(w, f.px, f.py) > FLOCK.moveOn);
  if (fair && !settled) choosePasture(w, f, home, wasOut);
  // Đầu xuân cỏ chưa mọc lại thì ở lán ăn cỏ khô, trừ khi cỏ khô đã hết.
  f.out = fair && (f.hay <= 0 || pastureLeft(w, f.px, f.py) > FLOCK.worthGoing);
  if (w.tick % TICKS_PER_DAY) return;
  // Quanh lán luôn quang đãng.
  clearYard(w, f.fold);
  shepherdYear(w, day);
  const s = w.shepherd;
  if (day % 24 === 0 && f.repelled + f.lost + (s?.driven ?? 0) > 0) {
    record(w, 'life', `Đàn cừu năm qua: chó đuổi được sói ${f.repelled} lần, ${s?.driven ? `${s.name} xua ${s.driven} lần, ` : ''}mất ${f.lost} con vào tay sói.`);
    f.repelled = f.lost = 0;
    if (s) s.driven = 0;
  }
}

function pastureLeft(w: World, x: number, y: number) {
  let sum = 0;
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) sum += w.grass[tileAt(x + dx, y + dy)];
  return sum / 49;
}

/** Bãi nhiều cỏ, không quá xa lán, và không phải nơi vừa có con bị bắt. */
function choosePasture(w: World, f: Flock, home: { x: number; y: number }, keep: boolean) {
  const worth = (x: number, y: number) =>
    pastureLeft(w, x, y) - walk(x, y) * 0.02 - w.danger.deer[tileAt(x, y)] * DREAD.fear - badMemory(w, x, y);
  // Ra vào chỉ có một cổng, nên bãi ở phía cổng gần hơn hẳn bãi ở sau lưng lán.
  const walk = (x: number, y: number) => {
    const off = Math.atan2(y - home.y, x - home.x) - YARD.gate;
    return Math.hypot(x - home.x, y - home.y) + Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) * 4.5;
  };
  let best = keep ? worth(f.px, f.py) + 0.08 : -Infinity;
  const from = { ...home } as Animal;
  for (let k = 0; k < 24; k++) {
    const angle = w.rng.range(0, Math.PI * 2);
    const r = w.rng.range(FLOCK.range[0], FLOCK.range[1]);
    const x = home.x + Math.cos(angle) * r;
    const y = home.y + Math.sin(angle) * r;
    if (x < 5 || y < 5 || x > SIZE - 5 || y > SIZE - 5) continue;
    const zone = w.terrain.zone[tileAt(x, y)];
    if (zone === Zone.Forest || zone === Zone.Highland || !landBetween(w, from, { x, y })) continue;
    if (w.shepherd && between(w.shepherd.house, { x, y }) < 6) continue;
    const score = worth(x, y);
    if (score > best) {
      best = score;
      f.px = x;
      f.py = y;
    }
  }
}

// ───────────── Cừu ─────────────

const goHome = (w: World, a: Animal, f: Flock, state = State.Travel) => followField(w, a, state, f.toFold.next, 'home');

/** Thấy sói thì dồn vào nhau và nép về phía chó; lẻ loi thì chạy về đàn. */
function bunch(w: World, a: Animal, index: Index, f: Flock): boolean {
  const seen = spotEnemy(w, a, index, visionOf(a) * (a.state === State.Rest ? 0.5 : 1));
  const enemy = seen ?? reported(w, a, index);
  if (!enemy) return false;
  // Đói thì liều ăn tiếp, miễn là sói chưa tới sát và chưa lao vào.
  if (a.energy < FLOCK.bold && enemy.state !== State.Hunt && distance(a, enemy) > 3.5) return false;
  if (seen) raiseAlarm(w, a, index, enemy, FLOCK.alarm);
  const dog = index.nearest('dog', a.x, a.y, 12, () => true);
  const safe = dog ?? f;
  const far = distance(a, safe) || 1;
  const away = distance(a, enemy) || 1;
  // Sói đã sát thì phải chạy khỏi nó trước.
  const pull = away < 3 ? 0.4 : 1.3;
  const dx = (a.x - enemy.x) / away + ((safe.x - a.x) / far) * (far < 1.5 ? 0 : pull);
  const dy = (a.y - enemy.y) / away + ((safe.y - a.y) / far) * (far < 1.5 ? 0 : pull);
  const to = openWay(w, a, Math.atan2(dy, dx), 4);
  setTarget(a, State.Flee, to.x, to.y, 'bunch');
  return true;
}

export function decideSheep(w: World, a: Animal, index: Index, season: number, light: number) {
  if (fleeFire(w, a)) return;
  const f = w.flock;
  if (!f) return wander(w, a, 6);
  if (bunch(w, a, index, f)) return;
  if (leaveIce(w, a)) return;
  const home = inYard(w, a);

  const eatHay = () => {
    const at = besideYardThing(w, a, HAY);
    setTarget(a, State.Eat, at.x, at.y, 'hay');
  };
  if (!f.out) {
    if (!home && goHome(w, a, f)) return;
    // Trong lán có máng nước và cỏ khô.
    if (a.water < 0.6 || (a.intent === 'trough' && a.water < 0.95)) {
      const at = besideYardThing(w, a, TROUGH);
      return setTarget(a, State.Drink, at.x, at.y, 'trough');
    }
    // Cỏ khô để dành cho mùa đông; mùa khác chỉ con đói mới được ăn, trừ khi người chăn cừu cắt được nhiều.
    const ration = season === 3 || light > 0.5 || (w.shepherd && f.hay > SHEPHERD.spare && a.water > 0.7) ? 0.6 : 0.45;
    if (f.hay > 0 && (a.energy < ration || (a.intent === 'hay' && a.energy < ration + 0.3))) return eatHay();
    if (seekMate(w, a, index, season)) return;
    if (light > 0.3 && a.energy < 0.6 && bestFood(w, a, tileAt(a.x, a.y), habitOf(w, a, season)).food) return setTarget(a, State.Eat, a.x, a.y);
    if (a.state !== State.Rest || a.intent !== 'fold') {
      // Mỗi con một chỗ nằm quanh lán.
      const spot = restingSpot(w, a.id);
      // Chỗ đã có con khác nằm thì nằm gần đó.
      if (distance(a, spot) > (a.intent === 'home' ? 1 : 0.7) && !w.blocked[tileAt(spot.x, spot.y)]) return setTarget(a, State.Travel, spot.x, spot.y, 'home');
    }
    return setTarget(a, State.Rest, a.x, a.y, 'fold');
  }

  if (thirsty(w, a) && goDrink(w, a)) return;
  // Có chó lùa phía sau thì đi về đàn.
  if (index.nearest('dog', a.x, a.y, 4, (d) => d.intent === 'herd' && d.targetId === a.id) && distance(a, f) > 4) {
    if (landBetween(w, a, f)) return setTarget(a, State.Travel, f.x, f.y, 'driven');
    if (goHome(w, a, f)) return;
  }
  if (seekMate(w, a, index, season)) return;
  const pasture = { x: f.px, y: f.py };
  const habit = habitOf(w, a, season);
  // Đói lả thì ăn đã rồi mới đi: trong sân có cỏ khô, dọc đường có cỏ tươi.
  if (home) {
    if (f.hay > 0 && a.energy < (a.intent === 'hay' ? 0.5 : 0.3)) return eatHay();
  } else if (a.energy < (a.state === State.Eat ? 0.7 : 0.45) && bestFood(w, a, tileAt(a.x, a.y), habit).food) {
    return setTarget(a, State.Eat, a.x, a.y);
  }
  const roams = a.id % FLOCK.roamerOneIn === 0;
  // Đã lên đường thì đi tới giữa bãi, không dừng ở mép.
  if (a.state === State.Travel && a.intent === 'pasture' && !arrived(a) && distance(a, pasture) > 2) return;
  if (home || (!roams && distance(a, pasture) > 5)) {
    const to = { x: f.px + w.rng.range(-3, 3), y: f.py + w.rng.range(-3, 3) };
    const at = inYard(w, to, YARD.rail + 1) ? pasture : to;
    if (landBetween(w, a, pasture)) return setTarget(a, State.Travel, at.x, at.y, 'pasture');
    if (!home && goHome(w, a, f)) return;
  }
  const full = a.energy > 0.97 && (!habit.store || a.reserve > FOOD.maxReserve * 0.9);
  if (a.energy < 0.85 || (a.state === State.Eat && !full)) {
    if (a.state === State.Eat && !arrived(a)) return;
    if (bestFood(w, a, tileAt(a.x, a.y), habit).food) return setTarget(a, State.Eat, a.x, a.y);
    const spot = findFood(w, a, season);
    if (spot) return setTarget(a, State.Eat, spot.x, spot.y);
  }
  // Con hay la cà cứ thế đi xa dần; đó là lúc chó phải đi tìm.
  wander(w, a, roams ? 9 : 3);
}

// ───────────── Chó ─────────────

export const repelled = (w: World, wolf: Animal) => wolf.alarmUntil > w.tick;

/** Con sói đáng lo nhất: ở gần đàn, chưa bị đuổi, và chưa có chó khác lo. */
function threat(w: World, a: Animal, index: Index, f: Flock, light: number): Animal | null {
  // Đêm tối và mưa che mắt, át mùi: chó chỉ phát hiện sói khi nó đã tới gần.
  const keen = (light < 0.3 ? FLOCK.nightSight : 1) * (1 - w.weather.rain * 0.4) * hunterSight(w, a) * (a.state === State.Rest ? 0.6 : 1);
  let best: Animal | null = null;
  let score = Infinity;
  index.near('wolf', a.x, a.y, visionOf(a), (wolf, d2) => {
    // Sói đã lao vào đàn thì ồn ào, ai cũng biết.
    // Đèn canh soi rõ con sói thì đêm cũng như ngày.
    if (wolf.state !== State.Hunt && Math.sqrt(d2) > visionOf(a) * (lit(w, wolf) ? keen / Math.min(1, light < 0.3 ? FLOCK.nightSight : 1) : keen)) return;
    if (wolf.state === State.Rest || repelled(w, wolf)) return;
    const toFlock = distance(wolf, f);
    // Không để bị dụ đi quá xa đàn.
    if (toFlock > FLOCK.leash || !landBetween(w, a, wolf)) return;
    const taken = index.nearest('dog', wolf.x, wolf.y, 8, (d) => d !== a && d.state === State.Guard && d.targetId === wolf.id);
    const s = distance(a, wolf) + toFlock * 0.5 + (taken ? 12 : 0);
    if (s < score) {
      score = s;
      best = wolf;
    }
  });
  return best;
}

/** Giáp mặt: sói đông, đói thì lì hơn; nhiều chó thì sói nản. */
function confront(w: World, a: Animal, wolf: Animal, index: Index, f: Flock) {
  let wolves = 0;
  let dogs = 0;
  index.near('wolf', wolf.x, wolf.y, 7, (b) => b.state !== State.Rest && wolves++);
  index.near('dog', wolf.x, wolf.y, 7, (b) => b.state === State.Guard && dogs++);
  const starving = wolf.energy < 0.3 ? FLOCK.starvingNerve : 1;
  if (!w.rng.chance((FLOCK.scare * Math.max(1, dogs) * starving) / (0.5 + wolves * 0.5))) {
    a.energy -= FLOCK.scuffle;
    wolf.energy = Math.max(0.02, wolf.energy - FLOCK.scuffle);
    return;
  }
  const hunt = w.hunts.find((h) => h.leader === wolf.leader);
  // Đang rình mà đầu đàn bị phát hiện thì cả bầy rút; đã lao vào rồi thì chó phải chặn từng con.
  const all = hunt?.phase === 'encircle' && hunt.leader === wolf.id;
  if (all) w.hunts = w.hunts.filter((h) => h !== hunt);
  const count = scatter(w, f, wolf, all ? 16 : 2.5, FLOCK.scaredFor).length;
  f.repelled++;
  if (w.shepherd) resent(w, w.shepherd, OMEN.perBark);
  drove(w, a);
  const day = dayOf(w.tick);
  if (day - f.told > 8) {
    f.told = day;
    record(w, 'life', count > 1 ? `Chó chăn cừu đuổi bầy ${count} sói khỏi đàn cừu.` : 'Chó chăn cừu đuổi một con sói rình đàn cừu.', a.id);
  }
}

/** Con sói này và đồng bọn quanh nó trong khoảng `r` bỏ chạy, một lúc lâu mới dám quay lại. */
export function scatter(w: World, f: Flock, wolf: Animal, r: number, scaredFor: number): Animal[] {
  const gone: Animal[] = [];
  for (const b of w.animals) {
    if (b.species !== 'wolf' || (b !== wolf && (b.leader !== wolf.leader || distance(b, wolf) > r))) continue;
    // Sói đang ở trong sân thì phải thoát ra cổng trước.
    const home = centreOf(f.fold);
    const inside = inYard(w, b);
    const from = inside ? { ...b, x: home.x + Math.cos(YARD.gate) * 5, y: home.y + Math.sin(YARD.gate) * 5 } : b;
    const away = inside ? YARD.gate : Math.atan2(b.y - f.y, b.x - f.x);
    const to = openWay(w, from, away + w.rng.range(-0.3, 0.3), 12);
    setTarget(b, State.Flee, to.x, to.y, 'repelled');
    b.chase = 0;
    b.alarmUntil = w.tick + scaredFor;
    gone.push(b);
  }
  return gone;
}

export function decideDog(w: World, a: Animal, index: Index, season: number, light: number) {
  if (fleeFire(w, a)) return;
  const f = w.flock;
  if (!f) return wander(w, a, 6);
  if (leaveIce(w, a)) return;
  // Chó con còn ở nhà.
  const grown = isAdult(a);
  const foe = grown && a.energy > FLOCK.tired ? threat(w, a, index, f, light) : null;
  if (foe) {
    a.targetId = foe.id;
    setTarget(a, State.Guard, foe.x, foe.y, distance(a, foe) < FLOCK.bark ? 'bark' : 'intercept');
    if (distance(a, foe) < FLOCK.bark) confront(w, a, foe, index, f);
    return;
  }
  const home = inYard(w, a);
  const eating = a.intent === 'bowl' && (a.energy < 0.95 || a.water < 0.95);
  // Sẵn đang ở lán thì ăn luôn cho no.
  const peckish = home && (a.energy < 0.75 || a.water < 0.75);
  if (a.energy < 0.45 || a.water < 0.4 || eating || peckish || !grown) {
    if (!home && goHome(w, a, f, a.energy < FLOCK.tired ? State.Flee : State.Travel)) return;
    if (a.energy < 0.75 || a.water < 0.75 || eating) return setTarget(a, State.Eat, a.x, a.y, 'bowl');
    if (!grown) return light < 0.3 ? setTarget(a, State.Rest, a.x, a.y, 'fold') : wander(w, a, 3);
  }
  if (seekMate(w, a, index, season)) return;

  if (f.out) {
    const busy = (s: Animal) => index.nearest('dog', s.x, s.y, 12, (d) => d !== a && d.intent === 'herd' && d.targetId === s.id);
    const stray = index.nearest('sheep', a.x, a.y, 30, (s) => distance(s, f) > FLOCK.strayFrom && s.state !== State.Drink && s.state !== State.Flee && landBetween(w, a, s) && !busy(s));
    if (stray) {
      // Vòng ra phía sau con lạc rồi ép nó về đàn.
      const far = distance(stray, f) || 1;
      const to = { x: stray.x + ((stray.x - f.x) / far) * 2, y: stray.y + ((stray.y - f.y) / far) * 2 };
      const at = w.blocked[tileAt(to.x, to.y)] ? stray : to;
      a.targetId = stray.id;
      return setTarget(a, State.Travel, at.x, at.y, 'herd');
    }
  } else if ((Math.floor(w.tick / 60) + a.id) % 2 === 0 && distance(a, f) < 9) {
    // Đêm thì thay phiên nhau ngủ.
    return setTarget(a, State.Rest, a.x, a.y, 'fold');
  }
  if (a.intent === 'patrol' && !arrived(a)) return;
  if (!f.out && distance(a, f) < 9 && w.rng.chance(0.85)) return setTarget(a, State.Alert, a.x, a.y, 'watch');
  // Đi vòng quanh đàn, mỗi lần một đoạn cung.
  const angle = Math.atan2(a.y - f.y, a.x - f.x) + (a.id % 2 ? 0.9 : -0.9);
  const to = { x: f.x + Math.cos(angle) * FLOCK.patrol, y: f.y + Math.sin(angle) * FLOCK.patrol };
  if (!w.blocked[tileAt(to.x, to.y)] && landBetween(w, a, to)) setTarget(a, State.Travel, to.x, to.y, 'patrol');
  else if (landBetween(w, a, f)) setTarget(a, State.Travel, f.x, f.y, 'patrol');
  else goHome(w, a, f);
}
