import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { piece } from './animalModels';
import { armOf, ball, bodyOf, box, houseOf, legOf, rod } from './shepherdModel';
import type { Settler } from '../sim/types';

type Kind = Settler['kind'];

const LEAF_HAT = piece(new THREE.ConeGeometry(0.34, 0.24, 10), '#dcc583', [0.01, 1.57, 0], [1, 1, 1], -0.06);
/** Mũ len, lông xù viền dưới */
const cap = (color: string, trim: string) => [
  piece(ball(), color, [-0.01, 1.49, 0], [0.145, 0.12, 0.145]),
  piece(rod(0.155, 0.155, 0.055, 9), trim, [0, 1.455, 0]),
];

/** Áo quần của từng nghề */
export const OUTFITS: Record<Kind, { torso: THREE.BufferGeometry; arm: THREE.BufferGeometry; leg: THREE.BufferGeometry; house: THREE.BufferGeometry }> = {
  woodcutter: {
    torso: bodyOf('#a5452f', '#5b3b24', '#3f4a3a', cap('#3f5a3c', '#2f4430')),
    arm: armOf('#963d2a'),
    leg: legOf('#41506a', '#4f3826'),
    house: houseOf({ base: '#7d776c', wall: '#8b6240', gable: '#7a5436', roof: '#5f6b3c', ridge: '#4b552e' }),
  },
  fisher: {
    torso: bodyOf('#3c6f80', '#c9a55a', '#e4dccb', [LEAF_HAT]),
    arm: armOf('#366473'),
    leg: legOf('#6b5a48', '#d8a47c'),
    house: houseOf({ base: '#6d5a44', wall: '#c3ab7c', gable: '#b1986a', roof: '#8f7a4a', ridge: '#6d5b34' }),
  },
  ranger: {
    torso: bodyOf('#4d6046', '#3a2f26', '#c6452f', [
      ...cap('#6b5140', '#d9d2c4'),
      // Ba lô và chăn cuộn
      piece(box(0.2, 0.42, 0.34), '#8a6236', [-0.27, 1, 0]),
      piece(rod(0.075, 0.075, 0.42, 7).rotateX(Math.PI / 2), '#b9b08f', [-0.27, 1.27, 0]),
    ]),
    arm: armOf('#43553d'),
    leg: legOf('#3f3a38', '#33271e'),
    house: houseOf({ base: '#6f7276', wall: '#6d4f3b', gable: '#5e4331', roof: '#8a4a3a', ridge: '#e9eef2' }),
  },
};

/** Rìu, gốc ở bàn tay, lưỡi chúi về phía trước */
export const axeGeometry = mergeGeometries([
  piece(rod(0.02, 0.024, 0.8, 5), '#9a7040', [0, -0.24, 0]),
  piece(box(0.24, 0.13, 0.045), '#c4ccd1', [0.09, -0.6, 0]),
]);
/** Bó gỗ vác trên vai */
export const logsGeometry = mergeGeometries([[0, 0], [0.15, 0.03], [0.07, 0.15]].map(([x, y]) => piece(rod(0.075, 0.075, 1.15, 7).rotateX(Math.PI / 2), '#7b5638', [x, y, 0])));
/** Một khúc củi trong đống, nằm dọc theo vách nhà */
export const billetGeometry = mergeGeometries([
  piece(rod(0.105, 0.105, 1.1, 7).rotateZ(Math.PI / 2), '#7b5638', [0, 0, 0]),
  piece(rod(0.085, 0.085, 1.12, 7).rotateZ(Math.PI / 2), '#d9b27c', [0, 0, 0]),
]);
/** Giàn phơi cá cạnh nhà, và một con cá treo trên giàn */
export const rackGeometry = mergeGeometries([
  ...[-0.6, 0.6].map((x) => piece(rod(0.03, 0.035, 1.15, 5), '#7a5f3e', [x, 0.57, 0])),
  piece(rod(0.022, 0.022, 1.36, 5).rotateZ(Math.PI / 2), '#8d6f49', [0, 1.1, 0]),
]);
export const fishGeometry = mergeGeometries([
  piece(ball(), '#aebfc6', [0, -0.16, 0], [0.05, 0.14, 0.028]),
  piece(new THREE.ConeGeometry(0.06, 0.09, 4), '#8fa3ad', [0, -0.02, 0], [1, 1, 0.4]),
]);
/** Cột cờ đỏ trước trạm kiểm lâm, để từ xa cũng thấy giữa nền tuyết */
export const flagGeometry = mergeGeometries([
  piece(rod(0.03, 0.04, 3.2, 6), '#cfc8ba', [0, 1.6, 0]),
  piece(box(0.72, 0.42, 0.02), '#cf3a2b', [0.38, 2.92, 0]),
]);

/** Thuyền nan, mũi quay về +X, mặt nước ở y = 0 */
export const boatGeometry = mergeGeometries([
  piece(new THREE.SphereGeometry(1, 12, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), '#6b4a2e', [0, 0.16, 0], [1.25, 0.34, 0.42]),
  piece(new THREE.CylinderGeometry(1, 1, 0.02, 12), '#8d6a45', [0, 0.06, 0], [1.16, 1, 0.37]),
  piece(new THREE.TorusGeometry(1, 0.05, 4, 14).rotateX(Math.PI / 2), '#a07a4c', [0, 0.17, 0], [1.22, 0.7, 0.41]),
  ...[-0.35, 0.5].map((x) => piece(box(0.16, 0.04, 0.66), '#a07a4c', [x, 0.17, 0])),
]);
/** Mái chèo, gốc ở bàn tay */
export const oarGeometry = mergeGeometries([
  piece(rod(0.018, 0.022, 1.3, 5), '#a9824f', [0, -0.3, 0]),
  piece(box(0.03, 0.36, 0.15), '#a9824f', [0, -0.98, 0]),
]);
/** Vành lưới nổi trên mặt nước cạnh thuyền */
export const netGeometry = mergeGeometries([
  ...[1, 0.66, 0.33].map((r) => piece(new THREE.TorusGeometry(r, 0.014, 3, 16).rotateX(Math.PI / 2), '#e8e2d0', [0, 0, 0])),
  ...Array.from({ length: 8 }, (_, k) => piece(ball(0), '#d9843b', [Math.cos((k * Math.PI) / 4), 0.02, Math.sin((k * Math.PI) / 4)], [0.05, 0.05, 0.05])),
]);
/** Cầu ván ra chỗ neo thuyền, chạy theo +X */
export const pierGeometry = mergeGeometries([
  ...Array.from({ length: 7 }, (_, k) => piece(box(0.24, 0.05, 0.6), k % 2 ? '#9a7a52' : '#8c6d48', [k * 0.27 - 0.7, 0.24, 0])),
  ...[0.2, 0.92].flatMap((x) => [-0.26, 0.26].map((z) => piece(rod(0.04, 0.04, 1.2, 5), '#6f5539', [x, -0.18, z]))),
]);
