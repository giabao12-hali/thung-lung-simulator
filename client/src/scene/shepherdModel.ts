import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { piece } from './animalModels';

export const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);
export const rod = (top: number, bottom: number, h: number, n = 6) => new THREE.CylinderGeometry(top, bottom, h, n);
export const ball = (detail = 1) => new THREE.IcosahedronGeometry(1, detail);

/** Người quay mặt về +X, cao chừng 1,6. Chân và tay vẽ riêng, gốc ở khớp háng và khớp vai để đung đưa. */
export const HIP = { y: 0.64, z: 0.09 };
export const SHOULDER = { y: 1.13, z: 0.21 };

/** Thân và đầu với màu áo, thắt lưng, khăn và mũ của từng người */
export const bodyOf = (shirt: string, belt: string, scarf: string, hat: THREE.BufferGeometry[]) => mergeGeometries([
  piece(rod(0.16, 0.25, 0.64, 8), shirt, [0, 0.88, 0]),
  piece(rod(0.185, 0.2, 0.07, 8), belt, [0, 0.86, 0]),
  piece(ball(), shirt, [0, 1.16, 0], [0.16, 0.1, 0.2]),
  piece(rod(0.1, 0.13, 0.1, 7), scarf, [0, 1.24, 0]),
  piece(ball(), '#d8a47c', [0.02, 1.38, 0], [0.13, 0.15, 0.125]),
  piece(ball(0), '#c98f68', [0.15, 1.37, 0], [0.03, 0.035, 0.025]),
  piece(ball(0), '#4a3a30', [-0.05, 1.4, 0], [0.115, 0.13, 0.13]),
  ...hat,
]);
export const torsoGeometry = bodyOf('#5f7a86', '#c9a55a', '#b8483a', [
  // Nón lá
  piece(new THREE.ConeGeometry(0.34, 0.24, 10), '#e2cc8a', [0.01, 1.57, 0], [1, 1, 1], -0.06),
]);
export const legOf = (trousers: string, shoe: string) => mergeGeometries([
  piece(rod(0.085, 0.065, 0.56), trousers, [0, -0.27, 0]),
  piece(box(0.2, 0.1, 0.11), shoe, [0.035, -0.59, 0]),
]);
export const legGeometry = legOf('#4b4650', '#4f3826');
export const armOf = (sleeve: string) => mergeGeometries([
  piece(rod(0.062, 0.05, 0.4), sleeve, [0, -0.18, 0]),
  piece(ball(0), '#d8a47c', [0, -0.42, 0], [0.05, 0.06, 0.05]),
]);
export const armGeometry = armOf('#547080');
/** Gậy chăn cừu, gốc ở bàn tay */
export const crookGeometry = mergeGeometries([
  piece(rod(0.02, 0.025, 1.5, 5), '#8a653c', [0, 0.2, 0]),
  piece(new THREE.TorusGeometry(0.09, 0.02, 4, 8, Math.PI * 1.25), '#8a653c', [0.09, 0.95, 0]),
]);
/** Liềm cán dài, lưỡi nằm sát đất phía trước */
export const scytheGeometry = mergeGeometries([
  piece(rod(0.02, 0.022, 1.35, 5), '#8a653c', [0.3, -0.28, 0], [1, 1, 1], 0.95),
  piece(box(0.09, 0.02, 0.62), '#cfd6da', [0.86, -0.68, 0.28]),
]);
/** Gánh cỏ sau lưng, to dần theo lượng cắt được */
export const bundleGeometry = mergeGeometries([
  piece(ball(), '#cdb35a', [0, 0, 0], [0.3, 0.42, 0.42]),
  piece(ball(0), '#b9c46a', [-0.05, 0.2, 0.1], [0.24, 0.26, 0.28]),
  piece(rod(0.31, 0.31, 0.04, 9), '#8a653c', [0, 0, 0]),
]);

/** Nhà nhỏ, cửa quay về +X */
export const houseOf = ({ base, wall, gable, roof, ridge }: Record<'base' | 'wall' | 'gable' | 'roof' | 'ridge', string>) => mergeGeometries([
  piece(box(1.7, 0.16, 1.5), base, [0, 0.02, 0]),
  piece(box(1.6, 1.05, 1.36), wall, [0, 0.6, 0]),
  // Hai đầu hồi
  ...[-0.8, 0.8].map((x) => {
    const end = new THREE.Shape([new THREE.Vector2(-0.68, 0), new THREE.Vector2(0.68, 0), new THREE.Vector2(0, 0.64)]);
    const g = new THREE.ExtrudeGeometry(end, { depth: 0.04, bevelEnabled: false });
    g.rotateY(Math.PI / 2);
    return piece(g, gable, [x > 0 ? 0.76 : -0.8, 1.1, 0]);
  }),
  ...[-1, 1].map((s) => {
    const g = box(1.96, 0.12, 1.16);
    g.rotateX(s * 0.78);
    return piece(g, roof, [0, 1.46, s * 0.42]);
  }),
  piece(rod(0.07, 0.07, 1.98, 5).rotateZ(Math.PI / 2), ridge, [0, 1.87, 0]),
  piece(box(0.05, 0.78, 0.4), '#6d4a2c', [0.81, 0.49, 0.22]),
  piece(box(0.05, 0.3, 0.32), '#33404a', [0.81, 0.72, -0.34]),
  ...[-1, 1].map((s) => piece(box(0.4, 0.3, 0.05), '#33404a', [0, 0.72, s * 0.69])),
  piece(box(0.26, 0.9, 0.26), '#8c857a', [-0.52, 1.75, 0.28]),
  piece(box(0.42, 0.07, 0.5), '#9a9287', [1, 0.05, 0.22]),
]);
/** Nhà tranh vách đất của người chăn cừu */
export const houseGeometry = houseOf({ base: '#8c857a', wall: '#e6d9bd', gable: '#dccba6', roof: '#a9823f', ridge: '#8d6a31' });
/** Ô cửa sổ, sáng lên khi trong nhà thắp đèn */
export const paneGeometry = mergeGeometries([
  box(0.02, 0.24, 0.26).translate(0.84, 0.72, -0.34),
  ...[-1, 1].map((s) => box(0.32, 0.24, 0.02).translate(0, 0.72, s * 0.72)),
]);
/** Nhà vẽ ở cỡ nhỏ rồi phóng lên chừng này; bề rộng phải khớp HOUSE.r trong obstacles.ts */
export const HOUSE_SCALE = 1.75;

const PAINT = '#4f8a72';
/** Xe nông trại nhỏ, buồng lái hở, thùng gỗ phía sau; mũi quay về +X, bánh vẽ riêng */
export const vanGeometry = mergeGeometries([
  piece(box(1.9, 0.1, 0.8), '#3b3f42', [0, 0.36, 0]),
  // Mũi xe
  piece(box(0.5, 0.34, 0.8), PAINT, [0.72, 0.57, 0]),
  piece(box(0.05, 0.16, 0.5), '#d9d4c5', [0.98, 0.55, 0]),
  piece(box(0.1, 0.09, 0.92), '#d9d4c5', [0.98, 0.4, 0]),
  // Sàn, vách sau buồng lái, ghế, vô lăng
  piece(box(0.62, 0.06, 0.84), PAINT, [0.17, 0.43, 0]),
  piece(box(0.07, 0.5, 0.84), PAINT, [-0.15, 0.66, 0]),
  piece(box(0.3, 0.14, 0.66), '#7a4b32', [0.05, 0.53, 0]),
  piece(new THREE.TorusGeometry(0.1, 0.018, 4, 10).rotateY(Math.PI / 2), '#2b2b2b', [0.42, 0.84, 0], [1, 1, 1], 0.4),
  // Khung và mui
  ...[[0.5, 0.38], [0.5, -0.38], [-0.15, 0.38], [-0.15, -0.38]].map(([x, z]) => piece(rod(0.02, 0.02, 1.06, 5), '#d9d4c5', [x, 1.21, z])),
  piece(box(0.84, 0.05, 0.9), PAINT, [0.17, 1.76, 0]),
  // Thùng gỗ
  piece(box(0.82, 0.06, 0.86), '#9a7244', [-0.58, 0.45, 0]),
  ...[-1, 1].map((s) => piece(box(0.82, 0.2, 0.05), '#a9803f', [-0.58, 0.6, s * 0.41])),
  piece(box(0.05, 0.2, 0.86), '#a9803f', [-0.98, 0.6, 0]),
]);
export const wheelGeometry = mergeGeometries([
  piece(new THREE.CylinderGeometry(0.2, 0.2, 0.13, 12).rotateX(Math.PI / 2), '#26282a', [0, 0, 0]),
  piece(new THREE.CylinderGeometry(0.1, 0.1, 0.15, 6).rotateX(Math.PI / 2), '#d9d4c5', [0, 0, 0]),
]);
export const WHEELS = [[0.64, 0.38], [0.64, -0.38], [-0.6, 0.38], [-0.6, -0.38]] as const;
export const WHEEL_R = 0.2;
/** Cỏ chất trên thùng, gốc ở mặt thùng */
export const heapGeometry = mergeGeometries([
  piece(ball(), '#cdb35a', [0, 0.12, 0], [0.38, 0.32, 0.38]),
  piece(ball(0), '#b9c46a', [0.1, 0.26, 0.08], [0.24, 0.2, 0.26]),
]);
export const lampGeometry = mergeGeometries([-1, 1].map((s) => box(0.03, 0.1, 0.12).translate(0.985, 0.62, s * 0.3)));

/** Cọc đèn canh ở cổng lán, gốc ở chân cọc */
export const lanternGeometry = mergeGeometries([
  piece(rod(0.05, 0.065, 1.9), '#6f5539', [0, 0.95, 0]),
  piece(box(0.42, 0.05, 0.05), '#6f5539', [0.17, 1.84, 0]),
  piece(rod(0.012, 0.012, 0.12, 4), '#3b3f42', [0.34, 1.77, 0]),
  piece(new THREE.ConeGeometry(0.12, 0.09, 6), '#3b3f42', [0.34, 1.7, 0]),
  piece(rod(0.09, 0.09, 0.03), '#3b3f42', [0.34, 1.42, 0]),
]);
/** Phần kính sáng lên khi thắp */
export const FLAME = { x: 0.34, y: 1.54 };

/** Miệng ống khói, tính từ tâm nhà khi cửa quay về +X */
export const CHIMNEY = { x: -0.52, y: 2.25, z: 0.28 };
