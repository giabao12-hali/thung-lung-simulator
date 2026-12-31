import type { Genes } from '../sim/genes';
import type { Biome } from '../sim/biomes';
import type { Zone } from '../sim/habits';
import type { ValleyInfo } from './storage';
import type { WorldEvent } from '../sim/events';
import type { Row } from '../sim/ledger';
import type { Life, Relative } from '../sim/lineage';
import type { Activity, SkipTo } from '../sim/activities';
import type { Aim } from '../sim/powers';
import type { Chances, Courtship, Deed, Heir, Threat } from '../sim/ride';
import type { Beast } from '../sim/prowl';
import type { Power } from '../sim/powerlist';
import type { ChronicleEntry, DeathCause, FireCause, Food, Haunt, Intent, Miracle, Reason, GeneSample, Sample, Settler, SettlerTask, Sky, ShepherdTask, Species, Stance, State, Weather } from '../sim/types';

/** Mỗi con vật chiếm ANIMAL_STRIDE số trong `animals`: id, loài (thứ tự trong ALL_SPECIES), x, y, hướng, trạng thái, cỡ, hươu: có gạc, diệc: đang bay (0/1), cáo tuyết: cú nhảy đang tới đâu (0..1), gen chân, gen lông */
export const ANIMAL_STRIDE = 10;

export type ToWorker =
  /** Mở lại thung lũng lưu gần nhất; chưa có thì tạo từ hạt giống này */
  | { type: 'resume'; seed: number }
  | { type: 'start'; seed: number }
  | { type: 'open'; id: string }
  | { type: 'delete'; id: string }
  /** Gói một thế giới lại để gửi lên mạng, và cất một thế giới lấy từ mạng về */
  | { type: 'export'; id: string }
  | { type: 'import'; info: ValleyInfo; data: Uint8Array<ArrayBuffer> }
  /** Sang xem bản đồ khác của cùng thế giới; các bản đồ còn lại vẫn chạy */
  | { type: 'visit'; biome: Biome }
  /** Màn hình toàn cảnh đang mở thì worker mới gửi tình hình cả bốn bản đồ */
  | { type: 'overview'; open: boolean }
  /** Bảng Thống kê mở thì worker mới gửi sổ, mỗi ngày trong game một lần */
  | { type: 'stats'; open: boolean }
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
  /** Nhập vai một con vật, null = thôi */
  | { type: 'ride'; id: number | null }
  | { type: 'steer'; angle: number | null; run: boolean; sneak: boolean }
  | { type: 'deed'; deed: Deed }
  /** Chọn bạn đời cho con đang nhập vai */
  | { type: 'fancy'; id: number }
  | { type: 'rename'; id: number; name: string }
  | { type: 'love'; id: number; loved: boolean }
  | { type: 'skip'; to: SkipTo }
  /** Dùng một quyền năng ở bản đồ đang xem */
  | { type: 'cast'; power: Power; aim: Aim }
  /** Đổi thời tiết ngay, đốt một góc rừng, đóng băng hồ, hoặc gọi sương */
  | { type: 'weather'; kind: Sky | 'fire' | 'ice' | 'fog' };

/** Thời tiết gửi kèm mỗi khung hình */
export type WeatherFrame = Pick<Weather, 'cause' | 'brewing' | 'temp' | 'humid' | 'dryDays' | 'risk' | 'kind' | 'rain' | 'snow' | 'cloud' | 'wind' | 'angle' | 'heat' | 'lake' | 'river' | 'pack' | 'flood' | 'fog' | 'bolt' | 'pressure'> & {
  /** Sương này do gọi từ bảng Debug */
  fogCalled: boolean;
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
  /** Đang lội trong bùn */
  mired: boolean;
  state: State;
  intent: Intent | null;
  /** Con mồi đang nhắm và vì sao chọn nó */
  target: { id: number; species: Species; reasons: Reason[] } | null;
  /** Thú săn: những chỗ bên lối mòn nó nhớ là đáng rình, chỗ tốt nhất đứng trước */
  haunts: Haunt[];
  /** Thú ăn cỏ: những nơi có con bị săn mà loài này đang tránh, nơi đáng sợ nhất đứng trước */
  shunned: { x: number; y: number; worth: number }[];
  /** Các thành viên khác trong bầy sói */
  mates: number[];
  /** Sói đang dẫn bầy */
  leads: boolean;
  /** Đang được nhập vai thì có thể làm gì ở chỗ này */
  can: Chances | null;
  /** Đang được nhập vai thì chuyện kết đôi tới đâu */
  love: Courtship | null;
  /** Đang được nhập vai thì mồi, đàn và bầy ra sao */
  beast: Beast | null;
  /** Vừa chết khi đang được nhập vai: những con có thể sống tiếp thay nó */
  heirs: Heir[];
  /** Quen hay sợ người chăn cừu, -1..1; null nếu nơi này không có người, hoặc là vật nuôi */
  trust: number | null;
  /** null = con chết từ trước khi có gen */
  genes: Genes | null;
  /** Có giá trị khi con vật vừa chết */
  died: DeathCause | null;
}

/** 'elsewhere': tab khác đang mở cùng thung lũng này nên tab này không ghi */
export type Saving = 'ok' | 'elsewhere' | 'failed';

/** Hình dạng một bản đồ, chỉ gửi một lần khi mở thế giới */
export interface LandShape {
  biome: Biome;
  height: Float32Array;
  waterLevel: number;
  land: Int32Array;
  zone: Uint8Array;
  river: Uint8Array;
  /** Ô đặt lán chăn cừu, nếu có */
  fold: number | null;
}

/** Đàn cừu của bản đồ đang xem */
export interface FlockFrame {
  out: boolean;
  hay: number;
}

/** Người chăn cừu của bản đồ đang xem */
/** Nhà và bến của người ở bản đồ này, không đổi */
export type SettlerPlace = Pick<Settler, 'kind' | 'house' | 'pier'>;
/** Tiều phu, người đánh cá hoặc kiểm lâm */
export interface SettlerFrame {
  kind: Settler['kind'];
  name: string;
  x: number;
  y: number;
  heading: number;
  task: SettlerTask;
  inside: boolean;
  afloat: boolean;
  boat: { x: number; y: number; dir: number } | null;
  load: number;
  stock: number;
  /** Cá còn lại trong hồ, 0..1 */
  fish: number;
  count: number;
  total: number;
  /** Con vật cứu được gần nhất */
  last: { name: string; species: Species; ago: number } | null;
  sign: { text: string; ago: number } | null;
  /** Số chỗ đang kiêng */
  taboo: number;
  tame: number;
}

export interface ShepherdFrame {
  name: string;
  x: number;
  y: number;
  heading: number;
  task: ShepherdTask;
  inside: boolean;
  driving: boolean;
  /** Xe nông trại: chỗ đang đứng và hướng mũi */
  van: { x: number; y: number; dir: number };
  /** Đã tới đám cỏ và đang vung liềm */
  cutting: boolean;
  /** Cỏ đang gánh và gánh nặng nhất, tính theo phần của lán đầy */
  load: number;
  most: number;
  loads: number;
  /** Đèn canh ở cổng lán đang sáng; đang lo vì mới mất cừu */
  lamp: boolean;
  worried: boolean;
  /** Số lần xua sói năm nay; số cừu đã mất từ trước tới nay, và con mất gần nhất cách đây bao nhiêu nhịp */
  driven: number;
  /** Giận sói tới đâu, thái độ, điều nghĩ về điềm mới nhất, số sói đã giết */
  grudge: number;
  stance: Stance;
  sign: { text: string; ago: number } | null;
  culled: number;
  lost: number;
  last: { name: string; ago: number } | null;
  /** Số thú hoang đã quen người */
  tame: number;
  sheep: number;
  dogs: number;
}

/** Tình hình một bản đồ cho màn hình toàn cảnh */
export interface LandPulse {
  biome: Biome;
  tick: number;
  counts: Record<Species, number>;
  sky: Sky;
  temp: number;
  burning: boolean;
  hunting: boolean;
  /** Phần mặt nước đã có băng */
  ice: number;
  /** 0..255 mỗi ô */
  grass: Uint8Array;
  tree: Uint8Array;
  /** Loài, x, y của từng con */
  animals: Float32Array;
}

/** id con vật chỉ là duy nhất trong một bản đồ */
export type LovedOne = Relative & { biome: Biome };

/** Sổ của bản đồ đang xem */
export interface Stats {
  biome: Biome;
  history: Sample[];
  rows: Row[];
  events: WorldEvent[];
  /** Sổ gen của cả bốn bản đồ, để so với nhau */
  evolution: { biome: Biome; log: GeneSample[] }[];
}

export type FromWorker =
  | { type: 'stats'; stats: Stats }
  | { type: 'lands'; lands: LandShape[] }
  | { type: 'pulse'; lands: LandPulse[] }
  | { type: 'valleys'; valleys: ValleyInfo[]; current: string; saving: Saving }
  /** Trả lời cho 'export' và 'import' */
  | { type: 'exported'; id: string; pack: { info: ValleyInfo; data: Uint8Array<ArrayBuffer> } | null }
  | { type: 'imported'; id: string; trouble: 'busy' | 'broken' | null }
  /** fresh: thế giới vừa tạo */
  | { type: 'world'; fresh: boolean; biome: Biome; seed: number; height: Float32Array; waterLevel: number; land: Int32Array; zone: Uint8Array; river: Uint8Array; riverTop: Float32Array; downstream: Int32Array; fold: number | null; /** Nhà người chăn cừu: tâm và hướng cửa */ house: { x: number; y: number; dir: number } | null; settler: SettlerPlace | null }
  /** hunt: id con đầu đàn của cuộc săn đang diễn ra, 0 = không có */
  | { type: 'frame'; tick: number; animals: Float32Array; hunt: number; /** Cuộc săn đó nhắm vào loài nào */ quarry: Species | null; weather: WeatherFrame; flock: FlockFrame | null; shepherd: ShepherdFrame | null; settler: SettlerFrame | null; /** Xác mồi trên núi tuyết: x, y, phần thịt còn lại */ carrion: number[]; spirit: number; /** Linh Khí thêm được mỗi ngày */ spiritPerDay: number; miracles: Miracle[]; /** Thú săn mà con đang nhập vai nghe thấy */ threats: Threat[] }
  /** RGBA mỗi ô: cỏ, cây, độ ẩm, hang */
  | { type: 'fields'; data: Uint8Array; /** Bốn số mỗi ô: lửa, tro, băng, bùn hoặc vách đá */ scars: Uint8Array; /** Độ mòn vì chân thú, trên lưới mịn TRAIL_SIZE */ trails: Uint8Array }
  /** Trả lời cho 'cast'; refused = lý do không dùng được */
  | { type: 'cast'; power: Power; x: number; y: number; /** Con vật vừa được chữa lành */ id: number | null; refused: string | null }
  /** Chỗ vừa châm lửa, để camera tới xem */
  | { type: 'spot'; x: number; y: number }
  | { type: 'detail'; detail: AnimalDetail }
  /** Gia phả và tiểu sử của con đang chọn, thưa hơn 'detail' */
  | { type: 'life'; life: Life }
  | { type: 'loved'; loved: LovedOne[] }
  /** Chuyện vừa xảy ra với những con được yêu thích */
  | { type: 'news'; biome: Biome; news: { id: number; text: string }[] }
  | { type: 'activities'; counts: Partial<Record<Activity, number>> }
  /** Trả lời cho 'activity'; id = null nghĩa là không có con nào phù hợp */
  | { type: 'found'; activity: Activity; id: number | null }
  | { type: 'day'; history: Sample[]; chronicle: ChronicleEntry[] };
