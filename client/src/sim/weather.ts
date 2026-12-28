import { BIOMES, type Biome } from './biomes';
import { CLIMATE, DAYS_PER_SEASON, FIRE, SIZE, TICKS_PER_DAY, WEATHER } from './config';
import { dayOf, hourFraction, seasonOf } from './calendar';
import { record } from './chronicle';
import { flammable, ignite } from './fire';
import type { Sky, SkyCause, Weather, World } from './types';

export const clearSky = (): Weather => ({
  kind: 'clear',
  cause: 'calm',
  brewing: false,
  since: 0,
  until: TICKS_PER_DAY,
  rain: 0,
  snow: 0,
  cloud: 0.1,
  wind: 0.25,
  angle: 0.5,
  heat: 0,
  lake: 0,
  temp: 10,
  chill: 0,
  humid: 0.6,
  dryDays: 0,
  soil: 0.5,
  risk: 0,
  bolt: null,
});

/** Mỗi kiểu trời kéo các đại lượng về đâu */
const GOAL: Record<Sky, { rain: number; snow: number; cloud: number; wind: number; heat: number }> = {
  clear: { rain: 0, snow: 0, cloud: 0.1, wind: 0.25, heat: 0 },
  rain: { rain: 0.6, snow: 0, cloud: 0.7, wind: 0.4, heat: 0 },
  storm: { rain: 1, snow: 0, cloud: 1, wind: 1, heat: 0 },
  drought: { rain: 0, snow: 0, cloud: 0, wind: 0.45, heat: 1 },
  snow: { rain: 0, snow: 1, cloud: 0.75, wind: 0.35, heat: 0 },
};
/** Trước cơn giông: lặng gió, oi, mây dồn lên */
const BREWING = { rain: 0, snow: 0, cloud: 0.55, wind: 0.05, heat: 0 };

/** Kiểu trời này có xảy ra được trong mùa này không? */
export const possible = (kind: Sky, season: number, biome: Biome = 'forest') => BIOMES[biome].odds[season][kind] > 0;

/** atLeast: số ngày tối thiểu, để thời tiết gọi từ bảng Debug kéo dài đủ lâu mà xem */
export function setWeather(w: World, kind: Sky, atLeast = 0, cause: SkyCause = 'forced') {
  const now = w.weather;
  if (now.kind === 'drought' && kind !== 'drought') {
    const days = Math.max(1, Math.round((w.tick - now.since) / TICKS_PER_DAY));
    const wet = kind === 'rain' || kind === 'storm';
    record(w, 'weather', wet ? `Mưa về, chấm dứt ${days} ngày hạn hán.` : `Hạn hán qua đi sau ${days} ngày.`);
  }
  if (kind === 'drought' && now.kind !== 'drought') {
    record(w, 'weather', 'Hạn hán: khối khí nóng khô đứng yên, nước hồ rút, cỏ úa vàng.');
  }
  // Không khí lạnh tràn về kéo nhiệt độ xuống rồi ấm lại dần.
  if (cause === 'front') now.chill = CLIMATE.frontChill;
  const [min, max] = WEATHER.days[kind];
  now.kind = kind;
  now.cause = cause;
  now.brewing = false;
  now.since = w.tick;
  now.until = w.tick + Math.round(Math.max(atLeast, w.sky.range(min, max)) * TICKS_PER_DAY);
}

/** Điều kiện hiện tại làm mỗi kiểu trời dễ hay khó xảy ra hơn mức trung bình của mùa. */
function likely(w: World, kind: Sky): number {
  const { humid, temp, dryDays, soil } = w.weather;
  if (kind === 'rain') return 0.3 + humid * 1.2;
  if (kind === 'storm') return Math.max(0.1, humid * 1.6 * Math.min(1.4, Math.max(0.3, temp / 20)));
  // Đất đã khô thì ít hơi nước, trời lại càng khó mưa.
  if (kind === 'drought') return Math.min(2, dryDays) * (1.6 - soil) * 0.8;
  if (kind === 'snow') return 0.6 + humid;
  return 1;
}

function stormOrWait(w: World, season: number) {
  const now = w.weather;
  // Hè thì phần lớn là giông nhiệt; xuân và thu phần lớn do khí lạnh gặp khí ấm.
  if (now.kind !== 'drought' && w.sky.chance(season === 1 ? 0.25 : 0.65)) return setWeather(w, 'storm', 0, 'front');
  const hour = hourFraction(dayOf(w.tick)) * 24;
  if (hour >= 13 && hour <= 21) return setWeather(w, 'storm', 0, 'heat');
  // Giông nhiệt cần cả buổi nắng để đun nóng không khí ẩm, nên phải đợi tới chiều.
  if (now.kind !== 'drought') setWeather(w, 'clear', 0, 'brewing');
  now.brewing = true;
  now.until = w.tick + Math.max(1, Math.round((((14 - hour + 24) % 24) / 24) * TICKS_PER_DAY));
}

function nextSpell(w: World, season: number) {
  const now = w.weather;
  if (now.brewing && season < 3) return setWeather(w, 'storm', 0, 'heat');
  const { kind } = now;
  // Hạn thường kết thúc bằng một cơn giông.
  if (kind === 'drought' && season < 3 && w.sky.chance(0.6)) return stormOrWait(w, season);
  const odds = (Object.entries(BIOMES[w.biome].odds[season]) as [Sky, number][])
    .filter(
      // Vừa mưa xong thì chưa thể hạn ngay.
      ([k]) => (k !== kind || k === 'clear') && !(k === 'drought' && (kind === 'rain' || kind === 'storm')),
    )
    .map(([k, v]) => [k, v * likely(w, k)] as const);
  let roll = w.sky.range(0, odds.reduce((n, [, v]) => n + v, 0));
  const next = (odds.find(([, v]) => (roll -= v) < 0) ?? odds[0])[0];
  if (next === 'storm') return stormOrWait(w, season);
  const front = w.sky.chance(season === 1 ? 0.2 : 0.45);
  if (next === 'rain') setWeather(w, next, 0, front ? 'front' : 'humid');
  else if (next === 'snow') setWeather(w, next, 0, front ? 'front' : 'humid');
  else if (next === 'drought') setWeather(w, next, 0, 'ridge');
  else setWeather(w, next, 0, season === 3 && front ? 'front' : 'calm');
}

/** Nhiệt độ trung bình của mùa, chuyển dần quanh ngày giao mùa. */
export function seasonTemp(day: number, biome: Biome = 'forest'): number {
  const s = (day / DAYS_PER_SEASON) % 4;
  const from = Math.floor(s);
  const part = s - from;
  const at = (k: number) => BIOMES[biome].temp[(k + 4) % 4];
  const edge = 0.18;
  if (part < edge) return at(from - 1) + (at(from) - at(from - 1)) * (0.5 + part / edge / 2);
  if (part > 1 - edge) return at(from) + (at(from + 1) - at(from)) * ((part - 1 + edge) / edge / 2);
  return at(from);
}

export function updateWeather(w: World) {
  const now = w.weather;
  const day = dayOf(w.tick);
  const season = seasonOf(day);
  if (w.tick >= now.until || !possible(now.kind, season, w.biome)) nextSpell(w, season);

  const goal = now.brewing ? BREWING : GOAL[now.kind];
  now.rain += (goal.rain - now.rain) * 0.04;
  now.snow += (goal.snow - now.snow) * 0.04;
  now.cloud += (goal.cloud - now.cloud) * 0.04;
  now.wind += (goal.wind - now.wind) * 0.04;
  // Hạn ngấm từ từ, nhưng một trận mưa là dịu đi nhanh.
  now.heat += (goal.heat - now.heat) * (goal.heat ? 0.01 : 0.03);
  now.lake += (now.rain * 0.3 - now.heat - now.lake) * 0.006;
  now.angle += w.sky.range(-0.01, 0.01);

  // Nóng nhất lúc 15 giờ, lạnh nhất lúc 3 giờ; mây giữ cho ngày đỡ nóng, đêm đỡ lạnh.
  const swing = -Math.cos((hourFraction(day) - 0.125) * Math.PI * 2) * CLIMATE.dayNight * (1 - now.cloud * 0.6);
  now.chill = Math.max(0, now.chill - CLIMATE.frontChill / (CLIMATE.frontDays * TICKS_PER_DAY));
  const temp = seasonTemp(day, w.biome) + swing + now.heat * CLIMATE.droughtHeat - now.rain * 3 - now.chill;
  now.temp += (temp - now.temp) * 0.05;

  // Hơi nước bốc lên từ mặt hồ và đất ẩm khi trời ấm, rồi trả lại thành mưa.
  const warm = Math.max(0, now.temp) / 20;
  const rise = warm * ((1 - w.iceShare) * 0.35 + now.soil * 0.5) + 0.12;
  const fall = now.humid * (0.6 + now.heat * 0.6) + now.rain * 0.5 + now.snow * 0.15;
  now.humid = Math.min(1, Math.max(0.05, now.humid + (rise - fall) / TICKS_PER_DAY));
  now.dryDays = now.rain > 0.2 || now.snow > 0.2 ? 0 : now.dryDays + 1 / TICKS_PER_DAY;
  if (w.tick % 40 === 1) survey(w);

  if (now.kind === 'storm' && w.sky.chance(WEATHER.stormStrikes / TICKS_PER_DAY)) strike(w, 0.5);
  else if (now.kind === 'drought' && now.heat > 0.6 && w.sky.chance(WEATHER.dryStrikes / TICKS_PER_DAY)) strike(w, 1);
  if (w.embers.length) flareUp(w);
}

/** Đo độ ẩm đất trung bình và nguy cơ cháy của cả thung lũng. */
function survey(w: World) {
  const { land } = w.terrain;
  let wet = 0;
  let risk = 0;
  let n = 0;
  for (let k = 0; k < land.length; k += 7) {
    wet += w.moisture[land[k]];
    risk += flammable(w, land[k]);
    n++;
  }
  w.weather.soil = wet / n;
  w.weather.risk = Math.min(1, (risk / n) * (1 - w.weather.rain) * 1.6);
}

/** Sét chuộng chỗ cao: nhìn vài ô rồi đánh vào ô có cây lớn hoặc nằm cao nhất. */
function strike(w: World, heat: number) {
  let best = -1;
  let score = -Infinity;
  for (let k = 0; k < 8; k++) {
    const i = w.sky.pick(w.terrain.land);
    const s = w.tree[i] + w.terrain.height[i] * 0.3;
    if (s > score) {
      score = s;
      best = i;
    }
  }
  w.weather.bolt = { x: (best % SIZE) + 0.5, y: Math.floor(best / SIZE) + 0.5, tick: w.tick };
  if (w.sky.chance(flammable(w, best) * heat * FIRE.ignition * (1 - w.weather.rain * 0.8))) ignite(w, best, 'lightning');
  else if (w.tree[best] > 0.4 && w.sky.chance(FIRE.smoulder)) {
    // Mưa dập được lửa ngoài vỏ nhưng lõi cây vẫn âm ỉ.
    const days = w.sky.range(FIRE.smoulderDays[0], FIRE.smoulderDays[1]);
    w.embers.push({ tile: best, until: w.tick + Math.round(days * TICKS_PER_DAY) });
  }
}

/** Than âm ỉ trong thân cây bùng lên nếu lúc đó xung quanh đã khô lại, không thì tắt hẳn. */
function flareUp(w: World) {
  w.embers = w.embers.filter(({ tile, until }) => {
    if (w.tick < until) return true;
    const dry = Math.max(flammable(w, tile), Math.min(1, w.weather.dryDays / FIRE.emberDry) * 0.5);
    if (w.tree[tile] > 0.4 && w.weather.temp > 5 && w.weather.rain < 0.1 && w.sky.chance(dry)) ignite(w, tile, 'ember');
    return false;
  });
}
