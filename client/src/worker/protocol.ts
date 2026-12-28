import type { Zone } from '../sim/habits';
import type { ValleyInfo } from './storage';
import type { Life, Relative } from '../sim/lineage';
import type { Activity, SkipTo } from '../sim/activities';
import type { ChronicleEntry, DeathCause, FireCause, Food, Intent, Reason, Sample, Sky, Species, State, Weather } from '../sim/types';

/** Mỗi con vật chiếm ANIMAL_STRIDE số trong `animals`: id, loài (thứ tự trong ALL_SPECIES), x, y, hướng, trạng thái, cỡ, có gạc (0/1) */
export const ANIMAL_STRIDE = 8;

export type ToWorker =
  /** Mở lại thung lũng lưu gần nhất; chưa có thì tạo từ hạt giống này */
  | { type: 'resume'; seed: number }
  | { type: 'start'; seed: number }
  | { type: 'open'; id: string }
  | { type: 'delete'; id: string }
  /** Trang sắp ẩn hoặc đóng: lưu ngay */
  | { type: 'save' }
  | { type: 'speed'; speed: number }
  /** null = thôi dõi theo */
  | { type: 'watch'; id: number | null }
  /** Bảng Debug mở thì worker mới đếm hoạt động */
  | { type: 'debug'; open: boolean }
  /** Tìm con kế tiếp sau `after` đang làm việc này, hoặc bắt việc này xảy ra */
  | { type: 'activity'; activity: Activity; force: boolean; after: number }
  /** Tên trống = lấy lại tên có sẵn */
  | { type: 'rename'; id: number; name: string }
  | { type: 'love'; id: number; loved: boolean }
  | { type: 'skip'; to: SkipTo }
  /** Đổi thời tiết ngay, đốt một góc rừng, hoặc đóng băng hồ */
  | { type: 'weather'; kind: Sky | 'fire' | 'ice' };

/** Thời tiết gửi kèm mỗi khung hình */
export type WeatherFrame = Pick<Weather, 'cause' | 'brewing' | 'temp' | 'humid' | 'dryDays' | 'risk' | 'kind' | 'rain' | 'snow' | 'cloud' | 'wind' | 'angle' | 'heat' | 'lake' | 'bolt'> & {
  /** Số ô đang cháy và một ô trong số đó */
  burning: number;
  fireCause: FireCause;
  /** Phần mặt hồ đã đủ băng để đi lên, 0..1 */
  ice: number;
  fireAt: { x: number; y: number } | null;
};

export interface AnimalDetail {
  id: number;
  species: Species;
  female: boolean;
  age: number;
  adult: boolean;
  energy: number;
  water: number;
  pregnant: boolean;
  offspring: number;
  reserve: number;
  food: Food | null;
  zone: Zone;
  state: State;
  intent: Intent | null;
  /** Con mồi đang nhắm và vì sao chọn nó */
  target: { id: number; species: Species; reasons: Reason[] } | null;
  /** Các thành viên khác trong bầy sói */
  mates: number[];
  /** Sói đang dẫn bầy */
  leads: boolean;
  /** Có giá trị khi con vật vừa chết */
  died: DeathCause | null;
}

/** 'elsewhere': tab khác đang mở cùng thung lũng này nên tab này không ghi */
export type Saving = 'ok' | 'elsewhere' | 'failed';

export type FromWorker =
  | { type: 'valleys'; valleys: ValleyInfo[]; current: string; saving: Saving }
  | { type: 'world'; seed: number; height: Float32Array; waterLevel: number; land: Int32Array; zone: Uint8Array; river: Uint8Array; riverTop: Float32Array; downstream: Int32Array }
  /** hunt: id con đầu đàn của cuộc săn đang diễn ra, 0 = không có */
  | { type: 'frame'; tick: number; animals: Float32Array; hunt: number; weather: WeatherFrame }
  /** RGBA mỗi ô: cỏ, cây, độ ẩm, hang */
  | { type: 'fields'; data: Uint8Array; /** Bốn số mỗi ô: lửa, tro, băng, bỏ trống */ scars: Uint8Array }
  /** Chỗ vừa châm lửa, để camera tới xem */
  | { type: 'spot'; x: number; y: number }
  | { type: 'detail'; detail: AnimalDetail }
  /** Gia phả và tiểu sử của con đang chọn, thưa hơn 'detail' */
  | { type: 'life'; life: Life }
  | { type: 'loved'; loved: Relative[] }
  /** Chuyện vừa xảy ra với những con được yêu thích */
  | { type: 'news'; news: { id: number; text: string }[] }
  | { type: 'activities'; counts: Partial<Record<Activity, number>> }
  /** Trả lời cho 'activity'; id = null nghĩa là không có con nào phù hợp */
  | { type: 'found'; activity: Activity; id: number | null }
  | { type: 'day'; history: Sample[]; chronicle: ChronicleEntry[] };
