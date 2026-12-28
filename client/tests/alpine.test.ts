import { describe, expect, it } from 'vitest';
import { buried, camouflage, digIn, leap, onCliff, snowAt } from '../src/sim/alpine';
import { Index, footing } from '../src/sim/body';
import { coatOf, dayOf, nameIn, seasonOf } from '../src/sim/calendar';
import { DAYS_PER_YEAR, SIZE, TICKS_PER_DAY } from '../src/sim/config';
import { countActivity, forceActivity, ticksUntil } from '../src/sim/debug';
import { judgeGoat } from '../src/sim/hunters';
import { pack, unpack, type SavedWorld } from '../src/sim/save';
import { tileAt } from '../src/sim/terrain';
import { State, type Animal, type Intent, type World } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';

const of = (w: World, species: Animal['species']) => w.animals.filter((a) => a.species === species);
const put = (a: Animal, tile: number) => Object.assign(a, { x: (tile % SIZE) + 0.5, y: Math.floor(tile / SIZE) + 0.5 });

describe('núi tuyết', () => {
  it('chỉ núi tuyết có vách đá và dê núi, hạt giống nào dê cũng đứng trên đất', () => {
    for (const b of ['forest', 'steppe', 'marsh'] as const) {
      const w = createWorld(7, b);
      expect(w.alpine).toBeNull();
      expect(of(w, 'goat')).toHaveLength(0);
    }
    for (const seed of [1, 7, 42, 99, 2024, 31337]) {
      const w = createWorld(seed, 'snow');
      expect(of(w, 'goat')).toHaveLength(16);
      for (const a of w.animals) expect(w.blocked[tileAt(a.x, a.y)]).toBe(0);
      const share = w.terrain.land.filter((i) => w.alpine!.cliff[i] >= 0.5).length / w.terrain.land.length;
      expect(share).toBeGreaterThan(0.08);
      expect(share).toBeLessThan(0.2);
    }
    expect(nameIn('rabbit', 'snow')).toBe('Thỏ tuyết');
    expect(nameIn('rabbit', 'forest')).toBe('Thỏ');
  });

  it('trên vách sói chậm hẳn, dê thì không; sói chê con dê đang đứng trên vách', () => {
    const w = createWorld(7, 'snow');
    const steep = w.terrain.land.reduce((a, b) => (w.alpine!.cliff[b] > w.alpine!.cliff[a] ? b : a));
    const [goat, wolf] = [of(w, 'goat')[0], of(w, 'wolf')[0]];
    expect(footing(w, put(goat, steep))).toBeGreaterThan(0.93);
    expect(footing(w, put(wolf, steep))).toBeLessThan(0.55);
    const index = new Index();
    index.rebuild(w.animals);
    const up = judgeGoat(w, goat, index, 5).score;
    const low = w.terrain.land.reduce((a, b) => (w.alpine!.toCliff.dist[b] > w.alpine!.toCliff.dist[a] && w.alpine!.toCliff.dist[b] < 9999 ? b : a));
    put(goat, low);
    index.rebuild(w.animals);
    const down = judgeGoat(w, goat, index, 5);
    expect(down.score).toBeGreaterThan(up + 0.8);
    expect(down.reasons).toContain('offcliff');
  });

  it('lông nâu mùa hè, trắng mùa đông, hợp nền thì khó thấy', () => {
    for (let id = 1; id < 60; id++) {
      expect(coatOf(id, 9)).toBe(0);
      expect(coatOf(id, 21)).toBe(1);
      expect(coatOf(id, 21 + DAYS_PER_YEAR * 5)).toBe(1);
    }
    const w = createWorld(7, 'snow', 21 * TICKS_PER_DAY);
    const hare = of(w, 'rabbit')[0];
    expect(snowAt(w, tileAt(hare.x, hare.y))).toBe(1);
    expect(camouflage(w, hare)).toBeLessThan(0.75);
    // Trời ấm bất chợt không làm lông đổi theo: cuối thu lông đã trắng mà đất chưa phủ hết tuyết.
    const early = createWorld(7, 'snow', 17.4 * TICKS_PER_DAY);
    const low = early.terrain.land.find((i) => snowAt(early, i) < 0.5)!;
    expect(camouflage(early, put(of(early, 'rabbit')[0], low))).toBeGreaterThan(0.95);
  });

  it('thỏ chỉ vùi mình được khi tuyết dày', () => {
    const summer = createWorld(7, 'snow', 9 * TICKS_PER_DAY);
    const winter = createWorld(7, 'snow', 21 * TICKS_PER_DAY);
    const meadow = summer.terrain.land.find((i) => snowAt(summer, i) === 0)!;
    expect(digIn(summer, put(of(summer, 'rabbit')[0], meadow), 'snowhole')).toBe(false);
    const hare = put(of(winter, 'rabbit')[0], meadow);
    expect(digIn(winter, hare, 'snowhole')).toBe(true);
    expect(hare.state).toBe(State.Hide);
    expect(buried(hare)).toBe(true);
  });

  it('một năm ở ba thế giới: đủ các tập tính, không loài nào mất', () => {
    // Một thế giới có năm sói chẳng tới gần vách, nên gộp cả ba lại.
    const seen = new Set<Intent>();
    let perched = 0;
    let goats = 0;
    let leaping = false;
    for (const seed of [1, 7, 42]) {
      const w = createWorld(seed, 'snow');
      while (w.tick < DAYS_PER_YEAR * TICKS_PER_DAY) {
        step(w);
        if (w.tick % 5) continue;
        for (const a of w.animals) {
          if (a.intent) seen.add(a.intent);
          if (a.species === 'fox') leaping ||= leap(w, a) > 0;
          if (a.species !== 'goat') continue;
          goats++;
          if (onCliff(w, a)) perched++;
        }
      }
      for (const s of ['rabbit', 'fox', 'deer', 'wolf', 'goat'] as const) expect(of(w, s).length, `${seed} ${s}`).toBeGreaterThan(0);
    }
    for (const i of ['perch', 'climb', 'ledge', 'butt', 'backoff', 'yield', 'snowhole', 'snowbed', 'plunge', 'tocarrion', 'scavenge', 'tail'] as const) expect(seen, i).toContain(i);
    expect(leaping).toBe(true);
    expect(perched / goats).toBeGreaterThan(0.25);
  }, 90_000);

  it('Debug tạo được cảnh săn dê, dê húc nhau và cáo nhảy bổ xuống tuyết', () => {
    const w = createWorld(7, 'snow', 20 * TICKS_PER_DAY);
    expect(seasonOf(dayOf(w.tick))).toBe(3);
    const fox = forceActivity(w, 'plunge');
    expect(fox).not.toBeNull();
    let jumped = false;
    for (let k = 0; k < 250 && !jumped; k++) {
      step(w);
      jumped = w.animals.find((a) => a.id === fox)?.intent === 'plunge';
    }
    expect(jumped).toBe(true);

    const buck = forceActivity(w, 'duel');
    expect(buck).not.toBeNull();
    expect(countActivity(w, 'duel')).toBe(2);
    expect(forceActivity(w, 'goatBirth')).not.toBeNull();
    expect(forceActivity(w, 'goatHunt')).not.toBeNull();
    expect(countActivity(w, 'goatHunt')).toBe(1);
    expect(ticksUntil(w, 0)).toBeGreaterThan(0);
  });

  it('thế giới lưu từ trước được thêm dê và vách đá; lưu rồi mở lại chạy y hệt', () => {
    const w = createWorld(7, 'snow');
    for (let k = 0; k < 300; k++) step(w);
    const copy = unpack(structuredClone(pack(w)));
    for (let k = 0; k < 300; k++) {
      step(w);
      step(copy);
    }
    expect(copy.animals).toEqual(w.animals);

    const old = structuredClone(pack(w)) as Partial<SavedWorld> & SavedWorld;
    delete (old as Partial<SavedWorld>).alpine;
    old.animals = old.animals.filter((a) => a.species !== 'goat');
    for (const s of old.history) delete (s.counts as Partial<typeof s.counts>).goat;
    delete (old.deaths as Partial<typeof old.deaths>).goat;
    const up = unpack(old);
    expect(up.alpine).not.toBeNull();
    expect(of(up, 'goat')).toHaveLength(16);
    expect(up.history[0].counts.goat).toBe(0);
    for (let k = 0; k < TICKS_PER_DAY; k++) step(up);
  });
});
