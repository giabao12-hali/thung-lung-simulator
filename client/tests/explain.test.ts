import { describe, expect, it } from 'vitest';
import type { WorldEvent } from '../src/sim/events';
import { explain } from '../src/sim/explain';
import type { Row, Tally } from '../src/sim/ledger';
import { headline, noRoot, tellCause, tellRoot } from '../src/sim/tell';

/** Sổ giả: mỗi ngày một trang, 100 thỏ, `of` sửa từng ngày */
function book(days: number, of: (d: number, t: Tally, r: Row) => void): Row[] {
  return Array.from({ length: days }, (_, d) => {
    const t: Tally = { from: 100, to: 100, born: 2, came: 0, called: 0, died: { hunger: 1, age: 1 }, by: {} };
    const climate = { temp: 10, low: 5, high: 15, rain: 0.1, snow: 0, drought: 0, storm: 0, soil: 0.5, ice: 0, burnt: 0, grass: 0.6, trees: 0.1 };
    const row: Row = { from: d, to: d + 1, species: { rabbit: t }, climate };
    of(d, t, row);
    return row;
  });
}
const event = (more: Partial<WorldEvent>): WorldEvent => ({ kind: 'crash', species: 'rabbit', from: 48, to: 60, before: 100, after: 40, ...more });
const during = (d: number) => d >= 48 && d < 60;

describe('xếp hạng nguyên nhân', () => {
  it('phần góp xếp theo mức vượt thường lệ, không theo số con chết', () => {
    // Đói nhiều nhất nhưng ngày nào cũng vậy; bị săn mới là chuyện lạ.
    const rows = book(96, (d, t) => {
      t.died = { hunger: 6 };
      if (during(d)) t.died = { hunger: 6, hunted: 5 };
      if (during(d)) t.by = { fox: 5 };
    });
    const x = explain(event({}), [], rows)!;
    expect(x.compared).toBe(true);
    expect(x.causes[0]).toMatchObject({ death: 'hunted', by: 'fox', count: 60, usual: 0 });
    expect(x.causes[0].share).toBeCloseTo(1);
  });

  it('phần góp cộng lại không quá 100% và câu chữ chỉ dùng số trong bằng chứng', () => {
    const rows = book(96, (d, t, r) => {
      if (!during(d)) return;
      t.died = { hunger: 8, thirst: 3 };
      t.born = 0;
      r.climate.drought = 1;
    });
    const x = explain(event({}), [], rows)!;
    expect(x.causes.reduce((n, c) => n + c.share, 0)).toBeLessThanOrEqual(1.0001);
    expect(x.causes.map((c) => c.death ?? c.kind)).toEqual(['hunger', 'thirst', 'fewBirths']);
    expect(tellCause(x.causes[0], 'forest')).toBe('Chết đói: 96 con, thường lệ khoảng 12');
    expect(tellRoot(x.causes[0].roots[0], 'forest', 12)).toBe('Hạn hán 12 ngày trong 12 ngày, cùng mùa lúc khác 0 ngày');
  });

  it('lệch chút ít thì không nêu thành lý do', () => {
    const rows = book(96, (d, t, r) => {
      if (!during(d)) return;
      t.died = { hunger: 8 };
      r.climate.temp = 8.4;
    });
    const x = explain(event({}), [], rows)!;
    expect(x.causes[0].roots[0]).toMatchObject({ kind: 'cold', now: expect.closeTo(8.4), usual: 10 });
    expect(headline(x, 'forest')).toBe('Chủ yếu vì chết đói.');
  });

  it('sinh ít đi thì vẫn nói rõ con vật chết vì đâu', () => {
    const x = explain(event({}), [], book(96, (d, t) => during(d) && (t.born = 0)))!;
    expect(headline(x, 'forest')).toMatch(/^Chủ yếu vì sinh ít đi, không bù được số /);
  });

  it('không có gì lạ thì nói là chưa rõ', () => {
    const rows = book(96, (d, t) => during(d) && (t.died = { hunger: 8 }));
    const [c] = explain(event({}), [], rows)!.causes;
    expect(c.roots).toEqual([]);
    expect(noRoot(c, 'forest')).toMatch(/chưa rõ/);
  });

  it('năm đầu chưa có gì để so thì xếp theo số đếm', () => {
    const rows = book(12, (_, t) => (t.died = { hunger: 5, age: 1 }));
    const x = explain(event({ from: 0, to: 12 }), [], rows)!;
    expect(x.compared).toBe(false);
    expect(x.causes[0]).toMatchObject({ death: 'hunger', count: 60, usual: null });
  });

  it('sự kiện trước khi có sổ thì không giải thích', () => {
    const rows = book(96, () => {}).slice(80);
    expect(explain(event({}), [], rows)).toBeNull();
    expect(explain(event({}), [], [])).toBeNull();
  });

  it('trở lại: phân biệt di cư với đàn người chơi gọi', () => {
    const rows = book(60, (d, t) => {
      Object.assign(t, { from: 0, to: 0, born: 0, died: {} });
      if (d === 50) Object.assign(t, { called: 4, to: 4 });
    });
    const x = explain(event({ kind: 'return', from: 50, to: 51, before: 0, after: 4 }), [], rows)!;
    expect(x.causes).toMatchObject([{ kind: 'called', count: 4, share: 1 }]);
    expect(headline(x, 'forest')).toBe('Chủ yếu vì bạn gọi đàn tới.');
  });
});
