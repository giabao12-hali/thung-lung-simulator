import { arrived, distance, followField, landBetween, move, setTarget } from './body';
import { dayOf, daylight, hourFraction, nightsOf, seasonOf } from './calendar';
import { record } from './chronicle';
import { DAYS_PER_YEAR, FLOCK, HUNT, OMEN, SHEPHERD, SIZE, SUN_DAYS, TICKS_PER_DAY, WARY } from './config';
import { fleeFire } from './fire';
import { Zone } from './habits';
import { repelled, scatter } from './flock';
import { kept, leashOf, mellow, minds, resent, stanceOf, temperOf } from './omens';
import { HAY, HOUSE, VAN, YARD, besideYardThing, bumps, inYard } from './obstacles';
import { tileAt } from './terrain';
import { State, type Animal, type Flock, type Kin, type Shepherd, type World } from './types';
import { lit, shift } from './wary';

/**
 * Người chăn cừu của thảo nguyên: sáng mở cổng dắt cừu ra đồng, chiều cắt cỏ gánh về lán, tối đếm cừu rồi về nhà.
 * Cỏ khô trong lán đều từ tay người này mà có, và cắt ở đâu thì cỏ ở đó ngắn đi thật.
 */

type Spot = { x: number; y: number };
const NAMES = ['Bác Sơn', 'Cô Thảo', 'Chú Điền', 'Bác Lành', 'Cô Mận', 'Chú Khê', 'Bác Thạch', 'Cô Sương'];

const foldOf = (f: Flock): Spot => ({ x: (f.fold % SIZE) + 0.5, y: Math.floor(f.fold / SIZE) + 0.5 });
const byAngle = (c: Spot, angle: number, r: number): Spot => ({ x: c.x + Math.cos(angle) * r, y: c.y + Math.sin(angle) * r });
/** Chỗ đỗ xe bên hông nhà */
const garageOf = (s: Shepherd) => byAngle(s.house, s.house.dir + 0.85, HOUSE.r + 1.6);
const doorOf = (s: Shepherd) => byAngle(s.house, s.house.dir, HOUSE.door);

/** Cất nhà gần lán, tránh phía cổng để không chắn lối ra đồng. */
export function buildHouse(w: World, f: Flock): Shepherd['house'] {
  const c = foldOf(f);
  const { zone, water, river } = w.terrain;
  let best = byAngle(c, YARD.gate + 1.4, SHEPHERD.houseAt[0]);
  let most = -Infinity;
  for (let k = 0; k < 24; k++) {
    for (const r of SHEPHERD.houseAt) {
      const off = 0.8 + (k >> 1) * 0.12;
      const at = byAngle(c, YARD.gate + (k % 2 ? off : -off), r);
      if (at.x < 4 || at.y < 4 || at.x > SIZE - 4 || at.y > SIZE - 4) continue;
      let score = -off - (r - SHEPHERD.houseAt[0]) * 0.2;
      for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) {
        const i = tileAt(at.x + x, at.y + y);
        if (water[i] || river[i]) score -= 5;
        if (zone[i] !== Zone.Meadow) score -= 0.04;
      }
      if (!landBetween(w, { ...at } as Animal, c)) score -= 50;
      if (score > most) [most, best] = [score, at];
    }
  }
  const gate = byAngle(c, YARD.gate, SHEPHERD.gate);
  return { ...best, dir: Math.atan2(gate.y - best.y, gate.x - best.x) };
}

/** Phần về sói và nỗi lo, lúc mới dọn tới */
export const calmLife = (w: World) => ({ foe: 0, rested: 0, lamp: false, worry: 0, driven: 0, missing: [] as Shepherd['missing'], losses: [] as Shepherd['losses'], lost: 0, told: -99, befriended: false, grudge: temperOf(w), toldStance: (temperOf(w) < OMEN.wary ? 'gentle' : 'wary') as Shepherd['toldStance'], signs: [] as Shepherd['signs'], sign: null as Shepherd['sign'], hideUntil: 0, raided: -1, raids: 0, culledIn: -1, culled: 0 });

/** `body` là thân để đi lại, dùng chung cách bước và tránh vật cản với con vật, nhưng không nằm trong danh sách con vật. */
export function settleIn(w: World, f: Flock, body: Animal): Shepherd {
  const house = buildHouse(w, f);
  const s: Shepherd = { name: NAMES[w.seed % NAMES.length], house, body, task: 'sleep', inside: true, opened: false, load: 0, patch: null, van: { x: 0, y: 0, dir: house.dir }, driving: false, stuck: 0, since: w.tick, led: -1, mown: -1, tended: -1, loads: 0, ...calmLife(w) };
  Object.assign(body, doorOf(s), { heading: house.dir });
  Object.assign(s.van, garageOf(s));
  setTarget(body, State.Rest, body.x, body.y);
  tidy(w, s);
  return s;
}

/** Quanh nhà không có cây, hang thỏ hay cỏ cao. */
function tidy(w: World, s: Shepherd) {
  for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) {
    if (Math.hypot(x, y) > 4.3) continue;
    const i = tileAt(s.house.x + x, s.house.y + y);
    w.tree[i] = 0;
    w.litter[i] = 0;
    if (Math.hypot(x, y) < 2.4) w.grass[i] = 0;
    if (w.burrow[i]) w.burrowsDirty = true;
    w.burrow[i] = 0;
  }
}

/** Sáng nay cổng đã mở chưa? Người chăn cừu vướng việc gì thì muộn nhất tới lúc này đàn cũng tự ra. */
export const gateOpen = (w: World) => !w.shepherd || w.shepherd.opened || (daylight(dayOf(w.tick)) >= 1 && hourFraction(dayOf(w.tick)) < 0.6);

export function updateShepherd(w: World) {
  const { shepherd: s, flock: f } = w;
  if (!s || !f) return;
  const b = s.body;
  if (w.tick % TICKS_PER_DAY === 0) {
    tidy(w, s);
    s.worry = s.worry < 0.02 ? 0 : s.worry * SHEPHERD.calms;
    befriend(w, s);
    mellow(w, s);
  }
  if (w.tick % SHEPHERD.every === 0) {
    decide(w, s, f);
  }
  if (s.inside) return;
  if (s.task === 'mow' && s.patch && distance(b, s.patch) < SHEPHERD.swath + 1) mow(w, s);
  if (s.driving) return drive(w, s);
  if (arrived(b)) return face(w, s, f);
  const pace = s.task === 'fire' || s.task === 'chase' || (s.task === 'raid' && b.targetId > 0) ? SHEPHERD.pace.run : s.task === 'mow' && s.load > 0 ? SHEPHERD.pace.mow : s.task === 'lead' ? SHEPHERD.pace.lead : s.load > 0 ? SHEPHERD.pace.laden : SHEPHERD.pace.walk;
  move(w, b, pace);
}

/** Lái xe: có con vật trước mũi thì đi chậm lại, dồn nó sang bên; tới nơi hoặc kẹt lâu thì xuống xe. */
function drive(w: World, s: Shepherd) {
  const b = s.body;
  const from = { x: b.x, y: b.y };
  let pace = s.task === 'lead' ? SHEPHERD.pace.herd : s.task === 'fire' || s.task === 'chase' ? SHEPHERD.pace.drive * 1.2 : SHEPHERD.pace.drive;
  for (const a of w.animals) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const d = Math.hypot(dx, dy);
    if (d > VAN.r + 0.8 || a.intent === 'fly' || a.state === State.Hide) continue;
    const ahead = dx * Math.cos(b.heading) + dy * Math.sin(b.heading);
    const side = dy * Math.cos(b.heading) - dx * Math.sin(b.heading) || 0.01;
    if (ahead > 0 && Math.abs(side) < VAN.r) pace = Math.min(pace, 0.14);
    if (d > VAN.r + 0.35) continue;
    // Né sang hai bên hông xe chứ không bị đẩy tới trước.
    const x = a.x - Math.sin(b.heading) * Math.sign(side) * 0.13;
    const y = a.y + Math.cos(b.heading) * Math.sign(side) * 0.13;
    if (w.blocked[tileAt(x, y)] || bumps(w, a, x, y)) continue;
    a.x = x;
    a.y = y;
  }
  // Quay đầu xe xong mới tăng tốc, để xe không trượt ngang.
  const off = Math.cos(Math.atan2(b.ty - b.y, b.tx - b.x) - b.heading);
  move(w, b, pace * Math.max(0.3, off));
  s.stuck = distance(b, from) < 0.02 ? s.stuck + 1 : 0;
  Object.assign(s.van, { x: b.x, y: b.y, dir: b.heading });
  if (s.stuck > 25) getOut(w, s, { x: b.tx, y: b.ty });
}

/** Bước xuống ở phía gần chỗ sắp tới. */
function getOut(w: World, s: Shepherd, to: Spot) {
  const b = s.body;
  s.driving = false;
  s.stuck = 0;
  Object.assign(s.van, { x: b.x, y: b.y, dir: b.heading });
  const sides = [-1, 1, 2, 0].map((q) => byAngle(b, s.van.dir + (q * Math.PI) / 2, VAN.r + 0.3));
  const free = sides.filter((p) => !w.blocked[tileAt(p.x, p.y)] && !bumps(w, { ...b, x: s.van.x, y: s.van.y }, p.x, p.y));
  if (free.length) Object.assign(b, free.reduce((a, p) => (distance(p, to) < distance(a, to) ? p : a)));
  setTarget(b, State.Alert, b.x, b.y);
}

/** Muốn tới `to` thì đỗ xe ở đâu: ngoài cổng lán, bên hông nhà, hoặc cách bãi cỏ một quãng */
function parkingFor(w: World, s: Shepherd, f: Flock, to: Spot) {
  const home = foldOf(f);
  if (inYard(w, to, SHEPHERD.gate + 1)) {
    // Đỗ ở phía cổng gần nhà, để không cắt ngang lối cừu ra vào.
    const off = Math.atan2(s.house.y - home.y, s.house.x - home.x) - YARD.gate;
    return { spot: byAngle(home, YARD.gate + Math.sign(Math.sin(off)) * 0.75, SHEPHERD.gate + 1.8), stop: 0.6 };
  }
  if (distance(to, s.house) < HOUSE.r + 2) return { spot: garageOf(s), stop: 0.6 };
  return { spot: to, stop: s.task === 'mow' ? SHEPHERD.swath + 1 : 2.2 };
}

/** Đứng yên thì quay mặt về phía đàn cừu. */
function face(w: World, s: Shepherd, f: Flock) {
  const b = s.body;
  const outward = (s.task === 'guard' || s.task === 'light') && { x: b.x * 2 - foldOf(f).x, y: b.y * 2 - foldOf(f).y };
  const to = outward ? outward : s.task === 'tend' ? { x: foldOf(f).x + HAY.x, y: foldOf(f).y + HAY.y } : s.task === 'count' ? foldOf(f) : f;
  const off = Math.atan2(to.y - b.y, to.x - b.x) - b.heading;
  b.heading += Math.max(-0.15, Math.min(0.15, Math.atan2(Math.sin(off), Math.cos(off))));
  // Cừu chen tới sát thì nhường một bước.
  for (const a of w.animals) {
    if (a.species !== 'sheep' && a.species !== 'dog') continue;
    const d = distance(a, b);
    if (d < 0.55 && d > 0.01) return void move(w, Object.assign(b, { tx: b.x + ((b.x - a.x) / d) * 0.6, ty: b.y + ((b.y - a.y) / d) * 0.6 }), 0.05);
  }
}

function go(w: World, s: Shepherd, f: Flock, task: Shepherd['task'], to: Spot) {
  if (s.task !== task) s.since = w.tick;
  s.task = task;
  const b = s.body;
  const park = parkingFor(w, s, f, to);
  if (s.driving) {
    if (distance(b, park.spot) >= park.stop) return steer(w, b, f, park.spot);
    getOut(w, s, to);
  } else if (distance(b, to) > SHEPHERD.worthDriving * (task === 'chase' ? 2.5 : 1) && distance(b, s.van) < distance(b, to) && distance(s.van, park.spot) > park.stop + 2) {
    // Đường xa thì ra xe đã; xe đang đỗ sẵn gần nơi cần tới thì đi bộ nốt.
    if (distance(b, s.van) > VAN.r + 0.6) return steer(w, b, f, s.van);
    s.driving = true;
    Object.assign(b, { x: s.van.x, y: s.van.y, heading: s.van.dir });
    return steer(w, b, f, park.spot);
  }
  if (distance(b, to) < 0.45) return setTarget(b, State.Alert, b.x, b.y);
  steer(w, b, f, to);
}

function steer(w: World, b: Animal, f: Flock, to: Spot) {
  if (landBetween(w, b, to)) setTarget(b, State.Travel, to.x, to.y);
  else if (!followField(w, b, State.Travel, f.toFold.next)) setTarget(b, State.Travel, to.x, to.y);
}
const at = (s: Shepherd, to: Spot, near = 0.6) => distance(s.body, to) < near;

function decide(w: World, s: Shepherd, f: Flock) {
  const b = s.body;
  const now = dayOf(w.tick);
  const today = nightsOf(now);
  const hour = hourFraction(now);
  const season = seasonOf(now);
  const home = foldOf(f);
  // Sương dày hay điềm dữ thì cũng như mưa to: bỏ việc về nhà.
  const held = kept(w, s);
  const wet = held || w.weather.rain >= (s.task === 'shelter' ? 0.4 : 0.6);
  const up = hour > (season === 3 ? SHEPHERD.wakeWinter : SHEPHERD.wake) && hour < SHEPHERD.dusk;

  const night = hour >= SHEPHERD.dusk || hour < SHEPHERD.wake;
  // Tối nào trời không mưa to cũng thắp đèn ở cổng lán; vừa mất cừu thì thức canh luôn.
  // Hôm đàn ở lán cả ngày thì đi sớm, để kịp về nhà ngủ.
  const lampDue = !wet && !s.lamp && hour >= (f.out ? SHEPHERD.dusk : SHEPHERD.lampFrom) && hour < SHEPHERD.lampBy;
  const vigil = !wet && night && s.worry > SHEPHERD.anxious;
  // Mưa to thì đèn tắt; sáng ra thì tắt đèn.
  if (s.lamp && (held || w.weather.rain >= 0.75 || hour < SHEPHERD.lampFrom && daylight(now) > 0.5)) s.lamp = false;

  if (!wet || (!s.inside && !held)) {
    const foe = menace(w, s, f, daylight(now));
    if (foe) {
      if (s.inside) Object.assign(b, doorOf(s), { heading: s.house.dir });
      s.inside = false;
      return confront(w, s, f, foe);
    }
  }
  if (s.task === 'chase' && s.patch) {
    // Đuổi xong thì cắt nốt đám cỏ dở.
    return go(w, s, f, 'mow', s.patch);
  }

  if (s.inside) {
    s.task = held && up ? 'hide' : up || hour > SHEPHERD.dusk && hour < 0.9 ? 'indoors' : 'sleep';
    if (lampDue || vigil) {
      s.inside = false;
      Object.assign(b, doorOf(s), { heading: s.house.dir });
      return;
    }
    // Trong nhà cả ngày rồi thì thôi, trừ khi cừu đang ở ngoài đồng.
    if (!up || wet || (s.tended === today && !f.out)) return;
    s.inside = false;
    Object.assign(b, doorOf(s), { heading: s.house.dir });
  }
  if (!s.load && fleeFire(w, b)) {
    s.task = 'fire';
    return;
  }

  const hay = besideYardThing(w, { ...b, id: 2 }, HAY);
  // Đang gánh cỏ thì mang về lán đã, mưa cũng vậy.
  if (s.load > 0 && (s.task !== 'mow' || wet || full(w, s, home, hour))) {
    if (!inYard(w, b) || !at(s, hay)) return go(w, s, f, 'carry', hay);
    f.hay = Math.min(1, f.hay + s.load);
    s.load = 0;
    s.loads++;
    s.patch = null;
  }

  if ((!up && s.load === 0) || wet) {
    s.opened = false;
    s.patch = null;
    const gate = byAngle(home, YARD.gate - 0.42, SHEPHERD.gate);
    if (at(s, gate, 2) && !wet && night) {
      if (lampDue) s.lamp = true;
      reckon(w, s);
    }
    if (!wet && hour > 0.5 && hour < SHEPHERD.bed && w.animals.some((a) => a.species === 'sheep' && !inYard(w, a))) return go(w, s, f, 'count', gate);
    if (lampDue && !s.lamp) return go(w, s, f, 'light', gate);
    if (vigil) return go(w, s, f, 'guard', gate);
    if (!at(s, doorOf(s))) return go(w, s, f, held ? 'hide' : wet ? 'shelter' : 'home', doorOf(s));
    s.inside = true;
    s.task = 'indoors';
    return;
  }

  if (lampDue && !f.out) {
    const gate = byAngle(home, YARD.gate - 0.42, SHEPHERD.gate);
    if (!at(s, gate, 2)) return go(w, s, f, 'light', gate);
    s.lamp = true;
    reckon(w, s);
  }

  if (!s.opened) {
    const gate = byAngle(home, YARD.gate - 0.3, SHEPHERD.gate);
    if (!at(s, gate, 1.2)) return go(w, s, f, 'gate', gate);
    s.opened = true;
    s.since = w.tick;
    return;
  }
  // Chờ đàn ra khỏi cổng.
  if (!f.out && s.task === 'gate' && w.tick - s.since < 20) return;
  if (!f.out) {
    // Hôm nay đàn ở lán: xới cỏ khô, xem từng con rồi về nhà.
    if (s.tended !== today) {
      if (!at(s, hay)) return go(w, s, f, 'tend', hay);
      if (s.task !== 'tend') return go(w, s, f, 'tend', b);
      if (w.tick - s.since > SHEPHERD.tending) {
        s.tended = today;
        reckon(w, s);
      }
      return;
    }
    if (!at(s, doorOf(s))) return go(w, s, f, 'home', doorOf(s));
    s.inside = true;
    return;
  }

  if (raid(w, s, f, today, hour)) return;

  const pasture = { x: f.px, y: f.py };
  if (s.task === 'mow' && s.patch) {
    if (s.driving || distance(b, s.patch) > SHEPHERD.swath) go(w, s, f, 'mow', s.patch);
    return;
  }
  // Ngày cắt cỏ thì để chó trông đàn, ra thẳng đám cỏ cho kịp gánh về trước tối.
  if (s.mown !== today && s.led !== today && mowing(now) && hour < 0.5 && f.hay < (today % 2 ? SHEPHERD.ample : SHEPHERD.enough)) {
    s.patch = choosePatch(w, f, home);
    s.mown = today;
    if (s.patch) return go(w, s, f, 'mow', s.patch);
  }
  if (s.led !== today && s.mown !== today) {
    if (!at(s, pasture, 2)) return go(w, s, f, 'lead', pasture);
    s.led = today;
  }
  // Đứng trông đàn từ phía lán, đàn đi xa mới dời theo.
  const far = distance(home, f) || 1;
  const post = { x: f.x + ((home.x - f.x) / far) * SHEPHERD.beside, y: f.y + ((home.y - f.y) / far) * SHEPHERD.beside };
  if (distance(b, f) > SHEPHERD.beside + 2 && !inYard(w, post, YARD.rail + 0.6)) return go(w, s, f, 'watch', post);
  if (s.task !== 'watch') go(w, s, f, 'watch', inYard(w, post, YARD.rail + 0.6) ? pasture : post);
}

// ───────────── Sói ─────────────

/** Con sói đáng đuổi nhất mà người này thấy, hoặc biết nhờ chó sủa */
function menace(w: World, s: Shepherd, f: Flock, light: number): Animal | null {
  const b = s.body;
  const home = foldOf(f);
  if (w.tick < s.rested) return null;
  const near = (a: Animal) => Math.min(distance(a, f), distance(a, home));
  const bad = (a: Animal) => a.species === 'wolf' && a.state !== State.Rest && !repelled(w, a) && near(a) < leashOf(s) && minds(s, a.state === State.Hunt || a.state === State.Stalk, near(a));
  if (s.foe) {
    const old = w.animals.find((a) => a.id === s.foe);
    if (old && bad(old) && w.tick - s.since < SHEPHERD.chaseFor && landBetween(w, b, old)) return old;
    if (old && w.tick - s.since >= SHEPHERD.chaseFor) s.rested = w.tick + SHEPHERD.breather;
    s.foe = 0;
    if (w.tick < s.rested) return null;
  }
  let best: Animal | null = null;
  let score = Infinity;
  const sight = SHEPHERD.seesDark + (SHEPHERD.sees - SHEPHERD.seesDark) * light;
  for (const a of w.animals) {
    if (!bad(a)) continue;
    const d = distance(a, b);
    const seen = !s.inside && d < (lit(w, a) ? SHEPHERD.sees : sight);
    // Chó đang sủa con này, hoặc nó đã lao vào đàn.
    const heard = d < SHEPHERD.hears && (a.state === State.Hunt || w.animals.some((c) => c.species === 'dog' && c.state === State.Guard && c.targetId === a.id && distance(c, a) < FLOCK.bark * 2));
    if (!seen && !heard) continue;
    if (d + near(a) >= score || !landBetween(w, b, a)) continue;
    score = d + near(a);
    best = a;
  }
  if (!best) return null;
  // Đang ngủ thì chưa chắc đã tỉnh, đang dở tay cũng chưa chắc để ý ngay; mới mất cừu thì tinh hơn.
  const worried = s.worry > SHEPHERD.anxious;
  const busy = s.task === 'mow' || s.task === 'carry' || s.driving;
  const heeds = s.inside ? (worried ? SHEPHERD.wakesWorried : SHEPHERD.wakes) : busy ? SHEPHERD.busy : worried ? 1 : SHEPHERD.heeds;
  return w.rng.chance(heeds) ? best : null;
}

/** Chạy hoặc lái xe tới, vừa tới gần vừa hò hét. */
function confront(w: World, s: Shepherd, f: Flock, foe: Animal) {
  if (s.foe !== foe.id) s.since = w.tick;
  s.foe = foe.id;
  const nerve = foe.energy < HUNT.wolf.desperateBelow ? SHEPHERD.starvingNerve : 1;
  if (distance(s.body, foe) > SHEPHERD.shout || !w.rng.chance(SHEPHERD.scare * nerve)) {
    const { since } = s;
    go(w, s, f, 'chase', foe);
    s.since = since;
    return;
  }
  // Bầy còn đang rình thì rút cả; đã lao vào rồi thì chỉ những con ở gần chùn lại.
  const rushing = w.hunts.some((h) => h.leader === foe.leader && h.phase === 'chase');
  if (!rushing) w.hunts = w.hunts.filter((h) => h.leader !== foe.leader);
  const gone = scatter(w, f, foe, rushing ? 3 : 16, SHEPHERD.scaredFor);
  for (const a of gone) shift(a, -WARY.driven);
  s.foe = 0;
  s.driven++;
  resent(w, s, OMEN.perChase);
  s.task = 'chase';
  setTarget(s.body, State.Alert, s.body.x, s.body.y);
  const day = dayOf(w.tick);
  if (day - s.told < 8) return;
  s.told = day;
  record(w, 'life', gone.length > 1 ? `${s.name} hò hét, xua bầy ${gone.length} sói khỏi đàn cừu.` : `${s.name} xua một con sói khỏi đàn cừu.`, foe.id);
}

/** Lúc căm ghét: để chó trông đàn, vào tận nơi bầy sói nằm mà xua. Trả về true khi đang đi. */
export function raid(w: World, s: Shepherd, f: Flock, today: number, hour: number): boolean {
  const { far, every, until, scare, scaredFor, reach } = OMEN.raid;
  const b = s.body;
  const going = s.task === 'raid';
  b.targetId = -1;
  if (stanceOf(s) !== 'hateful' || s.load > 0 || hour > until || (!going && (s.raided >= 0 && today - s.raided < every || s.mown === today || hour > 0.45))) return false;
  let foe: Animal | null = null;
  for (const a of w.animals) {
    if (a.species !== 'wolf' || repelled(w, a) || distance(a, b) > Math.min(far, foe ? distance(foe, b) : far) || !landBetween(w, b, a)) continue;
    foe = a;
  }
  if (!foe) return false;
  if (!going) s.raids++;
  s.raided = today;
  s.patch = null;
  if (distance(b, foe) < SHEPHERD.shout * 2) b.targetId = foe.id;
  go(w, s, f, 'raid', foe);
  if (distance(b, foe) > SHEPHERD.shout || !w.rng.chance(scare)) return true;
  const { spares, chance, relief } = OMEN.cull;
  const year = Math.floor(dayOf(w.tick) / DAYS_PER_YEAR);
  const kills = s.culledIn !== year && w.animals.filter((a) => a.species === 'wolf').length > spares && w.rng.chance(chance);
  w.hunts = w.hunts.filter((h) => h.leader !== foe.leader);
  const gone = scatter(w, f, foe, reach, scaredFor);
  for (const a of gone) shift(a, -WARY.driven);
  s.driven++;
  s.task = 'watch';
  if (kills) {
    s.culledIn = year;
    s.culled++;
    w.justDied.set(foe.id, 'culled');
    record(w, 'life', `${s.name} giết con sói ${nameOf(w.kin.get(foe.id))} rồi lặng lẽ quay về.`, foe.id);
    resent(w, s, -relief);
  } else record(w, 'life', `${s.name} vào tận nơi bầy sói nằm, xua ${gone.length} con đi xa.`, foe.id);
  return true;
}

/** Con cừu này vừa bị bắt; người chăn cừu chỉ biết khi đếm lại đàn. */
export function grieve(w: World, sheep: Animal) {
  w.shepherd?.missing.push({ name: nameOf(w.kin.get(sheep.id)), x: sheep.x, y: sheep.y, day: dayOf(w.tick) });
}
const nameOf = (k: Kin | undefined) => k?.name ?? k?.given ?? 'một con cừu';

/** Đếm lại đàn: thiếu con nào thì nhớ con đó. */
function reckon(w: World, s: Shepherd) {
  const n = s.missing.length;
  if (!n) return;
  s.lost += n;
  s.losses = [...s.losses, ...s.missing].slice(-12);
  s.worry = Math.min(1, s.worry + SHEPHERD.grief * n);
  const names = s.missing.map((l) => l.name);
  record(w, 'life', `${s.name} đếm thiếu ${n} con cừu${n <= 3 ? `: ${names.join(', ')}` : ''}. ${w.weather.rain < 0.6 ? 'Mấy đêm tới người này sẽ thức canh lán.' : ''}`.trim());
  s.missing = [];
  resent(w, s, OMEN.perSheep * n);
}

/** Bãi này gần chỗ từng mất cừu tới mức nào */
export function badMemory(w: World, x: number, y: number) {
  let bad = 0;
  for (const l of w.shepherd?.losses ?? []) {
    const fresh = 1 - (dayOf(w.tick) - l.day) / SHEPHERD.remembers;
    if (fresh > 0 && Math.hypot(l.x - x, l.y - y) < 5) bad = Math.max(bad, fresh);
  }
  return bad * SHEPHERD.shuns;
}

/** Lần đầu có con hươu quen hẳn với người */
function befriend(w: World, s: Shepherd) {
  if (s.befriended) return;
  const deer = w.animals.find((a) => a.species === 'deer' && a.trust > 0.7);
  if (!deer) return;
  s.befriended = true;
  record(w, 'life', `Hươu ${nameOf(w.kin.get(deer.id))} đã quen ${s.name}, gặm cỏ ở gần mà không bỏ chạy.`, deer.id);
}

/** Mùa cắt cỏ: từ cuối xuân, khi cỏ đã cao lại, tới hết thu */
const mowing = (day: number) => day % DAYS_PER_YEAR >= SHEPHERD.mowFrom && seasonOf(day) < 3;

/** Đủ một gánh, hết cỏ, hoặc sắp tối thì về. */
function full(w: World, s: Shepherd, home: Spot, hour: number) {
  const back = (distance(s.body, home) * 1.15) / SHEPHERD.pace.laden / (TICKS_PER_DAY * SUN_DAYS);
  return s.load >= SHEPHERD.most || !s.patch || !ripest(w, s) || hour + back > SHEPHERD.late;
}

/** Đám cỏ cao gần lán, tiện đường từ cổng ra, không phải bãi cừu sắp ăn. */
function choosePatch(w: World, f: Flock, home: Spot): Spot | null {
  let best: Spot | null = null;
  let most = SHEPHERD.tall;
  const from = { ...home } as Animal;
  const gate = byAngle(home, YARD.gate, SHEPHERD.gate);
  for (let k = 0; k < 30; k++) {
    const to = byAngle(from, w.rng.range(0, Math.PI * 2), w.rng.range(SHEPHERD.patchAt[0], SHEPHERD.patchAt[1]));
    if (to.x < 4 || to.y < 4 || to.x > SIZE - 4 || to.y > SIZE - 4 || distance(to, { x: f.px, y: f.py }) < 3 || distance(to, w.shepherd!.house) < 6) continue;
    if (!landBetween(w, from, to)) continue;
    let sum = 0;
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) {
      const i = tileAt(to.x + x, to.y + y);
      sum += w.terrain.river[i] || w.tree[i] > 0.25 ? 0 : w.grass[i];
    }
    const score = sum / 25 - distance(to, gate) * 0.03;
    if (score > most) [most, best] = [score, to];
  }
  return best;
}

const cuttable = (w: World, i: number) => !w.blocked[i] && !w.terrain.river[i] && w.grass[i] > SHEPHERD.stub + 0.08;

/** Ô còn cỏ cao gần chỗ đứng nhất trong đám đang cắt */
function ripest(w: World, s: Shepherd): Spot | null {
  let best: Spot | null = null;
  let near = Infinity;
  const r = Math.ceil(SHEPHERD.swath);
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
    if (Math.hypot(x, y) > SHEPHERD.swath) continue;
    const i = tileAt(s.patch!.x + x, s.patch!.y + y);
    if (!cuttable(w, i)) continue;
    const to = { x: (i % SIZE) + 0.5, y: Math.floor(i / SIZE) + 0.5 };
    const d = distance(s.body, to);
    if (d < near) [near, best] = [d, to];
  }
  return best;
}

/** Mỗi nhát liềm cắt sát mấy ô quanh chân; phần cắt được bó lại thành gánh. */
function mow(w: World, s: Shepherd) {
  const b = s.body;
  for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
    const i = tileAt(b.x + x, b.y + y);
    const d = Math.hypot((i % SIZE) + 0.5 - b.x, Math.floor(i / SIZE) + 0.5 - b.y);
    if (d > SHEPHERD.reach || !cuttable(w, i) || s.load >= SHEPHERD.most) continue;
    const cut = Math.min(SHEPHERD.cut, w.grass[i] - SHEPHERD.stub);
    w.grass[i] -= cut;
    s.load += cut * SHEPHERD.hayPerGrass;
  }
  const next = ripest(w, s);
  if (next && (arrived(b) || !cuttable(w, tileAt(b.tx, b.ty)))) setTarget(b, State.Travel, next.x, next.y);
  if (!next) s.patch = null;
}

/** Chuyện của năm, ghi lúc giao mùa */
export function shepherdYear(w: World, day: number) {
  const { shepherd: s, flock: f } = w;
  if (!s || !f || day % 24 !== 18) return;
  const full = Math.round(f.hay * 100);
  if (s.loads) record(w, 'life', `${s.name} cắt được ${s.loads} gánh cỏ trong năm, lán có ${full}% cỏ khô để qua đông.`);
  s.loads = 0;
}
