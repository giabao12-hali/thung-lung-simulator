import { SAVE_VERSION, pack, type SavedWorld } from '../sim/save';
import { nameOf } from '../sim/lineage';
import type { Biome } from '../sim/biomes';
import { ALL_SPECIES, type Species, type World } from '../sim/types';

/** Dòng tóm tắt để liệt kê mà không phải đọc cả thế giới */
export interface ValleyInfo {
  id: string;
  seed: number;
  tick: number;
  /** Bản đồ đang xem lúc lưu; bản lưu cũ chỉ có thung lũng rừng */
  biome?: Biome;
  /** Tổng của cả bốn bản đồ */
  counts: Record<Species, number>;
  loved: string[];
  savedAt: number;
  version: number;
}

const DB = 'thung-lung-tho';
const WORLDS = 'worlds';
const INFOS = 'infos';

const done = <T>(r: IDBRequest<T>) =>
  new Promise<T>((ok, fail) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });

const finished = (t: IDBTransaction) =>
  new Promise<void>((ok, fail) => {
    t.oncomplete = () => ok();
    t.onabort = t.onerror = () => fail(t.error);
  });

let opening: Promise<IDBDatabase> | null = null;
function database() {
  opening ??= (async () => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore(WORLDS);
      r.result.createObjectStore(INFOS, { keyPath: 'id' });
    };
    return done(r);
  })();
  // Lần này không mở được thì lần sau thử lại.
  opening.catch(() => (opening = null));
  return opening;
}

export async function saveValley(id: string, lands: World[], biome: Biome) {
  const db = await database();
  const counts = Object.fromEntries(ALL_SPECIES.map((s) => [s, 0])) as Record<Species, number>;
  for (const w of lands) for (const a of w.animals) counts[a.species]++;
  const loved = lands.flatMap((w) => [...w.kin.values()].filter((k) => k.loved && k.died === null).map(nameOf));
  const info: ValleyInfo = { id, seed: lands[0].seed, tick: lands[0].tick, biome, counts, loved, savedAt: Date.now(), version: SAVE_VERSION };
  // Cùng một giao dịch: hoặc ghi được cả hai, hoặc giữ nguyên bản cũ.
  const t = db.transaction([WORLDS, INFOS], 'readwrite');
  t.objectStore(WORLDS).put(lands.map(pack), id);
  t.objectStore(INFOS).put(info);
  await finished(t);
}

export async function loadValley(id: string): Promise<SavedWorld[] | undefined> {
  const saved: SavedWorld | SavedWorld[] | undefined = await done((await database()).transaction(WORLDS).objectStore(WORLDS).get(id));
  // Phiên bản 1 chỉ có một bản đồ.
  return saved && !Array.isArray(saved) ? [saved] : saved;
}

/** Bản lưu gần nhất đứng trước */
export async function listValleys(): Promise<ValleyInfo[]> {
  const all: ValleyInfo[] = await done((await database()).transaction(INFOS).objectStore(INFOS).getAll());
  return all.sort((a, b) => b.savedAt - a.savedAt);
}

export async function deleteValley(id: string) {
  const t = (await database()).transaction([WORLDS, INFOS], 'readwrite');
  t.objectStore(WORLDS).delete(id);
  t.objectStore(INFOS).delete(id);
  await finished(t);
}

let release: (() => void) | null = null;

/**
 * Giữ quyền ghi một thung lũng để hai tab không ghi đè lên nhau. Trả về false nếu tab khác đang giữ.
 * Chờ một chút vì khi tải lại trang, trang cũ có thể chưa kịp nhả.
 */
export function claim(id: string): Promise<boolean> {
  release?.();
  release = null;
  return new Promise((ok) => {
    navigator.locks
      .request(`${DB}:${id}`, { signal: AbortSignal.timeout(1500) }, () => {
        ok(true);
        return new Promise<void>((free) => (release = free));
      })
      .catch(() => ok(false));
  });
}
