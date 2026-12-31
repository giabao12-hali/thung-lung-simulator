import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { SIZE } from '../sim/config';
import { sim, type WorldInfo } from '../worker/client';
import { tileY } from './ground';
import { SHADOW_LAYER, shared, sky } from './atmosphere';

/** Ảnh soi bóng nhỏ hơn màn hình nhiều: mặt nước gợn nên không cần nét. */
const SCALE = 0.34;
const WIDEST = 640;
/** Mặt hồ không bao giờ dâng cao hơn mức này */
const SHORE = 0.6;
const toUv = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
const valleyOffset = new THREE.Matrix4().makeTranslation(-SIZE / 2, 0, -SIZE / 2);
const buffer = new THREE.Vector2();
const ahead = new THREE.Vector3();
const eye = new THREE.Vector3();
const oldClear = new THREE.Color();
const plane = new THREE.Plane();
const clip = new THREE.Vector4();
const corner = new THREE.Vector4();
const view = new THREE.Frustum();
const toClip = new THREE.Matrix4();

/** Khung bao quanh phần đất thấp hơn mặt hồ lúc đầy nhất, theo tọa độ của cảnh */
function lakeBox(world: WorldInfo) {
  const box = new THREE.Box3();
  const at = new THREE.Vector3();
  for (let i = 0; i < SIZE * SIZE; i++) {
    const [x, y] = [i % SIZE, Math.floor(i / SIZE)];
    if (tileY(world, x, y) < SHORE) box.expandByPoint(at.set(x - SIZE / 2, 0, y - SIZE / 2));
  }
  return box.isEmpty() ? box : box.expandByVector(at.set(2, SHORE, 2));
}

/** Cắt bỏ mọi thứ nằm dưới mặt nước bằng cách nghiêng mặt cắt gần của camera (cách của Lengyel). */
function clipBelow(camera: THREE.PerspectiveCamera, level: number) {
  plane.normal.set(0, 1, 0);
  plane.constant = -level;
  plane.applyMatrix4(camera.matrixWorldInverse);
  clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
  const e = camera.projectionMatrix.elements;
  corner.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
  clip.multiplyScalar(2 / clip.dot(corner));
  e[2] = clip.x;
  e[6] = clip.y;
  e[10] = clip.z + 1;
  e[14] = clip.w;
}

/**
 * Vẽ núi, cây và con vật nhìn từ dưới mặt hồ lên vào một ảnh nhỏ để mặt nước soi bóng.
 * Dùng chung lớp với những thứ đổ bóng; trời và mây do shader của nước tự tính.
 */
export function Reflection({ world }: { world: WorldInfo }) {
  const lake = useMemo(() => lakeBox(world), [world]);
  const { target, mirror } = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    const mirror = new THREE.PerspectiveCamera();
    mirror.layers.set(SHADOW_LAYER);
    return { target, mirror };
  }, []);
  useEffect(
    () => () => {
      shared.uMirror.value = null;
      shared.uMirrorOn.value = 0;
      target.dispose();
    },
    [target],
  );

  useFrame(({ gl, scene, camera }) => {
    // Hồ đóng băng kín thì không còn gì để soi.
    if (sim.live.weather.ice > 0.97) return void (shared.uMirrorOn.value = 0);
    // Hồ nằm ngoài khung nhìn thì khỏi vẽ.
    camera.updateMatrixWorld();
    if (!view.setFromProjectionMatrix(toClip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)).intersectsBox(lake)) return void (shared.uMirrorOn.value = 0);
    // Vẽ thưa và chỉ ở khung hình lẻ, vì khung chẵn dành cho bóng đổ. Ma trận đi kèm ảnh
    // nên bóng soi vẫn nằm đúng chỗ khi xoay camera.
    if (sky.frame % (camera.position.y > 40 ? 4 : 2) !== 1 && shared.uMirrorOn.value) return;
    gl.getDrawingBufferSize(buffer);
    const k = Math.min(SCALE, WIDEST / buffer.x);
    const [w, h] = [Math.max(1, Math.round(buffer.x * k)), Math.max(1, Math.round(buffer.y * k))];
    if (target.width !== w || target.height !== h) target.setSize(w, h);

    const level = shared.uLake.value;
    eye.setFromMatrixPosition(camera.matrixWorld);
    camera.getWorldDirection(ahead).add(eye);
    mirror.position.set(eye.x, 2 * level - eye.y, eye.z);
    mirror.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    mirror.up.y *= -1;
    mirror.lookAt(ahead.x, 2 * level - ahead.y, ahead.z);
    mirror.updateMatrixWorld();
    mirror.projectionMatrix.copy(camera.projectionMatrix);
    // Ảnh soi lật trái phải, nên phần dời ngang của góc nhìn cũng phải đảo chiều.
    mirror.projectionMatrix.elements[8] *= -1;
    shared.uMirrorMatrix.value.copy(toUv).multiply(mirror.projectionMatrix).multiply(mirror.matrixWorldInverse).multiply(valleyOffset);
    clipBelow(mirror, level - 0.04);
    mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();

    const { background } = scene;
    const alpha = gl.getClearAlpha();
    gl.getClearColor(oldClear);
    scene.background = null;
    gl.setClearColor(0, 0);
    gl.setRenderTarget(target);
    gl.clear();
    gl.render(scene, mirror);
    gl.setRenderTarget(null);
    gl.setClearColor(oldClear, alpha);
    scene.background = background;
    shared.uMirror.value = target.texture;
    shared.uMirrorOn.value = 1;
  });
  return null;
}
