import { SHEPHERD_ID, SIZE, TILES } from './config';
import { Rng } from './rng';
import { State, type Animal, type Species, type World } from './types';

/**
 * Vật cản đặc: thân cây, hàng rào, vách lán, máng nước, đống cỏ khô, và chính các con vật khác.
 * Nước không nằm ở đây: nó chặn theo ô, xem shut() trong body.ts.
 */

/** Nửa thân dài và nửa thân ngang của con trưởng thành, khớp với model */
export const BODY: Record<Species, { long: number; wide: number }> = {
  rabbit: { long: 0.4, wide: 0.2 },
  fox: { long: 0.7, wide: 0.2 },
  deer: { long: 0.85, wide: 0.3 },
  wolf: { long: 0.85, wide: 0.27 },
  sheep: { long: 0.6, wide: 0.3 },
  dog: { long: 0.7, wide: 0.22 },
  frog: { long: 0.3, wide: 0.15 },
  heron: { long: 0.4, wide: 0.2 },
  buffalo: { long: 1, wide: 0.48 },
  goat: { long: 0.65, wide: 0.27 },
};

// ───────────── Cây ─────────────

/** Cây non thấp hơn mức này thì con vật bước qua được */
const TRUNK_FROM = 0.25;
/**
 * Gốc cây lệch tâm ô nhiều nhất chừng này. Hai cây cạnh nhau vì thế luôn cách nhau ít nhất 0,46 ô,
 * đủ để lách qua, nên rừng rậm mấy cũng không có chỗ kẹt.
 */
const SWAY = 0.27;

/** Chỗ mọc của cây trong từng ô; hình vẽ dùng chung bảng này để thân cây đứng đúng chỗ bị chặn. */
export function treeSpots(seed: number): Float32Array {
  const rng = new Rng(seed ^ 0x51e4);
  const spots = new Float32Array(TILES * 2);
  for (let i = 0; i < TILES; i++) {
    spots[i * 2] = (i % SIZE) + 0.5 + rng.range(-SWAY, SWAY);
    spots[i * 2 + 1] = Math.floor(i / SIZE) + 0.5 + rng.range(-SWAY, SWAY);
  }
  return spots;
}

/** Khoảng trống tới thân cây gần nhất; chỉ cần đúng khi dưới 0,2. */
function trunkGap(w: World, x: number, y: number): number {
  let gap = 9;
  const spot = w.terrain.treeSpot;
  const x0 = Math.floor(x - 0.5);
  const y0 = Math.floor(y - 0.5);
  for (let ty = y0; ty <= y0 + 1; ty++) {
    for (let tx = x0; tx <= x0 + 1; tx++) {
      if (tx < 0 || ty < 0 || tx >= SIZE || ty >= SIZE) continue;
      const i = ty * SIZE + tx;
      if (w.tree[i] < TRUNK_FROM) continue;
      const dx = spot[i * 2] - x;
      const dy = spot[i * 2 + 1] - y;
      const g = Math.sqrt(dx * dx + dy * dy) - 0.05 - w.tree[i] * 0.11;
      if (g < gap) gap = g;
    }
  }
  return Math.min(gap, houseGap(w, x, y));
}

/** Nhà người chăn cừu: coi như khối tròn cho con vật dễ lách; cửa cách tâm nhà chừng `door` */
export const HOUSE = { r: 1.95, door: 2.5 };
/** Xe nông trại đang đỗ; lúc đang chạy thì xe tự né, xem shepherd.ts */
export const VAN = { r: 0.8 };
function houseGap(w: World, x: number, y: number) {
  const s = w.shepherd;
  if (!s) {
    if (!w.settler) return 9;
    const dx = x - w.settler.house.x;
    const dy = y - w.settler.house.y;
    return dx > 5 || dx < -5 || dy > 5 || dy < -5 ? 9 : Math.sqrt(dx * dx + dy * dy) - HOUSE.r;
  }
  const house = Math.hypot(x - s.house.x, y - s.house.y) - HOUSE.r;
  return s.driving ? house : Math.min(house, Math.hypot(x - s.van.x, y - s.van.y) - VAN.r);
}

// ───────────── Lán ─────────────

/** Vòng rào: bán kính, hướng cổng và nửa bề rộng cổng (radian). Hình vẽ cũng dựng theo các số này. */
export const YARD = { rail: 3.4, panels: 14, gate: (4 / 14) * Math.PI * 2, open: (1 / 14) * Math.PI * 2 };
/** Các vật trong sân, tính từ tâm lán */
export const HAY = { x: -1.9, y: 0.6 };
/** Đống cỏ đầy vẫn phải chừa khe cho con cừu lọt qua giữa nó và rào */
const HAY_WIDE = 0.64;
export const TROUGH = { x: 1.9, y: 0.9 };
const BARN = { half: 1.16, back: -2.02, front: -0.4 };
/** Vách lán và máng: đoạn thẳng có bề dày */
const WALLS = [
  [-BARN.half, BARN.back, BARN.half, BARN.back, 0.06],
  [-BARN.half, BARN.back, -BARN.half, BARN.front, 0.08],
  [BARN.half, BARN.back, BARN.half, BARN.front, 0.08],
  [TROUGH.x, TROUGH.y - 0.42, TROUGH.x, TROUGH.y + 0.42, 0.25],
];

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const yardAt = (w: World) => ({ x: (w.flock!.fold % SIZE) + 0.5, y: Math.floor(w.flock!.fold / SIZE) + 0.5 });

/** Ở trong vòng rào? */
export function inYard(w: World, p: { x: number; y: number }, r = YARD.rail): boolean {
  if (!w.flock) return false;
  const c = yardAt(w);
  return Math.hypot(p.x - c.x, p.y - c.y) < r;
}

/** Khoảng trống tới đồ vật gần nhất của lán */
function foldGap(w: World, x: number, y: number): number {
  if (!w.flock) return 9;
  const { fold } = w.flock;
  const dx = x - (fold % SIZE) - 0.5;
  const dy = y - Math.floor(fold / SIZE) - 0.5;
  const r = Math.sqrt(dx * dx + dy * dy);
  if (r > YARD.rail + 1.5) return 9;
  const side = Math.abs(wrap(Math.atan2(dy, dx) - YARD.gate)) - YARD.open;
  // Ngang cổng thì chỉ còn hai cọc cổng là vướng.
  let gap = side > 0 ? Math.abs(r - YARD.rail) : Math.hypot(r - YARD.rail, side * r);
  gap -= 0.07;
  for (const [ax, ay, bx, by, thick] of WALLS) {
    const t = Math.min(1, Math.max(0, ((dx - ax) * (bx - ax) + (dy - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
    gap = Math.min(gap, Math.hypot(ax + (bx - ax) * t - dx, ay + (by - ay) * t - dy) - thick);
  }
  if (w.flock.hay > 0.02) gap = Math.min(gap, Math.hypot(dx - HAY.x, dy - HAY.y) - (0.35 + w.flock.hay * 0.65) * HAY_WIDE);
  return gap;
}

/** Chỗ này có đứng được không, tính cả bề ngang của con vật? */
export const roomAt = (w: World, x: number, y: number, wide: number) => foldGap(w, x, y) >= wide && trunkGap(w, x, y) >= 0.05;

/** Người đang lái xe thì to bằng cái xe */
const widthOf = (w: World, a: Animal) => (a.id === SHEPHERD_ID && w.shepherd?.driving ? 0.5 : BODY[a.species].wide);

/** Bước từ chỗ đang đứng tới (x, y) có đâm vào vật cản không? Đang lỡ đứng trong vật cản thì được bước ra. */
export function bumps(w: World, a: Animal, x: number, y: number): boolean {
  const wide = widthOf(w, a);
  const trunk = trunkGap(w, x, y);
  if (trunk < 0.05 && trunk <= trunkGap(w, a.x, a.y)) return true;
  if (!w.flock) return false;
  const fold = foldGap(w, x, y);
  return fold < wide && fold <= foldGap(w, a.x, a.y);
}

const inBarn = (x: number, y: number) => Math.abs(x) < BARN.half && y > BARN.back && y < BARN.front;
/** Góc khuất sau đống cỏ khô, kẹp giữa vách lán và rào */
const behindHay = (x: number, y: number) => x < -BARN.half && y < HAY.y + 0.6;

/**
 * Muốn tới (x, y) thì trước mắt phải đi về đâu: vào sân và ra sân đều phải qua cổng, đi ngang thì vòng quanh rào,
 * vào dưới mái thì qua cửa trước. Không vướng gì thì trả về chính đích đó.
 */
export function routeTo(w: World, a: { x: number; y: number }, x: number, y: number) {
  const direct = { x, y };
  if (!w.flock) return direct;
  const c = yardAt(w);
  const [ax, ay, bx, by] = [a.x - c.x, a.y - c.y, x - c.x, y - c.y];
  const from = Math.hypot(ax, ay);
  const to = Math.hypot(bx, by);
  const at = (r: number, angle: number) => ({ x: c.x + Math.cos(angle) * r, y: c.y + Math.sin(angle) * r });
  const angle = Math.atan2(ay, ax);
  const toGate = wrap(YARD.gate - angle);
  if (from < YARD.rail) {
    if (inBarn(ax, ay) !== inBarn(bx, by)) {
      const door = { x: c.x, y: c.y + BARN.front + 0.5 };
      if (inBarn(ax, ay)) return door;
      if (ay < BARN.front + 0.1 && Math.abs(ax) >= BARN.half) return { x: c.x + Math.sign(ax) * 1.6, y: door.y };
      return Math.abs(ax) > BARN.half - 0.35 || ay > BARN.front + 0.7 ? door : direct;
    }
    // Đống cỏ đầy thì chỉ còn khe sát rào: đi men theo rào.
    if (behindHay(ax, ay) !== (to < YARD.rail && behindHay(bx, by))) {
      const past = wrap((behindHay(ax, ay) ? YARD.gate : Math.PI) - angle);
      return at(3, angle + Math.sign(past) * Math.min(0.35, Math.abs(past)));
    }
    if (to < YARD.rail) {
      // Từ trước lán ra bên hông hay sau lán: vòng qua góc lán, không húc vào vách.
      const corner = ay >= BARN.front && Math.abs(ax) <= BARN.half && by < BARN.front;
      return corner ? { x: c.x + Math.sign(bx) * 1.6, y: c.y + BARN.front + 0.5 } : direct;
    }
    return Math.abs(toGate) < 0.35 && from > 2 ? at(4.6, YARD.gate) : at(2.6, YARD.gate);
  }
  const round = (turn: number) => at(Math.max(4.5, Math.min(from, 5.5)), angle + Math.sign(turn) * Math.min(0.6, Math.abs(turn)));
  if (to < YARD.rail) return Math.abs(toGate) < 0.3 ? at(2.6, YARD.gate) : from > 7 ? at(4.6, YARD.gate) : round(toGate);
  // Từ ngoài sang ngoài: chỉ phải vòng khi đường thẳng cắt qua sân.
  const len2 = (bx - ax) ** 2 + (by - ay) ** 2;
  const t = len2 ? -(ax * (bx - ax) + ay * (by - ay)) / len2 : 0;
  if (t <= 0 || t >= 1 || Math.hypot(ax + (bx - ax) * t, ay + (by - ay) * t) > YARD.rail + 0.5) return direct;
  return round(wrap(Math.atan2(by, bx) - angle));
}

/** Đường kẻ sẵn theo ô không biết có rào; nếu nó xuyên qua sân thì nhắm luôn ô ở phía bên kia. */
export function beyondYard(w: World, next: Int32Array, tile: number): number {
  if (!w.flock && !w.settler) return tile;
  for (let k = 0; k < 16; k++) {
    const at = { x: (tile % SIZE) + 0.5, y: Math.floor(tile / SIZE) + 0.5 };
    if (!inYard(w, at, YARD.rail + 0.5) && houseGap(w, at.x, at.y) > 0.5) break;
    if (next[tile] < 0 || next[tile] === tile) break;
    tile = next[tile];
  }
  return tile;
}

/** Mỗi con một chỗ nằm trong sân, không đè lên đồ đạc. */
export function restingSpot(w: World, id: number) {
  const c = yardAt(w);
  for (let k = id % 64; k < id % 64 + 40; k++) {
    const r = 2.75 * Math.sqrt(((k * 0.618) % 1) * 0.97 + 0.03);
    const spot = { x: c.x + Math.cos(k * 2.4) * r, y: c.y + Math.sin(k * 2.4) * r };
    // Chừa lối ra cổng.
    if (roomAt(w, spot.x, spot.y, 0.45) && Math.hypot(spot.x - c.x, spot.y - c.y - 2.7) > 0.7) return spot;
  }
  return c;
}

/** Chỗ đứng cạnh máng nước hoặc đống cỏ; đã đủ gần thì đứng luôn tại chỗ. */
export function besideYardThing(w: World, a: Animal, thing: { x: number; y: number }) {
  const c = yardAt(w);
  const far = Math.hypot(a.x - c.x - thing.x, a.y - c.y - thing.y);
  // Máng nước hay đông, con đứng hàng sau vươn cổ qua vẫn uống được.
  if (far < (thing === TROUGH ? 2 : 1.75)) return { x: a.x, y: a.y };
  // Đứng phía trong sân, mỗi con lệch một chút.
  return { x: c.x + thing.x - Math.sign(thing.x) * 1.15, y: c.y + thing.y + ((a.id % 5) - 2) * 0.25 };
}

// ───────────── Chọn hướng bước ─────────────

const SWERVES = [0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4, 1.8, -1.8, 2.3, -2.3, Math.PI];
/** Lệch quá mức này là quay lui */
const BACK = 1.5;

/** Hướng này có thoáng không, tính tới tận mõm con vật? squeeze: rừng rậm thì chỉ cần lọt người qua khe giữa hai gốc cây. */
function open(w: World, a: Animal, angle: number, reach: number, squeeze: number): boolean {
  const wide = widthOf(w, a);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  for (let s = Math.min(squeeze || 0.3, reach); ; s = Math.min(reach, s + 0.35)) {
    const x = a.x + cos * s;
    const y = a.y + sin * s;
    if (squeeze ? s <= squeeze && trunkGap(w, x, y) < 0.055 : trunkGap(w, x, y) < wide * 0.7) return false;
    // Mõm chỉ cần không chạm; thân thì phải lọt.
    if (w.flock && foldGap(w, x, y) < (s > 0.35 ? 0.06 : wide)) return false;
    if (s >= reach) return true;
  }
}

/** Lệch bao nhiêu so với hướng muốn đi để tránh vật cản phía trước, ưu tiên hướng đang quay mặt cho khỏi lắc lư. */
export function swerve(w: World, a: Animal, want: number, step: number, dist: number): number {
  const reach = Math.min(dist, step + BODY[a.species].long);
  if (open(w, a, want, reach, 0)) {
    a.veer -= Math.sign(a.veer);
    return 0;
  }
  let best = 0;
  let cost = Infinity;
  for (const squeeze of [0, step]) {
    for (const turn of [0, ...SWERVES]) {
      if (Math.abs(turn) > BACK && !squeeze) continue;
      const c = Math.abs(turn) + 0.2 * Math.abs(wrap(want + turn - a.heading)) + (turn * a.veer < 0 ? 1.6 : 0);
      if (c < cost && open(w, a, want + turn, reach, squeeze)) {
        cost = c;
        best = turn;
      }
    }
    if (cost < Infinity) break;
  }
  if (best) a.veer = Math.sign(best) * 15;
  return best;
}

// ───────────── Con vật với nhau ─────────────

const head = new Int32Array(TILES);
let link = new Int32Array(1024);
/** Mỗi tick nhích ra nhiều nhất chừng này */
const NUDGE = 0.03;
/** Được phép lấn vào nhau phần còn lại */
const SLACK = 0.88;

const apart = (a: Animal) => a.state === State.Hide || a.state === State.Mate || a.intent === 'fly' || (a.species === 'heron' && a.state === State.Flee);
/** Thân là hình bầu dục: nửa bề thân theo hướng (dx, dy) */
function girth(a: Animal, dx: number, dy: number) {
  const { long, wide } = BODY[a.species];
  const along = dx * Math.cos(a.heading) + dy * Math.sin(a.heading);
  const d2 = dx * dx + dy * dy;
  return Math.sqrt((long * long * 0.5 * along * along + wide * wide * (d2 - along * along)) / d2) * (a.age < 4 ? 0.6 : 1);
}

/** Hai con đè lên nhau thì nhích dần ra; con đang nằm ít nhúc nhích hơn con đang đi. */
export function spreadOut(w: World, shut: (a: Animal, x: number, y: number) => boolean) {
  const list = w.animals;
  if (link.length < list.length) link = new Int32Array(list.length * 2);
  head.fill(-1);
  const push = (a: Animal, dx: number, dy: number) => {
    const x = a.x + dx;
    const y = a.y + dy;
    if (x < 1 || y < 1 || x > SIZE - 1.01 || y > SIZE - 1.01 || shut(a, x, y) || bumps(w, a, x, y)) return;
    a.x = x;
    a.y = y;
    // Chỗ định ăn đã có con khác đứng thì ăn ngay bên cạnh, không chen qua chen lại.
    const left = (a.tx - x) ** 2 + (a.ty - y) ** 2;
    const here = a.state === State.Eat || (a.state === State.Drink && w.toWater.dist[Math.floor(y) * SIZE + Math.floor(x)] === 0);
    if (left < (here ? 2.2 : 0.3)) {
      a.tx = x;
      a.ty = y;
    }
  };
  for (let n = 0; n < list.length; n++) {
    const a = list[n];
    if (apart(a)) continue;
    const tx = Math.floor(a.x);
    const ty = Math.floor(a.y);
    const reach = BODY[a.species].long * 0.8;
    for (let y = Math.max(0, ty - 1); y <= Math.min(SIZE - 1, ty + 1); y++) {
      for (let x = Math.max(0, tx - 1); x <= Math.min(SIZE - 1, tx + 1); x++) {
        for (let m = head[y * SIZE + x]; m >= 0; m = link[m]) {
          const b = list[m];
          let dx = a.x - b.x;
          let dy = a.y - b.y;
          const d2 = dx * dx + dy * dy;
          const most = (reach + BODY[b.species].long * 0.8) * SLACK;
          if (d2 >= most * most) continue;
          const room = d2 < 0.0001 ? 0.3 : girth(a, dx, dy) + girth(b, dx, dy);
          // Chạm nhẹ thì thôi, để cả đàn đứng yên được chứ không xô nhau mãi.
          if (d2 >= (room * SLACK) ** 2) continue;
          // Thú săn phải chạm được vào con mồi.
          if ((a.state === State.Hunt && a.targetId === b.id) || (b.state === State.Hunt && b.targetId === a.id)) continue;
          let d = Math.sqrt(d2);
          if (d < 0.01) {
            // Trùng khít (vừa sinh ra): tách theo hướng riêng của từng con.
            dx = Math.cos(a.id * 2.4);
            dy = Math.sin(a.id * 2.4);
            d = 1;
          }
          const by = Math.min(NUDGE, (room * SLACK - Math.sqrt(d2)) * 0.25 + 0.004) / d;
          const still = (c: Animal) => c.state === State.Rest || c.state === State.Alert;
          const share = still(a) === still(b) ? 0.5 : still(a) ? 0.15 : 0.85;
          push(a, dx * by * share * 2, dy * by * share * 2);
          push(b, -dx * by * (1 - share) * 2, -dy * by * (1 - share) * 2);
        }
      }
    }
    const tile = ty * SIZE + tx;
    link[n] = head[tile];
    head[tile] = n;
  }
}
