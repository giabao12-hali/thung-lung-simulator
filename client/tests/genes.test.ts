import { describe, expect, it } from 'vitest';
import { DAYS_PER_YEAR, GENES, TICKS_PER_DAY } from '../src/sim/config';
import { ALL_GENES, chill, founder, inherit, logGenes, runOf, swelter, tellGenes, upkeep, visionOf, type Genes } from '../src/sim/genes';
import { pack, unpack } from '../src/sim/save';
import { createWorld, step } from '../src/sim/world';

const plain: Genes = { speed: 1, sight: 1, coat: 1 };
const mean = (list: number[]) => list.reduce((n, v) => n + v, 0) / list.length;

describe('di truyền', () => {
  it('con non ở quanh mức trung bình của cha mẹ, có con lệch lên có con lệch xuống', () => {
    const w = createWorld(3);
    const [mother, father] = [{ speed: 1.2, sight: 0.9, coat: 1 }, { speed: 1, sight: 0.8, coat: 1.1 }];
    const young = Array.from({ length: 600 }, (_, k) => inherit(w, 5000 + k, mother, father));
    for (const g of ALL_GENES) {
      const middle = (mother[g] + father[g]) / 2;
      expect(mean(young.map((y) => y[g])), g).toBeCloseTo(middle, 1);
      expect(young.some((y) => y[g] > middle + 0.05) && young.some((y) => y[g] < middle - 0.05), g).toBe(true);
    }
  });

  it('qua trăm đời ghép ngẫu nhiên vẫn còn khác nhau, và không vượt giới hạn', () => {
    const w = createWorld(3);
    let id = 10_000;
    let herd = Array.from({ length: 200 }, () => founder(w, id++));
    for (let n = 0; n < 100; n++) herd = herd.map((g, k) => inherit(w, id++, g, herd[(k * 7 + n) % herd.length]));
    for (const g of ALL_GENES) {
      const all = herd.map((h) => h[g]);
      const middle = mean(all);
      expect(Math.sqrt(mean(all.map((v) => (v - middle) ** 2))), g).toBeGreaterThan(0.05);
      expect(Math.min(...all)).toBeGreaterThanOrEqual(GENES.min);
      expect(Math.max(...all)).toBeLessThanOrEqual(GENES.max);
    }
  });

  it('gen nào cũng có lợi và có giá', () => {
    const fast = { ...plain, speed: 1.2 };
    const keen = { ...plain, sight: 1.2 };
    const furry = { ...plain, coat: 1.15 };
    const a = { ...createWorld(3).animals[0] };
    expect(runOf({ ...a, genes: fast })).toBeGreaterThan(runOf({ ...a, genes: plain }));
    expect(visionOf({ ...a, genes: keen })).toBeGreaterThan(visionOf({ ...a, genes: plain }));
    expect(upkeep(fast)).toBeGreaterThan(upkeep(plain));
    expect(upkeep(keen)).toBeGreaterThan(upkeep(plain));
    expect(chill(furry)).toBeLessThan(chill(plain));
    expect(swelter(furry, 30)).toBeGreaterThan(swelter(plain, 30));
    expect(swelter(furry, 5)).toBe(1);
  });

  it('cha chết trước ngày sinh thì con vẫn mang gen của cha', () => {
    const w = createWorld(3);
    const mother = w.animals.find((a) => a.species === 'deer')!;
    mother.genes = { ...plain, speed: 0.8 };
    Object.assign(mother, { female: true, age: 20, energy: 1, water: 1, pregnant: 1 / TICKS_PER_DAY, mate: 999_999, sire: { ...plain, speed: 1.3 } });
    const before = w.nextId;
    step(w);
    const young = w.animals.filter((a) => a.id >= before && a.species === 'deer');
    expect(young.length).toBeGreaterThan(0);
    for (const y of young) expect(Math.abs(y.genes.speed - 1.05)).toBeLessThan(GENES.mutation * 3.5);
    expect(mother.sire).toBeNull();
    expect(w.kin.get(young[0].id)!.genes).toEqual(young[0].genes);
  });

  it('bản lưu từ trước khi có gen vẫn mở được, và lần nào mở cũng ra gen như nhau', () => {
    const w = createWorld(3);
    const open = () => {
      const old = structuredClone(pack(w));
      for (const a of old.animals as Partial<(typeof old.animals)[number]>[]) {
        delete a.genes;
        delete a.sire;
      }
      return unpack(old);
    };
    const [one, two] = [open(), open()];
    expect(one.animals.map((a) => a.genes)).toEqual(two.animals.map((a) => a.genes));
    for (let k = 0; k < 50; k++) step(one);
    expect(one.animals.every((a) => a.energy > 0 && Number.isFinite(a.energy))).toBe(true);
  });

  it('sổ gen ghi vài ngày một lần, đúng trung bình, và không đổi diễn biến', () => {
    const w = createWorld(3, 'snow');
    expect(w.evolution).toHaveLength(1);
    while (w.tick < GENES.logEvery * 2 * TICKS_PER_DAY) step(w);
    expect(w.evolution.map((e) => e.day)).toEqual([0, GENES.logEvery, GENES.logEvery * 2]);
    const goats = w.animals.filter((a) => a.species === 'goat');
    expect(w.evolution.at(-1)!.means.goat!.coat).toBeCloseTo(mean(goats.map((a) => a.genes.coat)), 2);
    const state = w.rng.state;
    logGenes(w, 0);
    tellGenes(w, DAYS_PER_YEAR);
    expect(w.rng.state).toBe(state);
  });

  it('biên niên sử kể khi cả loài đã đổi hẳn, mỗi gen một mốc riêng, và không kể lại', () => {
    const w = createWorld(3, 'snow');
    const deer = w.animals.filter((a) => a.species === 'deer');
    const told = () => w.chronicle.filter((e) => e.kind === 'evolution').map((e) => e.text);
    tellGenes(w, DAYS_PER_YEAR);
    expect(told()).toEqual([]);
    for (const a of deer) a.genes = { ...a.genes, coat: a.genes.coat * 1.15, speed: a.genes.speed * 1.1 };
    tellGenes(w, DAYS_PER_YEAR * 2);
    expect(told()).toEqual(['Hươu ở núi tuyết giờ lông dày hơn 15% so với 2 năm trước.']);
    // Gen đổi ít hơn vẫn được kể ở năm sau, tính từ mốc cũ của nó.
    tellGenes(w, DAYS_PER_YEAR * 3);
    expect(told().slice(1)).toEqual(['Hươu ở núi tuyết giờ chạy nhanh hơn 10% so với 3 năm trước.']);
    tellGenes(w, DAYS_PER_YEAR * 4);
    expect(told()).toHaveLength(2);
  });

  it('bản lưu cũ chưa có sổ gen thì bắt đầu ghi từ ngày mở lại', () => {
    const w = createWorld(3);
    while (w.tick < 4 * TICKS_PER_DAY) step(w);
    const old: Partial<ReturnType<typeof pack>> = structuredClone(pack(w));
    delete old.evolution;
    delete old.told;
    const open = unpack(old as ReturnType<typeof pack>);
    expect(open.evolution.map((e) => e.day)).toEqual([4]);
    expect(open.told.rabbit!.coat.day).toBe(4);
  });
});
