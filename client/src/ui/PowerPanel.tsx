import { residents } from '../sim/biomes';
import { nameIn } from '../sim/calendar';
import { SUN_DAYS } from '../sim/config';
import { POWERS } from '../sim/powerlist';
import { sim, type UiState } from '../worker/client';

const MAX = 100;

export function PowerPanel({ state }: { state: UiState }) {
  const { spirit, spiritPerDay, aiming, calling } = state;
  const { biome } = state.world!;
  return (
    <section className="powers" aria-label="Quyền năng">
      <h2>
        Linh Khí <span>{spirit >= MAX ? 'đã đầy' : `mỗi ngày thêm ${(spiritPerDay * SUN_DAYS).toLocaleString('vi', { maximumFractionDigits: 1 })}`}</span>
      </h2>
      <div className="pool" role="meter" aria-label="Linh Khí" aria-valuenow={spirit} aria-valuemin={0} aria-valuemax={MAX}>
        <i style={{ width: `${(spirit / MAX) * 100}%` }} />
      </div>
      <p>Đủ loài và đất càng xanh thì Linh Khí đầy càng nhanh.</p>
      <ul>
        {POWERS.map(({ key, label, cost, blurb }) => (
          <li key={key}>
            <button className="power" aria-pressed={aiming === key} disabled={spirit < cost} onClick={() => sim.aim(key)}>
              <strong>{label}</strong>
              <strong>{cost}</strong>
              <span>{blurb}</span>
            </button>
            {key === 'call' && aiming === 'call' && (
              <div className="herds" role="group" aria-label="Gọi loài nào">
                {residents(biome).map((s) => (
                  <button key={s} aria-pressed={calling === s} onClick={() => sim.callFor(s)}>
                    {nameIn(s, biome)}
                  </button>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Dòng nhắc ở trên cùng khi đang nhắm */
export function AimHint({ state }: { state: UiState }) {
  const power = POWERS.find((p) => p.key === state.aiming);
  if (!power) return null;
  const pickHerd = power.key === 'call' && !state.calling;
  const hint = pickHerd ? 'Chọn loài muốn gọi trong bảng' : power.aim === 'animal' ? 'Bấm vào con vật muốn chữa lành' : `${power.label}: bấm vào chỗ muốn dùng`;
  return (
    <p className={state.refused ? 'aim no' : 'aim'} role="status">
      {state.refused ?? hint}
      <button onClick={() => sim.aim(null)}>Thôi</button>
    </p>
  );
}
