import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { daylight } from '../sim/calendar';
import { TICKS_PER_DAY } from '../sim/config';
import { sim, type WorldInfo } from '../worker/client';
import { animalMaterial } from './Animals';
import { SHADOW_LAYER, shared } from './atmosphere';
import { groundY } from './ground';
import { CHIMNEY, HOUSE_SCALE, paneGeometry } from './shepherdModel';

const PUFFS = 6;
const LAYERS = 1 | (1 << SHADOW_LAYER);
const local = new THREE.Matrix4();
const turn = new THREE.Euler();
const spin = new THREE.Quaternion();
const spot = new THREE.Vector3();
const size = new THREE.Vector3();
export const at = (m: THREE.Matrix4, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s = 1) => m.compose(spot.set(x, y, z), spin.setFromEuler(turn.set(rx, ry, rz)), size.setScalar(s));

export interface Home {
  x: number;
  y: number;
  dir: number;
}
/** Nền nhà đặt theo chỗ đất thấp nhất để không hở chân */
export const floorOf = (world: WorldInfo, { x, y }: Home) => Math.min(...[-1.4, 1.4].flatMap((dx) => [-1.4, 1.4].map((dz) => groundY(world, x + dx, y + dz))));

/** Ngôi nhà của người: tối thì cửa sổ sáng, có người ở nhà lúc lạnh hay tối thì ống khói nhả khói. */
export function Cottage({ world, house, geometry, awake }: { world: WorldInfo; house: Home; geometry: THREE.BufferGeometry; /** Có người ở nhà và đang thức */ awake: () => boolean }) {
  const smoke = useRef<THREE.InstancedMesh>(null);
  const panes = useRef<THREE.Mesh>(null);
  const { x: hx, y: hz, dir } = house;
  const floor = floorOf(world, house);

  useFrame(() => {
    const up = awake();
    const light = daylight(sim.live.tick / TICKS_PER_DAY);
    if (panes.current) panes.current.visible = up && light < 0.6;
    const mesh = smoke.current;
    if (!mesh) return;
    const lit = up && (light < 0.6 || sim.live.weather.temp < 10);
    mesh.visible = lit;
    if (!lit) return;
    const time = shared.uTime.value;
    const shade = 0.3 + 0.6 * light;
    (mesh.material as THREE.MeshBasicMaterial).color.setRGB(shade, shade, shade * 1.03);
    const wind = 0.5 + sim.live.weather.wind * 1.6;
    const mouth = { x: hx + (CHIMNEY.x * Math.cos(dir) - CHIMNEY.z * Math.sin(dir)) * HOUSE_SCALE, z: hz + (CHIMNEY.x * Math.sin(dir) + CHIMNEY.z * Math.cos(dir)) * HOUSE_SCALE };
    for (let k = 0; k < PUFFS; k++) {
      const age = (time * 0.16 + k / PUFFS) % 1;
      const drift = age * age * wind;
      at(local, mouth.x + Math.cos(sim.live.weather.angle) * drift + Math.sin(k * 5 + time) * 0.05, floor + CHIMNEY.y * HOUSE_SCALE + age * 2, mouth.z + Math.sin(sim.live.weather.angle) * drift, 0, k, 0, (0.13 + age * 0.3) * Math.min(1, (1 - age) * 3));
      mesh.setMatrixAt(k, local);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <instancedMesh
        ref={(m) => {
          m?.setMatrixAt(0, at(local, hx, floor, hz, 0, -dir, 0, HOUSE_SCALE));
        }}
        layers-mask={LAYERS}
        args={[geometry, animalMaterial, 1]}
        frustumCulled={false}
        dispose={null}
      />
      <mesh ref={panes} geometry={paneGeometry} position={[hx, floor, hz]} rotation-y={-dir} scale={HOUSE_SCALE} visible={false} dispose={null}>
        <meshBasicMaterial color="#ffce73" />
      </mesh>
      <instancedMesh ref={smoke} args={[undefined, undefined, PUFFS]} frustumCulled={false} visible={false}>
        <icosahedronGeometry args={[1, 1]} />
        <meshBasicMaterial transparent opacity={0.4} depthWrite={false} />
      </instancedMesh>
    </>
  );
}
