import { useMemo } from 'react';
import type { Biome } from '../sim/biomes';
import { DAYS_PER_SEASON } from '../sim/config';
import type { WorldEvent } from '../sim/events';
import { explain } from '../sim/explain';
import { NO_RECORD, basis, headline, noRoot, tellCause, tellRoot } from '../sim/tell';
import type { Stats } from '../worker/protocol';

interface Props {
  event: WorldEvent;
  stats: Stats;
  biome: Biome;
  day: string;
  text: string;
  /** Đang tô khoảng này trên biểu đồ */
  shown: boolean;
  open: boolean;
  onShow: () => void;
  onOpen: () => void;
}

/** Một sự kiện, câu tóm tắt vì sao, và bằng chứng khi mở ra */
export function EventItem({ event, stats, biome, day, text, shown, open, onShow, onOpen }: Props) {
  const why = useMemo(() => explain(event, stats.history, stats.rows), [event, stats]);
  return (
    <li className={open ? 'open' : undefined}>
      <button className={event.kind} aria-pressed={shown} onClick={onShow}>
        <span>{day}</span>
        <b>
          {text} {why && <em>{headline(why, biome)}</em>}
        </b>
      </button>
      <button className="ask" aria-expanded={open} onClick={onOpen}>
        <u>{open ? 'Đóng lại' : 'Vì sao?'}</u>
      </button>
      {open && (
        <div className="why">
          {!why && <p>{NO_RECORD}</p>}
          {why && (
            <>
              <ol>
                {why.causes.map((c) => {
                  const none = noRoot(c, biome);
                  return (
                    <li key={`${c.kind}${c.death}${c.by}`}>
                      <div>
                        <strong>{Math.round(c.share * 100)}%</strong>
                        <i>
                          <i style={{ width: `${c.share * 100}%` }} />
                        </i>
                      </div>
                      <div>
                        <p>{tellCause(c, biome)}.</p>
                        {c.roots.slice(0, 3).map((r) => (
                          <p key={r.kind} className="root">
                            {tellRoot(r, biome, why.to - why.from)}.
                          </p>
                        ))}
                        {none && <p className="root">{none}.</p>}
                      </div>
                    </li>
                  );
                })}
              </ol>
              <p className="note">
                {basis(why, event)}
                {why.to - why.from > event.to - event.from + DAYS_PER_SEASON && ' Sổ lúc đó đã gộp theo mùa hoặc năm, nên số đếm rộng hơn sự kiện.'}
              </p>
            </>
          )}
        </div>
      )}
    </li>
  );
}
