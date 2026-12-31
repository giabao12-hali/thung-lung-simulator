import type { Genes } from './genes';
import type { Biome } from './biomes';
import type { Books } from './ledger';
import type { Power } from './powerlist';
import type { Rivers } from './rivers';
import type { Rng } from './rng';

export const ALL_SPECIES = ['rabbit', 'fox', 'deer', 'wolf', 'sheep', 'dog', 'frog', 'heron', 'buffalo', 'goat'] as const;
export type Species = (typeof ALL_SPECIES)[number];
export type Hunter = 'fox' | 'wolf';
export type DeathCause = 'hunger' | 'thirst' | 'hunted' | 'age' | 'fire' | 'ice' | 'meteor' | 'culled';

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
export type Food = 'grass' | 'sapling' | 'fruit' | 'bark' | 'mice' | 'hay' | 'bowl' | 'insects' | 'frog' | 'fish' | 'lichen' | 'carrion';

/** Con vật đang tính làm gì, chi tiết hơn State; giao diện dùng để kể lại */
export type Intent =
  | 'encircle' | 'flank' | 'chase' | 'cutoff' | 'follow' | 'scent'
  | 'ambush' | 'toambush' | 'dread'
  | 'stalk' | 'pounce' | 'wait' | 'avoid'
  | 'sentinel' | 'herdflee' | 'guard' | 'mother'
  | 'freeze' | 'warn' | 'zigzag' | 'burrow'
  | 'fire' | 'shelter' | 'waterhole' | 'ford' | 'wade'
  | 'openwater' | 'breakice' | 'snow' | 'crossice' | 'thinice' | 'warm' | 'huddle'
  | 'bunch' | 'home' | 'fold' | 'hay' | 'trough' | 'bowl' | 'pasture' | 'driven'
  | 'patrol' | 'watch' | 'herd' | 'intercept' | 'bark'
  | 'lure' | 'repelled' | 'shy'
  | 'dive' | 'croak' | 'hibernate' | 'fly' | 'takeoff' | 'roost' | 'stand' | 'wadestalk'
  | 'charge' | 'ring' | 'inside' | 'wallow' | 'towallow' | 'rejoin'
  | 'snowhole' | 'snowbed' | 'plunge' | 'scavenge' | 'waitkill' | 'tocarrion' | 'tail'
  | 'perch' | 'climb' | 'ledge' | 'backoff' | 'butt' | 'yield' | 'won';

/** Vì sao con mồi này bị chọn */
export type Reason = 'young' | 'old' | 'weak' | 'lone' | 'snow' | 'cornered' | 'exposed' | 'distracted' | 'near' | 'ice' | 'unguarded' | 'mud' | 'offcliff' | 'stark' | 'passing';

/** Một chỗ bên lối mòn mà con thú săn từng nằm rình */
export interface Haunt {
  x: number;
  y: number;
  /** Đáng quay lại tới mức nào, 0..1 */
  worth: number;
  tries: number;
  kills: number;
}

/** Nơi có con bị săn */
export interface Grave {
  x: number;
  y: number;
  day: number;
  species: Species;
  /** Cỏ quanh đó cao bao nhiêu vào hôm ấy */
  grass: number;
}

/** Lần nằm rình đang diễn ra */
export interface Post {
  /** Chỗ nằm, và điểm trên lối mòn đang canh */
  x: number;
  y: number;
  px: number;
  py: number;
  /** Bắt đầu đi hoặc bắt đầu nằm từ tick nào */
  since: number;
  lying: boolean;
  /** Đã lao ra vồ */
  sprung: boolean;
}

/** Kế hoạch săn chung của một bầy sói */
export interface Hunt {
  leader: number;
  prey: number;
  phase: 'encircle' | 'chase';
  since: number;
  reasons: Reason[];
  /** Lao ra từ chỗ nằm rình nên không vây trước */
  ambush?: boolean;
  /** Con sói lộ mình để dụ chó đi chỗ khác */
  decoy?: number;
}

/** Đàn cừu và cái lán của nó, chỉ có ở thảo nguyên */
export interface Flock {
  /** Ô đặt lán và đường về lán */
  fold: number;
  toFold: { next: Int32Array; dist: Int32Array };
  /** Tâm đàn */
  x: number;
  y: number;
  /** Bãi cỏ hôm nay */
  px: number;
  py: number;
  /** Đang ở ngoài đồng */
  out: boolean;
  /** Cỏ khô còn trong lán, 0..1 */
  hay: number;
  /** Ngày biên niên sử kể chuyện chó đuổi sói gần nhất */
  told: number;
  /** Trong năm nay: số lần chó đuổi được sói, số cừu bị sói bắt */
  repelled: number;
  lost: number;
}

/** Người chăn cừu; đi lại bằng `body` nhưng không phải một con vật */
export interface Shepherd {
  name: string;
  /** Tâm nhà và hướng cửa */
  house: { x: number; y: number; dir: number };
  body: Animal;
  task: ShepherdTask;
  inside: boolean;
  /** Sáng nay đã mở cổng cho đàn ra */
  opened: boolean;
  /** Cỏ đang gánh, tính theo phần của lán đầy */
  load: number;
  /** Xe nông trại: chỗ đỗ và hướng mũi; lúc đang lái thì đi cùng người */
  van: { x: number; y: number; dir: number };
  driving: boolean;
  /** Xe không nhích được đã mấy tick */
  stuck: number;
  /** Tâm đám cỏ đang cắt */
  patch: { x: number; y: number } | null;
  since: number;
  /** Ngày gần nhất đã dắt đàn tới bãi, đã đi cắt cỏ, đã chăm đàn trong lán */
  led: number;
  mown: number;
  tended: number;
  /** Số gánh cỏ năm nay */
  loads: number;
  /** Con sói đang đuổi, 0 = không; và tới tick này mới đuổi tiếp */
  foe: number;
  rested: number;
  /** Đèn canh ở cổng lán đang sáng */
  lamp: boolean;
  /** Nỗi lo sau khi mất cừu, 0..1 */
  worry: number;
  /** Số lần xua được sói trong năm nay */
  driven: number;
  /** Cừu đã bị bắt mà chưa đếm tới; những con đã biết là mất, mới nhất ở cuối; tổng số từ trước tới nay */
  missing: Loss[];
  losses: Loss[];
  lost: number;
  /** Ngày biên niên sử kể chuyện xua sói gần nhất, và đã kể chuyện thú quen người */
  told: number;
  befriended: boolean;
  /** Giận bầy sói tới đâu, 0..1; thái độ mà biên niên sử kể gần nhất */
  grudge: number;
  toldStance: Stance;
  /** Các điềm gần đây, và điều người này nghĩ về điềm mới nhất */
  signs: { power: Power; day: number }[];
  sign: { text: string; day: number } | null;
  /** Trốn trong nhà tới tick này */
  hideUntil: number;
  /** Ngày gần nhất đi tìm sói; số lần đi trong đời; năm gần nhất đã giết sói, và tổng số */
  raided: number;
  raids: number;
  culledIn: number;
  culled: number;
}
/** Thái độ với sói */
export type Stance = 'gentle' | 'wary' | 'hateful';
/** Một con cừu bị sói bắt */
export interface Loss {
  name: string;
  x: number;
  y: number;
  day: number;
}
export type ShepherdTask = 'raid' | 'hide' | 'chase' | 'light' | 'guard' | 'sleep' | 'indoors' | 'gate' | 'lead' | 'watch' | 'mow' | 'carry' | 'count' | 'home' | 'shelter' | 'tend' | 'fire';

/** Tiều phu, người đánh cá hoặc kiểm lâm; đi lại bằng `body` nhưng không phải một con vật */
export interface Settler {
  kind: 'woodcutter' | 'fisher' | 'ranger';
  name: string;
  house: { x: number; y: number; dir: number };
  body: Animal;
  /** Bến thuyền: chỗ đứng trên bờ và chỗ neo thuyền */
  pier: { x: number; y: number; bx: number; by: number } | null;
  task: SettlerTask;
  inside: boolean;
  since: number;
  /** Ngày gần nhất đã xong việc */
  done: number;
  /** Đang mang về, và trong nhà còn bao nhiêu củi hay cá, 0..1 */
  load: number;
  stock: number;
  /** Số cây đã chặt, số chuyến thuyền hoặc số con đã cứu: trong năm nay, và từ trước tới nay */
  count: number;
  total: number;
  /** Đã mấy lần nghĩ mà không nhích được; đang lách ra hướng khác tới tick nào; chỗ đứng lần nghĩ trước */
  stuck: number;
  dodge: number;
  was: { x: number; y: number };
  /** Nơi đang tới và đường tới đó; đường về nhà, về bến */
  goal: { x: number; y: number } | null;
  way: Int32Array | null;
  toHome: Int32Array;
  toPier: Int32Array | null;
  /** Khoảnh rừng đang chặt, chọn từ năm nào; khoảnh đã chặt đang trồng lại */
  patch: { x: number; y: number } | null;
  patchYear: number;
  bare: { x: number; y: number } | null;
  afloat: boolean;
  boat: { x: number; y: number; dir: number } | null;
  /** Kiểm lâm: con đang tới cứu; tiều phu: số cây đã trồng trong ngày */
  patient: number;
  last: { name: string; species: Species; day: number } | null;
  told: number;
  /** Những chỗ coi là thiêng vì điềm lạ, không chặt cây hay thả lưới ở đó */
  taboo: { x: number; y: number; r: number; until: number }[];
  signs: { power: Power; day: number }[];
  sign: { text: string; day: number } | null;
  hideUntil: number;
}
export type SettlerTask = 'sleep' | 'indoors' | 'hide' | 'home' | 'shelter' | 'fire' | 'fell' | 'plant' | 'haul' | 'launch' | 'row' | 'fish' | 'rowback' | 'mend' | 'patrol' | 'track' | 'aid';

/** Riêng của đầm lầy */
export interface Marsh {
  /** Độ lầy của từng ô, 0..1 */
  mud: Float32Array;
  /** Ô nước nông sát bờ */
  shallow: Uint8Array;
  /** Cá trong từng khúc hồ, theo ô lớn, 1 = đầy */
  fish: Float32Array;
  /** Số ếch diệc bắt được trong năm nay */
  eaten: number;
  /** Ngày biên niên sử kể chuyện trâu húc sói gần nhất; năm gần nhất đã kể chuyện ếch kêu */
  told: number;
  sang: number;
}

/** Riêng của núi tuyết */
export interface Alpine {
  /** Độ dốc đứng của từng ô, 0..1 */
  cliff: Float32Array;
  toCliff: { next: Int32Array; dist: Int32Array };
  /** Xác mồi sói bỏ lại: còn bao nhiêu thịt, thối rữa ở tick nào, đường tới đó */
  carrion: { x: number; y: number; meat: number; until: number; way: Int32Array }[];
  /** Ngày biên niên sử kể chuyện dê thoát sói trên vách, và chuyện dê húc nhau, gần nhất */
  told: number;
  dueled: number;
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
  /** Thú săn: những chỗ rình đã biết, và lần rình đang diễn ra */
  haunts: Haunt[];
  /** Tới tick này mới chịu nằm rình tiếp */
  weary: number;
  post: Post | null;
  /** Tick bắt đầu rình */
  since: number;
  /** Thú săn mà đồng loại vừa báo động, và báo động còn hiệu lực tới tick nào */
  alarmBy: number;
  alarmUntil: number;
  /** Đang vòng qua vật cản: dấu là bên trái hay phải, độ lớn là còn nhớ bao nhiêu tick. Nhờ nó mà không ngập ngừng giữa hai bên. */
  veer: number;
  /** Quen hay sợ người chăn cừu, -1..1; xem wary.ts */
  trust: number;
  genes: Genes;
  /** Gen của con đực trong lứa đang mang: nó có thể chết trước ngày sinh */
  sire: Genes | null;
}

export interface Sample {
  day: number;
  counts: Record<Species, number>;
  /** Phần đất có cỏ / có cây, 0..1 */
  grass: number;
  trees: number;
}

/** Gen trung bình của mỗi loài vào một ngày; loài vắng mặt thì không có */
export interface GeneSample {
  day: number;
  means: Partial<Record<Species, Genes>>;
}

export interface ChronicleEntry {
  day: number;
  kind: 'extinction' | 'migration' | 'year' | 'boom' | 'weather' | 'fire' | 'life' | 'power' | 'evolution';
  text: string;
  /** Con vật được nhắc tới, để bấm vào xem */
  who?: number;
}

/** Một chuyện đáng nhớ trong đời con vật */
export interface LifeEvent {
  day: number;
  /** Số lần liên tiếp, với chuyện lặp lại */
  times: number;
  kind: 'birth' | 'escape' | 'kill' | 'loss' | 'spared' | 'fire' | 'ice' | 'ford' | 'lead' | 'guard' | 'blessing' | 'death';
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
  /** Bản lưu cũ không có gen của những con đã chết */
  genes?: Genes;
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
  /** Chỗ cây mọc trong từng ô: x, y */
  treeSpot: Float32Array;
}

/** Vì sao trời như thế này: yên, mây giông đang dồn, giông nhiệt, khí lạnh gặp khí ẩm, áp thấp đi qua, bão từ biển, áp cao nóng khô, gọi từ Debug. 'humid' chỉ còn trong bản lưu cũ. */
export type SkyCause = 'calm' | 'brewing' | 'heat' | 'front' | 'humid' | 'low' | 'sea' | 'ridge' | 'forced';
/** Lửa bắt đầu từ đâu: sét, than âm ỉ trong thân cây, châm từ Debug, sét hoặc sao băng do người chơi gọi */
export type FireCause = 'lightning' | 'ember' | 'forced' | 'called' | 'meteor';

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
  /** Mực sông, cùng thang với mực hồ; dâng sau mưa vài giờ */
  river: number;
  /** Nước còn trên sườn dốc, chưa chảy tới sông */
  runoff: number;
  /** Tuyết đang đọng, tính theo lượng nước khi tan */
  pack: number;
  /** Đang có nước lớn */
  flood: boolean;
  /** Độ dày sương mù 0..1, và sương gọi từ Debug kéo tới tick nào */
  fog: number;
  fogUntil: number;
  /** °C */
  temp: number;
  /** Áp suất quy về mực biển, hPa, và mức mây mưa vùng đang mang tới (1 = đủ để mưa) */
  pressure: number;
  lift: number;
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

/** Phép của người chơi đang có hiệu lực tại một chỗ, tới tick `until`. Sao băng: `until` là lúc chạm đất. */
export interface Miracle {
  kind: 'rain' | 'ward' | 'meteor' | 'mist';
  x: number;
  y: number;
  r: number;
  until: number;
}

export interface World {
  seed: number;
  biome: Biome;
  rng: Rng;
  /** Bộ ngẫu nhiên riêng của trời đất, để động vật không làm đổi thời tiết */
  sky: Rng;
  weather: Weather;
  /** Phần nhiên liệu còn lại của ô đang cháy, 0 = không cháy */
  fire: Float32Array;
  burning: number[];
  ash: Float32Array;
  /** Độ mòn vì chân thú, trên lưới mịn của trail.ts */
  trail: Float32Array;
  /** Biên niên sử đã kể chuyện lối mòn đầu tiên */
  trodden: boolean;
  /** Biên niên sử đã kể lần đầu thú săn rình bên lối mòn mà bắt được mồi */
  lurked: boolean;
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
  flock: Flock | null;
  shepherd: Shepherd | null;
  settler: Settler | null;
  marsh: Marsh | null;
  alpine: Alpine | null;
  /** Ký ức về nơi đồng loại bị săn, theo ô đất; phai dần mỗi ngày */
  danger: { rabbit: Float32Array; deer: Float32Array };
  /** Những nơi có con bị săn mà đồng loại còn nhớ */
  graves: Grave[];
  /** Biên niên sử đã kể chuyện cỏ mọc lại ở nơi bị tránh */
  mourned: boolean;
  nextId: number;
  chronicle: ChronicleEntry[];
  /** Gia phả, theo id */
  kin: Map<number, Kin>;
  /** Tin về những con được yêu thích, chờ gửi tới giao diện */
  news: { id: number; text: string }[];
  /** Số liệu để biên niên sử so sánh: số chết trong mùa đông, số bầy sói, dòng dõi đông nhất */
  saga: { toll: number; worst: number; packs: number; seen: number; steady: number; lineage: Record<Species, number> };
  history: Sample[];
  /** Sổ gen, vài ngày ghi một lần */
  evolution: GeneSample[];
  /** Mức của từng gen ở lần cuối biên niên sử nhắc tới gen đó, để chỉ kể khi đã đổi thêm nhiều */
  told: Partial<Record<Species, Record<keyof Genes, { day: number; value: number }>>>;
  /** Sổ sinh, chết và trời đất, chỉ để đọc lại; không ảnh hưởng tới diễn biến */
  books: Books | null;
  deaths: Record<Species, Record<DeathCause, number>>;
  extinct: Record<Species, boolean>;
  /** Linh Khí người chơi đang có ở bản đồ này */
  spirit: number;
  miracles: Miracle[];
  /** Những con vừa chết trong tick này và lý do */
  justDied: Map<number, DeathCause>;
}
