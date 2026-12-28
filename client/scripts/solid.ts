/**
 * Đo xem vật cản có đặc thật không: node solid.js <số năm> <bản đồ> <seed>...
 * Đếm lần xuyên rào, lọt vào thân cây, đè lên nhau, và số lượt con vật đi mãi không nhích được.
 */
import type { Biome } from '../src/sim/biomes';
import { SIZE, DAYS_PER_YEAR, TICKS_PER_DAY, SPECIES } from '../src/sim/config';
import { BODY, YARD, bumps, inYard } from '../src/sim/obstacles';
import { State } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';

export function measure(seed: number, biome: Biome, years: number) {
  const w = createWorld(seed, biome);
  const out = { seen: 0, through: 0, gate: 0, trunk: 0, overlap: 0, stuck: 0, moving: 0 };
  const stuck = new Map<string, number>();
  const last = new Map<number, { x: number; y: number; inside: boolean; bad: boolean }>();
  const anchor = new Map<number, { x: number; y: number }>();
  const c = w.flock && { x: (w.flock.fold % SIZE) + 0.5, y: Math.floor(w.flock.fold / SIZE) + 0.5 };
  while (w.tick < years * DAYS_PER_YEAR * TICKS_PER_DAY) {
    step(w);
    for (const a of w.animals) {
      const was = last.get(a.id);
      const inside = inYard(w, a);
      if (was && was.inside !== inside) {
        const off = Math.atan2(a.y - c!.y, a.x - c!.x) - YARD.gate;
        if (Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) > YARD.open) out.through++;
        else out.gate++;
      }
      // Đứng yên mà vẫn "đâm" nghĩa là đang ở trong vật cản.
      const bad = a.state !== State.Hide && a.intent !== 'fly' && a.species !== 'heron' && bumps(w, a, a.x, a.y);
      if (bad) out.trunk++;
      last.set(a.id, { x: a.x, y: a.y, inside, bad });
      out.seen++;
    }
    if (w.tick % 50) continue;
    const near = w.animals.filter((a) => a.state !== State.Hide && a.state !== State.Mate && a.state !== State.Hunt && a.intent !== 'fly');
    for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) {
      const [a, b] = [near[i], near[j]];
      if (Math.abs(a.x - b.x) < 0.5 && Math.hypot(a.x - b.x, a.y - b.y) < (BODY[a.species].wide + BODY[b.species].wide) * 0.5 && a.age > 4 && b.age > 4) out.overlap++;
    }
    for (const a of w.animals) {
      const from = anchor.get(a.id);
      const still = a.state === State.Rest || a.state === State.Hide || a.state === State.Alert || Math.hypot(a.tx - a.x, a.ty - a.y) < 1.5;
      if (from && !still && a.age > 1) {
        out.moving++;
        if (Math.hypot(from.x - a.x, from.y - a.y) < SPECIES[a.species].walk * 2) {
          out.stuck++;
          const k = `${a.species}/${a.state}/${a.intent}/${inYard(w, a) ? 'sân' : 'ngoài'}`;
          stuck.set(k, (stuck.get(k) ?? 0) + 1);
        }
      }
      if (still) anchor.delete(a.id);
      else anchor.set(a.id, { x: a.x, y: a.y });
    }
  }
  return { ...out, where: [...stuck].sort((a, b) => b[1] - a[1]).slice(0, 5) };
}

declare const process: { argv: string[] };
const [years, biome, ...seeds] = process.argv.slice(2);
if (seeds.length) for (const s of seeds) console.log(biome, s, JSON.stringify(measure(Number(s), biome as Biome, Number(years))));
