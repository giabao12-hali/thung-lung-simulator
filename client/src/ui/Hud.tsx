import { useState } from 'react';
import { DAYS_PER_SEASON, TICKS_PER_DAY } from '../sim/config';
import { SEASON_NAMES, SPECIES_NAMES, hourFraction, seasonOf, yearOf } from '../sim/calendar';
import { ALL_SPECIES, type Sample } from '../sim/types';
import { sim, type UiState } from '../worker/client';
import { AnimalCard } from './AnimalCard';
import { DebugPanel } from './DebugPanel';
import { LovedList } from './LifePanel';
import { SkyPanel, fireCause } from './SkyPanel';
import { SAVE_TROUBLE, ValleyPanel } from './ValleyPanel';
import { ZonePanel } from './ZonePanel';

const SPEEDS = [
  { value: 0, label: 'Dừng' },
  { value: 0.5, label: '0,5×' },
  { value: 1, label: '1×' },
  { value: 4, label: '4×' },
  { value: 12, label: '12×' },
];

const percent = (v: number) => `${Math.round(v * 100)}%`;
const SERIES: { key: string; label: string; read: (s: Sample) => number; format: (v: number) => string }[] = [
  ...ALL_SPECIES.map((key) => ({
    key,
    label: SPECIES_NAMES[key],
    read: (s: Sample) => s.counts[key],
    format: String,
  })),
  { key: 'grass', label: 'Độ phủ cỏ', read: (s) => s.grass, format: percent },
  { key: 'trees', label: 'Độ phủ rừng', read: (s) => s.trees, format: percent },
];

function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(...values, 0.001);
  const step = 100 / Math.max(1, values.length - 1);
  const points = values.map((v, i) => `${(i * step).toFixed(1)},${(23 - (v / max) * 21).toFixed(1)}`);
  return (
    <svg viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={points.join(' ')} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function Hud({ state }: { state: UiState }) {
  const day = state.clock / TICKS_PER_DAY;
  const minutes = Math.floor(hourFraction(day) * 24 * 60);
  const time = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:00`;
  const last = state.history.at(-1);
  const [wholeStory, setWholeStory] = useState(false);
  const life = state.life?.id === state.selected?.id ? state.life : null;

  return (
    <div className="hud">
      <div className="left">
        <header>
          <h1>Thung Lũng Thở</h1>
          <p className="season">
            {SEASON_NAMES[seasonOf(day)]}, năm {yearOf(day)}
          </p>
          <p className="time">
            Ngày {(Math.floor(day) % DAYS_PER_SEASON) + 1}/{DAYS_PER_SEASON} của mùa, {time}
          </p>
          <SkyPanel state={state} season={seasonOf(day)} />
        </header>

        {state.selected ? (
          <AnimalCard detail={state.selected} life={life} following={state.following} />
        ) : (
          <>
            {state.loved.length > 0 && <LovedList loved={state.loved} />}
            {state.showZones && state.world && <ZonePanel world={state.world} season={seasonOf(day)} />}
          </>
        )}
      </div>

      {state.debug && <DebugPanel state={state} />}
      {!state.debug && last && (
        <section className="census" aria-label="Quần thể, ba năm gần nhất">
          {SERIES.map(({ key, label, read, format }) => (
            <div key={key} className={`row ${key}`}>
              <span>{label}</span>
              <strong>{format(read(last))}</strong>
              <Sparkline values={state.history.map(read)} />
            </div>
          ))}
        </section>
      )}

      {state.showValleys && <ValleyPanel state={state} />}

      <div className="notices">
        {state.saving !== 'ok' && <p className="trouble">{SAVE_TROUBLE[state.saving]}.</p>}
        {state.burning && (
          <button className="blaze" onClick={() => sim.lookAt(sim.live.weather.fireAt)}>
            {fireCause(state.weather)}, lửa đang lan. <u>Xem</u>
          </button>
        )}
        {state.hunt > 0 && state.hunt !== state.selected?.id && (
          <button onClick={() => sim.select(state.hunt)}>
            Bầy sói đang săn hươu. <u>Xem</u>
          </button>
        )}
        {state.news.map((n) => (
          <button
            key={n.key}
            className="news"
            role="status"
            onClick={() => {
              sim.select(n.id);
              sim.dismiss(n.key);
            }}
          >
            {n.text}. <u>Xem</u>
          </button>
        ))}
      </div>

      <section className={wholeStory ? 'chronicle whole' : 'chronicle'} aria-label="Biên niên sử">
        <button aria-expanded={wholeStory} onClick={() => setWholeStory(!wholeStory)}>
          Biên niên sử. <u>{wholeStory ? 'Thu gọn' : 'Xem hết'}</u>
        </button>
        <ol>
          {(wholeStory ? [...state.chronicle].reverse() : state.chronicle.slice(-3)).map((e) => (
            <li key={`${e.day}-${e.text}`} className={e.kind}>
              <span>Năm {yearOf(Math.max(0, e.day - 0.01))}</span> {e.text}
              {e.who && (
                <button className="who" onClick={() => sim.select(e.who!)}>
                  Xem
                </button>
              )}
            </li>
          ))}
        </ol>
      </section>

      <nav>
        <div className="speeds" role="group" aria-label="Tốc độ thời gian">
          {SPEEDS.map((s) => (
            <button key={s.value} aria-pressed={state.speed === s.value} onClick={() => sim.setSpeed(s.value)}>
              {s.label}
            </button>
          ))}
        </div>
        <button aria-pressed={state.showZones} onClick={() => sim.toggleZones()}>
          Vùng sống
        </button>
        <button aria-pressed={state.debug} onClick={() => sim.toggleDebug()}>
          Debug
        </button>
        <button className="new" aria-pressed={state.showValleys} onClick={() => sim.toggleValleys()}>
          Thung lũng của bạn
        </button>
        <span className="seed">Hạt giống {state.world?.seed}</span>
      </nav>
    </div>
  );
}
