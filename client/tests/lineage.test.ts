import { describe, expect, it } from 'vitest';
import { DAYS_PER_YEAR, TICKS_PER_DAY } from '../src/sim/config';
import { lifeStory, lovedOnes, nameOf, rename, setLoved } from '../src/sim/lineage';
import type { World } from '../src/sim/types';
import { step } from '../src/sim/world';
import { worldAt } from './worlds';

const YEAR = DAYS_PER_YEAR * TICKS_PER_DAY;
const run = (w: World, ticks: number) => {
  for (let k = 0; k < ticks; k++) step(w);
};

describe('gia phả', () => {
  it('con nào cũng có hồ sơ, cha mẹ và con cái khớp nhau', () => {
    const w = worldAt(7, YEAR);
    const living = new Set(w.animals.map((a) => a.id));
    let born = 0;
    for (const a of w.animals) expect(w.kin.get(a.id)).toMatchObject({ died: null, female: a.female, species: a.species });
    for (const k of w.kin.values()) {
      expect(k.died === null).toBe(living.has(k.id));
      if (k.origin !== 'born') continue;
      const mother = w.kin.get(k.mother);
      const father = w.kin.get(k.father);
      // Cha mẹ của con đang sống không bao giờ bị quên.
      if (k.died === null) expect(mother && father).toBeTruthy();
      if (!mother || !father) continue;
      born++;
      expect([mother.female, father.female]).toEqual([true, false]);
      expect([mother.species, father.species]).toEqual([k.species, k.species]);
      expect(mother.children).toContain(k.id);
      expect(father.children).toContain(k.id);
      expect(k.generation).toBe(Math.max(mother.generation, father.generation) + 1);
      expect(k.born).toBeGreaterThan(mother.born);
    }
    expect(born).toBeGreaterThan(50);
  }, 30_000);

  it('anh em cùng lứa không trùng tên, tiểu sử kết thúc bằng cái chết', () => {
    const w = worldAt(7, YEAR);
    for (const k of w.kin.values()) {
      const life = lifeStory(w, k.id)!;
      const names = [life.name, ...life.siblings.map((s) => s.name)];
      expect(new Set(names).size).toBe(names.length);
      if (k.died !== null) expect(life.events[0].kind).toBe('death');
    }
  }, 30_000);

  it('không có hai con đang sống nào trùng tên', () => {
    const w = worldAt(7, YEAR);
    const names = w.animals.map((a) => nameOf(w.kin.get(a.id)!));
    expect(new Set(names).size).toBe(names.length);
  }, 30_000);

  it('quên bớt con đã chết từ lâu nhưng giữ con được đặt tên', () => {
    const w = worldAt(7, YEAR);
    const old = [...w.kin.values()].find((k) => k.died !== null && k.species === 'rabbit')!;
    rename(w, old.id, 'Bông');
    run(w, 2 * YEAR);
    expect(nameOf(w.kin.get(old.id)!)).toBe('Bông');
    expect(w.kin.size).toBeLessThan(w.nextId * 0.75);
  }, 30_000);

  it('đặt tên, bỏ tên, yêu thích và báo tin', () => {
    const w = worldAt(42, 0);
    const [first] = w.animals;
    const before = nameOf(w.kin.get(first.id)!);
    run(w, TICKS_PER_DAY);
    expect(w.news).toHaveLength(0);
    rename(w, first.id, '  Bông Gòn  ');
    expect(lovedOnes(w)).toMatchObject([{ id: first.id, name: 'Bông Gòn' }]);
    rename(w, first.id, ' ');
    expect(nameOf(w.kin.get(first.id)!)).toBe(before);
    for (const a of w.animals) setLoved(w, a.id, true);
    run(w, TICKS_PER_DAY);
    expect(w.news.length).toBeGreaterThan(0);
    for (const n of w.news) expect(n.text).toContain(nameOf(w.kin.get(n.id)!));
  });

  it('chỉ ghi chép: yêu thích hay đặt tên không làm đổi diễn biến', () => {
    const plain = worldAt(42, 0);
    const loved = worldAt(42, 0);
    for (const a of loved.animals) rename(loved, a.id, `Con ${a.id}`);
    run(plain, 5 * TICKS_PER_DAY);
    run(loved, 5 * TICKS_PER_DAY);
    expect(loved.rng.state).toBe(plain.rng.state);
    expect(loved.animals.map((a) => [a.id, a.x, a.y])).toEqual(plain.animals.map((a) => [a.id, a.x, a.y]));
  }, 30_000);
});
