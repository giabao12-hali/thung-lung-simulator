import { useState } from 'react';
import { BIOMES, residents } from '../sim/biomes';
import { DAYS_PER_SEASON, DAYS_PER_YEAR, TICKS_PER_DAY, TICKS_PER_SECOND } from '../sim/config';
import { SEASON_NAMES, SPECIES_NAMES, hourFraction, nameIn, seasonOf, yearOf } from '../sim/calendar';
import { ALL_SPECIES, type Sample, type Species } from '../sim/types';
import { sim, type UiState } from '../worker/client';
import { AnimalCard } from './AnimalCard';
import { DebugPanel } from './DebugPanel';
import { Guide, HowTo, guideSeen } from './Guide';
import { LovedList } from './LifePanel';
import { AimHint, PowerPanel } from './PowerPanel';
import { RegionMap } from './RegionMap';
import { SkyPanel, fireCause } from './SkyPanel';
import { StatsPanel } from './StatsPanel';
import { SAVE_TROUBLE, ValleyPanel } from './ValleyPanel';
import { ZonePanel } from './ZonePanel';

const SPEEDS = [
  { value: 0, label: 'Dừng' },
  { value: 0.5, label: '0,5×' },
  { value: 1, label: '1×' },
  { value: 4, label: '4×' },
  { value: 12, label: '12×' },
];

/** Ở tốc độ này một ngày và một năm trong game dài bao lâu ngoài đời */
function pace(speed: number) {
  const day = TICKS_PER_DAY / TICKS_PER_SECOND / speed;
  const vn = (v: number) => v.toLocaleString('vi', { maximumFractionDigits: 1 });
  const year = day * DAYS_PER_YEAR;
  return `Một ngày ${vn(day)} giây, một năm ${year < 60 ? `${vn(year)} giây` : `${vn(year / 60)} phút`}`;
}

const percent = (v: number) => `${Math.round(v * 100)}%`;
const SERIES: { key: string; species?: Species; label: string; read: (s: Sample) => number; format: (v: number) => string }[] = [
  ...ALL_SPECIES.map((key) => ({
    key,
    species: key,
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
  const { overview, world } = state;
  const [side, setSide] = useState<'region' | 'howto' | null>(null);
  const [guiding, setGuiding] = useState(() => !guideSeen());
  // Thẻ con vật và các bảng này dùng chung một chỗ: cái nào mở sau thì hiện.
  const region = side === 'region' && !state.selected;
  const howto = side === 'howto' && !state.selected;
  const show = (panel: 'region' | 'howto', open: boolean) => {
    if (open) sim.select(null);
    setSide(open ? panel : null);
  };
  const [wholeStory, setWholeStory] = useState(false);
  const life = state.life?.id === state.selected?.id ? state.life : null;

  return (
    <div className="hud">
      <div className="left">
        <header>
          <h1>{overview || !world ? 'Thung Lũng Thở' : BIOMES[world.biome].name}</h1>
          <p className="season">
            {SEASON_NAMES[seasonOf(day)]}, năm {yearOf(day)}
          </p>
          <p className="time">
            Ngày {(Math.floor(day) % DAYS_PER_SEASON) + 1}/{DAYS_PER_SEASON} của mùa, {time}
          </p>
          {!overview && world && <SkyPanel state={state} season={seasonOf(day)} />}
          {world && (
            <div className="to-side">
              <button aria-expanded={region} onClick={() => show('region', !region)}>
                <u>Bản đồ vùng</u>
              </button>
              {!overview && (
                <button aria-expanded={state.showStats} onClick={() => sim.toggleStats()}>
                  <u>Thống kê</u>
                </button>
              )}
              <button aria-expanded={howto} onClick={() => show('howto', !howto)}>
                <u>Cách chơi</u>
              </button>
            </div>
          )}
        </header>

        {howto && (
          <HowTo
            onReplay={() => {
              setSide(null);
              setGuiding(true);
            }}
          />
        )}
        {region && world && <RegionMap state={state} small={overview} />}

        {state.selected ? (
          <AnimalCard detail={state.selected} biome={world!.biome} life={life} following={state.following} />
        ) : (
          <>
            {state.loved.length > 0 && <LovedList loved={state.loved} />}
            {state.showZones && !side && world && !overview && <ZonePanel world={world} season={seasonOf(day)} />}
          </>
        )}
      </div>

      {state.debug && !overview && <DebugPanel state={state} />}
      {state.showPowers && !overview && <PowerPanel state={state} />}
      {!state.debug && !state.showPowers && !overview && last && world && (
        <section className="census" aria-label="Quần thể, ba năm gần nhất">
          {SERIES.filter((s) => !s.species || residents(world!.biome).includes(s.species)).map(({ key, species, label, read, format }) => (
            <div key={key} className={`row ${key}`}>
              <span>{species ? nameIn(species, world!.biome) : label}</span>
              <strong>{format(read(last))}</strong>
              <Sparkline values={state.history.map(read)} />
            </div>
          ))}
        </section>
      )}

      {state.showValleys && <ValleyPanel state={state} />}
      {state.showStats && world && !overview && <StatsPanel state={state} />}

      <div className="notices">
        <AimHint state={state} />
        {state.saving !== 'ok' && <p className="trouble">{SAVE_TROUBLE[state.saving]}.</p>}
        {state.burning && !overview && (
          <button className="blaze" onClick={() => sim.lookAt(sim.live.weather.fireAt)}>
            {fireCause(state.weather)}, lửa đang lan. <u>Xem</u>
          </button>
        )}
        {state.hunt > 0 && !overview && state.hunt !== state.selected?.id && (
          <button onClick={() => sim.select(state.hunt)}>
            {state.quarry === 'sheep' ? 'Bầy sói đang rình đàn cừu' : state.quarry === 'buffalo' ? 'Bầy sói đang vây đàn trâu' : state.quarry === 'goat' ? 'Bầy sói đang săn dê núi' : 'Bầy sói đang săn hươu'}. <u>Xem</u>
          </button>
        )}
        {state.news.map((n) => (
          <button
            key={n.key}
            className="news"
            role="status"
            onClick={() => {
              sim.select(n.id, n.biome);
              sim.dismiss(n.key);
            }}
          >
            {n.biome !== world?.biome && `${BIOMES[n.biome].name}: `}
            {n.text}. <u>Xem</u>
          </button>
        ))}
      </div>

      {!overview && <section className={wholeStory ? 'chronicle whole' : 'chronicle'} aria-label="Biên niên sử">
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
      </section>}

      {guiding && world && <Guide state={state} onClose={() => setGuiding(false)} />}

      <nav>
        <div className="speeds" role="group" aria-label="Tốc độ thời gian">
          {SPEEDS.map((s) => (
            <button key={s.value} title={s.value ? pace(s.value) : undefined} aria-pressed={state.speed === s.value} onClick={() => sim.setSpeed(s.value)}>
              {s.label}
            </button>
          ))}
        </div>
        <button aria-pressed={overview} onClick={() => sim.setOverview(!overview)}>
          Toàn cảnh
        </button>
        {!overview && (
          <>
            <button aria-pressed={state.showZones} onClick={() => sim.toggleZones()}>
              Vùng sống
            </button>
            <button className="spirit" aria-pressed={state.showPowers} onClick={() => sim.togglePowers()}>
              Linh Khí <strong>{state.spirit}</strong>
            </button>
            <button aria-pressed={state.debug} onClick={() => sim.toggleDebug()}>
              Debug
            </button>
          </>
        )}
        <button className="new" aria-pressed={state.showValleys} onClick={() => sim.toggleValleys()}>
          Thế giới của bạn
        </button>
      </nav>
    </div>
  );
}
