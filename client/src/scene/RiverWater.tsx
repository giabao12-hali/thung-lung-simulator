import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { SIZE } from '../sim/config';
import type { WorldInfo } from '../worker/client';
import { shared } from './atmosphere';
import { RELIEF, tileY } from './ground';
import { riverFragment, riverVertex } from './shaders';

const material = new THREE.ShaderMaterial({
  uniforms: { ...shared, uSize: { value: SIZE } },
  vertexShader: riverVertex,
  fragmentShader: riverFragment,
  transparent: true,
  side: THREE.DoubleSide,
});

/** Mặt nước phủ rộng hơn lòng sông một ô mỗi bên; chính hai bờ đất cao hơn sẽ che phần thừa. */
function riverGeometry(world: WorldInfo) {
  const { river, riverTop, downstream } = world;
  const slot = new Map<number, number>();
  const position: number[] = [];
  const flow: number[] = [];
  const depth: number[] = [];
  const rapid: number[] = [];
  const add = (i: number, from: number) => {
    if (slot.has(i)) return;
    slot.set(i, position.length / 3);
    const top = (riverTop[from] - world.waterLevel) * RELIEF;
    const x = i % SIZE;
    const y = Math.floor(i / SIZE);
    position.push(x + 0.5, top, y + 0.5);
    // Hướng chảy nhìn xa vài ô cho mượt; dốc càng gắt nước càng xiết.
    let to = from;
    let steps = 0;
    while (steps < 3 && river[to] && downstream[to] >= 0) {
      to = downstream[to];
      steps++;
    }
    const dx = (to % SIZE) - (from % SIZE);
    const dy = Math.floor(to / SIZE) - Math.floor(from / SIZE);
    const far = Math.hypot(dx, dy) || 1;
    const end = river[to] ? riverTop[to] : world.waterLevel;
    const slope = ((riverTop[from] - end) * RELIEF) / far;
    const speed = 0.8 + Math.min(1.6, slope * 2.2);
    flow.push((dx / far) * speed, (dy / far) * speed);
    depth.push(top - tileY(world, x, y));
    rapid.push(Math.min(1, slope * 1.1) + (river[from] === 2 ? 0.45 : 0));
  };
  const tiles = [...river.keys()].filter((i) => river[i]);
  for (const i of tiles) add(i, i);
  for (const i of tiles) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const j = i + dy * SIZE + dx;
        // Ô kề nhiều khúc sông thì theo khúc ở sát cạnh trước, chéo sau.
        if (Math.abs(dx) + Math.abs(dy) === 1) add(j, i);
      }
    }
  }
  for (const i of tiles) for (const d of [-SIZE - 1, -SIZE + 1, SIZE - 1, SIZE + 1]) add(i + d, i);
  const index: number[] = [];
  for (let y = 0; y < SIZE - 1; y++) {
    for (let x = 0; x < SIZE - 1; x++) {
      const v = y * SIZE + x;
      // Cùng cách chia tam giác với lưới địa hình.
      for (const t of [[v, v + SIZE, v + 1], [v + 1, v + SIZE, v + SIZE + 1]]) {
        if (t.every((k) => slot.has(k)) && t.some((k) => river[k])) index.push(...t.map((k) => slot.get(k)!));
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 2));
  g.setAttribute('aDepth', new THREE.Float32BufferAttribute(depth, 1));
  g.setAttribute('aRapid', new THREE.Float32BufferAttribute(rapid, 1));
  g.setIndex(index);
  return g;
}

export function RiverWater({ world }: { world: WorldInfo }) {
  const geometry = useMemo(() => riverGeometry(world), [world]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry} material={material} renderOrder={1} />;
}
