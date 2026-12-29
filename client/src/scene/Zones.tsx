import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { SIZE } from '../sim/config';
import { ALL_ZONES } from '../sim/habits';
import { sim, type WorldInfo } from '../worker/client';
import { shared } from './atmosphere';
import { tileY } from './ground';

/** Trùng với --zone-0..3 trong style.css */
const COLORS = ['#4fb3bf', '#e6c34a', '#3f8f56', '#a58bd0'].map((c) => new THREE.Color(c));

/** Các nhãn nằm trong giao diện HTML; cảnh 3D chỉ dời chúng theo camera. */
export const zoneLabels: (HTMLElement | null)[] = [];
const point = new THREE.Vector3();

/** Ô nằm sâu nhất trong vùng, để đặt nhãn vào giữa mảng lớn thay vì trọng tâm có khi rơi xuống hồ. */
function labelTile(world: WorldInfo, zone: number, isLand: Uint8Array): number {
  const inside = (i: number) => isLand[i] === 1 && world.zone[i] === zone;
  let best = -1;
  let bestScore = -Infinity;
  for (const i of world.land) {
    if (!inside(i)) continue;
    const x = i % SIZE;
    const y = Math.floor(i / SIZE);
    // Tránh sát rìa bản đồ, nơi nhãn dễ bị khuất.
    if (x < 10 || y < 10 || x > SIZE - 10 || y > SIZE - 10) continue;
    let score = 0;
    for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) if (inside(i + dy * SIZE + dx)) score++;
    score -= Math.hypot(x - SIZE / 2, y - SIZE / 2) * 1.5;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

export function Zones({ world }: { world: WorldInfo }) {
  const { texture, labels } = useMemo(() => {
    const isLand = new Uint8Array(SIZE * SIZE);
    for (const i of world.land) isLand[i] = 1;
    const data = new Uint8Array(SIZE * SIZE * 4);
    for (const i of world.land) {
      const c = COLORS[world.zone[i]];
      data.set([c.r * 255, c.g * 255, c.b * 255, 255], i * 4);
    }
    const texture = new THREE.DataTexture(data, SIZE, SIZE);
    texture.magFilter = texture.minFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return { texture, labels: ALL_ZONES.map((z) => labelTile(world, z, isLand)) };
  }, [world]);

  useEffect(() => {
    shared.uZones.value = texture;
    return () => texture.dispose();
  }, [texture]);

  useFrame(({ camera, size }, dt) => {
    const goal = sim.getState().showZones && sim.getState().riding === null ? 1 : 0;
    shared.uZoneMix.value += (goal - shared.uZoneMix.value) * (1 - Math.exp(-dt * 6));
  
    labels.forEach((i, z) => {
      const el = zoneLabels[z];
      if (!el) return;
      const x = i % SIZE;
      const y = Math.floor(i / SIZE);
      point.set(x + 0.5 - SIZE / 2, tileY(world, x, Math.max(0, y)) + 2.5, y + 0.5 - SIZE / 2).project(camera);
      el.style.visibility = i < 0 || point.z > 1 ? 'hidden' : 'visible';
      const left = ((point.x + 1) / 2) * size.width;
      const top = ((1 - point.y) / 2) * size.height;
      el.style.transform = `translate(${left}px, ${top}px) translate(-50%, -50%)`;
    });
  });
  return null;
}
