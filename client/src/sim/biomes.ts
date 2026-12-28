import { CLIMATE, SPECIES, ZONES } from './config';
import { ALL_SPECIES, type Species } from './types';

export const ALL_BIOMES = ['forest', 'steppe', 'marsh', 'snow'] as const;
export type Biome = (typeof ALL_BIOMES)[number];

type Four = readonly [number, number, number, number];
export const NEVER = Infinity;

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
  /** Chỗ của bản đồ trên vùng chung (km, x về đông, y về nam) */
  geo: { x: number; y: number };
  /** Vùng phải mang tới bao nhiêu mây mưa thì ở đây mới mưa (tuyết), và bao nhiêu thì thành bão, theo mùa; NEVER = không bao giờ */
  rainAt: Four;
  stormAt: Four;
  /** Áp cao nóng khô mạnh chừng nào thì thành hạn */
  droughtAt: Four;
  /** Mỗi ngày hè, khả năng có giông nhiệt lúc chiều */
  heatStorm: number;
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
    geo: { x: 640, y: 230 },
    rainAt: [8.5, 9, 10.3, 7.7],
    stormAt: [21.5, 20, 23, NEVER],
    droughtAt: [NEVER, 8, 10, NEVER],
    heatStorm: 0.12,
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
    temp: [13, 28, 11, -11],
    cover: [0, 0, 0, 0.85],
    snowline: 9,
    geo: { x: 270, y: 560 },
    rainAt: [10, 7.5, 9.5, 8.3],
    stormAt: [19.5, 15, 18, NEVER],
    droughtAt: [NEVER, 7, 12, NEVER],
    heatStorm: 0.14,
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
    temp: [17, 26.4, 16, -0.4],
    cover: [0, 0, 0, 0.2],
    snowline: 9,
    geo: { x: 720, y: 590 },
    rainAt: [7.2, 7, 9.8, 14],
    stormAt: [20.5, 24, 28, NEVER],
    droughtAt: [NEVER, 15, 15, NEVER],
    heatStorm: 0.2,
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
    temp: [7, 15.3, 4.6, -12.4],
    cover: [0.5, 0, 0.35, 1],
    snowline: 7 / 21,
    geo: { x: 230, y: 180 },
    rainAt: [4.6, 6.8, 3.4, 2.8],
    stormAt: [23, 19, 21.5, NEVER],
    droughtAt: [NEVER, NEVER, NEVER, NEVER],
    heatStorm: 0.05,
    start: { rabbit: 90, fox: 9, deer: 40, wolf: 6, sheep: 0, dog: 0, frog: 0, heron: 0, buffalo: 0, goat: 16 },
  },
};

/** Các loài sinh sống ở một bản đồ */
export const residents = (biome: Biome): Species[] => ALL_SPECIES.filter((s) => BIOMES[biome].start[s] > 0);
