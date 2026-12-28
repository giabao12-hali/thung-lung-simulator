/** Danh sách hoạt động trong bảng Debug. File này chỉ có dữ liệu để giao diện dùng mà không kéo theo cả mô phỏng. */
export type Activity =
  | 'packHunt' | 'foxHunt' | 'foxWait'
  | 'sentinel' | 'herdFlee' | 'guard' | 'freeze' | 'burrow'
  | 'rabbitBirth' | 'foxBirth' | 'deerBirth' | 'wolfBirth' | 'mate'
  | 'drink' | 'travel'
  | 'ford'
  | 'openWater' | 'breakIce' | 'eatSnow' | 'onIce' | 'warm'
  | 'fleeFire' | 'shelter' | 'waterhole';

interface Entry {
  key: Activity;
  label: string;
  /** Có thể bắt xảy ra ngay; nếu không thì chỉ xem được khi nó tự diễn ra */
  forced: boolean;
}

export const ACTIVITY_GROUPS: { title: string; items: Entry[] }[] = [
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
