import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { sim, type WorldInfo } from '../worker/client';
import { carrionGeometry } from './animalModels';
import { animalMaterial } from './Animals';
import { SHADOW_LAYER } from './atmosphere';
import { groundY } from './ground';

const MAX = 16;
const dummy = new THREE.Object3D();

/** Phần mồi sói bỏ lại trên núi tuyết, nhỏ dần khi cáo tới ăn */
export function Carrion({ world }: { world: WorldInfo }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  useFrame(() => {
    if (!mesh.current) return;
    const { carrion } = sim.live;
    const n = Math.min(MAX, carrion.length / 3);
    for (let k = 0; k < n; k++) {
      const [x, z, left] = carrion.slice(k * 3, k * 3 + 3);
      const size = 0.55 + Math.min(1, left) * 0.5;
      dummy.position.set(x, groundY(world, x, z), z);
      dummy.rotation.y = x * 7 + z * 3;
      dummy.scale.set(size, size, size);
      dummy.updateMatrix();
      mesh.current.setMatrixAt(k, dummy.matrix);
    }
    mesh.current.count = n;
    mesh.current.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={mesh} layers-mask={1 | (1 << SHADOW_LAYER)} args={[carrionGeometry, animalMaterial, MAX]} frustumCulled={false} />;
}
