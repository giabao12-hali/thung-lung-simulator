import { SPECIES_NAMES } from '../sim/calendar';
import { SHEPHERD_ID, SIZE } from '../sim/config';
import { BIOMES, residents } from '../sim/biomes';
import { ALL_ZONES, HABITS, SNOW_TEXT } from '../sim/habits';
import { ALL_SPECIES } from '../sim/types';
import { sim, type WorldInfo } from '../worker/client';
import { JOBS, SETTLER_TASKS } from './SettlerCard';
import { TASKS } from './ShepherdCard';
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

export function ZonePanel({ world }: { world: WorldInfo }) {
  const counts = countByZone(world);
  const here = residents(world.biome);
  const { flock, shepherd, settler } = sim.live;
  return (
    <>
      <table>
        <thead>
          <tr>
            <th scope="col">Vùng</th>
            {here.map((s) => (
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
                {BIOMES[world.biome].zones[z]}
              </th>
              {here.map((s) => {
                const n = counts[z][ALL_SPECIES.indexOf(s)];
                return (
                  <td key={s} className={n ? undefined : 'none'}>
                    {n}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {flock && (
        <p className="flock">
          Đàn cừu {flock.out ? 'đang ở ngoài đồng' : 'đang ở lán'}, cỏ khô còn {Math.round(flock.hay * 100)}%
        </p>
      )}
      {settler && (
        <p className="flock">
          {settler.name}, {JOBS[settler.kind].toLowerCase()}: {SETTLER_TASKS[settler.task].toLowerCase()}.{' '}
          <button className="seek" onClick={() => sim.select(SHEPHERD_ID)}>
            Xem
          </button>
        </p>
      )}
      {shepherd && (
        <p className="flock">
          {shepherd.name}, người chăn cừu: {TASKS[shepherd.task].toLowerCase()}.{' '}
          <button className="seek" onClick={() => sim.select(SHEPHERD_ID)}>
            Xem
          </button>
        </p>
      )}
    </>
  );
}

/** Mùa này mỗi loài sống ra sao */
export function SeasonHabits({ world, season }: { world: WorldInfo; season: number }) {
  return (
      <dl>
        {residents(world.biome).map((s) => (
          <div key={s}>
            <dt>{SPECIES_NAMES[s]}</dt>
            <dd>{(world.biome === 'snow' && SNOW_TEXT[s]?.[season]) || HABITS[s][season].text}</dd>
          </div>
        ))}
      </dl>
  );
}
