import { ALL_SPECIES, type Sample, type Species } from './types';
import { DAYS_PER_SEASON } from './config';

/** Diễn biến số con của từng loài qua các mùa, cộng cả bốn bản đồ; dùng để so sánh hai thế giới */
export interface Story {
  days: number[];
  counts: Partial<Record<Species, number[]>>;
}

/** Nhiều hơn mức này thì lấy thưa ra, để phần tóm tắt luôn nhỏ */
const MAX_POINTS = 120;

export function storyOf(histories: Sample[][]): Story {
  const days = new Map<number, Sample['counts']>();
  for (const history of histories) {
    const last = history.at(-1);
    for (const s of history) {
      const day = Math.round(s.day);
      if (day % DAYS_PER_SEASON && s !== last) continue;
      const sum = days.get(day);
      if (!sum) days.set(day, { ...s.counts });
      else for (const k of ALL_SPECIES) sum[k] += s.counts[k];
    }
  }
  let points = [...days].sort((a, b) => a[0] - b[0]);
  while (points.length > MAX_POINTS) points = points.filter((_, k) => k % 2 === 0 || k === points.length - 1);
  const counts: Story['counts'] = {};
  for (const k of ALL_SPECIES) if (points.some(([, c]) => c[k] > 0)) counts[k] = points.map(([, c]) => c[k]);
  return { days: points.map(([d]) => d), counts };
}
