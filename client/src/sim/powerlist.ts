/** Danh sách quyền năng của người chơi. File này chỉ có dữ liệu để giao diện dùng mà không kéo theo cả mô phỏng. */
export type Power = 'rain' | 'sow' | 'mist' | 'heal' | 'ward' | 'call' | 'bolt' | 'meteor';

export interface PowerInfo {
  key: Power;
  label: string;
  /** Linh Khí phải trả */
  cost: number;
  /** Tầm ảnh hưởng, tính bằng ô */
  radius: number;
  /** Nhắm vào mặt đất hay vào một con vật */
  aim: 'ground' | 'animal';
  blurb: string;
  color: string;
}

export const POWERS: PowerInfo[] = [
  { key: 'rain', label: 'Mưa lành', cost: 15, radius: 9, aim: 'ground', color: '#8ec5ee', blurb: 'Mưa một buổi tại một chỗ: đất ẩm lại, lửa tắt' },
  { key: 'sow', label: 'Gieo mầm', cost: 20, radius: 6, aim: 'ground', color: '#b5e36b', blurb: 'Cỏ mọc dày ngay, thêm vài cây non' },
  { key: 'mist', label: 'Sương mù', cost: 12, radius: 9, aim: 'ground', color: '#d5dfe6', blurb: 'Một ngày đêm sương dày: thú khó thấy nhau, người ở yên trong nhà' },
  { key: 'heal', label: 'Chữa lành', cost: 8, radius: 1, aim: 'animal', color: '#ffe08a', blurb: 'Một con vật no nê, hết khát và lại sức' },
  { key: 'ward', label: 'Kết giới', cost: 25, radius: 7, aim: 'ground', color: '#c3b1ff', blurb: 'Trong một ngày đêm, con mồi ở trong vòng không bị săn' },
  { key: 'call', label: 'Gọi đàn', cost: 35, radius: 2.5, aim: 'ground', color: '#ffc58f', blurb: 'Một đàn nhỏ từ ngoài núi tới, kể cả loài đã tuyệt chủng' },
  { key: 'bolt', label: 'Gọi sét', cost: 12, radius: 1, aim: 'ground', color: '#eaf1ff', blurb: 'Đất khô có cây cỏ thì bốc cháy' },
  { key: 'meteor', label: 'Sao băng', cost: 50, radius: 5, aim: 'ground', color: '#ff8a5c', blurb: 'San phẳng một khoảnh và gây cháy; tro làm đất màu mỡ' },
];

export const powerOf = (key: Power) => POWERS.find((p) => p.key === key)!;
