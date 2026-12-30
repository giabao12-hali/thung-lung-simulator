import * as THREE from 'three';
import { SIZE, TICKS_PER_DAY, DAYS_PER_SEASON } from '../sim/config';
import { BIOMES, type Biome } from '../sim/biomes';
import { daylight, hourFraction, snowCover } from '../sim/calendar';
import { TRAIL_SIZE } from '../sim/trail';

const fieldTexture = new THREE.DataTexture(new Uint8Array(SIZE * SIZE * 4), SIZE, SIZE);
fieldTexture.magFilter = fieldTexture.minFilter = THREE.LinearFilter;

const scarTexture = new THREE.DataTexture(new Uint8Array(SIZE * SIZE * 4), SIZE, SIZE);
scarTexture.magFilter = scarTexture.minFilter = THREE.LinearFilter;

const trailTexture = new THREE.DataTexture(new Uint8Array(TRAIL_SIZE * TRAIL_SIZE), TRAIL_SIZE, TRAIL_SIZE, THREE.RedFormat);
trailTexture.magFilter = trailTexture.minFilter = THREE.LinearFilter;

export const background = new THREE.Color();

/** Vật thể ở lớp này đổ bóng và soi bóng xuống hồ. */
export const SHADOW_LAYER = 1;

/** Mọi shader dùng chung đúng các object này nên chỉ cần cập nhật một lần mỗi khung hình. */
export const shared = {
  uTime: { value: 0 },
  uFields: { value: fieldTexture },
  uSunDir: { value: new THREE.Vector3(0.5, 0.8, 0.3) },
  uSunColor: { value: new THREE.Color() },
  uSkyColor: { value: new THREE.Color() },
  uGrassColor: { value: new THREE.Color() },
  uLeafColor: { value: new THREE.Color() },
  /** 0 = trụi lá, 1 = sum suê */
  uFoliage: { value: 1 },
  uSnow: { value: 0 },
  /** Cao hơn mức này thì tuyết đọng quanh năm */
  uSnowline: { value: 13.5 },
  /** 1 = đang ở núi tuyết */
  uAlpine: { value: 0 },
  /** Màu nước nông và nước sâu */
  uShallow: { value: new THREE.Color() },
  uDeep: { value: new THREE.Color() },
  /** Cỏ cao thấp bao nhiêu so với thung lũng */
  uBlade: { value: 1 },
  /** Vị trí con vật đang chọn; w = 1 thì cây che trước nó trở nên trong */
  uFocus: { value: new THREE.Vector4() },
  /** Hướng từ con vật về phía camera, trên mặt đất */
  uFocusDir: { value: new THREE.Vector2(0, 1) },
  /** Độ rộng khoảng cây bị đục, 1 = nhìn từ trên cao */
  uFocusWide: { value: 1 },
  /** 1 = đang nhập vai, cỏ che trước con vật rạp xuống */
  uParting: { value: 0 },
  /** 1 = nhìn xuyên mặt nước như mắt diệc */
  uClear: { value: 0 },
  uZones: { value: null as THREE.Texture | null },
  uZoneMix: { value: 0 },
  uShadowMap: { value: null as THREE.Texture | null },
  /** Từ tọa độ thung lũng sang tọa độ bản đồ bóng (0..1) */
  uShadowMatrix: { value: new THREE.Matrix4() },
  uShadowTexel: { value: 1 / 2048 },
  /** Bề rộng một điểm ảnh bóng, tính theo ô đất */
  uShadowGrain: { value: 0.05 },
  uDepthOnly: { value: 0 },
  /** Mỗi ô: lửa đang cháy, tro còn lại, độ dày băng */
  uScars: { value: scarTexture },
  /** Lối mòn, 0 = cỏ nguyên, 1 = đất trần */
  uTrails: { value: trailTexture },
  /** Dấu chân trên tuyết, 1 = vừa in */
  uPrints: { value: null as THREE.Texture | null },
  uRain: { value: 0 },
  uSnowfall: { value: 0 },
  uWind: { value: 0.25 },
  uWindDir: { value: new THREE.Vector2(0.87, 0.49) },
  /** Thời điểm trong năm: 0 = đầu xuân, 1 = đầu hạ, 4 = hết đông */
  uYear: { value: 0 },
  /** Lượng mây 0..1 và màu trời, cho mặt nước soi */
  uCloud: { value: 0 },
  uBackdrop: { value: background },
  /** Quãng đường gió đã thổi: luồng gió giật trên mặt hồ và bóng mây trôi theo số này */
  uDrift: { value: new THREE.Vector2() },
  /** Ảnh soi bóng, và ma trận từ tọa độ thung lũng sang tọa độ ảnh đó */
  uMirror: { value: null as THREE.Texture | null },
  uMirrorMatrix: { value: new THREE.Matrix4() },
  uMirrorOn: { value: 0 },
  /** Mực hồ so với bình thường, theo đơn vị cảnh */
  uLake: { value: 0 },
  /** Mực sông, và độ đục do đất đá nước cuốn theo */
  uRiver: { value: 0 },
  uMud: { value: 0 },
  /** Sương nằm sát đất: độ dày và màu */
  uMist: { value: 0 },
  uMistColor: { value: new THREE.Color() },
};

/** Phần thời tiết ảnh hưởng tới ánh sáng; Environment kéo dần các số này theo mô phỏng. */
/** frame: số thứ tự khung hình, để bóng đổ và bóng soi thay phiên nhau vẽ lại */
export const sky = { cloud: 0, heat: 0, flash: 0, frame: 0 };
let lastFlash = -10;
const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Trời lóe sáng khi có sét; giãn cách để không thành nhấp nháy. */
export function strikeFlash() {
  const now = performance.now() / 1000;
  if (calm || now - lastFlash < 1.5) return;
  lastFlash = now;
  sky.flash = 1;
}

/** Kéo thời tiết đang vẽ về phía thời tiết trong mô phỏng, để tua mùa cũng không bị giật. */
export function easeWeather(to: { rain: number; snow: number; cloud: number; wind: number; angle: number; heat: number; lake: number; river: number; fog: number }, dt: number) {
  const ease = 1 - Math.exp(-dt * 3);
  const pull = (from: number, goal: number) => from + (goal - from) * ease;
  shared.uRain.value = pull(shared.uRain.value, to.rain);
  shared.uSnowfall.value = pull(shared.uSnowfall.value, to.snow);
  shared.uWind.value = pull(shared.uWind.value, to.wind);
  shared.uWindDir.value.set(Math.cos(to.angle), Math.sin(to.angle));
  shared.uLake.value = pull(shared.uLake.value, to.lake * (to.lake > 0 ? 0.42 : 0.6));
  shared.uRiver.value = pull(shared.uRiver.value, to.river * (to.river > 0 ? 0.22 : 0.33));
  shared.uMud.value = pull(shared.uMud.value, Math.max(0, to.river));
  shared.uMist.value = pull(shared.uMist.value, to.fog);
  sky.cloud = pull(sky.cloud, to.cloud);
  sky.heat = pull(sky.heat, to.heat);
  sky.flash *= Math.exp(-dt * 7);
}
const scattered = new THREE.Color();

const palette = (...hex: string[]) => hex.map((h) => new THREE.Color(h));
/** Mỗi dãy bốn số là xuân, hạ, thu, đông */
interface Look {
  grass: THREE.Color[];
  leaf: THREE.Color[];
  shallow: [number, number, number];
  deep: [number, number, number];
  blade: number;
}
const CLEAR_WATER = { shallow: [0.1, 0.33, 0.33], deep: [0.018, 0.09, 0.14] } satisfies Partial<Look>;
const LOOKS: Record<Biome, Look> = {
  forest: {
    grass: palette('#86a552', '#6c9a41', '#b39a4b', '#93875f'),
    leaf: palette('#7fa854', '#4a7f3c', '#cf7a34', '#8a6a4c'),
    ...CLEAR_WATER,
    blade: 1,
  },
  steppe: {
    grass: palette('#a2ad55', '#b5a650', '#bd9848', '#a08f62'),
    leaf: palette('#8fa650', '#71893e', '#c98a38', '#8a6f50'),
    ...CLEAR_WATER,
    blade: 1.45,
  },
  marsh: {
    grass: palette('#6d9147', '#577f3d', '#878546', '#75754f'),
    leaf: palette('#6b9450', '#3b6838', '#937438', '#6f6348'),
    shallow: [0.17, 0.2, 0.09],
    deep: [0.04, 0.075, 0.045],
    blade: 1.3,
  },
  snow: {
    grass: palette('#7f9a69', '#769b5e', '#9a945f', '#87856a'),
    leaf: palette('#6f9458', '#4d7a45', '#a07a45', '#7a6a55'),
    shallow: [0.14, 0.38, 0.42],
    deep: [0.025, 0.12, 0.2],
    blade: 0.8,
  },
};
/** Độ sum suê ở đầu và giữa mỗi mùa: xuân đâm chồi, hạ xanh kín, thu rụng dần, đông trơ cành */
const FOLIAGE = [0.42, 0.78, 0.96, 1, 1, 0.94, 0.62, 0.38];
function foliageAt(season: number) {
  const at = (season * 2) % 8;
  const k = Math.floor(at);
  return THREE.MathUtils.lerp(FOLIAGE[k], FOLIAGE[(k + 1) % 8], at - k);
}
const DAY_SKY = new THREE.Color('#b9d5dc');
const DUSK_SKY = new THREE.Color('#d99a78');
const NIGHT_SKY = new THREE.Color('#16233a');
const CLOUD_SKY = new THREE.Color('#76858d');
const HAZE = new THREE.Color('#dccb9c');
const FLASH = new THREE.Color('#8fa6d8');
const SUN = new THREE.Color('#fff0d2');
const LOW_SUN = new THREE.Color('#ff9d5c');
const MOON = new THREE.Color('#5d7bb5');

const smooth = (a: number, b: number, v: number) => THREE.MathUtils.smoothstep(v, a, b);

/** Màu cỏ, màu lá, độ phủ tuyết và độ sum suê của một bản đồ vào một ngày */
export function seasonLook(biome: Biome, day: number, grass: THREE.Color, leaf: THREE.Color) {
  const look = LOOKS[biome];
  // Giữ màu mùa ổn định phần lớn thời gian và chuyển dần ở ngày cuối mùa.
  const s = (day / DAYS_PER_SEASON) % 4;
  const from = Math.floor(s);
  const to = (from + 1) % 4;
  const part = s - from;
  const blend = smooth(0.72, 1, part);
  grass.lerpColors(look.grass[from], look.grass[to], blend);
  leaf.lerpColors(look.leaf[from], look.leaf[to], blend);
  return { snow: snowCover(BIOMES[biome].cover, day), foliage: foliageAt(s) };
}

export function updateAtmosphere(biome: Biome, tick: number, seconds: number) {
  const day = tick / TICKS_PER_DAY;
  sky.frame++;
  // Cộng dồn chứ không nhân gió với thời gian, nếu không gió đổi là cả mặt hồ nhảy chỗ.
  const passed = Math.min(0.1, Math.max(0, seconds - shared.uTime.value));
  shared.uDrift.value.addScaledVector(shared.uWindDir.value, passed * (0.3 + shared.uWind.value * 3));
  shared.uCloud.value = sky.cloud;
  shared.uTime.value = seconds;

  const { shallow, deep, blade } = LOOKS[biome];
  const { snow, foliage } = seasonLook(biome, day, shared.uGrassColor.value, shared.uLeafColor.value);
  shared.uSnow.value = snow;
  shared.uFoliage.value = foliage;
  shared.uYear.value = (day / DAYS_PER_SEASON) % 4;
  shared.uSnowline.value = BIOMES[biome].snowline * 21;
  shared.uAlpine.value = biome === 'snow' ? 1 : 0;
  shared.uShallow.value.setRGB(...shallow);
  shared.uDeep.value.setRGB(...deep);
  shared.uBlade.value = blade;

  const light = daylight(day);
  const hour = hourFraction(day);
  const angle = (hour - 0.25) * Math.PI * 2;
  const up = Math.sin(angle);
  const low = 1 - smooth(0.05, 0.5, Math.abs(up));
  // Ban đêm "mặt trời" đổi vai thành mặt trăng ở phía đối diện. Chỉ có một nguồn đổ bóng,
  // nên nó phải tắt hẳn ở chân trời trước khi đổi phía, nếu không bóng sẽ bật sang hướng khác.
  const aboveHorizon = smooth(0, 0.3, Math.abs(up));
  const side = up >= 0 ? 1 : -1;
  shared.uSunDir.value.set(Math.cos(angle) * side, Math.abs(up) + 0.25, 0.45).normalize();

  const dusk = low * smooth(0.02, 0.4, light) * (1 - smooth(0.75, 1, light) * 0.6);
  shared.uSunColor.value.copy(MOON).multiplyScalar(1.15);
  shared.uSunColor.value.lerp(SUN.clone().lerp(LOW_SUN, dusk), light).multiplyScalar(0.55 + light * 0.5);
  background.lerpColors(NIGHT_SKY, DAY_SKY, light).lerp(DUSK_SKY, dusk * 0.6);
  background.lerp(CLOUD_SKY, sky.cloud * 0.8 * light).lerp(HAZE, sky.heat * 0.45 * light);
  shared.uSunColor.value.multiplyScalar(1 - sky.cloud * 0.72);
  shared.uSkyColor.value.copy(background).multiplyScalar(0.55).addScalar(0.035);
  // Phần nắng đã tắt được trả lại dưới dạng ánh trời tản, để cảnh không tối sầm lúc giao thời.
  shared.uSkyColor.value.add(scattered.copy(shared.uSunColor.value).multiplyScalar((1 - aboveHorizon) * 0.45));
  shared.uSunColor.value.multiplyScalar(aboveHorizon);
  shared.uMistColor.value.copy(background).multiplyScalar(0.8).addScalar(0.04 * light + 0.012).add(scattered.copy(shared.uSunColor.value).multiplyScalar(0.12));
  if (sky.flash > 0.01) {
    background.add(scattered.copy(FLASH).multiplyScalar(sky.flash * 0.35));
    shared.uSkyColor.value.add(scattered.copy(FLASH).multiplyScalar(sky.flash * 0.7));
  }
}
