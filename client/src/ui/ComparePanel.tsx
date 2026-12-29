import { DAYS_PER_YEAR, TICKS_PER_DAY } from '../sim/config';
import { SEASON_NAMES, SPECIES_NAMES, seasonOf, yearOf } from '../sim/calendar';
import { ALL_SPECIES, type Species } from '../sim/types';
import type { ValleyInfo } from '../worker/storage';

const alive = (v: ValleyInfo) => ALL_SPECIES.filter((s) => v.counts[s] > 0).length;

/** Năm loài này biến mất, null nếu còn sống hoặc chưa từng có */
function lostIn(v: ValleyInfo, s: Species) {
  const list = v.story?.counts[s];
  if (!list || list.at(-1)! > 0) return null;
  let gone = list.length - 1;
  while (gone > 0 && list[gone - 1] === 0) gone--;
  return gone ? yearOf(v.story!.days[gone]) : null;
}

function Count({ v, s }: { v: ValleyInfo; s: Species }) {
  const lost = lostIn(v, s);
  if (lost !== null) return <span className="lost">mất năm {lost}</span>;
  return <strong>{v.counts[s] || '–'}</strong>;
}

function Lines({ pair, s, days }: { pair: ValleyInfo[]; s: Species; days: number }) {
  const max = Math.max(1, ...pair.flatMap((v) => v.story?.counts[s] ?? []));
  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
      {Array.from({ length: Math.min(40, Math.floor(days / DAYS_PER_YEAR)) }, (_, k) => {
        const x = ((k + 1) * DAYS_PER_YEAR * 100) / days;
        return <line key={k} x1={x} x2={x} y1="0" y2="32" vectorEffect="non-scaling-stroke" />;
      })}
      {pair.map((v, k) => (
        <polyline
          key={k}
          className={k ? 'b' : 'a'}
          vectorEffect="non-scaling-stroke"
          points={v.story!.counts[s]?.map((n, i) => `${((v.story!.days[i] / days) * 100).toFixed(2)},${(30 - (n / max) * 28).toFixed(1)}`).join(' ')}
        />
      ))}
    </svg>
  );
}

/** Đặt hai thế giới cạnh nhau: mỗi loài một dòng, hai đường cùng thang đo */
export function ComparePanel({ pair, onClose }: { pair: ValleyInfo[]; onClose: () => void }) {
  const days = Math.max(1, ...pair.map((v) => v.story!.days.at(-1)!));
  const species = ALL_SPECIES.filter((s) => pair.some((v) => v.story!.counts[s]));
  return (
    <section className="compare" role="dialog" aria-label="So sánh hai thế giới">
      <header>
        <h2>So sánh hai thế giới</h2>
        <button autoFocus onClick={onClose}>
          Đóng
        </button>
      </header>
      <div className="line heads">
        <span>Số con qua các năm, cộng bốn bản đồ</span>
        {pair.map((v, k) => {
          const day = v.tick / TICKS_PER_DAY;
          return (
            <p key={k} className={k ? 'b' : 'a'}>
              <strong>Hạt giống {v.seed}</strong>
              {SEASON_NAMES[seasonOf(day)]}, năm {yearOf(day)}
              <br />
              Còn {alive(v)} loài
            </p>
          );
        })}
      </div>
      <div className="lines">
        {species.map((s) => (
          <div key={s} className="line">
            <span>{SPECIES_NAMES[s]}</span>
            <Lines pair={pair} s={s} days={days} />
            {pair.map((v, k) => (
              <Count key={k} v={v} s={s} />
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
