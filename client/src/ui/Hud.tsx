import { useEffect, useState } from 'react';
import { BIOMES } from '../sim/biomes';
import { DAYS_PER_YEAR, SHEPHERD_ID, SUN_DAYS, TICKS_PER_DAY, TICKS_PER_SECOND } from '../sim/config';
import { narrow, sim, type UiState } from '../worker/client';
import { AnimalCard } from './AnimalCard';
import { DebugPanel } from './DebugPanel';
import { Guide, HowTo, guideSeen } from './Guide';
import { AimHint, PowerPanel } from './PowerPanel';
import { RegionMap } from './RegionMap';
import { MenuBar, Sidebar } from './Sidebar';
import { SettlerCard } from './SettlerCard';
import { ShepherdCard } from './ShepherdCard';
import { fireCause } from './SkyPanel';
import { StatsPanel } from './StatsPanel';
import { SAVE_TROUBLE, ValleyPanel } from './ValleyPanel';

const SPEEDS = [
  { value: 0, label: 'Dừng' },
  { value: 0.5, label: '0,5×' },
  { value: 1, label: '1×' },
  { value: 4, label: '4×' },
  { value: 12, label: '12×' },
];

/** Ở tốc độ này một ngày và một năm trong game dài bao lâu ngoài đời */
function pace(speed: number) {
  const day = (SUN_DAYS * TICKS_PER_DAY) / TICKS_PER_SECOND / speed;
  const vn = (v: number) => v.toLocaleString('vi', { maximumFractionDigits: 1 });
  const year = (day * DAYS_PER_YEAR) / SUN_DAYS;
  return `Một ngày ${vn(day)} giây, một năm ${year < 60 ? `${vn(year)} giây` : `${vn(year / 60)} phút`}`;
}

export function Hud({ state }: { state: UiState }) {
  const { overview, world } = state;
  const [side, setSide] = useState<'region' | 'howto' | null>(null);
  const [guiding, setGuiding] = useState(() => !guideSeen());
  // Thẻ con vật và các bảng này dùng chung một chỗ: cái nào mở sau thì hiện.
  const region = side === 'region' && !state.selected && !state.person;
  const howto = side === 'howto' && !state.selected && !state.person;
  const show = (panel: 'region' | 'howto', open: boolean) => {
    if (open) sim.select(null);
    setSide(open ? panel : null);
    if (narrow()) sim.setMenu(false);
  };
  const chosen = state.person ? SHEPHERD_ID : state.selected?.id;
  useEffect(() => {
    if (chosen !== undefined && narrow()) sim.setMenu(false);
  }, [chosen]);
  const life = state.life?.id === state.selected?.id ? state.life : null;

  return (
    <div className={state.menu ? 'hud menu' : 'hud'} hidden={state.riding !== null}>
      {state.menu ? (
        <Sidebar state={state} side={region ? 'region' : howto ? 'howto' : null} onSide={(p) => show(p, p === 'region' ? !region : !howto)} onClose={() => sim.setMenu(false)} />
      ) : (
        <MenuBar state={state} onOpen={() => sim.setMenu(true)} />
      )}

      <div className="left">
        {howto && (
          <HowTo
            onReplay={() => {
              setSide(null);
              setGuiding(true);
            }}
          />
        )}
        {region && world && <RegionMap state={state} small={overview} />}

        {state.selected && <AnimalCard detail={state.selected} biome={world!.biome} life={life} following={state.following} />}
        {state.person && sim.live.settler && <SettlerCard person={sim.live.settler} following={state.following} />}
        {state.person && sim.live.shepherd && <ShepherdCard person={sim.live.shepherd} hay={sim.live.flock?.hay ?? 0} following={state.following} />}
      </div>

      {state.debug && !overview && <DebugPanel state={state} />}
      {state.showPowers && !overview && <PowerPanel state={state} />}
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
