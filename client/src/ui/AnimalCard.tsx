import { DAYS_PER_YEAR, FOOD, GENES, WARY, isRideable } from '../sim/config';
import { inDays, nameIn } from '../sim/calendar';
import { BIOMES, type Biome } from '../sim/biomes';
import { ALL_GENES, type Genes } from '../sim/genes';
import { State, type DeathCause, type Food, type Haunt, type Intent, type Reason, type Species } from '../sim/types';
import type { Life } from '../sim/lineage';
import { sim } from '../worker/client';
import type { AnimalDetail } from '../worker/protocol';
import { LifePanel, NameTag } from './LifePanel';

const DOING: Record<State, string> = {
  [State.Wander]: 'Đang đi loanh quanh',
  [State.Rest]: 'Đang nghỉ',
  [State.Eat]: 'Đang kiếm ăn',
  [State.Drink]: 'Đang tìm nước',
  [State.Flee]: 'Đang chạy trốn',
  [State.Hide]: 'Đang nấp trong hang',
  [State.Hunt]: 'Đang đuổi mồi',
  [State.Mate]: 'Đang tìm bạn đời',
  [State.Travel]: 'Đang chuyển vùng',
  [State.Stalk]: 'Đang rình mồi',
  [State.Alert]: 'Đứng im nghe ngóng',
  [State.Guard]: 'Đang chắn cho con non',
};
const PLANS: Record<Intent, string> = {
  encircle: 'Dẫn bầy áp sát con mồi',
  flank: 'Vòng sang bên để khép vòng vây',
  chase: 'Đang rượt sát con mồi',
  cutoff: 'Chạy đón đầu con mồi',
  follow: 'Đi theo con đầu đàn',
  scent: 'Lần theo mùi con mồi',
  dread: 'Bỏ đi khỏi nơi đồng loại từng bị săn',
  ambush: 'Nằm rình bên lối mòn, chờ mồi đi ngang',
  toambush: 'Tới chỗ nằm rình bên lối mòn',
  stalk: 'Thấp người rình tới gần',
  pounce: 'Bất ngờ lao ra vồ',
  wait: 'Nằm chờ ở miệng hang thỏ',
  avoid: 'Tránh xa sói',
  sentinel: 'Đứng gác cho đàn ăn',
  herdflee: 'Chạy trốn cùng đàn',
  guard: 'Chắn giữa sói và con non',
  mother: 'Bám theo hươu cái',
  freeze: 'Nằm im cho khó thấy',
  warn: 'Giậm chân báo động rồi chạy về hang',
  zigzag: 'Chạy zíc zắc để cắt đuôi',
  burrow: 'Trốn về hang',
  fire: 'Tránh lửa',
  shelter: 'Trú bão',
  waterhole: 'Tìm về bờ nước vì hạn hán',
  openwater: 'Uống ở chỗ nước chưa đóng băng',
  breakice: 'Phá lớp băng sát bờ để uống',
  snow: 'Ăn tuyết thay nước',
  ford: 'Tìm tới chỗ cạn để qua sông',
  wade: 'Lội qua sông',
  crossice: 'Băng qua mặt hồ đóng băng',
  thinice: 'Rời khỏi chỗ băng mỏng',
  warm: 'Giữ ấm trong hang',
  huddle: 'Nằm sát nhau cho ấm',
  bunch: 'Dồn cụm, nép về phía chó',
  home: 'Trở về lán',
  fold: 'Nghỉ trong lán',
  hay: 'Ăn cỏ khô trong lán',
  trough: 'Uống ở máng nước',
  bowl: 'Ăn uống ở lán',
  pasture: 'Theo đàn ra bãi cỏ',
  driven: 'Bị chó lùa về đàn',
  patrol: 'Đi vòng quanh canh đàn cừu',
  watch: 'Đứng canh đàn cừu',
  herd: 'Đi lùa con cừu lạc về đàn',
  intercept: 'Chạy ra chặn sói',
  bark: 'Giáp mặt, sủa đuổi sói',
  lure: 'Lộ mình để nhử chó đi chỗ khác',
  repelled: 'Vừa bị đuổi, chưa dám quay lại',
  shy: 'Tránh người',
  dive: 'Lặn trốn xuống nước',
  croak: 'Ngồi kêu gọi bạn',
  hibernate: 'Vùi mình trong bùn ngủ đông',
  fly: 'Đang bay tới chỗ khác',
  takeoff: 'Giật mình bay lên',
  roost: 'Đậu trên cây',
  stand: 'Đứng im rình ếch, cá',
  wadestalk: 'Lội từng bước tới gần con ếch',
  charge: 'Cúi sừng húc sói',
  ring: 'Đứng quay sừng ra ngoài che đàn',
  inside: 'Nép vào giữa đàn',
  wallow: 'Đầm mình trong bùn cho mát',
  towallow: 'Tìm chỗ bùn để đầm mình',
  rejoin: 'Đi tìm lại đàn',
  snowhole: 'Vùi mình trong tuyết để trốn',
  snowbed: 'Ngủ trong hố tuyết cho ấm',
  plunge: 'Nhảy bổ đầu xuống tuyết',
  scavenge: 'Ăn phần mồi sói bỏ lại',
  waitkill: 'Chờ sói đi khỏi con mồi',
  tocarrion: 'Lần theo mùi con mồi sói vừa hạ',
  tail: 'Bám theo bầy sói từ xa',
  perch: 'Đứng trên vách nhìn sói bên dưới',
  climb: 'Leo lên vách tránh sói',
  ledge: 'Nghỉ trên vách đá',
  backoff: 'Lùi lại lấy đà',
  butt: 'Lao vào húc đối thủ',
  yield: 'Húc thua, bỏ đi',
  won: 'Vừa húc thắng',
};
export const REASONS: Record<Reason, string> = {
  young: 'còn non',
  old: 'già',
  weak: 'yếu sức',
  lone: 'lạc đàn',
  snow: 'kẹt trong tuyết',
  cornered: 'sát mép nước',
  exposed: 'ở xa hang',
  distracted: 'đang mải ăn',
  near: 'ở gần nhất',
  ice: 'đang trượt trên băng',
  unguarded: 'không có chó ở gần',
  mud: 'đang lún trong bùn',
  offcliff: 'ở xa vách đá',
  stark: 'lộ màu lông',
  passing: 'đi ngang chỗ nằm rình',
};
export const EATING: Record<Food, string> = {
  grass: 'Đang gặm cỏ',
  sapling: 'Đang ăn cây non',
  fruit: 'Đang ăn quả rụng',
  bark: 'Đang gặm vỏ cây',
  mice: 'Đang vồ chuột dưới tuyết',
  hay: 'Đang ăn cỏ khô',
  bowl: 'Đang ăn ở lán',
  insects: 'Đang bắt côn trùng',
  frog: 'Đang nuốt con ếch',
  fish: 'Đang nuốt con cá',
  lichen: 'Đang gặm địa y trên đá',
  carrion: 'Đang ăn phần mồi sói bỏ lại',
};
const DIED: Record<DeathCause, string> = {
  hunger: 'Đã chết đói',
  thirst: 'Đã chết khát',
  hunted: 'Đã bị ăn thịt',
  age: 'Đã chết già',
  fire: 'Đã chết cháy',
  ice: 'Đã chết vì sụt băng',
  meteor: 'Đã chết vì sao băng',
  culled: 'Đã bị người chăn cừu giết',
};

export function age(days: number) {
  if (inDays(days) < 1) return 'mới sinh';
  if (days < DAYS_PER_YEAR) return `${Math.max(1, Math.floor(inDays(days)))} ngày tuổi`;
  return `${(days / DAYS_PER_YEAR).toFixed(1).replace('.', ',')} năm tuổi`;
}

export function Gauge({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  const v = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div className={(warn ?? (v < 25 && (label === 'Sức lực' || label === 'Nước'))) ? 'gauge low' : 'gauge'}>
      <span>{label}</span>
      <div role="meter" aria-label={label} aria-valuenow={v} aria-valuemin={0} aria-valuemax={100}>
        <i style={{ width: `${v}%` }} />
      </div>
      <span>{v}%</span>
    </div>
  );
}

const TRAITS: Record<keyof Genes, { label: string; more: string; less: string }> = {
  speed: { label: 'Chân', more: 'nhanh hơn', less: 'chậm hơn' },
  sight: { label: 'Mắt', more: 'tinh hơn', less: 'kém hơn' },
  coat: { label: 'Lông', more: 'dày hơn', less: 'mỏng hơn' },
};

/** "nhanh hơn 8%", so với mức thường của loài */
export function traitText(g: keyof Genes, value: number) {
  const off = Math.round((value - 1) * 100);
  return off === 0 ? 'như thường' : `${off > 0 ? TRAITS[g].more : TRAITS[g].less} ${Math.abs(off)}%`;
}
/** "+8", phần trăm so với mức thường của loài */
export function traitOff(value: number) {
  const off = Math.round((value - 1) * 100);
  return off > 0 ? `+${off}` : off < 0 ? `−${-off}` : '0';
}
export const traitName = (g: keyof Genes, species: Species) => (g === 'coat' && species === 'frog' ? 'Da' : TRAITS[g].label);

/** Ba gen so với mức thường của loài; vạch giữa là mức thường */
function GeneRows({ genes, species }: { genes: Genes; species: Species }) {
  return (
    <div className="genes" role="group" aria-label="Gen, so với mức thường của loài">
      {ALL_GENES.map((g) => {
        const off = Math.round((genes[g] - 1) * 100);
        const width = Math.min(50, (Math.abs(genes[g] - 1) / (GENES.max - 1)) * 50);
        return (
          <div key={g}>
            <span>{traitName(g, species)}</span>
            <div aria-hidden="true">
              <i style={{ width: `${width}%`, left: off < 0 ? `${50 - width}%` : '50%' }} />
            </div>
            <span>{traitText(g, genes[g])}</span>
          </div>
        );
      })}
    </div>
  );
}

export function doing(d: AnimalDetail) {
  if (d.died) return DIED[d.died];
  if (d.intent) return PLANS[d.intent];
  return d.state === State.Eat && d.food ? EATING[d.food] : DOING[d.state];
}

/** Kinh nghiệm nằm rình, đếm số lần bắt được mồi ở các chỗ còn nhớ */
function haunting(haunts: Haunt[]) {
  const kills = haunts.reduce((n, h) => n + h.kills, 0);
  return `Nhớ ${haunts.length} chỗ rình bên lối mòn${kills ? `, đã bắt được mồi ở đó ${kills} lần` : ''}`;
}

/** Thái độ của con vật với người chăn cừu */
const trusting = (t: number) => (t >= WARY.tame ? 'Đã quen người, để người tới gần' : t <= WARY.afraid ? 'Từng bị xua đuổi, rất sợ người' : t > 0.15 ? 'Đang quen dần với người' : 'Dè chừng người');

export function AnimalCard({ detail: d, biome, life, following }: { detail: AnimalDetail; biome: Biome; life: Life | null; following: boolean }) {
  const sex = d.adult ? (d.female ? 'cái' : 'đực') : 'non';
  return (
    <section className="animal" aria-label="Con vật đang chọn">
      {life && <NameTag key={life.id} life={life} />}
      <p>
        {nameIn(d.species, biome)} {sex}, {d.died ? `thọ ${age(d.age).replace(' tuổi', '')}` : age(d.age)}, {BIOMES[biome].zones[d.zone].toLowerCase()}
        {d.pregnant && !d.died && ', đang mang thai'}
      </p>
      <p className="doing">{doing(d)}</p>
      {!d.died && d.mired && <p>Đang ở chỗ bùn lầy, chân đi chậm lại</p>}
      {!d.died && d.target && (
        <p>
          Nhắm một con {nameIn(d.target.species, biome).toLowerCase()} {d.target.reasons.map((r) => REASONS[r]).join(', ')}
        </p>
      )}
      {!d.died && d.trust !== null && <p>{trusting(d.trust)}</p>}
      {!d.died && d.shunned.length > 0 && <p>Loài này đang tránh {d.shunned.length} nơi có con bị săn</p>}
      {d.haunts.length > 0 && <p>{haunting(d.haunts)}</p>}
      {!d.died && d.mates.length > 0 && (
        <p>
          {d.leads ? 'Đầu đàn' : 'Thành viên'} của bầy {d.mates.length + 1} con
        </p>
      )}
      {!d.died && (
        <>
          <Gauge label="Sức lực" value={d.energy} />
          <Gauge label="Nước" value={d.water} />
          {d.reserve > 0.01 && <Gauge label={d.species === 'fox' ? 'Mồi giấu' : 'Mỡ'} value={d.reserve / FOOD.maxReserve} />}
        </>
      )}
      {d.genes && <GeneRows genes={d.genes} species={d.species} />}
      <div className="actions">
        {!d.died && (
          <button aria-pressed={following} onClick={() => sim.setFollowing(!following)}>
            {following ? 'Đang dõi theo' : 'Dõi theo'}
          </button>
        )}
        {!d.died && isRideable(d.species) && (
          <button className="go" onClick={() => sim.ride(d.id)}>
            Nhập vai
          </button>
        )}
        {life && (
          <button aria-pressed={life.loved} onClick={() => sim.love(life.id, !life.loved)}>
            Yêu thích
          </button>
        )}
        <button onClick={() => sim.select(null)}>Đóng</button>
      </div>
      {life && <LifePanel life={life} />}
    </section>
  );
}
