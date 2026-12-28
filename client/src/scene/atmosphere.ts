import * as THREE from 'three';
import { SIZE, TICKS_PER_DAY, DAYS_PER_SEASON } from '../sim/config';
import type { Biome } from '../sim/biomes';
import { daylight, hourFraction } from '../sim/calendar';

const fieldTexture = new THREE.DataTexture(new Uint8Array(SIZE * SIZE * 4), SIZE, SIZE);
fieldTexture.magFilter = fieldTexture.minFilter = THREE.LinearFilter;

const scarTexture = new THREE.DataTexture(new Uint8Array(SIZE * SIZE * 4), SIZE, SIZE);
scarTexture.magFilter = scarTexture.minFilter = THREE.LinearFilter;

/** Vật thể ở lớp này đổ bóng. */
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
  /** Màu nước nông và nước sâu */
  uShallow: { value: new THREE.Color() },
  uDeep: { value: new THREE.Color() },
  /** Cỏ cao thấp bao nhiêu so với thung lũng */
  uBlade: { value: 1 },
  /** Vị trí con vật đang chọn; w = 1 thì cây che trước nó trở nên trong */
  uFocus: { value: new THREE.Vector4() },
  /** Hướng từ con vật về phía camera, trên mặt đất */
  uFocusDir: { value: new THREE.Vector2(0, 1) },
  uZones: { value: null as THREE.Texture | null },
  uZoneMix: { value: 0 },
  uShadowMap: { value: null as THREE.Texture | null },
  /** Từ tọa độ thung lũng sang tọa độ bản đồ bóng (0..1) */
  uShadowMatrix: { value: new THREE.Matrix4() },
  uShadowTexel: { value: 1 / 2048 },
  /** Bề rộng một điểm ảnh bóng, tính theo ô đất */
  uShadowGrain: { value: 0.05 },
  /** Mỗi ô: lửa đang cháy, tro còn lại, độ dày băng */
  uScars: { value: scarTexture },
  uRain: { value: 0 },
  uSnowfall: { value: 0 },
  uWind: { value: 0.25 },
  uWindDir: { value: new THREE.Vector2(0.87, 0.49) },
  /** Mực hồ so với bình thường, theo đơn vị cảnh */
  uLake: { value: 0 },
};

/** Phần thời tiết ảnh hưởng tới ánh sáng; Environment kéo dần các số này theo mô phỏng. */
export const sky = { cloud: 0, heat: 0, flash: 0 };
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
export function easeWeather(to: { rain: number; snow: number; cloud: number; wind: number; angle: number; heat: number; lake: number }, dt: number) {
  const ease = 1 - Math.exp(-dt * 3);
  const pull = (from: number, goal: number) => from + (goal - from) * ease;
  shared.uRain.value = pull(shared.uRain.value, to.rain);
  shared.uSnowfall.value = pull(shared.uSnowfall.value, to.snow);
  shared.uWind.value = pull(shared.uWind.value, to.wind);
  shared.uWindDir.value.set(Math.cos(to.angle), Math.sin(to.angle));
  shared.uLake.value = pull(shared.uLake.value, to.lake * 0.6);
  sky.cloud = pull(sky.cloud, to.cloud);
  sky.heat = pull(sky.heat, to.heat);
  sky.flash *= Math.exp(-dt * 7);
}
export const background = new THREE.Color();
const scattered = new THREE.Color();

const palette = (...hex: string[]) => hex.map((h) => new THREE.Color(h));
/** Mỗi dãy bốn số là xuân, hạ, thu, đông */
interface Look {
  grass: THREE.Color[];
  leaf: THREE.Color[];
  /** Phần đất phủ tuyết */
  snow: number[];
  snowline: number;
  shallow: [number, number, number];
  deep: [number, number, number];
  blade: number;
}
const CLEAR_WATER = { shallow: [0.1, 0.33, 0.33], deep: [0.018, 0.09, 0.14] } satisfies Partial<Look>;
const LOOKS: Record<Biome, Look> = {
  forest: {
    grass: palette('#86a552', '#6c9a41', '#b39a4b', '#93875f'),
    leaf: palette('#7fa854', '#4a7f3c', '#cf7a34', '#8a6a4c'),
    snow: [0, 0, 0, 1],
    snowline: 13.5,
    ...CLEAR_WATER,
    blade: 1,
  },
  steppe: {
    grass: palette('#a2ad55', '#b5a650', '#bd9848', '#a08f62'),
    leaf: palette('#8fa650', '#71893e', '#c98a38', '#8a6f50'),
    snow: [0, 0, 0, 0.85],
    snowline: 99,
    ...CLEAR_WATER,
    blade: 1.45,
  },
  marsh: {
    grass: palette('#6d9147', '#577f3d', '#878546', '#75754f'),
    leaf: palette('#6b9450', '#3b6838', '#937438', '#6f6348'),
    snow: [0, 0, 0, 0.2],
    snowline: 99,
    shallow: [0.17, 0.2, 0.09],
    deep: [0.04, 0.075, 0.045],
    blade: 1.3,
  },
  snow: {
    grass: palette('#7f9a69', '#769b5e', '#9a945f', '#87856a'),
    leaf: palette('#6f9458', '#4d7a45', '#a07a45', '#7a6a55'),
    snow: [0.5, 0, 0.35, 1],
    snowline: 7,
    shallow: [0.14, 0.38, 0.42],
    deep: [0.025, 0.12, 0.2],
    blade: 0.8,
  },
};
const FOLIAGE = [0.85, 1, 0.9, 0.38];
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
  // Tuyết phủ xuống trong ngày đầu mùa, và tan từ cuối đông.
  const { snow } = look;
  let cover = from === 0 ? snow[0] : THREE.MathUtils.lerp(snow[from - 1], snow[from], smooth(0, 0.2, part));
  if (from === 3) cover = THREE.MathUtils.lerp(cover, snow[0], smooth(0.75, 1, part));
  return { snow: cover, foliage: THREE.MathUtils.lerp(FOLIAGE[from], FOLIAGE[to], blend) };
}

export function updateAtmosphere(biome: Biome, tick: number, seconds: number) {
  const day = tick / TICKS_PER_DAY;
  shared.uTime.value = seconds;

  const { snowline, shallow, deep, blade } = LOOKS[biome];
  const { snow, foliage } = seasonLook(biome, day, shared.uGrassColor.value, shared.uLeafColor.value);
  shared.uSnow.value = snow;
  shared.uFoliage.value = foliage;
  shared.uSnowline.value = snowline;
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
  if (sky.flash > 0.01) {
    background.add(scattered.copy(FLASH).multiplyScalar(sky.flash * 0.35));
    shared.uSkyColor.value.add(scattered.copy(FLASH).multiplyScalar(sky.flash * 0.7));
  }
}
