import { useEffect, useRef, useState } from 'react';
import { drawn } from '../scene/Animals';
import { SIZE } from '../sim/config';
import { narrow, sim, type UiState } from '../worker/client';

const SEEN = 'thung-lung-tho:guide';
const touch = matchMedia('(pointer: coarse)').matches;
/** Dừng một chút để người chơi thấy mình vừa làm đúng rồi mới sang bước sau */
const PAUSE = 700;

/** Trình duyệt chặn bộ nhớ thì coi như lần đầu, vẫn chơi được. */
export function guideSeen() {
  try {
    return localStorage.getItem(SEEN) !== null;
  } catch {
    return false;
  }
}
function markSeen() {
  try {
    localStorage.setItem(SEEN, '1');
  } catch {
    // Lần sau hướng dẫn hiện lại, không sao.
  }
}

/** Những gì người chơi đã làm với camera trong bước này */
interface Moves {
  pan: boolean;
  zoom: boolean;
}
interface Task {
  text: string;
  done: boolean;
}
interface Step {
  /** Tên bước, style.css dựa vào đây để làm sáng nút cần bấm */
  key: string;
  title: string;
  text: string;
  /** Việc người chơi phải tự làm; không có thì chỉ đọc rồi bấm nút */
  tasks?: (s: UiState, moves: Moves, castsBefore: number) => Task[];
  next?: string;
}

const STEPS: Step[] = [
  {
    key: 'welcome',
    title: 'Chào mừng tới Thung Lũng Thở',
    text: 'Bốn vùng đất này tự sống: con vật tự kiếm ăn, săn mồi, sinh con, và cả loài có thể biến mất. Bạn trông nom chúng, giúp khi cần, để càng nhiều loài sống sót càng tốt.',
    next: 'Học chơi trong 1 phút',
  },
  {
    key: 'land',
    title: 'Vào một vùng đất',
    text: 'Cả bốn nơi cùng chạy một lúc. Chọn một nơi để bắt đầu, dễ nhất là Thung lũng rừng.',
    tasks: (s) => [{ text: 'Bấm vào thẻ tên một vùng đất', done: !s.overview }],
  },
  {
    key: 'camera',
    title: 'Nhìn quanh',
    text: touch ? 'Xoay hai ngón tay để đổi góc nhìn.' : 'Giữ chuột phải rồi kéo để đổi góc nhìn.',
    tasks: (_, m) => [
      { text: touch ? 'Kéo một ngón tay để di chuyển' : 'Giữ chuột trái và kéo để di chuyển', done: m.pan },
      { text: touch ? 'Chụm hai ngón tay để phóng to' : 'Lăn chuột để phóng to, thu nhỏ', done: m.zoom },
    ],
  },
  {
    key: 'animal',
    title: 'Làm quen một con vật',
    text: 'Con nào cũng có cuộc đời riêng. Bấm gần nó là được, không cần trúng hẳn.',
    tasks: (s) => [{ text: 'Bấm vào một con vật', done: !!s.selected }],
  },
  {
    key: 'card',
    title: 'Đọc thẻ con vật',
    text: 'Thẻ cho biết nó đang làm gì. Sức lực hoặc Nước chuyển đỏ là nó sắp nguy. Bấm Yêu thích để được báo tin khi nó sinh con hay gặp chuyện.',
    next: 'Đã hiểu',
  },
  {
    key: 'speed',
    title: 'Cho thời gian trôi nhanh',
    text: 'Một năm có bốn mùa, và mùa đông là lúc khó sống nhất. Muốn nhìn kỹ thì bấm Dừng hoặc 0,5×.',
    tasks: (s) => [{ text: 'Bấm 4× hoặc 12×', done: s.speed > 1 }],
  },
  {
    key: 'menu',
    title: 'Mở bảng theo dõi',
    text: 'Số con từng loài, vùng sống, thống kê và biên niên sử đều nằm trong một bảng bên trái.',
    tasks: (s) => [{ text: 'Bấm nút ba gạch ở góc trên bên trái', done: s.menu }],
  },
  {
    key: 'census',
    title: 'Theo dõi các loài',
    text: 'Mục Các loài cho biết mỗi loài còn bao nhiêu con. Tăng giảm là bình thường, nhưng loài nào chỉ còn vài con thì cần bạn giúp.',
    next: 'Đã hiểu',
  },
  {
    key: 'powers',
    title: 'Mở Linh Khí',
    text: 'Đây là sức mạnh của bạn. Linh Khí tự đầy lại mỗi ngày, càng đủ loài càng đầy nhanh.',
    tasks: (s) => [{ text: 'Bấm nút Linh Khí', done: s.showPowers }],
  },
  {
    key: 'cast',
    title: 'Thử giúp vùng đất',
    text: 'Gieo mầm làm cỏ mọc dày ngay, đàn thú đói sẽ có cái ăn.',
    tasks: (s, _, before) => [
      { text: 'Chọn Gieo mầm trong bảng', done: s.aiming !== null || s.casts > before },
      { text: 'Bấm vào một bãi đất trên bản đồ', done: s.casts > before },
    ],
  },
  {
    key: 'end',
    title: 'Bạn đã biết chơi rồi',
    text: 'Thử thách đầu tiên: giữ cho mọi loài sống qua mùa đông năm đầu. Quên cách làm thì mở nút ba gạch rồi bấm Cách chơi.',
    next: 'Bắt đầu chơi',
  },
];

/** Chọn giúp con vật gần giữa bản đồ nhất, cho ai bấm mãi không trúng. */
function pickForMe() {
  let best: number | null = null;
  let near = Infinity;
  for (let k = 0; k < drawn.count; k++) {
    const [id, x, , z] = drawn.data.subarray(k * 4, k * 4 + 4);
    const d = Math.hypot(x - SIZE / 2, z - SIZE / 2);
    if (d < near) [near, best] = [d, id];
  }
  if (best !== null) sim.select(best);
}

interface GuideProps {
  state: UiState;
  onClose: () => void;
}

export function Guide({ state, onClose }: GuideProps) {
  const [small, setSmall] = useState(false);
  const [at, setAt] = useState(0);
  const [moves, setMoves] = useState<Moves>({ pan: false, zoom: false });
  const castsBefore = useRef(state.casts);
  const step = STEPS[at];
  const last = at === STEPS.length - 1;
  // Đang học dở mà quay ra toàn cảnh thì phải vào lại một vùng đất đã.
  const lost = at > 1 && !last && state.overview;
  const tasks = lost ? [] : (step.tasks?.(state, moves, castsBefore.current) ?? []);
  const done = tasks.length > 0 && tasks.every((t) => t.done);

  const close = () => {
    markSeen();
    onClose();
  };
  const next = () => {
    if (last) return close();
    // Đã tự vào một vùng đất rồi thì không kéo người chơi ra lại.
    const go = at === 0 && !state.overview ? 2 : at + 1;
    const to = STEPS[go].key;
    // Chậm lại để còn kịp đọc.
    if (at === 0) sim.setSpeed(0.5);
    // Dọn chỗ để bước sau bắt đầu từ trạng thái chưa làm.
    if (to === 'camera' || to === 'animal' || to === 'powers') sim.select(null);
    if (to === 'speed' && state.speed > 1) sim.setSpeed(1);
    if (to === 'powers' && state.showPowers) sim.togglePowers();
    if (to === 'menu') sim.setMenu(false);
    if (to === 'census') sim.setMenu(true);
    if (to === 'powers' && narrow()) sim.setMenu(false);
    if (to === 'cast') {
      castsBefore.current = state.casts;
      if (!state.showPowers) sim.togglePowers();
    }
    if (to === 'end' && state.showPowers) sim.togglePowers();
    setAt(go);
  };
  const advance = useRef(next);
  useEffect(() => {
    advance.current = next;
  });

  // Đã làm xong thì sang bước sau, kể cả khi người chơi kịp bấm tắt đi.
  const [finished, setFinished] = useState(-1);
  useEffect(() => {
    if (done) setFinished(at);
  }, [done, at]);
  useEffect(() => {
    if (finished !== at) return;
    const timer = setTimeout(() => advance.current(), PAUSE);
    return () => clearTimeout(timer);
  }, [finished, at]);

  useEffect(() => {
    if (step.key !== 'camera') return;
    const canvas = document.querySelector('canvas');
    if (!canvas) return;
    const down = new Map<number, { x: number; y: number; button: number }>();
    const did = (move: Partial<Moves>) => setMoves((m) => ({ ...m, ...move }));
    const onDown = (e: PointerEvent) => down.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button });
    const onMove = (e: PointerEvent) => {
      const from = down.get(e.pointerId);
      if (!from || Math.hypot(e.clientX - from.x, e.clientY - from.y) < 24) return;
      if (down.size > 1) did({ zoom: true });
      else if (from.button === 0) did({ pan: true });
    };
    const onUp = (e: PointerEvent) => down.delete(e.pointerId);
    const onWheel = () => did({ zoom: true });
    canvas.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      canvas.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [step.key, state.overview]);

  const learning = at > 0 && !last;
  const title = lost ? 'Vào lại một vùng đất' : step.title;
  const place = `guide${state.overview ? ' over' : ''}`;
  if (small)
    return (
      <button className={`${place} small`} data-step={lost ? 'land' : step.key} onClick={() => setSmall(false)}>
        Hướng dẫn: <u>{title}</u>
      </button>
    );
  return (
    <section className={place} data-step={lost ? 'land' : step.key} aria-label="Hướng dẫn">
      <div className="count">
        {learning ? `Bước ${at}/${STEPS.length - 2}` : 'Hướng dẫn'}
        <span>
          <button onClick={() => setSmall(true)}>Thu nhỏ</button>
          {learning && <button onClick={close}>Thôi hướng dẫn</button>}
        </span>
      </div>
      <div aria-live="polite">
        <h2>{title}</h2>
        <p>{lost ? 'Bấm vào thẻ tên một vùng đất để học tiếp.' : step.text}</p>
        {tasks.length > 0 && (
          <ul>
            {tasks.map((t) => (
              <li key={t.text} className={t.done ? 'done' : undefined}>
                <i aria-label={t.done ? 'Xong' : 'Chưa xong'}>{t.done && '✓'}</i>
                {t.text}
              </li>
            ))}
          </ul>
        )}
        {step.key === 'cast' && state.refused && <p className="no">{state.refused}.</p>}
      </div>
      <div className="actions">
        {step.next && !lost && (
          <button className="go" onClick={next}>
            {step.next}
          </button>
        )}
        {step.key === 'animal' && !lost && !done && <button onClick={pickForMe}>Chọn giúp tôi</button>}
        {tasks.length > 0 && step.key !== 'land' && !done && <button onClick={next}>Qua bước này</button>}
        {at === 0 && <button onClick={close}>Tự khám phá</button>}
      </div>
    </section>
  );
}

const CONTROLS = touch
  ? [
      ['Di chuyển', 'Kéo một ngón tay'],
      ['Phóng to, xoay', 'Dùng hai ngón tay'],
      ['Xem con vật', 'Chạm vào nó'],
    ]
  : [
      ['Di chuyển', 'Giữ chuột trái và kéo'],
      ['Phóng to', 'Lăn chuột'],
      ['Xoay', 'Giữ chuột phải và kéo'],
      ['Xem con vật', 'Bấm vào nó'],
      ['Bỏ chọn', 'Phím Esc'],
    ];
const HELP = [
  ['Một loài còn vài con', 'Gọi đàn để thêm con mới, hoặc Kết giới để thú săn không bắt được'],
  ['Cháy rừng', 'Mưa lành vào đám cháy'],
  ['Hạn, cỏ úa', 'Mưa lành hoặc Gieo mầm'],
  ['Một con sắp kiệt sức', 'Chữa lành'],
  ['Một loài tăng giảm bất thường', 'Mở Thống kê để xem nó chết vì đâu'],
];

/** Bảng nhắc lại cách chơi, mở lúc nào cũng được */
export function HowTo({ onReplay }: { onReplay: () => void }) {
  return (
    <section className="howto" aria-label="Cách chơi">
      <h2>Cách chơi</h2>
      <p>Giữ cho càng nhiều loài sống sót càng tốt. Không có màn thua: loài đã mất vẫn gọi về được.</p>
      <h3>Điều khiển</h3>
      <dl>
        {CONTROLS.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <h3>Khi có chuyện, mở Linh Khí</h3>
      <dl>
        {HELP.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <button className="go" onClick={onReplay}>
        Xem lại hướng dẫn
      </button>
    </section>
  );
}
