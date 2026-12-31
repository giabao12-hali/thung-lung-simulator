import type { Biome } from './biomes';

/** Danh sách hoạt động trong bảng Debug. File này chỉ có dữ liệu để giao diện dùng mà không kéo theo cả mô phỏng. */
export type Activity =
  | 'packHunt' | 'foxHunt' | 'foxWait' | 'ambush'
  | 'sentinel' | 'herdFlee' | 'guard' | 'freeze' | 'burrow' | 'dread'
  | 'rabbitBirth' | 'foxBirth' | 'deerBirth' | 'wolfBirth' | 'mate'
  | 'drink' | 'travel'
  | 'ford'
  | 'openWater' | 'breakIce' | 'eatSnow' | 'onIce' | 'warm'
  | 'sheepHunt' | 'bunch' | 'bark' | 'herd' | 'lure' | 'atFold' | 'sheepBirth' | 'dogBirth'
  | 'shepherdOut' | 'shepherdMow' | 'shepherdCount' | 'shepherdChase' | 'shepherdRaid' | 'shepherdGuard' | 'shy'
  | 'woodFell' | 'woodPlant' | 'fisherRow' | 'fisherNet' | 'rangerPatrol' | 'rangerAid'
  | 'buffaloHunt' | 'charge' | 'ring' | 'wallow' | 'heronFish' | 'heronFly' | 'dive' | 'croak' | 'hibernate' | 'mired'
  | 'frogBirth' | 'heronBirth' | 'buffaloBirth'
  | 'goatHunt' | 'climb' | 'perch' | 'duel' | 'snowhole' | 'plunge' | 'scavenge' | 'tail' | 'goatBirth'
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
      { key: 'shepherdOut', label: 'Người dắt, trông cừu', forced: false },
      { key: 'shepherdMow', label: 'Người cắt, gánh cỏ', forced: false },
      { key: 'shepherdCount', label: 'Người đếm cừu ở cổng', forced: false },
      { key: 'shepherdChase', label: 'Người xua sói', forced: false },
      { key: 'shepherdRaid', label: 'Người đi tìm sói để xua', forced: true },
      { key: 'shepherdGuard', label: 'Người thắp đèn, thức canh', forced: false },
      { key: 'shy', label: 'Thú tránh người, tránh đèn', forced: false },
      { key: 'sheepBirth', label: 'Cừu sắp sinh con', forced: true },
      { key: 'dogBirth', label: 'Chó sắp sinh con', forced: true },
    ],
  },
  {
    title: 'Tiều phu',
    only: 'forest',
    items: [
      { key: 'woodFell', label: 'Đi chặt cây già', forced: false },
      { key: 'woodPlant', label: 'Trồng cây non', forced: false },
      { key: 'shy', label: 'Thú tránh người', forced: false },
    ],
  },
  {
    title: 'Đầm lầy',
    only: 'marsh',
    items: [
      { key: 'fisherRow', label: 'Người chèo thuyền', forced: false },
      { key: 'fisherNet', label: 'Người thả lưới', forced: false },
      { key: 'shy', label: 'Thú tránh người', forced: false },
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
    title: 'Núi tuyết',
    only: 'snow',
    items: [
      { key: 'rangerPatrol', label: 'Kiểm lâm đi tuần', forced: false },
      { key: 'rangerAid', label: 'Kiểm lâm cứu con yếu', forced: true },
      { key: 'shy', label: 'Thú tránh người', forced: false },
      { key: 'goatHunt', label: 'Sói săn dê núi', forced: true },
      { key: 'climb', label: 'Dê leo vách tránh sói', forced: false },
      { key: 'perch', label: 'Dê đứng trên vách canh sói', forced: false },
      { key: 'duel', label: 'Dê đực húc nhau', forced: true },
      { key: 'snowhole', label: 'Thỏ vùi mình trong tuyết', forced: false },
      { key: 'plunge', label: 'Cáo nhảy bổ xuống tuyết', forced: true },
      { key: 'scavenge', label: 'Cáo tìm phần mồi của sói', forced: false },
      { key: 'tail', label: 'Cáo bám theo bầy sói', forced: false },
      { key: 'goatBirth', label: 'Dê sắp sinh con', forced: true },
    ],
  },
  {
    title: 'Săn mồi',
    items: [
      { key: 'packHunt', label: 'Bầy sói săn hươu', forced: true },
      { key: 'foxHunt', label: 'Cáo rình, vồ thỏ', forced: true },
      { key: 'foxWait', label: 'Cáo chờ ở miệng hang', forced: false },
      { key: 'ambush', label: 'Rình bên lối mòn', forced: true },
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
      { key: 'dread', label: 'Tránh nơi có con bị săn', forced: false },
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
