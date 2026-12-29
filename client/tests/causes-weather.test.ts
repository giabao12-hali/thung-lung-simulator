import { describe, expect, it } from 'vitest';
import { TICKS_PER_DAY } from '../src/sim/config';
import { forceFire } from '../src/sim/fire';
import { headline } from '../src/sim/tell';
import { setWeather } from '../src/sim/weather';
import { daily, staged } from './staged';

describe('tìm đúng nguyên nhân chính trong tình huống dựng sẵn', () => {
  it('hạn hán', () => {
    const x = staged(42, 'steppe', 'rabbit', 54, 12, (w, k) => daily(k) && setWeather(w, 'drought', 2));
    expect(x.causes[0]).toMatchObject({ kind: 'died', death: 'hunger' });
    expect(x.causes[0].roots[0].kind).toBe('drought');
    expect(x.causes.some((c) => c.death === 'thirst')).toBe(true);
    expect(headline(x, 'steppe')).toBe('Chủ yếu vì chết đói, do hạn hán.');
  }, 60_000);

  it('cháy', () => {
    const x = staged(7, 'forest', 'deer', 54, 12, (w, k) => {
      if (!daily(k) || k >= 4 * TICKS_PER_DAY) return;
      setWeather(w, 'clear', 2);
      for (let n = 0; n < 4; n++) forceFire(w);
    });
    expect(x.causes[0]).toMatchObject({ kind: 'died', death: 'hunger' });
    expect(x.causes[0].roots[0].kind).toBe('fire');
  }, 60_000);
});
