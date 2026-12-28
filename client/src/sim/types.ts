import type { Rivers } from './rivers';
import type { Rng } from './rng';

export const ALL_SPECIES = ['rabbit', 'fox', 'deer', 'wolf'] as const;
export type Species = (typeof ALL_SPECIES)[number];
export type Hunter = 'fox' | 'wolf';
export type DeathCause = 'hunger' | 'thirst' | 'hunted' | 'age' | 'fire' | 'ice';

export const enum State {
  Wander,
  Rest,
  Eat,
  Drink,
  Flee,
  Hide,
  Hunt,
  Mate,
  Travel,
  /** Rình hoặc vây mồi, đi thấp người */
  Stalk,
  /** Đứng im: canh gác hoặc nín thở */
  Alert,
  /** Hươu đực chắn trước con non */
  Guard,
}

/** Thức ăn ngoài con mồi */
export type Food = 'grass' | 'sapling' | 'fruit' | 'bark' | 'mice';

/** Con vật đang tính làm gì, chi tiết hơn State; giao diện dùng để kể lại */
export type Intent =
  | 'encircle' | 'flank' | 'chase' | 'cutoff' | 'follow' | 'scent'
  | 'stalk' | 'pounce' | 'wait' | 'avoid'
  | 'sentinel' | 'herdflee' | 'guard' | 'mother'
  | 'freeze' | 'warn' | 'zigzag' | 'burrow'
  | 'fire' | 'shelter' | 'waterhole' | 'ford' | 'wade'
  | 'openwater' | 'breakice' | 'snow' | 'crossice' | 'thinice' | 'warm' | 'huddle';

/** Vì sao con mồi này bị chọn */
export type Reason = 'young' | 'old' | 'weak' | 'lone' | 'snow' | 'cornered' | 'exposed' | 'distracted' | 'near' | 'ice';

/** Kế hoạch săn chung của một bầy sói */
export interface Hunt {
  leader: number;
  prey: number;
  phase: 'encircle' | 'chase';
  since: number;
  reasons: Reason[];
}

export interface Animal {
  /** Vùng sống đang chuyển tới, chỉ có nghĩa khi đang di chuyển */
  bound: number;
  id: number;
  species: Species;
  female: boolean;
  x: number;
  y: number;
  heading: number;
  /** 0 = chết đói, 1 = no */
  energy: number;
  /** 0 = chết khát, 1 = đủ nước */
  water: number;
  age: number;
  maxAge: number;
  /** Số ngày tới khi sinh, 0 = không mang thai */
  pregnant: number;
  cooldown: number;
  state: State;
  tx: number;
  ty: number;
  targetId: number;
  /** Số tick đã rượt đuổi; âm = đang thở dốc */
  chase: number;
  /** Số con đã sinh */
  offspring: number;
  /** Con đực của lứa đang mang hoặc lứa gần nhất, 0 = không rõ */
  mate: number;
  /** Mỡ hoặc mồi giấu, 0..1; chỉ dùng tới khi đói */
  reserve: number;
  /** Món đang ăn, chỉ để hiển thị */
  food: Food | null;
  intent: Intent | null;
  /** Sói: id con đầu đàn; 0 = chưa có bầy */
  leader: number;
  reasons: Reason[];
  /** Tick bắt đầu rình */
  since: number;
  /** Thú săn mà đồng loại vừa báo động, và báo động còn hiệu lực tới tick nào */
  alarmBy: number;
  alarmUntil: number;
}

export interface Sample {
  day: number;
  counts: Record<Species, number>;
  /** Phần đất có cỏ / có cây, 0..1 */
  grass: number;
  trees: number;
}

export interface ChronicleEntry {
  day: number;
  kind: 'extinction' | 'migration' | 'year' | 'boom' | 'weather' | 'fire' | 'life';
  text: string;
  /** Con vật được nhắc tới, để bấm vào xem */
  who?: number;
}

/** Một chuyện đáng nhớ trong đời con vật */
export interface LifeEvent {
  day: number;
  /** Số lần liên tiếp, với chuyện lặp lại */
  times: number;
  kind: 'birth' | 'escape' | 'kill' | 'loss' | 'spared' | 'fire' | 'ice' | 'ford' | 'lead' | 'death';
  text: string;
}

/** Hồ sơ của một con vật, giữ lại cả sau khi nó chết */
export interface Kin {
  id: number;
  species: Species;
  female: boolean;
  /** Tên có sẵn */
  given: string;
  /** Tên người chơi đặt; null = dùng tên có sẵn */
  name: string | null;
  loved: boolean;
  /** Có từ đầu, sinh ra ở đây, hay từ ngoài núi tới */
  origin: 'start' | 'born' | 'migrant';
  born: number;
  died: number | null;
  cause: DeathCause | null;
  killer: { id: number; species: Species } | null;
  /** Vùng nơi nó chết */
  zone: number;
  /** 0 = không rõ */
  mother: number;
  father: number;
  children: number[];
  generation: number;
  events: LifeEvent[];
  escapes: number;
  kills: number;
  winters: number;
  ledTicks: number;
  alpha: boolean;
  /** Đang đói lả hoặc khát lả */
  low: 'hunger' | 'thirst' | null;
  forded: boolean;
  /** Lần cuối báo tin nó bị đuổi */
  warned: number;
}

export interface Terrain extends Rivers {
  height: Float32Array;
  waterLevel: number;
  water: Uint8Array;
  /** Bước kế tiếp trên đường ngắn nhất tới bờ nước */
  toShore: Int32Array;
  shoreDist: Int32Array;
  land: number[];
  /** Vùng sống của mỗi ô, xem Zone */
  zone: Uint8Array;
  /** Bước kế tiếp trên đường vào từng vùng */
  toZone: Int32Array[];
  /** Với ô nước: đường vào bờ gần nhất và khoảng cách tới bờ */
  toLand: Int32Array;
  offshore: Int32Array;
}

/** Vì sao trời như thế này: yên, mây giông đang dồn, giông nhiệt, khí lạnh tràn về, hơi ẩm, khối khí khô, gọi từ Debug */
export type SkyCause = 'calm' | 'brewing' | 'heat' | 'front' | 'humid' | 'ridge' | 'forced';
/** Lửa bắt đầu từ đâu: sét, than âm ỉ trong thân cây, hoặc châm từ Debug */
export type FireCause = 'lightning' | 'ember' | 'forced';

export type Sky = 'clear' | 'rain' | 'storm' | 'drought' | 'snow';

/** Các số 0..1 đổi dần theo kiểu trời, để cả mô phỏng lẫn hình vẽ đều không bị giật */
export interface Weather {
  kind: Sky;
  cause: SkyCause;
  /** Mây giông đang dồn lên, chờ tới chiều */
  brewing: boolean;
  since: number;
  until: number;
  rain: number;
  snow: number;
  cloud: number;
  wind: number;
  /** Hướng gió thổi tới, radian */
  angle: number;
  /** Mức khô hạn */
  heat: number;
  /** Mực hồ: -1 = cạn nhất, 0 = bình thường, dương = dâng */
  lake: number;
  /** °C */
  temp: number;
  /** Phần độ bị khối khí lạnh kéo xuống */
  chill: number;
  /** Độ ẩm không khí */
  humid: number;
  /** Số ngày liền không mưa, không tuyết */
  dryDays: number;
  /** Độ ẩm đất trung bình */
  soil: number;
  /** Nguy cơ cháy của cả thung lũng */
  risk: number;
  /** Tia sét gần nhất */
  bolt: { x: number; y: number; tick: number } | null;
}

/** Đám cháy hiện tại hoặc gần nhất */
export interface Blaze {
  cause: FireCause;
  dryDays: number;
  limit: number;
  burnt: number;
  /** Số ô đã cháy theo vùng */
  zones: number[];
}

export interface World {
  seed: number;
  rng: Rng;
  /** Bộ ngẫu nhiên riêng của trời đất, để động vật không làm đổi thời tiết */
  sky: Rng;
  weather: Weather;
  /** Phần nhiên liệu còn lại của ô đang cháy, 0 = không cháy */
  fire: Float32Array;
  burning: number[];
  ash: Float32Array;
  /** Lá khô và cỏ úa trên mặt đất */
  litter: Float32Array;
  embers: { tile: number; until: number }[];
  /** Độ dày băng của ô nước */
  ice: Float32Array;
  /** Ô không đi qua được: nước chưa đóng băng đủ dày */
  blocked: Uint8Array;
  /** Phần mặt nước đã có băng */
  iceShare: number;
  /** Chỗ ven bờ có mạch nước ấm */
  springs: number[];
  /** Đường tới chỗ uống được gần nhất */
  toWater: { next: Int32Array; dist: Int32Array };
  /** Đường từ mặt băng vào bờ, tránh các hố nước hở */
  offIce: Int32Array;
  /** Đường tới đoạn bờ có băng đủ mỏng để thú lớn phá được */
  toThinIce: { next: Int32Array; dist: Int32Array };
  blaze: Blaze;
  tick: number;
  terrain: Terrain;
  moisture: Float32Array;
  nutrients: Float32Array;
  grass: Float32Array;
  tree: Float32Array;
  /** Quả mọng và hạt trên cây trưởng thành */
  fruit: Float32Array;
  burrow: Uint8Array;
  toBurrow: Int32Array;
  burrowDist: Int32Array;
  burrowsDirty: boolean;
  animals: Animal[];
  hunts: Hunt[];
  /** Ký ức về nơi đồng loại bị bắt, theo ô lớn của lưới hàng xóm; phai dần mỗi ngày */
  danger: { rabbit: Float32Array; deer: Float32Array };
  nextId: number;
  chronicle: ChronicleEntry[];
  /** Gia phả, theo id */
  kin: Map<number, Kin>;
  /** Tin về những con được yêu thích, chờ gửi tới giao diện */
  news: { id: number; text: string }[];
  /** Số liệu để biên niên sử so sánh: số chết trong mùa đông, số bầy sói, dòng dõi đông nhất */
  saga: { toll: number; worst: number; packs: number; seen: number; steady: number; lineage: Record<Species, number> };
  history: Sample[];
  deaths: Record<Species, Record<DeathCause, number>>;
  extinct: Record<Species, boolean>;
  /** Những con vừa chết trong tick này và lý do */
  justDied: Map<number, DeathCause>;
}
