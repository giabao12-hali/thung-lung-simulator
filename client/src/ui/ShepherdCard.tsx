import { inDays } from '../sim/calendar';
import type { ShepherdTask, Stance } from '../sim/types';
import { sim } from '../worker/client';
import type { ShepherdFrame } from '../worker/protocol';
import { Gauge } from './AnimalCard';

export const TASKS: Record<ShepherdTask, string> = {
  raid: 'Đi tìm bầy sói để xua',
  hide: 'Ở yên trong nhà vì thấy điềm lạ',
  sleep: 'Đang ngủ',
  indoors: 'Đang ở trong nhà',
  gate: 'Đi mở cổng cho đàn ra đồng',
  lead: 'Dắt đàn ra bãi cỏ',
  watch: 'Đứng trông đàn',
  mow: 'Cắt cỏ để dành cho mùa đông',
  carry: 'Mang cỏ về lán',
  count: 'Đứng ở cổng đếm cừu về',
  home: 'Đi về nhà',
  shelter: 'Về trú mưa',
  tend: 'Xới cỏ khô, xem từng con trong lán',
  fire: 'Tránh lửa',
  chase: 'Chạy ra xua sói',
  light: 'Đi thắp đèn canh ở cổng lán',
  guard: 'Thức canh lán bên ngọn đèn',
};

const STANCES: Record<Stance, string> = {
  gentle: 'Hiền hòa với sói, chỉ đuổi khi chúng nhắm vào đàn',
  wary: 'Dè chừng sói, hễ thấy gần đàn là đuổi',
  hateful: 'Căm ghét sói, vào tận nơi chúng nằm mà xua',
};

export const ago = (beats: number) => (inDays(beats) < 1 ? 'mới đây' : `${Math.floor(inDays(beats))} ngày trước`);

export function ShepherdCard({ person: p, hay, following }: { person: ShepherdFrame; hay: number; following: boolean }) {
  return (
    <section className="animal" aria-label="Người đang chọn">
      <h2>{p.name}</h2>
      <p>Người chăn cừu, trông {p.sheep} con cừu cùng {p.dogs} con chó</p>
      <p className="doing">{p.driving && p.task === 'carry' ? 'Lái xe chở cỏ về lán' : `${TASKS[p.task]}${p.driving ? ', đang lái xe' : ''}`}</p>
      <p>{STANCES[p.stance]}</p>
      <Gauge label="Giận sói" value={p.grudge} warn={p.stance === 'hateful'} />
      {p.sign && (
        <p>
          Điềm gần nhất, {ago(p.sign.ago)}: {p.sign.text}
        </p>
      )}
      <Gauge label="Cỏ khô" value={hay} warn={hay < 0.2} />
      {p.load > 0.004 && <Gauge label={p.driving ? 'Trên xe' : 'Gánh'} value={p.load / p.most} />}
      <p>{p.loads ? `Đã cắt ${p.loads} gánh cỏ cho mùa đông này` : 'Chưa cắt gánh cỏ nào cho mùa đông tới'}</p>
      <p>{p.lost ? `Đã mất ${p.lost} con cừu vào tay sói${p.last ? `, gần nhất là ${p.last.name}, ${ago(p.last.ago)}` : ''}` : 'Chưa mất con cừu nào vào tay sói'}</p>
      {p.worried && <p>Đang lo cho đàn, đêm sẽ thức canh</p>}
      {p.driven > 0 && <p>Năm nay đã xua sói {p.driven} lần</p>}
      {p.culled > 0 && <p>Đã giết {p.culled} con sói</p>}
      {p.tame > 0 && <p>{p.tame} con thú hoang quanh đây đã quen người</p>}
      <div className="actions">
        <button aria-pressed={following} onClick={() => sim.setFollowing(!following)}>
          {following ? 'Đang dõi theo' : 'Dõi theo'}
        </button>
        <button onClick={() => sim.select(null)}>Đóng</button>
      </div>
    </section>
  );
}
