import type { Biome } from './biomes';

/** Danh sách hoạt động trong bảng Debug. File này chỉ có dữ liệu để giao diện dùng mà không kéo theo cả mô phỏng. */
export type Activity =
  | 'packHunt' | 'foxHunt' | 'foxWait'
  | 'sentinel' | 'herdFlee' | 'guard' | 'freeze' | 'burrow'
  | 'rabbitBirth' | 'foxBirth' | 'deerBirth' | 'wolfBirth' | 'mate'
  | 'drink' | 'travel'
  | 'ford'
  | 'openWater' | 'breakIce' | 'eatSnow' | 'onIce' | 'warm'
  | 'sheepHunt' | 'bunch' | 'bark' | 'herd' | 'lure' | 'atFold' | 'sheepBirth' | 'dogBirth'
  | 'buffaloHunt' | 'charge' | 'ring' | 'wallow' | 'heronFish' | 'heronFly' | 'dive' | 'croak' | 'hibernate' | 'mired'
  | 'frogBirth' | 'heronBirth' | 'buffaloBirth'
  | 'fleeFire' | 'shelter' | 'waterhole';

interface Entry {
  key: Activity;
  label: string;
  /** Có thể bắt xảy ra ngay; nếu không thì chỉ xem được khi nó tự diễn ra */
  forced: boolean;
}

export const ACTIVITY_GROUPS: { title: string; only?: Biome; items: Entry[] }[] = [
  {
    title: 'Đàn cừu và chó',
    only: 'steppe',
    items: [
      { key: 'sheepHunt', label: 'Sói rình đàn cừu', forced: true },
      { key: 'bark', label: 'Chó chặn sói', forced: false },
      { key: 'lure', label: 'Sói nhử chó đi', forced: false },
      { key: 'bunch', label: 'Cừu dồn cụm', forced: false },
      { key: 'herd', label: 'Chó lùa cừu lạc', forced: false },
      { key: 'atFold', label: 'Nghỉ, ăn trong lán', forced: false },
      { key: 'sheepBirth', label: 'Cừu sắp sinh con', forced: true },
      { key: 'dogBirth', label: 'Chó sắp sinh con', forced: true },
    ],
  },
  {
    title: 'Đầm lầy',
    only: 'marsh',
    items: [
      { key: 'buffaloHunt', label: 'Sói vây đàn trâu', forced: true },
      { key: 'charge', label: 'Trâu húc sói', forced: false },
      { key: 'ring', label: 'Trâu đứng vòng che con', forced: false },
      { key: 'wallow', label: 'Trâu đầm mình', forced: false },
      { key: 'heronFish', label: 'Diệc đứng rình', forced: false },
      { key: 'heronFly', label: 'Diệc đang bay', forced: false },
      { key: 'dive', label: 'Ếch lặn trốn', forced: false },
      { key: 'croak', label: 'Ếch kêu gọi bạn', forced: false },
      { key: 'hibernate', label: 'Ếch ngủ đông', forced: false },
      { key: 'mired', label: 'Hươu, sói lún bùn', forced: false },
      { key: 'frogBirth', label: 'Ếch sắp đẻ', forced: true },
      { key: 'heronBirth', label: 'Diệc sắp có con', forced: true },
      { key: 'buffaloBirth', label: 'Trâu sắp sinh con', forced: true },
    ],
  },
  {
    title: 'Săn mồi',
    items: [
      { key: 'packHunt', label: 'Bầy sói săn hươu', forced: true },
      { key: 'foxHunt', label: 'Cáo rình, vồ thỏ', forced: true },
      { key: 'foxWait', label: 'Cáo chờ ở miệng hang', forced: false },
    ],
  },
  {
    title: 'Phòng thủ',
    items: [
      { key: 'herdFlee', label: 'Đàn hươu chạy trốn', forced: true },
      { key: 'burrow', label: 'Thỏ chạy về hang', forced: true },
      { key: 'sentinel', label: 'Hươu đứng gác', forced: false },
      { key: 'guard', label: 'Hươu đực chắn con non', forced: false },
      { key: 'freeze', label: 'Thỏ nằm im', forced: false },
    ],
  },
  {
    title: 'Sinh sản',
    items: [
      { key: 'rabbitBirth', label: 'Thỏ sắp sinh con', forced: true },
      { key: 'deerBirth', label: 'Hươu sắp sinh con', forced: true },
      { key: 'foxBirth', label: 'Cáo sắp sinh con', forced: true },
      { key: 'wolfBirth', label: 'Sói sắp sinh con', forced: true },
      { key: 'mate', label: 'Tìm bạn đời', forced: false },
    ],
  },
  {
    title: 'Trước thời tiết',
    items: [
      { key: 'fleeFire', label: 'Chạy tránh lửa', forced: false },
      { key: 'shelter', label: 'Trú bão', forced: false },
      { key: 'waterhole', label: 'Tìm về bờ nước', forced: false },
    ],
  },
  {
    title: 'Sống qua mùa đông',
    items: [
      { key: 'openWater', label: 'Tới chỗ nước còn mở', forced: false },
      { key: 'breakIce', label: 'Phá băng để uống', forced: false },
      { key: 'eatSnow', label: 'Ăn tuyết thay nước', forced: false },
      { key: 'onIce', label: 'Đi trên mặt hồ băng', forced: false },
      { key: 'warm', label: 'Nằm giữ ấm', forced: false },
    ],
  },
  {
    title: 'Đời thường',
    items: [
      { key: 'ford', label: 'Lội qua sông', forced: false },
      { key: 'drink', label: 'Đi uống nước', forced: false },
      { key: 'travel', label: 'Chuyển vùng theo mùa', forced: false },
    ],
  },
];
export const ALL_ACTIVITIES = ACTIVITY_GROUPS.flatMap((g) => g.items);

/** Đích của nút tua: đầu một mùa (0..3), hoặc giờ sáng / đêm kế tiếp */
export type SkipTo = 0 | 1 | 2 | 3 | 'morning' | 'night';
