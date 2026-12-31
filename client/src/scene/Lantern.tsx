import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { daylight } from '../sim/calendar';
import { SIZE, TICKS_PER_DAY } from '../sim/config';
import { YARD } from '../sim/obstacles';
import { sim, type WorldInfo } from '../worker/client';
import { animalMaterial } from './Animals';
import { SHADOW_LAYER, shared } from './atmosphere';
import { groundY } from './ground';
import { FLAME, lanternGeometry } from './shepherdModel';

const LAYERS = 1 | (1 << SHADOW_LAYER);
const REACH = 6.5;
const RINGS = 14;
const SPOKES = 36;

/** Vùng sáng trên mặt đất: một tấm tròn nằm sát địa hình, sáng ở giữa và tắt dần ra rìa */
function poolOn(world: WorldInfo, cx: number, cz: number) {
  const at: number[] = [];
  const glow: number[] = [];
  const faces: number[] = [];
  for (let r = 0; r <= RINGS; r++) {
    for (let k = 0; k < SPOKES; k++) {
      const far = (r / RINGS) * REACH;
      const angle = (k / SPOKES) * Math.PI * 2;
      const x = Math.min(SIZE - 1, Math.max(1, cx + Math.cos(angle) * far));
      const z = Math.min(SIZE - 1, Math.max(1, cz + Math.sin(angle) * far));
      at.push(x, groundY(world, x, z) + 0.07, z);
      const light = (1 - r / RINGS) ** 1.7;
      glow.push(light, light * 0.66, light * 0.28);
      if (r === RINGS) continue;
      const next = (k + 1) % SPOKES;
      const [a, b, c, d] = [r * SPOKES + k, r * SPOKES + next, (r + 1) * SPOKES + k, (r + 1) * SPOKES + next];
      faces.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(glow, 3));
  g.setIndex(faces);
  return g;
}

/** Đèn canh ở cổng lán: người chăn cừu thắp lúc tối, tắt lúc sáng. */
export function Lantern({ world, fold }: { world: WorldInfo; fold: number }) {
  // Đứng ở cọc cổng, tay đèn chìa ra phía lối vào.
  const angle = YARD.gate - YARD.open;
  const x = (fold % SIZE) + 0.5 + Math.cos(angle) * YARD.rail;
  const z = Math.floor(fold / SIZE) + 0.5 + Math.sin(angle) * YARD.rail;
  const y = groundY(world, x, z);
  const turn = angle + Math.PI / 2;
  const lamp = { x: x + Math.cos(turn) * FLAME.x, y: y + FLAME.y, z: z + Math.sin(turn) * FLAME.x };
  const pool = useMemo(() => poolOn(world, lamp.x, lamp.z), [world, lamp.x, lamp.z]);
  const flame = useRef<THREE.Mesh>(null);
  const halo = useRef<THREE.Mesh>(null);
  const ground = useRef<THREE.Mesh>(null);
  const power = useRef(0);

  useFrame(({ camera }, dt) => {
    const on = sim.live.shepherd?.lamp ? 1 : 0;
    power.current += (on - power.current) * Math.min(1, dt * 3);
    const time = shared.uTime.value;
    const flicker = 1 + Math.sin(time * 11) * 0.03 + Math.sin(time * 4.3) * 0.04;
    const p = power.current * flicker;
    const dark = 1 - daylight(sim.live.tick / TICKS_PER_DAY);
    const shown = p > 0.02;
    if (flame.current) flame.current.visible = shown;
    if (halo.current) {
      halo.current.visible = shown;
      halo.current.quaternion.copy(camera.quaternion);
      (halo.current.material as THREE.MeshBasicMaterial).color.setRGB(p * 0.9, p * 0.6, p * 0.25).multiplyScalar(0.35 + dark * 0.65);
    }
    if (ground.current) {
      ground.current.visible = shown && dark > 0.02;
      (ground.current.material as THREE.MeshBasicMaterial).color.setScalar(p * dark * 0.62);
    }
  });

  return (
    <>
      <instancedMesh ref={(m) => void m?.setMatrixAt(0, new THREE.Matrix4().makeRotationY(-turn).setPosition(x, y, z))} layers-mask={LAYERS} args={[lanternGeometry, animalMaterial, 1]} frustumCulled={false} dispose={null} />
      <mesh ref={flame} position={[lamp.x, lamp.y, lamp.z]} visible={false}>
        <cylinderGeometry args={[0.07, 0.07, 0.2, 6]} />
        <meshBasicMaterial color="#ffd98a" />
      </mesh>
      <mesh ref={halo} position={[lamp.x, lamp.y, lamp.z]} visible={false}>
        <planeGeometry args={[2.4, 2.4]} />
        <meshBasicMaterial map={haloMap} transparent blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      <mesh ref={ground} geometry={pool} visible={false} frustumCulled={false}>
        <meshBasicMaterial vertexColors transparent blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
    </>
  );
}

const haloMap = (() => {
  const n = 64;
  const data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const far = Math.hypot((i % n) - 31.5, Math.floor(i / n) - 31.5) / 31.5;
    const v = Math.max(0, 1 - far) ** 2.4 * 255;
    data.set([v, v, v, 255], i * 4);
  }
  const t = new THREE.DataTexture(data, n, n);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
})();
