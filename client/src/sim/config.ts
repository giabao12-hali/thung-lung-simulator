import type { Species } from './types';

/** Mọi con số cân bằng nằm ở đây. Sửa xong chạy `npm run balance` để xem hệ quả. */
export const SIZE = 96;
export const TILES = SIZE * SIZE;

/** Nhịp thời gian ở 1×: chỉ đổi tốc độ trôi trên màn hình, không đụng tới cân bằng. 10 bước/giây thì một nhịp dài 20 giây, một ngày đêm dài 40 giây. */
export const TICKS_PER_SECOND = 10;
/** Nhịp sinh thái: mọi con số "mỗi ngày" (đói, khát, tuổi, cỏ mọc, mưa) tính theo nhịp này. */
export const TICKS_PER_DAY = 200;
/**
 * Một vòng mặt trời mọc rồi lặn dài bằng mấy nhịp sinh thái. Tăng lên thì con vật và người làm được nhiều việc hơn
 * trước khi trời tối, mà ăn uống, sinh nở và độ dài một năm vẫn như cũ. Mùa phải chia hết cho số này.
 */
export const SUN_DAYS = 2;
export const DAYS_PER_SEASON = 6;
export const DAYS_PER_YEAR = DAYS_PER_SEASON * 4;

/** Thực vật được cập nhật luân phiên: mỗi tick xử lý 1/VEG_SLICES bản đồ. */
export const VEG_SLICES = 20;
export const DECIDE_INTERVAL = 6;

export const VEG = {
  grassGrowth: 0.62,
  grassSeed: 0.006,
  /** Theo mùa: xuân, hè, thu, đông */
  grassSeason: [1.25, 1, 0.55, 0],
  treeSeason: [1, 1, 0.4, 0],
  treeGrowth: 0.045,
  treeSpread: 0.045,
  /** Đất bốc hơi mỗi ngày theo mùa; phần ẩm thêm vào đến từ mưa, xem WEATHER */
  evaporation: [0.05, 0.05, 0.04, 0],
  /** Vùng bốc hơi nhanh chậm: ven hồ, đồng cỏ, rừng, sườn núi mát */
  evaporationOn: [1, 1, 1, 0.3],
  /** Tro làm cỏ và cây con mọc lại nhanh hơn, rồi phai đi mỗi ngày */
  ashGrass: 6,
  ashSeedling: 0.12,
  ashFade: 0.12,
};

/** Lối mòn. Độ mòn chạy từ 0 (cỏ nguyên) tới 1 (đất trần). */
export const TRAIL = {
  /** Mỗi ô đường đi qua làm mòn bao nhiêu, hai bên bao nhiêu phần, và từng loài giẫm mạnh chừng nào */
  press: 0.27,
  beside: 0.35,
  weight: { rabbit: 0.05, fox: 0.2, deer: 0.6, wolf: 0.45, sheep: 0.4, dog: 0.3, frog: 0, heron: 0, buffalo: 0.7, goat: 0.6 },
  /** Phần mờ đi mỗi ngày theo mùa; mùa đông cỏ không mọc nên đường gần như giữ nguyên */
  fade: [0.09, 0.08, 0.05, 0.03],
  /** Đất khô hẳn thì mờ chậm còn chừng này, ẩm hết cỡ thì cộng thêm */
  dry: 0.4,
  moist: 1.8,
  /** Lối mòn làm giảm mức cỏ cao nhất của ô, và giẫm bớt cỏ đang có mỗi ngày */
  bare: 0.85,
  trample: 0.9,
  /** Hơn hướng cũ chừng này mới đáng rẽ theo; lệch một radian thì coi như kém đi bao nhiêu; nhìn trước mấy ô */
  notice: 0.06,
  stray: 0.35,
  ahead: 1.6,
  /** Còn xa đích hơn chừng này mới ghé theo lối mòn */
  farther: 2.5,
  /** Tuyết trên lối mòn đã bị nén, đỡ lún bao nhiêu phần */
  packed: 0.6,
  /** Từ mức nào thì coi là đường rõ, và bao nhiêu phần đất như thế thì ghi vào biên niên sử */
  clear: 0.3,
  firstAt: 0.004,
};

export const WEATHER = {
  /** Đợt gọi từ bảng Debug và giông nhiệt kéo dài bao nhiêu ngày */
  days: { clear: [0.5, 1.5], rain: [0.3, 0.8], storm: [0.25, 0.5], drought: [2.5, 4.5], snow: [0.4, 1] },
  /** Trời do vùng mang tới: giữ ít nhất mấy ngày, xét lại mỗi mấy tick, và lùi xuống dưới ngưỡng bao nhiêu mới tạnh */
  atLeast: 0.15,
  every: 10,
  ease: 0.8,
  /** Khí lạnh hơn chừng này độ thì coi như đang tràn về; mùa lạnh hơn `snowMean` có thể có tuyết, dưới `snowBelow` độ thì là tuyết */
  frontFrom: 1.5,
  snowMean: 8,
  snowBelow: 5,
  /** Độ ẩm thêm mỗi ngày khi mưa hết cỡ, và phần từng vùng giữ lại: ven hồ, đồng cỏ, rừng, sườn núi (nước trôi xuống) */
  rainPerDay: 0.6,
  rainKept: [1, 1, 0.85, 0.7],
  /** Hạn làm khô từng vùng khác nhau: ven hồ nhờ nước ngầm, rừng nhờ bóng cây */
  droughtPerDay: 0.12,
  droughtOn: [0.2, 1, 0.7, 1.2],
  /** Số lần sét đánh mỗi ngày trong bão, và sét khan trong hạn hán */
  stormStrikes: 7,
  dryStrikes: 1.2,
  /** Hạn làm khát nhanh hơn, gió tuyết làm lạnh hơn (độ C) */
  droughtThirst: 0.35,
  snowCold: 5,
  /** Mưa át tiếng động nên con mồi khó phát hiện thú săn, và xóa mùi nên thú săn khó lần ra mồi */
  rainSight: 0.35,
  rainScent: 0.5,
};

/** Vùng chung chứa bốn bản đồ, 1000 × 760 km. Mỗi dãy hai số là khoảng để rút ngẫu nhiên. */
export const REGION = {
  width: 1000,
  height: 760,
  /** Bờ biển ở phía đông; bão biển đi sâu vào đất liền chừng `inland` km thì yếu đi gần ba lần */
  coast: 850,
  inland: 450,
  /** Áp suất trung bình (hPa) */
  normal: 1013,
  /** Áp cao làm tan mây: mỗi hPa trừ đi bao nhiêu mưa */
  dries: 0.5,
  /** Khí lạnh tràn về làm giảm nhiều nhất bao nhiêu độ */
  chill: 4.5,
  /** Gió lệch khỏi hướng áp cao → áp thấp bao nhiêu radian, và độ dốc áp suất (hPa/km) ứng với gió thường gặp */
  turn: 1.05,
  slope: 0.035,
  /** Khối khí sống lâu nhất mấy ngày */
  longest: 6,
  kinds: {
    /** Áp thấp đi từ tây sang đông */
    low: { perDay: [0.95, 0.6, 0.9, 0.95], life: [2.2, 3], x: [-250, -100], y: [0, 760], vx: [400, 620], vy: [-70, 70], ay: 0, amp: [10, 26], r: [110, 190] },
    /** Bão sinh ngoài biển, đi vào đất liền rồi cong lên phía bắc */
    sea: { perDay: [0.06, 0.32, 0.24, 0], life: [3, 4], x: [1150, 1300], y: [420, 900], vx: [-380, -260], vy: [-90, 0], ay: -18, amp: [28, 44], r: [100, 160] },
    /** Khối khí lạnh tràn xuống từ tây bắc */
    cold: { perDay: [0.25, 0, 0.3, 0.45], life: [2.5, 3.5], x: [-200, 200], y: [-350, -150], vx: [120, 260], vy: [180, 300], ay: 0, amp: [14, 24], r: [200, 320] },
    /** Áp cao nóng khô đứng gần như yên một chỗ */
    ridge: { perDay: [0, 0.16, 0.05, 0], life: [3, 5.5], x: [0, 700], y: [150, 760], vx: [-25, 25], vy: [-25, 25], ay: 0, amp: [11, 18], r: [180, 300] },
  },
} as const;

/** Vòng nước. Mực sông và mực hồ: -1 = cạn, 0 = bình thường, 1 = cao nhất */
export const WATER = {
  /** Mưa hết cỡ đổ xuống sườn dốc bao nhiêu mỗi ngày, và phần chảy tiếp ra sông mỗi ngày */
  runoffPerDay: 2.1,
  drain: 2.2,
  /** Nước trên sườn dốc nâng sông lên bao nhiêu; sông và hồ đuổi theo nhanh cỡ nào mỗi ngày */
  rise: 0.95,
  /** Đầm lầy trũng và rộng: nước tràn ra bãi nên sông dâng ít hơn */
  marshRise: 0.5,
  follow: 3.2,
  fill: 0.55,
  lakeFollow: 1.2,
  /** Tuyết đọng thêm mỗi ngày tuyết rơi, nhiều nhất bao nhiêu, và tan mỗi ngày cho mỗi độ dương */
  packPerDay: 0.7,
  packMost: 1.6,
  meltPerDegree: 0.09,
  floodFrom: 0.55,
  floodEnds: 0.35,
};

export const FOG = {
  /** Giờ bắt đầu, dày nhất, bắt đầu tan, tan hết */
  hours: [1, 5, 7.5, 10],
  /** Độ ẩm bắt đầu có sương và đủ để dày đặc; mới mưa xong thì cộng thêm */
  damp: [0.84, 1.08],
  afterRain: 0.16,
  /** Trời ấm trên nền tuyết đang tan: hơi ẩm gặp mặt đất lạnh */
  overSnow: 0.3,
  /** Không khí ấm giữ được nhiều hơi nước hơn: mỗi độ trên mức này làm sương khó thành hơn */
  mildAt: 12,
  perDegree: 0.015,
  /** Gió dưới mức đầu thì sương đứng yên, trên mức sau thì không có sương */
  wind: [0.28, 0.42],
  follow: 14,
  /** Phần tầm nhìn bị che khi sương dày nhất; thú săn còn mũi để lần theo mùi */
  preySight: 0.3,
  hunterSight: 0.3,
};

export const RIVER = {
  count: 2,
  /** Độ cao của nguồn so với mặt hồ, cách rìa bản đồ và cách nhau ít nhất bao nhiêu ô */
  source: [0.3, 0.75],
  fromEdge: 7,
  apart: 34,
  climbCost: 260,
  meander: 5,
  /** Mặt nước thấp hơn mặt đất cũ; lòng sông và chỗ cạn sâu bao nhiêu; bờ cao hơn mặt nước (1 = 21 đơn vị cảnh) */
  sunk: 0.012,
  depth: 0.034,
  fordDepth: 0.006,
  bank: 0.007,
  /** Bờ ở chỗ cạn thoai thoải nên nước tràn rộng ra */
  fordBank: 0.0015,
  /** Cứ chừng này ô sông thì có một chỗ cạn */
  fordEvery: 7,
  fordFromMouth: 4,
  /** Để ý chỗ cạn trong tầm này; khả năng quyết định sang mỗi lần đổi hướng; cỏ bờ kia phải hơn bờ này chừng nào */
  scout: 12,
  crossChance: { rabbit: 0.15, fox: 0.4, deer: 0.5, wolf: 0.4, sheep: 0, dog: 0, frog: 0, heron: 0, buffalo: 0.4, goat: 0.3 },
  greener: 0.04,
  /** Mực sông hơn mức này thì nước lớn, không con nào dám lội */
  tooHigh: 0.55,
  /** Tốc độ còn lại khi lội, và phần giảm thêm lúc sông dâng */
  wade: { rabbit: 0.55, fox: 0.65, deer: 0.8, wolf: 0.75, sheep: 0.6, dog: 0.75, frog: 1, heron: 1, buffalo: 0.9, goat: 0.65 },
  flood: 0.4,
  /** Nước chảy đóng băng chậm hơn nước hồ */
  freeze: 0.4,
};

export const CLIMATE = {
  /** Nhiệt độ trung bình (°C): xuân, hạ, thu, đông, và mức chênh ngày đêm */
  temp: [14, 26, 13, -7],
  dayNight: 5,
  droughtHeat: 7,
  /** Dưới 5 °C con vật tốn thêm sức giữ ấm: phần thêm ở mỗi độ */
  coldPerDegree: 0.017,
  /** Phần cái lạnh còn lại khi nằm dưới hang, khi nằm sát nhau, khi có tán rừng che */
  inBurrow: 0.3,
  huddled: 0.5,
  inForest: 0.8,
};

export const GENES = {
  /** Gen lệch xa nhất so với mức thường của loài */
  min: 0.7,
  max: 1.35,
  /** Độ khác nhau giữa các con đầu tiên, và phần đột biến ở mỗi con non */
  founder: 0.11,
  mutation: 0.075,
  /** Cái giá của chân nhanh và mắt tinh: số mũ của phần sức phải tốn */
  speedCost: 1,
  sightCost: 0.4,
  /** Lông dày thêm 10% thì bớt lạnh chừng này lần 10%; khi nóng thì khát và mệt thêm chừng này lần 10% */
  warmth: 5,
  stuffy: 1.5,
  hotFrom: 16,
  /** Mấy ngày ghi sổ gen một lần, và giữ bao nhiêu lần ghi */
  logEvery: 3,
  logKept: 800,
  /** Biên niên sử chỉ kể khi gen đã đổi chừng này kể từ lần trước, và loài còn ít nhất chừng này con */
  tellFrom: 0.07,
  tellCrowd: 10,
};

export const ICE = {
  every: 20,
  /** Độ dày thêm mỗi ngày cho mỗi độ âm, và tan đi cho mỗi độ dương */
  grow: 0.08,
  deepSlower: 0.22,
  melt: 0.05,
  /** Độ dày 0..1: còn uống được, đi lên được, đi còn lo, thú lớn phá được */
  open: 0.12,
  walk: 0.4,
  uneasy: 0.5,
  breakable: 0.75,
  breaking: 0.02,
  springs: 3,
  /** Chỉ đi tìm nước còn mở trong chừng này ô, xa hơn thì ăn tuyết */
  worthWalk: 14,
  parched: 0.12,
  snowWater: 0.012,
  snowEnergy: 0.0008,
  /** Tốc độ còn lại khi chạy trên băng: móng guốc trượt nhiều nhất */
  slip: { rabbit: 0.92, fox: 0.95, deer: 0.72, wolf: 0.9, sheep: 0.7, dog: 0.9, frog: 0.6, heron: 1, buffalo: 0.6, goat: 0.8 },
  /** Khả năng băng mỏng nứt mỗi tick, tùy cân nặng */
  crack: { rabbit: 0, fox: 0.002, deer: 0.012, wolf: 0.006, sheep: 0.008, dog: 0.003, frog: 0, heron: 0, buffalo: 0.02, goat: 0.008 },
  coldShock: 0.25,
  /** Bơi vào bờ được từ xa nhất bao nhiêu ô */
  swim: 3,
  huddleBelow: -4,
};

export const FIRE = {
  /** Sét đánh vào cây lớn: khả năng lõi cây âm ỉ, và bao lâu sau thì có thể bùng lên */
  smoulder: 0.5,
  smoulderDays: [1, 4],
  /** Lá khô quanh gốc cây chỉ cần chừng này ngày nắng là bén lửa được, dù đất bên dưới còn ẩm */
  emberDry: 2.5,
  /** Lá khô, cỏ úa tích lại làm chất đốt: phần thêm mỗi ngày và phần mục đi khi ẩm và ấm */
  leafFall: [0.02, 0.03, 0.22, 0.02],
  litterDecay: 0.25,
  litterFuel: 0.5,
  /** Lửa leo dốc nhanh hơn, và chậm lại khi không khí ẩm hoặc lạnh về đêm */
  uphill: 0.7,

  /** Đất ẩm hơn mức này thì không cháy */
  wetAt: 0.42,
  ignition: 1.2,
  every: 4,
  spread: 0.14,
  grassTicks: 24,
  treeTicks: 70,
  survive: 0.2,
  /** Đám cháy lớn tối đa bao nhiêu ô (thung lũng có khoảng 7700 ô đất) */
  size: [250, 1000],
  worthTelling: 25,
  fearRadius: 5,
  /** Sức lực mất mỗi tick khi đứng trong lửa */
  burn: 0.02,
};

/** Linh Khí và các quyền năng của người chơi; giá và tầm của từng quyền năng ở powerlist.ts */
export const SPIRIT = {
  start: 50,
  max: 100,
  /** Mỗi ngày luôn được chừng này, cộng thêm tối đa `thriving` khi đủ loài và đất phủ xanh từ mức `lush` */
  base: 2,
  thriving: 6,
  lush: 0.5,
  rainDays: 0.5,
  /** Sương mù gọi xuống: kéo dài bao nhiêu nhịp, và che mắt thú ở trong đó tới đâu so với sương dày nhất của trời */
  mistDays: 2,
  mistThick: 1,
  /** Độ ẩm mà mưa lành đưa đất tới */
  soaked: 0.75,
  wardDays: 2,
  /** Từ lúc gọi tới lúc sao băng chạm đất */
  meteorTicks: 25,
  /** Phần bán kính bị san phẳng; vành ngoài chỉ bốc cháy */
  crush: 0.55,
  /** Đất phải dễ cháy từ mức này thì sét gọi xuống mới bén lửa */
  boltDry: 0.12,
  /** Loài đã đông gấp chừng này lần lúc đầu thì không gọi thêm được */
  crowded: 1.5,
};

export const ZONES = {
  /** Cao hơn mức này (0 = mặt hồ) là sườn núi */
  highlandFrom: 0.62,
  shoreWidth: 3,
  /** Phần đất thấp còn lại dành cho rừng; chỗ khác là đồng cỏ */
  forestShare: 0.42,
  /** Tốc độ cỏ mọc ở ven hồ, đồng cỏ, rừng, sườn núi */
  grass: [1, 1.15, 0.8, 1.6],
  /** Cơ hội cây con bén rễ */
  seedling: [0.12, 0.08, 1, 0.12],
  /** Thú săn mồi chạy trên dốc đá chậm hơn hẳn, nên sườn núi là chỗ lánh nạn của hươu */
  hunterOnSlope: 0.8,
  /** Rảo bước khi chuyển vùng, vì một mùa chỉ có vài ngày */
  travelPace: 1.7,
  /** Rừng rậm che khuất con mồi */
  hunterSightInForest: 0.65,
  /** Tuyết làm hươu chạy chậm khi ra khỏi rừng */
  deerInSnow: 0.94,
};

export const FOOD = {
  /** Quả lớn thêm hoặc rụng đi mỗi ngày: xuân, hạ, thu, đông */
  fruitPerDay: [-0.3, 0.06, 0.14, -0.12],
  fruitBite: 0.02,
  fruitEnergy: 0.45,
  barkFrom: 0.35,
  barkEnergy: { rabbit: 0.004, deer: 0.003 },
  barkDamage: 0.0003,
  miceEnergy: 0.0011,
  /** Phần cỏ còn với tới được khi tuyết phủ */
  grassInSnow: 0.5,
  grassInSnowyForest: 0.8,
  maxReserve: 0.6,
};

export const SPECIES = {
  rabbit: {
    walk: 0.045,
    run: 0.13,
    vision: 7,
    energyPerDay: 0.36,
    thirstPerDay: 0.2,
    adultAge: 4,
    maxAge: 52,
    birthCooldown: 5,
    gestation: 1.5,
    litter: [2, 3],
    /** Ngừng sinh khi quanh đây đã có quá chừng này con trưởng thành; đây là nút chỉnh số thỏ mạnh nhất */
    crowdRadius: 6,
    crowdLimit: 4,
    breedSeasons: [true, true, false, false],
    start: 77,
    /** Đầu xuân và đầu thu, nếu còn ít hơn `rescueBelow` con thì có thể có `migrate` con từ ngoài núi tới */
    rescueBelow: 12,
    migrate: 14,
  },
  fox: {
    walk: 0.06,
    run: 0.152,
    vision: 11,
    energyPerDay: 0.112,
    thirstPerDay: 0.16,
    adultAge: 9,
    maxAge: 130,
    birthCooldown: 16,
    gestation: 2.5,
    litter: [2, 4],
    crowdRadius: 14,
    crowdLimit: 3,
    breedSeasons: [true, true, false, false],
    start: 12,
    rescueBelow: 4,
    migrate: 5,
  },
  deer: {
    walk: 0.055,
    run: 0.158,
    vision: 10,
    energyPerDay: 0.22,
    thirstPerDay: 0.18,
    adultAge: 10,
    maxAge: 120,
    birthCooldown: 18,
    gestation: 3,
    litter: [1, 2],
    crowdRadius: 11,
    crowdLimit: 9,
    breedSeasons: [true, true, false, false],
    start: 44,
    rescueBelow: 8,
    migrate: 10,
  },
  wolf: {
    walk: 0.065,
    run: 0.2,
    vision: 15,
    energyPerDay: 0.06,
    thirstPerDay: 0.14,
    adultAge: 12,
    maxAge: 150,
    birthCooldown: 18,
    gestation: 3,
    litter: [2, 3],
    crowdRadius: 22,
    crowdLimit: 6,
    breedSeasons: [true, true, false, false],
    start: 7,
    rescueBelow: 3,
    migrate: 4,
  },
  sheep: {
    walk: 0.045,
    run: 0.112,
    vision: 9,
    energyPerDay: 0.2,
    thirstPerDay: 0.15,
    adultAge: 10,
    maxAge: 130,
    birthCooldown: 18,
    gestation: 3,
    litter: [1, 2],
    /** Cả đàn luôn ở gần nhau nên giới hạn này chính là cỡ đàn tối đa, tính theo con trưởng thành */
    crowdRadius: 16,
    crowdLimit: 20,
    breedSeasons: [true, true, false, false],
    start: 0,
    rescueBelow: 7,
    migrate: 8,
  },
  dog: {
    walk: 0.075,
    run: 0.195,
    vision: 18,
    energyPerDay: 0.3,
    thirstPerDay: 0.25,
    adultAge: 8,
    maxAge: 170,
    birthCooldown: 24,
    gestation: 2.5,
    litter: [1, 2],
    crowdRadius: 40,
    crowdLimit: 2,
    breedSeasons: [true, false, false, false],
    start: 0,
    rescueBelow: 2,
    migrate: 2,
  },
  frog: {
    walk: 0.05,
    run: 0.14,
    vision: 3.5,
    energyPerDay: 0.35,
    thirstPerDay: 0.5,
    adultAge: 5,
    maxAge: 60,
    birthCooldown: 9,
    gestation: 1,
    litter: [3, 5],
    crowdRadius: 6,
    crowdLimit: 3,
    breedSeasons: [true, true, false, false],
    start: 0,
    rescueBelow: 15,
    migrate: 16,
  },
  heron: {
    walk: 0.02,
    run: 0.3,
    vision: 8,
    energyPerDay: 0.16,
    thirstPerDay: 0.12,
    adultAge: 10,
    maxAge: 140,
    birthCooldown: 18,
    gestation: 3,
    litter: [1, 3],
    crowdRadius: 22,
    crowdLimit: 4,
    breedSeasons: [true, true, false, false],
    start: 0,
    rescueBelow: 3,
    migrate: 4,
  },
  buffalo: {
    walk: 0.04,
    run: 0.15,
    vision: 9,
    energyPerDay: 0.18,
    thirstPerDay: 0.2,
    adultAge: 14,
    maxAge: 170,
    birthCooldown: 24,
    gestation: 4,
    litter: [1, 1],
    crowdRadius: 18,
    crowdLimit: 12,
    breedSeasons: [true, true, false, false],
    start: 0,
    rescueBelow: 5,
    migrate: 6,
  },
  goat: {
    walk: 0.045,
    /** Chậm hơn sói trên đất bằng; chỉ hơn khi có vách */
    run: 0.15,
    vision: 12,
    energyPerDay: 0.2,
    thirstPerDay: 0.14,
    adultAge: 11,
    maxAge: 140,
    birthCooldown: 6,
    /** Phối giống mùa thu, mang thai qua đông, đầu xuân mới sinh */
    gestation: 9,
    litter: [1, 2],
    crowdRadius: 14,
    crowdLimit: 11,
    breedSeasons: [false, false, true, false],
    start: 0,
    rescueBelow: 6,
    migrate: 7,
  },
} as const;

/** Núi tuyết: vách đá, tuyết dày, xác mồi, dê núi */
export const ALPINE = {
  /** Phân vị độ dốc của đất: từ đâu bắt đầu tính là vách, tới đâu là dốc đứng nhất */
  steep: [0.78, 0.94],
  /** Vách từ mức này trở lên thì chỉ dê đứng vững */
  foothold: 0.5,
  /** Phần tốc độ mất đi ở chỗ dốc đứng nhất */
  slow: { rabbit: 0.25, fox: 0.35, deer: 0.4, wolf: 0.55, sheep: 0.5, dog: 0.5, frog: 0.5, heron: 0, buffalo: 0.7, goat: 0 },
  /** Phần tốc độ mất đi trong tuyết dày ngoài rừng; bàn chân to của thỏ và cáo tuyết không lún */
  sink: { rabbit: 0, fox: 0, deer: 0, wolf: 0.05, sheep: 0, dog: 0, frog: 0, heron: 0, buffalo: 0, goat: 0.1 },
  /** Lông hợp màu nền và lông lệch hẳn màu nền: nhân với tầm nhìn của thú săn */
  blend: 0.72,
  stark: 1.25,
  /** Tuyết dày từ mức này thì vùi mình được; cáo chỉ nghe ra con đang vùi ở phần này của tầm nhìn */
  digFrom: 0.6,
  hearing: 0.45,
  /** Nhảy bổ xuống tuyết: từ xa bao nhiêu ô, bay trong bao nhiêu tick, trúng kém hơn vồ thường */
  plungeAt: 2.3,
  leapTicks: 12,
  plungeHit: 0.8,
  mouseEvery: 55,
  /** Xác mồi: lượng thịt, mấy ngày thì hết, mỗi tick ăn được bao nhiêu, đánh hơi từ bao xa, đói mức nào thì tìm */
  meat: 0.9,
  rots: 4,
  carrionBite: 0.012,
  smell: 28,
  scavengeBelow: 0.75,
  /** Sói còn ở xác mồi thì cáo chờ cách chừng này ô; bám theo sói cách chừng này ô */
  waitAt: 6.5,
  /** Mỗi xác mồi chỉ chừng này con cáo tới ăn */
  guests: 2,
  tailAt: 9,
  /** Dê: tầm nhìn thêm khi đứng trên cao; báo động xa bao nhiêu; sói tới gần hơn mức này thì chuyền mỏm */
  lookout: 1.3,
  alarm: 10,
  tooClose: 2.5,
  climbFrom: 26,
  /** Chưa đói lắm mà đã xuống xa vách chừng này thì quay lên tìm cỏ gần vách */
  tooLow: 13,
  peckish: 0.4,
  /** Trên cao có tuyết quanh năm: khát tới mức này thì ăn tuyết, khỏi xuống hồ */
  eatSnow: 0.5,
  /** Không la cà xa vách quá chừng này bước */
  stray: 7,
  lichen: 0.0022,
  /** Sói rượt dê tới vách: khả năng bỏ cuộc mỗi tick; vồ con đang đứng trên vách thì hiếm khi trúng */
  baffled: 0.08,
  perched: 0.25,
  /** Húc nhau: khả năng gây sự mỗi lần quyết định, số tick mỗi hiệp và phần lùi lấy đà, số hiệp, nghỉ mấy ngày */
  duelChance: 0.02,
  round: 48,
  windup: 30,
  rounds: 4,
  runup: 1.7,
  truce: 1.5,
};

/** Đầm lầy: bùn, ếch, diệc, trâu nước */
export const MARSH = {
  every: 20,
  /** Độ lầy tối đa theo số ô cách mép nước; đất khô hơn `dry` thì không có bùn, từ `soaked` trở lên là lầy nhất */
  reach: [1, 0.8, 0.45, 0.2],
  dry: 0.45,
  soaked: 0.75,
  /** Phần tốc độ mất đi ở chỗ lầy nhất */
  slow: { rabbit: 0.35, fox: 0.4, deer: 0.45, wolf: 0.45, sheep: 0.5, dog: 0.4, frog: 0, heron: 0, buffalo: 0.1, goat: 0.6 },
  swim: 0.6,
  /** Ếch: lạnh hơn mức này thì ngủ đông; chỉ tốn chừng này sức khi ngủ; ăn côn trùng */
  sleepBelow: 5,
  sleepCost: 0.06,
  insects: 0.012,
  /** Diệc đứng im thì ếch chỉ nhận ra ở phần này của tầm nhìn */
  stillness: 0.2,
  beak: 1.4,
  strikeStill: 0.6,
  strikeMoving: 0.35,
  recover: 40,
  frogMeal: 0.22,
  patience: 140,
  fishChance: 0.012,
  fish: 0.14,
  /** Cáo ăn ếch chỉ được chừng này so với một con thỏ */
  frogForFox: 0.3,
  /** Trâu: húc khi sói vào gần chừng này; sói mất sức và không dám lại gần một lúc; trời nóng thì đầm mình */
  charge: 4.5,
  gore: 0.06,
  scaredFor: 260,
  wallowAbove: 21,
};

/** Đàn cừu, chó chăn cừu và lán */
export const FLOCK = {
  every: 10,
  /** Trời sáng tới mức này thì ra đồng; bãi cách lán bao nhiêu ô; cỏ ít hơn mức này thì đổi bãi */
  outFrom: 0.15,
  range: [5.5, 8.5],
  moveOn: 0.2,
  rethink: 50,
  /** Lúc cả đàn cùng ra đồng hoặc về lán thì đi nhanh hơn lúc gặm cỏ */
  drivePace: 2.6,
  worthGoing: 0.1,
  /** Cứ chừng này con thì có một con hay la cà */
  roamerOneIn: 6,
  strayFrom: 7,
  alarm: 8,
  /** Cả lán cỏ khô nuôi được bao nhiêu đơn vị sức lực */
  hayStore: 60,
  hayBite: 0.012,
  bowl: 0.02,
  /** Chó đi vòng cách tâm đàn bao xa, không rời đàn quá bao xa, và tới gần chừng nào thì sủa đuổi */
  patrol: 6,
  leash: 17,
  bark: 3.5,
  /** Khả năng một lần giáp mặt làm sói bỏ chạy; sói đói lả lì hơn; sức mất khi giằng co */
  scare: 0.13,
  starvingNerve: 0.4,
  scuffle: 0.008,
  /** Chó kiệt sức tới mức này thì bỏ đuổi, chạy về lán ăn */
  tired: 0.35,
  /** Cừu đói tới mức này thì bớt sợ sói ở xa */
  bold: 0.4,
  /** Cừu và chó chạy từng quãng ngắn nên ít tốn sức hơn thú hoang rượt đuổi */
  trot: 1.2,
  nightSight: 0.45,
  /** Sói bị đuổi thì không dám lại gần trong chừng này tick */
  scaredFor: 300,
};

/** Số hiệu của người chăn cừu khi chọn hay dõi theo; con vật luôn mang số dương */
export const SHEPHERD_ID = -1;

/** Người chăn cừu. Giờ là phần của một ngày, 0 = nửa đêm. */
export const SHEPHERD = {
  every: 4,
  /** Nhà cách tâm lán bao xa; chỗ đứng ở cổng cách tâm lán */
  houseAt: [16, 17.5, 19],
  gate: 4.3,
  /** Dậy từ tờ mờ để kịp mở cổng lúc trời sáng; mùa đông dậy muộn; giờ lùa cừu về; giờ đi ngủ dù cừu chưa về hết */
  wake: 0.11,
  wakeWinter: 0.3,
  dusk: 0.76,
  bed: 0.81,
  /** Đi bộ và lái xe; `herd`: chạy chậm dẫn đầu đàn cừu */
  pace: { walk: 0.13, lead: 0.1, laden: 0.11, mow: 0.07, run: 0.18, drive: 0.32, herd: 0.12 },
  /** Quãng đường xa hơn chừng này mới đáng lên xe */
  worthDriving: 4.5,
  /** Đứng cách đàn cừu chừng này; ngày ở lán thì chăm đàn bao nhiêu tick */
  beside: 3,
  tending: 40,
  /** Đám cỏ cắt cách lán bao xa, cao từ mức nào mới đáng cắt, rộng chừng nào */
  patchAt: [6, 9],
  tall: 0.3,
  swath: 3.2,
  /** Mỗi tick cắt được bao nhiêu ở mỗi ô trong tầm liềm, và chừa lại gốc cao chừng nào */
  reach: 1.1,
  cut: 0.08,
  stub: 0.14,
  /** Một đơn vị cỏ thành bao nhiêu phần lán cỏ khô; gánh nặng nhất; lán đầy tới mức này thì thôi cắt */
  hayPerGrass: 0.07,
  most: 0.45,
  enough: 0.97,
  /** Lán còn dưới mức này thì ngày nào cũng cắt, trên thì cách ngày; gánh cỏ phải về tới lán trước giờ này */
  ample: 0.8,
  /** Cắt cỏ từ ngày thứ mấy trong năm */
  mowFrom: 4,
  late: 0.88,
  /** Lán còn trên mức này thì tối nào cũng rải thêm cỏ khô cho đàn */
  spare: 0.7,
  /** Thấy sói từ bao xa ban ngày và ban đêm; nghe chó sủa từ bao xa; sói cách đàn trong mức này mới đuổi */
  sees: 11,
  seesDark: 4,
  hears: 16,
  leash: 14,
  /** Tới gần chừng này thì hò hét, mỗi lần có chừng này khả năng làm sói bỏ chạy, và nó sợ trong bao nhiêu tick */
  shout: 5,
  scare: 0.12,
  /** Sói đói lả thì lì hơn */
  starvingNerve: 0.3,
  /** Mỗi lần nhìn quanh có chừng này khả năng để ý thấy sói: lúc rảnh tay, và lúc đang cắt cỏ hay lái xe */
  heeds: 0.12,
  busy: 0.03,
  scaredFor: 350,
  /** Đuổi lâu quá thì thôi, nghỉ một lúc mới đuổi tiếp */
  chaseFor: 160,
  breather: 60,
  /** Đang ngủ mà chó sủa thì mỗi lần nghe có chừng này khả năng tỉnh dậy; đang lo thì tỉnh ngủ hơn */
  wakes: 0.02,
  wakesWorried: 0.12,
  /** Hôm đàn ở lán thì thắp đèn từ giờ này; muộn hơn `lampBy` thì thôi không ra nữa */
  lampFrom: 0.66,
  lampBy: 0.92,
  /** Mỗi con cừu mất làm lo thêm chừng này, vơi dần mỗi nhịp; lo trên mức `anxious` thì đêm thức canh lán */
  grief: 0.6,
  calms: 0.84,
  anxious: 0.35,
  /** Nhớ chỗ mất cừu trong bao nhiêu nhịp, và tránh dắt đàn tới đó */
  remembers: 48,
  shuns: 0.3,
};

/** Tiều phu, người đánh cá và kiểm lâm. Giờ là phần của một ngày, 0 = nửa đêm. */
export const SETTLER = {
  every: 4,
  wake: 0.25,
  wakeWinter: 0.29,
  dusk: 0.66,
  /** Phải về tới nhà trước giờ này; mỗi ô đường về tính chừng này của một ngày */
  homeBy: 0.93,
  perTile: { woodcutter: 0.024, fisher: 0.017, ranger: 0.03 },
  /** Quá giờ này mà chưa ra khỏi nhà thì để mai */
  lastStart: 0.45,
  pace: { woodcutter: 0.14, fisher: 0.13, ranger: 0.17, laden: 0.13, run: 0.18, row: 0.16 },
  /** Củi hoặc cá trong nhà: mỗi nhịp dùng chừng này, lạnh dưới `coldFrom` độ thì mỗi độ tốn thêm chừng này; đủ mức này thì nghỉ */
  eats: 0.015,
  coldFrom: 8,
  warms: 0.0025,
  enough: 0.95,
  /** Điềm lạ làm một chỗ thành thiêng trong bao nhiêu nhịp, rộng thêm bao nhiêu ô */
  sacredFor: 24,
  sacredBy: 3,
  wood: {
    /** Khoảnh rừng cách nhà bao xa, rộng chừng nào, có ít nhất chừng này gỗ mới đáng chặt, và chừa lại mấy cây */
    at: [6, 13],
    coupe: 3.6,
    worth: 5,
    spare: 3,
    /** Cây lớn từ mức này mới chặt; mỗi chuyến mấy cây; mỗi cây mất bao nhiêu tick, thành bao nhiêu phần kho củi */
    ripe: 0.6,
    trees: 3,
    chop: 18,
    log: 0.03,
    saplings: 5,
    dig: 8,
  },
  fish: {
    /** Quãng thuyền đi từ bến */
    reach: [6, 12],
    cast: 60,
    /** Một mẻ lưới vớt chừng này phần cá quanh đó, thành bao nhiêu phần kho; mỗi nhịp cá mọc lại; diệc bắt được một con thì bớt chừng này */
    share: 0.3,
    worth: 0.35,
    regrow: 0.07,
    byHeron: 0.004,
  },
  care: {
    /** Đi tuần cách nhà chừng này, và không theo con nào ra xa hơn chừng này */
    at: [9, 16],
    range: 18,
    /** Thấy con yếu từ bao xa, và lần theo dấu chân trên tuyết từ bao xa */
    sees: 8,
    tracks: 15,
    weak: 0.2,
    /** Con to dễ nhận ra và đáng cứu trước */
    size: { rabbit: 0.4, fox: 0.7, deer: 1, wolf: 0.9, goat: 1.1 } as Partial<Record<Species, number>>,
    /** Cho ăn tới mức này, mất bao nhiêu tick; con được cứu quen người thêm chừng này */
    meal: 0.6,
    tend: 16,
    /** Đang cứu dở thì ở lại muộn nhất tới giờ này */
    latest: 0.73,
    trust: 0.35,
  },
};

/** Thái độ của người chăn cừu với sói: `grudge` từ 0 (hiền hòa) tới 1 (căm ghét), và sức nặng của các điềm báo */
export const OMEN = {
  /** Tính khí riêng của mỗi người: mức giận lúc bình thường */
  temper: [0.12, 0.42],
  wary: 0.35,
  hateful: 0.65,
  /** Mỗi nhịp trở về mức thường chừng này phần */
  fades: 0.018,
  /** Giận thêm khi biết mất một con cừu, khi phải đi xua sói một lần, và khi chó phải đuổi sói một lần */
  perSheep: 0.32,
  perChase: 0.08,
  perBark: 0.02,
  /** Thấy điềm từ bao xa; điềm ở đồng cỏ và ở lán phải gần chừng nào */
  sees: 14,
  pasture: 9,
  /** Mỗi điềm làm nguôi đi bao nhiêu */
  calms: { sow: 0.2, rain: 0.15, wolf: 0.25, heal: 0.15, ward: 0.12, mist: 0.05, dread: 0.25 },
  /** Cùng một điềm trong chừng này nhịp thì mỗi lần sau chỉ còn chừng này sức nặng; từ lần thứ mấy thì hết thiêng */
  remembers: 24,
  wears: 0.5,
  dull: 3,
  /** Sét đánh gần thì trốn trong nhà bao nhiêu nhịp; sao băng thì gấp đôi */
  hides: 2,
  /** Khi hiền thì sói phải vào gần đàn chừng này mới đuổi; khi căm ghét thì đuổi xa thêm chừng này */
  tooClose: 5,
  reach: 4,
  /** Hiền thì thú mau quen người hơn, căm ghét thì chậm hơn */
  gain: { gentle: 1.25, wary: 1, hateful: 0.6 },
  /** Đi tìm sói: xa nhất bao nhiêu ô, cách mấy ngày một lần, phải về trước giờ nào, sói sợ bao lâu */
  raid: { far: 45, every: 2, until: 0.6, scare: 0.25, scaredFor: 700, reach: 9 },
  /** Hiếm khi giết: khả năng mỗi lần tới nơi, nhiều nhất mỗi năm một con, và không bao giờ khi bầy còn ít thế này */
  cull: { chance: 0.25, spares: 5, relief: 0.4 },
};

/** Thú hoang quen hay sợ người chăn cừu; `trust` của mỗi con đi từ -1 (rất sợ) qua 0 (dè chừng) tới 1 (quen) */
export const WARY = {
  /** Người tới gần hơn chừng này ô thì tránh, khi chưa quen */
  flight: { rabbit: 3, deer: 6.5, fox: 5.5, wolf: 6, heron: 5.5 } as Partial<Record<Species, number>>,
  most: { rabbit: 1, deer: 1, fox: 0.9, wolf: 0.7, heron: 0.9 } as Partial<Record<Species, number>>,
  /** Quen nhanh hay chậm */
  learns: { rabbit: 1, deer: 1, fox: 0.7, wolf: 0.4, heron: 1 } as Partial<Record<Species, number>>,
  /** Quen hẳn thì khoảng tránh ngắn đi chừng này phần; sợ hẳn thì dài thêm chừng này phần */
  calmed: 0.8,
  spooked: 0.6,
  louder: 1.3,
  /** Thấy người ở trong khoảng này mà không sao thì mỗi tick quen thêm `gain`; bị xe hay người đuổi sói lướt sát thì sợ thêm */
  /** Ếch lặn khi người hay thuyền tới gần chừng này */
  frog: 2.2,
  sees: 11,
  gain: 0.0015,
  startle: 4,
  scare: 0.004,
  /** Sói bị xua thì sợ thêm chừng này */
  driven: 0.5,
  /** Mỗi nhịp còn nhớ chừng này; con non nhận chừng này từ mẹ */
  memory: 0.97,
  taught: 0.6,
  /** Đói tới mức này thì liều lại gần hơn */
  hungry: 0.35,
  step: 5,
  /** Đèn canh soi quanh lán bao xa, và làm sói ngại con mồi trong đó tới đâu */
  lamp: 8,
  deter: 0.3,
  /** Quen hoặc sợ tới mức này thì giao diện mới gọi là quen người, sợ người */
  tame: 0.5,
  afraid: -0.25,
};

/** Năng lượng thu được từ mỗi đơn vị cỏ; hươu to xác nên cần nhiều cỏ hơn hẳn thỏ. */
export const GRAZE = {
  minGrass: 0.1,
  waterPerGrass: 0.35,
  rabbit: { bite: 0.012, energyPerGrass: 0.8 },
  deer: { bite: 0.02, energyPerGrass: 0.3 },
  sheep: { bite: 0.022, energyPerGrass: 0.42 },
  buffalo: { bite: 0.03, energyPerGrass: 0.28 },
  goat: { bite: 0.018, energyPerGrass: 0.42 },
  /** Hươu ăn trụi cây non thấp hơn mức này, nên quá nhiều hươu thì rừng không lớn nổi */
  sapling: 0.22,
  saplingEnergy: 0.12,
};

/** Nhập vai một con vật */
/** Các loài nhập vai được */
export const RIDEABLE = ['rabbit', 'fox', 'wolf', 'deer', 'heron'] as const;
export type Rideable = (typeof RIDEABLE)[number];
export const isRideable = (s: Species): s is Rideable => (RIDEABLE as readonly Species[]).includes(s);
export type Gait = 'sneak' | 'walk' | 'run';

export const RIDE = {
  /** Đi thường nhanh hơn lúc nó tự đi loanh quanh, để người chơi khỏi sốt ruột; rón rén thì chậm hơn. Diệc lội vốn rất chậm. */
  walk: { rabbit: 1.6, fox: 1.6, wolf: 1.6, deer: 1.6, heron: 2.5 },
  creep: 1.2,
  /** Hươu của người chơi nước rút nhanh hơn hươu hoang, vì sói vốn nhanh hơn hẳn */
  dash: { rabbit: 1, fox: 1, wolf: 1, deer: 1.15, heron: 1 },
  /** Miệng hang hay mép nước trong tầm này thì tự bước nốt tới nơi */
  reach: 1.5,
  /** Ăn uống tới mức này thì coi như no */
  full: 0.99,
  /** Chạy tốn sức gấp mấy lần đi; thấp hơn thỏ thường vì đã có sức bền giới hạn */
  effort: 1.3,
  /** Sức bền: mỗi tick mất khi chạy, hồi khi đi và khi đứng yên */
  wind: { walk: 0.005, still: 0.013 },
  /** Chạy liền được bao lâu: thỏ 5 giây, cáo 7, sói và hươu 12; diệc bay không mệt */
  tire: { rabbit: 0.02, fox: 0.014, wolf: 0.0085, deer: 0.0085, heron: 0 },
  /** Cỏ che được con này bao nhiêu so với thỏ */
  small: { rabbit: 1, fox: 0.8, wolf: 0.5, deer: 0.4, heron: 0.3 },
  /** Đã hụt hơi thì phải hồi tới mức này mới chạy tiếp được */
  secondWind: 0.3,
  /** Thú săn thấy hoặc nghe được từ bao xa, nhân với tầm nhìn của nó */
  notice: { run: 1.4, walk: 0.9, busy: 0.75, still: 0.6 },
  /** Tiếng chạy làm thú săn chú ý tới con này hơn những con khác */
  loud: 0.3,
  /** Cỏ cao từ mức nào thì bắt đầu che, và mức nào thì che kín */
  cover: [0.45, 0.75],
  /** Cỏ che kín thì giảm bao nhiêu phần bị thấy, khi đứng yên và khi đi */
  hiding: { still: 0.65, walk: 0.3 },
  /** Nằm im trong cỏ và thú săn còn cách hơn chừng này thì mỗi tick có cơ hội mất dấu */
  lostBeyond: 2,
  lost: 0.07,
  /** Rẽ gắt hơn chừng này radian thì trong ít tick sau khó bị vồ trúng */
  jink: 0.9,
  jinkTicks: 8,
  dodge: 0.45,
  /** Nghe được thú săn từ bao xa, khi đứng yên, khi đi và khi chạy */
  hear: { still: 13, walk: 9, run: 6 },
  /** Kết đôi: gọi được bạn đời từ bao xa, phải ở sát nhau tới mức nào, và trong bao nhiêu tick */
  court: { reach: 2.5, close: 1.2, ticks: 20 },
  /** Con cái phải khỏe tới mức này mới mang thai được, như thỏ hoang */
  fertile: 0.6,
  /** Con đang rình thì đi rón rén, chỉ nghe được ở chừng này phần quãng trên */
  sneak: 0.6,
  /** Cú vồ: kéo dài bao nhiêu tick, nhanh gấp mấy lần chạy, tốn bao nhiêu sức bền, trúng khi cách chừng này, lệch hướng tối đa, nghỉ bao lâu */
  lunge: { ticks: 6, speed: 1.25, cost: 0.12, hit: 0.6, aim: 0.7, rest: 15 },
  /** Con mồi đang chạy thì khó trúng hơn nhiều so với vồ bất ngờ */
  onTheRun: 0.55,
  /** Bắt được thì đứng ăn chừng này tick; no tới mức này thì không săn nữa, để người chơi không diệt cả bầy mồi */
  feast: 40,
  sated: 0.9,
  /** Vồ hụt thì mất thêm chừng này sức bền */
  missed: 0.15,
  /** Con mồi khó thấy thú săn hơn khi nó đứng im, và khi nó ở trong cỏ cao */
  stealth: { still: 0.7, cover: 0.45 },
  /** Hươu nghe gọi từ bao xa, đi theo trong bao nhiêu tick, và tới gần mức nào thì thôi */
  call: { reach: 16, ticks: 200, close: 3.5 },
  /** Diệc: đứng im từ chừng này tick thì mổ chuẩn; mổ hụt thì nghỉ bao lâu */
  heron: { calm: 10, recover: 20 },
};

/** Mỗi tick đi được bao xa */
export function ridePace(s: Rideable, gait: Gait) {
  const { walk, run } = SPECIES[s];
  return gait === 'run' ? run * RIDE.dash[s] : walk * (gait === 'sneak' ? RIDE.creep : RIDE.walk[s]);
}


export const HUNT = {
  fox: {
    prey: 'rabbit',
    /** Tỷ lệ bắt được khi mồi đông; mồi càng thưa càng khó bắt (đáp ứng Holling III) */
    catchChance: 0.95,
    scarceAt: 4,
    /** Đếm mồi trong bán kính này; đủ rộng để con lạc đàn không thành khó bắt */
    scarceRadius: 12,
    meal: 0.62,
    /** Phần của mỗi thành viên trong bầy đứng gần con mồi */
    share: 0,
    shareWith: 0,
    /** Thú săn mồi no thì không săn */
    hungryBelow: 0.62,
    desperateBelow: 0.32,
    /** Chỉ sinh con khi quanh đây có ít nhất chừng này mồi cho mỗi con trưởng thành */
    preyPerHunter: 5,
    preyRadius: 18,
    maxChaseTicks: 70,
    restTicks: 45,
  },
  wolf: {
    prey: 'deer',
    catchChance: 1,
    scarceAt: 4,
    scarceRadius: 20,
    meal: 0.7,
    share: 0.6,
    /** Số thành viên được chia, ưu tiên con đói nhất */
    shareWith: 5,
    hungryBelow: 0.68,
    desperateBelow: 0.35,
    preyPerHunter: 5,
    preyRadius: 30,
    maxChaseTicks: 120,
    restTicks: 60,
  },
} as const;

/** Rình và vây mồi */
export const STALK = {
  fox: { pace: 1.3, launchAt: 3, maxTicks: 160, burst: 1.3, burstTicks: 14 },
  wolf: { pace: 2, launchAt: 7, maxTicks: 220, burst: 1, burstTicks: 0 },
  /** Thú săn lộ mình tới mức nào (nhân với tầm nhìn của con mồi) */
  exposure: { hunt: 1, foxStalk: 0.28, wolfStalk: 0.32, walking: 0.38 },
  /** Bầy sói bỏ qua con mồi có điểm thấp hơn mức này, trừ khi đói lả */
  worthIt: -0.6,
  /** Bị lộ khi còn gần hơn mức này thì rượt luôn, xa hơn thì bám theo chờ dịp khác */
  rushWithin: 9,
  packRadius: 26,
};

/** Nằm rình bên lối mòn */
export const AMBUSH = {
  /** Đường phải mòn chừng này mới đáng thử; dưới mức `gone` thì coi như đường đã mất */
  worn: 0.25,
  gone: 0.1,
  /** Dò quanh mình bao xa và thử mấy chỗ; chỗ quen thì chịu đi xa hơn */
  reach: { fox: 13, wolf: 20 },
  looks: 40,
  recall: 32,
  /** Hai chỗ gần hơn chừng này là một */
  same: 4,
  /** Nằm cách lối mòn mấy ô */
  aside: 1.8,
  walkTicks: 260,
  /** Mồi tới gần chừng này thì vồ; kiên nhẫn được mấy tick */
  spring: { fox: 3, wolf: 8 },
  patience: { fox: 200, wolf: 220 },
  /** Con mồi thấy được mà điểm thấp hơn chừng này thì khó bắt, thà nằm chờ còn hơn */
  poor: { fox: -0.1, wolf: 0.2 },
  /** Đang trên đường tới chỗ rình thì phải gặp con dễ hơn hẳn mức đó mới đổi ý */
  tempted: 0.2,
  /** Rình xong thì bao lâu sau mới rình tiếp */
  weary: 160,
  /** Quanh đây không có chỗ nào đáng rình thì bao lâu sau mới dò lại */
  retry: 40,
  /** Mỗi con mồi ngửi thấy quanh đó, trong bán kính `nose`, cộng thêm bao nhiêu */
  scent: 0.05,
  nose: 7,
  /** Thỏ cách hang gần hơn chừng này ô thì chui xuống kịp, đừng phí sức; lao ra khi đã co sẵn chân thì nhanh hơn thường bao nhiêu */
  burrowSafe: 2,
  burst: 1.45,
  /** Nằm im bên đường thì lộ mình tới mức nào, nhân với tầm nhìn của con mồi */
  exposure: 0.12,
  /** Giá trị một chỗ: chưa biết gì thì đoán, thấp hơn `dull` thì bỏ; mỗi lần rình sửa lại bao nhiêu phần */
  guess: 0.45,
  dull: 0.3,
  learning: 0.4,
  /** Có mồi đi ngang nhưng không tới gần; đã vồ mà trượt */
  sighted: 0.4,
  missed: 0.6,
  /** Mỗi ô đường xa trừ đi bao nhiêu */
  effort: 0.008,
  memory: 6,
  /** Con non tin bao nhiêu phần vào kinh nghiệm của mẹ */
  taught: 0.6,
};

/** Canh gác và báo động */
export const ALARM = {
  /** Cứ chừng này hươu thì một con đứng gác */
  sentinelOneIn: 6,
  sentinelSight: 1.5,
  rabbitRadius: 6,
  /** Thỏ cách hang không quá chừng này ô thì chạy về hang, xa hơn thì chạy zíc zắc */
  homeRun: 8,
  deerRadius: 9,
  ticks: 40,
};

/** Ký ức về nơi đồng loại bị săn */
export const DREAD = {
  /** Vùng bị tránh rộng mấy ô quanh chỗ con vật chết */
  radius: 5,
  /** Đồng loại ở gần chừng này thì coi như chứng kiến; có con chứng kiến thì nhớ rõ chừng nào, thêm mỗi con, và khi không con nào thấy */
  witness: 9,
  seen: 0.6,
  each: 0.08,
  blood: 0.4,
  most: 1.5,
  /** Phần ký ức còn lại sau mỗi ngày; dưới mức `gone` thì coi như đã quên */
  memory: 0.92,
  gone: 0.12,
  graves: 60,
  /** Nỗi sợ làm chỗ ăn kém hấp dẫn đi bao nhiêu */
  fear: 0.4,
  /** Từ mức nào thì bỏ đi, và càng đói thì ngưỡng này càng cao */
  calm: 0.45,
  hungry: 0.9,
  leave: 7,
  /** Chất dinh dưỡng con vật chết để lại cho đất */
  bones: 0.15,
  /** Sau mấy ngày mà cỏ cao hơn hôm ấy và hơn cả xung quanh chừng này thì ghi vào biên niên sử */
  regrown: { days: 4, by: 0.15 },
};

/** Cơ hội vồ trúng, tùy con mồi */
export const STRIKE = { young: 1.25, old: 1.15, weak: 1.2, healthy: 0.95, unaware: 1.25, zigzag: 0.95, guard: 0.5 };

/** Xác suất mỗi đợt (đầu xuân, đầu thu) có đàn di cư tới cứu một loài đang cạn kiệt. */
export const MIGRATION_CHANCE = 0.8;
