import { MapControls } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import type { PerspectiveCamera } from 'three';
import { SIZE, isRideable } from '../sim/config';
import type { Biome } from '../sim/biomes';
import type { Species } from '../sim/types';
import { MENU_WIDTH, narrow, sim, type WorldInfo } from '../worker/client';
import { Animals } from './Animals';
import { background, easeWeather, shared, updateAtmosphere } from './atmosphere';
import { Carrion } from './Carrion';
import { Fold } from './Fold';
import { Footprints } from './Footprints';
import { Overview } from './Overview';
import { Details } from './Details';
import { Plants } from './Plants';
import { Powers } from './Powers';
import { Quality, STEPS } from './quality';
import { Reflection } from './Reflection';
import { Rider } from './Rider';
import { RiverWater } from './RiverWater';
import { Selection } from './Selection';
import { Shadows } from './Shadows';
import { Lantern } from './Lantern';
import { Settler } from './Settler';
import { Shepherd } from './Shepherd';
import { Terrain } from './Terrain';
import { Weather } from './Weather';
import { Zones } from './Zones';

function Environment({ biome }: { biome: Biome }) {
  const version = useRef(-1);
  useFrame(({ scene }, dt) => {
    const { tick, previousTick } = sim.live;
    easeWeather(sim.live.weather, dt);
    updateAtmosphere(biome, previousTick + (tick - previousTick) * sim.progress(), shared.uTime.value + dt * sim.motionRate());
    scene.background = background;
    const { fields, scars, trails, fieldsVersion } = sim.live;
    if (fields && scars && trails && fieldsVersion !== version.current) {
      version.current = fieldsVersion;
      const texture = shared.uFields.value;
      (texture.image.data as Uint8Array).set(fields);
      texture.needsUpdate = true;
      const scar = shared.uScars.value;
      (scar.image.data as Uint8Array).set(scars);
      scar.needsUpdate = true;
      const trail = shared.uTrails.value;
      (trail.image.data as Uint8Array).set(trails);
      trail.needsUpdate = true;
    }
  });
  return null;
}

/** Máy vẽ không kịp thì giảm độ nét một chút thay vì để hình giật. */
function KeepSmooth({ onChange }: { onChange: (sharpness: number) => void }) {
  const quality = useRef(new Quality());
  useFrame((_, dt) => {
    if (quality.current.tick(dt)) onChange(STEPS[quality.current.step]);
  });
  return null;
}

/** Sang bản đồ khác thì đưa góc nhìn về vị trí ban đầu. */
function ResetView({ of }: { of: unknown }) {
  const controls = useThree((s) => s.controls) as { reset?: () => void } | null;
  useEffect(() => controls?.reset?.(), [controls, of]);
  return null;
}

/** Thanh bên mở thì dời tâm nhìn sang giữa phần bản đồ còn thấy. */
function MakeRoom() {
  const shift = useRef(0);
  const applied = useRef('');
  useFrame(({ camera, size }, dt) => {
    const want = sim.getState().menu && sim.getState().riding === null && !narrow() ? MENU_WIDTH / 2 : 0;
    shift.current += (want - shift.current) * (1 - Math.exp(-dt * 12));
    if (Math.abs(want - shift.current) < 0.5) shift.current = want;
    const key = `${shift.current} ${size.width} ${size.height}`;
    if (key === applied.current) return;
    applied.current = key;
    const eye = camera as PerspectiveCamera;
    if (shift.current) eye.setViewOffset(size.width, size.height, -shift.current, 0, size.width, size.height);
    else eye.clearViewOffset();
  });
  return null;
}

export function Valley({ world, overview, riding, species }: { world: WorldInfo; overview: boolean; riding: number | null; species: Species | null }) {
  const [sharpness, setSharpness] = useState(1);
  return (
    <Canvas
      flat
      dpr={Math.min(1.5, Math.max(1, window.devicePixelRatio)) * sharpness}
      camera={{ position: [0, 74, 98], fov: 36, near: 1, far: 400 }}
      // Hỏi lỗi shader buộc trình duyệt dừng lại chờ card đồ họa, gây khựng khi có vật mới hiện ra.
      onCreated={({ gl }) => void (gl.debug.checkShaderErrors = import.meta.env.DEV)}
    >
      <KeepSmooth onChange={setSharpness} />
      <MakeRoom />
      <Environment biome={world.biome} />
      {overview ? (
        <Overview />
      ) : (
        <>
          <group position={[-SIZE / 2, 0, -SIZE / 2]}>
            <Terrain world={world} />
            <RiverWater world={world} />
            <Plants world={world} />
            <Details world={world} />
            <Animals world={world} />
            <Footprints world={world} />
            {world.biome === 'snow' && <Carrion world={world} />}
            {world.fold !== null && <Fold world={world} fold={world.fold} />}
            {world.house && <Shepherd key={world.seed} world={world} house={world.house} />}
            {world.settler && <Settler key={`${world.seed}${world.biome}`} world={world} place={world.settler} />}
            {world.house && world.fold !== null && <Lantern world={world} fold={world.fold} />}
            <Selection />
            <Zones world={world} />
            <Weather world={world} />
            <Powers world={world} />
          </group>
          {riding !== null && species && isRideable(species) && <Rider key={riding} world={world} id={riding} species={species} />}
          <Shadows />
          <Reflection world={world} />
        </>
      )}
      <ResetView of={overview ? null : world} />
      <MapControls makeDefault enabled={riding === null} minDistance={riding === null ? 9 : 0} maxDistance={150} maxPolarAngle={1.35} dampingFactor={0.08} zoomSpeed={1.6} />
    </Canvas>
  );
}
