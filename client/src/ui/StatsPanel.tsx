import { useMemo, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { BIOMES, residents, type Biome } from '../sim/biomes';
import { SEASON_NAMES, inDays, nameIn, seasonOf, yearOf } from '../sim/calendar';
import { DAYS_PER_SEASON, DAYS_PER_YEAR } from '../sim/config';
import { mainPrey, type WorldEvent } from '../sim/events';
import { deathsOf, sumUp, type Row, type Tally } from '../sim/ledger';
import { DEATHS } from '../sim/tell';
import type { Sample, Species } from '../sim/types';
import { sim, type UiState } from '../worker/client';
import { ALL_GENES, type Genes } from '../sim/genes';
import type { Stats } from '../worker/protocol';
import { traitName, traitText } from './AnimalCard';
import { EventItem } from './EventItem';

const RANGES = [
  { days: DAYS_PER_SEASON, label: 'Một mùa' },
  { days: DAYS_PER_YEAR, label: 'Một năm' },
  { days: DAYS_PER_YEAR * 3, label: 'Ba năm' },
  { days: Infinity, label: 'Tất cả' },
];
const FEW_EVENTS = 4;

const vn = (v: number, digits = 0) => v.toLocaleString('vi', { maximumFractionDigits: digits });
const ranked = <K extends string>(counts: Partial<Record<K, number>>) => (Object.entries(counts) as [K, number][]).sort((a, b) => b[1] - a[1]);
const lower = (s: Species, biome: Biome) => nameIn(s, biome).toLowerCase();

/** `day` là lúc hết ngày, nên lùi lại một chút để ra đúng ngày vừa qua */
function when(day: number) {
  const d = Math.max(0, day - 0.01);
  return `ngày ${Math.floor(inDays(d % DAYS_PER_SEASON)) + 1} ${SEASON_NAMES[seasonOf(d)].toLowerCase()}, năm ${yearOf(d)}`;
}
const spell = (r: { from: number; to: number }) => (r.to - r.from <= 1 ? when(r.to) : `${when(r.from + 0.02)} tới ${when(r.to)}`);

function tell(e: WorldEvent, biome: Biome) {
  const name = nameIn(e.species, biome);
  if (e.kind === 'crash') return `${name} giảm mạnh, từ ${e.before} còn ${e.after} con.`;
  if (e.kind === 'extinct') return `${name} không còn con nào, lúc đông nhất có ${e.before} con.`;
  if (e.kind === 'boom') return `${name} bùng nổ, từ ${e.before} lên ${e.after} con.`;
  if (e.kind === 'recover') return `${name} phục hồi, từ ${e.before} lên ${e.after} con.`;
  if (e.kind === 'return') return `${name} trở lại với ${e.after} con.`;
  return `Mất cân bằng: mỗi ${lower(e.species, biome)} chỉ còn ${vn(e.after, 1)} ${lower(e.prey!, biome)} để săn, thường ngày là ${vn(e.before, 1)}.`;
}

interface Span {
  from: number;
  to: number;
  /** Ngày đang trỏ vào, chung cho mọi biểu đồ */
  at: number | null;
  onAt: (day: number | null) => void;
}

/** Khung biểu đồ: trục ngày chung, vạch chia mùa hoặc năm, và số đọc được ở chỗ đang trỏ */
function Plot({ title, reading, top, bottom, span, shade, children }: { title: ReactNode; reading: string; top: string; bottom: string; span: Span; shade?: WorldEvent | null; children: ReactNode }) {
  const { from, to, at, onAt } = span;
  const x = (day: number) => ((day - from) / (to - from)) * 1000;
  const years = (to - from) / DAYS_PER_YEAR;
  const every = years <= 1 ? DAYS_PER_SEASON : DAYS_PER_YEAR * Math.ceil(years / 6);
  const marks: number[] = [];
  for (let d = Math.ceil(from / every) * every; d < to; d += every) marks.push(d);
  const point = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    onAt(Math.min(to, Math.max(from + 0.01, from + ((e.clientX - box.left) / box.width) * (to - from))));
  };
  const key = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (!step) return;
    e.preventDefault();
    onAt(Math.min(to, Math.max(from + 1, (at === null ? to : Math.ceil(at)) + (at === null ? 0 : step))));
  };
  return (
    <figure>
      <figcaption>
        <span>{title}</span>
        <strong>{reading}</strong>
      </figcaption>
      <div className="plot" tabIndex={0} role="img" aria-label={reading} onPointerMove={point} onPointerDown={point} onPointerLeave={() => onAt(null)} onBlur={() => onAt(null)} onKeyDown={key}>
        <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
          {shade && shade.to > from && <rect className="shade" x={x(Math.max(from, shade.from))} width={x(shade.to) - x(Math.max(from, shade.from))} y="0" height="100" />}
          {marks.map((d) => (
            <line key={d} className="grid" x1={x(d)} x2={x(d)} y1="0" y2="100" vectorEffect="non-scaling-stroke" />
          ))}
          {children}
          {at !== null && <line className="cross" x1={x(at)} x2={x(at)} y1="0" y2="100" vectorEffect="non-scaling-stroke" />}
        </svg>
        <i className="top">{top}</i>
        <i className="bottom">{bottom}</i>
      </div>
      <div className="days" aria-hidden="true">
        {marks.filter((d) => x(d) < 900).map((d) => (
          <span key={d} style={{ left: `${x(d) / 10}%` }}>
            {years <= 1 ? SEASON_NAMES[seasonOf(d)].replace(/^Mùa /, '') : `Năm ${yearOf(d)}`}
          </span>
        ))}
      </div>
    </figure>
  );
}

const within = <T extends { to: number }>(list: T[], at: number | null) => (at === null ? list.at(-1) : list.find((r) => r.to >= at - 1e-6)) ?? list.at(-1);

function CountPlot({ history, species, biome, span, shade }: { history: Sample[]; species: Species; biome: Biome; span: Span; shade?: WorldEvent | null }) {
  const max = Math.max(1, ...history.map((h) => h.counts[species]));
  const points = history.map((h) => `${((h.day - span.from) / (span.to - span.from)) * 1000},${98 - (h.counts[species] / max) * 94}`);
  const now = span.at === null ? history.at(-1)! : (history.find((h) => h.day >= span.at! - 1e-6) ?? history.at(-1)!);
  return (
    <Plot title={`Số ${lower(species, biome)}`} reading={`${now.counts[species]} con, ${when(now.day)}`} top={String(max)} bottom="0" span={span} shade={shade}>
      <polyline points={points.join(' ')} style={{ stroke: `var(--${species})` }} vectorEffect="non-scaling-stroke" />
    </Plot>
  );
}

/** Các cột rộng theo độ dài từng khoảng, vì sổ cũ đã gộp theo mùa hay năm; độ cao tính theo mỗi ngày */
function Bars({ rows, span, value, base, scale, className }: { rows: Row[]; span: Span; value: (r: Row) => number; base: number; scale: number; className: string }) {
  const unit = 1000 / (span.to - span.from);
  return rows.map((r) => {
    const h = value(r) * scale;
    const left = Math.max(span.from, r.from);
    const width = (r.to - left) * unit;
    const gap = Math.min(3, width * 0.25);
    return <rect key={r.from} className={className} x={(left - span.from) * unit + gap / 2} width={width - gap} y={h > 0 ? base - h : base} height={Math.abs(h)} />;
  });
}

const gained = (t?: Tally) => (t ? t.born + t.came + t.called : 0);

function Change({ rows, species, span }: { rows: Row[]; species: Species; span: Span }) {
  const daily = (r: Row, n: number) => n / (r.to - r.from);
  const up = (r: Row) => daily(r, gained(r.species[species]));
  const down = (r: Row) => daily(r, r.species[species] ? deathsOf(r.species[species]) : 0);
  const max = Math.max(1, ...rows.flatMap((r) => [up(r), down(r)]));
  const r = within(rows, span.at)!;
  const t = r.species[species];
  return (
    <Plot
      title={
        <>
          <b className="key up" /> Sinh và tới thêm <b className="key down" /> Chết
        </>
      }
      reading={`Thêm ${gained(t)}, chết ${t ? deathsOf(t) : 0}, ${spell(r)}`}
      top={`+${vn(max)}`}
      bottom={`−${vn(max)}`}
      span={span}
    >
      <Bars rows={rows} span={span} value={up} base={49} scale={46 / max} className="up" />
      <Bars rows={rows} span={span} value={(r) => -down(r)} base={51} scale={46 / max} className="down" />
    </Plot>
  );
}

function Temperature({ rows, span }: { rows: Row[]; span: Span }) {
  const low = Math.floor(Math.min(...rows.map((r) => r.climate.low)));
  const high = Math.ceil(Math.max(...rows.map((r) => r.climate.high)));
  const y = (v: number) => 98 - ((v - low) / Math.max(1, high - low)) * 96;
  const x = (r: Row) => (((Math.max(r.from, span.from) + r.to) / 2 - span.from) / (span.to - span.from)) * 1000;
  const r = within(rows, span.at)!;
  const band = [...rows.map((r) => `${x(r)},${y(r.climate.high)}`), ...[...rows].reverse().map((r) => `${x(r)},${y(r.climate.low)}`)];
  return (
    <Plot title="Nhiệt độ, và mức thấp nhất tới cao nhất" reading={`${vn(r.climate.temp)} °C (${vn(r.climate.low)} tới ${vn(r.climate.high)})`} top={`${high}°`} bottom={`${low}°`} span={span}>
      <polygon className="band" points={band.join(' ')} />
      <polyline className="temp" points={rows.map((r) => `${x(r)},${y(r.climate.temp)}`).join(' ')} vectorEffect="non-scaling-stroke" />
    </Plot>
  );
}

function Rain({ rows, span }: { rows: Row[]; span: Span }) {
  const wet = (r: Row) => r.climate.rain + r.climate.snow;
  const max = Math.max(0.05, ...rows.map(wet));
  const r = within(rows, span.at)!;
  const pc = (v: number) => `${vn(v * 100)}%`;
  return (
    <Plot title="Mưa và tuyết, so với trút liên tục cả ngày" reading={`${pc(wet(r))}, đất ẩm ${pc(r.climate.soil)}`} top={pc(max)} bottom="0%" span={span}>
      <Bars rows={rows} span={span} value={wet} base={99} scale={95 / max} className="rain" />
    </Plot>
  );
}

type Log = Stats['evolution'][number]['log'];
/** Sổ ghi vài ngày một lần, nên lấy lần ghi gần nhất tính tới ngày đang trỏ */
const lastBefore = (log: Log, day: number) => log.filter((e) => e.day <= day + 1e-6).at(-1);

/** Đường gen của một loài; quãng loài vắng mặt thì để hở */
function traces(log: Log, species: Species, g: keyof Genes, x: (day: number) => number, y: (v: number) => number) {
  const parts: string[][] = [[]];
  for (const { day, means } of log) {
    const m = means[species];
    if (m) parts.at(-1)!.push(`${x(day)},${y(m[g])}`);
    else if (parts.at(-1)!.length) parts.push([]);
  }
  return parts.filter((p) => p.length > 1).map((p) => p.join(' '));
}

/** Gen trung bình của một loài từ ngày đầu, mỗi bản đồ một đường; bảng bên dưới vừa là chú giải vừa là số đọc được */
function Evolution({ evolution, species, biome }: { evolution: Stats['evolution']; species: Species; biome: Biome }) {
  const [at, onAt] = useState<number | null>(null);
  const homes = evolution.filter((e) => residents(e.biome).includes(species) && e.log.length > 0);
  const from = Math.min(...homes.map((e) => e.log[0].day));
  const to = Math.max(...homes.map((e) => e.log.at(-1)!.day));
  if (!homes.length || to <= from) return <p className="note">Vài ngày nữa sẽ có số liệu về gen.</p>;
  const span: Span = { from, to, at, onAt };
  const day = at ?? to;
  const all = homes.flatMap((e) => e.log.flatMap(({ means }) => (means[species] ? ALL_GENES.map((g) => means[species]![g]) : [])));
  // Ba hình dùng chung một thang để so được với nhau; mức thường luôn ở giữa.
  const reach = Math.max(0.1, ...all.map((v) => Math.abs(v - 1)));
  const x = (d: number) => ((d - from) / (to - from)) * 1000;
  const y = (v: number) => 50 - ((v - 1) / reach) * 47;
  const signed = (v: number) => `${v > 1.005 ? '+' : v < 0.995 ? '−' : ''}${Math.abs(Math.round((v - 1) * 100))}%`;
  const own = homes.find((e) => e.biome === biome);
  const here = own && lastBefore(own.log, day)?.means[species];
  // Đường của bản đồ đang xem nằm trên cùng.
  const drawn = [...homes].sort((p, q) => Number(p.biome === biome) - Number(q.biome === biome));
  return (
    <>
      <div className="trio">
        {ALL_GENES.map((g) => (
          <Plot key={g} title={traitName(g, species)} reading={here ? cap(traitText(g, here[g])) : 'Đang vắng mặt'} top={`+${Math.round(reach * 100)}%`} bottom={`−${Math.round(reach * 100)}%`} span={span}>
            <line className="usual" x1="0" x2="1000" y1="50" y2="50" vectorEffect="non-scaling-stroke" />
            {drawn.flatMap((e) =>
              traces(e.log, species, g, x, y).map((points, k) => <polyline key={`${e.biome}${k}`} className={`land ${e.biome}${e.biome === biome ? ' own' : ''}`} points={points} vectorEffect="non-scaling-stroke" />),
            )}
          </Plot>
        ))}
      </div>
      <div className="scroll">
        <table className="lands">
          <thead>
            <tr>
              <th>{cap(when(day))}</th>
              {ALL_GENES.map((g) => (
                <th key={g}>{traitName(g, species)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {homes.map((e) => {
              const m = lastBefore(e.log, day)?.means[species];
              return (
                <tr key={e.biome} className={e.biome === biome ? 'on' : undefined}>
                  <th>
                    <svg viewBox="0 0 28 8" aria-hidden="true">
                      <line className={`land ${e.biome}`} x1="0" x2="28" y1="4" y2="4" />
                    </svg>
                    {BIOMES[e.biome].name}
                  </th>
                  {m ? ALL_GENES.map((g) => <td key={g}>{signed(m[g])}</td>) : <td colSpan={3}>đang vắng mặt</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="note">Trung bình cả loài so với mức thường. Đàn ít con thì gen đổi nhiều do may rủi.</p>
    </>
  );
}

function BarList({ title, items }: { title: string; items: [string, number][] }) {
  const max = Math.max(1, ...items.map(([, n]) => n));
  return (
    <section>
      <h3>{title}</h3>
      <dl className="bars">
        {items.map(([label, n]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              <i style={{ width: `${(n / max) * 100}%` }} />
              <span>{n}</span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function StatsPanel({ state }: { state: UiState }) {
  const { stats } = state;
  const biome = state.world!.biome;
  const [range, setRange] = useState(DAYS_PER_YEAR);
  const [chosen, setChosen] = useState<Species | null>(null);
  const [event, setEvent] = useState<WorldEvent | null>(null);
  const [asked, setAsked] = useState<string | null>(null);
  const [every, setEvery] = useState(false);
  const [at, onAt] = useState<number | null>(null);
  const ready = stats?.biome === biome && stats.history.length > 1 ? stats : null;
  const kinds = residents(biome);
  const species = chosen && kinds.includes(chosen) ? chosen : kinds[0];

  const view = useMemo(() => {
    if (!ready) return null;
    const to = ready.history.at(-1)!.day;
    const from = Math.max(ready.history[0].day - 1, to - range);
    const rows = ready.rows.filter((r) => r.to > from + 1e-6);
    return { from, to, rows, history: ready.history.filter((h) => h.day >= from), total: sumUp(rows, from, to), events: ready.events.filter((e) => e.to > from).reverse() };
  }, [ready, range]);

  const prey = ready && mainPrey(ready.rows, species);
  const body = () => {
    if (!ready || !view) return <p className="empty">Thế giới này còn mới. Qua ngày đầu tiên sẽ có số liệu.</p>;
    const { from, to, rows, history, total, events } = view;
    const span: Span = { from, to, at, onAt };
    const t = total?.species[species];
    const hunter = t && ranked(t.by)[0]?.[0];
    const other = prey ?? hunter;
    const starts = ready.rows[0]?.from ?? to;
    const c = total?.climate;
    const days = (share: number) => vn(share * inDays(total!.to - total!.from), 1);
    return (
      <div className="lines">
        {starts > ready.history[0].day && starts > from && <p className="note">Sinh, chết và thời tiết chỉ được ghi từ {when(starts + 0.02)}. Số con thì có từ đầu.</p>}

        <h3>Đáng chú ý</h3>
        {events.length === 0 && <p className="note">Không có biến động lớn trong khoảng này.</p>}
        <ul className="events">
          {(every ? events : events.slice(0, FEW_EVENTS)).map((e) => {
            const on = event?.species === e.species && event.from === e.from && event.kind === e.kind;
            const key = `${e.kind}${e.species}${e.from}`;
            const show = () => {
              setEvent(e);
              setChosen(e.species);
            };
            return (
              <EventItem
                key={key}
                event={e}
                stats={ready}
                biome={biome}
                day={cap(when(e.to))}
                text={tell(e, biome)}
                shown={on}
                open={asked === key}
                onShow={on ? () => setEvent(null) : show}
                onOpen={() => {
                  setAsked(asked === key ? null : key);
                  if (asked !== key) show();
                }}
              />
            );
          })}
        </ul>
        {events.length > FEW_EVENTS && (
          <button className="more" onClick={() => setEvery(!every)}>
            <u>{every ? 'Thu gọn' : `Xem cả ${events.length} sự kiện`}</u>
          </button>
        )}

        {total && (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {['Loài', 'Lúc đầu', 'Sinh', 'Tới thêm', 'Chết', 'Lúc cuối', 'Chết nhiều nhất vì'].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {kinds.map((s) => {
                  const r = total.species[s];
                  const [top] = r ? ranked(r.died) : [];
                  return (
                    r && (
                      <tr key={s} className={s === species ? 'on' : undefined}>
                        <th>
                          <button aria-pressed={s === species} onClick={() => setChosen(s)}>
                            {nameIn(s, biome)}
                          </button>
                        </th>
                        <td>{r.from}</td>
                        <td>{r.born}</td>
                        <td>{r.came + r.called}</td>
                        <td>{deathsOf(r)}</td>
                        <td>{r.to}</td>
                        <td>{top ? `${DEATHS[top[0]]} (${top[1]})` : 'không con nào'}</td>
                      </tr>
                    )
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <h3>{nameIn(species, biome)}</h3>
        <div className="pair">
          <CountPlot history={history} species={species} biome={biome} span={span} shade={event?.species === species ? event : null} />
          {rows.length > 0 && <Change rows={rows} species={species} span={span} />}
        </div>
        {t && deathsOf(t) > 0 && (
          <div className="pair">
            <BarList title={`Chết vì đâu (${deathsOf(t)} con)`} items={ranked(t.died).map(([k, n]) => [cap(DEATHS[k]), n])} />
            {hunter && <BarList title="Bị loài nào săn" items={ranked(t.by).map(([k, n]) => [nameIn(k, biome), n])} />}
          </div>
        )}
        <h3>Gen của {lower(species, biome)} từ ngày đầu{ready.evolution.filter((e) => residents(e.biome).includes(species)).length > 1 && ', so các bản đồ'}</h3>
        <Evolution key={species} evolution={ready.evolution} species={species} biome={biome} />
        {other && (
          <>
            <h3>{prey ? `${nameIn(species, biome)} và con mồi chính` : `${nameIn(species, biome)} và loài săn nhiều nhất`}</h3>
            <div className="pair">
              <CountPlot history={history} species={species} biome={biome} span={span} />
              <CountPlot history={history} species={other} biome={biome} span={span} />
            </div>
          </>
        )}

        {c && rows.length > 0 && (
          <>
            <h3>Trời đất</h3>
            <div className="pair">
              <Temperature rows={rows} span={span} />
              <Rain rows={rows} span={span} />
            </div>
            <p className="note">
              Hạn {days(c.drought)} ngày, bão {days(c.storm)} ngày. {c.burnt ? `Cháy ${vn(c.burnt)} ô đất` : 'Không có cháy'}. Băng phủ trung bình {vn(c.ice * 100)}% mặt nước.
            </p>
          </>
        )}
      </div>
    );
  };

  return (
    <section className="stats" aria-label="Thống kê">
      <header>
        <h2>Thống kê: {BIOMES[biome].name}</h2>
        <button onClick={() => sim.toggleStats()}>Đóng</button>
      </header>
      <div className="ranges" role="group" aria-label="Khoảng thời gian">
        {RANGES.map((r) => (
          <button key={r.label} aria-pressed={range === r.days} onClick={() => setRange(r.days)}>
            {r.label}
          </button>
        ))}
      </div>
      {body()}
    </section>
  );
}
