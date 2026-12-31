import { SHEPHERD_ID, TICKS_PER_SECOND, isRideable, ridePace, type Rideable } from '../sim/config';
import type { Biome } from '../sim/biomes';
import type { Life } from '../sim/lineage';
import type { Activity, SkipTo } from '../sim/activities';
import type { Deed, Threat } from '../sim/ride';
import type { Power } from '../sim/powerlist';
import type { ChronicleEntry, Miracle, Sample, Sky, Species } from '../sim/types';
import type { FlockFrame, SettlerFrame, SettlerPlace, ShepherdFrame, AnimalDetail, FromWorker, LandPulse, LandShape, LovedOne, Saving, Stats, ToWorker, WeatherFrame } from './protocol';
import type { ValleyInfo } from './storage';

export interface WorldInfo {
  biome: Biome;
  seed: number;
  height: Float32Array;
  waterLevel: number;
  land: Int32Array;
  zone: Uint8Array;
  /** 0 = không phải sông, 1 = lòng sông, 2 = chỗ cạn */
  river: Uint8Array;
  riverTop: Float32Array;
  downstream: Int32Array;
  /** Ô đặt lán chăn cừu, nếu có */
  fold: number | null;
  /** Nhà người chăn cừu, nếu có */
  house: { x: number; y: number; dir: number } | null;
  settler: SettlerPlace | null;
}

export interface News {
  key: number;
  id: number;
  biome: Biome;
  text: string;
}

type Pack = { info: ValleyInfo; data: Uint8Array<ArrayBuffer> };

const NEWS_MS = 14_000;
const MAX_NEWS = 3;

const MENU = 'thung-lung-tho:menu';
/** Màn hình hẹp thì thanh bên che gần hết bản đồ, xem xong phải tự cất đi. */
export const narrow = () => matchMedia('(max-width: 760px)').matches;
/** Bề rộng thanh bên, khớp với style.css */
export const MENU_WIDTH = 356;

function menuWasOpen() {
  try {
    return localStorage.getItem(MENU) === '1' && !narrow();
  } catch {
    return false;
  }
}

/** Từ sau lưng, từ mắt và thấy như loài đó, hoặc từ mắt nhưng thấy như người */
export type RideView = 'behind' | 'own' | 'plain';
export const NEXT_VIEW: Record<RideView, RideView> = { behind: 'own', own: 'plain', plain: 'behind' };

export interface UiState {
  world: WorldInfo | null;
  /** Cả bốn bản đồ, cho màn hình toàn cảnh */
  lands: LandShape[];
  pulse: LandPulse[];
  overview: boolean;
  /** Tick làm tròn theo giờ trong game, để giao diện không vẽ lại 20 lần mỗi giây */
  clock: number;
  history: Sample[];
  chronicle: ChronicleEntry[];
  speed: number;
  /** Con vật đang được chọn */
  selected: AnimalDetail | null;
  /** Đang chọn người chăn cừu */
  person: boolean;
  /** Gia phả của con đang chọn; tới sau `selected` một chút */
  life: Life | null;
  loved: LovedOne[];
  /** Tin về những con yêu thích, tự ẩn sau ít giây */
  news: News[];
  /** Con đang nhập vai; giữ nguyên cả khi nó vừa chết, cho tới lúc người chơi thoát ra */
  riding: number | null;
  /** Đã sống tới đời thứ mấy của dòng họ */
  lives: number;
  /** Đang nhập vai thì nhìn từ đâu */
  view: RideView;
  /** Camera có đang bám theo con vật đó không */
  following: boolean;
  /** Có hiện ranh giới và bảng vùng sống không */
  showZones: boolean;
  /** Thanh bên với các bảng theo dõi đang mở */
  menu: boolean;
  /** Con đầu đàn của bầy sói đang săn, 0 = không có cuộc săn nào */
  hunt: number;
  /** Cuộc săn đó nhắm vào loài nào */
  quarry: Species | null;
  sky: Sky;
  /** Số đo thời tiết, cập nhật theo nhịp đồng hồ */
  weather: WeatherFrame;
  /** Có đám cháy đang lan */
  burning: boolean;
  /** Các thung lũng đã lưu, và id của cái đang mở */
  valleys: ValleyInfo[];
  valley: string;
  saving: Saving;
  showValleys: boolean;
  /** Bảng Thống kê; `stats` tới sau khi mở một chút */
  showStats: boolean;
  stats: Stats | null;
  /** Linh Khí của bản đồ đang xem, làm tròn xuống, và phần thêm được mỗi ngày */
  spirit: number;
  spiritPerDay: number;
  /** Bảng quyền năng đang mở, quyền năng đang nhắm, loài sẽ gọi */
  showPowers: boolean;
  aiming: Power | null;
  calling: Species | null;
  /** Vì sao lần vừa rồi không dùng được */
  refused: string | null;
  /** Số lần đã dùng quyền năng từ lúc mở trang */
  casts: number;
  /** Bảng Debug */
  debug: boolean;
  activities: Partial<Record<Activity, number>>;
  /** Hoạt động vừa bấm mà không có con nào phù hợp */
  missing: Activity | null;
}

const CALM: WeatherFrame = { kind: 'clear', cause: 'calm', brewing: false, temp: 10, humid: 0.6, dryDays: 0, risk: 0, ice: 0, fireCause: 'lightning', rain: 0, snow: 0, cloud: 0.1, wind: 0.25, angle: 0.5, heat: 0, lake: 0, river: 0, pack: 0, flood: false, fog: 0, fogCalled: false, pressure: 1013, bolt: null, burning: 0, fireAt: null };

/**
 * Cầu nối với worker. Dữ liệu dày (vị trí, trường cỏ) nằm ở `live` để vòng vẽ đọc thẳng;
 * chỉ dữ liệu thưa mới đi qua React.
 */
class SimClient {
  live = {
    tick: 0,
    previousTick: 0,
    previous: new Float32Array(0) as Float32Array,
    current: new Float32Array(0) as Float32Array,
    receivedAt: 0,
    fields: null as Uint8Array | null,
    scars: null as Uint8Array | null,
    trails: null as Uint8Array | null,
    fieldsVersion: 0,
    weather: CALM,
    flock: null as FlockFrame | null,
    shepherd: null as ShepherdFrame | null,
    shepherdBefore: null as ShepherdFrame | null,
    settler: null as SettlerFrame | null,
    settlerBefore: null as SettlerFrame | null,
    carrion: [] as number[],
    miracles: [] as Miracle[],
    /** Thú săn mà con đang nhập vai nghe thấy, nguy hiểm nhất đứng trước */
    threats: [] as Threat[],
    /** Các quyền năng vừa dùng, để vẽ vòng sáng lan ra */
    casts: [] as { power: Power; x: number; y: number; at: number }[],
    /** Chỗ camera đang bay tới */
    goTo: null as { x: number; y: number } | null,
    /** Hướng người chơi đang giữ khi nhập vai, bước dài bao nhiêu, và lúc đổi gần nhất */
    steering: { angle: null as number | null, run: false, sneak: false, pace: 0, at: 0 },
  };
  private state: UiState = { world: null, lands: [], pulse: [], overview: false, clock: 0, history: [], chronicle: [], speed: 1, selected: null, person: false, life: null, loved: [], news: [], riding: null, lives: 1, view: 'behind', following: false, showZones: true, menu: menuWasOpen(), hunt: 0, quarry: null, sky: 'clear', weather: CALM, burning: false, valleys: [], valley: '', saving: 'ok', showValleys: false, showStats: false, stats: null, spirit: 0, spiritPerDay: 0, showPowers: false, aiming: null, calling: null, refused: null, casts: 0, debug: false, activities: {}, missing: null };
  private selectedId: number | null = null;
  /** Con cần chọn ngay khi bản đồ của nó mở ra */
  private waiting: number | null = null;
  private newsKey = 0;
  /** Tốc độ trước khi nhập vai, để trả lại lúc thoát ra */
  private speedBefore = 1;
  private listeners = new Set<() => void>();
  private exports = new Map<string, (pack: Pack | null) => void>();
  private imports = new Map<string, (trouble: 'busy' | 'broken' | null) => void>();
  private worker = new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' });

  constructor() {
    this.worker.onmessage = ({ data }: MessageEvent<FromWorker>) => this.receive(data);
    document.addEventListener('visibilitychange', this.saveNow);
  }

  /** Hình vẽ chạy chậm theo mô phỏng ở dưới 1×, nhưng không nhanh lên ở 4× và 12×. */
  motionRate() {
    return Math.min(1, this.state.speed);
  }

  /** Tiến độ 0..1 giữa hai bước mô phỏng gần nhất, để hình vẽ mượt hơn nhịp mô phỏng. */
  progress() {
    // Lúc dừng vẫn đi nốt bước cuối.
    const rate = this.motionRate() || 1;
    return Math.min(1, ((performance.now() - this.live.receivedAt) * TICKS_PER_SECOND * rate) / 1000);
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getState = () => this.state;

  resume(seed: number) {
    this.post({ type: 'resume', seed });
  }

  start(seed: number) {
    this.post({ type: 'start', seed });
    this.set({ showValleys: false });
  }

  openValley(id: string) {
    this.post({ type: 'open', id });
    this.set({ showValleys: false });
  }

  /** Gói một thế giới lại; null nếu không đọc được */
  exportValley(id: string): Promise<Pack | null> {
    return new Promise((ok) => {
      this.exports.set(id, ok);
      this.post({ type: 'export', id });
    });
  }

  importValley(info: ValleyInfo, data: Uint8Array<ArrayBuffer>): Promise<'busy' | 'broken' | null> {
    return new Promise((ok) => {
      this.imports.set(info.id, ok);
      this.post({ type: 'import', info, data }, [data.buffer]);
    });
  }

  deleteValley(id: string) {
    this.post({ type: 'delete', id });
  }

  /** Vào xem một bản đồ */
  visit(biome: Biome) {
    this.setOverview(false);
    if (biome !== this.state.world?.biome) this.post({ type: 'visit', biome });
  }

  setOverview(overview: boolean) {
    if (overview) this.select(null);
    if (overview && this.state.showStats) this.toggleStats();
    this.post({ type: 'overview', open: overview });
    this.set({ overview, aiming: null, refused: null, ...(overview && { showValleys: false }) });
  }

  toggleStats() {
    const showStats = !this.state.showStats;
    this.post({ type: 'stats', open: showStats });
    this.set({ showStats, stats: null });
  }

  toggleValleys() {
    this.set({ showValleys: !this.state.showValleys });
  }

  saveNow = () => {
    if (document.visibilityState === 'hidden') this.post({ type: 'save' });
  };

  setSpeed(speed: number) {
    this.post({ type: 'speed', speed });
    this.set({ speed });
  }

  /** biome: bản đồ của con vật, nếu có thể khác bản đồ đang xem */
  select(id: number | null, biome?: Biome) {
    if (biome) {
      const away = biome !== this.state.world?.biome;
      if (away) this.waiting = id;
      if (away || this.state.overview) this.visit(biome);
      if (away) return;
    }
    this.selectedId = id;
    this.live.goTo = null;
    this.post({ type: 'watch', id });
    if (id === null || id === SHEPHERD_ID) this.set({ selected: null, life: null, person: id !== null, following: id !== null });
    else this.set({ person: false, following: true });
  }

  /** Nhập vai một con vật, null = trở lại nhìn từ trên cao. `heir`: sống tiếp bằng con cháu của con vừa chết */
  ride(id: number | null, heir = false) {
    const { riding, selected } = this.state;
    if (id === null && riding === null) return;
    this.live.steering = { angle: null, run: false, sneak: false, pace: 0, at: 0 };
    if (id !== null) {
      if (riding === null) this.speedBefore = this.state.speed;
      this.select(id);
      this.setSpeed(1);
      this.set({ riding: id, lives: heir ? this.state.lives + 1 : 1, following: false, aiming: null, showPowers: false, showValleys: false });
      if (this.state.showStats) this.toggleStats();
      if (this.state.debug) this.toggleDebug();
    } else {
      this.set({ riding: null, following: !selected?.died });
      this.setSpeed(this.speedBefore || 1);
    }
    this.post({ type: 'ride', id });
  }

  steer(angle: number | null, run: boolean, sneak: boolean) {
    const { live } = this;
    const was = live.steering;
    const same = angle === was.angle || (angle !== null && was.angle !== null && Math.abs(angle - was.angle) < 0.02);
    if (same && run === was.run && sneak === was.sneak) return;
    const me = this.state.selected;
    const gait = run ? 'run' : sneak ? 'sneak' : 'walk';
    live.steering = { angle, run, sneak, pace: me && isRideable(me.species) ? ridePace(me.species, gait) * (me.genes?.speed ?? 1) : 0, at: performance.now() };
    this.post({ type: 'steer', angle, run, sneak });
  }

  nextView() {
    this.set({ view: NEXT_VIEW[this.state.view] });
  }

  /** Loài mà camera đang đứng ở mắt nó, dù thấy như loài đó hay như mắt thường; con vật chết rồi thì lùi ra ngoài. */
  seeing(): Rideable | null {
    const { view, riding, selected } = this.state;
    return view !== 'behind' && riding !== null && selected && !selected.died && isRideable(selected.species) ? selected.species : null;
  }

  deed(deed: Deed) {
    this.post({ type: 'deed', deed });
  }

  /** Chọn một bạn đời; không nói con nào thì sang con kế tiếp trong danh sách */
  fancy(id?: number) {
    const love = this.state.selected?.love;
    if (!love?.partner) return;
    const at = love.choices.findIndex((c) => c.id === love.partner!.id);
    this.post({ type: 'fancy', id: id ?? love.choices[(at + 1) % love.choices.length].id });
  }

  rename(id: number, name: string) {
    this.post({ type: 'rename', id, name });
  }

  love(id: number, loved: boolean) {
    this.post({ type: 'love', id, loved });
  }

  dismiss(key: number) {
    this.set({ news: this.state.news.filter((n) => n.key !== key) });
  }

  setFollowing(following: boolean) {
    if (following !== this.state.following) this.set({ following });
  }

  setMenu(menu: boolean) {
    this.set({ menu });
    try {
      localStorage.setItem(MENU, menu ? '1' : '0');
    } catch {
      // Lần sau thanh bên đóng, không sao.
    }
  }

  toggleZones() {
    this.set({ showZones: !this.state.showZones });
  }

  toggleDebug() {
    const debug = !this.state.debug;
    this.post({ type: 'debug', open: debug });
    this.set({ debug, missing: null, ...(debug && { showPowers: false, aiming: null }) });
  }

  togglePowers() {
    const showPowers = !this.state.showPowers;
    if (showPowers && this.state.debug) this.toggleDebug();
    this.set({ showPowers, aiming: null, refused: null });
  }

  /** Chọn quyền năng để nhắm; bấm lại lần nữa thì thôi */
  aim(power: Power | null) {
    this.set({ aiming: power === this.state.aiming ? null : power, refused: null });
  }

  callFor(calling: Species) {
    this.set({ calling, refused: null });
  }

  cast(x: number, y: number, id?: number) {
    const { aiming, calling } = this.state;
    if (aiming) this.post({ type: 'cast', power: aiming, aim: { x, y, id, species: aiming === 'call' ? (calling ?? undefined) : undefined } });
  }

  /** Tới xem con kế tiếp đang làm việc này, hoặc bắt việc này xảy ra rồi tới xem. */
  watchActivity(activity: Activity, force: boolean) {
    this.post({ type: 'activity', activity, force, after: this.selectedId ?? 0 });
  }

  setWeather(kind: Sky | 'fire' | 'ice' | 'fog') {
    this.post({ type: 'weather', kind });
    if (this.state.speed === 0) this.setSpeed(1);
  }

  /** Bỏ chọn con vật và bay tới một chỗ trong thung lũng. */
  lookAt(at: { x: number; y: number } | null) {
    if (!at) return;
    this.select(null);
    this.live.goTo = at;
  }

  skip(to: SkipTo) {
    this.post({ type: 'skip', to });
  }

  dispose() {
    document.removeEventListener('visibilitychange', this.saveNow);
    this.worker.terminate();
  }

  private post(msg: ToWorker, transfer: Transferable[] = []) {
    this.worker.postMessage(msg, transfer);
  }

  private set(patch: Partial<UiState>) {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) fn();
  }

  private receive(msg: FromWorker) {
    const { live } = this;
    if (msg.type === 'frame') {
      live.previous = live.current;
      live.current = msg.animals;
      live.previousTick = live.tick;
      live.tick = msg.tick;
      live.receivedAt = performance.now();
      const clock = Math.floor(msg.tick / 8) * 8;
      live.weather = msg.weather;
      live.flock = msg.flock;
      live.shepherdBefore = live.shepherd;
      live.shepherd = msg.shepherd;
      live.settlerBefore = live.settler;
      live.settler = msg.settler;
      live.carrion = msg.carrion;
      live.miracles = msg.miracles;
      live.threats = msg.threats;
      const next = { clock, hunt: msg.hunt, quarry: msg.quarry, weather: msg.weather, sky: msg.weather.kind, burning: msg.weather.burning > 0, spirit: Math.floor(msg.spirit), spiritPerDay: msg.spiritPerDay };
      const { state } = this;
      if (clock !== state.clock || next.hunt !== state.hunt || next.sky !== state.sky || next.burning !== state.burning || next.spirit !== state.spirit) this.set(next);
    } else if (msg.type === 'lands') {
      this.set({ lands: msg.lands, pulse: [], news: [], overview: false });
      this.post({ type: 'overview', open: false });
    } else if (msg.type === 'stats') {
      if (this.state.showStats) this.set({ stats: msg.stats });
    } else if (msg.type === 'pulse') {
      this.set({ pulse: msg.lands });
    } else if (msg.type === 'fields') {
      live.fields = msg.data;
      live.scars = msg.scars;
      live.trails = msg.trails;
      live.fieldsVersion++;
    } else if (msg.type === 'world') {
      live.previous = live.current = new Float32Array(0);
      live.tick = live.previousTick = 0;
      const { biome, fresh, seed, height, waterLevel, land, zone, river, riverTop, downstream, fold, house, settler } = msg;
      this.selectedId = null;
      live.goTo = null;
      live.miracles = [];
      live.shepherd = live.shepherdBefore = null;
      live.settler = live.settlerBefore = null;
      live.casts = [];
      this.set({ world: { biome, seed, height, waterLevel, land, zone, river, riverTop, downstream, fold, house, settler }, aiming: null, calling: null, refused: null, selected: null, person: false, life: null, following: false, riding: null });
      if (fresh) this.setOverview(true);
      if (this.waiting !== null) this.select(this.waiting);
      this.waiting = null;
    } else if (msg.type === 'detail') {
      // Bỏ qua tin đến muộn của con vật đã bỏ chọn.
      if (msg.detail.id !== this.selectedId) return;
      this.set({ selected: msg.detail, ...(msg.detail.died && { following: false }) });
      // Dừng lại để người chơi thong thả chọn con sống tiếp, không thì chúng có thể chết trong lúc đó.
      if (msg.detail.died && this.state.riding === msg.detail.id) this.setSpeed(0);
    } else if (msg.type === 'valleys') {
      this.set({ valleys: msg.valleys, valley: msg.current, saving: msg.saving });
    } else if (msg.type === 'exported') {
      this.exports.get(msg.id)?.(msg.pack);
    } else if (msg.type === 'imported') {
      this.imports.get(msg.id)?.(msg.trouble);
    } else if (msg.type === 'life') {
      if (msg.life.id === this.selectedId) this.set({ life: msg.life });
    } else if (msg.type === 'loved') {
      this.set({ loved: msg.loved });
    } else if (msg.type === 'news') {
      const fresh = msg.news.slice(-MAX_NEWS).map((n) => ({ ...n, biome: msg.biome, key: ++this.newsKey }));
      this.set({ news: [...this.state.news, ...fresh].slice(-MAX_NEWS) });
      for (const n of fresh) setTimeout(() => this.dismiss(n.key), NEWS_MS);
    } else if (msg.type === 'cast') {
      this.set({ refused: msg.refused, ...(!msg.refused && { aiming: null, casts: this.state.casts + 1 }) });
      if (msg.refused) return;
      live.casts = [...live.casts.slice(-5), { power: msg.power, x: msg.x, y: msg.y, at: performance.now() }];
      // Mở thẻ của nó để thấy đúng con nào vừa được chữa.
      if (msg.id !== null) this.select(msg.id);
      // Đang dừng thì phép không diễn ra; tua nhanh thì không kịp thấy.
      if (this.state.speed === 0 || this.state.speed > 1) this.setSpeed(1);
    } else if (msg.type === 'spot') {
      this.lookAt(msg);
    } else if (msg.type === 'activities') {
      this.set({ activities: msg.counts });
    } else if (msg.type === 'found') {
      this.set({ missing: msg.id === null ? msg.activity : null });
      if (msg.id === null) return;
      this.select(msg.id);
      // Đang dừng hoặc tua nhanh thì không kịp nhìn thấy gì.
      if (this.state.speed === 0 || this.state.speed > 1) this.setSpeed(0.5);
    } else {
      this.set({ history: msg.history, chronicle: msg.chronicle });
    }
  }
}

export const sim = new SimClient();
import.meta.hot?.dispose(() => sim.dispose());
