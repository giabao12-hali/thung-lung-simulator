import { DAYS_PER_SEASON, DAYS_PER_YEAR } from './config';
import type { Row } from './ledger';
import type { Sample, Species } from './types';

export interface WorldEvent {
  kind: 'crash' | 'boom' | 'extinct' | 'return' | 'recover' | 'imbalance';
  species: Species;
  /** Khoảng ngày để tra sổ */
  from: number;
  to: number;
  /** Số con ở đầu và cuối khoảng; với 'imbalance' là số con mồi trên mỗi thú săn: mức thường thấy và lúc đó */
  before: number;
  after: number;
  /** Con mồi chính, chỉ có ở 'imbalance' */
  prey?: Species;
}

/** Đàn nhỏ hơn mức này thì lên xuống vài con là chuyện thường */
const FEW = 6;
const EVENT = {
  /** So với cùng ngày năm trước: còn dưới mức này là sụt giảm, trên mức kia là bùng nổ */
  crash: 0.55,
  boom: 1.8,
  /** Mất chừng này trong một mùa thì báo ngay, không cần chờ so với năm trước */
  shock: 0.5,
  shockFrom: 12,
  /** …nhưng phải thấp hơn hẳn cùng ngày năm trước, không thì chỉ là mùa đông như mọi năm */
  shockYear: 0.75,
  shockBlind: 0.35,
  /** Trở lại chừng này so với trước khi sụt là phục hồi */
  recover: 0.8,
  /** Con mồi trên mỗi thú săn chỉ còn chừng này so với thường ngày */
  imbalance: 0.35,
};

function ofSpecies(history: Sample[], species: Species): WorldEvent[] {
  const out: WorldEvent[] = [];
  const n = (i: number) => history[i].counts[species];
  /** Lúc đông nhất trong một năm vừa qua, tính từ `since` */
  const peak = (i: number, since: number) => {
    let best = i;
    for (let k = i; k >= Math.max(since, i - DAYS_PER_YEAR); k--) if (n(k) > n(best)) best = k;
    return best;
  };
  let going: WorldEvent | null = null;
  let since = 0;
  /** Lúc loài này có mặt lần gần nhất; khác `since` ở chỗ phục hồi không tính lại từ đầu */
  let back = 0;
  for (let i = 1; i < history.length; i++) {
    const now = n(i);
    const { day } = history[i];
    if (now === 0) {
      if (n(i - 1) === 0) continue;
      const top = peak(i - 1, since);
      // Sụt giảm rồi mất hẳn thì chỉ là một chuyện.
      if (going?.kind === 'crash') out.splice(out.indexOf(going), 1);
      out.push({ kind: 'extinct', species, from: going?.kind === 'crash' ? going.from : history[top].day, to: day, before: going?.kind === 'crash' ? going.before : n(top), after: 0 });
      going = null;
      continue;
    }
    if (n(i - 1) === 0) {
      out.push({ kind: 'return', species, from: history[i - 1].day, to: day, before: 0, after: now });
      since = back = i;
      continue;
    }
    // Không so với quãng trước khi loài này trở lại.
    const year = i - DAYS_PER_YEAR >= since ? n(i - DAYS_PER_YEAR) : null;
    if (going?.kind === 'crash') {
      if (now >= going.before * EVENT.recover) {
        out.push({ kind: 'recover', species, from: going.to, to: day, before: going.after, after: now });
        going = null;
        // Mới hồi lại thì năm trước là lúc đang thấp, so vào sẽ ra "bùng nổ" giả.
        since = i;
      } else if (now < going.after && day - going.from <= DAYS_PER_YEAR * 1.5) {
        going.after = now;
        going.to = day;
      } else if (year !== null && day - going.to > DAYS_PER_YEAR * 2 && now >= year * 0.9) going = null;
      continue;
    }
    if (going?.kind === 'boom') {
      if (now > going.after && day - going.from <= DAYS_PER_YEAR * 1.5) {
        going.after = now;
        going.to = day;
      }
      if (year !== null && now < year * 1.2) going = null;
    }
    const season = i - DAYS_PER_SEASON >= since ? n(i - DAYS_PER_SEASON) : 0;
    const lastYear = i - DAYS_PER_YEAR >= back ? n(i - DAYS_PER_YEAR) : null;
    // Chưa có năm trước để so thì phải mất nhiều hơn nữa mới tính.
    const shocked = lastYear === null ? now <= season * EVENT.shockBlind : now <= season * EVENT.shock && now <= lastYear * EVENT.shockYear;
    const fell = year !== null && now <= year * EVENT.crash && year - now >= FEW;
    if (fell || (season >= EVENT.shockFrom && shocked)) {
      const top = peak(i, since);
      out.push((going = { kind: 'crash', species, from: history[top].day, to: day, before: n(top), after: now }));
    } else if (!going && year !== null && year >= FEW && now >= year * EVENT.boom) {
      out.push((going = { kind: 'boom', species, from: history[i - DAYS_PER_YEAR].day, to: day, before: year, after: now }));
    }
  }
  return out;
}

/** Con mồi mà loài này bắt nhiều nhất, tính trên cả sổ */
export function mainPrey(rows: Row[], hunter: Species): Species | null {
  const caught = new Map<Species, number>();
  for (const r of rows) for (const [s, t] of Object.entries(r.species)) if (t.by[hunter]) caught.set(s as Species, (caught.get(s as Species) ?? 0) + t.by[hunter]);
  return [...caught].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

function tooManyHunters(history: Sample[], hunter: Species, prey: Species): WorldEvent[] {
  const out: WorldEvent[] = [];
  const ratios: number[] = [];
  let going: WorldEvent | null = null;
  let low = 0;
  for (const { day, counts } of history) {
    if (!counts[hunter]) {
      going = null;
      low = 0;
      continue;
    }
    const ratio = counts[prey] / counts[hunter];
    if (ratios.length >= DAYS_PER_YEAR) {
      const usual = [...ratios].sort((a, b) => a - b)[ratios.length >> 1];
      if (going) {
        if (ratio > usual * 0.7) going = null;
        else if (day - going.from <= DAYS_PER_YEAR) {
          going.to = day;
          going.after = Math.min(going.after, ratio);
        }
      } else if (counts[hunter] >= FEW - 1 && ratio < usual * EVENT.imbalance) {
        // Phải kéo dài cả mùa mới tính.
        if (++low >= DAYS_PER_SEASON) out.push((going = { kind: 'imbalance', species: hunter, prey, from: day - DAYS_PER_SEASON, to: day, before: usual, after: ratio }));
      } else low = 0;
    }
    if (going) low = 0;
    // Mức "thường ngày" lấy theo ba năm gần nhất.
    ratios.push(ratio);
    if (ratios.length > DAYS_PER_YEAR * 3) ratios.shift();
  }
  return out;
}

/** Những chuyện đáng chú ý, cũ trước mới sau. So với cùng ngày năm trước, nên nhịp tăng mùa xuân, giảm mùa đông không bị tính. */
export function findEvents(history: Sample[], rows: Row[], species: Species[]): WorldEvent[] {
  const out = species.flatMap((s) => ofSpecies(history, s));
  for (const h of species) {
    const prey = mainPrey(rows, h);
    if (prey) out.push(...tooManyHunters(history, h, prey));
  }
  return out.sort((a, b) => a.to - b.to || a.from - b.from);
}
