import { TICKS_PER_SECOND } from '../sim/config';
import type { Life, Relative } from '../sim/lineage';
import type { Activity, SkipTo } from '../sim/activities';
import type { ChronicleEntry, Sample, Sky } from '../sim/types';
import type { AnimalDetail, FromWorker, Saving, ToWorker, WeatherFrame } from './protocol';
import type { ValleyInfo } from './storage';

export interface WorldInfo {
  seed: number;
  height: Float32Array;
  waterLevel: number;
  land: Int32Array;
  zone: Uint8Array;
  /** 0 = không phải sông, 1 = lòng sông, 2 = chỗ cạn */
  river: Uint8Array;
  riverTop: Float32Array;
  downstream: Int32Array;
}

export interface News {
  key: number;
  id: number;
  text: string;
}

const NEWS_MS = 14_000;
const MAX_NEWS = 3;

export interface UiState {
  world: WorldInfo | null;
  /** Tick làm tròn theo giờ trong game, để giao diện không vẽ lại 20 lần mỗi giây */
  clock: number;
  history: Sample[];
  chronicle: ChronicleEntry[];
  speed: number;
  /** Con vật đang được chọn */
  selected: AnimalDetail | null;
  /** Gia phả của con đang chọn; tới sau `selected` một chút */
  life: Life | null;
  loved: Relative[];
  /** Tin về những con yêu thích, tự ẩn sau ít giây */
  news: News[];
  /** Camera có đang bám theo con vật đó không */
  following: boolean;
  /** Có hiện ranh giới và bảng vùng sống không */
  showZones: boolean;
  /** Con đầu đàn của bầy sói đang săn, 0 = không có cuộc săn nào */
  hunt: number;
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
  /** Bảng Debug */
  debug: boolean;
  activities: Partial<Record<Activity, number>>;
  /** Hoạt động vừa bấm mà không có con nào phù hợp */
  missing: Activity | null;
}

const CALM: WeatherFrame = { kind: 'clear', cause: 'calm', brewing: false, temp: 10, humid: 0.6, dryDays: 0, risk: 0, ice: 0, fireCause: 'lightning', rain: 0, snow: 0, cloud: 0.1, wind: 0.25, angle: 0.5, heat: 0, lake: 0, bolt: null, burning: 0, fireAt: null };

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
    fieldsVersion: 0,
    weather: CALM,
    /** Chỗ camera đang bay tới */
    goTo: null as { x: number; y: number } | null,
  };
  private state: UiState = { world: null, clock: 0, history: [], chronicle: [], speed: 1, selected: null, life: null, loved: [], news: [], following: false, showZones: true, hunt: 0, sky: 'clear', weather: CALM, burning: false, valleys: [], valley: '', saving: 'ok', showValleys: false, debug: false, activities: {}, missing: null };
  private selectedId: number | null = null;
  private newsKey = 0;
  private listeners = new Set<() => void>();
  private worker = new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' });

  constructor() {
    this.worker.onmessage = ({ data }: MessageEvent<FromWorker>) => this.receive(data);
    document.addEventListener('visibilitychange', this.saveNow);
  }

  /** Hình vẽ chạy chậm theo mô phỏng ở dưới 1×, nhưng không nhanh lên ở 4× và 12×. */
  motionRate() {
    return Math.min(1, this.state.speed);
  }

  /** Tiến độ 0..1 giữa hai bước mô phỏng gần nhất, để hình vẽ mượt hơn nhịp 20 lần/giây. */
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

  deleteValley(id: string) {
    this.post({ type: 'delete', id });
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

  select(id: number | null) {
    this.selectedId = id;
    this.live.goTo = null;
    this.post({ type: 'watch', id });
    if (id === null) this.set({ selected: null, life: null, following: false });
    else this.set({ following: true });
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

  toggleZones() {
    this.set({ showZones: !this.state.showZones });
  }

  toggleDebug() {
    const debug = !this.state.debug;
    this.post({ type: 'debug', open: debug });
    this.set({ debug, missing: null });
  }

  /** Tới xem con kế tiếp đang làm việc này, hoặc bắt việc này xảy ra rồi tới xem. */
  watchActivity(activity: Activity, force: boolean) {
    this.post({ type: 'activity', activity, force, after: this.selectedId ?? 0 });
  }

  setWeather(kind: Sky | 'fire' | 'ice') {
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

  private post(msg: ToWorker) {
    this.worker.postMessage(msg);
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
      const next = { clock, hunt: msg.hunt, weather: msg.weather, sky: msg.weather.kind, burning: msg.weather.burning > 0 };
      const { state } = this;
      if (clock !== state.clock || next.hunt !== state.hunt || next.sky !== state.sky || next.burning !== state.burning) this.set(next);
    } else if (msg.type === 'fields') {
      live.fields = msg.data;
      live.scars = msg.scars;
      live.fieldsVersion++;
    } else if (msg.type === 'world') {
      live.previous = live.current = new Float32Array(0);
      live.tick = live.previousTick = 0;
      const { seed, height, waterLevel, land, zone, river, riverTop, downstream } = msg;
      this.selectedId = null;
      live.goTo = null;
      this.set({ world: { seed, height, waterLevel, land, zone, river, riverTop, downstream }, selected: null, life: null, news: [], following: false });
    } else if (msg.type === 'detail') {
      // Bỏ qua tin đến muộn của con vật đã bỏ chọn.
      if (msg.detail.id !== this.selectedId) return;
      this.set({ selected: msg.detail, ...(msg.detail.died && { following: false }) });
    } else if (msg.type === 'valleys') {
      this.set({ valleys: msg.valleys, valley: msg.current, saving: msg.saving });
    } else if (msg.type === 'life') {
      if (msg.life.id === this.selectedId) this.set({ life: msg.life });
    } else if (msg.type === 'loved') {
      this.set({ loved: msg.loved });
    } else if (msg.type === 'news') {
      const fresh = msg.news.slice(-MAX_NEWS).map((n) => ({ ...n, key: ++this.newsKey }));
      this.set({ news: [...this.state.news, ...fresh].slice(-MAX_NEWS) });
      for (const n of fresh) setTimeout(() => this.dismiss(n.key), NEWS_MS);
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
