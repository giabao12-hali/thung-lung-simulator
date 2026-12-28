import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { SIZE } from '../sim/config';
import { sim, type WorldInfo } from '../worker/client';
import { foldGeometry, hayGeometry } from './animalModels';
import { animalMaterial } from './Animals';
import { SHADOW_LAYER } from './atmosphere';
import { groundY } from './ground';

const matrix = new THREE.Matrix4();

/** Lán chăn cừu của thảo nguyên */
export function Fold({ world, fold }: { world: WorldInfo; fold: number }) {
  const hay = useRef<THREE.InstancedMesh>(null);
  const x = (fold % SIZE) + 0.5;
  const z = Math.floor(fold / SIZE) + 0.5;
  // Đất hơi nghiêng thì đặt theo chỗ thấp để không bị hở chân.
  const y = Math.min(...[-2, 0, 2].flatMap((dx) => [-2, 0, 2].map((dz) => groundY(world, x + dx, z + dz))));
  useFrame(() => {
    const left = sim.live.flock?.hay ?? 0;
    const size = 0.35 + left * 0.65;
    matrix.makeScale(size, size, size).setPosition(x - 1.9, groundY(world, x - 1.9, z + 0.6), z + 0.6);
    if (!hay.current) return;
    hay.current.count = left > 0.02 ? 1 : 0;
    hay.current.setMatrixAt(0, matrix);
    hay.current.instanceMatrix.needsUpdate = true;
  });
  const layers = 1 | (1 << SHADOW_LAYER);
  return (
    <>
      <instancedMesh
        ref={(m) => {
          m?.setMatrixAt(0, matrix.makeTranslation(x, y, z));
        }}
        layers-mask={layers}
        args={[foldGeometry, animalMaterial, 1]}
        frustumCulled={false}
      />
      <instancedMesh ref={hay} layers-mask={layers} args={[hayGeometry, animalMaterial, 1]} frustumCulled={false} />
    </>
  );
}
