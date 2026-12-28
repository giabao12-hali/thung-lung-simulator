import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type Vec = [number, number, number];

function piece(g: THREE.BufferGeometry, color: string, at: Vec, scale: Vec = [1, 1, 1], tilt = 0) {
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
