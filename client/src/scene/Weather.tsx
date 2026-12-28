import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { SIZE } from '../sim/config';
import { Rng } from '../sim/rng';
import { sim, type WorldInfo } from '../worker/client';
import { shared, strikeFlash } from './atmosphere';
import { groundY } from './ground';
import { flameFragment, flameVertex, rainFragment, rainVertex, smokeFragment, smokeVertex, snowFragment, snowVertex } from './shaders';

const DROPS = 7000;
const FLAKES = 11000;
const MAX_BURNING = 1100;
const FLAMES = 3;
const PUFFS = 2;
/** Mọi cỡ hộp mưa đều chia hết số này, nên quãng rơi quay vòng ở đây mà không thấy giật */
const WRAP = 96;

const fall = {
  uCenter: { value: new THREE.Vector3() },
  uBox: { value: WRAP },
  uRainFall: { value: new THREE.Vector3() },
  uSnowFall: { value: new THREE.Vector3() },
};
const wrap = (v: THREE.Vector3) => v.set(v.x % WRAP, v.y % WRAP, v.z % WRAP);

function seeds(n: number, copies: number) {
  const rng = new Rng(9);
  const seed = new Float32Array(n * copies * 4);
  const end = new Float32Array(n * copies);
  for (let k = 0; k < n; k++) {
    const s = [rng.next(), rng.next(), rng.next(), rng.next()];
    for (let c = 0; c < copies; c++) {
      seed.set(s, (k * copies + c) * 4);
      end[k * copies + c] = c;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * copies * 3), 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
  return g;
}
const rainGeometry = seeds(DROPS, 2);
const snowGeometry = seeds(FLAKES, 1);

const material = (vertexShader: string, fragmentShader: string, blending: THREE.Blending = THREE.NormalBlending) =>
  new THREE.ShaderMaterial({
    uniforms: { ...shared, ...fall, uSize: { value: SIZE } },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending,
  });
const rainMaterial = material(rainVertex, rainFragment);
const snowMaterial = material(snowVertex, snowFragment);
const flameMaterial = material(flameVertex, flameFragment, THREE.AdditiveBlending);
const smokeMaterial = material(smokeVertex, smokeFragment);
const boltMaterial = new THREE.MeshBasicMaterial({ color: '#eaf1ff', transparent: true, side: THREE.DoubleSide, depthWrite: false });

function billboards(count: number) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0], 3));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  g.setAttribute('aBase', new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(count), 1));
  g.instanceCount = 0;
  return g;
}

/** Tia sét: dải mỏng gấp khúc từ trên trời xuống, dựng thành hai mặt vuông góc để nhìn từ hướng nào cũng thấy. */
function boltGeometry(x: number, y: number, z: number, seed: number) {
  const rng = new Rng(seed);
  const position: number[] = [];
  const ribbon = (from: THREE.Vector3, steps: number, drop: number, width: number, branch: boolean) => {
    const at = from.clone();
    for (let k = 0; k < steps; k++) {
      const left = 1 - k / steps;
      const next = at.clone();
      next.y -= drop / steps;
      next.x += branch || k < steps - 1 ? rng.range(-1.3, 1.3) : x - at.x;
      next.z += branch || k < steps - 1 ? rng.range(-1.3, 1.3) : z - at.z;
      if (!branch) {
        next.x += (x - next.x) * (1 - left) * 0.6;
        next.z += (z - next.z) * (1 - left) * 0.6;
      }
      const w = width * (0.4 + left * 0.6);
      for (const [dx, dz] of [[w, 0], [0, w]]) {
        position.push(at.x - dx, at.y, at.z - dz, at.x + dx, at.y, at.z + dz, next.x, next.y, next.z);
        position.push(next.x - dx, next.y, next.z - dz, next.x + dx, next.y, next.z + dz, at.x, at.y, at.z);
      }
      if (!branch && k > 2 && rng.chance(0.3)) ribbon(next, 4, 6, width * 0.5, true);
      at.copy(next);
    }
  };
  const height = 34;
  ribbon(new THREE.Vector3(x + rng.range(-5, 5), y + height, z + rng.range(-5, 5)), 12, height, 0.14, false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  return g;
}

export function Weather({ world }: { world: WorldInfo }) {
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3 } | null;
  const rain = useRef<THREE.LineSegments>(null);
  const snow = useRef<THREE.Points>(null);
  const bolt = useRef<THREE.Mesh>(null);
  const seen = useRef({ version: -1, bolt: 0, shownFor: 0 });
  const { flames, smoke } = useMemo(
    () => ({ flames: billboards(MAX_BURNING * FLAMES), smoke: billboards(MAX_BURNING * PUFFS) }),
    [],
  );
  useEffect(
    () => () => {
      flames.dispose();
      smoke.dispose();
    },
    [flames, smoke],
  );
  useEffect(() => {
    seen.current = { version: -1, bolt: 0, shownFor: 0 };
  }, [world]);

  useFrame(({ camera }, frameDt) => {
    const dt = Math.min(0.1, frameDt) * sim.motionRate();
    const center = controls?.target ?? camera.position;
    const far = camera.position.distanceTo(center);
    // Nhìn gần thì hộp mưa nhỏ lại để hạt mưa vẫn dày.
    fall.uBox.value = far < 22 ? 24 : far < 60 ? 48 : 96;
    fall.uCenter.value.set(center.x + SIZE / 2, center.y + fall.uBox.value * 0.2, center.z + SIZE / 2);
    const wind = shared.uWindDir.value;
    const push = shared.uWind.value;
    wrap(fall.uRainFall.value.add(new THREE.Vector3(wind.x * push * 9, -26, wind.y * push * 9).multiplyScalar(dt)));
    wrap(fall.uSnowFall.value.add(new THREE.Vector3(wind.x * push * 4, -2.6, wind.y * push * 4).multiplyScalar(dt)));
    if (rain.current) rain.current.visible = shared.uRain.value > 0.02;
    if (snow.current) snow.current.visible = shared.uSnowfall.value > 0.02;

    const { scars, fieldsVersion, weather } = sim.live;
    const s = seen.current;
    if (scars && fieldsVersion !== s.version) {
      s.version = fieldsVersion;
      let n = 0;
      const base = flames.attributes.aBase.array as Float32Array;
      const seed = flames.attributes.aSeed.array as Float32Array;
      const smokeBase = smoke.attributes.aBase.array as Float32Array;
      const smokeSeed = smoke.attributes.aSeed.array as Float32Array;
      for (const i of world.land) {
        if (!scars[i * 4] || n >= MAX_BURNING) continue;
        for (let k = 0; k < FLAMES; k++) {
          // Vị trí cố định theo ô để ngọn lửa không nhảy chỗ mỗi lần cập nhật.
          const r = Math.abs(Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1;
          const x = (i % SIZE) + 0.5 + Math.cos(r * 6.283 + k * 2.1) * 0.36;
          const z = Math.floor(i / SIZE) + 0.5 + Math.sin(r * 6.283 + k * 2.1) * 0.36;
          const at = [x, groundY(world, x, z), z];
          base.set(at, (n * FLAMES + k) * 3);
          seed[n * FLAMES + k] = r;
          if (k >= PUFFS) continue;
          smokeBase.set(at, (n * PUFFS + k) * 3);
          smokeSeed[n * PUFFS + k] = r;
        }
        n++;
      }
      flames.instanceCount = n * FLAMES;
      smoke.instanceCount = n * PUFFS;
      for (const g of [flames, smoke]) g.attributes.aBase.needsUpdate = g.attributes.aSeed.needsUpdate = true;
    }

    const mesh = bolt.current;
    if (!mesh) return;
    s.shownFor += frameDt;
    mesh.visible = s.shownFor < 0.28;
    boltMaterial.opacity = Math.max(0, 1 - s.shownFor / 0.28);
    if (weather.bolt && weather.bolt.tick !== s.bolt) {
      const { x, y, tick } = weather.bolt;
      const fresh = sim.live.tick - tick < 40;
      s.bolt = tick;
      if (!fresh) return;
      mesh.geometry.dispose();
      mesh.geometry = boltGeometry(x, groundY(world, x, y), y, tick);
      s.shownFor = 0;
      // Tua nhanh thì sét dồn dập, nháy sáng cả màn hình sẽ rất khó chịu.
      if (sim.getState().speed <= 1) strikeFlash();
    }
  });

  return (
    <>
      <lineSegments ref={rain} geometry={rainGeometry} material={rainMaterial} frustumCulled={false} renderOrder={4} />
      <points ref={snow} geometry={snowGeometry} material={snowMaterial} frustumCulled={false} renderOrder={4} />
      <mesh geometry={smoke} material={smokeMaterial} frustumCulled={false} renderOrder={3} />
      <mesh geometry={flames} material={flameMaterial} frustumCulled={false} renderOrder={3} />
      <mesh ref={bolt} material={boltMaterial} visible={false} frustumCulled={false} renderOrder={4} />
    </>
  );
}
