import { useEffect, useSyncExternalStore } from 'react';
import { Valley } from './scene/Valley';
import { LandCards } from './ui/LandCards';
import { ZoneLabels } from './ui/ZoneLabels';
import { Hud } from './ui/Hud';
import { RideHud } from './ui/RideHud';
import { sim } from './worker/client';

const DEFAULT_SEED = 42;

export function App() {
  const state = useSyncExternalStore(sim.subscribe, sim.getState);
  useEffect(() => {
    // ?seed=123 tạo một thung lũng cụ thể. Bỏ nó khỏi địa chỉ để lần tải lại sau thì chạy tiếp chứ không tạo lại.
    const asked = new URLSearchParams(location.search).get('seed');
    if (asked !== null && /^\d{1,9}$/.test(asked)) {
      history.replaceState(null, '', location.pathname);
      sim.start(Number(asked));
    } else sim.resume(DEFAULT_SEED);
  }, []);

  if (!state.world) return <p className="loading">Đang đánh thức các vùng đất…</p>;
  return (
    <>
      <Valley world={state.world} overview={state.overview} riding={state.riding} species={state.selected?.species ?? null} />
      {state.overview && <LandCards state={state} />}
      {state.showZones && !state.overview && state.riding === null && <ZoneLabels biome={state.world.biome} />}
      <Hud state={state} />
      {state.riding !== null && <RideHud key={state.riding} state={state} />}
    </>
  );
}
