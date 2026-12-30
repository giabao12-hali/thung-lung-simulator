import { useMemo } from 'react';
import { ALL_BIOMES, BIOMES, type Biome } from '../sim/biomes';
import { inDays, seasonOf } from '../sim/calendar';
import { REGION, TICKS_PER_DAY } from '../sim/config';
import { airAt, forecast, massesAt, pressureAt, stormNumber, type Active } from '../sim/region';
import type { Sky } from '../sim/types';
import { sim, type UiState } from '../worker/client';

const { width: W, height: H, coast: COAST } = REGION;
const CELL = 25;
const EVERY = 4;

/** Các đường đẳng áp, mỗi EVERY hPa một đường (marching squares) */
function isobars(list: Active[]): string {
  const nx = W / CELL;
  const ny = Math.ceil(H / CELL);
  const p: number[] = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) p.push(pressureAt(list, i * CELL, j * CELL));
  let d = '';
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = p[j * (nx + 1) + i];
      const b = p[j * (nx + 1) + i + 1];
      const c = p[(j + 1) * (nx + 1) + i + 1];
      const e = p[(j + 1) * (nx + 1) + i];
      const low = Math.min(a, b, c, e);
      const high = Math.max(a, b, c, e);
      for (let v = Math.ceil(low / EVERY) * EVERY; v < high; v += EVERY) {
        const at: string[] = [];
        const cut = (u: number, w: number, x0: number, y0: number, x1: number, y1: number) => {
          if (u < v === w < v) return;
          const t = (v - u) / (w - u);
          at.push(`${((i + x0 + (x1 - x0) * t) * CELL).toFixed(0)} ${((j + y0 + (y1 - y0) * t) * CELL).toFixed(0)}`);
        };
        cut(a, b, 0, 0, 1, 0);
        cut(b, c, 1, 0, 1, 1);
        cut(c, e, 1, 1, 0, 1);
        cut(e, a, 0, 1, 0, 0);
        for (let k = 0; k + 1 < at.length; k += 2) d += `M${at[k]}L${at[k + 1]}`;
      }
    }
  }
  return d;
}

const COASTLINE = (() => {
  let d = `M${W} 0`;
  for (let y = 0; y <= H; y += 38) d += `L${(COAST + Math.sin(y * 0.013) * 26 + Math.sin(y * 0.041) * 10).toFixed(0)} ${y}`;
  return `${d}L${W} ${H}Z`;
})();

const hours = (days: number) => Math.max(1, Math.round(inDays(days) * 24));

/** Câu dự báo cho một bản đồ */
export function outlook(seed: number, day: number, biome: Biome, sky: Sky): string {
  const f = forecast(seed, day, biome, sky === 'drought' ? 'drought' : sky === 'clear' ? 'dry' : 'wet');
  if (!f) return sky === 'clear' ? 'Từ giờ tới mai không có mưa lớn kéo đến.' : 'Trời còn như thế này tới mai.';
  const when = `Khoảng ${hours(f.after)} giờ nữa`;
  if (f.kind === 'clear') return `${when} thì tạnh.`;
  if (f.kind === 'drought') return `${when} áp cao nóng khô đè xuống, hạn bắt đầu.`;
  if (f.kind === 'storm') {
    const name = f.lead?.kind === 'sea' ? `bão số ${stormNumber(seed, f.lead)}` : 'bão';
    return hours(f.stormAfter!) - hours(f.after) < 3 ? `${when} ${name} tới.` : `${when} có mưa, khoảng ${hours(f.stormAfter!)} giờ nữa ${name} tới.`;
  }
  return `${when} có ${seasonOf(day + f.after) === 3 ? 'tuyết' : 'mưa'}.`;
}

export function RegionMap({ state, small }: { state: UiState; small: boolean }) {
  const { seed, biome: here } = state.world!;
  const day = state.clock / TICKS_PER_DAY;
  const { list, lines } = useMemo(() => {
    const list = massesAt(seed, day);
    return { list, lines: isobars(list) };
  }, [seed, day]);
  const labels = list.filter((a) => a.amp > 3 && a.x > 20 && a.x < W - 20 && a.y > 20 && a.y < H - 20);
  return (
    <section className={small ? 'region small' : 'region'} aria-label="Bản đồ vùng">
      <div className="map">
        <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
          <defs>
            <radialGradient id="cloud">
              <stop offset="0" stopColor="#eef3f2" stopOpacity="0.85" />
              <stop offset="1" stopColor="#eef3f2" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="cold">
              <stop offset="0" stopColor="#7fb0de" stopOpacity="0.5" />
              <stop offset="1" stopColor="#7fb0de" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="ridge">
              <stop offset="0" stopColor="#e8a94f" stopOpacity="0.55" />
              <stop offset="1" stopColor="#e8a94f" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width={W} height={H} fill="#4d5f45" />
          <path d={COASTLINE} fill="#2f5a6b" />
          {list.map(({ mass, x, y, amp }) => (
            <circle key={mass.id} cx={x} cy={y} r={mass.r * 1.7} fill={`url(#${mass.kind === 'cold' || mass.kind === 'ridge' ? mass.kind : 'cloud'})`} opacity={Math.min(1, amp / 18)} />
          ))}
          <path d={lines} className="isobars" />
          {ALL_BIOMES.map((b) => {
            const { x, y } = BIOMES[b].geo;
            const { angle, wind } = airAt(seed, day, b);
            const long = 30 + Math.min(1.6, wind) * 40;
            return (
              <g key={b} transform={`translate(${x} ${y}) rotate(${(angle * 180) / Math.PI})`} className="wind">
                <circle r="11" />
                <path d={`M20 0h${long}m-16 -12l16 12l-16 12`} />
              </g>
            );
          })}
          {labels.map(({ mass, x, y }) => (
            <text key={mass.id} x={x} y={y + 14} className={mass.kind}>
              {mass.kind === 'sea' ? `Bão ${stormNumber(seed, mass)}` : mass.kind === 'low' ? 'T' : 'C'}
            </text>
          ))}
        </svg>
        {ALL_BIOMES.map((b) => (
          <button key={b} aria-pressed={!state.overview && b === here} style={{ left: `${(BIOMES[b].geo.x / W) * 100}%`, top: `${(BIOMES[b].geo.y / H) * 100}%` }} onClick={() => sim.visit(b)}>
            {BIOMES[b].name}
          </button>
        ))}
      </div>
      <p>T là áp thấp mang mưa, C là áp cao. Nét mảnh là đường đẳng áp: chỗ nào sít nhau thì gió mạnh. Biển ở phía đông.</p>
    </section>
  );
}
