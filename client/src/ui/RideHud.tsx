import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { look, pose, stick } from '../scene/Rider';
import { SEASON_NAMES, nameIn, seasonOf, yearOf } from '../sim/calendar';
import type { Biome } from '../sim/biomes';
import type { Chances, Courtship, Heir, Peril } from '../sim/ride';
import { SIZE, TICKS_PER_DAY } from '../sim/config';
import { ALL_SPECIES, State } from '../sim/types';
import { narrow, sim, type UiState, type WorldInfo } from '../worker/client';
import { ANIMAL_STRIDE } from '../worker/protocol';
import { EATING, Gauge, age, doing } from './AnimalCard';

const touch = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && narrow());

/** Việc do người chơi điều khiển thì gọi đúng tên, không kể như con vật tự quyết */
const BY_HAND: Partial<Record<State, string>> = { [State.Wander]: 'Đang đi', [State.Flee]: 'Đang chạy', [State.Alert]: 'Đứng im', [State.Drink]: 'Đang uống', [State.Hide]: 'Đang nấp trong hang', [State.Mate]: 'Đang làm quen' };

const BONDS: Record<Heir['bond'], string> = { child: 'Con', grandchild: 'Cháu', mate: 'Bạn đời đang mang con của nó' };
const wait = (days: number) => `${Math.max(0.1, days).toFixed(1).replace('.', ',')} ngày`;

/** Chuyện con cái đang tới đâu, nói bằng một câu */
function family(love: Courtship, female: boolean) {
  if (love.progress > 0) return null;
  if (love.expecting) return `${love.expecting} đang mang con của bạn`;
  if (love.bar === 'young') return `Còn non, ${wait(love.days)} nữa thì lớn`;
  if (love.bar === 'pregnant') return `Đang mang thai, ${wait(love.days)} nữa thì sinh`;
  if (love.bar === 'resting') return `Vừa sinh, ${wait(love.days)} nữa mới kết đôi lại được`;
  if (love.bar === 'weak') return 'Ăn thêm cho khỏe rồi mới kết đôi được';
  if (love.bar === 'season') return 'Đợi tới xuân mới kết đôi được';
  if (love.bar === 'crowd') return 'Chỗ này đông quá, tới chỗ thưa hơn để kết đôi';
  if (love.bar === 'alone') return `Không còn con ${female ? 'đực' : 'cái'} nào hợp để kết đôi`;
  return love.near ? null : 'Tới gần bạn đời để kết đôi';
}

/** Ô gần nhất thỏa điều kiện, tính từ chỗ đang đứng */
function nearest(ok: (tile: number) => boolean) {
  let best = -1;
  let near = Infinity;
  for (let i = 0; i < SIZE * SIZE; i++) {
    if (!ok(i)) continue;
    const d = Math.hypot((i % SIZE) + 0.5 - pose.x, Math.floor(i / SIZE) + 0.5 - pose.z);
    if (d < near) [near, best] = [d, i];
  }
  return best < 0 ? null : { x: (best % SIZE) + 0.5, z: Math.floor(best / SIZE) + 0.5 };
}

/** Mũi tên chỉ hướng, tính theo góc camera đang nhìn */
function Compass({ label, find }: { label: string; find: () => { x: number; z: number } | null }) {
  const arrow = useRef<HTMLElement>(null);
  const text = useRef<HTMLElement>(null);
  const search = useRef(find);
  useEffect(() => {
    search.current = find;
  });
  useEffect(() => {
    let at: ReturnType<typeof find> = null;
    let looked = -Infinity;
    let frame = requestAnimationFrame(function draw(now) {
      frame = requestAnimationFrame(draw);
      if (!pose.ready || !arrow.current || !text.current) return;
      if (now - looked > 400) [at, looked] = [search.current(), now];
      const far = at ? Math.hypot(at.x - pose.x, at.z - pose.z) : 0;
      const here = far < 1.2;
      text.current.textContent = !at ? 'không thấy' : here ? 'ngay đây' : `${Math.round(far)} bước`;
      arrow.current.style.visibility = at && !here ? 'visible' : 'hidden';
      if (at) arrow.current.style.transform = `rotate(${Math.atan2(at.z - pose.z, at.x - pose.x) - look.yaw}rad)`;
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <p className="compass">
      <i ref={arrow} aria-hidden="true">
        ↑
      </i>
      {label} <strong ref={text} />
    </p>
  );
}

const WARNINGS: Record<Peril, (who: string) => string> = {
  1: (who) => `Có ${who} ở gần`,
  2: (who) => `${who[0].toUpperCase()}${who.slice(1)} đang rình bạn`,
  3: (who) => `${who[0].toUpperCase()}${who.slice(1)} đang đuổi bạn! Rẽ gấp hoặc chạy về hang`,
};
const SAFE_MS = 2500;

/** Mũi tên quanh con thỏ chỉ về phía từng con thú săn nghe được, và một dòng báo ở phía trên */
function Danger({ biome }: { biome: Biome }) {
  const arrows = useRef<(HTMLElement | null)[]>([]);
  const [peril, setPeril] = useState<Peril | 0>(0);
  const [who, setWho] = useState('');
  const [safe, setSafe] = useState(false);
  useEffect(() => {
    let was: Peril | 0 = 0;
    let quiet = 0;
    let frame = requestAnimationFrame(function draw(now) {
      frame = requestAnimationFrame(draw);
      const { threats } = sim.live;
      arrows.current.forEach((el, k) => {
        if (!el) return;
        const t = pose.ready ? threats[k] : undefined;
        el.style.visibility = t ? 'visible' : 'hidden';
        if (!t) return;
        el.dataset.peril = String(t.peril);
        el.style.transform = `rotate(${Math.atan2(t.y - pose.z, t.x - pose.x) - look.yaw}rad)`;
      });
      const top = threats[0];
      const next = top?.peril ?? 0;
      if (top) setWho(nameIn(top.species, biome).toLowerCase());
      if (next !== was) {
        // Vừa bị đuổi mà giờ không còn con nào đuổi nữa.
        if (was === 3) quiet = now + SAFE_MS;
        if (next === 3) quiet = 0;
        was = next;
        setPeril(next);
      }
      setSafe(now < quiet);
    });
    return () => cancelAnimationFrame(frame);
  }, [biome]);
  return (
    <>
      {peril === 3 && <div className="chased" aria-hidden="true" />}
      <div className="ring" aria-hidden="true">
        {[0, 1, 2, 3].map((k) => (
          <i
            key={k}
            ref={(el) => {
              arrows.current[k] = el;
            }}
          />
        ))}
      </div>
      <p className="warning" role="status" data-peril={safe && peril < 3 ? 0 : peril}>
        {safe && peril < 3 ? 'Thoát rồi!' : peril > 0 && WARNINGS[peril as Peril](who)}
      </p>
    </>
  );
}

/** Đang lộ mình tới đâu, nói bằng lời */
function hiding(state: State, can: Chances) {
  if (state === State.Hide) return 'Trong hang, không con nào vào được';
  if (can.spent) return 'Hụt hơi, chưa chạy lại được';
  if (state === State.Flee) return 'Chạy rất ồn, dễ bị nghe thấy';
  if (can.cover > 0.6) return state === State.Wander ? 'Đi trong cỏ cao, đứng im sẽ kín hơn' : 'Nấp trong cỏ cao, khó bị thấy';
  return can.cover > 0.2 ? 'Cỏ che được một phần' : 'Chỗ trống, không có gì che';
}

/** Đứa con còn sống ở gần nhất */
function nearestOf(ids: number[]) {
  const { current } = sim.live;
  let best: { x: number; z: number } | null = null;
  let near = Infinity;
  for (let o = 0; o < current.length; o += ANIMAL_STRIDE) {
    if (!ids.includes(current[o])) continue;
    const d = Math.hypot(current[o + 2] - pose.x, current[o + 3] - pose.z);
    if (d < near) [near, best] = [d, { x: current[o + 2], z: current[o + 3] }];
  }
  return best;
}

/** Báo vài giây khi vừa có thêm con */
function Newborn({ count }: { count: number }) {
  const seen = useRef(count);
  const [born, setBorn] = useState(0);
  useEffect(() => {
    const more = count - seen.current;
    seen.current = count;
    if (more > 0) setBorn(more);
  }, [count]);
  useEffect(() => {
    if (!born) return;
    const timer = setTimeout(() => setBorn(0), 6000);
    return () => clearTimeout(timer);
  }, [born]);
  return (
    <p className="born" role="status">
      {born > 0 && `Bạn vừa có thêm ${born} con`}
    </p>
  );
}

const hasHole = (i: number) => (sim.live.fields?.[i * 4 + 3] ?? 0) > 0;

/** Bờ nước: ô đất nằm sát ô nước, hoặc chỗ cạn của sông */
function shores(world: WorldInfo) {
  const land = new Uint8Array(SIZE * SIZE);
  for (const i of world.land) land[i] = 1;
  return Uint8Array.from(land, (dry, i) => (dry && (world.river[i] || [1, -1, SIZE, -SIZE].some((d) => land[i + d] === 0)) ? 1 : 0));
}

function Stick() {
  const [at, setAt] = useState({ x: 0, y: 0 });
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const [x, y] = [(e.clientX - r.left - r.width / 2) / (r.width / 2), (e.clientY - r.top - r.height / 2) / (r.height / 2)];
    const k = 1 / Math.max(1, Math.hypot(x, y));
    stick.x = x * k;
    stick.y = -y * k;
    setAt({ x: x * k, y: y * k });
  };
  const free = () => {
    stick.x = stick.y = 0;
    setAt({ x: 0, y: 0 });
  };
  return (
    <div
      className="stick"
      aria-label="Cần điều khiển"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        move(e);
      }}
      onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && move(e)}
      onPointerUp={free}
      onPointerCancel={free}
    >
      <i style={{ transform: `translate(${at.x * 34}px, ${at.y * 34}px)` }} />
    </div>
  );
}

/** Con cùng loài đã lớn ở gần chỗ vừa chết nhất */
function another(id: number): number | null {
  const { current } = sim.live;
  let best: number | null = null;
  let near = Infinity;
  for (let o = 0; o < current.length; o += ANIMAL_STRIDE) {
    if (ALL_SPECIES[current[o + 1]] !== 'rabbit' || current[o] === id || current[o + 6] < 0.8) continue;
    const d = Math.hypot(current[o + 2] - pose.x, current[o + 3] - pose.z);
    if (d < near) [near, best] = [d, current[o]];
  }
  return best;
}

export function RideHud({ state }: { state: UiState }) {
  const { world, selected: d, life, lives } = state;
  const [shore, setShore] = useState<Uint8Array | null>(null);
  useEffect(() => setShore(world && shores(world)), [world]);
  const [none, setNone] = useState(false);
  // Vừa chuyển sang con khác thì chờ tin của đúng con đó.
  if (!world || !d || d.id !== state.riding) return null;
  const day = state.clock / TICKS_PER_DAY;
  const name = life?.id === d.id ? life.name : nameIn(d.species, world.biome);

  if (d.died) {
    const moments = life?.id === d.id ? life.events.filter((e) => e.kind !== 'death').slice(0, 4) : [];
    return (
      <div className="hud ride">
        <section className="fallen" role="dialog" aria-label="Con vật đã chết">
          <h2>{name}</h2>
          <p>
            {doing(d)}, thọ {age(d.age).replace(' tuổi', '')}.
          </p>
          {moments.length > 0 && (
            <ol>
              {moments.map((e) => (
                <li key={`${e.day}-${e.text}`}>
                  <span>Năm {yearOf(e.day)}</span> {e.text}
                </li>
              ))}
            </ol>
          )}
          {d.heirs.length > 0 ? (
            <>
              <h3>Sống tiếp bằng</h3>
              <ul className="heirs">
                {d.heirs.map((h, k) => (
                  <li key={h.id}>
                    <button autoFocus={k === 0} onClick={() => sim.ride(h.id, true)}>
                      <strong>{h.name}</strong> {BONDS[h.bond]}, {h.female ? 'cái' : 'đực'}, {age(h.age)}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p>{lives > 1 ? `Không còn con cháu nào. Dòng họ dừng lại ở đời thứ ${lives}.` : 'Nó không để lại con nào còn sống.'}</p>
          )}
          {none && <p>Quanh đây không còn con thỏ lớn nào.</p>}
          <div className="actions">
            <button
              className={d.heirs.length ? '' : 'go'}
              autoFocus={!d.heirs.length}
              onClick={() => {
                const next = another(d.id);
                if (next === null) setNone(true);
                else sim.ride(next);
              }}
            >
              Nhập vai con khác
            </button>
            <button onClick={() => sim.ride(null)}>Về trên cao</button>
          </div>
        </section>
      </div>
    );
  }

  const { can, love } = d;
  const young = life?.id === d.id ? life.children.filter((c) => c.alive).map((c) => c.id) : [];
  const meal = can?.eat && EATING[can.eat].replace('Đang ', '').replace(/^./, (c) => c.toUpperCase());
  return (
    <div className="hud ride">
      <Danger biome={world.biome} />
      {life?.id === d.id && <Newborn key={d.id} count={life.children.length} />}
      <section className="rider" aria-label="Con vật bạn đang nhập vai">
        <h2>{name}</h2>
        <p>
          {lives > 1 ? `Đời thứ ${lives}, ${d.female ? 'cái' : 'đực'}` : d.female ? 'Cái' : 'Đực'}, {age(d.age)}, {SEASON_NAMES[seasonOf(day)].toLowerCase()} năm {yearOf(day)}
        </p>
        <Gauge label="Sức lực" value={d.energy} />
        <Gauge label="Nước" value={d.water} />
        {can && (
          <>
            <Gauge label="Sức bền" value={can.wind} warn={can.spent} />
            <Gauge label="Lộ mình" value={can.shown} warn={can.shown > 0.65} />
          </>
        )}
        <p className="doing">{BY_HAND[d.state] ?? doing(d)}</p>
        {love && love.progress > 0 ? <Gauge label="Kết đôi" value={love.progress} /> : can && <p>{hiding(d.state, can)}</p>}
        {love && <p>{family(love, d.female)}</p>}
        {love?.old && <p>Đã già, không còn sống lâu nữa</p>}
      </section>
      <section className="finder" aria-label="Chỉ đường">
        <Compass label="Hang" find={() => nearest(hasHole)} />
        <Compass label="Nước" find={() => (shore ? nearest((i) => shore[i] === 1) : null)} />
        {love?.partner && <Compass label="Bạn đời" find={() => nearestOf([love.partner!.id])} />}
        {young.length > 0 && <Compass label={`Con (${young.length})`} find={() => nearestOf(young)} />}
      </section>
      {!touch && <p className="keys">WASD đi, Shift chạy, kéo chuột để nhìn quanh</p>}
      {touch && <Stick />}
      {/* Nút vừa bấm không giữ tiêu điểm, để phím cách không bấm nó lần nữa. */}
      <div className="deeds" onClick={() => (document.activeElement as HTMLElement | null)?.blur()}>
        {love?.near && (
          <button onClick={() => sim.deed('mate')}>
            {!touch && <kbd>F</kbd>} Kết đôi{love.partner && ` với ${love.partner.name}`}
          </button>
        )}
        {meal && (
          <button onClick={() => sim.deed('eat')}>
            {!touch && <kbd>E</kbd>} {meal}
          </button>
        )}
        {can?.drink && (
          <button onClick={() => sim.deed('drink')}>
            {!touch && <kbd>Q</kbd>} {can.drink === 'snow' ? 'Ăn tuyết' : 'Uống nước'}
          </button>
        )}
        {can?.hide && (
          <button onClick={() => sim.deed('hide')}>
            {!touch && <kbd>Cách</kbd>} Chui vào hang
          </button>
        )}
        <button className="leave" onClick={() => sim.ride(null)}>
          {!touch && <kbd>Esc</kbd>} Thôi nhập vai
        </button>
      </div>
    </div>
  );
}
