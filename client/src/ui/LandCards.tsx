import { landCards } from '../scene/Overview';
import { ALL_BIOMES, BIOMES, residents } from '../sim/biomes';
import { SKY_NAMES, SPECIES_NAMES } from '../sim/calendar';
import { sim, type UiState } from '../worker/client';

/** Thẻ tóm tắt đặt trên từng bản đồ ở màn hình toàn cảnh */
export function LandCards({ state }: { state: UiState }) {
  return ALL_BIOMES.map((b) => {
    const p = state.pulse.find((x) => x.biome === b);
    return (
      <button
        key={b}
        className="land-card"
        ref={(el) => {
          landCards[b] = el;
        }}
        onClick={() => sim.visit(b)}
      >
        <strong>{BIOMES[b].name}</strong>
        <span className="blurb">{BIOMES[b].blurb}</span>
        {p && (
          <>
            <span>
              {SKY_NAMES[p.sky]}, {Math.round(p.temp)} °C
            </span>
            <span className="counts">{residents(b).map((s) => `${p.counts[s]} ${SPECIES_NAMES[s].toLowerCase()}`).join(', ')}</span>
            {p.burning && <span className="alert">Đang cháy</span>}
          </>
        )}
      </button>
    );
  });
}
