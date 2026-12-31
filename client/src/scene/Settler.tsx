import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { SHEPHERD_ID, SIZE } from '../sim/config';
import { sim, type WorldInfo } from '../worker/client';
import type { SettlerPlace } from '../worker/protocol';
import { animalMaterial } from './Animals';
import { SHADOW_LAYER, shared } from './atmosphere';
import { Cottage, at, floorOf } from './Cottage';
import { drawn } from './drawn';
import { groundY, riverY } from './ground';
import { axeGeometry, billetGeometry, boatGeometry, fishGeometry, flagGeometry, logsGeometry, netGeometry, oarGeometry, OUTFITS, pierGeometry, rackGeometry } from './settlerModel';
import { HIP, SHOULDER, crookGeometry } from './shepherdModel';

const LAYERS = 1 | (1 << SHADOW_LAYER);
const CADENCE = 5.2;
/** Kho đầy thì có chừng này khúc củi hoặc con cá bày cạnh nhà */
const PILE = 15;
const RACK = 9;

const root = new THREE.Matrix4();
const chest = new THREE.Matrix4();
const boat = new THREE.Matrix4();
const local = new THREE.Matrix4();
const hand = new THREE.Matrix4();

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Tiều phu, người đánh cá hoặc kiểm lâm, cùng nhà và đồ nghề */
export function Settler({ world, place }: { world: WorldInfo; place: SettlerPlace }) {
  const { kind, house, pier } = place;
  const outfit = OUTFITS[kind];
  const floor = floorOf(world, house);
  const shapes: Record<string, THREE.BufferGeometry> = {
    torso: outfit.torso, legL: outfit.leg, legR: outfit.leg, armL: outfit.arm, armR: outfit.arm,
    ...(kind === 'woodcutter' ? { axe: axeGeometry, logs: logsGeometry } : kind === 'fisher' ? { oar: oarGeometry, boat: boatGeometry, net: netGeometry } : { staff: crookGeometry }),
  };
  const parts = useRef<Record<string, THREE.InstancedMesh | null>>({});
  const store = useRef<THREE.InstancedMesh>(null);
  const walk = useRef({ phase: 0, stride: 0, x: 0, z: 0, bend: 0 });
  /** Điểm cạnh nhà, tính theo hướng cửa */
  const beside = (ahead: number, side: number) => ({ x: house.x + Math.cos(house.dir) * ahead - Math.sin(house.dir) * side, z: house.y + Math.sin(house.dir) * ahead + Math.cos(house.dir) * side });

  useEffect(() => () => void (drawn.person = null), []);
  useFrame(({ camera }, dt) => {
    const now = sim.live.settler;
    if (!now) return;
    const before = sim.live.settlerBefore ?? now;
    const t = sim.progress();
    const jumped = Math.hypot(now.x - before.x, now.y - before.y) > 2;
    const mix = (a: number, b: number) => (jumped ? b : a + (b - a) * t);
    const x = mix(before.x, now.x);
    const z = mix(before.y, now.y);
    const heading = before.heading + wrap(now.heading - before.heading) * t;
    const time = shared.uTime.value;
    const w = walk.current;
    w.phase += Math.min(0.5, Math.hypot(x - w.x, z - w.z)) * CADENCE;
    [w.x, w.z] = [x, z];
    const ease = Math.min(1, dt * 7);
    const moving = !now.afloat && Math.abs(now.x - before.x) + Math.abs(now.y - before.y) > 0.004;
    w.stride += ((moving ? 1 : 0) - w.stride) * ease;
    // Quỳ xuống khi trồng cây hoặc đỡ con thú.
    const kneeling = !moving && (now.task === 'plant' || now.task === 'aid');
    w.bend += ((kneeling ? 1 : 0) - w.bend) * ease;

    const tile = Math.floor(z) * SIZE + Math.floor(x);
    const lake = shared.uLake.value + 0.03;
    const ground = Math.max(groundY(world, x, z), lake, world.river[tile] === 1 ? riverY(world, x, z) + shared.uRiver.value : -9);
    const bob = Math.sin(time * 1.3) * 0.025;
    if (now.boat) {
      const old = before.boat ?? now.boat;
      const turned = old.dir + wrap(now.boat.dir - old.dir) * t;
      at(boat, mix(old.x, now.boat.x), lake + bob, mix(old.y, now.boat.y), Math.sin(time * 0.9) * 0.035, -turned, Math.sin(time * 1.1) * 0.02);
    }
    const y = now.afloat ? lake : ground;
    drawn.person = now.inside ? [SHEPHERD_ID, house.x, floor, house.y] : [SHEPHERD_ID, x, y, z];

    const half = SIZE / 2;
    const close = sim.getState().riding !== null && Math.hypot(x - half - camera.position.x, y + 1 - camera.position.y, z - half - camera.position.z) < 1.4;
    const step = Math.sin(w.phase) * 0.55 * w.stride;
    const rowing = now.afloat && now.task !== 'fish';
    const chopping = now.task === 'fell' && !moving;
    // Vung rìu lên chậm, bổ xuống nhanh.
    const beat = (time * 0.75) % 1;
    const chop = chopping ? (beat < 0.7 ? beat / 0.7 : 1 - (beat - 0.7) / 0.3) : 0;
    const pull = rowing ? Math.sin(time * 2.6) : 0;
    if (now.afloat) {
      root.copy(boat).multiply(at(local, -0.32, 0.22 - HIP.y, 0));
      chest.copy(root).multiply(at(local, 0, HIP.y, 0, 0, 0, -0.12 - pull * 0.14)).multiply(at(local, 0, -HIP.y, 0));
    } else {
      at(root, x, y - w.bend * 0.3 + Math.abs(Math.cos(w.phase)) * 0.035 * w.stride, z, 0, -heading);
      chest.copy(root).multiply(at(local, 0, HIP.y, 0, 0, 0, -0.35 * w.bend - (chopping ? 0.32 - chop * 0.4 : 0) - (now.load > 0 ? 0.12 : 0))).multiply(at(local, 0, -HIP.y, 0));
    }
    const put = (name: string, base: THREE.Matrix4, shown = true) => {
      const mesh = parts.current[name];
      if (!mesh) return;
      mesh.count = shown && !now.inside && !close ? 1 : 0;
      mesh.setMatrixAt(0, local.premultiply(base));
      mesh.instanceMatrix.needsUpdate = true;
    };
    at(local, 0, 0, 0);
    put('torso', chest);
    const seat = now.afloat ? 1.35 : 0;
    at(local, 0, HIP.y, -HIP.z, 0, 0, seat || step + w.bend * 1.1, now.afloat ? 0.7 : 1 - w.bend * 0.25);
    put('legL', root);
    at(local, 0, HIP.y, HIP.z, 0, 0, seat || -step - w.bend * 0.5, now.afloat ? 0.7 : 1 - w.bend * 0.25);
    put('legR', root);
    const raised = chopping ? 0.75 + chop * 1.7 : now.afloat ? 0.95 + pull * 0.45 : w.bend * 1.1;
    at(local, 0, SHOULDER.y, -SHOULDER.z, chopping || now.afloat ? 0.3 : 0.1, 0, raised || -step * 0.8);
    put('armL', chest);
    const right = kind === 'ranger' && w.bend < 0.5 ? 0.75 + step * 0.25 : raised || (now.load > 0 ? 2.3 : step * 0.8);
    at(hand, 0, SHOULDER.y, SHOULDER.z, chopping || now.afloat ? -0.3 : -0.1, 0, right);
    local.copy(hand);
    put('armR', chest);
    // Đồ nghề nằm trong bàn tay phải.
    hand.multiply(at(local, 0, -0.42, 0, 0, 0, chopping ? 0.7 : rowing ? -0.9 : -0.2));
    local.copy(hand);
    put('axe', chest, now.load === 0 || chopping);
    at(local, -0.18, 1.22, 0.1, 0.1, 0.25, 0, 0.8);
    put('logs', chest, now.load > 0 && !chopping);
    local.copy(hand);
    put('oar', chest, now.afloat && rowing);
    at(local, 0.3, 0.82, SHOULDER.z + 0.06, 0, 0, -0.06 + step * 0.2);
    put('staff', root, w.bend < 0.5);
    const hull = parts.current.boat;
    if (hull) {
      hull.setMatrixAt(0, boat);
      hull.instanceMatrix.needsUpdate = true;
    }
    at(local, 0.35, 0.03, 1.55, 0, time * 0.1, 0, 0.85 + Math.sin(time * 0.8) * 0.05);
    put('net', boat, now.task === 'fish');

    const pile = store.current;
    if (!pile) return;
    if (kind === 'woodcutter') {
      // Xếp chồng lên nhau: hàng dưới năm khúc, mỗi hàng trên bớt một.
      pile.count = Math.round(now.stock * PILE);
      for (let k = 0, row = 0, col = 0; k < pile.count; k++) {
        const { x: px, z: pz } = beside(0, 1.5 + (col + row * 0.5) * 0.21);
        pile.setMatrixAt(k, at(local, px, floor + 0.12 + row * 0.18, pz, 0, -house.dir));
        if (++col >= 5 - row) [row, col] = [row + 1, 0];
      }
    } else {
      pile.count = Math.round(now.stock * RACK);
      for (let k = 0; k < pile.count; k++) {
        const { x: px, z: pz } = beside(-0.5 + k * 0.125, 1.75);
        pile.setMatrixAt(k, at(local, px, floor + 1.09, pz, Math.sin(time * 1.4 + k) * 0.08, -house.dir));
      }
    }
    pile.instanceMatrix.needsUpdate = true;
  });

  const fixed = (geometry: THREE.BufferGeometry, m: THREE.Matrix4) => (
    <instancedMesh
      ref={(mesh) => {
        mesh?.setMatrixAt(0, m);
      }}
      layers-mask={LAYERS}
      args={[geometry, animalMaterial, 1]}
      frustumCulled={false}
      dispose={null}
    />
  );
  const rack = beside(0, 1.75);
  const pole = beside(1.5, -1.6);
  const flagAt = groundY(world, pole.x, pole.z);
  const out = pier ? Math.atan2(pier.by - pier.y, pier.bx - pier.x) : 0;
  return (
    <>
      <Cottage world={world} house={house} geometry={outfit.house} awake={() => !!sim.live.settler?.inside && sim.live.settler.task !== 'sleep'} />
      {kind === 'fisher' && fixed(rackGeometry, at(new THREE.Matrix4(), rack.x, floor, rack.z, 0, -house.dir))}
      {/* Cầu nằm lệch sang bên để chừa chỗ cho thuyền */}
      {pier && fixed(pierGeometry, at(new THREE.Matrix4(), pier.x - Math.sin(out) * 0.75, 0, pier.y + Math.cos(out) * 0.75, 0, -out))}
      {kind === 'ranger' && fixed(flagGeometry, at(new THREE.Matrix4(), pole.x, flagAt, pole.z, 0, -house.dir))}
      {kind !== 'ranger' && <instancedMesh ref={store} layers-mask={LAYERS} args={[kind === 'woodcutter' ? billetGeometry : fishGeometry, animalMaterial, PILE]} frustumCulled={false} dispose={null} />}
      {Object.entries(shapes).map(([name, shape]) => (
        <instancedMesh
          key={name}
          ref={(m) => {
            parts.current[name] = m;
          }}
          layers-mask={LAYERS}
          args={[shape, animalMaterial, 1]}
          frustumCulled={false}
          dispose={null}
        />
      ))}
    </>
  );
}
