import { useState, type ReactNode } from 'react';
import { BIOMES, residents } from '../sim/biomes';
import { DAYS_PER_SEASON, TICKS_PER_DAY } from '../sim/config';
import { SEASON_NAMES, SKY_NAMES, SPECIES_NAMES, hourFraction, nameIn, seasonOf, yearOf } from '../sim/calendar';
import { ALL_SPECIES, type Sample, type Species } from '../sim/types';
import { sim, type UiState } from '../worker/client';
import { LovedList } from './LifePanel';
import { SkyPanel } from './SkyPanel';
import { SeasonHabits, ZonePanel } from './ZonePanel';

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

/** Mục nào đang gập, nhớ qua những lần đóng mở thanh bên */
const folded = new Set<string>();

function Section({ name, className, children }: { name: string; className: string; children: ReactNode }) {
  return (
    <details
      className={className}
      open={!folded.has(className)}
      onToggle={(e) => {
        if (e.currentTarget.open) folded.delete(className);
        else folded.add(className);
      }}
    >
      <summary>{name}</summary>
      {children}
    </details>
  );
}

function Chronicle({ state }: { state: UiState }) {
  const [whole, setWhole] = useState(false);
  const events = [...state.chronicle].reverse();
  return (
    <Section name="Biên niên sử" className="chronicle">
      {events.length === 0 && <p>Chưa có chuyện gì đáng ghi lại.</p>}
      <ol>
        {(whole ? events : events.slice(0, 5)).map((e) => (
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
      {events.length > 5 && (
        <button className="more" aria-expanded={whole} onClick={() => setWhole(!whole)}>
          {whole ? 'Thu gọn' : `Xem hết ${events.length} chuyện`}
        </button>
      )}
    </Section>
  );
}

/** Tên vùng đất, mùa và thời tiết: phần luôn thấy, kể cả khi thanh bên đóng */
function useHeading({ clock, overview, world, sky, weather }: UiState) {
  const day = clock / TICKS_PER_DAY;
  const hour = String(Math.floor(hourFraction(day) * 24)).padStart(2, '0');
  return {
    season: seasonOf(day),
    place: overview || !world ? 'Thung Lũng Thở' : BIOMES[world.biome].name,
    when: `${SEASON_NAMES[seasonOf(day)]}, năm ${yearOf(day)}`,
    time: `Ngày ${(Math.floor(day) % DAYS_PER_SEASON) + 1}/${DAYS_PER_SEASON} của mùa, ${hour}:00`,
    air: overview ? null : `${SKY_NAMES[sky]}, ${Math.round(weather.temp)} °C`,
  };
}

export function MenuBar({ state, onOpen }: { state: UiState; onOpen: () => void }) {
  const { place, when, air } = useHeading(state);
  return (
    <button className="menubar" aria-expanded={false} aria-label={`Mở bảng theo dõi. ${place}, ${when}`} onClick={onOpen}>
      <i className="burger" aria-hidden="true" />
      <span>
        <strong>{when}</strong>
        <span>
          {place}
          {air && `. ${air}`}
        </span>
      </span>
    </button>
  );
}

interface SidebarProps {
  state: UiState;
  side: 'region' | 'howto' | null;
  onSide: (panel: 'region' | 'howto') => void;
  onClose: () => void;
}

export function Sidebar({ state, side, onSide, onClose }: SidebarProps) {
  const { overview, world, history, loved } = state;
  const { season, place, when, time } = useHeading(state);
  const last = history.at(-1);
  return (
    <aside
      className={overview ? 'sidebar short' : 'sidebar'}
      aria-label="Bảng theo dõi"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        onClose();
      }}
    >
      <header>
        <button className="close" autoFocus aria-label="Đóng bảng theo dõi" onClick={onClose}>
          <i className="burger" aria-hidden="true" />
        </button>
        <div>
          <p className="season">{when}</p>
          <h1>{place}</h1>
        </div>
      </header>
      <div className="body">
        <p className="time">{time}</p>
        {!overview && world && <SkyPanel state={state} season={season} />}
        <div className="to-side">
          <button aria-expanded={side === 'region'} onClick={() => onSide('region')}>
            Bản đồ vùng
          </button>
          {!overview && (
            <button aria-expanded={state.showStats} onClick={() => sim.toggleStats()}>
              Thống kê
            </button>
          )}
          <button aria-expanded={side === 'howto'} onClick={() => onSide('howto')}>
            Cách chơi
          </button>
        </div>
        {loved.length > 0 && <LovedList loved={loved} />}
        {!overview && last && world && (
          <>
            <Section name="Các loài, ba năm gần nhất" className="census">
              {SERIES.filter((s) => !s.species || residents(world.biome).includes(s.species)).map(({ key, species, label, read, format }) => (
                <div key={key} className={`row ${key}`}>
                  <span>{species ? nameIn(species, world.biome) : label}</span>
                  <Sparkline values={history.map(read)} />
                  <strong>{format(read(last))}</strong>
                </div>
              ))}
            </Section>
            <Section name="Đang ở vùng nào" className="zones">
              <ZonePanel world={world} />
            </Section>
            <Section name={`Mùa ${SEASON_NAMES[season].toLowerCase()} này`} className="habits">
              <SeasonHabits world={world} season={season} />
            </Section>
            <Chronicle key={world.biome} state={state} />
          </>
        )}
      </div>
    </aside>
  );
}
