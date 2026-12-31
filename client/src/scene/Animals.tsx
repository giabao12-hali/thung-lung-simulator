import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { ALL_SPECIES, State } from '../sim/types';
import { sim, type WorldInfo } from '../worker/client';
import { ANIMAL_STRIDE as N } from '../worker/protocol';
import { CREATURES, Motion, loadCreatures, useCreatures, type Creature } from './creatures';
import { SHADOW_LAYER, shared } from './atmosphere';
import { coatOf, daylight } from '../sim/calendar';
import { SIZE, TICKS_PER_DAY } from '../sim/config';
import { groundY, riverY } from './ground';
import { drawn } from './drawn';
import { prints } from './Footprints';
import { furOf, hipOf, legsOf } from './figure';
import { pose, predict } from './Rider';
import { SIGHTS } from './sight';
import { animalFragment, animalVertex } from './shaders';

interface Look {
  max: number;
  scale: number;
  /** Độ cao nhún và độ nghiêng thân mỗi bước, cho model không có động tác đi */
  hop: number;
  rock: number;
  /** Lúc nằm thì thân hạ xuống chừng này, chân gập khuất trong cỏ */
  lie: number;
}
const LOOKS: Record<Creature, Look> = {
  rabbit: { max: 2500, scale: 1.15, hop: 0.26, rock: 0.22, lie: 0.06 },
  fox: { max: 300, scale: 1.0, hop: 0.08, rock: 0.06, lie: 0.3 },
  deer: { max: 800, scale: 0.88, hop: 0.12, rock: 0.07, lie: 0.68 },
  wolf: { max: 200, scale: 1.05, hop: 0.09, rock: 0.06, lie: 0.38 },
  sheep: { max: 200, scale: 1.05, hop: 0.1, rock: 0.07, lie: 0.22 },
  dog: { max: 30, scale: 0.95, hop: 0.1, rock: 0.07, lie: 0.42 },
  frog: { max: 900, scale: 1.1, hop: 0.34, rock: 0.16, lie: 0 },
  heron: { max: 150, scale: 0.95, hop: 0.02, rock: 0.03, lie: 0 },
  buffalo: { max: 150, scale: 1.02, hop: 0.05, rock: 0.03, lie: 0.5 },
  goat: { max: 250, scale: 1, hop: 0.08, rock: 0.05, lie: 0.42 },
  stag: { max: 400, scale: 0.88, hop: 0.12, rock: 0.07, lie: 0.75 },
  stork: { max: 150, scale: 0.95, hop: 0, rock: 0, lie: 0 },
};
void loadCreatures();
/** Cách camera xa hơn chừng này thì vẽ bản rút gọn */
const FAR = 32;
const LENS = 2.4;
/** Nhìn từ mắt: con cùng loài đứng sát chừng này thì che hết tầm nhìn; loài khác, nhất là con mồi, thì vẫn phải thấy */
const CROWD = 1.6;
const TOUCHING = 0.3;
const LOOK_AT = CREATURES.map((c) => LOOKS[c]);
const HIPS = CREATURES.map(hipOf);
const STAG = CREATURES.indexOf('stag');
const STORK = CREATURES.indexOf('stork');

export const animalMaterial = new THREE.ShaderMaterial({
  uniforms: { ...shared },
  vertexShader: animalVertex,
  fragmentShader: animalFragment,
});

const FLIGHT = 5.5;
/** Độ cao đang bay của từng con diệc, đổi dần để cất cánh và đáp xuống cho mượt */
const lift = new Map<number, number>();
const FROG = ALL_SPECIES.indexOf('frog');
const HERON = ALL_SPECIES.indexOf('heron');
const BUFFALO = ALL_SPECIES.indexOf('buffalo');
const RABBIT = ALL_SPECIES.indexOf('rabbit');
const FOX = ALL_SPECIES.indexOf('fox');
const DEER = ALL_SPECIES.indexOf('deer');
const motions = new Map<number, Motion>();
let frame = 0;
const previousAt = new Map<number, number>();
const dummy = new THREE.Object3D();
dummy.rotation.order = 'YXZ';

export function Animals({ world }: { world: WorldInfo }) {
  const meshes = useRef<(THREE.InstancedMesh | null)[]>([]);
  const models = useCreatures();
  const parts = useMemo(
    () =>
      // Nửa đầu là bản đầy đủ, nửa sau là bản nhìn xa, cùng thứ tự.
      [false, true].flatMap((distant) => CREATURES.map((name) => {
        const { material, clips, ...shapes } = models[name];
        const geometry = distant ? shapes.far : shapes.geometry;
        const [now, old] = [0, 1].map(() => new THREE.InstancedBufferAttribute(new Float32Array(LOOKS[name].max * 4), 4).setUsage(THREE.DynamicDrawUsage));
        geometry.setAttribute('aNow', now);
        geometry.setAttribute('aOld', old);
        const coat = new THREE.InstancedBufferAttribute(new Float32Array(LOOKS[name].max), 1).setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute('aCoat', coat);
        const glow = new THREE.InstancedBufferAttribute(new Float32Array(LOOKS[name].max), 1).setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute('aGlow', glow);
        const build = new THREE.InstancedBufferAttribute(new Float32Array(LOOKS[name].max * 2), 2).setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute('aBuild', build);
        return { name, geometry, material, clips, now, old, coat, glow, build };
      })),
    [models],
  );
  useEffect(() => {
    lift.clear();
    motions.clear();
  }, [world, models]);

  useFrame(({ camera }, dt) => {
    const { previous, current } = sim.live;
    // Vẽ trễ một nhịp mô phỏng để luôn nội suy giữa hai vị trí đã biết.
    const t = sim.progress();
    previousAt.clear();
    for (let o = 0; o < previous.length; o += N) previousAt.set(previous[o], o);

    const count = parts.map(() => 0);
    const half = SIZE / 2;
    drawn.count = 0;
    if (drawn.person) drawn.data.set(drawn.person, drawn.count++ * 4);
    const { riding } = sim.getState();
    const eyes = sim.seeing();
    const sight = eyes && sim.getState().view === 'own' ? SIGHTS[eyes] : null;
    // Đêm thì cả cảnh đã được nâng sáng, nên phần nổi lên phải bớt đi.
    const dim = 1 - 0.6 * (1 - daylight(sim.live.tick / TICKS_PER_DAY));
    frame++;
    const pace = dt * sim.motionRate();
    const day = sim.live.tick / TICKS_PER_DAY;
    for (let o = 0; o < current.length; o += N) {
      const id = current[o];
      const kind = current[o + 1];
      const look = LOOK_AT[kind];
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
        if (id === riding) {
          const led = predict(current[o + 2], current[o + 3], current[o + 4], current[o + 2] - px, current[o + 3] - pz, dt);
          [x, z, heading] = [led.x, led.z, led.heading];
        }
      }
      const running = state === State.Flee || state === State.Hunt || state === State.Guard;
      const low = state === State.Stalk;
      const size = current[o + 6] * look.scale;
      const lying = state === State.Rest || state === State.Hide;
      // Thỏ trong hang chỉ thò nửa người lên; ếch lặn hoặc vùi trong bùn chỉ còn hai mắt.
      // Chân dài hơn thì lúc nằm phải hạ thấp hơn.
      const legs = legsOf(current[o + 8]);
      const sink = state === State.Hide ? (kind === FROG ? 0.24 * size : 0.25) : lying ? (look.lie + (look.lie && HIPS[kind] * legs)) * size : 0;
      // Trên hồ thì đứng trên mặt băng chứ không phải dưới đáy.
      const onRiver = world.river[Math.floor(z) * SIZE + Math.floor(x)] === 1;
      const ground = groundY(world, x, z);
      let y = Math.max(ground, shared.uLake.value + 0.03, onRiver ? riverY(world, x, z) + shared.uRiver.value + 0.03 : 0);
      // Trâu ngâm mình ngang bụng, diệc lội tới gối.
      if (ground < -0.1 && (kind === BUFFALO || kind === HERON)) y = Math.max(ground, y - (kind === BUFFALO ? 0.55 : 0.4) * size);
      let aloft = 0;
      if (kind === HERON) {
        aloft = lift.get(id) ?? 0;
        const goal = current[o + 7] ? 1 : 0;
        aloft += (goal - aloft) * Math.min(1, dt * sim.motionRate() * (goal ? 1.6 : 3));
        if (aloft < 0.01) aloft = 0;
        lift.set(id, aloft);
        y += aloft * FLIGHT;
      }
      const snowy = shared.uSnow.value > 0.12 || ground > shared.uSnowline.value + 1;
      prints.walk(id, ALL_SPECIES[kind], x, z, size, snowy && !onRiver && !aloft && ground > shared.uLake.value);
      // Hươu đực có gạc và diệc đang bay dùng model riêng.
      const shape = kind === DEER && current[o + 7] ? STAG : aloft > 0.06 ? STORK : kind;
      const away = Math.hypot(x - half - camera.position.x, y - camera.position.y, z - half - camera.position.z);
      // Đứng sát ống kính lúc đang nhập vai thì che hết màn hình, nên không vẽ.
      if (riding !== null && id !== riding && (eyes ? Math.hypot(x - half - camera.position.x, z - half - camera.position.z) < (ALL_SPECIES[kind] === eyes ? CROWD : TOUCHING) : away < LENS)) continue;
      if (id === riding) {
        pose.y = y;
        pose.size = current[o + 6];
        // Nhìn từ mắt thì không thấy thân mình.
        if (eyes) continue;
      }
      const part = away > FAR ? shape + CREATURES.length : shape;
      const mesh = meshes.current[part];
      const at = count[part];
      if (!mesh || at >= LOOK_AT[shape].max) continue;
      count[part]++;
      drawn.data.set([id, x, y, z], drawn.count++ * 4);

      const { clips, now, old, coat, glow, build } = parts[part];
      coat.array[at] = world.biome === 'snow' && (kind === RABBIT || kind === FOX) ? 1 + coatOf(id, day) : 0;
      build.array[at * 2] = legs;
      build.array[at * 2 + 1] = furOf(current[o + 9]);
      const eating = state === State.Eat || state === State.Drink;
      const gait = moving ? ((running && clips.run) || clips.walk) : null;
      const clip = clips.fly ?? gait ?? (eating && !moving ? clips.eat : null) ?? clips.idle ?? null;
      let motion = motions.get(id);
      if (motion?.shape !== shape) {
        motions.set(id, (motion = new Motion(x, z, id, shape)));
        motion.sink = sink;
      }
      motion.sink += (sink - motion.sink) * Math.min(1, pace * 5);
      motion.seen = frame;
      const stands = !sight ? 0 : eyes === 'heron' ? (kind === FROG ? 0.8 : 0) : moving ? Math.max(0, Math.min(1, (sight.motion - away) / 6)) * 0.8 * dim : 0;
      motion.glow += (stands - motion.glow) * (1 - Math.exp(-dt * 4));
      glow.array[at] = motion.glow;
      motion.step(clip, Math.hypot(x - motion.x, z - motion.z), size, pace);
      motion.x = x;
      motion.z = z;
      motion.write(now.array as Float32Array, old.array as Float32Array, at);

      // Model không có động tác thì nhún và nghiêng cả thân.
      const beat = shared.uTime.value * (running ? 15 : 9) + id;
      const stiff = moving && !gait && shape !== STORK;
      const hop = stiff ? Math.abs(Math.sin(beat)) * look.hop * (low ? 0.3 : 1) : 0;
      // Cáo tuyết bật lên cao rồi cắm đầu xuống.
      let jump = 0;
      if (kind === FOX && current[o + 7]) {
        const before = p !== undefined ? previous[p + 7] : 0;
        jump = before < current[o + 7] ? before + (current[o + 7] - before) * t : current[o + 7];
      }
      dummy.position.set(x, y + Math.sin(jump * Math.PI) * 1.15 * size + hop - motion.sink + (shape === STORK ? 0.7 * size : 0), z);
      dummy.rotation.y = -heading;
      dummy.rotation.z = jump
        ? Math.cos(jump * Math.PI) * 0.95
        : stiff
        ? Math.cos(beat) * look.rock
        : eating && !moving && !clips.eat
          ? -0.22 - Math.sin(shared.uTime.value * 5 + id) * 0.05
          : 0;
      dummy.scale.set(size, size * (low ? 0.85 : 1), size);
      dummy.updateMatrix();
      mesh.setMatrixAt(at, dummy.matrix);
    }
    // Quên những con đã chết hoặc ở bản đồ khác.
    if (motions.size > drawn.count * 1.5 + 50) {
      for (const [id, m] of motions) if (m.seen !== frame) motions.delete(id), lift.delete(id);
    }
    meshes.current.forEach((mesh, k) => {
      if (!mesh) return;
      mesh.count = count[k];
      if (!count[k]) return;
      // Chỉ gửi phần đang dùng: bảng vị trí chừa chỗ cho hàng nghìn con.
      for (const a of [mesh.instanceMatrix, parts[k].now, parts[k].old, parts[k].coat, parts[k].glow, parts[k].build]) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, count[k] * a.itemSize);
        a.needsUpdate = true;
      }
    });
  });

  return parts.map(({ name, geometry, material }, k) => (
    <instancedMesh
      key={`${name}-${geometry.uuid}`}
      ref={(m) => {
        meshes.current[k] = m;
        m?.layers.enable(SHADOW_LAYER);
      }}
      args={[geometry, material, LOOKS[name].max]}
      dispose={null}
      frustumCulled={false}
    />
  ));
}
