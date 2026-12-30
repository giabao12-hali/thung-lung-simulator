import { SEASON_NAMES, SKY_NAMES, inDays } from '../sim/calendar';
import { TICKS_PER_DAY } from '../sim/config';
import { airAt } from '../sim/region';
import type { FireCause, SkyCause } from '../sim/types';
import type { UiState } from '../worker/client';
import type { WeatherFrame } from '../worker/protocol';
import { outlook } from './RegionMap';

const FIRE_CAUSES: Record<FireCause, string> = {
  lightning: 'Sét đánh vào cây cỏ khô',
  ember: 'Thân cây bị sét đánh âm ỉ rồi bùng lên',
  forced: 'Bạn châm lửa từ bảng Debug',
  called: 'Sét bạn gọi làm cây cỏ bén lửa',
  meteor: 'Sao băng bạn gọi làm cây cỏ bén lửa',
};
export const fireCause = (w: WeatherFrame) => FIRE_CAUSES[w.fireCause];

/** Giải thích trời lúc này bằng chính số đo trong mô phỏng */
function why(w: WeatherFrame): string {
  if (w.brewing) return 'Nắng nung không khí ẩm bốc lên cao, mây giông đang dồn lại. Chiều nay sẽ có bão.';
  const cause: Record<SkyCause, string> = {
    calm: w.humid > 0.6 ? 'Không khí ẩm nhưng đang yên, chưa có gì đẩy hơi nước lên cao thành mưa.' : 'Không khí yên và khô, chưa đủ hơi nước để thành mưa.',
    brewing: 'Nắng nung không khí ẩm bốc lên cao, mây giông đang dồn lại.',
    heat: 'Giông nhiệt: không khí nóng ẩm bốc lên cả ngày rồi trút xuống lúc chiều.',
    front: {
      clear: 'Khối không khí lạnh tràn về, trời quang mà rét hơn.',
      rain: 'Khối không khí lạnh tràn về, đẩy hơi ẩm lên cao thành mưa.',
      storm: 'Khối không khí lạnh đâm vào không khí ấm ẩm, sinh ra giông bão.',
      snow: 'Khối không khí lạnh tràn về, hơi ẩm kết thành tuyết.',
      drought: '',
    }[w.kind],
    humid: w.kind === 'snow' ? 'Hơi ẩm gặp không khí dưới 0 độ, kết thành tuyết.' : 'Hơi nước từ hồ và đất bốc lên, đủ nhiều thì ngưng thành mưa.',
    low: `Vùng áp thấp đi qua, hút hơi ẩm lên cao rồi trút xuống thành ${w.kind === 'snow' ? 'tuyết' : w.kind === 'storm' ? 'bão' : 'mưa'}.`,
    sea: `Bão từ biển kéo vào${w.kind === 'storm' ? ', đang ở ngay gần đây' : ', ở đây mới dính phần rìa'}.`,
    ridge: 'Áp cao nóng khô đứng yên ngay phía trên, chặn mây kéo tới.',
    forced: 'Bạn gọi kiểu trời này từ bảng Debug.',
  };
  return cause[w.cause];
}

/** Mực nước bằng chữ; -1 = cạn, 0 = bình thường, 1 = cao nhất */
const levelName = (v: number) => (v > 0.55 ? 'rất cao' : v > 0.2 ? 'đang cao' : v > -0.2 ? 'bình thường' : v > -0.6 ? 'cạn bớt' : 'gần cạn');

/** Gió gọi theo hướng nó thổi từ đâu tới */
const WINDS = ['đông', 'đông nam', 'nam', 'tây nam', 'tây', 'tây bắc', 'bắc', 'đông bắc'];
const windName = (angle: number) => WINDS[(((Math.round(angle / (Math.PI / 4)) + 4) % 8) + 8) % 8];

const RISKS = ['rất thấp', 'thấp', 'vừa', 'cao', 'rất cao'];

export function SkyPanel({ state, season }: { state: UiState; season: number }) {
  const w = state.weather;
  const ice = Math.round(w.ice * 100);
  const { seed, biome } = state.world!;
  const day = state.clock / TICKS_PER_DAY;
  const rise = airAt(seed, day + 0.1, biome).pressure - airAt(seed, day, biome).pressure;
  const risk = Math.min(4, Math.floor(w.risk * 9));
  return (
    <details className="skypanel">
      <summary>
        <strong className={state.sky}>{w.brewing ? 'Sắp có giông' : w.fog > 0.4 ? 'Sương mù' : SKY_NAMES[state.sky]}</strong>, {Math.round(w.temp)} °C. <u>Vì sao?</u>
      </summary>
      <p>{why(w)}</p>
      {w.fog > 0.3 && <p>{w.fogCalled ? 'Bạn gọi sương từ bảng Debug.' : 'Đêm lặng gió, không khí ẩm nguội đi nên hơi nước đọng thành sương ở chỗ thấp, nắng lên là tan.'} Thú săn lẫn con mồi đều khó thấy nhau.</p>}
      {w.flood && <p>Nước lớn: thú không lội qua chỗ cạn được cho tới khi sông rút.</p>}
      {w.cause !== 'forced' && !w.brewing && w.cause !== 'heat' && <p>{outlook(seed, day, biome, w.kind)}</p>}
      <dl>
        <dt>Áp suất</dt>
        <dd>
          {Math.round(w.pressure)} hPa{rise > 0.7 ? ', tăng' : rise < -0.7 ? ', giảm' : ''}
        </dd>
        <dt>Gió</dt>
        <dd>{windName(w.angle)}</dd>
        <dt>Độ ẩm không khí</dt>
        <dd>{Math.round(w.humid * 100)}%</dd>
        <dt>Số ngày không mưa</dt>
        <dd>{Math.floor(inDays(w.dryDays))}</dd>
        <dt>Mực sông</dt>
        <dd className={w.flood ? 'high' : undefined}>{levelName(w.river)}</dd>
        <dt>Mực hồ</dt>
        <dd>{levelName(w.lake * 1.6)}</dd>
        <dt>Nguy cơ cháy</dt>
        <dd className={risk > 2 ? 'high' : undefined}>{RISKS[risk]}</dd>
        {(ice > 0 || SEASON_NAMES[season] === 'Đông') && (
          <>
            <dt>Mặt nước đi được trên băng</dt>
            <dd>{ice}%</dd>
          </>
        )}
      </dl>
    </details>
  );
}
