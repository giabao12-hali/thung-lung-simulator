import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Biome } from '../sim/biomes';
import { SIZE } from '../sim/config';
import { treeSpots } from '../sim/obstacles';
import { Rng } from '../sim/rng';
import { sim, type WorldInfo } from '../worker/client';
import { SHADOW_LAYER, shared } from './atmosphere';
import { groundY, riverY, tileY } from './ground';
import { grassFragment, grassVertex, treeFragment, treeVertex } from './shaders';

const BLADES = 70_000;
/** Cao hơn mức này thì cây lá rộng nhường chỗ cho cây lá kim */
const CONIFER_LINE: Record<Biome, number> = { forest: 5.5, steppe: 8, marsh: 99, snow: -99 };
const size = { uSize: { value: SIZE } };

const grassMaterial = new THREE.ShaderMaterial({
  uniforms: { ...shared, ...size },
  vertexShader: grassVertex,
  fragmentShader: grassFragment,
  side: THREE.DoubleSide,
});
const treeMaterial = (evergreen: number) =>
  new THREE.ShaderMaterial({
    uniforms: { ...shared, uEvergreen: { value: evergreen } },
    vertexShader: treeVertex,
    fragmentShader: treeFragment,
  });
const broadleafMaterial = treeMaterial(0);
const coniferMaterial = treeMaterial(1);

function part(geometry: THREE.BufferGeometry, leaf: number, y: number, x = 0, z = 0) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.translate(x, y, z);
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  g.setAttribute(
    'aLeaf',
    new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(leaf), 1),
  );
  return g;
}

const broadleaf = mergeGeometries([
  part(new THREE.CylinderGeometry(0.07, 0.12, 1.3, 5, 1, true), 0, 0.55),
  part(new THREE.IcosahedronGeometry(0.62, 1), 1, 1.45),
  part(new THREE.IcosahedronGeometry(0.42, 0), 1, 1.2, 0.42, 0.15),
  part(new THREE.IcosahedronGeometry(0.4, 0), 1, 1.75, -0.25, -0.22),
]);
const conifer = mergeGeometries([
  part(new THREE.CylinderGeometry(0.06, 0.1, 0.7, 5, 1, true), 0, 0.25),
  part(new THREE.ConeGeometry(0.62, 1.0, 7), 1, 0.95),
  part(new THREE.ConeGeometry(0.48, 0.9, 7), 1, 1.5),
  part(new THREE.ConeGeometry(0.32, 0.8, 7), 1, 2.05),
]);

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
  aTile: number[];
  aRandom: number[];
}

const newSlots = (): TreeSlots => ({ tiles: [], aOffset: [], aTile: [], aRandom: [] });

/**
 * Mỗi ô đất có sẵn vị trí và dáng cho một cây, nhưng chỉ những cây đang sống
 * mới được đưa lên GPU. Kích thước do shader đọc tuổi cây từ texture.
 */
function showLivingTrees(g: THREE.InstancedBufferGeometry, slots: TreeSlots, fields: Uint8Array) {
  const { aOffset, aTile, aRandom } = g.attributes as Record<string, THREE.InstancedBufferAttribute>;
  let n = 0;
  slots.tiles.forEach((tile, k) => {
    if (fields[tile * 4 + 1] < 7) return;
    for (let c = 0; c < 3; c++) aOffset.array[n * 3 + c] = slots.aOffset[k * 3 + c];
    for (let c = 0; c < 3; c++) aRandom.array[n * 3 + c] = slots.aRandom[k * 3 + c];
    for (let c = 0; c < 2; c++) aTile.array[n * 2 + c] = slots.aTile[k * 2 + c];
    n++;
  });
  g.instanceCount = n;
  aOffset.needsUpdate = aTile.needsUpdate = aRandom.needsUpdate = true;
}

function plant(world: WorldInfo) {
  const rng = new Rng(world.seed ^ 0x77ee);
  const three = () => [rng.next(), rng.next(), rng.next()];
  const spots = treeSpots(world.seed);
  const low = newSlots();
  const high = newSlots();
  for (const i of world.land) {
    const tx = i % SIZE;
    const ty = Math.floor(i / SIZE);
    const x = spots[i * 2];
    const z = spots[i * 2 + 1];
    const group = tileY(world, tx, ty) + rng.range(-1.5, 1.5) > CONIFER_LINE[world.biome] ? high : low;
    group.tiles.push(i);
    group.aOffset.push(x, groundY(world, x, z) - 0.05, z);
    group.aTile.push((tx + 0.5) / SIZE, (ty + 0.5) / SIZE);
    group.aRandom.push(...three());
  }
  const trees = (base: THREE.BufferGeometry, d: TreeSlots) =>
    instanced(base, { aOffset: [d.aOffset, 3], aTile: [d.aTile, 2], aRandom: [d.aRandom, 3] });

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
    low,
    high,
    broadleaves: trees(broadleaf, low),
    conifers: trees(conifer, high),
    grass: instanced(blade(), { aOffset: [aOffset, 3], aRandom: [aRandom, 3] }),
  };
}

export function Plants({ world }: { world: WorldInfo }) {
  const g = useMemo(() => plant(world), [world]);
  const shown = useRef({ g: null as typeof g | null, version: -1 });
  useFrame(() => {
    const { fields, fieldsVersion } = sim.live;
    if (!fields || (shown.current.g === g && shown.current.version === fieldsVersion)) return;
    shown.current = { g, version: fieldsVersion };
    showLivingTrees(g.broadleaves, g.low, fields);
    showLivingTrees(g.conifers, g.high, fields);
  });
  useEffect(
    () => () => {
      for (const x of [g.grass, g.broadleaves, g.conifers]) x.dispose();
    },
    [g],
  );
  return (
    <>
      <mesh geometry={g.grass} material={grassMaterial} frustumCulled={false} />
      <mesh ref={(m) => void m?.layers.enable(SHADOW_LAYER)} geometry={g.broadleaves} material={broadleafMaterial} frustumCulled={false} />
      <mesh ref={(m) => void m?.layers.enable(SHADOW_LAYER)} geometry={g.conifers} material={coniferMaterial} frustumCulled={false} />
    </>
  );
}
