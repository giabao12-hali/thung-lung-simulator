/**
 * Chạy một bản đồ rồi xuất sổ và số con mỗi ngày, để chỉnh cách phát hiện sự kiện: node stats.js <seed> <bản đồ> [số năm] > file.json
 */
import type { Biome } from '../src/sim/biomes';
import { DAYS_PER_YEAR, TICKS_PER_DAY } from '../src/sim/config';
import { createWorld, step } from '../src/sim/world';

declare const process: { argv: string[] };
const [, , seed, biome, years] = process.argv;
const w = createWorld(Number(seed), biome as Biome);
while (w.tick < Number(years ?? 8) * DAYS_PER_YEAR * TICKS_PER_DAY) step(w);
console.log(JSON.stringify({ seed, biome, history: w.history, rows: w.books!.rows, chronicle: w.chronicle }));
