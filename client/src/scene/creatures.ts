import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { antlerGeometry, buffaloGeometry, deerGeometry, dogGeometry, foxGeometry, frogGeometry, goatGeometry, heronGeometry, rabbitGeometry, sheepGeometry, wingGeometry, wolfGeometry } from './animalModels';
import packed from './animals.bin?url';
import { shared } from './atmosphere';
import { furMap, hipOf } from './figure';
import { animalFragment, creatureVertex } from './shaders';

/** Cùng tên với các model trong scripts/models.py; `stag` là hươu đực trưởng thành, `stork` là diệc đang bay. */
export const CREATURES = ['rabbit', 'fox', 'deer', 'wolf', 'sheep', 'dog', 'frog', 'heron', 'buffalo', 'goat', 'stag', 'stork'] as const;
export type Creature = (typeof CREATURES)[number];
export type ClipName = 'idle' | 'walk' | 'run' | 'eat' | 'fly';

export interface Clip {
  /** Hàng đầu và số hàng trong bảng tư thế */
  row: number;
  count: number;
  /** Một chu kỳ dài mấy giây, và đi được bao xa */
  seconds: number;
  stride: number;
}
export interface Model {
  geometry: THREE.BufferGeometry;
  /** Ít tam giác hơn, cho con vật ở xa */
  far: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;
  clips: Partial<Record<ClipName, Clip>>;
}

/** Mỗi hàng của texture là một tư thế, mỗi cột là một đỉnh. */
function build(name: Creature, width: number, rows: number, poses: Float32Array, colors: THREE.BufferAttribute, index: THREE.BufferAttribute | null, far: THREE.BufferAttribute | null, clips: Model['clips']): Model {
  const texture = new THREE.DataTexture(poses, width, rows, THREE.RGBAFormat, THREE.FloatType);
  texture.needsUpdate = true;
  // three cần thuộc tính này để biết số đỉnh; vị trí thật lấy từ texture.
  const position = new THREE.BufferAttribute(new Uint8Array(width * 3), 3);
  const fur = new THREE.BufferAttribute(furMap(name, poses, width, index?.array ?? null), 3);
  const [geometry, distant] = [index, far].map((i) => new THREE.BufferGeometry().setAttribute('aColor', colors).setAttribute('position', position).setAttribute('aFur', fur).setIndex(i));
  const material = new THREE.ShaderMaterial({
    uniforms: { ...shared, uPoses: { value: texture }, uHip: { value: hipOf(name) } },
    vertexShader: creatureVertex,
    fragmentShader: `#define FLAT\n${animalFragment}`,
  });
  return { geometry, far: distant, material, clips };
}

/** Hình vẽ bằng code, dùng khi file model chưa tải xong hoặc tải hỏng. */
function drawnByHand(name: Creature, g: THREE.BufferGeometry): Model {
  const { array, count } = g.attributes.position;
  const poses = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) poses.set([array[i * 3], array[i * 3 + 1], array[i * 3 + 2]], i * 4);
  return build(name, count, 1, poses, g.attributes.aColor as THREE.BufferAttribute, null, null, {});
}

type Models = Record<Creature, Model>;
const spare = (): Models => ({
  rabbit: drawnByHand('rabbit', rabbitGeometry),
  fox: drawnByHand('fox', foxGeometry),
  deer: drawnByHand('deer', deerGeometry),
  wolf: drawnByHand('wolf', wolfGeometry),
  sheep: drawnByHand('sheep', sheepGeometry),
  dog: drawnByHand('dog', dogGeometry),
  frog: drawnByHand('frog', frogGeometry),
  heron: drawnByHand('heron', heronGeometry),
  buffalo: drawnByHand('buffalo', buffaloGeometry),
  goat: drawnByHand('goat', goatGeometry),
  stag: drawnByHand('stag', mergeGeometries([deerGeometry, antlerGeometry])),
  stork: drawnByHand('stork', mergeGeometries([heronGeometry.clone().translate(0, -1, 0), wingGeometry])),
});

interface Entry {
  vertices: number;
  rows: number;
  indices: number;
  low: number[];
  span: number[];
  clips: Partial<Record<ClipName, [number, number, number, number]>>;
  pose: number;
  paint: number;
  index: number;
  far: number;
  farIndices: number;
}

/** Mở file do scripts/models.py gói: phần đầu là JSON, sau đó là vị trí, màu và chỉ số đỉnh. */
export function unpackCreatures(file: ArrayBuffer): Models {
  const head = new DataView(file).getUint32(0, true);
  const entries = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, head))) as Record<Creature, Entry>;
  const base = 4 + head;
  const color = new THREE.Color();
  const models = CREATURES.map((name) => {
    const e = entries[name];
    const packedPoses = new Uint16Array(file, base + e.pose, e.vertices * e.rows * 3);
    const poses = new Float32Array(e.vertices * e.rows * 4);
    for (let i = 0; i < e.vertices * e.rows; i++) {
      for (let k = 0; k < 3; k++) poses[i * 4 + k] = e.low[k] + (packedPoses[i * 3 + k] / 65535) * e.span[k];
    }
    const paint = new Uint8Array(file, base + e.paint, e.vertices * 3);
    const colors = new Float32Array(e.vertices * 3);
    for (let i = 0; i < e.vertices; i++) {
      color.setRGB(paint[i * 3] / 255, paint[i * 3 + 1] / 255, paint[i * 3 + 2] / 255, THREE.SRGBColorSpace).toArray(colors, i * 3);
    }
    const clips: Model['clips'] = {};
    for (const [clip, [row, count, seconds, stride]] of Object.entries(e.clips)) clips[clip as ClipName] = { row, count, seconds, stride };
    const [index, far] = [new Uint16Array(file, base + e.index, e.indices), new Uint16Array(file, base + e.far, e.farIndices)].map((a) => new THREE.BufferAttribute(a, 1));
    return [name, build(name, e.vertices, e.rows, poses, new THREE.BufferAttribute(colors, 3), index, far, clips)];
  });
  return Object.fromEntries(models) as Models;
}

let ready: Models | null = null;
let hand: Models | null = null;
let loading: Promise<void> | null = null;

/** Gọi sớm, lúc người chơi còn ở toàn cảnh, để vào bản đồ là có model ngay */
export function loadCreatures(): Promise<void> {
  return (loading ??= fetch(packed)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then((file) => void (ready = unpackCreatures(file)))
    .catch((e) => {
      loading = null;
      console.warn('Không tải được model động vật, dùng hình vẽ sẵn.', e);
    }));
}

export function useCreatures(): Models {
  const [models, setModels] = useState(() => ready ?? (hand ??= spare()));
  useEffect(() => {
    let here = true;
    void loadCreatures().then(() => here && ready && setModels(ready));
    return () => void (here = false);
  }, []);
  return models;
}

/** Động tác đang làm của một con vật; đổi động tác thì chuyển dần trong chốc lát. */
export class Motion {
  clip: Clip | null = null;
  phase = 0;
  old: Clip | null = null;
  oldPhase = 0;
  blend = 1;
  seen = 0;
  /** Thân đang hạ xuống bao nhiêu, để nằm xuống và đứng lên từ từ */
  sink = 0;
  /** Đang nổi lên bao nhiêu trong mắt loài đang nhập vai */
  glow = 0;
  constructor(
    public x: number,
    public z: number,
    id: number,
    /** Đang vẽ bằng model nào */
    public shape: number,
  ) {
    // Mỗi con lệch nhịp nhau.
    this.phase = (id * 0.618) % 1;
  }

  step(clip: Clip | null, moved: number, size: number, dt: number) {
    if (clip !== this.clip) {
      this.old = this.clip;
      this.oldPhase = this.phase;
      this.blend = this.clip ? 0 : 1;
      this.clip = clip;
    }
    this.blend = Math.min(1, this.blend + dt / 0.18);
    if (!clip) return;
    // Bước chân ăn theo quãng đường thật nên không bị trượt; ở 12× thì giới hạn để chân khỏi nhòe.
    const turn = clip.stride ? Math.min(0.16, moved / (clip.stride * size)) : dt / clip.seconds;
    this.phase = (this.phase + turn) % 1;
  }

  /** Ghi hai hàng kề nhau và tỉ lệ giữa chúng, cho động tác mới và động tác cũ */
  write(now: Float32Array, old: Float32Array, k: number) {
    pair(this.clip, this.phase, now, k);
    pair(this.old, this.oldPhase, old, k);
    now[k * 4 + 3] = this.old ? this.blend : 1;
  }
}

function pair(clip: Clip | null, phase: number, out: Float32Array, k: number) {
  const at = clip ? phase * clip.count : 0;
  const first = Math.floor(at);
  out[k * 4] = clip ? clip.row + (first % clip.count) : 0;
  out[k * 4 + 1] = clip ? clip.row + ((first + 1) % clip.count) : 0;
  out[k * 4 + 2] = at - first;
}
