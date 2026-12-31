import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { SPIRIT, TICKS_PER_DAY } from '../sim/config';
import { powerOf } from '../sim/powerlist';
import { Rng } from '../sim/rng';
import type { Miracle } from '../sim/types';
import { sim, type WorldInfo } from '../worker/client';
import { shared } from './atmosphere';
import { groundUnder, groundY } from './ground';

const SIDES = 72;
const MAX = 6;
const DROPS = 500;
/** Độ cao đám mây mưa, và quãng đường sao băng bay tới */
const CLOUD = 11;
const FROM = new THREE.Vector3(-46, 60, -30);
const BURST_MS = 1100;
/** Các phép nhạt dần trong chừng này tick cuối */
const FADE = 20;

const flat = (color: string, opacity: number, extra: THREE.MeshBasicMaterialParameters = {}) =>
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, ...extra });

/** Dải tròn nằm sát mặt đất, uốn theo dốc. */
function band() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SIDES + 1) * 6), 3));
  const index: number[] = [];
  for (let k = 0; k < SIDES; k++) index.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 2, k * 2 + 1, k * 2 + 3);
  g.setIndex(index);
  return g;
}

function drape(mesh: THREE.Mesh, world: WorldInfo, x: number, y: number, r: number, width: number) {
  const p = mesh.geometry.attributes.position as THREE.BufferAttribute;
  for (let k = 0; k <= SIDES; k++) {
    const a = (k / SIDES) * Math.PI * 2;
    for (const [side, at] of [Math.max(0, r - width), r].entries()) {
      const px = x + Math.cos(a) * at;
      const py = y + Math.sin(a) * at;
      p.setXYZ(k * 2 + side, px, Math.max(0, groundY(world, px, py)) + 0.18, py);
    }
  }
  p.needsUpdate = true;
  mesh.visible = true;
}

const ring = (color: string) => {
  const m = new THREE.Mesh(band(), flat(color, 0.9, { depthTest: false }));
  m.frustumCulled = false;
  m.renderOrder = 5;
  m.visible = false;
  return m;
};

/** Đám mây low poly kèm màn mưa bên dưới */
function rainCloud() {
  const group = new THREE.Group();
  const rng = new Rng(5);
  // Mặt trên sáng, mặt dưới xám; màu chung đổi theo nắng và trăng.
  const puff = new THREE.IcosahedronGeometry(1, 1);
  const normal = puff.attributes.position.clone();
  const shade = new Float32Array(normal.count * 3);
  for (let v = 0; v < normal.count; v += 3) {
    const up = (normal.getY(v) + normal.getY(v + 1) + normal.getY(v + 2)) / 3;
    shade.fill(0.8 + up * 0.22, v * 3, v * 3 + 9);
  }
  puff.setAttribute('color', new THREE.BufferAttribute(shade, 3));
  const cloud = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true });
  for (let k = 0; k < 11; k++) {
    const m = new THREE.Mesh(puff, cloud);
    const a = k * 2.4;
    const d = Math.sqrt(k / 11) * 0.72;
    m.position.set(Math.cos(a) * d, 0, Math.sin(a) * d);
    const size = rng.range(0.24, 0.36);
    m.scale.set(size, size * 0.62, size);
    group.add(m);
  }
  const seed = Float32Array.from({ length: DROPS * 3 }, () => rng.next());
  const drops = new THREE.LineSegments(
    new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(DROPS * 6), 3)),
    new THREE.LineBasicMaterial({ color: '#cfe6f7', transparent: true, opacity: 0.6, depthWrite: false }),
  );
  drops.frustumCulled = false;
  drops.renderOrder = 4;
  return { group, cloud, drops, seed };
}

const WISPS = 26;
/** Các mảng sương mờ là là mặt đất, trôi chậm quanh chỗ người chơi thả xuống */
function mistBank(map: THREE.Texture) {
  const group = new THREE.Group();
  const paint = new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false });
  for (let k = 0; k < WISPS; k++) {
    const m = new THREE.Sprite(paint);
    m.renderOrder = 4;
    group.add(m);
  }
  group.visible = false;
  return { group, paint };
}

function softDot() {
  const n = 64;
  const data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const far = Math.hypot((i % n) - 31.5, Math.floor(i / n) - 31.5) / 31.5;
    data.set([255, 255, 255, Math.max(0, 1 - far) ** 1.5 * 255], i * 4);
  }
  const t = new THREE.DataTexture(data, n, n);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Quả cầu lửa và vệt đuôi; đuôi hướng về phía sao băng bay tới. */
function fireball() {
  const group = new THREE.Group();
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1, 0), new THREE.MeshBasicMaterial({ color: '#fff0c2' }));
  const cone = new THREE.ConeGeometry(1, 13, 7, 1, true).translate(0, 6.5, 0);
  const tail = new THREE.Mesh(cone, flat('#ff9a4a', 0.75));
  tail.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), FROM.clone().normalize());
  // Vẽ sau mặt hồ, kẻo nước đè lên vệt đuôi.
  tail.renderOrder = 5;
  group.add(head, tail);
  group.visible = false;
  return group;
}

function build() {
  const root = new THREE.Group();
  const aim = ring('#ffffff');
  const bursts = Array.from({ length: MAX }, () => ring('#ffffff'));
  const marks = Array.from({ length: MAX }, () => ring('#ffffff'));
  const domes = Array.from({ length: MAX }, () => {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), flat('#c3b1ff', 0.13));
    m.visible = false;
    m.renderOrder = 4;
    return m;
  });
  const rains = Array.from({ length: MAX }, rainCloud);
  const balls = Array.from({ length: MAX }, fireball);
  const dot = softDot();
  const mists = Array.from({ length: MAX }, () => mistBank(dot));
  for (const m of mists) root.add(m.group);
  for (const r of rains) root.add(r.group, r.drops);
  root.add(aim, ...bursts, ...marks, ...domes, ...balls);
  return { root, aim, bursts, marks, domes, rains, balls, mists, dot };
}

function release(root: THREE.Object3D) {
  root.traverse((o) => {
    const { geometry, material } = o as Partial<THREE.Mesh>;
    geometry?.dispose();
    (material as THREE.Material | undefined)?.dispose();
  });
}

/** Vòng nhắm và hiệu ứng của các quyền năng */
export function Powers({ world }: { world: WorldInfo }) {
  const { gl } = useThree();
  const scene = useMemo(build, []);
  useEffect(() => () => {
    release(scene.root);
    scene.dot.dispose();
  }, [scene]);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const time = useRef(0);

  useEffect(() => {
    const el = gl.domElement;
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      pointer.current = { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: 1 - ((e.clientY - r.top) / r.height) * 2 };
    };
    const onLeave = () => (pointer.current = null);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerleave', onLeave);
    return () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
    };
  }, [gl]);

  useFrame(({ camera }, dt) => {
    time.current += Math.min(0.1, dt) * sim.motionRate();
    const { aim, bursts, marks, domes, rains, balls, mists } = scene;
    for (const o of [aim, ...bursts, ...marks, ...domes, ...balls]) o.visible = false;
    for (const r of rains) r.group.visible = r.drops.visible = false;

    for (const m of mists) m.group.visible = false;

    const { aiming } = sim.getState();
    const { miracles, casts, tick, previousTick } = sim.live;
    const power = aiming && powerOf(aiming);
    if (power?.aim === 'ground' && pointer.current) {
      const at = groundUnder(world, camera, pointer.current.x, pointer.current.y);
      if (at) {
        (aim.material as THREE.MeshBasicMaterial).color.set(power.color);
        drape(aim, world, at.x, at.y, power.radius, 0.3);
      }
    }

    const now = previousTick + (tick - previousTick) * sim.progress();
    miracles.slice(0, MAX).forEach((m: Miracle, k) => {
      const left = m.until - now;
      if (left <= 0) return;
      const whole = (m.kind === 'rain' ? SPIRIT.rainDays : m.kind === 'mist' ? SPIRIT.mistDays : SPIRIT.wardDays) * TICKS_PER_DAY;
      const strength = Math.min(1, left / FADE, (whole - left) / 8 + 0.1);
      const base = Math.max(0, groundY(world, m.x, m.y));
      const paint = marks[k].material as THREE.MeshBasicMaterial;
      if (m.kind === 'meteor') {
        const far = left / SPIRIT.meteorTicks;
        balls[k].position.set(m.x, base, m.y).addScaledVector(FROM, far);
        balls[k].visible = true;
        paint.color.set(powerOf('meteor').color);
        paint.opacity = 0.4 + (1 - far) * 0.5;
        drape(marks[k], world, m.x, m.y, m.r, 0.25);
      } else if (m.kind === 'ward') {
        paint.color.set(powerOf('ward').color);
        paint.opacity = 0.75 * strength;
        drape(marks[k], world, m.x, m.y, m.r, 0.22);
        domes[k].position.set(m.x, base, m.y);
        domes[k].scale.setScalar(m.r);
        (domes[k].material as THREE.MeshBasicMaterial).opacity = (0.12 + Math.sin(time.current * 1.6) * 0.025) * strength;
        domes[k].visible = true;
      } else if (m.kind === 'mist') {
        const { group, paint: fog } = mists[k];
        fog.opacity = 0.62 * strength;
        fog.color.copy(shared.uSunColor.value).multiplyScalar(0.45).add(shared.uSkyColor.value).multiplyScalar(0.8);
        group.children.forEach((wisp, n) => {
          const a = n * 2.4 + time.current * 0.02 * (n % 2 ? 1 : -1);
          const r = Math.sqrt((n + 0.5) / WISPS) * m.r * 0.9;
          const [x, z] = [m.x + Math.cos(a) * r, m.y + Math.sin(a) * r];
          wisp.position.set(x, Math.max(0, groundY(world, x, z)) + 1 + Math.sin(time.current * 0.3 + n) * 0.25, z);
          wisp.scale.set(m.r * 0.85, m.r * 0.42, 1);
        });
        group.visible = true;
      } else {
        const { group, cloud, drops, seed } = rains[k];
        group.position.set(m.x, base + CLOUD, m.y);
        group.scale.setScalar(m.r * (0.45 + strength * 0.35));
        cloud.opacity = strength;
        cloud.color.copy(shared.uSkyColor.value).multiplyScalar(0.75).add(paint.color.copy(shared.uSunColor.value).multiplyScalar(0.4));
        (drops.material as THREE.LineBasicMaterial).opacity = 0.55 * strength;
        const p = drops.geometry.attributes.position as THREE.BufferAttribute;
        for (let d = 0; d < DROPS; d++) {
          const a = seed[d * 3] * Math.PI * 2;
          const r = Math.sqrt(seed[d * 3 + 1]) * m.r * 0.95;
          const y = base + CLOUD * (1 - ((time.current * 1.5 + seed[d * 3 + 2]) % 1));
          const [x, z] = [m.x + Math.cos(a) * r, m.y + Math.sin(a) * r];
          p.setXYZ(d * 2, x, y, z);
          p.setXYZ(d * 2 + 1, x, y + 0.7, z);
        }
        p.needsUpdate = true;
        group.visible = drops.visible = true;
      }
    });

    // Vòng sáng lan ra ở chỗ vừa dùng; với sao băng thì đợi lúc chạm đất.
    casts.slice(-MAX).forEach((c, k) => {
      const wait = c.power === 'meteor' ? (SPIRIT.meteorTicks / 10) * 1000 : 0;
      const t = (performance.now() - c.at - wait) / BURST_MS;
      if (t < 0 || t > 1) return;
      const { radius, color } = powerOf(c.power);
      const paint = bursts[k].material as THREE.MeshBasicMaterial;
      paint.color.set(color);
      paint.opacity = (1 - t) * 0.95;
      const reach = Math.max(2, radius) * (c.power === 'meteor' ? 1.8 : 1.1);
      drape(bursts[k], world, c.x, c.y, reach * (1 - (1 - t) ** 3), reach * 0.22 * (1 - t) + 0.1);
    });
  });

  return <primitive object={scene.root} />;
}
