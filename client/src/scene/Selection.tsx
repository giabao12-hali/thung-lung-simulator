import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { SHEPHERD_ID, SIZE } from '../sim/config';
import { powerOf } from '../sim/powerlist';
import { sim } from '../worker/client';
import { drawn } from './drawn';
import { shared } from './atmosphere';
import { groundUnder, groundY } from './ground';

const CLICK_SLOP = 6;
const PICK_RADIUS = 34;
const FOLLOW_DISTANCE = 26;
/** Khoảng cách khi bay tới xem một chỗ, ví dụ đám cháy */
const LOOK_DISTANCE = 44;
const half = SIZE / 2;
/** Vòng phụ: vòng đầu cho con mồi bị nhắm, các vòng sau cho đồng bọn trong bầy */
const MAX_MARKS = 9;
/** Thú săn: những chỗ đáng rình; thú ăn cỏ: những nơi đang tránh. Mỗi con chỉ có một trong hai. */
const MAX_PLACES = 12;
const point = new THREE.Vector3();
const delta = new THREE.Vector3();

interface Controls {
  target: THREE.Vector3;
}

/** Con vật nhỏ và chạy liên tục nên chọn con gần con trỏ nhất trên màn hình, không cần bấm trúng thân. */
function pick(x: number, y: number, camera: THREE.Camera, width: number, height: number, onlyAnimals = false) {
  let best: number | null = null;
  let bestD = PICK_RADIUS;
  for (let k = 0; k < drawn.count; k++) {
    const o = k * 4;
    if (onlyAnimals && drawn.data[o] < 0) continue;
    point.set(drawn.data[o + 1] - half, drawn.data[o + 2] + 0.5, drawn.data[o + 3] - half).project(camera);
    if (point.z > 1) continue;
    const d = Math.hypot(((point.x + 1) / 2) * width - x, ((1 - point.y) / 2) * height - y);
    if (d < bestD) {
      bestD = d;
      best = drawn.data[o];
    }
  }
  return best;
}

export function Selection() {
  const { gl, camera } = useThree();
  const controls = useThree((s) => s.controls) as unknown as Controls | null;
  const ring = useRef<THREE.Mesh>(null);
  const marks = useRef<(THREE.Mesh | null)[]>([]);
  const places = useRef<(THREE.Mesh | null)[]>([]);

  useEffect(() => {
    const el = gl.domElement;
    let down: { x: number; y: number; button: number } | null = null;
    const onDown = (e: PointerEvent) => {
      if (e.isPrimary) down = { x: e.clientX, y: e.clientY, button: e.button };
    };
    const moved = (e: PointerEvent) => !!down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > CLICK_SLOP;
    const onMove = (e: PointerEvent) => {
      // Kéo bản đồ nghĩa là muốn nhìn chỗ khác; xoay bằng chuột phải thì vẫn bám theo.
      if (e.isPrimary && down?.button === 0 && moved(e)) {
        sim.live.goTo = null;
        sim.setFollowing(false);
      }
    };
    const onUp = (e: PointerEvent) => {
      if (sim.getState().riding !== null) down = null;
      if (down?.button === 0 && e.isPrimary && !moved(e)) {
        const r = el.getBoundingClientRect();
        const [x, y] = [e.clientX - r.left, e.clientY - r.top];
        const { aiming, world } = sim.getState();
        if (!aiming || !world) sim.select(pick(x, y, camera, r.width, r.height));
        else {
          const at = groundUnder(world, camera, (x / r.width) * 2 - 1, 1 - (y / r.height) * 2);
          if (powerOf(aiming).aim === 'animal') sim.cast(at?.x ?? -1, at?.y ?? -1, pick(x, y, camera, r.width, r.height, true) ?? undefined);
          else if (at) sim.cast(at.x, at.y);
        }
      }
      down = null;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || sim.getState().riding !== null) return;
      if (sim.getState().aiming) sim.aim(null);
      else sim.select(null);
    };
    el.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('keydown', onKey);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('keydown', onKey);
    };
  }, [gl, camera]);

  useFrame((_, dt) => {
    const { selected, person, following, riding } = sim.getState();
    const mesh = ring.current;
    if (!mesh) return;
    mesh.visible = false;
    for (const m of marks.current) if (m) m.visible = false;
    for (const m of places.current) if (m) m.visible = false;
    shared.uFocus.value.w = 0;
    if (riding !== null) return;
    const { goTo } = sim.live;
    if (goTo && controls) {
      const ease = 1 - Math.exp(-dt * 4);
      delta.set(goTo.x - half, 0, goTo.y - half).sub(controls.target).multiplyScalar(ease);
      controls.target.add(delta);
      camera.position.add(delta);
      const far = camera.position.distanceTo(controls.target);
      if (far > LOOK_DISTANCE) camera.position.lerp(controls.target, (1 - LOOK_DISTANCE / far) * ease);
      if (delta.length() < 0.01 && far < LOOK_DISTANCE + 0.5) sim.live.goTo = null;
    }
    if (!person && (!selected || selected.died)) return;
    const chosen = person ? SHEPHERD_ID : selected!.id;
    const target = selected?.target ?? null;
    const mates = selected?.mates ?? [];
    const { world } = sim.getState();
    if (world && selected) {
      const fears = selected.shunned.length > 0;
      const list = fears ? selected.shunned : selected.haunts;
      list.slice(0, MAX_PLACES).forEach((p, k) => {
        const mark = places.current[k];
        if (!mark) return;
        const paint = mark.material as THREE.MeshBasicMaterial;
        mark.visible = true;
        mark.position.set(p.x, groundY(world, p.x, p.y) + 0.15, p.y);
        mark.scale.setScalar(fears ? 1.6 : 1);
        paint.color.set(fears ? '#ff4d3d' : '#ffd23f');
        paint.opacity = 0.35 + p.worth * 0.6;
      });
    }
    for (let k = 0; k < drawn.count; k++) {
      const o = k * 4;
      const id = drawn.data[o];
      const slot = id === target?.id ? 0 : mates.indexOf(id) + 1;
      const mark = slot || id === target?.id ? marks.current[slot] : null;
      if (!mark) continue;
      mark.visible = true;
      mark.position.set(drawn.data[o + 1], drawn.data[o + 2] + 0.12, drawn.data[o + 3]);
    }
    for (let k = 0; k < drawn.count; k++) {
      const o = k * 4;
      if (drawn.data[o] !== chosen) continue;
      const [x, y, z] = drawn.data.subarray(o + 1, o + 4);
      mesh.visible = true;
      mesh.position.set(x, y + 0.12, z);
      shared.uFocus.value.set(x, y, z, 1);
      shared.uFocusDir.value.set(camera.position.x + half - x, camera.position.z + half - z).normalize();
      if (!following || !controls) return;
      const ease = 1 - Math.exp(-dt * 5);
      // Dời camera và tâm nhìn cùng một đoạn để giữ nguyên góc nhìn người chơi đang chọn.
      delta.set(x - half, y, z - half).sub(controls.target).multiplyScalar(ease);
      controls.target.add(delta);
      camera.position.add(delta);
      const distance = camera.position.distanceTo(controls.target);
      if (distance > FOLLOW_DISTANCE) {
        camera.position.lerp(controls.target, (1 - FOLLOW_DISTANCE / distance) * ease * 0.5);
      }
      return;
    }
  });

  return (
    <>
      <mesh ref={ring} rotation-x={-Math.PI / 2} visible={false} renderOrder={2}>
        <ringGeometry args={[0.95, 1.12, 40]} />
        <meshBasicMaterial color="#fff6d8" transparent opacity={0.9} depthTest={false} />
      </mesh>
      {Array.from({ length: MAX_PLACES }, (_, k) => (
        <mesh
          key={`place-${k}`}
          ref={(m) => {
            places.current[k] = m;
          }}
          rotation-x={-Math.PI / 2}
          visible={false}
          renderOrder={2}
        >
          <ringGeometry args={[0.5, 0.75, 4]} />
          <meshBasicMaterial color="#ffd23f" transparent depthTest={false} />
        </mesh>
      ))}
      {Array.from({ length: MAX_MARKS }, (_, k) => (
        <mesh
          key={k}
          ref={(m) => {
            marks.current[k] = m;
          }}
          rotation-x={-Math.PI / 2}
          visible={false}
          renderOrder={2}
        >
          <ringGeometry args={k ? [0.8, 0.88, 32] : [0.95, 1.15, 40]} />
          <meshBasicMaterial color={k ? '#b9cbe0' : '#ff7a4d'} transparent opacity={0.85} depthTest={false} />
        </mesh>
      ))}
    </>
  );
}
