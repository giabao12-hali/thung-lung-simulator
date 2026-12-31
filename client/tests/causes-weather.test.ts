import { describe, expect, it } from 'vitest';
import { TICKS_PER_DAY } from '../src/sim/config';
import { forceFire } from '../src/sim/fire';
import { headline } from '../src/sim/tell';
import { setWeather } from '../src/sim/weather';
import { daily, staged } from './staged';

describe('tìm đúng nguyên nhân chính trong tình huống dựng sẵn', () => {
  it('hạn hán', () => {
    // Mỗi thế giới một khác: có nơi cáo săn mạnh hoặc thỏ sinh ít đi mới là chính. Đo 18 hạt giống thì chừng bốn phần năm là chết đói.
    const told = [3, 4, 5].map((seed) => {
      const x = staged(seed, 'steppe', 'rabbit', 54, 12, (w, k) => daily(k) && setWeather(w, 'drought', 2));
      return `${x.causes[0].kind} ${x.causes[0].roots[0]?.kind} ${headline(x, 'steppe')}`;
    });
    expect(told.filter((t) => t === 'died drought Chủ yếu vì chết đói, do hạn hán.').length, told.join(' | ')).toBeGreaterThanOrEqual(2);
  });

  it('cháy', () => {
    const x = staged(104, 'forest', 'deer', 54, 12, (w, k) => {
      if (!daily(k) || k >= 4 * TICKS_PER_DAY) return;
      setWeather(w, 'clear', 2);
      for (let n = 0; n < 4; n++) forceFire(w);
    });
    expect(x.causes[0]).toMatchObject({ kind: 'died', death: 'hunger' });
    expect(x.causes[0].roots[0].kind).toBe('fire');
  });
});
