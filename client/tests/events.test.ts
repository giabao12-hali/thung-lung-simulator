import { describe, expect, it } from 'vitest';
import { DAYS_PER_YEAR } from '../src/sim/config';
import { findEvents } from '../src/sim/events';
import type { Row } from '../src/sim/ledger';
import { ALL_SPECIES, type Sample, type Species } from '../src/sim/types';

/** Dựng lịch sử giả: số con của vài loài theo ngày */
const past = (days: number, of: Partial<Record<Species, (d: number) => number>>): Sample[] =>
  Array.from({ length: days }, (_, k) => ({ day: k + 1, counts: Object.fromEntries(ALL_SPECIES.map((s) => [s, Math.round(of[s]?.(k + 1) ?? 0)])) as Sample['counts'], grass: 1, trees: 1 }));
const kinds = (h: Sample[], s: Species = 'rabbit') => findEvents(h, [], [s]).map((e) => e.kind);
const wave = (d: number) => 100 + 45 * Math.sin((d / DAYS_PER_YEAR) * Math.PI * 2);

describe('phát hiện sự kiện', () => {
  it('nhịp lên xuống theo mùa không phải là sự kiện', () => {
    expect(kinds(past(DAYS_PER_YEAR * 6, { rabbit: wave }))).toEqual([]);
  });

  it('đàn nhỏ lên xuống vài con không phải là sự kiện', () => {
    expect(kinds(past(DAYS_PER_YEAR * 4, { wolf: (d) => 4 + (d % 5) }), 'wolf')).toEqual([]);
  });

  it('sụt mạnh rồi hồi lại', () => {
    const h = past(DAYS_PER_YEAR * 5, { rabbit: (d) => (d < 60 ? 100 : d < 90 ? 20 : 95) });
    const [fall, rise, ...rest] = findEvents(h, [], ['rabbit']);
    expect(fall).toMatchObject({ kind: 'crash', before: 100, after: 20 });
    expect(rise).toMatchObject({ kind: 'recover', before: 20, after: 95, to: 90 });
    expect(rest).toEqual([]);
  });

  it('bùng nổ, và chỉ báo một lần', () => {
    const h = past(DAYS_PER_YEAR * 4, { rabbit: (d) => (d < 40 ? 30 : Math.min(120, 30 + (d - 40) * 4)) });
    expect(findEvents(h, [], ['rabbit'])).toMatchObject([{ kind: 'boom' }]);
  });

  it('sụt tới mất hẳn chỉ là một chuyện, rồi trở lại', () => {
    const h = past(100, { rabbit: (d) => (d < 40 ? 50 : d < 60 ? Math.max(0, 50 - (d - 39) * 4) : d < 80 ? 0 : 10) });
    expect(findEvents(h, [], ['rabbit'])).toMatchObject([{ kind: 'extinct', before: 50, after: 0 }, { kind: 'return', after: 10, to: 80 }]);
  });

  it('quá nhiều thú săn so với con mồi', () => {
    const tally = { from: 0, to: 0, born: 0, came: 0, called: 0, died: { hunted: 5 }, by: { fox: 5 } };
    const rows = [{ from: 0, to: 1, species: { rabbit: tally }, climate: {} }] as unknown as Row[];
    const h = past(80, { rabbit: () => 100, fox: (d) => (d < 40 ? 10 : 40) });
    const [e] = findEvents(h, rows, ['rabbit', 'fox']).filter((e) => e.kind === 'imbalance');
    expect(e).toMatchObject({ species: 'fox', prey: 'rabbit', before: 10, after: 2.5 });
  });
});
