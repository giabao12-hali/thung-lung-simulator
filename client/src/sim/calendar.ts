import { DAYS_PER_SEASON, DAYS_PER_YEAR, SUN_DAYS, TICKS_PER_DAY } from './config';
import type { Biome } from './biomes';
import type { Species } from './types';

export const SEASON_NAMES = ['Xuân', 'Hạ', 'Thu', 'Đông'] as const;

export const SKY_NAMES = { clear: 'Trời quang', rain: 'Mưa', storm: 'Bão', drought: 'Hạn hán', snow: 'Tuyết rơi' } as const;

export const SPECIES_NAMES = { rabbit: 'Thỏ', fox: 'Cáo', deer: 'Hươu', wolf: 'Sói', sheep: 'Cừu', dog: 'Chó', frog: 'Ếch', heron: 'Diệc', buffalo: 'Trâu', goat: 'Dê' } as const;
/** Ở núi tuyết, thỏ và cáo là giống lông đổi màu. */
export const nameIn = (species: Species, biome: Biome): string => SPECIES_NAMES[species] + (biome === 'snow' && (species === 'rabbit' || species === 'fox') ? ' tuyết' : '');

export const dayOf = (tick: number) => tick / TICKS_PER_DAY;
export const seasonOf = (day: number) => Math.floor(day / DAYS_PER_SEASON) % 4;
export const yearOf = (day: number) => Math.floor(day / DAYS_PER_YEAR) + 1;
/** 0 = nửa đêm, 0.5 = giữa trưa. Ngày 0 bắt đầu lúc 6 giờ sáng. */
export const hourFraction = (day: number) => (day / SUN_DAYS + 0.25) % 1;
/** Đã qua bao nhiêu lần nửa đêm */
export const nightsOf = (day: number) => Math.floor(day / SUN_DAYS + 0.25);
/** Đổi số nhịp sinh thái ra số ngày đêm để kể cho người chơi */
export const inDays = (beats: number) => beats / SUN_DAYS;
/** Độ sáng 0..1 */
export function daylight(day: number): number {
  const s = -Math.cos(hourFraction(day) * Math.PI * 2);
  return Math.min(1, Math.max(0, s * 1.6 + 0.35));
}

const ease = (from: number, to: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Phần đất phủ tuyết vào một ngày, từ mức của bốn mùa: phủ xuống trong ngày đầu mùa, tan từ cuối đông. */
export function snowCover(cover: readonly number[], day: number): number {
  const s = (day / DAYS_PER_SEASON) % 4;
  const season = Math.floor(s);
  const part = s - season;
  if (!season) return cover[0];
  const now = cover[season - 1] + (cover[season] - cover[season - 1]) * ease(0, 0.2, part);
  return season === 3 ? now + (cover[0] - now) * ease(0.75, 1, part) : now;
}

/** Thỏ tuyết và cáo tuyết: 0 = lông nâu mùa hè, 1 = trắng hẳn. Thay lông theo ngày trong năm chứ không theo tuyết, mỗi con sớm muộn khác nhau. */
export function coatOf(id: number, day: number): number {
  const d = (day + ((id * 0.618) % 1) * 3 - 1.5 + DAYS_PER_YEAR) % DAYS_PER_YEAR;
  return d < DAYS_PER_YEAR / 2 ? 1 - ease(1.5, 5, d) : ease(14, 17.5, d);
}
