import { DAYS_PER_SEASON, DAYS_PER_YEAR, TICKS_PER_DAY } from './config';

export const SEASON_NAMES = ['Xuân', 'Hạ', 'Thu', 'Đông'] as const;

export const SKY_NAMES = { clear: 'Trời quang', rain: 'Mưa', storm: 'Bão', drought: 'Hạn hán', snow: 'Tuyết rơi' } as const;

export const SPECIES_NAMES = { rabbit: 'Thỏ', fox: 'Cáo', deer: 'Hươu', wolf: 'Sói', sheep: 'Cừu', dog: 'Chó', frog: 'Ếch', heron: 'Diệc', buffalo: 'Trâu' } as const;

export const dayOf = (tick: number) => tick / TICKS_PER_DAY;
export const seasonOf = (day: number) => Math.floor(day / DAYS_PER_SEASON) % 4;
export const yearOf = (day: number) => Math.floor(day / DAYS_PER_YEAR) + 1;
/** 0 = nửa đêm, 0.5 = giữa trưa. Ngày 0 bắt đầu lúc 6 giờ sáng. */
export const hourFraction = (day: number) => (day + 0.25) % 1;
/** Độ sáng 0..1 */
export function daylight(day: number): number {
  const s = -Math.cos(hourFraction(day) * Math.PI * 2);
  return Math.min(1, Math.max(0, s * 1.6 + 0.35));
}
