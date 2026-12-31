import { dayOf, hourFraction } from './calendar';
import { record } from './chronicle';
import { FOG, SPIRIT, TICKS_PER_DAY, WATER, WEATHER } from './config';
import { misty } from './omens';
import type { World } from './types';
import { setWeather } from './weather';

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (from: number, to: number, v: number) => {
  const t = clamp01((v - from) / (to - from));
  return t * t * (3 - 2 * t);
};

/**
 * Vòng nước: mưa và tuyết tan đọng trên sườn dốc, chảy dần xuống sông, rồi sông mới đổ đầy hồ.
 * Qua hai chặng nên sông dâng vài giờ sau khi bắt đầu mưa, và hồ dâng sau sông.
 */
export function updateWater(w: World) {
  const now = w.weather;
  const dt = 1 / TICKS_PER_DAY;
  // Tuyết nằm lại, chờ trời ấm mới tan; mưa rơi lên tuyết làm tan nhanh hơn.
  now.pack = Math.min(WATER.packMost, now.pack + now.snow * WATER.packPerDay * dt);
  const melt = Math.min(now.pack, Math.max(0, now.temp) * (1 + now.rain) * WATER.meltPerDegree * dt);
  now.pack -= melt;
  // Đất đã no nước thì mưa không ngấm được nữa mà trôi đi.
  now.runoff += now.rain * WATER.runoffPerDay * (0.4 + now.soil) * dt + melt;
  now.runoff -= now.runoff * WATER.drain * dt;

  const level = Math.max(-1, Math.min(1, now.runoff * (w.marsh ? WATER.marshRise : WATER.rise) - now.heat));
  now.river += (level - now.river) * WATER.follow * dt;
  now.lake += (Math.max(0, now.river) * WATER.fill - now.heat - now.lake) * WATER.lakeFollow * dt;

  if (now.flood ? now.river < WATER.floodEnds : now.river > WATER.floodFrom) {
    now.flood = !now.flood;
    if (now.flood) {
      const thaw = now.pack > 0.05 && now.temp > 0 && now.rain < 0.1;
      record(w, 'weather', thaw ? 'Tuyết tan đổ về, sông dâng cao, không con nào dám lội qua chỗ cạn.' : 'Nước mưa dồn về, sông dâng cao, không con nào dám lội qua chỗ cạn.');
    }
  }
  updateFog(w, dt);
}

/** Sương hình thành cuối đêm quang, lặng gió khi không khí ẩm nguội đi, rồi nắng lên thì tan. */
function updateFog(w: World, dt: number) {
  const now = w.weather;
  const hour = hourFraction(dayOf(w.tick)) * 24;
  // Mới mưa xong thì mặt đất còn ướt, hơi ẩm ở sát đất nhiều hơn.
  const damp = now.humid + (now.dryDays < 1 ? FOG.afterRain : 0) - (Math.max(0, now.temp) - FOG.mildAt) * FOG.perDegree;
  const melting = Math.min(1, now.pack * 4) * clamp01(now.temp / 3) * FOG.overSnow;
  const cooled = ease(FOG.hours[0], FOG.hours[1], hour) * (1 - ease(FOG.hours[2], FOG.hours[3], hour));
  const still = 1 - ease(FOG.wind[0], FOG.wind[1], now.wind);
  const open = (1 - ease(0.3, 0.7, now.cloud)) * (1 - clamp01(now.heat * 3)) * (1 - w.iceShare);
  const forced = w.tick < now.fogUntil;
  const goal = forced ? 1 : ease(FOG.damp[0], FOG.damp[1], damp + melting) * cooled * still * open;
  now.fog += (goal - now.fog) * (forced ? 0.05 : FOG.follow * dt);
  // Mưa rửa trôi sương.
  now.fog *= 1 - now.rain * 0.05;
}

/** Tầm nhìn còn lại của con mồi: mưa át tiếng động, sương che mắt */
export const preySight = (w: World, at?: Spot) => (1 - w.weather.rain * WEATHER.rainSight) * (1 - fogAt(w, at) * FOG.preySight);
/** Sương che mắt cả thú săn, nhưng không xóa mùi như mưa nên chúng vẫn lần được tới bầy mồi */
export const hunterSight = (w: World, at?: Spot) => 1 - fogAt(w, at) * FOG.hunterSight;

type Spot = { x: number; y: number };
/** Sương của trời, hoặc sương người chơi gọi xuống đúng chỗ này */
const fogAt = (w: World, at?: Spot) => (at && w.miracles.length && misty(w, at) ? Math.max(w.weather.fog, SPIRIT.mistThick) : w.weather.fog);

/** Gọi sương từ bảng Debug */
export function forceFog(w: World, days: number) {
  if (w.weather.kind !== 'clear') setWeather(w, 'clear', days);
  w.weather.fogUntil = w.tick + Math.round(days * TICKS_PER_DAY);
}

