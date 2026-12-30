import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { YARD } from '../sim/obstacles';

type Vec = [number, number, number];

export function piece(g: THREE.BufferGeometry, color: string, at: Vec, scale: Vec = [1, 1, 1], tilt = 0) {
  const out = g.index ? g.toNonIndexed() : g;
  out.scale(...scale);
  out.rotateZ(tilt);
  out.translate(...at);
  out.deleteAttribute('uv');
  out.computeVertexNormals();
  const c = new THREE.Color(color);
  const n = out.attributes.position.count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
  out.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  return out;
}

const ball = (detail = 1) => new THREE.IcosahedronGeometry(1, detail);
const cone = () => new THREE.ConeGeometry(1, 1, 5);
const both = (make: (side: number) => THREE.BufferGeometry) => [make(1), make(-1)];

/** Các mô hình đều quay mặt về +X, chân ở y = 0. */
export const rabbitGeometry = mergeGeometries([
  piece(ball(), '#b8977a', [-0.05, 0.24, 0], [0.3, 0.23, 0.2]),
  piece(ball(), '#c4a587', [0.25, 0.4, 0], [0.15, 0.14, 0.13]),
  ...both((s) => piece(ball(0), '#a78468', [0.17, 0.64, s * 0.06], [0.045, 0.19, 0.035], 0.25)),
  piece(ball(0), '#f6efe4', [-0.36, 0.28, 0], [0.09, 0.09, 0.09]),
  ...both((s) => piece(ball(0), '#a78468', [-0.12, 0.09, s * 0.15], [0.17, 0.09, 0.06])),
  ...both((s) => piece(ball(0), '#1d1510', [0.32, 0.44, s * 0.11], [0.025, 0.03, 0.02])),
]);

export const foxGeometry = mergeGeometries([
  piece(ball(), '#cf6326', [0, 0.48, 0], [0.5, 0.2, 0.19]),
  piece(ball(), '#d86d2c', [0.52, 0.68, 0], [0.19, 0.17, 0.18]),
  piece(cone(), '#f3e4d2', [0.74, 0.62, 0], [0.09, 0.24, 0.09], -Math.PI / 2),
  piece(ball(0), '#1d1510', [0.86, 0.62, 0], [0.03, 0.03, 0.03]),
  ...both((s) => piece(cone(), '#5b2a14', [0.46, 0.88, s * 0.11], [0.07, 0.2, 0.05])),
  piece(ball(), '#c85c22', [-0.68, 0.46, 0], [0.34, 0.12, 0.12], -0.3),
  piece(ball(0), '#f6efe4', [-0.97, 0.56, 0], [0.13, 0.09, 0.09], -0.3),
  ...[0.3, -0.3].flatMap((x) =>
    both((s) => piece(new THREE.CylinderGeometry(0.045, 0.035, 0.42, 5), '#43200f', [x, 0.2, s * 0.1])),
  ),
]);

export const deerGeometry = mergeGeometries([
  piece(ball(), '#9a6a40', [0, 0.92, 0], [0.55, 0.26, 0.23]),
  piece(ball(0), '#e9dcc4', [-0.5, 0.98, 0], [0.1, 0.13, 0.1]),
  piece(new THREE.CylinderGeometry(0.09, 0.14, 0.6, 6), '#94643b', [0.55, 1.22, 0], [1, 1, 1], -0.5),
  piece(ball(), '#a37348', [0.74, 1.52, 0], [0.2, 0.12, 0.11], -0.25),
  piece(ball(0), '#2a1a10', [0.93, 1.46, 0], [0.04, 0.045, 0.05]),
  ...both((s) => piece(cone(), '#8a5b35', [0.6, 1.64, s * 0.14], [0.05, 0.2, 0.04], 0.5)),
  ...[0.36, -0.36].flatMap((x) =>
    both((s) => piece(new THREE.CylinderGeometry(0.055, 0.035, 0.8, 5), '#6e4727', [x, 0.4, s * 0.13])),
  ),
]);

/** Gạc hươu đực, vẽ riêng: một nhánh chính và hai nhánh phụ mỗi bên. */
export const antlerGeometry = mergeGeometries([
  ...both((s) => piece(new THREE.CylinderGeometry(0.018, 0.03, 0.52, 4), '#d8c39c', [0.6, 1.86, s * 0.12], [1, 1, 1], 0.3)),
  ...both((s) => piece(new THREE.CylinderGeometry(0.012, 0.02, 0.26, 4), '#d8c39c', [0.67, 1.92, s * 0.12], [1, 1, 1], -0.7)),
  ...both((s) => piece(new THREE.CylinderGeometry(0.012, 0.02, 0.22, 4), '#d8c39c', [0.43, 2.06, s * 0.12], [1, 1, 1], 1.0)),
]);

export const wolfGeometry = mergeGeometries([
  piece(ball(), '#6d7178', [0, 0.66, 0], [0.62, 0.25, 0.23]),
  piece(ball(), '#565a62', [0.32, 0.74, 0], [0.32, 0.27, 0.26]),
  piece(ball(), '#7a7e85', [0.7, 0.92, 0], [0.22, 0.18, 0.18]),
  piece(cone(), '#a9abad', [0.96, 0.86, 0], [0.1, 0.3, 0.1], -Math.PI / 2),
  piece(ball(0), '#15161a', [1.1, 0.87, 0], [0.035, 0.035, 0.035]),
  ...both((s) => piece(cone(), '#3c3f46', [0.62, 1.12, s * 0.11], [0.07, 0.2, 0.05])),
  piece(ball(), '#5b5f67', [-0.75, 0.55, 0], [0.34, 0.1, 0.1], 0.45),
  ...[0.38, -0.38].flatMap((x) =>
    both((s) => piece(new THREE.CylinderGeometry(0.06, 0.045, 0.56, 5), '#4a4d55', [x, 0.28, s * 0.13])),
  ),
]);

export const sheepGeometry = mergeGeometries([
  piece(ball(), '#efe8d8', [0, 0.62, 0], [0.48, 0.34, 0.34]),
  piece(ball(0), '#f6f1e5', [-0.26, 0.74, 0.1], [0.24, 0.2, 0.22]),
  piece(ball(0), '#e6dfcd', [0.18, 0.76, -0.1], [0.25, 0.2, 0.22]),
  piece(ball(0), '#f6f1e5', [0.38, 0.86, 0], [0.17, 0.14, 0.15]),
  piece(ball(), '#3b332d', [0.56, 0.76, 0], [0.17, 0.13, 0.11], -0.45),
  ...both((s) => piece(ball(0), '#3b332d', [0.44, 0.82, s * 0.17], [0.05, 0.04, 0.1])),
  piece(ball(0), '#efe8d8', [-0.5, 0.62, 0], [0.09, 0.13, 0.08]),
  ...[0.24, -0.24].flatMap((x) =>
    both((s) => piece(new THREE.CylinderGeometry(0.05, 0.04, 0.36, 5), '#3b332d', [x, 0.18, s * 0.15])),
  ),
]);

/** Chó chăn cừu: lưng đen, cổ và chót đuôi trắng */
export const dogGeometry = mergeGeometries([
  piece(ball(), '#26262b', [0, 0.56, 0], [0.5, 0.21, 0.19]),
  piece(ball(), '#f4f0e8', [0.36, 0.6, 0], [0.2, 0.22, 0.2]),
  piece(ball(), '#26262b', [0.57, 0.82, 0], [0.18, 0.16, 0.17]),
  piece(cone(), '#f4f0e8', [0.77, 0.77, 0], [0.085, 0.24, 0.08], -Math.PI / 2),
  piece(ball(0), '#141216', [0.89, 0.78, 0], [0.03, 0.03, 0.03]),
  ...both((s) => piece(cone(), '#1b1a1f', [0.5, 0.99, s * 0.1], [0.07, 0.13, 0.05], 0.35)),
  piece(ball(), '#26262b', [-0.58, 0.6, 0], [0.26, 0.09, 0.09], -0.5),
  piece(ball(0), '#f4f0e8', [-0.8, 0.72, 0], [0.09, 0.07, 0.07]),
  ...both((s) => piece(new THREE.CylinderGeometry(0.05, 0.035, 0.46, 5), '#f4f0e8', [0.3, 0.23, s * 0.11])),
  ...both((s) => piece(new THREE.CylinderGeometry(0.05, 0.035, 0.46, 5), '#26262b', [-0.3, 0.23, s * 0.11])),
]);

const box = () => new THREE.BoxGeometry(1, 1, 1);
const post = () => new THREE.CylinderGeometry(0.06, 0.07, 1, 5);
const RAIL = YARD.rail;
const fence = Array.from({ length: YARD.panels }, (_, k) => k)
  // Chừa cổng ở phía trước.
  .filter((k) => k !== 3 && k !== 4)
  .flatMap((k) => {
    const [a, b] = [k, k + 1].map((n) => (n / 14) * Math.PI * 2);
    const mid = (a + b) / 2;
    const rails = [0.38, 0.72].map((y) => {
      const g = new THREE.BoxGeometry(2 * RAIL * Math.sin(Math.PI / 14), 0.07, 0.05);
      g.rotateY(Math.PI / 2 - mid);
      return piece(g, '#8d6f4c', [Math.cos(mid) * RAIL * 0.975, y, Math.sin(mid) * RAIL * 0.975]);
    });
    return [piece(post(), '#6f5539', [Math.cos(a) * RAIL, 0.42, Math.sin(a) * RAIL]), ...rails];
  });

/** Lán chăn cừu: mái hai dốc trên bốn cột, vách sau, máng nước và vòng rào gỗ */
export const foldGeometry = mergeGeometries([
  ...[-1.1, 1.1].flatMap((x) => [-0.8, 0.8].map((z) => piece(post(), '#6f5539', [x, 0.8, z - 1.2], [1.3, 1.7, 1.3]))),
  piece(box(), '#927049', [0, 0.75, -2.02], [2.4, 1.5, 0.08]),
  ...[-1.16, 1.16].map((x) => piece(box(), '#87663f', [x, 0.75, -1.2], [0.08, 1.5, 1.6])),
  ...both((s) => {
    const g = new THREE.BoxGeometry(2.9, 0.1, 1.3);
    g.rotateX(s * 0.55);
    return piece(g, '#a5493a', [0, 1.92, -1.2 + s * 0.52]);
  }),
  piece(box(), '#7a5f41', [1.9, 0.2, 0.9], [0.5, 0.35, 1.3]),
  piece(box(), '#5f98a8', [1.9, 0.38, 0.9], [0.38, 0.04, 1.16]),
  ...fence,
]);

/** Đống cỏ khô, cao thấp theo lượng còn lại */
export const hayGeometry = mergeGeometries([
  piece(new THREE.SphereGeometry(1, 9, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#d3b35c', [0, 0, 0], [0.85, 1.25, 0.75]),
  piece(new THREE.SphereGeometry(1, 7, 5, 0, Math.PI * 2, 0, Math.PI / 2), '#c4a24c', [0.65, 0, 0.25], [0.5, 0.65, 0.5]),
]);

export const frogGeometry = mergeGeometries([
  piece(ball(), '#567f38', [0, 0.17, 0], [0.27, 0.14, 0.2], 0.22),
  piece(ball(0), '#62903d', [0.22, 0.24, 0], [0.15, 0.1, 0.16]),
  piece(ball(0), '#dfe2a8', [0.2, 0.14, 0], [0.16, 0.06, 0.14]),
  ...both((s) => piece(ball(0), '#e3c84b', [0.2, 0.34, s * 0.1], [0.05, 0.055, 0.05])),
  ...both((s) => piece(ball(0), '#15180f', [0.235, 0.35, s * 0.115], [0.026, 0.035, 0.03])),
  ...both((s) => piece(ball(0), '#46692c', [-0.16, 0.11, s * 0.2], [0.18, 0.08, 0.07])),
  ...both((s) => piece(ball(0), '#46692c', [-0.02, 0.03, s * 0.27], [0.15, 0.03, 0.05])),
  ...both((s) => piece(new THREE.CylinderGeometry(0.03, 0.025, 0.18, 4), '#46692c', [0.17, 0.08, s * 0.16])),
]);

/** Diệc đứng; cánh khi bay vẽ riêng */
export const heronGeometry = mergeGeometries([
  piece(ball(), '#93a3b3', [-0.08, 0.98, 0], [0.4, 0.19, 0.17], 0.25),
  piece(ball(0), '#6f7f90', [-0.42, 0.88, 0], [0.22, 0.08, 0.1], 0.4),
  piece(new THREE.CylinderGeometry(0.05, 0.08, 0.42, 6), '#dfe4e8', [0.31, 1.18, 0], [1, 1, 1], -0.75),
  piece(new THREE.CylinderGeometry(0.045, 0.05, 0.4, 6), '#e9edf0', [0.37, 1.48, 0], [1, 1, 1], 0.35),
  piece(ball(0), '#eef1f3', [0.35, 1.7, 0], [0.13, 0.085, 0.08]),
  piece(ball(0), '#262b33', [0.24, 1.75, 0], [0.18, 0.03, 0.045], -0.25),
  piece(cone(), '#dc9a34', [0.64, 1.68, 0], [0.04, 0.42, 0.035], -Math.PI / 2),
  ...both((s) => piece(new THREE.CylinderGeometry(0.02, 0.02, 0.86, 4), '#a08a55', [-0.05, 0.43, s * 0.07])),
  ...both((s) => piece(ball(0), '#a08a55', [0.02, 0.02, s * 0.07], [0.1, 0.02, 0.04])),
]);
/** Cánh xòe, gốc cánh ở z = 0 và chót cánh vểnh lên để vỗ bằng cách co giãn theo chiều cao */
export const wingGeometry = mergeGeometries([
  ...both((s) => {
    const g = new THREE.BoxGeometry(0.42, 0.04, 0.6);
    g.rotateX(-s * 0.35);
    return piece(g, '#8495a6', [-0.05, 0.11, s * 0.36]);
  }),
  ...both((s) => {
    const g = new THREE.BoxGeometry(0.32, 0.035, 0.55);
    g.rotateX(-s * 0.5);
    return piece(g, '#39424e', [-0.12, 0.32, s * 0.85]);
  }),
]);

export const buffaloGeometry = mergeGeometries([
  piece(ball(), '#47444a', [-0.05, 0.92, 0], [0.82, 0.44, 0.4]),
  piece(ball(), '#3d3a40', [0.42, 1.02, 0], [0.42, 0.4, 0.36]),
  piece(ball(), '#4b484e', [0.92, 0.95, 0], [0.3, 0.2, 0.19], -0.45),
  piece(ball(0), '#77706d', [1.14, 0.8, 0], [0.11, 0.1, 0.14]),
  ...both((s) => piece(ball(0), '#3d3a40', [0.76, 1.02, s * 0.28], [0.07, 0.06, 0.15])),
  // Sừng cong ngang ra rồi vuốt về sau.
  ...both((s) => {
    const g = new THREE.CylinderGeometry(0.055, 0.075, 0.42, 5);
    g.rotateX(s * 1.25);
    return piece(g, '#c9bfa6', [0.8, 1.2, s * 0.3]);
  }),
  ...both((s) => {
    const g = new THREE.CylinderGeometry(0.015, 0.055, 0.42, 5);
    g.rotateX(s * 0.55);
    g.rotateZ(0.8);
    return piece(g, '#ddd4bd', [0.67, 1.42, s * 0.54]);
  }),
  piece(new THREE.CylinderGeometry(0.025, 0.02, 0.6, 4), '#3d3a40', [-0.86, 0.8, 0], [1, 1, 1], -0.2),
  ...[0.42, -0.5].flatMap((x) =>
    both((s) => piece(new THREE.CylinderGeometry(0.1, 0.08, 0.66, 5), '#343136', [x, 0.33, s * 0.22])),
  ),
]);

export const goatGeometry = mergeGeometries([
  piece(ball(), '#e9e6dc', [0, 0.68, 0], [0.55, 0.32, 0.24]),
  piece(ball(), '#f1eee6', [0.5, 0.9, 0], [0.22, 0.19, 0.15], -0.4),
  piece(ball(0), '#2a2726', [0.7, 0.82, 0], [0.05, 0.06, 0.07]),
  piece(cone(), '#dcd7ca', [0.58, 0.66, 0], [0.06, 0.2, 0.05], Math.PI),
  ...both((s) => piece(cone(), '#2a2726', [0.4, 1.14, s * 0.07], [0.04, 0.32, 0.04], 0.5)),
  ...[0.32, -0.34].flatMap((x) =>
    both((s) => piece(new THREE.CylinderGeometry(0.055, 0.045, 0.5, 5), '#e0dcd0', [x, 0.25, s * 0.13])),
  ),
]);

/** Phần mồi sói bỏ lại: bộ sườn trên mảng da sẫm */
export const carrionGeometry = mergeGeometries([
  piece(ball(), '#5b3a2c', [0, 0.05, 0], [0.62, 0.11, 0.36]),
  piece(new THREE.CylinderGeometry(0.035, 0.035, 0.95, 5).rotateZ(Math.PI / 2), '#e4dccb', [0, 0.32, 0]),
  ...[-0.3, -0.15, 0, 0.15, 0.3].flatMap((x) =>
    both((s) => piece(new THREE.TorusGeometry(0.17, 0.022, 4, 6, Math.PI * 0.8).rotateY(s * (Math.PI / 2)).rotateX(s * 0.35), '#ddd4c1', [x, 0.16, s * 0.1])),
  ),
  piece(ball(0), '#e4dccb', [0.62, 0.17, 0.1], [0.17, 0.1, 0.09]),
]);
