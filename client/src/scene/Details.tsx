import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { Biome } from '../sim/biomes';
import { SIZE } from '../sim/config';
import { treeSpots, YARD } from '../sim/obstacles';
import { Rng } from '../sim/rng';
import { sim, type WorldInfo } from '../worker/client';
import { SHADOW_LAYER, shared } from './atmosphere';
import packed from './details.bin?url';
import { groundY, riverY, tileY } from './ground';
import masks from './leaves.png';
import { detailFragment, detailVertex } from './shaders';

/** Cùng tên với các món trong scripts/details.py */
const DETAILS = ['rock1', 'rock2', 'rock3', 'stone1', 'stone2', 'bush', 'bloom', 'fern', 'poppy', 'lupin', 'mushroom', 'reed'] as const;
type Detail = (typeof DETAILS)[number];

interface Kind {
  /** Hiện từ lúc nào tới lúc nào trong năm; 0 = đầu xuân, 4 = hết đông */
  season: [number, number];
  /** Cần cỏ dày chừng nào thì mới mọc; bị gặm trụi thì mất */
  grass: number;
  /** Mọc dưới gốc cây: chỉ có khi ô đó có cây lớn. Còn lại thì nhường chỗ khi có cây mọc lên. */
  shade?: boolean;
  /** Đong đưa theo gió */
  sway: number;
  /** Nhìn từ xa hơn mức này thì thôi vẽ */
  reach: number;
  shadow?: boolean;
}
const ALWAYS: [number, number] = [-9, 99];
const ROCK: Kind = { season: ALWAYS, grass: 0, sway: 0, reach: 999, shadow: true };
const STONE: Kind = { season: ALWAYS, grass: 0, sway: 0, reach: 95 };
const BUSH: Kind = { season: ALWAYS, grass: 0, sway: 0.5, reach: 999, shadow: true };
const KINDS: Record<Detail, Kind> = {
  rock1: ROCK,
  rock2: ROCK,
  rock3: ROCK,
  stone1: STONE,
  stone2: STONE,
  bush: BUSH,
  bloom: BUSH,
  fern: { season: [0.2, 2.8], grass: 0, shade: true, sway: 0.6, reach: 75 },
  poppy: { season: [0.35, 1.9], grass: 0.22, sway: 1, reach: 999 },
  lupin: { season: [0.15, 1.5], grass: 0.22, sway: 1, reach: 999 },
  mushroom: { season: [1.85, 2.95], grass: 0, shade: true, sway: 0, reach: 60 },
  reed: { season: ALWAYS, grass: 0, sway: 1, reach: 999 },
};

/** Bao nhiêu món trên mỗi bản đồ; hoa tính theo khóm */
const AMOUNT: Record<Biome, { boulders: number; stones: number; bushes: number; ferns: number; poppies: number; lupins: number; mushrooms: number; reeds: number }> = {
  forest: { boulders: 70, stones: 420, bushes: 130, ferns: 260, poppies: 45, lupins: 40, mushrooms: 220, reeds: 260 },
  steppe: { boulders: 25, stones: 260, bushes: 90, ferns: 0, poppies: 110, lupins: 60, mushrooms: 30, reeds: 160 },
  marsh: { boulders: 12, stones: 60, bushes: 110, ferns: 320, poppies: 0, lupins: 35, mushrooms: 260, reeds: 1100 },
  snow: { boulders: 90, stones: 620, bushes: 40, ferns: 60, poppies: 0, lupins: 70, mushrooms: 90, reeds: 0 },
};

type Places = Record<Detail, number[]>;

/** Chọn chỗ đặt. Mỗi món gồm x, y, z, cỡ, rồi tâm ô (để đọc cỏ, cây, lửa), hướng quay và một số ngẫu nhiên. */
function scatter(world: WorldInfo): Places {
  const rng = new Rng(world.seed ^ 0x2d17);
  const places = Object.fromEntries(DETAILS.map((d) => [d, [] as number[]])) as Places;
  const amount = AMOUNT[world.biome];
  const spots = treeSpots(world.seed);
  const dry = new Uint8Array(SIZE * SIZE);
  for (const i of world.land) if (!world.river[i]) dry[i] = 1;
  const near = (i: number, wanted: (j: number) => boolean) => {
    const x = i % SIZE;
    const y = Math.floor(i / SIZE);
    for (let ty = Math.max(0, y - 1); ty <= Math.min(SIZE - 1, y + 1); ty++) for (let tx = Math.max(0, x - 1); tx <= Math.min(SIZE - 1, x + 1); tx++) if (wanted(ty * SIZE + tx)) return true;
    return false;
  };
  const inFold = (x: number, z: number) => world.fold !== null && Math.hypot(x - (world.fold % SIZE) - 0.5, z - Math.floor(world.fold / SIZE) - 0.5) < YARD.rail + 0.8 || (!!world.house && Math.hypot(x - world.house.x, z - world.house.y) < 3) || (!!world.settler && Math.hypot(x - world.settler.house.x, z - world.settler.house.y) < 3);
  const put = (kind: Detail, x: number, z: number, size: number, sink = 0.03) => {
    if (x < 0.5 || z < 0.5 || x > SIZE - 0.5 || z > SIZE - 0.5 || inFold(x, z)) return;
    places[kind].push(x, groundY(world, x, z) - sink, z, size, (Math.floor(x) + 0.5) / SIZE, (Math.floor(z) + 0.5) / SIZE, rng.range(0, Math.PI * 2), rng.next());
  };
  const isDry = (x: number, z: number) => x > 0 && z > 0 && x < SIZE && z < SIZE && dry[Math.floor(z) * SIZE + Math.floor(x)] === 1;
  const within = (i: number, spread = 1) => [(i % SIZE) + 0.5 + (rng.next() - 0.5) * spread, Math.floor(i / SIZE) + 0.5 + (rng.next() - 0.5) * spread] as const;
  const some = (from: number[], n: number, each: (i: number) => void) => {
    if (from.length) for (let k = 0; k < n; k++) each(from[Math.floor(rng.next() * from.length)]);
  };

  const inland = [...world.land].filter((i) => dry[i]);
  const banks = inland.filter((i) => near(i, (j) => !dry[j]));
  const y = (i: number) => tileY(world, i % SIZE, Math.floor(i / SIZE));
  const low = inland.filter((i) => y(i) < 7);
  const slopes = inland.filter((i) => y(i) > 6);

  // Đá tảng chỉ nằm dưới nước: lòng sông và mép hồ, trừ chỗ cạn, vì trên cạn con vật sẽ đi xuyên qua.
  const riverbed: number[] = [];
  const shallows: number[] = [];
  for (let i = 0; i < SIZE * SIZE; i++) {
    if (near(i, (j) => world.river[j] === 2)) continue;
    if (world.river[i] === 1) riverbed.push(i);
    // Đầm lầy thì trâu và ếch lội được mép nước, nên bỏ qua.
    else if (world.biome !== 'marsh' && !dry[i] && !world.river[i] && y(i) < -0.1 && y(i) > -1.4 && near(i, (j) => dry[j] === 1)) shallows.push(i);
  }
  const rocks = ['rock1', 'rock2', 'rock3'] as const;
  const boulder = (i: number) => {
    const [x, z] = within(i, 0.3);
    const top = world.river[i] ? riverY(world, x, z) : 0;
    const size = rng.range(0.34, 0.62);
    // Nhô khỏi mặt nước khoảng một nửa.
    const sink = groundY(world, x, z) - (top - size * rng.range(0.3, 0.55));
    put(rocks[Math.floor(rng.next() * 3)], x, z, size, Math.max(0.05, sink));
  };
  some(riverbed, Math.round(amount.boulders * 0.5), boulder);
  some(shallows, Math.round(amount.boulders * 0.5), boulder);

  // Đá cuội thấp hơn cổ chân, bước qua được.
  const stone = (i: number) => {
    const [cx, cz] = within(i);
    for (let k = rng.int(1, 3); k > 0; k--) {
      const [x, z] = [cx + rng.range(-0.5, 0.5), cz + rng.range(-0.5, 0.5)];
      if (isDry(x, z)) put(rng.chance(0.6) ? 'stone1' : 'stone2', x, z, rng.range(0.45, 1.25));
    }
  };
  some(banks, Math.round(amount.stones * 0.3), stone);
  some(slopes, Math.round(amount.stones * 0.25), stone);

  some(low, amount.bushes, (i) => {
    const [x, z] = within(i, 0.6);
    put(rng.chance(world.biome === 'snow' ? 0 : 0.4) ? 'bloom' : 'bush', x, z, rng.range(0.6, 1.05), 0);
  });

  // Dương xỉ và nấm mọc quanh gốc cây: rải sẵn ở mọi ô, chỗ nào có cây thì mới hiện.
  const byTrunk = (kind: Detail, share: number, from: number, to: number) => {
    for (const i of low) {
      if (!rng.chance(share)) continue;
      const a = rng.range(0, Math.PI * 2);
      const r = rng.range(0.32, 0.5);
      put(kind, spots[i * 2] + Math.cos(a) * r, spots[i * 2 + 1] + Math.sin(a) * r, rng.range(from, to));
    }
  };
  byTrunk('fern', amount.ferns / 700, 0.6, 1.05);
  byTrunk('mushroom', amount.mushrooms / 700, 0.7, 1.35);

  const patch = (kind: Detail) => (i: number) => {
    const [cx, cz] = within(i);
    for (let k = rng.int(5, 14); k > 0; k--) {
      const a = rng.range(0, Math.PI * 2);
      const r = 2.4 * Math.sqrt(rng.next());
      const [x, z] = [cx + Math.cos(a) * r, cz + Math.sin(a) * r];
      if (isDry(x, z)) put(kind, x, z, rng.range(0.75, 1.15));
    }
  };
  some(low, amount.poppies, patch('poppy'));
  some(low, amount.lupins, patch('lupin'));

  // Lau sậy mọc thành dải ở mép nước lặng.
  const wetland = banks.filter((i) => y(i) < 1.2 && !near(i, (j) => world.river[j] > 0));
  some(wetland, Math.round(amount.reeds / 6), (i) => {
    const [cx, cz] = within(i);
    for (let k = 0; k < 6; k++) {
      const [x, z] = [cx + rng.range(-0.8, 0.8), cz + rng.range(-0.8, 0.8)];
      const ground = x > 0 && z > 0 && x < SIZE && z < SIZE ? groundY(world, x, z) : 9;
      if (ground > -0.45 && ground < 0.35) put('reed', x, z, rng.range(0.65, 1.1));
    }
  });
  return places;
}

interface Entry {
  vertices: number;
  indices: number;
  position: number;
  normal: number;
  colour: number;
  look: number;
  index: number;
}
type Shapes = Record<Detail, { geometry: THREE.BufferGeometry; material: THREE.ShaderMaterial }>;

function unpack(file: ArrayBuffer, leaves: THREE.Texture): Shapes {
  const head = new DataView(file).getUint32(0, true);
  const entries = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, head))) as Record<Detail, Entry>;
  const base = 4 + head;
  return Object.fromEntries(
    DETAILS.map((name) => {
      const e = entries[name];
      const kind = KINDS[name];
      const geometry = new THREE.BufferGeometry()
        .setIndex(new THREE.BufferAttribute(new Uint16Array(file, base + e.index, e.indices), 1))
        .setAttribute('position', new THREE.BufferAttribute(new Float32Array(file, base + e.position, e.vertices * 3), 3))
        .setAttribute('normal', new THREE.BufferAttribute(new Int8Array(file, base + e.normal, e.vertices * 4), 4, true))
        .setAttribute('aColour', new THREE.BufferAttribute(new Uint8Array(file, base + e.colour, e.vertices * 4), 4, true))
        .setAttribute('aLook', new THREE.BufferAttribute(new Uint8Array(file, base + e.look, e.vertices * 4), 4, true));
      const material = new THREE.ShaderMaterial({
        uniforms: {
          ...shared,
          uLeaves: { value: leaves },
          uBloom: { value: new THREE.Vector2(...kind.season) },
          uNeedsGrass: { value: kind.grass },
          uInShade: { value: kind.shade ? 1 : 0 },
          uFree: { value: name.startsWith('rock') || name === 'reed' ? 1 : 0 },
          uSway: { value: kind.sway },
        },
        vertexShader: detailVertex,
        fragmentShader: detailFragment,
        side: THREE.DoubleSide,
      });
      return [name, { geometry, material }];
    }),
  ) as Shapes;
}

let loading: Promise<Shapes> | null = null;
function loadShapes() {
  loading ??= Promise.all([fetch(packed).then((r) => r.arrayBuffer()), new THREE.TextureLoader().loadAsync(masks)]).then(([file, leaves]) => {
    leaves.flipY = false;
    leaves.wrapS = leaves.wrapT = THREE.RepeatWrapping;
    return unpack(file, leaves);
  });
  return loading;
}

/** Dương xỉ và nấm rải sẵn ở mọi ô, nhưng chỉ gửi đi vẽ những chỗ đang có cây. */
function keepShaded({ geometry, all, data }: { geometry: THREE.InstancedBufferGeometry; all: Float32Array; data: THREE.InstancedInterleavedBuffer }, fields: Uint8Array) {
  let n = 0;
  for (let k = 0; k < all.length; k += 8) {
    const tile = Math.floor(all[k + 5] * SIZE) * SIZE + Math.floor(all[k + 4] * SIZE);
    if (fields[tile * 4 + 1] > 70) data.array.set(all.subarray(k, k + 8), 8 * n++);
  }
  data.needsUpdate = true;
  geometry.instanceCount = n;
}

/** Đá, bụi, hoa, nấm, lau sậy. Chỉ là hình vẽ: không cản đường và không ảnh hưởng tới mô phỏng. */
export function Details({ world }: { world: WorldInfo }) {
  const [shapes, setShapes] = useState<Shapes | null>(null);
  useEffect(() => {
    let here = true;
    loadShapes().then((s) => here && setShapes(s), (e) => console.error('Không tải được đá và hoa', e));
    return () => void (here = false);
  }, []);
  const places = useMemo(() => scatter(world), [world]);
  const items = useMemo(() => {
    if (!shapes) return [];
    return DETAILS.filter((d) => places[d].length).map((name) => {
      const g = new THREE.InstancedBufferGeometry();
      const { geometry, material } = shapes[name];
      g.index = geometry.index;
      for (const [k, a] of Object.entries(geometry.attributes)) g.setAttribute(k, a);
      const all = new Float32Array(places[name]);
      const data = new THREE.InstancedInterleavedBuffer(all.slice(), 8);
      g.setAttribute('aPlace', new THREE.InterleavedBufferAttribute(data, 4, 0));
      g.setAttribute('aTile', new THREE.InterleavedBufferAttribute(data, 4, 4));
      g.instanceCount = places[name].length / 8;
      return { name, geometry: g, material, all, data };
    });
  }, [shapes, places]);
  useEffect(
    () => () => {
      for (const i of items) i.geometry.dispose();
    },
    [items],
  );
  const group = useRef<THREE.Group>(null);
  const seen = useRef({ version: -1, items });
  useFrame(({ camera, controls }) => {
    const { fields, fieldsVersion } = sim.live;
    if (fields && (seen.current.version !== fieldsVersion || seen.current.items !== items)) {
      seen.current = { version: fieldsVersion, items };
      for (const i of items) if (KINDS[i.name].shade) keepShaded(i, fields);
    }
    const target = (controls as unknown as { target: THREE.Vector3 } | null)?.target;
    const away = target ? camera.position.distanceTo(target) : 0;
    group.current?.children.forEach((m, k) => {
      const kind = KINDS[items[k].name];
      const [from, to] = kind.season;
      const year = shared.uYear.value;
      m.visible = away < kind.reach && year > from - 0.2 && year < to + 0.2;
    });
  });
  return (
    <group ref={group}>
      {items.map((i) => (
        <mesh key={i.name} ref={(m) => void (KINDS[i.name].shadow && m?.layers.enable(SHADOW_LAYER))} geometry={i.geometry} material={i.material} frustumCulled={false} />
      ))}
    </group>
  );
}
