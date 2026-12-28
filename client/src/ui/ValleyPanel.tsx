import { useState } from 'react';
import { Credits } from './Credits';
import { TICKS_PER_DAY } from '../sim/config';
import { SEASON_NAMES, SPECIES_NAMES, seasonOf, yearOf } from '../sim/calendar';
import { SAVE_VERSION } from '../sim/save';
import { ALL_SPECIES } from '../sim/types';
import { sim, type UiState } from '../worker/client';
import type { ValleyInfo } from '../worker/storage';

function ago(at: number) {
  const minutes = Math.floor((Date.now() - at) / 60_000);
  if (minutes < 1) return 'vừa xong';
  if (minutes < 60) return `${minutes} phút trước`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} giờ trước`;
  return new Date(at).toLocaleDateString('vi-VN');
}

function Valley({ info, open }: { info: ValleyInfo; open: boolean }) {
  const [asking, setAsking] = useState(false);
  const day = info.tick / TICKS_PER_DAY;
  const old = info.version > SAVE_VERSION;
  return (
    <li>
      <h3>
        {SEASON_NAMES[seasonOf(day)]}, năm {yearOf(day)}
        <span>Hạt giống {info.seed}</span>
      </h3>
      <p>{ALL_SPECIES.filter((s) => info.counts[s] > 0).map((s) => `${info.counts[s]} ${SPECIES_NAMES[s].toLowerCase()}`).join(', ')}</p>
      {info.loved.length > 0 && <p>Yêu thích: {info.loved.slice(0, 4).join(', ')}{info.loved.length > 4 && ` và ${info.loved.length - 4} con nữa`}</p>}
      <p>{old ? 'Lưu từ phiên bản mới hơn, hãy tải lại trang' : `Lưu ${ago(info.savedAt)}`}</p>
      {open ? (
        <p className="here">Đang mở</p>
      ) : asking ? (
        <div className="actions">
          <button className="danger" onClick={() => sim.deleteValley(info.id)}>
            Xóa hẳn
          </button>
          <button autoFocus onClick={() => setAsking(false)}>
            Giữ lại
          </button>
        </div>
      ) : (
        <div className="actions">
          <button disabled={old} onClick={() => sim.openValley(info.id)}>
            Mở
          </button>
          <button onClick={() => setAsking(true)}>Xóa</button>
        </div>
      )}
    </li>
  );
}

export const SAVE_TROUBLE = {
  elsewhere: 'Thế giới này đang mở ở tab khác nên tab này không lưu',
  failed: 'Không lưu được thế giới vào trình duyệt',
} as const;

export function ValleyPanel({ state }: { state: UiState }) {
  const [seed, setSeed] = useState('');
  const { saving, valleys, valley } = state;
  return (
    <section className="valleys" aria-label="Thế giới của bạn">
      <h2>Thế giới của bạn</h2>
      <p>{saving === 'ok' ? 'Tự lưu trên trình duyệt này. Đóng trang thì thời gian trong đó dừng lại.' : `${SAVE_TROUBLE[saving]}.`}</p>
      <ul>
        {valleys.map((v) => (
          <Valley key={v.id} info={v} open={v.id === valley} />
        ))}
      </ul>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sim.start(/^\d{1,9}$/.test(seed) ? Number(seed) : Math.floor(Math.random() * 1e6));
          setSeed('');
        }}
      >
        <input inputMode="numeric" pattern="\d{1,9}" placeholder="Hạt giống ngẫu nhiên" aria-label="Hạt giống, để trống để lấy ngẫu nhiên" value={seed} onChange={(e) => setSeed(e.target.value)} />
        <button className="new" type="submit">
          Tạo mới
        </button>
      </form>
      <Credits />
    </section>
  );
}
