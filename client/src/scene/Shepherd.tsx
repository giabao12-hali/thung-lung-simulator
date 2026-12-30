import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { daylight } from '../sim/calendar';
import { SHEPHERD_ID, SIZE, TICKS_PER_DAY } from '../sim/config';
import { sim, type WorldInfo } from '../worker/client';
import { animalMaterial } from './Animals';
import { SHADOW_LAYER, shared } from './atmosphere';
import { drawn } from './drawn';
import { groundY, riverY } from './ground';
import { CHIMNEY, HIP, HOUSE_SCALE, SHOULDER, WHEELS, WHEEL_R, armGeometry, bundleGeometry, crookGeometry, heapGeometry, houseGeometry, lampGeometry, legGeometry, paneGeometry, scytheGeometry, torsoGeometry, vanGeometry, wheelGeometry } from './shepherdModel';

const PARTS = { torso: torsoGeometry, legL: legGeometry, legR: legGeometry, armL: armGeometry, armR: armGeometry, crook: crookGeometry, scythe: scytheGeometry, bundle: bundleGeometry };
type Part = keyof typeof PARTS;
const NAMES = Object.keys(PARTS) as Part[];
const PUFFS = 6;
const LAYERS = 1 | (1 << SHADOW_LAYER);
/** Mỗi ô đi được thì chân đổi pha chừng này */
const CADENCE = 5.2;

const root = new THREE.Matrix4();
const chest = new THREE.Matrix4();
const local = new THREE.Matrix4();
const car = new THREE.Matrix4();
const turn = new THREE.Euler();
const spin = new THREE.Quaternion();
const spot = new THREE.Vector3();
const size = new THREE.Vector3();
const at = (m: THREE.Matrix4, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s = 1) => m.compose(spot.set(x, y, z), spin.setFromEuler(turn.set(rx, ry, rz)), size.setScalar(s));

/** Người chăn cừu và ngôi nhà cạnh lán */
export function Shepherd({ world, house }: { world: WorldInfo; house: { x: number; y: number; dir: number } }) {
  const parts = useRef<Partial<Record<Part, THREE.InstancedMesh | null>>>({});
  const smoke = useRef<THREE.InstancedMesh>(null);
  const panes = useRef<THREE.Mesh>(null);
  const van = useRef<THREE.InstancedMesh>(null);
  const wheels = useRef<THREE.InstancedMesh>(null);
  const heap = useRef<THREE.InstancedMesh>(null);
  const lamps = useRef<THREE.Mesh>(null);
  const roll = useRef({ turned: 0, x: 0, z: 0 });
  const walk = useRef({ phase: 0, stride: 0, mowing: 0, x: 0, z: 0 });
  const { x: hx, y: hz, dir } = house;
  const yaw = useRef(dir);
  const floor = Math.min(...[-1.4, 1.4].flatMap((dx) => [-1.4, 1.4].map((dz) => groundY(world, hx + dx, hz + dz))));

  useFrame(({ camera }, dt) => {
    const now = sim.live.shepherd;
    if (!now) return;
    const before = sim.live.shepherdBefore ?? now;
    const t = sim.progress();
    const swing = Math.atan2(Math.sin(now.heading - before.heading), Math.cos(now.heading - before.heading));
    const jumped = Math.hypot(now.x - before.x, now.y - before.y) > 2;
    const x = jumped ? now.x : before.x + (now.x - before.x) * t;
    const z = jumped ? now.y : before.y + (now.y - before.y) * t;
    const heading = before.heading + swing * t;
    const w = walk.current;
    const moved = Math.min(0.5, Math.hypot(x - w.x, z - w.z));
    [w.x, w.z] = [x, z];
    w.phase += moved * CADENCE;
    const moving = Math.abs(now.x - before.x) + Math.abs(now.y - before.y) > 0.004;
    w.stride += ((moving ? 1 : 0) - w.stride) * Math.min(1, dt * 8);
    w.mowing += ((now.task === 'mow' && now.cutting ? 1 : 0) - w.mowing) * Math.min(1, dt * 5);

    // Ở trong nhà thì bấm vào nhà cũng là chọn người.
    const tile = Math.floor(z) * SIZE + Math.floor(x);
    const y = world.river[tile] === 1 ? Math.max(groundY(world, x, z), riverY(world, x, z) + shared.uRiver.value) : groundY(world, x, z);
    drawn.data.set(now.inside ? [SHEPHERD_ID, hx, floor, hz] : [SHEPHERD_ID, x, y, z], drawn.count++ * 4);

    const half = SIZE / 2;
    const close = sim.getState().riding !== null && Math.hypot(x - half - camera.position.x, y + 1 - camera.position.y, z - half - camera.position.z) < 1.4;
    const time = shared.uTime.value;
    const step = Math.sin(w.phase) * 0.55 * w.stride;
    const sweep = Math.sin(time * 3.4) * w.mowing;
    const laden = Math.min(1, now.load / now.most);
    at(root, x, y + Math.abs(Math.cos(w.phase)) * 0.035 * w.stride, z, 0, -heading);
    // Thân cúi tới khi cắt cỏ hoặc gánh nặng, và xoay theo nhát liềm.
    chest.copy(root).multiply(at(local, 0, HIP.y, 0, 0, sweep * 0.7, -0.22 * w.mowing - 0.14 * laden * (1 - w.mowing))).multiply(at(local, 0, -HIP.y, 0));
    const light = daylight(sim.live.tick / TICKS_PER_DAY);

    // Xe: nằm theo dốc đất, bánh lăn đúng quãng đường đi được.
    const { driving } = now;
    const blend = driving && before.driving && !jumped ? t : 1;
    const vx = before.van.x + (now.van.x - before.van.x) * blend;
    const vz = before.van.y + (now.van.y - before.van.y) * blend;
    const veer = Math.atan2(Math.sin(now.van.dir - before.van.dir), Math.cos(now.van.dir - before.van.dir));
    const r = roll.current;
    // Mũi xe xoay từ từ, không giật theo từng bước.
    const aim = before.van.dir + veer * blend;
    const off = Math.atan2(Math.sin(aim - yaw.current), Math.cos(aim - yaw.current));
    yaw.current += off * (Math.abs(off) > 2.5 && !driving ? 1 : Math.min(1, dt * (driving ? 7 : 12)));
    const facing = yaw.current;
    r.turned -= Math.min(0.5, Math.hypot(vx - r.x, vz - r.z)) / WHEEL_R;
    [r.x, r.z] = [vx, vz];
    const [cos, sin] = [Math.cos(facing), Math.sin(facing)];
    const front = groundY(world, vx + cos * 0.6, vz + sin * 0.6);
    const back = groundY(world, vx - cos * 0.6, vz - sin * 0.6);
    const left = groundY(world, vx + sin * 0.4, vz - cos * 0.4);
    const right = groundY(world, vx - sin * 0.4, vz + cos * 0.4);
    at(car, vx, (front + back) / 2 + (driving ? Math.sin(time * 31) * 0.006 : 0), vz, 0, -facing).multiply(at(local, 0, 0, 0, Math.atan2(left - right, 0.8), 0, Math.atan2(front - back, 1.2)));
    const place = (mesh: THREE.InstancedMesh | null, shown = true) => {
      if (!mesh) return;
      mesh.count = shown ? 1 : 0;
      mesh.setMatrixAt(0, local.premultiply(car));
      mesh.instanceMatrix.needsUpdate = true;
    };
    at(local, 0, 0, 0);
    place(van.current);
    const hauled = driving ? laden : 0;
    at(local, -0.58, 0.48, 0, 0, 0, 0, 0.5 + hauled * 0.7);
    place(heap.current, hauled > 0.02);
    WHEELS.forEach(([wx, wz], k) => wheels.current?.setMatrixAt(k, at(local, wx, WHEEL_R, wz, 0, 0, r.turned).premultiply(car)));
    if (wheels.current) wheels.current.instanceMatrix.needsUpdate = true;
    if (lamps.current) {
      lamps.current.visible = driving && light < 0.7;
      lamps.current.matrix.copy(car);
      lamps.current.matrixWorldNeedsUpdate = true;
    }
    if (driving) {
      // Ngồi vào ghế: hông thấp xuống, chân duỗi ra trước, hai tay cầm vô lăng.
      chest.copy(car).multiply(at(local, 0.04, 0.03, 0, 0, 0, 0, 0.9));
      root.copy(chest);
    }
    const holding = w.mowing > 0.5;
    const put = (name: Part, base: THREE.Matrix4, shown = true) => {
      const mesh = parts.current[name];
      if (!mesh) return;
      mesh.count = shown && !now.inside && !close ? 1 : 0;
      mesh.setMatrixAt(0, local.premultiply(base));
      mesh.instanceMatrix.needsUpdate = true;
    };
    at(local, 0, 0, 0);
    put('torso', chest);
    at(local, 0, HIP.y, -HIP.z, 0, 0, driving ? 1.35 : step, driving ? 0.7 : 1);
    put('legL', root);
    at(local, 0, HIP.y, HIP.z, 0, 0, driving ? 1.35 : -step, driving ? 0.7 : 1);
    put('legR', root);
    const reach = 0.95 * w.mowing;
    at(local, 0, SHOULDER.y, -SHOULDER.z, 0.12 + 0.35 * w.mowing, 0, driving ? 1 : -step * 0.8 * (1 - w.mowing) + reach);
    put('armL', chest);
    // Tay phải chống gậy.
    const lean = 0.75 + step * 0.25;
    at(local, 0, SHOULDER.y, SHOULDER.z, -0.1, 0, driving ? 1 : holding ? reach : lean);
    put('armR', chest);
    at(local, 0.3, 0.82, SHOULDER.z + 0.06, 0, 0, -0.06 + step * 0.2);
    put('crook', root, !holding && !driving);
    at(local, 0.3, 0.86, 0.06);
    put('scythe', chest, holding && !driving);
    at(local, -0.36, 1.02, 0, 0, 0, 0.1, 0.45 + laden * 0.75);
    put('bundle', chest, now.load > 0.004 && !driving);

    if (panes.current) panes.current.visible = now.inside && now.task !== 'sleep' && light < 0.6;
    const mesh = smoke.current;
    if (!mesh) return;
    // Có người ở nhà và trời lạnh hay tối thì bếp đỏ lửa.
    const lit = now.inside && now.task !== 'sleep' && (light < 0.6 || sim.live.weather.temp < 10);
    mesh.visible = lit;
    if (!lit) return;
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
        args={[houseGeometry, animalMaterial, 1]}
        frustumCulled={false}
        dispose={null}
      />
      <mesh ref={panes} geometry={paneGeometry} position={[hx, floor, hz]} rotation-y={-dir} scale={HOUSE_SCALE} visible={false} dispose={null}>
        <meshBasicMaterial color="#ffce73" />
      </mesh>
      <instancedMesh ref={van} layers-mask={LAYERS} args={[vanGeometry, animalMaterial, 1]} frustumCulled={false} dispose={null} />
      <instancedMesh ref={wheels} layers-mask={LAYERS} args={[wheelGeometry, animalMaterial, 4]} frustumCulled={false} dispose={null} />
      <instancedMesh ref={heap} layers-mask={LAYERS} args={[heapGeometry, animalMaterial, 1]} frustumCulled={false} dispose={null} />
      <mesh ref={lamps} geometry={lampGeometry} matrixAutoUpdate={false} frustumCulled={false} visible={false} dispose={null}>
        <meshBasicMaterial color="#fff0b8" />
      </mesh>
      <instancedMesh ref={smoke} args={[undefined, undefined, PUFFS]} frustumCulled={false} visible={false}>
        <icosahedronGeometry args={[1, 1]} />
        <meshBasicMaterial transparent opacity={0.4} depthWrite={false} />
      </instancedMesh>
      {NAMES.map((name) => (
        <instancedMesh
          key={name}
          ref={(m) => {
            parts.current[name] = m;
          }}
          layers-mask={LAYERS}
          args={[PARTS[name], animalMaterial, 1]}
          frustumCulled={false}
          dispose={null}
        />
      ))}
    </>
  );
}
