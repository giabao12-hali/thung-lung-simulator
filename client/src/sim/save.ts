import { Rng } from './rng';
import type { World } from './types';
import { emptyWorld, upgrade } from './world';

/** Tăng số này khi đổi cấu trúc khiến bản lưu cũ không đọc được nữa. Chỉ thêm trường mới vào World thì không cần. */
export const SAVE_VERSION = 2;

/** Thế giới ở dạng dữ liệu thuần, sao chép hoặc cất vào IndexedDB được */
export type SavedWorld = Omit<World, 'rng' | 'sky'> & { rng: number; sky: number };

export const pack = (w: World): SavedWorld => ({ ...w, rng: w.rng.state, sky: w.sky.state });

/** Trường nào bản lưu cũ chưa có thì lấy giá trị ban đầu. */
export const unpack = (s: SavedWorld): World => upgrade({ ...emptyWorld(s.seed, s.biome), ...s, news: [], rng: new Rng(s.rng), sky: new Rng(s.sky) });
