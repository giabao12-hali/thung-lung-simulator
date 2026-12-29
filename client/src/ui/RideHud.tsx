import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { look, pose, stick } from '../scene/Rider';
import { SEASON_NAMES, nameIn, seasonOf, yearOf } from '../sim/calendar';
import { SIZE, TICKS_PER_DAY } from '../sim/config';
import { ALL_SPECIES, State } from '../sim/types';
import { narrow, sim, type UiState, type WorldInfo } from '../worker/client';
import { ANIMAL_STRIDE } from '../worker/protocol';
import { EATING, Gauge, age, doing } from './AnimalCard';

const touch = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && narrow());

/** Việc do người chơi điều khiển thì gọi đúng tên, không kể như con vật tự quyết */
const BY_HAND: Partial<Record<State, string>> = { [State.Wander]: 'Đang đi', [State.Flee]: 'Đang chạy', [State.Alert]: 'Đứng im', [State.Drink]: 'Đang uống', [State.Hide]: 'Đang nấp trong hang' };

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
  const { world, selected: d, life } = state;
  const [shore, setShore] = useState<Uint8Array | null>(null);
  useEffect(() => setShore(world && shores(world)), [world]);
  const [none, setNone] = useState(false);
  // Vừa chuyển sang con khác thì chờ tin của đúng con đó.
  if (!world || !d || d.id !== state.riding) return null;
  const day = state.clock / TICKS_PER_DAY;
  const name = life?.id === d.id ? life.name : nameIn(d.species, world.biome);

  if (d.died) {
    const moments = life?.id === d.id ? life.events.slice(0, 4) : [];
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
          {none && <p>Quanh đây không còn con thỏ lớn nào.</p>}
          <div className="actions">
            <button
              className="go"
              autoFocus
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

  const { can } = d;
  const meal = can?.eat && EATING[can.eat].replace('Đang ', '').replace(/^./, (c) => c.toUpperCase());
  return (
    <div className="hud ride">
      <section className="rider" aria-label="Con vật bạn đang nhập vai">
        <h2>{name}</h2>
        <p>
          {age(d.age)}, {SEASON_NAMES[seasonOf(day)].toLowerCase()} năm {yearOf(day)}
        </p>
        <Gauge label="Sức lực" value={d.energy} />
        <Gauge label="Nước" value={d.water} />
        <p className="doing">{BY_HAND[d.state] ?? doing(d)}</p>
        {d.pregnant && <p>Đang mang thai</p>}
      </section>
      <section className="finder" aria-label="Chỉ đường">
        <Compass label="Hang" find={() => nearest(hasHole)} />
        <Compass label="Nước" find={() => (shore ? nearest((i) => shore[i] === 1) : null)} />
      </section>
      {!touch && <p className="keys">WASD đi, Shift chạy, kéo chuột để nhìn quanh</p>}
      {touch && <Stick />}
      {/* Nút vừa bấm không giữ tiêu điểm, để phím cách không bấm nó lần nữa. */}
      <div className="deeds" onClick={() => (document.activeElement as HTMLElement | null)?.blur()}>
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
