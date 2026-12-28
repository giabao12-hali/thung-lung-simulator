import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { Biome } from '../sim/biomes';
import { SIZE } from '../sim/config';
import { treeSpots } from '../sim/obstacles';
import { Rng } from '../sim/rng';
import { sim, type WorldInfo } from '../worker/client';
import { SHADOW_LAYER, shared } from './atmosphere';
import { groundY, riverY, tileY } from './ground';
import { grassFragment, grassVertex } from './shaders';
import { treeAt, useTrees, type Tree, type TreeModel } from './trees';

const BLADES = 70_000;
/** Cao hơn mức này thì cây lá rộng nhường chỗ cho cây lá kim */
const CONIFER_LINE: Record<Biome, number> = { forest: 5.5, steppe: 8, marsh: 99, snow: -99 };
const size = { uSize: { value: SIZE } };

const grassMaterial = new THREE.ShaderMaterial({
  uniforms: { ...shared, ...size, uBroad: { value: 1 } },
  vertexShader: grassVertex,
  fragmentShader: grassFragment,
  side: THREE.DoubleSide,
});
/** Cây xa hơn mức này thì vẽ bản ít chi tiết */
const FAR = 34;
const HALF = SIZE / 2;

function instanced(base: THREE.BufferGeometry, attributes: Record<string, [number[], number]>) {
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  for (const [name, a] of Object.entries(base.attributes)) g.setAttribute(name, a);
  for (const [name, [data, n]] of Object.entries(attributes)) {
    g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(data), n));
  }
  g.instanceCount = attributes.aOffset[0].length / 3;
  return g;
}

function blade() {
  const g = new THREE.BufferGeometry();
  g.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([-0.055, 0, 0, 0.055, 0, 0, -0.035, 0.6, 0, 0.035, 0.6, 0, 0, 1, 0], 3),
  );
  g.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4]);
  return g;
}

interface TreeSlots {
  /** Ô của từng cây tiềm năng, cùng thứ tự với các mảng bên dưới */
  tiles: number[];
  aOffset: number[];
  aRandom: number[];
  /** Khoảng cách tới camera, tính lại mỗi lần sắp thứ tự vẽ */
  away: number[];
}

/** Một dáng cây với bản gần và bản xa, mỗi bản là một lượt vẽ chung cho mọi cây cùng dáng. */
function grove(model: TreeModel, slots: TreeSlots) {
  const copy = (base: THREE.BufferGeometry) => {
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    for (const [name, a] of Object.entries(base.attributes)) g.setAttribute(name, a);
    const room = slots.tiles.length;
    for (const [name, n] of [['aOffset', 3], ['aState', 2], ['aRandom', 3]] as const) {
      g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(room * n), n).setUsage(THREE.DynamicDrawUsage));
    }
    g.instanceCount = 0;
    return g;
  };
  return { slots, near: copy(model.geometry), far: copy(model.far), model };
}
type Grove = ReturnType<typeof grove>;

/**
 * Mỗi ô đất có sẵn vị trí và dáng cho một cây, nhưng chỉ những cây đang sống
 * mới được đưa lên GPU. Kích thước do shader đọc tuổi cây từ texture.
 */
function showLivingTrees({ slots, near, far }: Grove, fields: Uint8Array, scars: Uint8Array, eye: THREE.Vector3) {
  const count = [0, 0];
  const into = [near, far].map((g) => g.attributes as Record<string, THREE.InstancedBufferAttribute>);
  const away = slots.away;
  const alive: number[] = [];
  slots.tiles.forEach((tile, k) => {
    if (fields[tile * 4 + 1] < 7) return;
    away[k] = Math.hypot(slots.aOffset[k * 3] - HALF - eye.x, slots.aOffset[k * 3 + 1] - eye.y, slots.aOffset[k * 3 + 2] - HALF - eye.z);
    alive.push(k);
  });
  // Vẽ cây gần trước, để lá bị che phía sau khỏi phải tô màu.
  alive.sort((a, b) => away[a] - away[b]);
  for (const k of alive) {
    const which = away[k] > FAR ? 1 : 0;
    const { aOffset, aState, aRandom } = into[which];
    const n = count[which]++;
    for (let c = 0; c < 3; c++) aOffset.array[n * 3 + c] = slots.aOffset[k * 3 + c];
    for (let c = 0; c < 3; c++) aRandom.array[n * 3 + c] = slots.aRandom[k * 3 + c];
    aState.array[n * 2] = fields[slots.tiles[k] * 4 + 1] / 255;
    aState.array[n * 2 + 1] = scars[slots.tiles[k] * 4] / 255;
  }
  [near, far].forEach((g, w) => {
    g.instanceCount = count[w];
    for (const a of [into[w].aOffset, into[w].aState, into[w].aRandom]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, count[w] * a.itemSize);
      if (count[w]) a.needsUpdate = true;
    }
  });
}

function plant(world: WorldInfo) {
  const rng = new Rng(world.seed ^ 0x77ee);
  const three = () => [rng.next(), rng.next(), rng.next()];
  const spots = treeSpots(world.seed);
  const kinds = new Map<Tree, TreeSlots>();
  for (const i of world.land) {
    const tx = i % SIZE;
    const ty = Math.floor(i / SIZE);
    const x = spots[i * 2];
    const z = spots[i * 2 + 1];
    const high = tileY(world, tx, ty) + rng.range(-1.5, 1.5) > CONIFER_LINE[world.biome];
    const tree = treeAt(world.biome, high, rng.next(), rng.next());
    let group = kinds.get(tree);
    if (!group) kinds.set(tree, (group = { tiles: [], aOffset: [], aRandom: [], away: [] }));
    group.tiles.push(i);
    group.aOffset.push(x, groundY(world, x, z) - 0.05, z);
    group.aRandom.push(...three());
  }
  const aOffset: number[] = [];
  const aRandom: number[] = [];
  for (let k = 0; k < BLADES; k++) {
    const i = rng.pick(world.land as unknown as number[]);
    const x = (i % SIZE) + rng.next();
    const z = Math.floor(i / SIZE) + rng.next();
    const y = groundY(world, x, z);
    if (y < 0.25 || y < riverY(world, x, z) + 0.05) continue;
    aOffset.push(x, y - 0.02, z);
    aRandom.push(...three());
  }
  return {
    kinds,
    grass: instanced(blade(), { aOffset: [aOffset, 3], aRandom: [aRandom, 3] }),
  };
}

export function Plants({ world }: { world: WorldInfo }) {
  const { kinds, grass } = useMemo(() => plant(world), [world]);
  const models = useTrees();
  const groves = useMemo(() => (models ? [...kinds].map(([tree, slots]) => grove(models[tree], slots)) : []), [kinds, models]);
  const shown = useRef({ groves: [] as Grove[], version: -1, eye: new THREE.Vector3() });
  useFrame(({ camera, controls }) => {
    // Nhìn toàn cảnh thì mỗi ngọn cỏ nhỏ hơn một điểm ảnh: vẽ một nửa số ngọn, mỗi ngọn to bản hơn.
    const target = (controls as unknown as { target: THREE.Vector3 } | null)?.target;
    const thin = target ? THREE.MathUtils.smoothstep(camera.position.distanceTo(target), 55, 95) : 0;
    grass.instanceCount = Math.round(grass.attributes.aOffset.count * (1 - thin * 0.5));
    grassMaterial.uniforms.uBroad.value = 1 + thin * 0.8;
    const { fields, scars, fieldsVersion } = sim.live;
    const last = shown.current;
    if (!fields || !scars || (last.groves === groves && last.version === fieldsVersion && last.eye.distanceTo(camera.position) < 2)) return;
    last.groves = groves;
    last.version = fieldsVersion;
    last.eye.copy(camera.position);
    for (const g of groves) showLivingTrees(g, fields, scars, camera.position);
  });
  useEffect(() => () => grass.dispose(), [grass]);
  useEffect(
    () => () => {
      for (const g of groves) for (const x of [g.near, g.far]) x.dispose();
    },
    [groves],
  );
  return (
    <>
      <mesh geometry={grass} material={grassMaterial} frustumCulled={false} />
      {groves.map((g, k) => (
        <group key={k}>
          <mesh ref={(m) => void m?.layers.enable(SHADOW_LAYER)} geometry={g.near} material={g.model.material} frustumCulled={false} />
          <mesh ref={(m) => void m?.layers.enable(SHADOW_LAYER)} geometry={g.far} material={g.model.farMaterial} frustumCulled={false} />
        </group>
      ))}
    </>
  );
}
