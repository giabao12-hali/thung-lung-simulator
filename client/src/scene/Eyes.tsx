import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { daylight } from '../sim/calendar';
import { TICKS_PER_DAY, type Rideable } from '../sim/config';
import { State } from '../sim/types';
import { sim } from '../worker/client';
import { BEND, SIGHTS, lensFor } from './sight';

/** Vẽ to hơn màn hình thì nét hơn nhưng máy yếu bị giật; bằng màn hình là đủ, nhất là khi đa số mắt vốn nhòe. */
const WIDEST = 2048;
const buffer = new THREE.Vector2();
const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const vertex = /* glsl */ `
  varying vec2 vAt;
  void main() {
    vAt = position.xy;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const fragment = /* glsl */ `
  uniform sampler2D uView;
  uniform vec3 uLens;
  uniform vec2 uBlur;
  uniform float uAspect;
  uniform float uStreak;
  uniform float uBlind;
  uniform float uVivid;
  uniform float uBlue;
  uniform float uGain;
  uniform float uDark;
  uniform float uLid;
  uniform float uTunnel;
  varying vec2 vAt;

  vec3 at(vec2 s) {
    float a = s.x * uLens.x;
    vec2 q = vec2(tan(a) / tan(uLens.x), s.y * uLens.y * mix(1.0, 1.0 / cos(a), ${BEND.toFixed(2)}) / uLens.z);
    // Chỗ chói như lửa hay nắng trên nước thì chặn lại, kẻo nhòe thành đốm lớn.
    vec3 c = texture2D(uView, q * 0.5 + 0.5).rgb;
    return c.r + c.g + c.b >= 0.0 ? min(c, vec3(1.5)) : vec3(0.0);
  }

  void main() {
    float off = mix(length(vAt * vec2(1.0, 0.8)), abs(vAt.y) * 1.1, uStreak);
    float r = mix(uBlur.x, uBlur.y, smoothstep(0.25, 1.0, off)) * 0.002;
    vec3 c = at(vAt);
    if (r > 0.0002) {
      for (int k = 0; k < 8; k++) {
        float t = float(k) * 2.39996;
        c += at(clamp(vAt + vec2(cos(t) / uAspect, sin(t)) * r * sqrt((float(k) + 1.0) / 8.0), -1.0, 1.0));
      }
      c /= 9.0;
    }

    // Mắt đêm: nâng chỗ tối mà không cháy chỗ sáng. Trời tối thì mắt nào cũng nhạt màu dần.
    c = c * uGain / (1.0 + c * (uGain - 1.0));
    float grey = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(grey), c, uVivid * (1.0 - 0.45 * uDark));
    c.b *= uBlue;
    // Mô phỏng mắt hai loại tế bào nón (Viénot 1999), tính trên màu tuyến tính.
    if (uBlind > 1.5) c = vec3(vec2(0.29275 * c.r + 0.70725 * c.g), 0.02234 * (c.g - c.r) + c.b);
    else if (uBlind > 0.5) c = vec3(vec2(0.11238 * c.r + 0.88762 * c.g), 0.00401 * (c.r - c.g) + c.b);

    c *= 1.0 - 0.3 * smoothstep(0.8, 1.45, length(vAt));
    // Trong hang chỉ còn thấy qua cửa hang.
    float hole = length(vec2(vAt.x * uAspect, vAt.y * 1.15 - 0.1));
    c *= mix(1.0, 0.02 + 0.98 * smoothstep(0.75, 0.5, hole), uTunnel);
    // Mở mắt ra lúc vừa đổi góc nhìn.
    c *= smoothstep(uLid + 0.02, uLid - 0.25, abs(vAt.y) * (1.0 + 0.25 * vAt.x * vAt.x));
    gl_FragColor = vec4(max(c, 0.0), 1.0);
    #include <colorspace_fragment>
  }
`;

/** Vẽ cảnh vào một ảnh rồi biến đổi thành thứ con vật thấy. Chỉ có mặt khi đang nhìn từ mắt. */
export function Eyes({ species }: { species: Rideable }) {
  const size = useThree((s) => s.size);
  const lid = useRef(calm ? 2 : 0);
  const { target, material, screen, flat } = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 2 });
    const sight = SIGHTS[species];
    const material = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uView: { value: target.texture },
        uLens: { value: new THREE.Vector3() },
        uAspect: { value: 1 },
        uBlur: { value: new THREE.Vector2(...sight.blur) },
        uStreak: { value: sight.streak ? 1 : 0 },
        uBlind: { value: sight.blind === 'green' ? 2 : sight.blind === 'red' ? 1 : 0 },
        uVivid: { value: sight.vivid },
        uBlue: { value: sight.blue },
        uGain: { value: 1 },
        uDark: { value: 0 },
        uLid: { value: 0 },
        uTunnel: { value: 0 },
      },
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const sheet = new THREE.Mesh(geometry, material);
    sheet.frustumCulled = false;
    const screen = new THREE.Scene();
    screen.add(sheet);
    return { target, material, screen, flat: new THREE.Camera() };
  }, [species]);
  useEffect(
    () => () => {
      target.dispose();
      material.dispose();
      (screen.children[0] as THREE.Mesh).geometry.dispose();
    },
    [target, material, screen],
  );

  // Ưu tiên lớn hơn 0: chạy sau mọi thứ khác và tự lo phần vẽ ra màn hình.
  useFrame(({ gl, scene, camera }, dt) => {
    gl.getDrawingBufferSize(buffer);
    const k = Math.min(1, WIDEST / buffer.x);
    const [w, h] = [Math.max(1, Math.round(buffer.x * k)), Math.max(1, Math.round(buffer.y * k))];
    if (target.width !== w || target.height !== h) target.setSize(w, h);
    const sight = SIGHTS[species];
    const u = material.uniforms;
    const aspect = size.width / size.height;
    const lens = lensFor(sight.wide, aspect);
    (u.uLens.value as THREE.Vector3).set(lens.half, lens.tall, lens.top);
    u.uAspect.value = aspect;
    const dark = 1 - daylight(sim.live.tick / TICKS_PER_DAY);
    u.uDark.value = dark;
    u.uGain.value = 1 + sight.night * dark;
    lid.current = Math.min(2, lid.current + dt * 3.5);
    u.uLid.value = lid.current;
    const inside = species === 'rabbit' && sim.getState().selected?.state === State.Hide ? 1 : 0;
    u.uTunnel.value += (inside - u.uTunnel.value) * (1 - Math.exp(-dt * 6));

    gl.setRenderTarget(target);
    gl.render(scene, camera);
    gl.setRenderTarget(null);
    gl.render(screen, flat);
  }, 1);
  return null;
}
