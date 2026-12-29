import { ICE, RIVER, SIZE, TICKS_PER_DAY, TILES } from './config';
import { arrived, distance, followField, setTarget, type Index } from './body';
import { climbedOut } from './lineage';
import { flowField, forNeighbours, tileAt } from './terrain';
import { State, type Animal, type DeathCause, type Terrain, type World } from './types';

export const onIce = (w: World, a: { x: number; y: number }) => w.terrain.water[tileAt(a.x, a.y)] === 1;
/** Lớp băng ở ô nước sát bờ gần nhất, 0 = mặt nước còn mở */
const shoreIce = (w: World, tile: number) => {
  let thin = 1;
  forNeighbours(tile, (j) => {
    if (w.terrain.water[j]) thin = Math.min(thin, w.ice[j]);
  });
  return thin;
};
/** Chỗ cạn nước chảy xiết nên không bao giờ đóng băng. */
export const drinkable = (w: World, tile: number) =>
  (w.terrain.river[tile] > 0 && !w.terrain.water[tile]) || (w.terrain.shoreDist[tile] === 0 && shoreIce(w, tile) < ICE.open);

/** Mạch nước ngầm ấm: vài chỗ ven bờ không bao giờ đóng băng, cách xa nhau. */
export function findSprings(terrain: Terrain, seed: number): number[] {
  const shore = terrain.land.filter((i) => terrain.shoreDist[i] === 0);
  const springs = [shore[Math.abs(seed * 7919) % shore.length]];
  const apart = (i: number, j: number) => Math.hypot((i % SIZE) - (j % SIZE), Math.floor(i / SIZE) - Math.floor(j / SIZE));
  while (springs.length < ICE.springs) {
    const gap = (i: number) => Math.min(...springs.map((s) => apart(i, s)));
    springs.push(shore.reduce((best, i) => (gap(i) > gap(best) ? i : best)));
  }
  return springs;
}

/** Băng dày lên từ bờ ra giữa hồ vì nước nông mau lạnh; trời ấm thì tan. */
export function updateIce(w: World) {
  const { temp } = w.weather;
  if (w.tick % ICE.every || (temp >= 0 && w.iceShare === 0)) return;
  const dt = ICE.every / TICKS_PER_DAY;
  const { water, river, offshore } = w.terrain;
  let frozen = 0;
  let wet = 0;
  for (let i = 0; i < TILES; i++) {
    if (!water[i]) continue;
    wet++;
    const rate = temp < 0 ? ((-temp * ICE.grow) / (1 + offshore[i] * ICE.deepSlower)) * (river[i] ? RIVER.freeze : 1) : -temp * ICE.melt;
    w.ice[i] = Math.min(1, Math.max(0, w.ice[i] + rate * dt));
  }
  for (const s of w.springs) forNeighbours(s, (j) => (w.ice[j] = 0));
  for (let i = 0; i < TILES; i++) {
    w.blocked[i] = water[i] && w.ice[i] < ICE.walk ? 1 : 0;
    if (water[i] && w.ice[i] > 0) frozen++;
  }
  w.iceShare = frozen / wet;
  const open = [...w.terrain.fords, ...w.terrain.land.filter((i) => drinkable(w, i))];
  if (w.iceShare) {
    const shore = w.terrain.land.filter((i) => w.terrain.shoreDist[i] === 0);
    w.toThinIce = flowField(w.blocked, shore.filter((i) => shoreIce(w, i) < ICE.breakable));
    w.offIce = flowField(w.blocked, [...shore, ...w.terrain.fords]).next;
  }
  w.toWater = w.iceShare ? flowField(w.blocked, open) : { next: w.terrain.toShore, dist: w.terrain.shoreDist };
}

/** Đi uống nước. Mùa đông: tới chỗ nước còn mở, thú lớn thì phá băng mỏng, không thì ăn tuyết. */
export function goDrink(w: World, a: Animal): boolean {
  if (!w.iceShare) return followField(w, a, State.Drink, w.terrain.toShore);
  const tile = tileAt(a.x, a.y);
  // Quá khát thì ăn tuyết ngay, không đi đâu nữa.
  if ((a.water < ICE.parched || a.intent === 'snow') && !drinkable(w, tile)) {
    setTarget(a, State.Drink, a.x, a.y, 'snow');
    return true;
  }
  const open = w.toWater.dist[tile];
  const thin = w.toThinIce.dist[tile];
  // Đã chọn phá băng thì theo tới cùng, không đổi ý giữa đường.
  const closer = a.intent === 'breakice' ? thin < open : thin + 6 < open;
  if (breaksIce(a) && thin <= ICE.worthWalk && closer) return followField(w, a, State.Drink, w.toThinIce.next, 'breakice');
  if (open <= ICE.worthWalk) return followField(w, a, State.Drink, w.toWater.next, 'openwater');
  setTarget(a, State.Drink, a.x, a.y, 'snow');
  return true;
}
const breaksIce = (a: Animal) => a.species === 'deer' || a.species === 'wolf' || a.species === 'buffalo';

/** Uống khi đã đứng đúng chỗ */
export function drink(w: World, a: Animal, tile: number) {
  if (a.intent === 'trough') a.water = Math.min(1, a.water + 0.03);
  else if (a.intent === 'snow') {
    // Tuyết phải tan trong bụng nên tốn sức.
    a.water = Math.min(1, a.water + ICE.snowWater);
    a.energy -= ICE.snowEnergy;
  } else if (drinkable(w, tile)) a.water = Math.min(1, a.water + 0.03);
  else if (a.intent === 'breakice') {
    // Gõ móng cho tới khi lớp băng sát bờ vỡ ra; hố này các con khác cũng dùng được.
    forNeighbours(tile, (j) => {
      if (w.terrain.water[j] && w.ice[j] < ICE.breakable) w.ice[j] = Math.max(0, w.ice[j] - ICE.breaking);
    });
  }
}

/** Đang trên băng thì đi cho hết rồi vào bờ, không la cà. Băng đã mỏng thì vào bờ gần nhất ngay. */
export function leaveIce(w: World, a: Animal): boolean {
  // Đang tới mạch nước thì cứ đi tiếp trên băng, miễn là băng còn dày.
  if (!onIce(w, a) || (a.state === State.Drink && w.ice[tileAt(a.x, a.y)] >= ICE.uneasy)) return false;
  const thin = w.ice[tileAt(a.x, a.y)] < ICE.uneasy;
  const still = a.state === State.Rest || a.state === State.Hide || a.state === State.Alert;
  if (!thin && !still && !arrived(a)) {
    if (!a.intent) a.intent = 'crossice';
    return true;
  }
  return followField(w, a, State.Travel, w.offIce, thin ? 'thinice' : 'crossice');
}

/** Băng mỏng nứt dưới chân con nặng, hoặc tan mất: gần bờ thì ngoi lên được, xa bờ thì chết. */
export function checkIce(w: World, a: Animal, dead: Map<number, DeathCause>) {
  const tile = tileAt(a.x, a.y);
  if (!w.terrain.water[tile]) return;
  // Diệc bay qua, ếch và trâu bơi được.
  if (a.species === 'heron' || a.species === 'frog' || (a.species === 'buffalo' && w.marsh?.shallow[tile])) return;
  const cracks = w.ice[tile] < ICE.uneasy && w.rng.chance(ICE.crack[a.species]);
  if (!w.blocked[tile] && !cracks) return;
  a.energy -= ICE.coldShock;
  let at = tile;
  for (let k = 0; k < ICE.swim && w.terrain.water[at]; k++) at = w.terrain.toLand[at];
  if (w.terrain.water[at] || a.energy <= 0) {
    dead.set(a.id, 'ice');
    return;
  }
  a.x = (at % SIZE) + 0.5;
  a.y = Math.floor(at / SIZE) + 0.5;
  climbedOut(w, a);
  setTarget(a, State.Rest, a.x, a.y);
}

/** Đêm lạnh: thỏ chui xuống hang, hươu và sói nằm sát vào nhau cho ấm. */
export function keepWarm(w: World, a: Animal, index: Index): boolean {
  if (w.weather.temp > ICE.huddleBelow) return false;
  if (a.species === 'rabbit') {
    const tile = tileAt(a.x, a.y);
    if (w.burrow[tile]) setTarget(a, State.Hide, a.x, a.y, 'warm');
    else return w.burrowDist[tile] <= 8 && followField(w, a, State.Travel, w.toBurrow, 'warm');
    return true;
  }
  if (a.species === 'fox') return false;
  const friend = index.nearest(a.species, a.x, a.y, 9, (b) => b !== a);
  if (!friend) return false;
  if (distance(a, friend) > 1.3) setTarget(a, State.Travel, friend.x, friend.y, 'huddle');
  else setTarget(a, State.Rest, a.x, a.y, 'huddle');
  return true;
}

/** Đóng băng cả hồ ngay cho bảng Debug, trừ các mạch nước ấm. */
export function freezeLake(w: World) {
  for (let i = 0; i < TILES; i++) if (w.terrain.water[i]) w.ice[i] = 1;
  for (const s of w.springs) forNeighbours(s, (j) => (w.ice[j] = 0));
  w.iceShare = 1;
}
