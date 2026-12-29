import { sim } from './client';
import type { ValleyInfo } from './storage';

/** Trống = bản này không có máy chủ, mọi thứ về mạng đều ẩn đi */
const API = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
const STORE = 'thung-lung-tho:cloud';
/** Máy chủ miễn phí ngủ khi vắng khách, thức dậy mất tới một phút */
const PATIENCE = 90_000;
const SLOW = 4000;

export interface CloudWorld extends ValleyInfo {
  /** Tăng một mỗi lần lưu lên mạng */
  revision: number;
}
type Job = 'list' | 'upload' | 'download' | 'remove' | 'key';

export interface CloudState {
  available: boolean;
  /** Mã của người chơi; null = chưa từng lưu lên mạng */
  key: string | null;
  worlds: CloudWorld[];
  /** Đã hỏi máy chủ được danh sách chưa */
  loaded: boolean;
  /** Việc đang làm, và với thế giới nào */
  busy: { job: Job; id?: string } | null;
  slow: boolean;
  error: string | null;
  /** Bản trên mạng đã bị máy khác lưu đè, chờ người chơi quyết định */
  conflict: string | null;
}

/** Bản trên mạng mà máy này biết lần cuối, theo id thế giới */
type Known = Record<string, number>;

class Refused extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly revision?: number,
  ) {
    super(message);
  }
}

function read(): { key: string | null; known: Known } {
  try {
    const { key = null, known = {} } = JSON.parse(localStorage.getItem(STORE) ?? '{}');
    return { key, known };
  } catch {
    return { key: null, known: {} };
  }
}

/** Viết lại mã theo nhóm 5 ký tự, dù người chơi gõ liền hay gõ chữ thường */
const tidy = (key: string) => (key.toUpperCase().match(/[A-Z0-9]/g) ?? []).join('').replace(/.{5}(?=.)/g, '$&-') || '?';

class Cloud {
  private known: Known = {};
  private state: CloudState = { available: API !== '', key: null, worlds: [], loaded: false, busy: null, slow: false, error: null, conflict: null };
  private listeners = new Set<() => void>();

  constructor() {
    const { key, known } = read();
    this.known = known;
    this.state.key = key;
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getState = () => this.state;

  refresh = () => this.run({ job: 'list' }, () => this.list());

  /** over: ghi đè cả khi bản trên mạng đã bị máy khác đổi */
  upload(id: string, over = false) {
    return this.run({ job: 'upload', id }, async () => {
      const pack = await sim.exportValley(id);
      if (!pack) throw new Error('Không đọc được thế giới này trên máy');
      if (!this.state.key) {
        const { key } = await (await this.call('/api/players', { method: 'POST' })).json();
        this.keep(key, {});
      }
      const { seed, tick, version, savedAt: _, id: __, ...summary } = pack.info;
      const form = new FormData();
      const base = (over && this.state.worlds.find((w) => w.id === id)?.revision) || (this.known[id] ?? 0);
      form.set('info', JSON.stringify({ seed, tick, version, base, summary }));
      form.set('data', new Blob([pack.data]), 'world');
      try {
        const { revision } = await (await this.call(`/api/worlds/${id}`, { method: 'PUT', body: form })).json();
        this.keep(this.state.key, { ...this.known, [id]: revision });
        this.set({ conflict: null });
      } catch (e) {
        if (!(e instanceof Refused) || e.status !== 409) throw e;
        this.set({ conflict: id });
      }
      await this.list();
    });
  }

  download(world: CloudWorld) {
    return this.run({ job: 'download', id: world.id }, async () => {
      const data = new Uint8Array(await (await this.call(`/api/worlds/${world.id}/data`)).arrayBuffer());
      const { revision, ...info } = world;
      const trouble = await sim.importValley(info, data);
      if (trouble) throw new Error(trouble === 'busy' ? 'Thế giới này đang mở ở tab khác' : 'Bản trên mạng bị hỏng, bản trên máy vẫn còn nguyên');
      this.keep(this.state.key, { ...this.known, [world.id]: revision });
      this.set({ conflict: null });
    });
  }

  remove(id: string) {
    return this.run({ job: 'remove', id }, async () => {
      await this.call(`/api/worlds/${id}`, { method: 'DELETE' });
      const { [id]: _, ...known } = this.known;
      this.keep(this.state.key, known);
      await this.list();
    });
  }

  /** Dùng mã lấy từ máy khác. Mã sai thì giữ nguyên mã đang có. */
  useKey(key: string) {
    return this.run({ job: 'key' }, async () => {
      const before = { key: this.state.key, known: this.known };
      this.state = { ...this.state, key: tidy(key) };
      try {
        await this.list();
        this.keep(this.state.key, {});
      } catch (e) {
        this.set({ key: before.key });
        throw e;
      }
    });
  }

  dropConflict = () => this.set({ conflict: null });

  private async list() {
    if (!this.state.key) return this.set({ worlds: [], loaded: true });
    const rows: { id: string; seed: number; tick: number; version: number; revision: number; savedAt: string; summary: Pick<ValleyInfo, 'biome' | 'counts' | 'loved' | 'story'> }[] = await (await this.call('/api/worlds')).json();
    this.set({ loaded: true, worlds: rows.map(({ id, seed, tick, version, revision, savedAt, summary }) => ({ ...summary, id, seed, tick, version, revision, savedAt: Date.parse(savedAt) })) });
  }

  private async call(path: string, init: RequestInit = {}) {
    const headers: Record<string, string> = this.state.key ? { Authorization: `Bearer ${this.state.key}` } : {};
    let answer: Response;
    try {
      answer = await fetch(API + path, { ...init, headers, signal: AbortSignal.timeout(PATIENCE) });
    } catch {
      throw new Error('Không gọi được máy chủ, hãy thử lại sau. Bản lưu trên máy này vẫn còn nguyên');
    }
    if (answer.ok) return answer;
    const why = await answer.json().catch(() => ({}));
    throw new Refused(answer.status, answer.status < 500 || answer.status === 507 ? (why.detail ?? 'Máy chủ từ chối yêu cầu') : 'Máy chủ gặp lỗi, hãy thử lại sau', why.revision);
  }

  /** Mỗi lúc chỉ làm một việc. */
  private async run(busy: CloudState['busy'], work: () => Promise<void>) {
    if (this.state.busy || !this.state.available) return;
    this.set({ busy, error: null });
    const timer = setTimeout(() => this.set({ slow: true }), SLOW);
    try {
      await work();
    } catch (e) {
      this.set({ error: (e as Error).message || 'Có lỗi, hãy thử lại' });
    } finally {
      clearTimeout(timer);
      this.set({ busy: null, slow: false });
    }
  }

  private keep(key: string | null, known: Known) {
    this.known = known;
    this.set({ key });
    try {
      localStorage.setItem(STORE, JSON.stringify({ key, known }));
    } catch {
      this.set({ error: 'Trình duyệt không cho nhớ mã, hãy chép mã lại ngay' });
    }
  }

  private set(patch: Partial<CloudState>) {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) fn();
  }
}

export const cloud = new Cloud();
