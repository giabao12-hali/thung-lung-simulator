import { SEASON_NAMES, SPECIES_NAMES } from '../sim/calendar';
import { SIZE } from '../sim/config';
import { ALL_ZONES, HABITS, ZONE_NAMES } from '../sim/habits';
import { ALL_SPECIES } from '../sim/types';
import { sim, type WorldInfo } from '../worker/client';
import { ANIMAL_STRIDE } from '../worker/protocol';

/** Đếm mỗi loài đang ở vùng nào, từ vị trí mới nhất worker gửi về. */
function countByZone(world: WorldInfo) {
  const counts = ALL_ZONES.map(() => ALL_SPECIES.map(() => 0));
  const { current } = sim.live;
  for (let o = 0; o < current.length; o += ANIMAL_STRIDE) {
    const tile = Math.floor(current[o + 3]) * SIZE + Math.floor(current[o + 2]);
    counts[world.zone[tile]][current[o + 1]]++;
  }
  return counts;
}

export function ZonePanel({ world, season }: { world: WorldInfo; season: number }) {
  const counts = countByZone(world);
  return (
    <section className="zones" aria-label="Vùng sống">
      <table>
        <thead>
          <tr>
            <th scope="col">Vùng</th>
            {ALL_SPECIES.map((s) => (
              <th key={s} scope="col">
                {SPECIES_NAMES[s]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ALL_ZONES.map((z) => (
            <tr key={z}>
              <th scope="row">
                <i className={`zone-${z}`} />
                {ZONE_NAMES[z]}
              </th>
              {counts[z].map((n, k) => (
                <td key={ALL_SPECIES[k]} className={n ? undefined : 'none'}>
                  {n}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <h2>Mùa {SEASON_NAMES[season].toLowerCase()} này</h2>
      <dl>
        {ALL_SPECIES.map((s) => (
          <div key={s}>
            <dt>{SPECIES_NAMES[s]}</dt>
            <dd>{HABITS[s][season].text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
