import { SEASON_NAMES, SKY_NAMES } from '../sim/calendar';
import type { FireCause, SkyCause } from '../sim/types';
import type { UiState } from '../worker/client';
import type { WeatherFrame } from '../worker/protocol';

const FIRE_CAUSES: Record<FireCause, string> = {
  lightning: 'Sét đánh vào cây cỏ khô',
  ember: 'Thân cây bị sét đánh âm ỉ rồi bùng lên',
  forced: 'Bạn châm lửa từ bảng Debug',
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
    ridge: 'Khối không khí nóng khô đứng yên trên thung lũng, chặn mây kéo tới.',
    forced: 'Bạn gọi kiểu trời này từ bảng Debug.',
  };
  return cause[w.cause];
}

const RISKS = ['rất thấp', 'thấp', 'vừa', 'cao', 'rất cao'];

export function SkyPanel({ state, season }: { state: UiState; season: number }) {
  const w = state.weather;
  const ice = Math.round(w.ice * 100);
  const risk = Math.min(4, Math.floor(w.risk * 9));
  return (
    <details className="skypanel">
      <summary>
        <strong className={state.sky}>{w.brewing ? 'Sắp có giông' : SKY_NAMES[state.sky]}</strong>, {Math.round(w.temp)} °C. <u>Vì sao?</u>
      </summary>
      <p>{why(w)}</p>
      <dl>
        <dt>Độ ẩm không khí</dt>
        <dd>{Math.round(w.humid * 100)}%</dd>
        <dt>Số ngày không mưa</dt>
        <dd>{Math.floor(w.dryDays)}</dd>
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
