import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { SIZE, TICKS_PER_DAY } from '../sim/config';
import { sim, type WorldInfo } from '../worker/client';
import { shared } from './atmosphere';
import { fadeOf, PRINT_STRIDE, Prints } from './prints';
import { fadeFragment, fadeVertex, printFragment, printVertex } from './shaders';

/** Animals gọi `prints.walk` cho từng con, ở đây chỉ in ra ảnh */
export const prints = new Prints(1500);
/** Ảnh dấu chân phủ cả thung lũng; máy cảm ứng thường yếu hơn nên dùng ảnh nhỏ hơn */
const DETAIL = matchMedia('(pointer: coarse)').matches ? 2048 : 3072;
/** Ảnh chỉ có 256 mức, nên gom đủ chừng này mới làm mờ một lượt */
const LEAST = 4 / 255;

function build() {
  const target = new THREE.WebGLRenderTarget(DETAIL, DETAIL, { format: THREE.RedFormat, depthBuffer: false });
  const quad = new THREE.PlaneGeometry(2, 2);
  const stamps = new THREE.InstancedBufferGeometry();
  stamps.index = quad.index;
  stamps.setAttribute('position', quad.attributes.position);
  const data = new THREE.InstancedInterleavedBuffer(prints.data, PRINT_STRIDE).setUsage(THREE.DynamicDrawUsage);
  stamps.setAttribute('aSpot', new THREE.InterleavedBufferAttribute(data, 3, 0));
  stamps.setAttribute('aSize', new THREE.InterleavedBufferAttribute(data, 2, 3));
  const flat = { depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor } as const;
  const stampMaterial = new THREE.ShaderMaterial({ ...flat, blendEquation: THREE.MaxEquation, uniforms: { uSize: { value: SIZE } }, vertexShader: printVertex, fragmentShader: printFragment, side: THREE.DoubleSide });
  const fadeMaterial = new THREE.ShaderMaterial({ ...flat, blendEquation: THREE.ReverseSubtractEquation, uniforms: { uFade: { value: 0 } }, vertexShader: fadeVertex, fragmentShader: fadeFragment });
  const fade = new THREE.Mesh(quad, fadeMaterial);
  const stamp = new THREE.Mesh(stamps, stampMaterial);
  fade.frustumCulled = stamp.frustumCulled = false;
  fade.renderOrder = 0;
  stamp.renderOrder = 1;
  const scene = new THREE.Scene();
  scene.add(fade, stamp);
  return { target, quad, stamps, data, fade, stamp, fadeMaterial, stampMaterial, scene, eye: new THREE.Camera(), fresh: true, tick: -1, owed: 0 };
}

/** In dấu chân mới vào ảnh và làm mờ dấu cũ. Phải đứng sau Animals để nhận dấu của đúng khung hình này. */
export function Footprints({ world }: { world: WorldInfo }) {
  const sheet = useMemo(build, [world]);
  useEffect(() => {
    prints.clear();
    shared.uPrints.value = sheet.target.texture;
    return () => {
      shared.uPrints.value = null;
      for (const x of [sheet.target, sheet.quad, sheet.stamps, sheet.fadeMaterial, sheet.stampMaterial]) x.dispose();
    };
  }, [sheet]);

  useFrame(({ gl }) => {
    const { tick } = sim.live;
    if (sheet.tick >= 0) sheet.owed += fadeOf((tick - sheet.tick) / TICKS_PER_DAY, shared.uSnowfall.value);
    sheet.tick = tick;
    sheet.fade.visible = sheet.owed >= LEAST;
    sheet.stamp.visible = prints.count > 0;
    if (sheet.fade.visible) {
      sheet.fadeMaterial.uniforms.uFade.value = Math.min(1, sheet.owed);
      sheet.owed = 0;
    }
    if (sheet.fade.visible || sheet.stamp.visible || sheet.fresh) {
      sheet.stamps.instanceCount = prints.count;
      sheet.data.clearUpdateRanges();
      sheet.data.addUpdateRange(0, prints.count * PRINT_STRIDE);
      sheet.data.needsUpdate = true;
      const { autoClear } = gl;
      gl.autoClear = false;
      gl.setRenderTarget(sheet.target);
      if (sheet.fresh) gl.clear();
      sheet.fresh = false;
      gl.render(sheet.scene, sheet.eye);
      gl.setRenderTarget(null);
      gl.autoClear = autoClear;
    }
    prints.flush();
  });
  return null;
}
