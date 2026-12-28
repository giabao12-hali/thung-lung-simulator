import * as THREE from 'three';
import { expect, it } from 'vitest';
import { shared, updateAtmosphere } from '../src/scene/atmosphere';
import { TICKS_PER_DAY } from '../src/sim/config';

/** Ánh sáng trực tiếp lên vài mặt nghiêng; đây cũng chính là độ đậm của bóng đổ ở đó. */
function directLight() {
  const { uSunDir, uSunColor } = shared;
  const { r, g, b } = uSunColor.value;
  const strength = (r + g + b) / 3;
  return [[0, 1, 0], [0.8, 0.6, 0], [-0.8, 0.6, 0]].map(
    ([x, y, z]) => strength * Math.max(0, new THREE.Vector3(x, y, z).dot(uSunDir.value)),
  );
}

it('ánh sáng và bóng chuyển liền mạch suốt ngày đêm', () => {
  const step = 0.1;
  let worst = 0;
  let worstHour = 0;
  updateAtmosphere('forest', 0, 0);
  let before = directLight();
  let dir = shared.uSunDir.value.clone();
  for (let tick = step; tick <= TICKS_PER_DAY; tick += step) {
    updateAtmosphere('forest', tick, 0);
    const now = directLight();
    const jump = Math.max(...now.map((v, k) => Math.abs(v - before[k])));
    if (jump > worst) {
      worst = jump;
      worstHour = ((tick / TICKS_PER_DAY) * 24 + 6) % 24;
    }
    // Hướng sáng chỉ được đổi phía khi ánh sáng trực tiếp đã tắt hẳn, tức là không còn bóng.
    if (shared.uSunDir.value.distanceTo(dir) > 0.1) expect(Math.max(...now, ...before)).toBeLessThan(0.01);
    before = now;
    dir = shared.uSunDir.value.clone();
  }
  console.log(`bước nhảy lớn nhất ${worst.toFixed(4)} lúc ${worstHour.toFixed(1)} giờ`);
  expect(worst).toBeLessThan(0.02);
});
