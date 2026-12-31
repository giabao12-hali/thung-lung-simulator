import { distance, openWay, setTarget } from './body';
import { SETTLER, OMEN, SIZE, WARY } from './config';
import { stanceOf } from './omens';
import { tileAt } from './terrain';
import { State, type Animal, type World } from './types';

/**
 * Thú hoang và con người: lúc đầu thấy người thì tránh từ xa. Con nào hay gặp mà không bị làm hại thì quen dần,
 * con bị xua đuổi thì sợ hơn; lâu không gặp thì trở lại như cũ. Con non học một phần từ mẹ.
 * Sói và cáo còn ngại ánh đèn canh ở lán, nhưng đèn thắp mãi mà không thấy người thì chúng cũng quen.
 */

const shyOf = (a: Animal) => WARY.flight[a.species] ?? 0;
export const isWary = (a: Animal) => shyOf(a) > 0;
const foldOf = (w: World) => ({ x: (w.flock!.fold % SIZE) + 0.5, y: Math.floor(w.flock!.fold / SIZE) + 0.5 });

/** Người của bản đồ này, dù làm nghề gì */
const personOf = (w: World) => w.shepherd ?? w.settler;
/** Người đang ở ngoài trời và ở gần đây hơn `r` */
export function personNear(w: World, at: { x: number; y: number }, r: number) {
  const p = personOf(w);
  return p && !p.inside && distance(p.body, at) < r ? p.body : null;
}

/** Đang chạy, đang lái xe, đang la hét hay đang đốn cây thì con vật nào cũng ngại hơn */
const loud = (w: World) =>
  w.settler ? w.settler.task === 'fell' && w.settler.body.state === State.Alert : w.shepherd!.driving || w.shepherd!.task === 'chase' || w.shepherd!.task === 'raid' || w.shepherd!.task === 'fire';

/** 1 = chưa quen chút nào; nhỏ dần khi đã quen, lớn hơn 1 khi từng bị xua đuổi */
export const nerves = (a: Animal) => (a.trust > 0 ? 1 - a.trust * WARY.calmed : 1 - a.trust * WARY.spooked);

/** Chỗ này có đang được đèn canh soi tới không */
export const lit = (w: World, at: { x: number; y: number }) => !!w.shepherd?.lamp && distance(at, foldOf(w)) < WARY.lamp;

/** Đèn và người ở gần con mồi làm con sói này chùn lại tới đâu, tính vào điểm chọn mồi */
export function deterred(w: World, wolf: Animal, prey: { x: number; y: number }) {
  const s = w.shepherd;
  if (!s) return 0;
  const person = !s.inside && distance(s.body, prey) < WARY.flight.wolf! ? 1 : 0;
  return Math.max(person, lit(w, prey) ? 1 : 0) * WARY.deter * nerves(wolf);
}

export function shift(a: Animal, by: number) {
  a.trust = Math.min(WARY.most[a.species] ?? 0, Math.max(-1, a.trust + by));
}

/** Gọi mỗi `ticks` tick: con nào đang thấy người, hoặc thấy đèn, thì quen thêm hay sợ thêm một chút. */
export function getUsed(w: World, ticks: number) {
  const s = personOf(w);
  const lamp = !!w.shepherd?.lamp;
  if (!s || (s.inside && !lamp)) return;
  const noisy = loud(w);
  const fold = lamp ? foldOf(w) : null;
  const mood = w.shepherd ? OMEN.gain[stanceOf(w.shepherd)] : 1;
  for (const a of w.animals) {
    if (!isWary(a)) continue;
    const pace = (WARY.learns[a.species] ?? 1) * mood;
    const d = s.inside ? Infinity : distance(a, s.body);
    if (noisy && d < WARY.startle) shift(a, -WARY.scare * ticks);
    else if (!noisy && d < WARY.sees) shift(a, WARY.gain * pace * ticks);
    else if (fold && (a.species === 'wolf' || a.species === 'fox') && distance(a, fold) < WARY.lamp + 4) shift(a, WARY.gain * pace * 0.5 * ticks);
  }
}

/** Mỗi nhịp: lâu không gặp thì quên dần, cả quen lẫn sợ. */
export function fadeTrust(w: World) {
  for (const a of w.animals) if (a.trust) a.trust = Math.abs(a.trust) < 0.01 ? 0 : a.trust * WARY.memory;
}

/** Người đang ở quá gần thì tránh ra. */
export function shyAway(w: World, a: Animal): boolean {
  const s = personOf(w);
  if (!s || !isWary(a)) return false;
  // Con lả thì không chạy khỏi kiểm lâm đang tới cứu, lại gần rồi thì nằm yên chờ.
  if (w.settler?.kind === 'ranger' && w.settler.patient === a.id) {
    if (s.inside || distance(a, s.body) > SETTLER.care.sees) return false;
    setTarget(a, State.Rest, a.x, a.y);
    return true;
  }
  const bold = nerves(a) * (a.energy < WARY.hungry ? 0.5 : 1);
  const reach = shyOf(a) * bold * (!s.inside && loud(w) ? WARY.louder : 1);
  let from: { x: number; y: number } | null = null;
  let near = Infinity;
  if (!s.inside && distance(a, s.body) < reach) [from, near] = [s.body, distance(a, s.body)];
  // Thú săn không la cà trong vùng sáng của đèn.
  if (!from && w.shepherd?.lamp && (a.species === 'wolf' || a.species === 'fox') && distance(a, foldOf(w)) < WARY.lamp * bold) [from, near] = [foldOf(w), Infinity];
  if (!from) return false;
  if (a.species === 'rabbit' && w.burrow[tileAt(a.x, a.y)]) {
    setTarget(a, State.Hide, a.x, a.y, 'shy');
    return true;
  }
  const to = openWay(w, a, Math.atan2(a.y - from.y, a.x - from.x), a.species === 'heron' ? WARY.step * 2 : WARY.step);
  // Không còn lối tránh thì cứ làm việc của mình.
  if (distance(to, from) <= distance(a, from)) return false;
  // Diệc thì bay hẳn sang chỗ khác.
  setTarget(a, a.species === 'heron' || near < reach * 0.45 ? State.Flee : State.Wander, to.x, to.y, 'shy');
  return true;
}
