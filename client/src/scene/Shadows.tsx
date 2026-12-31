import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { SIZE } from '../sim/config';
import { SHADOW_LAYER, shared, sky } from './atmosphere';

const RESOLUTION = 2048;
const REACH = 120;
const center = new THREE.Vector3();
const toUv = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
const valleyOffset = new THREE.Matrix4().makeTranslation(-SIZE / 2, 0, -SIZE / 2);

/**
 * Vẽ độ sâu nhìn từ mặt trời (hoặc mặt trăng) vào một texture. Phải tự làm vì mọi vật liệu
 * đều là shader riêng: cây được phóng to trong vertex shader nên bóng phải dùng đúng shader đó.
 */
export function Shadows() {
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3 } | null;
  const { target, blank, sun } = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(RESOLUTION, RESOLUTION);
    target.depthTexture = new THREE.DepthTexture(RESOLUTION, RESOLUTION, THREE.UnsignedIntType);
    // Để card đồ họa tự so độ sâu và làm mượt mép bóng ngay khi đọc.
    const blank = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    blank.needsUpdate = true;
    for (const t of [target.depthTexture, blank]) {
      t.compareFunction = THREE.LessEqualCompare;
      t.minFilter = t.magFilter = THREE.LinearFilter;
    }
    const sun = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, REACH * 2);
    sun.layers.set(SHADOW_LAYER);
    return { target, blank, sun };
  }, []);

  useEffect(
    () => () => {
      shared.uShadowMap.value = null;
      target.depthTexture?.dispose();
      target.dispose();
      blank.dispose();
    },
    [target, blank],
  );

  useFrame(({ gl, scene, camera }) => {
    // Khung bóng ôm vừa vùng đang nhìn: nhìn gần thì bóng nét, nhìn xa thì phủ cả thung lũng.
    center.copy(controls?.target ?? center.set(0, 0, 0));
    const extent = THREE.MathUtils.clamp(camera.position.distanceTo(center) * 1.15, 14, 76);
    // Bóng nhích rất ít giữa hai khung, vẽ lại cách khung hình là đủ.
    if (sky.frame % 2 && shared.uShadowMap.value === target.depthTexture) return;
    if (extent > 60) center.multiplyScalar(1 - (extent - 60) / 16);
    sun.left = sun.bottom = -extent;
    sun.right = sun.top = extent;
    sun.position.copy(center).addScaledVector(shared.uSunDir.value, REACH);
    sun.lookAt(center);
    sun.updateProjectionMatrix();
    sun.updateMatrixWorld();

    // Texture đang được ghi thì không được đọc, nên tạm thay bằng texture trắng (không có bóng).
    shared.uShadowMap.value = blank;
    const { background } = scene;
    scene.background = null;
    shared.uDepthOnly.value = 1;
    gl.setRenderTarget(target);
    gl.clear();
    gl.render(scene, sun);
    gl.setRenderTarget(null);
    shared.uDepthOnly.value = 0;
    scene.background = background;

    shared.uShadowMap.value = target.depthTexture;
    shared.uShadowMatrix.value
      .copy(toUv)
      .multiply(sun.projectionMatrix)
      .multiply(sun.matrixWorldInverse)
      .multiply(valleyOffset);
    shared.uShadowTexel.value = 1 / RESOLUTION;
    shared.uShadowGrain.value = (extent * 2) / RESOLUTION;
  });
  return null;
}
