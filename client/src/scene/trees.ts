import { useEffect, useState } from 'react';
import * as THREE from 'three';
import type { Biome } from '../sim/biomes';
import { shared } from './atmosphere';
import masks from './leaves.png';
import { treeFragment, treeVertex } from './shaders';
import packed from './trees.bin?url';

/** Cùng tên với các cây trong scripts/trees.py */
export const TREES = ['broad1', 'broad2', 'broad3', 'broad4', 'pine1', 'pine2', 'pine3', 'twisted1', 'twisted2', 'dead1', 'dead2'] as const;
export type Tree = (typeof TREES)[number];

export interface TreeModel {
  geometry: THREE.BufferGeometry;
  /** Ít cành và ít lá hơn, cho cây ở xa */
  far: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;
  farMaterial: THREE.ShaderMaterial;
}
export type TreeModels = Record<Tree, TreeModel>;

const BROAD: Tree[] = ['broad1', 'broad2', 'broad3', 'broad4'];
const PINE: Tree[] = ['pine1', 'pine2', 'pine3'];
const TWISTED: Tree[] = ['twisted1', 'twisted2'];
const DEAD: Tree[] = ['dead1', 'dead2'];
/** Tỉ lệ từng nhóm cây ở chỗ thấp; phần còn lại là cây lá rộng */
const MIX: Record<Biome, { pine: number; twisted: number; dead: number }> = {
  forest: { pine: 0.04, twisted: 0, dead: 0 },
  steppe: { pine: 0, twisted: 0.45, dead: 0 },
  marsh: { pine: 0, twisted: 0.6, dead: 0.12 },
  snow: { pine: 0.95, twisted: 0, dead: 0.05 },
};

/** Loài cây mọc ở một ô; `pick` và `kind` là hai số ngẫu nhiên cố định của ô đó. */
export function treeAt(biome: Biome, high: boolean, kind: number, pick: number): Tree {
  const { pine, twisted, dead } = MIX[biome];
  const from = kind < dead ? DEAD : high || kind < dead + pine ? PINE : kind < dead + pine + twisted ? TWISTED : BROAD;
  return from[Math.floor(pick * from.length)];
}

/** Màu vỏ cây theo nhóm */
const BARK = { broad: [0.17, 0.095, 0.055], pine: [0.15, 0.072, 0.042], twisted: [0.12, 0.1, 0.085], dead: [0.17, 0.155, 0.145] };

interface Entry {
  vertices: number;
  low: number[];
  span: number[];
  leaf: number;
  card: number;
  farCard: number;
  farShare: number;
  position: number;
  centre: number;
  normal: number;
  look: number;
  leafy: number;
  index: number;
  indices: number;
  far: number;
  farIndices: number;
}

/** Mở file do scripts/trees.py gói: phần đầu là JSON, sau đó là các mảng đỉnh. */
export function unpackTrees(file: ArrayBuffer, leaves: THREE.Texture): TreeModels {
  const head = new DataView(file).getUint32(0, true);
  const entries = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, head))) as Record<Tree, Entry>;
  const base = 4 + head;
  const models = TREES.map((name) => {
    const e = entries[name];
    const n = e.vertices;
    const attributes = {
      position: new THREE.BufferAttribute(new Uint16Array(file, base + e.position, n * 4), 4, true),
      normal: new THREE.BufferAttribute(new Int8Array(file, base + e.normal, n * 4), 4, true),
      aCentre: new THREE.BufferAttribute(new Uint16Array(file, base + e.centre, n * 4), 4, true),
      aLook: new THREE.BufferAttribute(new Uint8Array(file, base + e.look, n * 4), 4, true),
      aLeaf: new THREE.BufferAttribute(new Uint8Array(file, base + e.leafy, n), 1, true),
    };
    const shape = (at: number, count: number) => {
      const g = new THREE.BufferGeometry().setIndex(new THREE.BufferAttribute(new Uint16Array(file, base + at, count), 1));
      for (const [k, a] of Object.entries(attributes)) g.setAttribute(k, a);
      return g;
    };
    const group = name.replace(/\d/, '') as keyof typeof BARK;
    const material = (card: number, share: number) =>
      new THREE.ShaderMaterial({
        uniforms: {
          ...shared,
          uEvergreen: { value: group === 'pine' ? 1 : 0 },
          uLow: { value: new THREE.Vector3(...e.low) },
          uSpan: { value: new THREE.Vector3(...e.span) },
          uLeaves: { value: leaves },
          uLeafKind: { value: new THREE.Vector3().setComponent(e.leaf, 1) },
          uCard: { value: card },
          uShare: { value: share },
          uBark: { value: new THREE.Color(...BARK[group]) },
        },
        vertexShader: treeVertex,
        fragmentShader: treeFragment,
        side: THREE.DoubleSide,
      });
    return [name, { geometry: shape(e.index, e.indices), far: shape(e.far, e.farIndices), material: material(e.card, 1), farMaterial: material(e.farCard, e.farShare) }];
  });
  return Object.fromEntries(models) as TreeModels;
}

let loading: Promise<TreeModels> | null = null;
export function loadTrees() {
  loading ??= Promise.all([fetch(packed).then((r) => r.arrayBuffer()), new THREE.TextureLoader().loadAsync(masks)]).then(([file, leaves]) => {
    leaves.flipY = false;
    leaves.wrapS = leaves.wrapT = THREE.RepeatWrapping;
    leaves.anisotropy = 4;
    return unpackTrees(file, leaves);
  });
  return loading;
}

export function useTrees() {
  const [models, setModels] = useState<TreeModels | null>(null);
  useEffect(() => {
    let here = true;
    loadTrees().then((m) => here && setModels(m), (e) => console.error('Không tải được model cây', e));
    return () => void (here = false);
  }, []);
  return models;
}
