import { CLIMATE, SPECIES, WEATHER, ZONES } from './config';
import { ALL_SPECIES, type Sky, type Species } from './types';

export const ALL_BIOMES = ['forest', 'steppe', 'marsh', 'snow'] as const;
export type Biome = (typeof ALL_BIOMES)[number];

/** Những gì làm một bản đồ khác bản đồ kia. Luật chơi còn lại dùng chung ở config.ts. */
export interface BiomeSettings {
  name: string;
  /** Gọi giữa câu: "đưa loài này trở lại …" */
  place: string;
  blurb: string;
  zones: readonly [string, string, string, string];
  /** Trộn vào hạt giống để bốn bản đồ của cùng một thế giới không giống hệt nhau */
  salt: number;
  /** Độ gồ ghề, độ cao của núi quanh rìa, độ vụn của địa hình (1 = như thung lũng), phần mặt nước */
  rough: number;
  rim: number;
  grain: number;
  /** Tỷ trọng của mảng lớn, mảng vừa và mảng nhỏ trong địa hình */
  layers: readonly [number, number, number];
  water: number;
  forestShare: number;
  shoreWidth: number;
  highlandFrom: number;
  rivers: number;
  /** Nguồn sông cao hơn mặt hồ ít nhất chừng này */
  riverFrom: number;
  /** Mật độ cây ban đầu trong rừng và ngoài rừng; hệ số bén rễ của cây con; hệ số cỏ mọc; ẩm thêm cho đất */
  trees: readonly [number, number];
  seedling: number;
  grass: number;
  damp: number;
  temp: readonly number[];
  /** Phần đất phủ tuyết theo mùa; cao hơn `snowline` (cùng thang với highlandFrom) thì có tuyết quanh năm */
  cover: readonly [number, number, number, number];
  snowline: number;
  odds: readonly Record<Sky, number>[];
  start: Record<Species, number>;
}

export const BIOMES: Record<Biome, BiomeSettings> = {
  forest: {
    name: 'Thung lũng rừng',
    place: 'thung lũng',
    blurb: 'Hồ giữa lòng chảo, rừng và núi bao quanh',
    zones: ['Ven nước', 'Đồng cỏ', 'Rừng', 'Sườn núi'],
    salt: 0,
    rough: 0.62,
    rim: 0.42,
    grain: 1,
    layers: [0.6, 0.28, 0.12],
    water: 0.16,
    forestShare: ZONES.forestShare,
    shoreWidth: ZONES.shoreWidth,
    highlandFrom: ZONES.highlandFrom,
    rivers: 2,
    riverFrom: 0.3,
    trees: [0.5, 0.015],
    seedling: 1,
    grass: 1,
    damp: 0,
    temp: CLIMATE.temp,
    cover: [0, 0, 0, 1],
    snowline: 13.5 / 21,
    odds: WEATHER.odds,
    start: { rabbit: SPECIES.rabbit.start, fox: SPECIES.fox.start, deer: SPECIES.deer.start, wolf: SPECIES.wolf.start, sheep: 0, dog: 0, frog: 0, heron: 0, buffalo: 0, goat: 0 },
  },
  steppe: {
    name: 'Thảo nguyên',
    place: 'thảo nguyên',
    blurb: 'Đồng cỏ mênh mông, ít cây, hè khô và nhiều gió',
    zones: ['Ven hồ', 'Đồng cỏ', 'Lùm cây', 'Đồi cao'],
    salt: 0x1a2b3,
    rough: 0.34,
    rim: 0.24,
    grain: 0.8,
    layers: [0.6, 0.28, 0.12],
    water: 0.07,
    forestShare: 0.1,
    shoreWidth: 3,
    highlandFrom: 0.5,
    rivers: 1,
    riverFrom: 0.18,
    trees: [0.4, 0.004],
    seedling: 0.45,
    grass: 1.15,
    damp: 0.02,
    temp: [13, 28, 11, -10],
    cover: [0, 0, 0, 0.85],
    snowline: 9,
    odds: [
      { clear: 6, rain: 4, storm: 1, drought: 0, snow: 0 },
      { clear: 5, rain: 1.8, storm: 1.6, drought: 1, snow: 0 },
      { clear: 6, rain: 3, storm: 0.8, drought: 0.2, snow: 0 },
      { clear: 6, rain: 0, storm: 0, drought: 0, snow: 4 },
    ],
    start: { rabbit: 100, fox: 10, deer: 50, wolf: 7, sheep: 24, dog: 3, frog: 0, heron: 0, buffalo: 0, goat: 0 },
  },
  marsh: {
    name: 'Đầm lầy',
    place: 'đầm lầy',
    blurb: 'Hồ nông, bán đảo và vũng nước, ấm và mưa nhiều',
    zones: ['Bờ lầy', 'Bãi cỏ', 'Rừng ngập nước', 'Gò cao'],
    salt: 0x5c4d1,
    rough: 0.36,
    rim: 0.2,
    grain: 1.2,
    layers: [0.18, 0.46, 0.36],
    water: 0.3,
    forestShare: 0.38,
    shoreWidth: 2,
    highlandFrom: 0.42,
    rivers: 1,
    riverFrom: 0.16,
    trees: [0.45, 0.03],
    seedling: 1,
    grass: 1.1,
    damp: 0.12,
    temp: [18, 27, 17, 1],
    cover: [0, 0, 0, 0.2],
    snowline: 9,
    odds: [
      { clear: 4, rain: 6, storm: 1.2, drought: 0, snow: 0 },
      { clear: 4, rain: 5, storm: 2.5, drought: 0.3, snow: 0 },
      { clear: 4, rain: 6, storm: 1.2, drought: 0.05, snow: 0 },
      { clear: 6, rain: 0, storm: 0, drought: 0, snow: 1.5 },
    ],
    start: { rabbit: 80, fox: 9, deer: 36, wolf: 6, sheep: 0, dog: 0, frog: 70, heron: 7, buffalo: 14, goat: 0 },
  },
  snow: {
    name: 'Núi tuyết',
    place: 'núi tuyết',
    blurb: 'Dốc đá, rừng thông, đông dài và rất lạnh',
    zones: ['Ven hồ băng', 'Bãi cỏ núi', 'Rừng thông', 'Sườn tuyết'],
    salt: 0x7e6f5,
    rough: 0.74,
    rim: 0.5,
    grain: 1.05,
    layers: [0.6, 0.28, 0.12],
    water: 0.1,
    forestShare: 0.5,
    shoreWidth: 3,
    highlandFrom: 0.66,
    rivers: 2,
    riverFrom: 0.3,
    trees: [0.45, 0.02],
    seedling: 0.9,
    grass: 1.1,
    damp: 0.05,
    temp: [6, 15, 4, -13],
    cover: [0.5, 0, 0.35, 1],
    snowline: 7 / 21,
    odds: [
      { clear: 5, rain: 2.5, storm: 0.5, drought: 0, snow: 2.5 },
      { clear: 6, rain: 3, storm: 1, drought: 0, snow: 0 },
      { clear: 5, rain: 2, storm: 0.4, drought: 0, snow: 3 },
      { clear: 4, rain: 0, storm: 0, drought: 0, snow: 7 },
    ],
    start: { rabbit: 90, fox: 9, deer: 40, wolf: 6, sheep: 0, dog: 0, frog: 0, heron: 0, buffalo: 0, goat: 16 },
  },
};

/** Các loài sinh sống ở một bản đồ */
export const residents = (biome: Biome): Species[] => ALL_SPECIES.filter((s) => BIOMES[biome].start[s] > 0);
