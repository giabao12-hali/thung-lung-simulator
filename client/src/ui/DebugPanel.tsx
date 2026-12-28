import { possible } from '../sim/weather';
import { ACTIVITY_GROUPS, type SkipTo } from '../sim/activities';
import { SEASON_NAMES, SKY_NAMES, seasonOf } from '../sim/calendar';
import { TICKS_PER_DAY } from '../sim/config';
import type { Sky } from '../sim/types';
import { sim, type UiState } from '../worker/client';

const SKIPS: { to: SkipTo; label: string }[] = [
  { to: 'morning', label: 'Sáng' },
  { to: 'night', label: 'Đêm' },
  ...([0, 1, 2, 3] as const).map((to) => ({ to, label: SEASON_NAMES[to] })),
];

export function DebugPanel({ state }: { state: UiState }) {
  const season = seasonOf(state.clock / TICKS_PER_DAY);
  return (
    <section className="debug" aria-label="Debug">
      <h2>Tua tới</h2>
      <div className="skips">
        {SKIPS.map(({ to, label }) => (
          <button key={label} onClick={() => sim.skip(to)}>
            {label}
          </button>
        ))}
      </div>
      <h2>Thời tiết</h2>
      <div className="skips">
        {(Object.keys(SKY_NAMES) as Sky[]).map((kind) => (
          <button
            key={kind}
            aria-pressed={state.sky === kind}
            disabled={!possible(kind, season, state.world!.biome)}
            onClick={() => sim.setWeather(kind)}
          >
            {SKY_NAMES[kind]}
          </button>
        ))}
        <button disabled={season === 3} onClick={() => sim.setWeather('fire')}>
          Cháy rừng
        </button>
        <button disabled={season !== 3} onClick={() => sim.setWeather('ice')}>
          Đóng băng hồ
        </button>
        <button aria-pressed={state.weather.fog > 0.5} onClick={() => sim.setWeather('fog')}>
          Sương mù
        </button>
      </div>
      {ACTIVITY_GROUPS.filter((g) => !g.only || g.only === state.world!.biome).map(({ title, items }) => (
        <div key={title}>
          <h2>{title}</h2>
          {items.map(({ key, label, forced }) => {
            const n = state.activities[key] ?? 0;
            return (
              <div key={key} className="activity">
                <span>{state.missing === key ? 'Không có con nào phù hợp' : label}</span>
                <span className={n ? 'count' : 'count none'}>{n}</span>
                <button disabled={!n} aria-label={`Xem: ${label}`} onClick={() => sim.watchActivity(key, false)}>
                  Xem
                </button>
                {forced && (
                  <button aria-label={`Tạo: ${label}`} onClick={() => sim.watchActivity(key, true)}>
                    Tạo
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </section>
  );
}
