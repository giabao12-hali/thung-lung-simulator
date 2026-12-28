import * as THREE from 'three';
import { SIZE, TICKS_PER_DAY, DAYS_PER_SEASON } from '../sim/config';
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
const GRASS = palette('#86a552', '#6c9a41', '#b39a4b', '#93875f');
const LEAF = palette('#7fa854', '#4a7f3c', '#cf7a34', '#8a6a4c');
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

export function updateAtmosphere(tick: number, seconds: number) {
  const day = tick / TICKS_PER_DAY;
  shared.uTime.value = seconds;

  // Giữ màu mùa ổn định phần lớn thời gian và chuyển dần ở ngày cuối mùa.
  const s = (day / DAYS_PER_SEASON) % 4;
  const from = Math.floor(s);
  const to = (from + 1) % 4;
  const blend = smooth(0.72, 1, s - from);
  shared.uGrassColor.value.lerpColors(GRASS[from], GRASS[to], blend);
  shared.uLeafColor.value.lerpColors(LEAF[from], LEAF[to], blend);
  shared.uFoliage.value = THREE.MathUtils.lerp(FOLIAGE[from], FOLIAGE[to], blend);
  shared.uSnow.value = smooth(3, 3.2, s) * (1 - smooth(3.75, 4, s));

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
