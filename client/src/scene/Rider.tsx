import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { SIZE } from '../sim/config';
import { sim, type WorldInfo } from '../worker/client';
import { shared } from './atmosphere';
import { groundY } from './ground';

const half = SIZE / 2;
/** Cần cảm ứng: -1..1 mỗi trục, y dương là tiến tới. Đẩy gần hết cỡ thì chạy. */
export const stick = { x: 0, y: 0 };
const STICK_RUN = 0.85;
/** Chỗ con vật nhập vai đang được vẽ, đoán trước nửa nhịp để bấm phím là thấy phản hồi ngay */
export const pose = { ready: false, x: 0, y: 0, z: 0, heading: 0 };
/** Hướng camera đang nhìn, trên mặt đất */
export const look = { yaw: 0 };

const KEYS: Record<string, [number, number]> = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};
const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/**
 * Mô phỏng chỉ có 10 bước mỗi giây. Các con khác vẽ trễ một bước cho mượt; con đang nhập vai thì
 * đoán bước kế tiếp từ phím đang giữ, rồi kéo dần về vị trí thật khi mô phỏng trả lời.
 */
export function predict(x: number, z: number, heading: number, dx: number, dz: number, dt: number) {
  const { steering, receivedAt } = sim.live;
  let [vx, vz] = [dx, dz];
  if (sim.getState().speed === 0) vx = vz = 0;
  else if (steering.at > receivedAt) {
    // Đang đi mà chỉ đổi hướng thì giữ độ dài bước thật: bùn, tuyết hay thỏ non đều chậm hơn mức thường.
    const last = Math.hypot(dx, dz);
    const pace = steering.angle === null ? 0 : last > steering.pace * 0.3 && last < steering.pace * 1.1 ? last : steering.pace;
    vx = Math.cos(steering.angle ?? 0) * pace;
    vz = Math.sin(steering.angle ?? 0) * pace;
  }
  const t = sim.progress();
  const [gx, gz] = [x + vx * t, z + vz * t];
  const facing = steering.angle ?? heading;
  if (!pose.ready || Math.hypot(gx - pose.x, gz - pose.z) > 2) Object.assign(pose, { ready: true, x: gx, z: gz, heading });
  const ease = 1 - Math.exp(-dt * 16);
  pose.x += (gx - pose.x) * ease;
  pose.z += (gz - pose.z) * ease;
  pose.heading += turnTo(pose.heading, facing) * (1 - Math.exp(-dt * 12));
  return pose;
}

interface Controls {
  target: THREE.Vector3;
}
const FOV = 52;
const goal = new THREE.Vector3();
const eye = new THREE.Vector3();
/**
 * Chỗ đặt camera và điểm nhìn, giữ riêng ở đây. Không đọc lại từ camera, vì MapControls vẫn chạy
 * mỗi khung hình kể cả khi bị tắt và kéo camera về khoảng cách của nó, làm hình rung.
 */
const seat = new THREE.Vector3();
const aim = new THREE.Vector3();

/** Camera thấp sau lưng con vật, cùng phím và cần điều khiển */
export function Rider({ world, id }: { world: WorldInfo; id: number }) {
  const { gl } = useThree();
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const controls = useThree((s) => s.controls) as unknown as Controls | null;
  const mark = useRef<THREE.Mesh>(null);
  const rig = useRef({ pitch: 0.34, far: 5.2, touchedAt: 0, settled: false });

  useEffect(() => {
    pose.ready = false;
    rig.current.settled = false;
    stick.x = stick.y = 0;
    const held = new Set<string>();
    let run = false;
    const lens = { fov: camera.fov, near: camera.near };
    camera.fov = FOV;
    camera.near = 0.15;
    camera.updateProjectionMatrix();
    (document.activeElement as HTMLElement | null)?.blur();

    const steer = () => {
      let [x, y] = [stick.x, stick.y];
      for (const k of held) {
        x += KEYS[k][0];
        y += KEYS[k][1];
      }
      const push = Math.hypot(x, y);
      // Phải của camera là hướng nhìn quay thêm một góc vuông.
      const angle = push < 0.25 ? null : look.yaw + Math.atan2(x, y);
      sim.steer(angle, run || Math.hypot(stick.x, stick.y) > STICK_RUN);
    };
    const onKey = (e: KeyboardEvent) => {
      const down = e.type === 'keydown';
      // Bảng kết thúc đang mở: để phím cách và Enter bấm nút như thường.
      if (sim.getState().selected?.died && e.code !== 'Escape') return;
      if (e.key === 'Shift') run = down;
      else if (e.code in KEYS) {
        if (down) held.add(e.code);
        else held.delete(e.code);
        e.preventDefault();
      } else if (!down || e.repeat) return;
      else if (e.code === 'Escape') return sim.ride(null);
      else if (e.code === 'KeyE') {
        sim.deed('eat');
      } else if (e.code === 'KeyQ') {
        sim.deed('drink');
      } else if (e.code === 'KeyF') {
        sim.deed('mate');
      } else if (e.code === 'Space') {
        e.preventDefault();
        sim.deed('hide');
      } else return;
      steer();
    };
    const drop = () => {
      held.clear();
      run = false;
      steer();
    };

    const el = gl.domElement;
    let drag: { id: number; x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      if (!drag) drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    };
    const onMove = (e: PointerEvent) => {
      if (drag?.id !== e.pointerId) return;
      const r = rig.current;
      look.yaw += (e.clientX - drag.x) * 0.006;
      r.pitch = THREE.MathUtils.clamp(r.pitch + (e.clientY - drag.y) * 0.004, 0.16, 1.2);
      r.touchedAt = performance.now();
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    };
    const onUp = (e: PointerEvent) => {
      if (drag?.id === e.pointerId) drag = null;
    };
    const onWheel = (e: WheelEvent) => {
      rig.current.far = THREE.MathUtils.clamp(rig.current.far * Math.exp(e.deltaY * 0.001), 3, 11);
    };
    // Camera xoay thì hướng "tiến tới" cũng đổi, nên phải báo lại đều đặn.
    const beat = setInterval(steer, 50);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    window.addEventListener('blur', drop);
    el.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    el.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      clearInterval(beat);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('blur', drop);
      el.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      el.removeEventListener('wheel', onWheel);
      Object.assign(camera, lens);
      camera.updateProjectionMatrix();
      shared.uFocusWide.value = 1;
      shared.uParting.value = 0;
      if (!pose.ready) return;
      // Bay lên cao, vẫn nhìn vào chỗ vừa rời đi.
      const target = goal.set(pose.x - half, pose.y, pose.z - half);
      camera.position.set(target.x - Math.cos(look.yaw) * 15, target.y + 17, target.z - Math.sin(look.yaw) * 15);
      controls?.target.copy(target);
      pose.ready = false;
    };
  }, [id, camera, controls, gl]);

  useFrame((_, dt) => {
    if (!pose.ready || !controls) return;
    const r = rig.current;
    if (!r.settled) look.yaw = pose.heading;
    const { steering } = sim.live;
    // Đang đi mà không tự xoay camera thì camera từ từ vòng ra sau lưng; đi lùi thì để yên.
    if (steering.angle !== null && performance.now() - r.touchedAt > 1200) {
      const off = turnTo(look.yaw, steering.angle);
      if (Math.abs(off) < 2.4) look.yaw += Math.sin(off) * dt * 1.3;
    }
    goal.set(pose.x - half, pose.y + 0.75, pose.z - half);
    const flat = Math.cos(r.pitch) * r.far;
    eye.set(goal.x - Math.cos(look.yaw) * flat, goal.y + Math.sin(r.pitch) * r.far, goal.z - Math.sin(look.yaw) * flat);
    // Không chui xuống đất hay xuống nước.
    eye.y = Math.max(eye.y, Math.max(0, groundY(world, eye.x + half, eye.z + half)) + 0.7);
    // Sườn đất nhô lên giữa đường nhìn thì nâng camera cho khỏi khuất.
    for (const t of [0.25, 0.5, 0.75]) {
      const top = groundY(world, goal.x + (eye.x - goal.x) * t + half, goal.z + (eye.z - goal.z) * t + half) + 0.25;
      eye.y = Math.max(eye.y, goal.y + (top - goal.y) / t);
    }
    const ease = r.settled ? 1 - Math.exp(-dt * 14) : 1;
    r.settled = true;
    aim.lerp(goal, ease);
    seat.lerp(eye, ease);
    controls.target.copy(aim);
    camera.position.copy(seat);
    camera.lookAt(aim);
    // Cây ngay sau lưng thì đục lưới để không che mất con vật.
    shared.uFocus.value.set(pose.x, pose.y, pose.z, 1);
    shared.uFocusDir.value.set(-Math.cos(look.yaw), -Math.sin(look.yaw));
    shared.uFocusWide.value = 0.5;
    // Nấp trong cỏ thì để cỏ đứng cao hơn, cho thấy là đang được che.
    const covered = sim.getState().selected?.can?.cover ?? 0;
    const part = steering.angle === null ? 1 - 0.55 * covered : 1;
    shared.uParting.value += (part - shared.uParting.value) * (1 - Math.exp(-dt * 5));
    mark.current?.position.set(goal.x, pose.y + 1.75 + Math.sin(shared.uTime.value * 3) * 0.05, goal.z);
  });
  // Dấu nhỏ trên đầu để không lẫn với những con khác lúc cỏ cao.
  return (
    <mesh ref={mark} rotation-x={Math.PI} renderOrder={2}>
      <coneGeometry args={[0.09, 0.16, 4]} />
      <meshBasicMaterial color="#fff6d8" transparent opacity={0.9} depthTest={false} />
    </mesh>
  );
}

