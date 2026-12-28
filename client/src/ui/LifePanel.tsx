import { useState } from 'react';
import { SEASON_NAMES, seasonOf, yearOf } from '../sim/calendar';
import type { Life, Relative } from '../sim/lineage';
import type { Biome } from '../sim/biomes';
import { sim } from '../worker/client';
import type { LovedOne } from '../worker/protocol';

const SHOWN = 10;

function Kin({ who, biome }: { who: Relative; biome?: Biome }) {
  return (
    <button
      className={who.alive ? 'kin' : 'kin dead'}
      aria-label={`${who.name}, ${who.female ? 'cái' : 'đực'}${who.alive ? '' : ', đã chết'}`}
      onClick={() => sim.select(who.id, biome)}
    >
      {who.name}
    </button>
  );
}

function Row({ label, list }: { label: string; list: Relative[] }) {
  const [all, setAll] = useState(false);
  if (!list.length) return null;
  const shown = all ? list : list.slice(0, SHOWN);
  return (
    <div className="kinrow">
      <dt>{label}</dt>
      <dd>
        {shown.map((r) => (
          <Kin key={r.id} who={r} />
        ))}
        {list.length > shown.length && (
          <button className="kin more" onClick={() => setAll(true)}>
            thêm {list.length - shown.length} con
          </button>
        )}
      </dd>
    </div>
  );
}

function Family({ life }: { life: Life }) {
  const { mother, father, grandparents, siblings, children } = life;
  const known = mother || father;
  const from = life.origin === 'start' ? 'Có mặt từ ngày đầu.' : life.origin === 'migrant' ? 'Từ ngoài núi tới.' : 'Không còn nhớ được cha mẹ.';
  return (
    <>
      <dl>
        <Row label="Ông bà" list={grandparents} />
        <Row label="Mẹ" list={mother ? [mother] : []} />
        <Row label="Cha" list={father ? [father] : []} />
        <Row label="Cùng lứa" list={siblings} />
        <Row label="Con" list={children} />
      </dl>
      <p>
        {!known && `${from} `}
        {life.generation > 1 && `Đời thứ ${life.generation}. `}
        {life.descendants > 0 ? `${life.descendants} con cháu còn sống.` : children.length ? 'Không còn con cháu nào sống.' : 'Chưa có con.'}
      </p>
      {[...grandparents, ...siblings, ...children, mother, father].some((r) => r && !r.alive) && <p>Tên mờ là đã chết.</p>}
    </>
  );
}

/** Ngày của những con có từ đầu có thể âm, nhưng chuyện thì luôn xảy ra sau ngày 0. */
const when = (day: number) => `${SEASON_NAMES[seasonOf(day)]} ${yearOf(day)}`;

function Story({ life }: { life: Life }) {
  const sums = [
    life.winters && `qua ${life.winters} mùa đông`,
    life.escapes && `thoát thú săn ${life.escapes} lần`,
    life.kills && `bắt được ${life.kills} con mồi`,
  ].filter(Boolean);
  const text = sums.join(', ');
  return (
    <>
      {text && <p className="sums">{text[0].toUpperCase() + text.slice(1)}.</p>}
      {life.events.length === 0 && <p>Chưa có chuyện gì đáng kể.</p>}
      <ol>
        {life.events.map((e, i) => (
          <li key={life.events.length - i} className={e.kind}>
            <span>{when(e.day)}</span>
            {e.text}
            {e.times > 1 && ` ${e.times} lần`}
          </li>
        ))}
      </ol>
    </>
  );
}

export function LifePanel({ life }: { life: Life }) {
  // Màn hình nhỏ thì để thu gọn sẵn.
  const [tab, setTab] = useState<'family' | 'story' | null>(window.innerWidth > 760 ? 'family' : null);
  const flip = (to: 'family' | 'story') => setTab(tab === to ? null : to);
  return (
    <div className="bio">
      <div className="tabs">
        <button aria-expanded={tab === 'family'} onClick={() => flip('family')}>
          Gia phả
        </button>
        <button aria-expanded={tab === 'story'} onClick={() => flip('story')}>
          Chuyện đời
        </button>
      </div>
      {tab === 'family' && <Family key={life.id} life={life} />}
      {tab === 'story' && <Story life={life} />}
    </div>
  );
}

/** Tên con vật; bấm "Đổi tên" thì thành ô nhập. */
export function NameTag({ life }: { life: Life }) {
  const [draft, setDraft] = useState<string | null>(null);
  if (draft === null) {
    return (
      <div className="nametag">
        <h2>{life.name}</h2>
        <button onClick={() => setDraft(life.name)}>Đổi tên</button>
      </div>
    );
  }
  return (
    <form
      className="nametag"
      onSubmit={(e) => {
        e.preventDefault();
        if (draft.trim() !== life.name) sim.rename(life.id, draft);
        setDraft(null);
      }}
      onKeyDown={(e) => {
        // Esc ở đây chỉ thôi đổi tên, không bỏ chọn con vật.
        e.stopPropagation();
        if (e.key === 'Escape') setDraft(null);
      }}
    >
      <input aria-label="Tên mới, để trống để lấy lại tên cũ" autoFocus maxLength={24} value={draft} onFocus={(e) => e.target.select()} onChange={(e) => setDraft(e.target.value)} />
      <button type="submit">Lưu</button>
    </form>
  );
}

/** Danh sách những con được yêu thích, hiện khi chưa chọn con nào */
export function LovedList({ loved }: { loved: LovedOne[] }) {
  return (
    <section className="loved" aria-label="Những con bạn yêu thích">
      <h2>Yêu thích</h2>
      <div>
        {loved.map((r) => (
          <Kin key={`${r.biome}${r.id}`} who={r} biome={r.biome} />
        ))}
      </div>
    </section>
  );
}
