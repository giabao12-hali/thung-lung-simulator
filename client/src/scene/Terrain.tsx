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

export function Terrain({ world }: { world: WorldInfo }) {
  const { land, skirt, water } = useMemo(() => {
    const water = gridGeometry(() => 0);
    const depth = new Float32Array(SIZE * SIZE);
    for (let i = 0; i < depth.length; i++) depth[i] = -tileY(world, i % SIZE, Math.floor(i / SIZE));
    water.setAttribute('aDepth', new THREE.BufferAttribute(depth, 1));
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
      <mesh ref={(m) => void m?.layers.enable(SHADOW_LAYER)} geometry={land} material={terrainMaterial} />
      <mesh ref={(m) => void m?.layers.enable(SHADOW_LAYER)} geometry={skirt} material={skirtMaterial} />
      <mesh geometry={water} material={waterMaterial} renderOrder={1} />
    </>
  );
}
