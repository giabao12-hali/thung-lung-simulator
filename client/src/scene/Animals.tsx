import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { ALL_SPECIES, State, type Species } from '../sim/types';
import { sim, type WorldInfo } from '../worker/client';
import { ANIMAL_STRIDE as N } from '../worker/protocol';
import { antlerGeometry, deerGeometry, foxGeometry, rabbitGeometry, wolfGeometry } from './animalModels';
import { SHADOW_LAYER, shared } from './atmosphere';
import { SIZE } from '../sim/config';
import { groundY, riverY } from './ground';
import { animalFragment, animalVertex } from './shaders';

interface Look {
  geometry: THREE.BufferGeometry;
  max: number;
  scale: number;
  /** Độ cao nhún và độ nghiêng thân mỗi bước */
  hop: number;
  rock: number;
}
const LOOKS: Record<Species, Look> = {
  rabbit: { geometry: rabbitGeometry, max: 2500, scale: 1.15, hop: 0.26, rock: 0.22 },
  fox: { geometry: foxGeometry, max: 300, scale: 1.0, hop: 0.08, rock: 0.06 },
  deer: { geometry: deerGeometry, max: 800, scale: 0.88, hop: 0.12, rock: 0.07 },
  wolf: { geometry: wolfGeometry, max: 200, scale: 1.05, hop: 0.09, rock: 0.06 },
};
const LOOK_AT = ALL_SPECIES.map((s) => LOOKS[s]);

/** Vị trí đang vẽ của từng con vật (id, x, y, z), để chọn bằng chuột và để camera bám theo. */
export const drawn = { count: 0, data: new Float32Array(3800 * 4) };

const material = new THREE.ShaderMaterial({
  uniforms: { ...shared },
  vertexShader: animalVertex,
  fragmentShader: animalFragment,
});

const previousAt = new Map<number, number>();
const dummy = new THREE.Object3D();
dummy.rotation.order = 'YXZ';

export function Animals({ world }: { world: WorldInfo }) {
  const meshes = useRef<(THREE.InstancedMesh | null)[]>([]);
  const antlers = useRef<THREE.InstancedMesh>(null);

  useFrame(() => {
    const { previous, current } = sim.live;
    // Vẽ trễ một nhịp mô phỏng để luôn nội suy giữa hai vị trí đã biết.
    const t = sim.progress();
    previousAt.clear();
    for (let o = 0; o < previous.length; o += N) previousAt.set(previous[o], o);

    const count = ALL_SPECIES.map(() => 0);
    drawn.count = 0;
    let bucks = 0;
    for (let o = 0; o < current.length; o += N) {
      const id = current[o];
      const kind = current[o + 1];
      const mesh = meshes.current[kind];
      const look = LOOK_AT[kind];
      if (!mesh || count[kind] >= look.max) continue;
      let x = current[o + 2];
      let z = current[o + 3];
      let heading = current[o + 4];
      const state = current[o + 5] as State;
      let moving = false;
      const p = previousAt.get(id);
      if (p !== undefined) {
        const px = previous[p + 2];
        const pz = previous[p + 3];
        moving = Math.abs(px - x) + Math.abs(pz - z) > 0.002;
        const turn = Math.atan2(Math.sin(heading - previous[p + 4]), Math.cos(heading - previous[p + 4]));
        heading = previous[p + 4] + turn * t;
        x = px + (x - px) * t;
        z = pz + (z - pz) * t;
      }
      const running = state === State.Flee || state === State.Hunt || state === State.Guard;
      const low = state === State.Stalk;
      const beat = shared.uTime.value * (running ? 15 : 9) + id;
      const hop = moving ? Math.abs(Math.sin(beat)) * look.hop * (low ? 0.3 : 1) : 0;
      const size = current[o + 6] * look.scale;
      const lying = state === State.Rest || state === State.Hide;
      // Thỏ trong hang chỉ thò nửa người lên.
      const sink = state === State.Hide ? 0.25 : 0;
      // Trên hồ thì đứng trên mặt băng chứ không phải dưới đáy.
      const onRiver = world.river[Math.floor(z) * SIZE + Math.floor(x)] === 1;
      const y = Math.max(groundY(world, x, z), shared.uLake.value + 0.03, onRiver ? riverY(world, x, z) + 0.03 : 0);
      drawn.data.set([id, x, y, z], drawn.count++ * 4);
      dummy.position.set(x, y + hop - sink, z);
      dummy.rotation.y = -heading;
      dummy.rotation.z = moving
        ? Math.cos(beat) * look.rock
        : state === State.Eat || state === State.Drink
          ? -0.22 - Math.sin(shared.uTime.value * 5 + id) * 0.05
          : state === State.Alert
            ? 0.12 + Math.sin(shared.uTime.value * 1.5 + id) * 0.04
            : 0;
      dummy.scale.set(size, size * (lying ? 0.72 : low ? 0.8 : 1), size);
      dummy.updateMatrix();
      mesh.setMatrixAt(count[kind]++, dummy.matrix);
      if (current[o + 7]) antlers.current?.setMatrixAt(bucks++, dummy.matrix);
    }
    if (antlers.current) {
      antlers.current.count = bucks;
      antlers.current.instanceMatrix.needsUpdate = true;
    }
    meshes.current.forEach((mesh, k) => {
      if (!mesh) return;
      mesh.count = count[k];
      mesh.instanceMatrix.needsUpdate = true;
    });
  });

  return [
    <instancedMesh
      key="antlers"
      ref={antlers}
      layers-mask={1 | (1 << SHADOW_LAYER)}
      args={[antlerGeometry, material, LOOKS.deer.max]}
      frustumCulled={false}
    />,
    ...ALL_SPECIES.map((species, k) => (
    <instancedMesh
      key={species}
      ref={(m) => {
        meshes.current[k] = m;
        m?.layers.enable(SHADOW_LAYER);
      }}
      args={[LOOKS[species].geometry, material, LOOKS[species].max]}
      frustumCulled={false}
    />
    )),
  ];
}
