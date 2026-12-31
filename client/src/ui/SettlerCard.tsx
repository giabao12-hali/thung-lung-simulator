import { SPECIES_NAMES } from '../sim/calendar';
import type { Settler, SettlerTask } from '../sim/types';
import { sim } from '../worker/client';
import type { SettlerFrame } from '../worker/protocol';
import { Gauge } from './AnimalCard';
import { ago } from './ShepherdCard';

export const SETTLER_TASKS: Record<SettlerTask, string> = {
  sleep: 'Đang ngủ',
  indoors: 'Đang ở trong nhà',
  hide: 'Ở yên trong nhà vì thấy điềm lạ',
  home: 'Đi về nhà',
  shelter: 'Về trú mưa gió',
  fire: 'Tránh lửa',
  fell: 'Đi chặt cây già',
  plant: 'Trồng cây non ở khoảnh đã chặt',
  haul: 'Mang phần kiếm được về nhà',
  launch: 'Ra bến lấy thuyền',
  row: 'Chèo thuyền ra hồ',
  fish: 'Thả lưới',
  rowback: 'Chèo thuyền về bến',
  mend: 'Hồ đóng băng, ngồi nhà vá lưới',
  patrol: 'Đi tuần quanh núi',
  track: 'Lần theo dấu một con vật yếu',
  aid: 'Cho con vật kiệt sức ăn',
};

type Kind = Settler['kind'];
export const JOBS: Record<Kind, string> = { woodcutter: 'Tiều phu', fisher: 'Người đánh cá', ranger: 'Kiểm lâm' };
const WAYS: Record<Kind, string> = {
  woodcutter: 'Mỗi năm chặt cây già ở một khoảnh rừng cho cỏ mọc, rồi trồng cây non trở lại',
  fisher: 'Chèo thuyền tới khúc hồ nhiều cá; diệc và ếch thấy thuyền thì tránh ra chỗ khác',
  ranger: 'Ngày nào cũng đi tuần, theo dấu chân trên tuyết tìm con vật kiệt sức để cứu',
};
const DONE: Record<Kind, (n: number) => string> = {
  woodcutter: (n) => `chặt ${n} cây`,
  fisher: (n) => `ra hồ ${n} chuyến`,
  ranger: (n) => `cứu ${n} con vật`,
};

export function SettlerCard({ person: p, following }: { person: SettlerFrame; following: boolean }) {
  return (
    <section className="animal" aria-label="Người đang chọn">
      <h2>{p.name}</h2>
      <p>{JOBS[p.kind]}</p>
      <p className="doing">{SETTLER_TASKS[p.task]}</p>
      <p>{WAYS[p.kind]}</p>
      {p.kind !== 'ranger' && <Gauge label={p.kind === 'woodcutter' ? 'Kho củi' : 'Cá khô'} value={p.stock} warn={p.stock < 0.15} />}
      {p.kind === 'fisher' && <Gauge label="Cá ở chỗ hay đánh" value={p.fish} warn={p.fish < 0.4} />}
      <p>{p.total ? `Năm nay ${DONE[p.kind](p.count)}, từ trước tới nay ${DONE[p.kind](p.total)}` : 'Mới dọn tới, chưa làm được gì nhiều'}</p>
      {p.last && (
        <p>
          Gần nhất cứu {p.last.name} ({SPECIES_NAMES[p.last.species].toLowerCase()}), {ago(p.last.ago)}
        </p>
      )}
      {p.sign && (
        <p>
          Điềm gần nhất, {ago(p.sign.ago)}: {p.sign.text}
        </p>
      )}
      {p.taboo > 0 && <p>Đang kiêng {p.taboo} chỗ coi là thiêng</p>}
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
