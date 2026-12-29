import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ALL_BIOMES, BIOMES, type Biome } from '../sim/biomes';
import { SIZE, TICKS_PER_DAY } from '../sim/config';
import { ALL_SPECIES, type Species } from '../sim/types';
import { MENU_WIDTH, narrow, sim } from '../worker/client';
import type { LandPulse, LandShape } from '../worker/protocol';
import { seasonLook, shared } from './atmosphere';
import { tileY } from './ground';
import { gridGeometry, skirtGeometry } from './Terrain';

const SCALE = 0.4;
const GAP = 6;
const HALF = (SIZE * SCALE + GAP) / 2;
/** Núi tuyết ở phía xa, đầm lầy ở phía thấp gần người xem */
const PLACE: Record<Biome, [number, number]> = { snow: [-HALF, -HALF - 8], forest: [HALF, -HALF - 8], steppe: [-HALF, HALF - 8], marsh: [HALF, HALF - 8] };
const MAX_TREES = 3200;
const MAX_ANIMALS = 1200;

/** Thẻ của từng bản đồ nằm trong giao diện HTML; cảnh 3D chỉ dời chúng theo camera. */
export const landCards: Partial<Record<Biome, HTMLElement | null>> = {};

const ROCK = new THREE.Color('#85817a');
const SOIL = new THREE.Color('#6b5237');
const SAND = new THREE.Color('#b9a57c');
const SNOW = new THREE.Color('#dfe6ee');
const FROZEN = new THREE.Color('#b4c9d6');
const NEEDLES = new THREE.Color('#355c40');
const WATER: Record<Biome, string> = { forest: '#3d7f86', steppe: '#4a8b8c', marsh: '#5d7048', snow: '#4d8ea0' };
const SIZES: Partial<Record<Species, number>> = { deer: 1.35, frog: 0.6, buffalo: 1.7, goat: 1.15 };
/** Cùng thứ tự với ALL_SPECIES: thỏ, cáo, hươu, sói, cừu, chó, ếch, diệc, trâu, dê */
const COATS = ['#e2cba8', '#ec7a3c', '#b0713f', '#6f7883', '#fbf6ea', '#1f1f24', '#8fd04e', '#dfe8ef', '#3a363c', '#f4f1e8'].map((c) => new THREE.Color(c));

const cone = new THREE.ConeGeometry(0.62, 2.1, 6).translate(0, 1.2, 0);
const ball = new THREE.IcosahedronGeometry(0.75, 0).translate(0, 1.05, 0);
const dot = new THREE.BoxGeometry(0.8, 0.8, 0.8).translate(0, 0.4, 0);
const hut = mergeGeometries([new THREE.BoxGeometry(4, 2.4, 3).translate(0, 1.2, 0).toNonIndexed(), new THREE.ConeGeometry(3.4, 2, 4).rotateY(Math.PI / 4).translate(0, 3.4, 0).toNonIndexed()]);
const roof = new THREE.MeshLambertMaterial({ color: '#a5493a' });
const plain = new THREE.MeshLambertMaterial({ color: '#ffffff' });
const ground = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
const earth = new THREE.MeshLambertMaterial({ color: '#6a4a2c', side: THREE.DoubleSide });

const grass = new THREE.Color();
const leaf = new THREE.Color();
const color = new THREE.Color();
const matrix = new THREE.Matrix4();

/** Tô lại mặt đất, cây và con vật theo tình hình mới nhất. */
function paint(shape: LandShape, pulse: LandPulse, land: THREE.BufferGeometry, trees: THREE.InstancedMesh, animals: THREE.InstancedMesh) {
  const { snow } = seasonLook(shape.biome, pulse.tick / TICKS_PER_DAY, grass, leaf);
  const colors = land.getAttribute('color') as THREE.BufferAttribute;
  const water = new THREE.Color(WATER[shape.biome]);
  const line = BIOMES[shape.biome].snowline * 21;
  let n = 0;
  for (let i = 0; i < SIZE * SIZE; i++) {
    const x = i % SIZE;
    const z = Math.floor(i / SIZE);
    const y = tileY(shape, x, z);
    // Hạt nhiễu cố định theo ô cho mặt đất đỡ phẳng
    const grain = ((i * 7919) % 97) / 97;
    if (shape.river[i]) color.copy(water);
    else {
      color.copy(SOIL).lerp(grass, Math.min(1, pulse.grass[i] / 110));
      color.lerp(ROCK, THREE.MathUtils.smoothstep(y + grain * 3, 9, 13));
      if (y < 0.5) color.lerp(SAND, 0.7);
      const cap = THREE.MathUtils.smoothstep(y + grain * 2.5, line, line + 3);
      if (y > 0) color.lerp(SNOW, Math.max(cap, snow * (0.6 + 0.4 * grain)) * 0.92);
      color.multiplyScalar(0.88 + grain * 0.2);
    }
    colors.setXYZ(i, color.r, color.g, color.b);

    const age = pulse.tree[i] / 255;
    if (age > 0.12 && n < MAX_TREES) {
      const size = 0.45 + age * 0.75;
      matrix.makeScale(size, size, size).setPosition(x + 0.2 + grain * 0.6, y - 0.05, z + 0.2 + (((i * 31) % 17) / 17) * 0.6);
      trees.setMatrixAt(n, matrix);
      trees.setColorAt(n++, color.copy(shape.biome === 'snow' ? NEEDLES : leaf).lerp(SNOW, snow * 0.45).multiplyScalar(0.8 + grain * 0.35));
    }
  }
  colors.needsUpdate = true;
  trees.count = n;

  const count = Math.min(MAX_ANIMALS, pulse.animals.length / 3);
  for (let k = 0; k < count; k++) {
    const [species, x, z] = pulse.animals.subarray(k * 3, k * 3 + 3);
    const big = SIZES[ALL_SPECIES[species]] ?? 1;
    matrix.makeScale(big, big, big).setPosition(x, Math.max(0, tileY(shape, Math.floor(x), Math.floor(z))), z);
    animals.setMatrixAt(k, matrix);
    animals.setColorAt(k, COATS[species]);
  }
  animals.count = count;
  for (const mesh of [trees, animals]) {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
}

function Diorama({ shape, fit }: { shape: LandShape; fit: number }) {
  const { biome } = shape;
  const { land, skirt, lake, trees, animals } = useMemo(() => {
    const land = gridGeometry((x, y) => tileY(shape, x, y));
    land.setAttribute('color', new THREE.BufferAttribute(new Float32Array(SIZE * SIZE * 3), 3));
    const many = (g: THREE.BufferGeometry, max: number) => {
      const mesh = new THREE.InstancedMesh(g, plain, max);
      mesh.count = 0;
      mesh.frustumCulled = false;
      // Chỉ mặt đất nhận bấm chuột, đỡ phải dò hàng nghìn cái cây.
      mesh.raycast = () => {};
      return mesh;
    };
    return {
      land,
      skirt: skirtGeometry(shape),
      lake: new THREE.MeshLambertMaterial({ color: WATER[biome], transparent: true, opacity: 0.9 }),
      trees: many(biome === 'forest' || biome === 'marsh' || biome === 'steppe' ? ball : cone, MAX_TREES),
      animals: many(dot, MAX_ANIMALS),
    };
  }, [shape, biome]);
  useEffect(
    () => () => {
      for (const x of [land, skirt, lake, trees, animals]) x.dispose();
    },
    [land, skirt, lake, trees, animals],
  );

  const painted = useRef<LandPulse | null>(null);
  const point = useMemo(() => new THREE.Vector3(), []);
  const [px, pz] = PLACE[biome];
  useFrame(({ camera, size }) => {
    const pulse = sim.getState().pulse.find((p) => p.biome === biome);
    if (pulse && painted.current !== pulse) {
      painted.current = pulse;
      paint(shape, pulse, land, trees, animals);
      lake.color.set(WATER[biome]).lerp(FROZEN, pulse.ice * 0.8);
    }
    const el = landCards[biome];
    if (!el) return;
    point.set(px, -2, pz + SIZE * SCALE * 0.5).multiplyScalar(fit).project(camera);
    el.style.visibility = point.z > 1 ? 'hidden' : 'visible';
    el.style.transform = `translate(${((point.x + 1) / 2) * size.width}px, ${((1 - point.y) / 2) * size.height}px) translate(-50%, -50%)`;
  });

  // Kéo bản đồ rồi thả tay thì không tính là bấm.
  const enter = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta < 5) sim.visit(biome);
  };
  return (
    <group position={[px - (SIZE * SCALE) / 2, 0, pz - (SIZE * SCALE) / 2]} scale={SCALE}>
      <mesh geometry={land} material={ground} onClick={enter} />
      <mesh geometry={skirt} material={earth} />
      <mesh material={lake} position={[SIZE / 2, 0, SIZE / 2]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[SIZE - 1, SIZE - 1]} />
      </mesh>
      {shape.fold !== null && (
        <mesh
          geometry={hut}
          material={roof}
          position={[(shape.fold % SIZE) + 0.5, tileY(shape, shape.fold % SIZE, Math.floor(shape.fold / SIZE)) - 0.2, Math.floor(shape.fold / SIZE) + 0.5]}
        />
      )}
      <primitive object={trees} />
      <primitive object={animals} />
    </group>
  );
}

/** Cả bốn bản đồ đặt cạnh nhau như những mô hình cắt rời; bấm vào cái nào thì vào xem cái đó. */
export function Overview() {
  const { lands } = sim.getState();
  // Màn hình dọc thì thu nhỏ lại cho vừa cả bốn bản đồ.
  const menu = useSyncExternalStore(sim.subscribe, () => sim.getState().menu);
  const fit = useThree(({ size }) => Math.min(1, menu && !narrow() ? (size.width - MENU_WIDTH) / size.height / 1.3 : size.width / size.height / 1.1));
  const sun = useRef<THREE.DirectionalLight>(null);
  const sky = useRef<THREE.AmbientLight>(null);
  useFrame(() => {
    // Dùng chung mặt trời với các bản đồ; nhân π vì vật liệu có sẵn của three chia cho π.
    sun.current?.position.copy(shared.uSunDir.value).multiplyScalar(100);
    sun.current?.color.copy(shared.uSunColor.value);
    sky.current?.color.copy(shared.uSkyColor.value);
  });
  return (
    <>
      <directionalLight ref={sun} intensity={Math.PI} />
      <ambientLight ref={sky} intensity={Math.PI} />
      <group scale={fit}>
        {ALL_BIOMES.map((b) => {
          const shape = lands.find((l) => l.biome === b);
          return shape && <Diorama key={b} shape={shape} fit={fit} />;
        })}
      </group>
    </>
  );
}
