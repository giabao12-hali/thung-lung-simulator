import { useEffect, useState, useSyncExternalStore } from 'react';
import { ComparePanel } from './ComparePanel';
import { Credits } from './Credits';
import { TICKS_PER_DAY } from '../sim/config';
import { SEASON_NAMES, SPECIES_NAMES, seasonOf, yearOf } from '../sim/calendar';
import { SAVE_VERSION } from '../sim/save';
import { ALL_SPECIES } from '../sim/types';
import { sim, type UiState } from '../worker/client';
import { cloud, type CloudState, type CloudWorld } from '../worker/cloud';
import type { ValleyInfo } from '../worker/storage';

function ago(at: number) {
  const minutes = Math.floor((Date.now() - at) / 60_000);
  if (minutes < 1) return 'vừa xong';
  if (minutes < 60) return `${minutes} phút trước`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} giờ trước`;
  return new Date(at).toLocaleDateString('vi-VN');
}

const dateOf = (v: ValleyInfo) => `${SEASON_NAMES[seasonOf(v.tick / TICKS_PER_DAY)]}, năm ${yearOf(v.tick / TICKS_PER_DAY)}`;
const DOING = { list: 'Đang hỏi máy chủ…', upload: 'Đang lưu lên mạng…', download: 'Đang tải về…', remove: 'Đang xóa…', key: 'Đang kiểm tra mã…' };

interface RowProps {
  /** Bản trên máy này và bản trên mạng; có ít nhất một */
  local?: ValleyInfo;
  remote?: CloudWorld;
  open: boolean;
  net: CloudState;
  picked: boolean;
  onPick: (() => void) | null;
}

function Valley({ local, remote, open, net, picked, onPick }: RowProps) {
  const [asking, setAsking] = useState<'delete' | 'replace' | null>(null);
  const info = (local ?? remote)!;
  const old = info.version > SAVE_VERSION;
  const idle = !net.busy;
  const working = net.busy?.id === info.id;
  // Thế giới đang mở vẫn chạy tiếp nên luôn mới hơn bản đã lưu.
  const same = !open && local && remote && local.tick === remote.tick;
  const conflict = net.conflict === info.id;
  const stop = () => setAsking(null);

  let actions;
  if (working) actions = <p className="here">{DOING[net.busy!.job]}</p>;
  else if (conflict && remote)
    actions = (
      <>
        <p className="danger">Trên mạng đang có bản khác: {dateOf(remote).toLowerCase()}, lưu {ago(remote.savedAt)}. Giữ bản nào?</p>
        <div className="actions">
          <button onClick={() => cloud.upload(info.id, true)}>Bản trên máy này</button>
          <button onClick={() => cloud.download(remote)}>Bản trên mạng</button>
          <button onClick={cloud.dropConflict}>Để sau</button>
        </div>
      </>
    );
  else if (asking === 'replace' && remote)
    actions = (
      <>
        <p className="danger">Bản {dateOf(info).toLowerCase()} trên máy này sẽ mất.</p>
        <div className="actions">
          <button
            className="danger"
            onClick={() => {
              stop();
              cloud.download(remote);
            }}
          >
            Thay bằng bản trên mạng
          </button>
          <button autoFocus onClick={stop}>
            Giữ lại
          </button>
        </div>
      </>
    );
  else if (asking === 'delete')
    actions = (
      <div className="actions">
        {local && !open && (
          <button className="danger" onClick={() => sim.deleteValley(info.id)}>
            {remote ? 'Xóa trên máy này' : 'Xóa hẳn'}
          </button>
        )}
        {remote && (
          <button
            className="danger"
            disabled={!idle}
            onClick={() => {
              stop();
              cloud.remove(info.id);
            }}
          >
            Xóa trên mạng
          </button>
        )}
        <button autoFocus onClick={stop}>
          Giữ lại
        </button>
      </div>
    );
  else
    actions = (
      <div className="actions">
        {local && !open && (
          <button disabled={old} onClick={() => sim.openValley(info.id)}>
            Mở
          </button>
        )}
        {remote && !local && (
          <button disabled={old || !idle} onClick={() => cloud.download(remote)}>
            Tải về máy
          </button>
        )}
        {net.available && local && !same && !old && (
          <button disabled={!idle} onClick={() => cloud.upload(info.id)}>
            Lưu lên mạng
          </button>
        )}
        {local && remote && !same && (
          <button disabled={!idle || remote.version > SAVE_VERSION} onClick={() => setAsking('replace')}>
            Lấy bản trên mạng
          </button>
        )}
        {(!open || remote) && <button onClick={() => setAsking('delete')}>Xóa</button>}
      </div>
    );

  return (
    <li>
      <h3>
        {dateOf(info)}
        <span>Hạt giống {info.seed}</span>
      </h3>
      <p>{ALL_SPECIES.filter((s) => info.counts[s] > 0).map((s) => `${info.counts[s]} ${SPECIES_NAMES[s].toLowerCase()}`).join(', ')}</p>
      {info.loved.length > 0 && <p>Yêu thích: {info.loved.slice(0, 4).join(', ')}{info.loved.length > 4 && ` và ${info.loved.length - 4} con nữa`}</p>}
      <p>
        {old ? 'Lưu từ phiên bản mới hơn, hãy tải lại trang' : local ? (open ? <span className="here">Đang mở</span> : `Trên máy này, lưu ${ago(local.savedAt)}`) : 'Chỉ có trên mạng'}
        {remote && (local ? `. Trên mạng: ${same ? 'cùng bản này' : dateOf(remote).toLowerCase()}, ${ago(remote.savedAt)}` : `, lưu ${ago(remote.savedAt)}`)}
      </p>
      {onPick && (
        <label className="pick">
          <input type="checkbox" checked={picked} onChange={onPick} /> So sánh
        </label>
      )}
      {actions}
    </li>
  );
}

function KeyBox({ net }: { net: CloudState }) {
  const [typed, setTyped] = useState('');
  const [copied, setCopied] = useState(false);
  return (
    <details className="keybox">
      <summary>{net.key ? 'Mã của bạn' : 'Đã chơi ở máy khác? Nhập mã'}</summary>
      {net.key && (
        <>
          <p>Nhập mã này ở máy khác để lấy các thế giới trên mạng. Ai có mã đều mở và xóa được, và mất mã thì không lấy lại được.</p>
          <p className="key">
            <code>{net.key}</code>
            <button
              onClick={() =>
                navigator.clipboard.writeText(net.key!).then(
                  () => setCopied(true),
                  () => setCopied(false),
                )
              }
            >
              {copied ? 'Đã chép' : 'Chép mã'}
            </button>
          </p>
          <p>Đổi sang mã khác thì hãy chép mã này lại trước.</p>
        </>
      )}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          await cloud.useKey(typed);
          if (!cloud.getState().error) setTyped('');
        }}
      >
        <input required placeholder="Mã từ máy khác" aria-label="Mã từ máy khác" autoComplete="off" spellCheck={false} value={typed} onChange={(e) => setTyped(e.target.value)} />
        <button className="new" type="submit" disabled={!!net.busy}>
          Dùng mã
        </button>
      </form>
    </details>
  );
}

export const SAVE_TROUBLE = {
  elsewhere: 'Thế giới này đang mở ở tab khác nên tab này không lưu',
  failed: 'Không lưu được thế giới vào trình duyệt',
} as const;

export function ValleyPanel({ state }: { state: UiState }) {
  const [seed, setSeed] = useState('');
  const [picks, setPicks] = useState<string[]>([]);
  const net = useSyncExternalStore(cloud.subscribe, cloud.getState);
  const { saving, valleys, valley } = state;
  useEffect(() => {
    if (cloud.getState().key) cloud.refresh();
  }, []);

  const remoteOnly = net.worlds.filter((w) => !valleys.some((v) => v.id === w.id));
  const all: ValleyInfo[] = [...valleys, ...remoteOnly];
  const comparable = all.filter((v) => v.story);
  const pair = picks.map((id) => comparable.find((v) => v.id === id)).filter((v) => !!v);
  const pick = (id: string) => setPicks(picks.includes(id) ? picks.filter((p) => p !== id) : [...picks.slice(-1), id]);
  const row = (v: ValleyInfo, local?: ValleyInfo) => (
    <Valley
      key={v.id}
      local={local}
      remote={net.worlds.find((w) => w.id === v.id)}
      open={v.id === valley}
      net={net}
      picked={picks.includes(v.id)}
      onPick={comparable.length > 1 && v.story ? () => pick(v.id) : null}
    />
  );

  return (
    <>
      <section className="valleys" aria-label="Thế giới của bạn">
        <h2>Thế giới của bạn</h2>
        <p>{saving === 'ok' ? 'Tự lưu trên trình duyệt này. Đóng trang thì thời gian trong đó dừng lại.' : `${SAVE_TROUBLE[saving]}.`}</p>
        <div role="status">
          {net.slow && <p className="here">Máy chủ đang thức dậy, có thể mất tới một phút.</p>}
          {net.error && <p className="danger">{net.error}.</p>}
        </div>
        <ul>
          {valleys.map((v) => row(v, v))}
          {remoteOnly.map((w) => row(w))}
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
        {net.available && <KeyBox net={net} />}
        <Credits />
      </section>
      {pair.length === 2 && <ComparePanel pair={pair} onClose={() => setPicks([])} />}
    </>
  );
}
