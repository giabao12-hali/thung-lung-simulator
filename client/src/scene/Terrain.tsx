import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { SIZE } from '../sim/config';
import type { WorldInfo } from '../worker/client';
import { SHADOW_LAYER, shared } from './atmosphere';
import { tileY, type Relief } from './ground';
import { skirtFragment, terrainFragment, terrainVertex, waterFragment, waterVertex } from './shaders';

const DEPTH = -7;
const uniforms = { ...shared, uSize: { value: SIZE } };

const terrainMaterial = new THREE.ShaderMaterial({
  uniforms,
  vertexShader: terrainVertex,
  fragmentShader: terrainFragment,
  // Khi mặt trời thấp, nắng chiếu vào mặt sau dãy núi; bỏ mặt đó thì bóng núi bị thủng.
  side: THREE.DoubleSide,
});
const skirtMaterial = new THREE.ShaderMaterial({
  uniforms,
  vertexShader: terrainVertex,
  fragmentShader: skirtFragment,
  side: THREE.DoubleSide,
});
const waterMaterial = new THREE.ShaderMaterial({
  uniforms,
  vertexShader: waterVertex,
  fragmentShader: waterFragment,
  transparent: true,
});

/** Lưới có đỉnh ở tâm mỗi ô, khớp với cách mô phỏng và texture đánh chỉ số. */
export function gridGeometry(y: (x: number, y: number) => number) {
  const position = new Float32Array(SIZE * SIZE * 3);
  const index: number[] = [];
  for (let j = 0; j < SIZE; j++) {
    for (let i = 0; i < SIZE; i++) {
      const v = j * SIZE + i;
      position.set([i + 0.5, y(i, j), j + 0.5], v * 3);
      if (i < SIZE - 1 && j < SIZE - 1) {
        index.push(v, v + SIZE, v + 1, v + 1, v + SIZE, v + SIZE + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Bốn vách đất quanh rìa, để thung lũng trông như một mô hình cắt rời. */
export function skirtGeometry(world: Relief) {
  const position: number[] = [];
  const normal: number[] = [];
  const last = SIZE - 1;
  const sides: [(k: number) => [number, number], [number, number, number]][] = [
    [(k) => [k, 0], [0, 0, -1]],
    [(k) => [k, last], [0, 0, 1]],
    [(k) => [0, k], [-1, 0, 0]],
    [(k) => [last, k], [1, 0, 0]],
  ];
  for (const [at, n] of sides) {
    for (let k = 0; k < last; k++) {
      const [ax, az] = at(k);
      const [bx, bz] = at(k + 1);
      const a = [ax + 0.5, Math.max(0, tileY(world, ax, az)), az + 0.5];
      const b = [bx + 0.5, Math.max(0, tileY(world, bx, bz)), bz + 0.5];
      const a0 = [a[0], DEPTH, a[2]];
      const b0 = [b[0], DEPTH, b[2]];
      position.push(...a, ...a0, ...b, ...b, ...a0, ...b0);
      for (let v = 0; v < 6; v++) normal.push(...n);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  return g;
}

/** Nước sông đổ ra hồ: đi thẳng một đoạn, xòe rộng và yếu dần. */
export function lakeCurrent({ river, downstream }: Pick<WorldInfo, 'river' | 'downstream'>): Float32Array {
  const current = new Float32Array(SIZE * SIZE * 2);
  const xy = (i: number) => [i % SIZE, Math.floor(i / SIZE)] as const;
  for (let i = 0; i < river.length; i++) {
    if (!river[i]) continue;
    // Chỉ lấy ô cách cửa sông đúng bốn bước, để hướng chảy không theo khúc gãy cuối cùng.
    let to = i;
    let steps = 0;
    while (steps < 5 && river[to] && downstream[to] >= 0) {
      to = downstream[to];
      steps++;
    }
    if (river[to] || steps !== 4) continue;
    const [ax, ay] = xy(i);
    const [mx, my] = xy(to);
    const far = Math.hypot(mx - ax, my - ay) || 1;
    const [dx, dy] = [(mx - ax) / far, (my - ay) / far];
    for (let y = Math.max(0, my - 16); y <= Math.min(SIZE - 1, my + 16); y++) {
      for (let x = Math.max(0, mx - 16); x <= Math.min(SIZE - 1, mx + 16); x++) {
        const along = (x - mx) * dx + (y - my) * dy;
        const across = (y - my) * dx - (x - mx) * dy;
        if (along < -1.5) continue;
        const wide = 1.3 + Math.max(0, along) * 0.38;
        const push = Math.exp(-((across / wide) ** 2) - Math.max(0, along) / 6);
        if (push < 0.03) continue;
        const turn = (across / wide) * 0.35;
        current[(y * SIZE + x) * 2] += (dx - dy * turn) * push;
        current[(y * SIZE + x) * 2 + 1] += (dy + dx * turn) * push;
      }
    }
  }
  return current;
}

export function Terrain({ world }: { world: WorldInfo }) {
  const { land, skirt, water } = useMemo(() => {
    const water = gridGeometry(() => 0);
    const depth = new Float32Array(SIZE * SIZE);
    for (let i = 0; i < depth.length; i++) depth[i] = -tileY(world, i % SIZE, Math.floor(i / SIZE));
    water.setAttribute('aDepth', new THREE.BufferAttribute(depth, 1));
    water.setAttribute('aCurrent', new THREE.BufferAttribute(lakeCurrent(world), 2));
    const land = gridGeometry((x, y) => tileY(world, x, y));
    land.setAttribute('aRiver', new THREE.BufferAttribute(Float32Array.from(world.river, (r) => (r ? 1 : 0)), 1));
    return { land, skirt: skirtGeometry(world), water };
  }, [world]);

  useEffect(
    () => () => {
      land.dispose();
      skirt.dispose();
      water.dispose();
    },
    [land, skirt, water],
  );

  return (
    <>
      {/* Mặt đất tô màu tốn nhất, nên vẽ sau cây cỏ để bỏ qua những chỗ đã bị che. */}
      <mesh ref={(m) => void m?.layers.enable(SHADOW_LAYER)} geometry={land} material={terrainMaterial} renderOrder={1} />
      <mesh ref={(m) => void m?.layers.enable(SHADOW_LAYER)} geometry={skirt} material={skirtMaterial} />
      <mesh geometry={water} material={waterMaterial} renderOrder={1} />
    </>
  );
}
