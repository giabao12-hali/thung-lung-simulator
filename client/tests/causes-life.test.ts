import { describe, expect, it } from 'vitest';
import { spawn } from '../src/sim/animals';
import { headline } from '../src/sim/tell';
import { staged } from './staged';

describe('tìm đúng nguyên nhân chính trong tình huống dựng sẵn', () => {
  it('quá nhiều cáo', () => {
    // Cáo đông thì thỏ mải chạy trốn, có nơi chết đói nhiều hơn bị săn; nên thử ba thế giới, đúng ít nhất hai.
    const told = [102, 106, 107].map((seed) => staged(seed, 'forest', 'rabbit', 48, 12, (w, k) => {
      if (k) return;
      const prey = w.animals.filter((a) => a.species === 'rabbit');
      for (let n = 0; n < 30; n++) {
        const near = prey[(n * 2) % prey.length];
        spawn(w, 'fox', near.x, near.y, 8).female = n % 2 === 0;
      }
    }));
    const right = told.filter((t) => t.causes[0].death === 'hunted' && t.causes[0].by === 'fox');
    expect(right.length).toBeGreaterThanOrEqual(2);
    const x = right[0];
    expect(x.causes[0]).toMatchObject({ kind: 'died', death: 'hunted', by: 'fox' });
    expect(x.causes[0].roots[0]).toMatchObject({ kind: 'huntersMore', species: 'fox' });
    expect(headline(x, 'forest')).toBe('Chủ yếu vì bị cáo săn, do cáo đông lên.');
  });

  it('mùa đông dài', () => {
    const x = staged(43, 'forest', 'deer', 66, 16, (w) => (w.weather.temp = Math.min(w.weather.temp, -9)));
    expect(x.causes[0]).toMatchObject({ kind: 'died', death: 'hunger' });
    expect(x.causes[0].roots[0].kind).toBe('cold');
  });
});
