import { distance } from './body';
import { dayOf } from './calendar';
import { record } from './chronicle';
import { OMEN, SETTLER, SHEPHERD, SIZE, TICKS_PER_DAY } from './config';
import { powerOf, type Power } from './powerlist';
import type { Aim } from './powers';
import { Rng } from './rng';
import type { Settler, Shepherd, Species, Stance, World } from './types';

/**
 * Thái độ của người chăn cừu với sói, từ hiền hòa tới căm ghét, và cách người này hiểu những phép của người chơi.
 * Người chơi không ra lệnh được: chỉ gửi điềm báo, và một điềm lặp đi lặp lại thì mất thiêng.
 */

export const stanceOf = (s: Shepherd): Stance => (s.grudge >= OMEN.hateful ? 'hateful' : s.grudge >= OMEN.wary ? 'wary' : 'gentle');

/** Có người vốn hiền, có người nóng tính */
export const temperOf = (w: { seed: number }) => OMEN.temper[0] + (OMEN.temper[1] - OMEN.temper[0]) * new Rng(w.seed ^ 0x0e57).next();

const CHANGES: Record<Stance, string> = {
  gentle: 'không còn giận bầy sói nữa. Sói đi ngang thì cứ để chúng đi.',
  wary: 'bắt đầu dè chừng bầy sói.',
  hateful: 'căm ghét bầy sói, sẽ vào tận nơi chúng nằm mà xua.',
};
const COOLED = 'nguôi giận bầy sói, thôi không đi tìm chúng nữa.';

/** Giận thêm (hoặc nguôi đi, khi `by` âm); đổi hẳn thái độ thì biên niên sử ghi lại. */
export function resent(w: World, s: Shepherd, by: number) {
  const before = stanceOf(s);
  s.grudge = Math.min(1, Math.max(0, s.grudge + by));
  const now = stanceOf(s);
  // Lơ lửng quanh ngưỡng thì không kể đi kể lại.
  if (now === before || now === s.toldStance) return;
  record(w, 'life', `${s.name} ${before === 'hateful' && now === 'wary' ? COOLED : CHANGES[now]}`);
  s.toldStance = now;
}

/** Mỗi nhịp: thời gian kéo lòng người về mức thường. */
export const mellow = (w: World, s: Shepherd) => resent(w, s, (temperOf(w) - s.grudge) * OMEN.fades);

/** Chỗ này có đang chìm trong sương mà người chơi gọi xuống không */
export const misty = (w: World, at: { x: number; y: number }) => w.miracles.some((m) => m.kind === 'mist' && distance(at, m) < m.r);

/** Người này có đang phải ở trong nhà vì sương hay vì điềm dữ không */
export const kept = (w: World, p: { hideUntil: number; body: { x: number; y: number }; house: { x: number; y: number } }) =>
  w.tick < p.hideUntil || (w.miracles.length > 0 && (misty(w, p.body) || misty(w, p.house)));

/** Phép vừa dùng ở `aim`: người chăn cừu có thấy không, và hiểu ra sao? */
export function heed(w: World, power: Power, aim: Aim, touched?: Species) {
  if (w.settler) return ponder(w, w.settler, power, aim);
  const { shepherd: s, flock: f } = w;
  if (!s || !f) return;
  const fold = { x: (f.fold % SIZE) + 0.5, y: Math.floor(f.fold / SIZE) + 0.5 };
  const near = (r: number, ...spots: { x: number; y: number }[]) => spots.some((p) => distance(p, aim) < r);
  const seen = near(OMEN.sees, s.body, s.house, fold);
  const day = dayOf(w.tick);
  const again = s.signs.filter((e) => e.power === power && day - e.day < OMEN.remembers).length;
  const force = OMEN.wears ** again;
  let calm = 0;
  let text = '';
  if (power === 'sow' && near(OMEN.pasture, s.body, fold, { x: f.px, y: f.py })) {
    [calm, text] = [OMEN.calms.sow, 'thấy bãi cỏ lên xanh chỉ sau một đêm, lòng nhẹ hẳn'];
  } else if (power === 'rain' && near(OMEN.pasture, s.body, fold, { x: f.px, y: f.py })) {
    const thirsty = w.weather.heat > 0.3 || w.weather.soil < 0.3;
    [calm, text] = thirsty ? [OMEN.calms.rain, 'đón cơn mưa giữa ngày khô hạn, bớt cau có'] : [OMEN.calms.rain * 0.3, 'nhìn cơn mưa rơi riêng trên bãi cỏ, lấy làm lạ'];
  } else if (power === 'heal' && seen && touched === 'wolf') {
    [calm, text] = [OMEN.calms.wolf, 'thấy con sói yếu gượng đứng dậy, không nỡ ghét nó nữa'];
  } else if (power === 'heal' && seen && (touched === 'sheep' || touched === 'dog')) {
    [calm, text] = [OMEN.calms.heal, `thấy con ${touched === 'sheep' ? 'cừu' : 'chó'} ốm khỏe lại, thầm cảm ơn núi rừng`];
  } else if (power === 'ward' && near(OMEN.pasture, fold, { x: f.px, y: f.py })) {
    [calm, text] = [OMEN.calms.ward, 'thấy vòng sáng che cho đàn cừu, yên tâm hơn'];
    s.worry *= 1 - 0.7 * force;
  } else if (power === 'mist' && near(powerOf('mist').radius, s.body, s.house)) {
    [calm, text] = [OMEN.calms.mist, 'thấy sương xuống dày, ở yên trong nhà'];
  } else if ((power === 'bolt' || power === 'meteor') && seen) {
    const days = power === 'meteor' ? OMEN.hides * 2 : OMEN.hides;
    s.hideUntil = Math.max(s.hideUntil, w.tick + Math.round(days * force * TICKS_PER_DAY));
    // Đang nuôi giận thì cho là trời quở trách; không thì chỉ sợ.
    calm = s.grudge > OMEN.wary ? OMEN.calms.dread : 0;
    text = calm ? 'cho là núi rừng quở trách, trốn trong nhà nghĩ lại' : 'sợ điềm dữ, trốn trong nhà';
  } else if (power === 'call' && aim.species === 'wolf' && seen) {
    [calm, text] = [-OMEN.calms.dread, 'thấy bầy sói mới kéo tới, giận lắm'];
  }
  if (!text) return;
  s.signs = [...s.signs, { power, day }].slice(-12);
  const dull = again >= OMEN.dull;
  s.sign = { text: dull ? 'lại thấy điềm quen, chỉ nhún vai' : text, day };
  record(w, 'life', `${s.name} ${s.sign.text}.`);
  resent(w, s, -calm * force);
}

/** Ba người còn lại: thấy điềm lạ ở chỗ mình làm thì coi chỗ đó là thiêng, một năm không đụng tới. */
function ponder(w: World, s: Settler, power: Power, aim: Aim) {
  const day = dayOf(w.tick);
  const again = s.signs.filter((e) => e.power === power && day - e.day < OMEN.remembers).length;
  const by = (r: number) => distance(s.body, aim) < r || distance(s.house, aim) < r;
  const { radius } = powerOf(power);
  let text = '';
  if (power === 'mist' && by(radius)) text = 'thấy sương xuống dày, ở yên trong nhà';
  if (power === 'ward' || power === 'bolt' || power === 'meteor') {
    const spots = [s.patch, s.goal, s.afloat ? s.body : null, s.task === 'fell' ? s.body : null];
    const struck = spots.some((p) => p && distance(p, aim) < radius + SETTLER.sacredBy);
    if (struck) {
      s.taboo.push({ x: aim.x, y: aim.y, r: radius + SETTLER.sacredBy, until: w.tick + SETTLER.sacredFor * TICKS_PER_DAY });
      text = { woodcutter: 'cho rằng khoảnh rừng này là chốn thiêng, thôi không chặt ở đó nữa', fisher: 'cho rằng khúc hồ này có thần nước, thôi không thả lưới ở đó nữa', ranger: 'thấy điềm lạ, tránh lối đó khi đi tuần' }[s.kind];
    }
    if (power !== 'ward' && by(OMEN.sees)) {
      s.hideUntil = Math.max(s.hideUntil, w.tick + Math.round((power === 'meteor' ? OMEN.hides * 2 : OMEN.hides) * OMEN.wears ** again * TICKS_PER_DAY));
      text ||= 'sợ điềm dữ, trốn trong nhà';
    }
  }
  if (!text) return;
  s.signs = [...s.signs, { power, day }].slice(-12);
  s.sign = { text, day };
  record(w, 'life', `${s.name} ${text}.`);
}

/** Sói đáng lo tới mức phải đuổi, theo thái độ lúc này: khi hiền thì sói chỉ đi ngang được để yên. */
export const minds = (s: Shepherd, hunting: boolean, far: number) => stanceOf(s) !== 'gentle' || hunting || far < OMEN.tooClose;
export const leashOf = (s: Shepherd) => SHEPHERD.leash + (stanceOf(s) === 'hateful' ? OMEN.reach : 0);
