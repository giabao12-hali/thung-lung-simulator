/** In bản đồ chữ của sông hồ để soi hình dạng: node rivers.js <seed>... [dem] (~ hồ, # sông, o chỗ cạn, ^ núi, . đất) */
import { DAYS_PER_YEAR, SIZE, TICKS_PER_DAY } from '../src/sim/config';
import { createTerrain, flowField, tileAt } from '../src/sim/terrain';
import { createWorld, step } from '../src/sim/world';

declare const process: { argv: string[] };
for (const seed of process.argv.slice(2).filter((s) => s !== 'dem')) {
  const t = createTerrain(Number(seed));
  const { dist } = flowField(t.water, [t.land[0]]);
  const cut = t.land.filter((i) => dist[i] > 9000).length;
  const deep = t.river.reduce((n, r) => n + (r === 1 ? 1 : 0), 0);
  console.log(`hạt giống ${seed}: sông ${deep} ô, ${t.fords.length} chỗ cạn, ${cut} ô đất bị cắt rời`);
  if (process.argv.length > 4) continue;
  for (let y = 0; y < SIZE; y += 2) {
    let row = '';
    for (let x = 0; x < SIZE; x++) {
      const i = [y * SIZE + x, Math.min(SIZE - 1, y + 1) * SIZE + x];
      row += i.some((k) => t.river[k] === 2) ? 'o' : i.some((k) => t.river[k]) ? '#' : t.water[i[0]] ? '~' : t.height[i[0]] - t.waterLevel > 0.31 ? '^' : '.';
    }
    console.log(row);
  }
}

/** Số con đã lội qua sông mỗi mùa trong 2 năm đầu, theo loài */
if (process.argv.includes('dem')) {
  for (const seed of process.argv.slice(2).filter((s) => s !== 'dem')) {
    const w = createWorld(Number(seed));
    const crossed: Record<string, Set<string>> = { rabbit: new Set(), fox: new Set(), deer: new Set(), wolf: new Set() };
    for (let k = 0; k < 2 * DAYS_PER_YEAR * TICKS_PER_DAY; k++) {
      step(w);
      for (const a of w.animals) if (w.terrain.river[tileAt(a.x, a.y)] === 2) crossed[a.species].add(`${a.id}@${Math.floor(k / TICKS_PER_DAY)}`);
    }
    console.log(`hạt giống ${seed}, lượt con/ngày có lội sông:`, Object.entries(crossed).map(([s, c]) => `${s} ${c.size}`).join(', '));
  }
}
