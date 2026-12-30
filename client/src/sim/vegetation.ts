import { BIOMES } from './biomes';
import { FIRE, FOOD, SIZE, TICKS_PER_DAY, TILES, TRAIL, VEG, VEG_SLICES, WEATHER, ZONES } from './config';
import { dayOf, seasonOf } from './calendar';
import { Zone } from './habits';
import { forNeighbours } from './terrain';
import { wornTile } from './trail';
import type { World } from './types';

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function updateVegetation(w: World) {
  const season = seasonOf(dayOf(w.tick));
  const dt = VEG_SLICES / TICKS_PER_DAY;
  const { rain, heat, temp } = w.weather;
  const warm = clamp01(temp / 20);
  const { seedling, grass, damp: wetter } = BIOMES[w.biome];
  const { water, river, shoreDist, height, waterLevel, zone } = w.terrain;

  for (let i = w.tick % VEG_SLICES; i < TILES; i += VEG_SLICES) {
    if (water[i] || river[i] || w.fire[i] > 0) continue;
    const x = i % SIZE;
    const y = (i / SIZE) | 0;

    // Đất thấp gần hồ luôn ẩm hơn; đất cao mau khô.
    const altitude = (height[i] - waterLevel) / 0.5;
    // Nước ngấm từ sông làm bờ sông ẩm cả ở trên cao.
    const seep = shoreDist[i] < 3 ? 0.55 - shoreDist[i] * 0.1 : 0;
    const ground = Math.max(seep, clamp01(0.62 + wetter - altitude * 0.55)) * (1 - heat * 0.5 * WEATHER.droughtOn[zone[i]]);
    let m = w.moisture[i];
    m += (ground - m) * 0.12 * dt;
    // Tán cây giữ ẩm cho đất bên dưới.
    m += (w.tree[i] * 0.01 - VEG.evaporation[season] * VEG.evaporationOn[zone[i]]) * dt;
    m += (rain * WEATHER.rainPerDay * WEATHER.rainKept[zone[i]] - heat * WEATHER.droughtPerDay * WEATHER.droughtOn[zone[i]]) * dt;
    w.moisture[i] = m = clamp01(m);

    const fertile = clamp01(1.35 - altitude * 0.95);
    const damp = clamp01((m - 0.1) / 0.32);
    const food = 0.35 + 0.65 * w.nutrients[i];
    let g = w.grass[i];
    const worn = wornTile(w, i);
    const cap = fertile * (1 - 0.6 * w.tree[i]) * (1 - TRAIL.bare * worn);
    const growth =
      VEG.grassGrowth * grass * ZONES.grass[zone[i]] * VEG.grassSeason[season] * damp * food * (g + 0.03) * Math.max(0, cap - g);
    const ash = w.ash[i];
    if (ash > 0) w.ash[i] = Math.max(0, ash - VEG.ashFade * dt);
    g += (growth + VEG.grassSeed * (1 + VEG.ashGrass * ash) * VEG.grassSeason[season] * cap) * dt;
    // Hạn nặng làm cỏ héo; phần héo trả lại dinh dưỡng cho đất.
    const wilt = m < 0.1 ? 0.18 * g * dt : 0;
    w.grass[i] = clamp01(g - wilt - g * worn * worn * TRAIL.trample * dt);
    // Lá rụng và cỏ úa chất lại thành mồi lửa, rồi mục dần khi ẩm và ấm.
    const litter = w.litter[i];
    w.litter[i] = clamp01(litter + w.tree[i] * FIRE.leafFall[season] * dt + wilt * 0.7 - litter * FIRE.litterDecay * warm * m * dt);
    w.nutrients[i] = clamp01(
      w.nutrients[i] - growth * 0.25 * dt + wilt * 0.3 + (0.7 - w.nutrients[i]) * 0.02 * dt,
    );

    let t = w.tree[i];
    if (t === 0 && ash > 0 && season < 3 && zone[i] === Zone.Forest && m > 0.25 && !w.burrow[i] && w.rng.chance(VEG.ashSeedling * dt)) {
      w.tree[i] = 0.05;
    }
    if (t > 0) {
      if (m < 0.08) t -= 0.05 * dt;
      else t += VEG.treeGrowth * VEG.treeSeason[season] * damp * food * fertile * dt;
      // Cây già đổ, mở lại khoảng trống cho cỏ.
      if (t >= 0.98 && w.rng.chance(0.012 * dt)) {
        t = 0;
        w.nutrients[i] = clamp01(w.nutrients[i] + 0.3);
      }
      w.tree[i] = clamp01(t);
      w.fruit[i] = t > 0.45 ? clamp01(w.fruit[i] + FOOD.fruitPerDay[season] * dt) : 0;

      if (t > 0.6 && season < 3 && w.rng.chance(VEG.treeSpread * dt)) {
        const nx = x + w.rng.int(-3, 3);
        const ny = y + w.rng.int(-3, 3);
        if (nx >= 0 && ny >= 0 && nx < SIZE && ny < SIZE) {
          const j = ny * SIZE + nx;
          let crowd = 0;
          forNeighbours(j, (k) => (crowd += w.tree[k] > 0 ? 1 : 0));
          if (!water[j] && !river[j] && !w.burrow[j] && w.tree[j] === 0 && w.moisture[j] > 0.3 && crowd < 6 && w.rng.chance(ZONES.seedling[zone[j]] * seedling)) {
            w.tree[j] = 0.05;
          }
        }
      }
    }
  }
}
