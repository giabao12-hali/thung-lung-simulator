import type { Biome } from './biomes';
import { inDays, nameIn } from './calendar';
import type { WorldEvent } from './events';
import { CLEAR, type Cause, type Explanation, type Root } from './explain';
import type { DeathCause, Species } from './types';

/** Lời giải thích viết sẵn từ bằng chứng; mọi con số đều lấy thẳng từ `explain` */

export const DEATHS: Record<DeathCause, string> = { hunted: 'bị săn', hunger: 'đói', thirst: 'khát', age: 'già', fire: 'cháy', ice: 'sụt băng', meteor: 'sao băng', culled: 'bị người giết' };
/** Viết liền sau "vì" */
const DYING: Record<DeathCause, string> = { hunted: 'bị săn', hunger: 'chết đói', thirst: 'chết khát', age: 'già yếu', fire: 'chết cháy', ice: 'sụt băng', meteor: 'sao băng', culled: 'bị người giết' };

const vn = (v: number, digits = 0) => v.toLocaleString('vi', { maximumFractionDigits: digits });
const few = (v: number) => vn(v, v < 10 ? 1 : 0);
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const pc = (v: number) => `${vn(v * 100)}%`;

type Names = (s: Species) => string;
const namesIn = (biome: Biome): Names => (s) => nameIn(s, biome).toLowerCase();

const dying = (c: Pick<Cause, 'death' | 'by'>, name: Names) => (c.by ? `bị ${name(c.by)} săn` : DYING[c.death!]);

/** Nguyên nhân nói gọn, viết liền sau "vì" */
function brief(c: Pick<Cause, 'kind' | 'death' | 'by'>, name: Names): string {
  switch (c.kind) {
    case 'died':
      return dying(c, name);
    case 'fewBirths':
      return 'sinh ít đi';
    case 'births':
      return 'sinh nhiều hơn';
    case 'came':
      return 'có đàn từ nơi khác tới';
    case 'called':
      return 'bạn gọi đàn tới';
    case 'spared':
      return `ít con ${dying(c, name)} hơn`;
    case 'huntersUp':
      return `${name(c.by!)} đông lên`;
    case 'preyDown':
      return `${name(c.by!)} vơi đi`;
  }
}

/** Điều kiện sống nói gọn, viết liền sau "do" */
function rootBrief(r: Root, name: Names): string {
  const who = r.species ? name(r.species) : '';
  const text: Record<Root['kind'], string> = {
    drought: 'hạn hán',
    fire: 'cháy',
    cold: 'trời rét hơn mọi khi',
    mild: 'trời ấm hơn mọi khi',
    crowd: 'quá đông miệng ăn',
    grassLess: 'thiếu cỏ',
    grassMore: 'nhiều cỏ',
    preyLess: `thiếu ${who} để săn`,
    preyMore: `nhiều ${who} để săn`,
    huntersMore: `${who} đông lên`,
    huntersLess: `${who} ít đi`,
    winter: 'mùa đông',
  };
  return text[r.kind];
}

/** Một câu tóm tắt nguyên nhân lớn nhất */
export function headline(x: Explanation, biome: Biome): string {
  const name = namesIn(biome);
  const [c] = x.causes;
  // Lệch chút ít thì chỉ ghi trong phần chi tiết, không nêu thành lý do.
  const root = c.roots.find((r) => r.weight >= CLEAR);
  if (c.kind === 'preyDown' && c.top) return `Chủ yếu vì ${brief(c, name)}: ${brief(c.top, name)}${root ? `, do ${rootBrief(root, name)}` : ''}.`;
  if (c.kind === 'fewBirths' && c.top) return `Chủ yếu vì sinh ít đi${root ? ` do ${rootBrief(root, name)}` : ''}, không bù được số ${dying(c.top, name)}.`;
  return `Chủ yếu vì ${brief(c, name)}${root ? `, do ${rootBrief(root, name)}` : ''}.`;
}

/** Câu đầy đủ của một nguyên nhân, kèm số đếm */
export function tellCause(c: Cause, biome: Biome): string {
  const name = namesIn(biome);
  const usual = c.usual === null ? '' : `, thường lệ khoảng ${few(c.usual)}`;
  switch (c.kind) {
    case 'died':
      return `${cap(dying(c, name))}: ${c.count} con${usual}`;
    case 'spared':
      return `Ít con ${dying(c, name)}: ${c.count} con${usual}`;
    case 'fewBirths':
      return `Sinh ít: ${c.count} con${usual}`;
    case 'births':
      return `Sinh nhiều: ${c.count} con${usual}`;
    case 'came':
      return `Từ nơi khác tới: ${c.count} con`;
    case 'called':
      return `Bạn gọi tới: ${c.count} con`;
    case 'huntersUp':
      return `${cap(name(c.by!))} đông lên: trung bình ${few(c.count)} con, trước đó ${few(c.usual!)}`;
    case 'preyDown':
      return `${cap(name(c.by!))} vơi đi: trung bình ${few(c.count)} con, trước đó ${few(c.usual!)}${c.top ? `, chủ yếu vì ${brief(c.top, name)}` : ''}`;
  }
}

/** Câu đầy đủ của một điều kiện sống; `days` là độ dài khoảng đã tra */
export function tellRoot(r: Root, biome: Biome, days: number): string {
  const who = r.species ? cap(namesIn(biome)(r.species)) : '';
  const usual = (v: string) => `, cùng mùa lúc khác ${v}`;
  switch (r.kind) {
    case 'drought':
      return `Hạn hán ${vn(r.now * inDays(days), 1)} ngày trong ${vn(inDays(days), 1)} ngày${usual(`${vn(r.usual * inDays(days), 1)} ngày`)}`;
    case 'fire':
      return `Lửa thiêu ${pc(r.now)} diện tích bản đồ`;
    case 'cold':
      return `Rét hơn: trung bình ${vn(r.now)} °C${usual(`${vn(r.usual)} °C`)}`;
    case 'mild':
      return `Ấm hơn: trung bình ${vn(r.now)} °C${usual(`${vn(r.usual)} °C`)}`;
    case 'crowd':
      return `Quá đông miệng ăn: khoảng ${vn(r.now)} con${usual(vn(r.usual))}`;
    case 'grassLess':
    case 'grassMore':
      return `Cỏ ${r.kind === 'grassLess' ? 'ít' : 'nhiều'} hơn: phủ ${pc(r.now)} mặt đất${usual(pc(r.usual))}`;
    case 'preyLess':
    case 'huntersLess':
      return `${who} ít hơn: khoảng ${few(r.now)} con${usual(few(r.usual))}`;
    case 'preyMore':
    case 'huntersMore':
      return `${who} đông hơn: khoảng ${few(r.now)} con${usual(few(r.usual))}`;
    case 'winter':
      return `${vn(r.now)} trong ${vn(r.usual)} con chết đói vào mùa đông`;
  }
}

/** Nói thật khi sổ không có gì lạ để làm bằng chứng */
export function noRoot(c: Cause, biome: Biome): string | null {
  if (c.roots.length || c.usual === null || c.kind !== 'died') return null;
  if (c.death === 'hunger') return 'Sổ không cho thấy thời tiết hay thức ăn khác thường, nên chưa rõ vì sao';
  if (c.by && c.count > c.usual * 1.2) return `Số ${namesIn(biome)(c.by)} gần như thường lệ, nhưng mỗi con bắt được nhiều hơn`;
  return null;
}

export const NO_RECORD = 'Lúc đó sổ chưa ghi sinh và chết, nên không biết vì sao.';

export function basis(x: Explanation, e: WorldEvent): string {
  if (e.kind === 'imbalance') return 'So với ba năm trước đó.';
  if (e.kind === 'return') return 'Đếm từ sổ của ngày đó.';
  return x.compared ? 'Phần trăm là phần góp vào thay đổi. "Thường lệ" tính theo cùng mùa ở những lúc khác trong sổ.' : 'Chưa đủ khác thường lệ hoặc chưa có gì để so, nên phần trăm chỉ tính theo số con.';
}
