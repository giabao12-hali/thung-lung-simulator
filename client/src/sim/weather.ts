import { BIOMES, NEVER, type Biome } from './biomes';
import { CLIMATE, DAYS_PER_SEASON, FIRE, SIZE, SUN_DAYS, TICKS_PER_DAY, WEATHER } from './config';
import { dayOf, hourFraction, inDays, seasonOf } from './calendar';
import { record } from './chronicle';
import { flammable, ignite } from './fire';
import { airAt, cameFrom, stormNumber, type Air, type AirMass } from './region';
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
  river: 0,
  runoff: 0,
  pack: 0,
  flood: false,
  fog: 0,
  fogUntil: 0,
  temp: 10,
  pressure: 1013,
  lift: 0,
  chill: 0,
  humid: 0.6,
  dryDays: 0,
  soil: 0.5,
  risk: 0,
  bolt: null,
});

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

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
export const possible = (kind: Sky, season: number, biome: Biome = 'forest') => {
  const { stormAt, droughtAt, temp } = BIOMES[biome];
  if (kind === 'clear') return true;
  if (kind === 'storm') return stormAt[season] < NEVER;
  if (kind === 'drought') return droughtAt[season] < NEVER;
  // Đông thì chỉ có tuyết; xuân và thu ở nơi lạnh thì tuyết hay mưa là tùy nhiệt độ lúc đó.
  return kind === 'rain' ? season < 3 : season === 3 || (season !== 1 && temp[season] < WEATHER.snowMean);
};

/** atLeast: số ngày tối thiểu, để thời tiết gọi từ bảng Debug kéo dài đủ lâu mà xem */
export function setWeather(w: World, kind: Sky, atLeast = 0, cause: SkyCause = 'forced') {
  const now = w.weather;
  if (now.kind === 'drought' && kind !== 'drought') {
    const days = Math.max(1, Math.round(inDays((w.tick - now.since) / TICKS_PER_DAY)));
    const wet = kind === 'rain' || kind === 'storm';
    record(w, 'weather', wet ? `Mưa về, chấm dứt ${days} ngày hạn hán.` : `Hạn hán qua đi sau ${days} ngày.`);
  }
  if (kind === 'drought' && now.kind !== 'drought') {
    record(w, 'weather', 'Hạn hán: khối khí nóng khô đứng yên, nước hồ rút, cỏ úa vàng.');
  }
  const [min, max] = WEATHER.days[kind];
  now.kind = kind;
  now.cause = cause;
  now.brewing = false;
  now.since = w.tick;
  now.until = w.tick + Math.round(Math.max(atLeast, w.sky.range(min, max)) * TICKS_PER_DAY);
}

/** Đổi sang trời do vùng mang tới: giữ ít nhất một chút rồi mới xét lại, để không chập chờn ở ngưỡng. */
function turn(w: World, kind: Sky, cause: SkyCause) {
  const now = w.weather;
  if (kind !== now.kind || now.cause === 'forced') {
    setWeather(w, kind, 0, cause);
    now.until = w.tick + Math.round(WEATHER.atLeast * TICKS_PER_DAY);
  } else {
    now.cause = cause;
    now.until = w.tick + WEATHER.every;
  }
}

/** Trời lúc này theo áp suất và mây mưa của vùng */
function choose(w: World, air: Air, season: number) {
  const now = w.weather;
  if (now.brewing) return setWeather(w, 'storm', 0, 'heat');
  const { rainAt, stormAt, droughtAt } = BIOMES[w.biome];
  // Đã mưa hay hạn rồi thì phải lùi hẳn dưới ngưỡng mới thôi.
  const wet = now.kind === 'rain' || now.kind === 'storm' || now.kind === 'snow';
  const storm = air.wet > stormAt[season] * (now.kind === 'storm' ? WEATHER.ease : 1);
  if (storm || air.wet > rainAt[season] * (wet ? WEATHER.ease : 1)) {
    const cause = air.lead?.kind === 'sea' ? 'sea' : air.cold > WEATHER.frontFrom ? 'front' : 'low';
    const snows = !possible('rain', season, w.biome) || (possible('snow', season, w.biome) && now.temp < WEATHER.snowBelow);
    if (storm && now.kind !== 'storm' && cause === 'sea') announce(w, air.lead!);
    return turn(w, snows ? 'snow' : storm ? 'storm' : 'rain', cause);
  }
  if (air.ridge > droughtAt[season] * (now.kind === 'drought' ? 0.6 : 1)) return turn(w, 'drought', 'ridge');
  turn(w, 'clear', air.cold > WEATHER.frontFrom ? 'front' : 'calm');
}

/** Ghi biên niên sử khi bão biển đổ tới, và nó vừa đi qua đâu. */
function announce(w: World, storm: AirMass) {
  const from = cameFrom(storm, w.biome, dayOf(w.tick));
  const name = `Bão số ${stormNumber(w.seed, storm)}`;
  const { place } = BIOMES[w.biome];
  record(w, 'weather', from ? `${name} quét qua ${BIOMES[from].place} rồi kéo tới ${place}.` : `${name} từ biển đổ vào ${place}.`);
}

/** Ngày hè nóng ẩm mà không có áp cao đè xuống thì mây giông dồn lên, chiều thành giông. */
function brew(w: World, air: Air) {
  const now = w.weather;
  if (now.kind !== 'clear' || now.cause === 'forced' || now.brewing || now.temp < 14 || now.humid < 0.4) return;
  if (air.ridge > 4 || !w.sky.chance(BIOMES[w.biome].heatStorm * SUN_DAYS * (0.5 + now.humid * 0.7))) return;
  now.cause = 'brewing';
  now.brewing = true;
  now.until = w.tick + Math.round((5 / 24) * SUN_DAYS * TICKS_PER_DAY);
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
  const air = airAt(w.seed, day, w.biome);
  now.pressure = air.pressure;
  now.lift = Math.max(0, air.wet) / BIOMES[w.biome].rainAt[season];
  // 9 giờ sáng
  if (season === 1 && w.tick % (SUN_DAYS * TICKS_PER_DAY) === (SUN_DAYS * TICKS_PER_DAY) / 8) brew(w, air);
  if (w.tick >= now.until || !possible(now.kind, season, w.biome)) choose(w, air, season);

  const goal = now.brewing ? BREWING : GOAL[now.kind];
  const called = now.cause === 'forced';
  // Mây kéo tới trước mưa, và gió mạnh lên khi áp suất chênh nhau nhiều.
  const cloud = called || now.kind !== 'clear' || now.brewing ? goal.cloud : 0.02 + 0.5 * clamp01((now.lift - 0.3) / 0.7);
  const wind = called || now.brewing ? goal.wind : goal.wind * (now.kind === 'storm' ? 0.85 + air.wind * 0.12 : 0.6 + Math.min(1.2, air.wind) * 0.45);
  now.rain += (goal.rain - now.rain) * 0.04;
  now.snow += (goal.snow - now.snow) * 0.04;
  now.cloud += (cloud - now.cloud) * 0.04;
  now.wind += (wind - now.wind) * 0.04;
  // Hạn ngấm từ từ, nhưng một trận mưa là dịu đi nhanh.
  now.heat += (goal.heat - now.heat) * (goal.heat ? 0.01 : 0.03);
  // Gió xoay dần theo vùng, đi theo phía gần hơn.
  const off = Math.atan2(Math.sin(air.angle - now.angle), Math.cos(air.angle - now.angle));
  now.angle += off * 0.02 * Math.min(1, air.wind * 2) + w.sky.range(-0.01, 0.01);

  // Nóng nhất lúc 15 giờ, lạnh nhất lúc 3 giờ; mây giữ cho ngày đỡ nóng, đêm đỡ lạnh.
  const swing = -Math.cos((hourFraction(day) - 0.125) * Math.PI * 2) * CLIMATE.dayNight * (1 - now.cloud * 0.6);
  now.chill = air.cold;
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
