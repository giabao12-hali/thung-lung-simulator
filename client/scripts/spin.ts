/** In số lần con vật xoay vòng tại chỗ trên 10.000 lượt quan sát, theo loài, trạng thái và khoảng cách tới nước. */
import { findSpins } from './findSpins';

for (const seed of process.argv.slice(2)) {
  const { seen, spins, ashore, found } = findSpins(Number(seed));
  const top = [...found].sort((p, q) => q[1] - p[1]).slice(0, 9);
  console.log(
    `hạt giống ${seed}: ${((spins / seen) * 10000).toFixed(1)}/10000, sát bờ ${ashore};`,
    top.map(([k, n]) => `${k}:${n}`).join(', '),
  );
}
