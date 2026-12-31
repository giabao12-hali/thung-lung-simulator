/** Phần GLSL dùng chung cho mọi vật liệu. */
export const LIGHTING = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyColor;
  uniform float uSnow;
  uniform float uMist;
  uniform vec3 uMistColor;

  uniform highp sampler2DShadow uShadowMap;
  uniform mat4 uShadowMatrix;
  uniform float uShadowTexel;
  uniform float uShadowGrain;
  /** 1 khi đang vẽ bản đồ bóng: chỉ cần độ sâu nên bỏ qua mọi phép tính màu */
  uniform float uDepthOnly;

  /** 0 = trong bóng, 1 = ngoài nắng. p là vị trí trong thung lũng. */
  float sunlight(vec3 p, vec3 n) {
    if (uDepthOnly > 0.5) return 1.0;
    float slant = 1.0 - max(dot(n, uSunDir), 0.0);
    vec3 s = (uShadowMatrix * vec4(p + n * (0.03 + uShadowGrain * (1.0 + 2.0 * slant)), 1.0)).xyz;
    if (s.x < 0.0 || s.y < 0.0 || s.x > 1.0 || s.y > 1.0) return 1.0;
    float depth = s.z - 0.0004 - uShadowGrain * 0.004;
    // Mỗi lần đọc, card đồ họa tự so và trộn bốn điểm ảnh cạnh nhau; bốn lần đọc lệch nửa điểm phủ đủ 3 x 3 điểm.
    float o = uShadowTexel * 0.5;
    float lit = texture(uShadowMap, vec3(s.xy + vec2(-o, -o), depth)) + texture(uShadowMap, vec3(s.xy + vec2(o, -o), depth))
              + texture(uShadowMap, vec3(s.xy + vec2(-o, o), depth)) + texture(uShadowMap, vec3(s.xy + vec2(o, o), depth));
    // Mờ dần ở mép bản đồ bóng để bóng phía xa không bị cắt thành đường thẳng.
    vec2 border = abs(s.xy * 2.0 - 1.0);
    return mix(lit / 4.0, 1.0, smoothstep(0.85, 1.0, max(border.x, border.y)));
  }

  /** Bản rẻ cho lá cây: lá chồng nhiều lớp và vốn lốm đốm nên một mẫu là đủ. */
  float sunlightOnLeaf(vec3 p) {
    vec3 s = (uShadowMatrix * vec4(p + uSunDir * (0.12 + uShadowGrain * 2.0), 1.0)).xyz;
    if (s.x < 0.0 || s.y < 0.0 || s.x > 1.0 || s.y > 1.0) return 1.0;
    vec2 border = abs(s.xy * 2.0 - 1.0);
    return mix(texture(uShadowMap, vec3(s.xy, s.z - 0.0004)), 1.0, smoothstep(0.85, 1.0, max(border.x, border.y)));
  }

  vec3 shade(vec3 albedo, vec3 n, float lit) {
    float sun = clamp(dot(n, uSunDir) * 0.85 + 0.15, 0.0, 1.0) * lit;
    float sky = 0.65 + 0.35 * n.y;
    return albedo * (uSunColor * sun + uSkyColor * sky);
  }

  /** Sương đọng ở chỗ thấp và loãng dần theo độ cao, nên đỉnh đồi nhô lên khỏi lớp sương. */
  vec3 misty(vec3 color, vec3 p) {
    if (uMist < 0.01) return color;
    // Gốc của thung lũng nằm lệch nửa bản đồ so với gốc của cảnh.
    vec3 eye = cameraPosition + vec3(48.0, 0.0, 48.0);
    float y = max(p.y, 0.0) / 2.6;
    float rise = max(eye.y, 0.0) / 2.6 - y;
    float thick = exp(-y) * (abs(rise) < 0.01 ? 1.0 : (1.0 - exp(-rise)) / rise);
    float patches = 0.8 + 0.2 * sin(p.x * 0.21 + uMist * 3.0) * sin(p.z * 0.17 + 1.3) + 0.12 * sin(p.x * 0.09 - p.z * 0.13);
    return mix(color, uMistColor, 1.0 - exp(-uMist * 0.3 * patches * thick * distance(eye, p)));
  }
`;

export const NOISE = /* glsl */ `
  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
               mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
`;

/** Đặt đầu main(): lượt vẽ bóng chỉ cần độ sâu, tính màu là phí. */
const DEPTH_ONLY = /* glsl */ `if (uDepthOnly > 0.5) {
      gl_FragColor = vec4(1.0);
      return;
    }`;
const OUTPUT = /* glsl */ `
  #include <colorspace_fragment>
`;

/** Lớp sương phủ lên màu cuối cùng */
const MIST = /* glsl */ `gl_FragColor.rgb = misty(gl_FragColor.rgb, vPos);`;

export const terrainVertex = /* glsl */ `
  attribute float aRiver;
  varying float vRiver;
  varying vec3 vPos;
  varying vec3 vNormal;
  void main() {
    vRiver = aRiver;
    vPos = position;
    vNormal = normal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const terrainFragment = /* glsl */ `
  uniform sampler2D uFields;
  uniform vec3 uGrassColor;
  uniform float uSize;
  uniform sampler2D uZones;
  uniform float uZoneMix;
  uniform float uSnowline;
  uniform float uAlpine;
  uniform sampler2D uScars;
  uniform sampler2D uTrails;
  uniform sampler2D uPrints;
  uniform float uRain;
  uniform float uTime;
  varying float vRiver;
  varying vec3 vPos;
  varying vec3 vNormal;
  ${LIGHTING}
  ${NOISE}

  void main() {
    ${DEPTH_ONLY}
    vec3 n = normalize(vNormal);
    vec4 field = texture2D(uFields, vPos.xz / uSize);
    float grain = noise(vPos.xz * 1.7) * 0.6 + noise(vPos.xz * 5.0) * 0.4;

    vec3 soil = mix(vec3(0.36, 0.25, 0.14), vec3(0.15, 0.095, 0.055), field.b);
    vec3 rock = mix(vec3(0.23, 0.225, 0.21), vec3(0.36, 0.34, 0.31), grain);
    vec3 sand = vec3(0.55, 0.44, 0.27);

    vec3 color = soil * (0.8 + 0.4 * grain);
    float cover = smoothstep(0.04, 0.5, field.r + (grain - 0.5) * 0.18);
    // Đất khô thì cỏ úa.
    float straw = smoothstep(0.26, 0.08, field.b) * (1.0 - uSnow) * 0.8;
    vec3 grass = mix(uGrassColor, vec3(0.42, 0.32, 0.12), straw);
    color = mix(color, grass * (0.72 + 0.5 * grain), cover);
    float steep = smoothstep(0.80, 0.62, n.y + (grain - 0.5) * 0.12);
    float high = smoothstep(9.5, 13.0, vPos.y + grain * 3.0);
    color = mix(color, rock, max(steep, high));
    color = mix(sand * (0.85 + 0.3 * grain), color, smoothstep(0.05, 0.75, vPos.y + grain * 0.4));

    // Lối mòn: đất nện sáng hơn đất thường, mép lởm chởm vì cỏ còn sót. Lệch chỗ đọc một chút cho đường bớt thẳng.
    vec2 bend = vec2(noise(vPos.xz * 1.3 + 7.0), noise(vPos.xz * 1.3 + 53.0)) - 0.5;
    float worn = texture2D(uTrails, (vPos.xz + bend * 0.5) / uSize).r;
    float path = smoothstep(0.1, 0.32, worn + (grain - 0.5) * 0.1);
    color = mix(color, mix(vec3(0.41, 0.29, 0.18), vec3(0.29, 0.195, 0.11), field.b) * (0.8 + 0.4 * grain), path * 0.85);

    // Lòng và bờ sông: sỏi cuội ướt.
    // Vân sỏi, bùn, vách đá, than hồng và màu vùng chỉ tính ở nơi thật sự có, vì đất phủ gần hết màn hình.
    float stream = smoothstep(0.08, 0.38, vRiver + (grain - 0.5) * 0.18);
    if (stream > 0.0) color = mix(color, mix(vec3(0.16, 0.14, 0.11), vec3(0.42, 0.38, 0.31), smoothstep(0.35, 0.75, noise(vPos.xz * 9.0))), stream);

    // Hang thỏ: vành đất đùn quanh một miệng hang tròn ở giữa ô.
    vec2 tile = floor(vPos.xz) + 0.5;
    float burrow = step(0.5, texture2D(uFields, tile / uSize).a);
    float d = length(vPos.xz - tile) + (grain - 0.5) * 0.12;
    color = mix(color, soil * 1.25, burrow * smoothstep(0.47, 0.36, d));
    color = mix(color, vec3(0.03, 0.02, 0.015), burrow * smoothstep(0.25, 0.19, d));
    // Bóng dưới tán cây.
    color *= 1.0 - 0.42 * smoothstep(0.1, 0.8, field.g) * 0.4;

    vec4 scar = texture2D(uScars, vPos.xz / uSize);
    // Bùn: nâu sẫm, lốm đốm vũng nước phản chiếu trời.
    float mire = (1.0 - uAlpine) * smoothstep(0.22, 0.7, scar.a + (grain - 0.5) * 0.45);
    // Núi tuyết: kênh này là vách đá, có vân lớp và ít đọng tuyết.
    float cliff = uAlpine * smoothstep(0.3, 0.62, scar.a + (grain - 0.5) * 0.3);
    if (cliff > 0.0) {
      float strata = noise(vec2((vPos.x - vPos.z) * 0.9 + grain, vPos.y * 1.7)) * 0.4 + grain * 0.35 + noise(vPos.xz * 9.0) * 0.25;
      color = mix(color, mix(vec3(0.17, 0.168, 0.175), vec3(0.35, 0.34, 0.335), smoothstep(0.25, 0.75, strata)), cliff * 0.9);
    }
    if (mire > 0.0) {
      vec3 mud = vec3(0.135, 0.09, 0.055) * (0.75 + 0.5 * noise(vPos.xz * 9.0));
      float puddle = smoothstep(0.62, 0.72, noise(vPos.xz * 1.1 + 31.0) * (0.55 + 0.5 * scar.a));
      mud = mix(mud, uSkyColor * 0.42 + vec3(0.03, 0.045, 0.045), puddle * 0.8);
      color = mix(color, mud, mire * 0.85);
    }
    color = mix(color, vec3(0.035, 0.032, 0.03) * (0.6 + grain), smoothstep(0.05, 0.7, scar.g + (grain - 0.5) * 0.3) * 0.88);
    color *= 1.0 - 0.32 * uRain;

    // Tuyết đọng quanh năm trên đỉnh núi, phủ khắp thung lũng vào mùa đông.
    float cap = smoothstep(uSnowline, uSnowline + 3.0, vPos.y + grain * 2.5);
    float snow = max(cap, uSnow * smoothstep(0.25, 0.6, 0.35 + grain * 0.6)) * smoothstep(0.55, 0.8, n.y) * (1.0 - cliff * (0.95 - 0.45 * smoothstep(0.55, 0.85, grain))) * (1.0 - 0.5 * path);
    vec3 white = vec3(0.60, 0.67, 0.76);
    if (snow > 0.02 && vPos.y > 0.0) {
      // Dấu chân lõm xuống: đáy ngả xanh vì khuất nắng, thành lõm bắt sáng một bên.
      vec2 at = vPos.xz / uSize;
      float e = 0.045 / uSize;
      float deep = texture2D(uPrints, at).r;
      vec2 lean = vec2(texture2D(uPrints, at + vec2(e, 0.0)).r - texture2D(uPrints, at - vec2(e, 0.0)).r,
                       texture2D(uPrints, at + vec2(0.0, e)).r - texture2D(uPrints, at - vec2(0.0, e)).r);
      white = mix(white, vec3(0.17, 0.235, 0.36), min(1.0, deep * 1.05));
      n = normalize(n + vec3(lean.x, 0.0, lean.y) * 1.5 * snow);
    }
    color = mix(color, white, snow * step(0.0, vPos.y) * 0.92);

    // Phủ màu nhạt theo vùng sống và kẻ đậm ở ranh giới.
    if (uZoneMix > 0.0) {
      vec2 zuv = vPos.xz / uSize;
      vec4 zone = texture2D(uZones, zuv);
      vec2 e = vec2(0.55 / uSize, 0.0);
      float edge = length(texture2D(uZones, zuv + e.xy).rgb - texture2D(uZones, zuv - e.xy).rgb)
                 + length(texture2D(uZones, zuv + e.yx).rgb - texture2D(uZones, zuv - e.yx).rgb);
      float border = smoothstep(0.12, 0.4, edge);
      color = mix(color, zone.rgb * 0.8, uZoneMix * zone.a * mix(0.2, 0.75, border));
    }

    gl_FragColor = vec4(shade(color, n, sunlight(vPos, n)), 1.0);
    if (scar.r > 0.0) gl_FragColor.rgb += vec3(1.5, 0.36, 0.05) * scar.r * smoothstep(0.35, 0.75, noise(vPos.xz * 6.0 + uTime * 0.8)) * 0.8;
    ${MIST}
    ${OUTPUT}
  }
`;

export const skirtFragment = /* glsl */ `
  varying vec3 vPos;
  varying vec3 vNormal;
  ${LIGHTING}
  ${NOISE}
  void main() {
    float along = vPos.x + vPos.z;
    float layer = vPos.y * 0.9 + noise(vec2(along * 0.18, vPos.y * 0.3)) * 2.2;
    vec3 color = mix(vec3(0.17, 0.11, 0.065), vec3(0.27, 0.18, 0.105), step(0.5, fract(layer * 0.42)));
    color *= 0.85 + 0.3 * noise(vec2(along * 2.0, vPos.y * 3.0));
    gl_FragColor = vec4(shade(color, normalize(vNormal), 1.0), 1.0);
    ${MIST}
    ${OUTPUT}
  }
`;

const ICE = /* glsl */ `
  /** Đường nứt: ranh giới giữa các mảng băng */
  float cracks(vec2 p) {
    vec2 cell = floor(p), f = fract(p);
    float a = 8.0, b = 8.0;
    for (int x = -1; x <= 1; x++) {
      for (int y = -1; y <= 1; y++) {
        vec2 o = vec2(x, y);
        float d = length(o + vec2(hash(cell + o), hash(cell + o + 17.0)) - f);
        if (d < a) { b = a; a = d; } else if (d < b) b = d;
      }
    }
    return smoothstep(0.07, 0.0, b - a);
  }

  vec3 iceColor(vec2 p, float rough, float thick) {
    // Băng mỏng trong và sẫm, băng dày trắng đục, có vết nứt và tuyết phủ loang lổ.
    float firm = smoothstep(0.3, 0.8, thick);
    vec3 ice = mix(vec3(0.10, 0.24, 0.31), vec3(0.36, 0.50, 0.58), firm * (0.7 + 0.3 * rough));
    ice = mix(ice, vec3(0.62, 0.74, 0.80), cracks(p * 0.42 + rough * 0.25) * 0.55 * smoothstep(0.25, 0.6, thick));
    ice = mix(ice, vec3(0.60, 0.67, 0.76), firm * uSnow * smoothstep(0.45, 0.75, noise(p * 0.35 + 9.0)) * 0.85);
    return ice;
  }
`;

/** Trời và mây mà mặt nước soi thấy theo hướng r */
const SKY = /* glsl */ `
  uniform vec3 uBackdrop;
  uniform float uCloud;
  uniform vec2 uDrift;
  vec3 skyAt(vec2 p, vec3 r) {
    // Mây ở trên cao nên bóng mây trôi chậm và trải rộng.
    vec2 c = (p + r.xz / max(r.y, 0.25) * 14.0 - uDrift * 0.5) * 0.055;
    float puff = noise(c) * 0.6 + noise(c * 2.7 + 5.0) * 0.4;
    float cloud = smoothstep(0.72 - uCloud * 0.45, 0.95 - uCloud * 0.2, puff);
    vec3 white = uSkyColor * 1.5 + uSunColor * 0.45;
    return mix(uBackdrop * mix(1.0, 0.5, max(r.y, 0.0)), white, cloud * 0.75);
  }
`;

/** Gợn kéo dài theo dòng chảy */
const CURRENT = /* glsl */ `
  float ripple(vec2 p, vec2 dir) {
    vec2 q = vec2(dot(p, dir) * 1.5, dot(p, vec2(-dir.y, dir.x)) * 4.5);
    return noise(q) * 0.6 + noise(q * 2.3 + 7.0) * 0.4;
  }

  /** Hai lớp gợn trôi so le rồi hòa vào nhau, để chảy mãi mà không bị kéo giãn ở khúc quanh. */
  float current(vec2 p, vec2 dir, vec2 flow) {
    float t = uTime * 0.55;
    float a = fract(t), b = fract(t + 0.5);
    float first = ripple(p - flow * a * 1.7, dir);
    float second = ripple(p - flow * b * 1.7 + 13.0, dir);
    return mix(first, second, abs(a * 2.0 - 1.0));
  }
`;

export const waterVertex = /* glsl */ `
  attribute float aDepth;
  attribute vec2 aCurrent;
  varying vec2 vCurrent;
  uniform float uLake;
  varying float vDepth;
  varying vec3 vPos;
  varying vec3 vView;
  void main() {
    vDepth = aDepth + uLake;
    vCurrent = aCurrent;
    vPos = position + vec3(0.0, uLake, 0.0);
    vec4 world = modelMatrix * vec4(vPos, 1.0);
    vView = cameraPosition - world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

export const waterFragment = /* glsl */ `
  uniform vec3 uShallow;
  uniform vec3 uDeep;
  uniform float uTime;
  uniform float uRain;
  uniform float uMud;
  uniform float uWind;
  uniform vec2 uWindDir;
  uniform sampler2D uScars;
  uniform float uSize;
  uniform sampler2D uMirror;
  uniform mat4 uMirrorMatrix;
  uniform float uMirrorOn;
  uniform float uClear;
  varying vec2 vCurrent;
  varying float vDepth;
  varying vec3 vPos;
  varying vec3 vView;
  ${LIGHTING}
  ${NOISE}
  ${ICE}
  ${SKY}
  ${CURRENT}

  /**
   * Một đợt sóng thẳng. Hướng của mỗi đợt cố định, gió chỉ quyết định đợt nào nổi lên,
   * nên gió đổi chiều thì sóng đổi dần chứ mặt hồ không xoay theo.
   */
  void wave(vec2 p, vec2 dir, float k, float speed, float small, float force, inout vec2 slope, inout float h) {
    float along = 0.5 + 0.5 * dot(dir, uWindDir);
    // Gió nhẹ chỉ có gợn nhỏ, gió mạnh mới dựng được sóng dài.
    float a = along * along * along * along * mix(smoothstep(0.25, 1.0, force), 1.0, small);
    float t = dot(p, dir) * k - uTime * speed;
    slope += dir * cos(t) * a;
    h += sin(t) * a;
  }

  /** Vòng tròn lan ra ở chỗ giọt mưa rơi */
  vec2 drops(vec2 p) {
    vec2 q = p * 1.6;
    vec2 cell = floor(q);
    float beat = uTime * 1.3 + hash(cell + 3.0) * 7.0;
    vec2 at = 0.3 + 0.4 * vec2(hash(cell + floor(beat)), hash(cell + floor(beat) + 9.0));
    vec2 d = q - cell - at;
    float r = length(d), t = fract(beat);
    return d / max(r, 0.01) * sin((r - t * 0.3) * 40.0) * smoothstep(0.07, 0.0, abs(r - t * 0.3)) * (1.0 - t);
  }

  void main() {
    vec2 p = vPos.xz;
    float thick = texture2D(uScars, p / uSize).b;
    float rough = noise(p * 1.3) * 0.6 + noise(p * 4.0) * 0.4;
    // Băng lan thành từng mảng lởm chởm chứ không theo ô vuông.
    float iced = smoothstep(0.06, 0.2, thick + (rough - 0.5) * 0.14 * step(0.01, thick));
    float open = 1.0 - iced;

    // Gió giật thành từng luồng: chỗ sẫm gợn, chỗ phẳng như gương. Sát bờ thì khuất gió.
    float gust = noise((p - uDrift) * 0.1) * 0.65 + noise((p - uDrift) * 0.27 + 4.0) * 0.35;
    float force = uWind * mix(0.25, 1.3, smoothstep(0.3, 0.68, gust)) * mix(0.45, 1.0, smoothstep(0.0, 1.0, vDepth));
    vec2 q = p + (vec2(noise(p * 0.3), noise(p * 0.3 + 31.0)) - 0.5) * 2.4;
    vec2 slope = vec2(0.0);
    float h = 0.0;
    wave(q, vec2(1.0000, 0.0000), 1.000, 1.549, 0.000, force, slope, h);
    wave(q, vec2(-0.7374, 0.6755), 1.290, 1.760, 0.111, force, slope, h);
    wave(q, vec2(0.0874, -0.9962), 1.664, 1.998, 0.222, force, slope, h);
    wave(q, vec2(0.6084, 0.7936), 2.147, 2.270, 0.333, force, slope, h);
    wave(q, vec2(-0.9847, -0.1742), 2.769, 2.578, 0.444, force, slope, h);
    wave(q, vec2(0.8438, -0.5367), 3.572, 2.928, 0.556, force, slope, h);
    wave(q, vec2(-0.2596, 0.9657), 4.608, 3.326, 0.667, force, slope, h);
    wave(q, vec2(-0.4609, -0.8874), 5.945, 3.777, 0.778, force, slope, h);
    wave(q, vec2(0.9393, 0.3430), 7.669, 4.290, 0.889, force, slope, h);
    wave(q, vec2(-0.9243, 0.3816), 9.893, 4.873, 1.000, force, slope, h);
    slope *= 0.04 + force * 0.13;
    if (uRain > 0.03) slope += drops(p) * uRain * 0.3;

    // Nước sông còn đà chảy ra hồ.
    float push = length(vCurrent);
    float stream = 0.0;
    if (push > 0.03) {
      vec2 dir = vCurrent / push;
      stream = current(p, dir, vCurrent * 1.6);
      slope += vec2(-dir.y, dir.x) * (stream - 0.5) * min(push, 1.0) * 0.5;
    }
    vec3 n = normalize(vec3(-slope.x * open, 1.0, -slope.y * open));
    vec3 view = normalize(vView);
    float lit = sunlight(vPos, vec3(0.0, 1.0, 0.0));

    vec3 color = mix(uShallow, uDeep, smoothstep(0.0, 2.6, vDepth));
    // Mưa cuốn đất theo sông làm đục vùng cửa sông.
    color = mix(color, vec3(0.25, 0.2, 0.12), min(push, 1.0) * uMud * 0.75);
    color = shade(color, n, lit);

    vec3 r = reflect(-view, n);
    vec3 seen = skyAt(p, r);
    vec4 m = uMirrorMatrix * vec4(vPos, 1.0);
    vec2 uv = m.xy / m.w + n.xz * vec2(0.09, 0.16);
    vec4 image = texture2D(uMirror, clamp(uv, 0.002, 0.998)) * uMirrorOn;
    // Mặt nước càng gợn thì bóng càng vỡ, chỉ còn màu trời.
    image *= mix(1.0, 0.45, smoothstep(0.3, 1.0, force));
    seen = seen * (1.0 - image.a) + image.rgb;
    float grazing = 1.0 - clamp(dot(n, view), 0.0, 1.0);
    // Bóng núi và cây được nhấn đậm hơn thật một chút, vì người chơi thường nhìn từ trên cao.
    float gloss = min(0.92, mix(0.1, 0.9, pow(grazing, 2.2)) + image.a * 0.3) * open * (1.0 - 0.8 * uClear);
    color = mix(color, seen, gloss);

    float glint = pow(max(dot(reflect(-uSunDir, n), view), 0.0), 140.0);
    color += uSunColor * glint * 0.9 * lit * open * (1.0 - uClear);

    // Sóng vỗ: mép nước lấn lên rồi rút xuống.
    float lap = sin(uTime * 1.1 + noise(p * 0.7) * 9.0) * (0.03 + 0.05 * uWind);
    float edge = vDepth + lap + (rough - 0.5) * 0.16;
    float foam = smoothstep(0.2, 0.0, edge) * 0.6;
    // Gió lớn thì đầu sóng bạc.
    foam += smoothstep(0.55, 0.95, force) * smoothstep(0.7, 1.5, h) * smoothstep(0.35, 0.7, noise(p * 3.0 - uDrift)) * 0.75;
    foam += smoothstep(0.62, 0.8, stream) * min(push, 1.0) * 0.45;
    color = mix(color, shade(vec3(0.75, 0.82, 0.8), n, lit), min(foam, 0.9) * open);

    if (iced > 0.01) color = mix(color, shade(iceColor(p, rough, thick), n, lit), iced * 0.95);
    gl_FragColor = vec4(color, mix(mix(0.8, 0.97, max(iced, max(gloss, smoothstep(0.0, 1.5, vDepth)))), max(iced, 0.25 + 0.6 * smoothstep(0.0, 2.6, vDepth)), uClear));
    ${MIST}
    ${OUTPUT}
  }
`;

export const riverVertex = /* glsl */ `
  attribute vec2 aFlow;
  attribute float aDepth;
  attribute float aRapid;
  uniform float uRiver;
  uniform float uMud;
  varying vec2 vFlow;
  varying float vDepth;
  varying float vRapid;
  varying vec3 vPos;
  varying vec3 vView;
  void main() {
    // Hạn thì sông cạn bớt; nước từ sườn dồn về thì dâng tràn qua chỗ cạn.
    float level = uRiver + 0.02;
    vFlow = aFlow;
    vDepth = aDepth + level;
    vRapid = aRapid + uMud * 0.05;
    vPos = position + vec3(0.0, level, 0.0);
    vec4 world = modelMatrix * vec4(vPos, 1.0);
    vView = cameraPosition - world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

export const riverFragment = /* glsl */ `
  uniform float uClear;
  uniform float uTime;
  uniform float uMud;
  uniform float uLake;
  uniform sampler2D uScars;
  uniform float uSize;
  varying vec2 vFlow;
  varying float vDepth;
  varying float vRapid;
  varying vec3 vPos;
  varying vec3 vView;
  ${LIGHTING}
  ${NOISE}
  ${ICE}

  ${SKY}
  ${CURRENT}

  void main() {
    vec2 p = vPos.xz;
    vec2 dir = normalize(vFlow + 1e-4);
    float e = 0.08;
    float h = current(p, dir, vFlow);
    vec3 n = normalize(vec3(h - current(p + vec2(e, 0.0), dir, vFlow), 0.3, h - current(p + vec2(0.0, e), dir, vFlow)));
    float thick = texture2D(uScars, p / uSize).b;
    float rough = noise(p * 1.3) * 0.6 + noise(p * 4.0) * 0.4;
    float iced = smoothstep(0.06, 0.2, thick + (rough - 0.5) * 0.14 * step(0.01, thick));
    n = normalize(mix(n, vec3(0.0, 1.0, 0.0), iced * 0.93));
    float lit = sunlight(vPos, vec3(0.0, 1.0, 0.0));

    vec3 clear = mix(vec3(0.16, 0.36, 0.34), vec3(0.05, 0.19, 0.23), smoothstep(0.0, 0.6, vDepth));
    // Mưa to cuốn đất xuống làm nước đục.
    vec3 color = mix(clear, vec3(0.27, 0.21, 0.13), uMud * 0.75);
    // Vệt sáng tối kéo theo dòng, để nhìn từ xa vẫn thấy nước đang chảy.
    color *= 0.7 + 0.6 * smoothstep(0.25, 0.75, h);
    vec3 view = normalize(vView);
    float gloss = mix(0.16, 0.8, pow(1.0 - clamp(dot(n, view), 0.0, 1.0), 2.2)) * (1.0 - iced);
    color = mix(shade(color, n, lit), skyAt(p, reflect(-view, n)), gloss);
    color += uSunColor * pow(max(dot(reflect(-uSunDir, n), view), 0.0), 60.0) * 0.5 * lit * (1.0 - iced);
    float white = smoothstep(0.78 - vRapid * 0.42, 0.95 - vRapid * 0.3, h) * (0.35 + vRapid * 0.6);
    white = max(white, smoothstep(0.10, 0.0, vDepth + (h - 0.5) * 0.12) * 0.4);
    color = mix(color, shade(mix(vec3(0.78, 0.85, 0.84), vec3(0.56, 0.46, 0.33), uMud * 0.8), n, lit), white * (1.0 - uMud * 0.3) * (1.0 - iced));

    color = mix(color, shade(iceColor(p, rough, thick), n, lit), iced * 0.95);
    // Ra tới hồ thì hòa vào mặt hồ.
    float mouth = smoothstep(0.02, 0.35, vPos.y - uLake);
    gl_FragColor = vec4(color, mix(0.62, 0.95, max(max(iced, white), smoothstep(0.0, 0.7, vDepth))) * mouth * (1.0 - 0.45 * uClear * (1.0 - iced)));
    ${MIST}
    ${OUTPUT}
  }
`;

/** Lúc nhập vai: cỏ và hoa nằm giữa camera và con vật thì rạp xuống, để lúc nào cũng thấy nó */
const PARTING = /* glsl */ `
  uniform vec4 uFocus;
  uniform vec2 uFocusDir;
  uniform float uParting;
  float standing(vec2 at) {
    vec2 off = at - uFocus.xz;
    float near = length(off - uFocusDir * clamp(dot(off, uFocusDir), 0.0, 6.0));
    // Sát con vật thì cỏ còn thấp, về phía ống kính thì rạp hẳn.
    return 1.0 - uParting * mix(0.7, 1.0, smoothstep(1.0, 2.5, dot(off, uFocusDir))) * smoothstep(1.4, 0.6, near);
  }
`;

export const grassVertex = /* glsl */ `
  attribute vec3 aOffset;
  attribute vec3 aRandom;
  uniform sampler2D uFields;
  uniform sampler2D uTrails;
  uniform sampler2D uPrints;
  uniform float uSnow;
  uniform float uTime;
  uniform float uSize;
  uniform float uWind;
  uniform vec2 uWindDir;
  uniform float uBlade;
  uniform float uBroad;
  varying float vStraw;
  varying float vTip;
  varying float vTint;
  varying vec3 vPos;
  ${PARTING}
  void main() {
    vec4 field = texture2D(uFields, aOffset.xz / uSize);
    float grow = smoothstep(0.12 + aRandom.y * 0.3, 0.75, field.r) * (1.0 - smoothstep(0.35, 0.8, field.g));
    // Bị giẫm nhiều thì cỏ rạp rồi mất hẳn.
    grow *= 1.0 - smoothstep(0.08, 0.26, texture2D(uTrails, aOffset.xz / uSize).r);
    if (uSnow > 0.05) grow *= 1.0 - 0.9 * smoothstep(0.05, 0.3, texture2D(uPrints, aOffset.xz / uSize).r);
    // Cỏ quanh gốc thấp hơn, để thấy được mầm cây.
    float height = grow * (0.45 + aRandom.y * 0.4) * uBlade * (1.0 - 0.6 * smoothstep(0.015, 0.05, field.g)) * standing(aOffset.xz);
    float a = aRandom.x * 6.2831;
    vec3 p = vec3(position.x * cos(a) * uBroad, position.y * height, position.x * sin(a) * uBroad);
    p.xz *= step(0.05, grow);
    float gust = sin(uTime * 1.6 + aOffset.x * 0.35 + aOffset.z * 0.22) * 0.5
               + sin(uTime * 3.1 + aOffset.x * 1.1) * 0.2;
    p.xz += uWindDir * (gust * (0.6 + uWind) + max(0.0, uWind - 0.3) * 0.9) * 0.3 * position.y * position.y * height;
    p.xz += (aRandom.yz - 0.5) * 0.35 * position.y * height;
    vTip = position.y;
    vTint = aRandom.z;
    vStraw = smoothstep(0.26, 0.08, field.b) * 0.8;
    vPos = p + aOffset;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(vPos, 1.0);
  }
`;

export const grassFragment = /* glsl */ `
  uniform vec3 uGrassColor;
  uniform float uRain;
  varying float vStraw;
  varying float vTip;
  varying float vTint;
  varying vec3 vPos;
  ${LIGHTING}
  void main() {
    vec3 color = mix(uGrassColor, vec3(0.42, 0.32, 0.12), vStraw * (1.0 - uSnow)) * (1.0 - 0.2 * uRain) * mix(0.6, 1.3, vTip) * (0.82 + vTint * 0.36);
    color = mix(color, vec3(0.55, 0.6, 0.66), uSnow * 0.55 * vTip);
    gl_FragColor = vec4(shade(color, vec3(0.0, 1.0, 0.0), sunlightOnLeaf(vPos)), 1.0);
    ${MIST}
    ${OUTPUT}
  }
`;

export const treeVertex = /* glsl */ `
  attribute float aLeaf;
  attribute vec4 aCentre;
  /** Tọa độ trên ảnh lá, thứ tự của tấm lá, độ sáng */
  attribute vec4 aLook;
  uniform vec3 uLow;
  uniform vec3 uSpan;
  uniform float uCard;
  uniform float uShare;
  attribute vec3 aOffset;
  /** Tuổi cây và mức cháy của ô, gửi sẵn theo cây: đọc ảnh ở từng đỉnh lá thì rất chậm trên card tích hợp */
  attribute vec2 aState;
  attribute vec3 aRandom;
  uniform float uTime;
  uniform float uFoliage;
  uniform float uEvergreen;
  uniform float uWind;
  uniform vec2 uWindDir;
  varying float vChar;
  varying float vFire;
  varying vec3 vNormal;
  varying float vLeaf;
  varying float vTint;
  varying float vAge;
  varying vec2 vUv;
  varying float vShade;
  varying vec3 vPos;
  void main() {
    float age = aState.x;
    float scale = age < 0.03 ? 0.0 : mix(0.3, 1.32, age) * (0.8 + aRandom.y * 0.4);
    float young = 1.0 - smoothstep(0.05, 0.6, age);
    vFire = aState.y;
    // Cháy tới đâu thì tán lá đen và rụng tới đó.
    vChar = step(0.004, vFire) * (1.0 - vFire * 0.8);
    // Lá là những tấm rời: mùa rụng lá, cây cháy hay cây còn non thì chỉ hiện một phần, tấm sắp rụng thì nhỏ lại.
    float amount = mix(smoothstep(0.34, 0.95, uFoliage + (aRandom.z - 0.5) * 0.06), 1.0, uEvergreen);
    amount *= (1.0 - 0.9 * vChar) * mix(1.0, 0.5, young * (1.0 - uEvergreen)) * 1.15;
    float show = smoothstep(0.0, 0.15, amount - aLook.z / uShare) * uCard * mix(1.0, 1.55, young * (1.0 - uEvergreen));
    vec3 middle = uLow + aCentre.xyz * uSpan;
    vec3 p = uLow + position.xyz * uSpan;
    p = mix(p, middle + (p - middle) * show, aLeaf);
    // Cây non mảnh mai, càng già tán và gốc càng xòe.
    p.xz *= mix(1.0, 0.55, young);
    float a = aRandom.x * 6.2831;
    mat2 turn = mat2(cos(a), -sin(a), sin(a), cos(a));
    p.xz = turn * p.xz;
    p.xz += uWindDir * (sin(uTime * 1.3 + aOffset.x * 0.4 + aOffset.z * 0.3) * 0.035 * (0.6 + uWind * 1.6) + max(0.0, uWind - 0.3) * 0.09) * p.y;
    vNormal = normal;
    vNormal.xz = turn * vNormal.xz;
    vLeaf = aLeaf;
    vTint = aRandom.z;
    vAge = age;
    vUv = aLook.xy;
    vShade = aLook.w;
    vPos = p * scale + aOffset;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(vPos, 1.0);
  }
`;

export const treeFragment = /* glsl */ `
  uniform vec3 uLeafColor;
  uniform vec3 uBark;
  uniform sampler2D uLeaves;
  uniform vec3 uLeafKind;
  uniform float uEvergreen;
  uniform vec4 uFocus;
  uniform vec2 uFocusDir;
  uniform float uFocusWide;
  uniform float uTime;
  varying float vChar;
  varying float vFire;
  varying vec3 vNormal;
  varying float vLeaf;
  varying float vTint;
  varying float vAge;
  varying vec2 vUv;
  varying float vShade;
  varying vec3 vPos;
  ${LIGHTING}
  ${NOISE}
  void main() {
    if (vLeaf > 0.5 && dot(texture2D(uLeaves, vUv).rgb, uLeafKind) < 0.4) discard;
    ${DEPTH_ONLY}
    vec3 n = normalize(vNormal);
    // Đục lưới những cây nằm giữa camera và con vật đang chọn.
    vec2 off = vPos.xz - uFocus.xz;
    float near = length(off - uFocusDir * clamp(dot(off, uFocusDir), 0.0, 6.0)) / uFocusWide;
    float hidden = uFocus.w * smoothstep(3.2, 1.8, near) * 0.85;
    if (hidden > fract(dot(floor(gl_FragCoord.xy), vec2(0.754877, 0.569840)))) discard;

    vec3 leaf = mix(uLeafColor * mix(vec3(0.8, 0.9, 0.8), vec3(1.2, 1.05, 0.95), vTint),
                    vec3(0.055, 0.15, 0.085) * (0.8 + vTint * 0.6), uEvergreen);
    // Lá non tươi và sáng, cây già sẫm lại.
    leaf *= mix(vec3(1.45, 1.4, 1.05), vec3(0.94), smoothstep(0.1, 0.75, vAge));
    leaf *= 0.35 + 1.15 * vShade;
    // Thớ vỏ cây chạy dọc thân.
    vec3 color = leaf;
    if (vLeaf < 0.5) color = uBark * (0.6 + 0.4 * vShade) * (0.72 + 0.5 * noise(vec2(atan(n.z, n.x) * 5.0, vPos.y * 2.5)));
    color = mix(color, vec3(0.60, 0.67, 0.76), uSnow * smoothstep(0.25, 0.7, n.y) * mix(0.75, 0.9, vLeaf));
    color = mix(color, vec3(0.02, 0.018, 0.016), vChar);
    gl_FragColor = vec4(shade(color, n, vLeaf > 0.5 ? sunlightOnLeaf(vPos) : sunlight(vPos, n)), 1.0);
    gl_FragColor.rgb += vec3(1.1, 0.3, 0.04) * vFire * vLeaf * (0.35 + 0.25 * sin(uTime * 9.0 + vPos.x * 5.0 + vPos.y * 7.0));
    ${MIST}
    ${OUTPUT}
  }
`;

/** Đá, bụi, hoa, nấm, lau sậy */
export const detailVertex = /* glsl */ `
  attribute vec4 aColour;
  /** Tọa độ ảnh lá, và 1 nếu là tấm lá của bụi cây */
  attribute vec4 aLook;
  /** Chỗ đặt và cỡ */
  attribute vec4 aPlace;
  /** Tâm ô, hướng quay, số ngẫu nhiên */
  attribute vec4 aTile;
  uniform sampler2D uFields;
  uniform sampler2D uScars;
  uniform sampler2D uTrails;
  uniform float uYear;
  uniform float uFoliage;
  uniform float uTime;
  uniform float uWind;
  uniform vec2 uWindDir;
  uniform vec2 uBloom;
  uniform float uNeedsGrass;
  uniform float uInShade;
  uniform float uFree;
  uniform float uSway;
  varying vec4 vColour;
  varying vec3 vLook;
  varying vec3 vNormal;
  varying vec3 vPos;
  varying float vTint;
  varying float vRise;
  ${PARTING}
  void main() {
    vec4 field = texture2D(uFields, aTile.xy);
    vec4 scar = texture2D(uScars, aTile.xy);
    // Mỗi cây nở sớm muộn khác nhau một chút.
    float year = uYear + (aTile.w - 0.5) * 0.25;
    float size = smoothstep(uBloom.x, uBloom.x + 0.2, year) * (1.0 - smoothstep(uBloom.y - 0.2, uBloom.y, year));
    float place = mix(1.0 - smoothstep(0.03, 0.2, field.g), smoothstep(0.3, 0.6, field.g), uInShade);
    place *= uNeedsGrass > 0.0 ? smoothstep(uNeedsGrass, uNeedsGrass + 0.15, field.r) : 1.0;
    // Hoa và lau sậy không mọc giữa lối mòn.
    if (uSway > 0.0 && aLook.z < 0.5) place *= 1.0 - smoothstep(0.1, 0.3, texture2D(uTrails, aTile.xy).r);
    // Cháy tới thì mất, tro phai rồi mọc lại; miệng hang thỏ thì để trống.
    float gone = max(smoothstep(0.0, 0.05, scar.r), max(smoothstep(0.1, 0.4, scar.g), step(0.5, field.a)));
    size *= mix(place * (uSway > 0.0 || uInShade > 0.5 ? 1.0 - gone : 1.0), 1.0, uFree);
    // Bụi rụng bớt lá vào mùa đông.
    if (aLook.z > 0.5) size *= 0.62 + 0.38 * uFoliage;
    if (uSway > 0.0 || aLook.z > 0.5) size *= standing(aPlace.xz);
    float c = cos(aTile.z), s = sin(aTile.z);
    vec3 p = position * size * aPlace.w;
    p.xz = mat2(c, -s, s, c) * p.xz;
    p.xz += uWindDir * (sin(uTime * 1.7 + aPlace.x * 0.5 + aPlace.z * 0.3) * 0.06 * (0.6 + uWind) + max(0.0, uWind - 0.3) * 0.25) * uSway * p.y * p.y;
    vNormal = normal;
    vNormal.xz = mat2(c, -s, s, c) * vNormal.xz;
    vColour = aColour;
    vLook = aLook.xyz;
    vTint = aTile.w;
    vRise = position.y;
    vPos = p + aPlace.xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(vPos, 1.0);
  }
`;

export const detailFragment = /* glsl */ `
  uniform vec3 uLeafColor;
  uniform vec3 uGrassColor;
  uniform sampler2D uLeaves;
  uniform float uSway;
  uniform float uFree;
  uniform float uInShade;
  varying vec4 vColour;
  varying vec3 vLook;
  varying vec3 vNormal;
  varying vec3 vPos;
  varying float vTint;
  varying float vRise;
  ${LIGHTING}
  void main() {
    if (vLook.z > 0.5 && texture2D(uLeaves, vLook.xy).b < 0.4) discard;
    ${DEPTH_ONLY}
    vec3 n = normalize(vNormal);
    // Ở mép tam giác, khử răng cưa có thể nội suy màu xuống hơi âm, mà lũy thừa của số âm là số hỏng.
    vec3 color = pow(max(vColour.rgb, 0.0), vec3(2.2));
    // Lá bụi theo màu lá của mùa; cuống hoa, dương xỉ, lau sậy ngả theo màu cỏ.
    if (vLook.z > 0.5) color *= uLeafColor * mix(0.8, 1.15, vTint);
    else if (vColour.a > 0.25) color = mix(color, uGrassColor * (0.45 + 0.6 * min(vRise, 1.0)), uFree > 0.5 ? 0.88 : 0.6);
    // Đá trong ảnh gốc ngả xanh rêu, kéo về xám cho hợp đất ở đây.
    else if (uSway < 0.01 && uInShade < 0.5) color = mix(color, dot(color, vec3(0.3, 0.6, 0.1)) * vec3(1.08, 1.0, 0.9), 0.75) * mix(0.9, 1.3, vTint);
    color = mix(color, vec3(0.60, 0.67, 0.76), uSnow * smoothstep(0.3, 0.75, n.y) * 0.85);
    // Cây cỏ mỏng nhận sáng từ mọi phía như thảm cỏ, đá thì có mặt sáng mặt tối.
    vec3 facing = uSway > 0.0 && vLook.z < 0.5 ? vec3(0.0, 1.0, 0.0) : n;
    gl_FragColor = vec4(shade(color, facing, sunlightOnLeaf(vPos)), 1.0);
    ${MIST}
    ${OUTPUT}
  }
`;

export const animalVertex = /* glsl */ `
  attribute vec3 aColor;
  varying vec3 vColor;
  varying vec3 vNormal;
  varying vec3 vPos;
  varying float vGlow;
  void main() {
    vGlow = 0.0;
    vColor = aColor;
    vNormal = normalize(mat3(instanceMatrix) * normal);
    vPos = (instanceMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(vPos, 1.0);
  }
`;

/** Như trên, nhưng vị trí đỉnh lấy từ bảng tư thế: pha giữa hai tư thế kề nhau, rồi giữa động tác cũ và mới. */
export const creatureVertex = /* glsl */ `
  uniform highp sampler2D uPoses;
  attribute vec3 aColor;
  attribute vec4 aNow;
  attribute vec4 aOld;
  attribute float aCoat;
  // Lông ở đỉnh này phồng về phía nào; con này chân dài thêm và lông dày thêm bao nhiêu
  attribute vec3 aFur;
  attribute vec2 aBuild;
  uniform float uHip;
  attribute float aGlow;
  varying float vGlow;
  varying vec3 vColor;
  varying vec3 vPos;
  vec3 pose(vec4 a) {
    vec3 p = texelFetch(uPoses, ivec2(gl_VertexID, int(a.x)), 0).xyz;
    return a.z > 0.0 ? mix(p, texelFetch(uPoses, ivec2(gl_VertexID, int(a.y)), 0).xyz, a.z) : p;
  }
  void main() {
    vGlow = aGlow;
    vColor = aColor;
    // Thỏ tuyết, cáo tuyết (aCoat từ 1 trở lên): nâu xám mùa hè, trắng dần khi vào đông; mắt mũi vẫn đen.
    if (aCoat > 0.5) {
      float tone = dot(aColor, vec3(0.45, 0.4, 0.15));
      float fur = smoothstep(0.012, 0.05, tone);
      vec3 brown = vec3(0.21, 0.165, 0.125) * (0.55 + 1.3 * min(1.0, tone * 2.2));
      vec3 white = vec3(0.74, 0.77, 0.81) * (0.86 + 0.2 * min(1.0, tone * 2.0));
      vColor = mix(aColor * 0.6, mix(brown, white, aCoat - 1.0), fur);
    }
    vec3 p = pose(aNow);
    if (aNow.w < 1.0) p = mix(pose(aOld), p, aNow.w);
    // Chỉ phần chân dài ra, cả thân được nâng theo; bàn chân vẫn chạm đất.
    p.y += clamp(p.y, 0.0, uHip) * aBuild.x;
    p += aFur * aBuild.y;
    vPos = (instanceMatrix * vec4(p, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(vPos, 1.0);
  }
`;

export const animalFragment = /* glsl */ `
  varying vec3 vColor;
  #ifndef FLAT
  varying vec3 vNormal;
  #endif
  varying vec3 vPos;
  varying float vGlow;
  ${LIGHTING}
  void main() {
    ${DEPTH_ONLY}
    // Sáng hơn cảnh vật một chút để dễ dõi theo, nhất là ban đêm.
    #ifdef FLAT
    // Mỗi tam giác một mặt phẳng, khỏi phải lưu pháp tuyến cho từng tư thế.
    // Con vật ở xa nhỏ hơn một điểm ảnh thì tích này bằng 0, chuẩn hóa sẽ ra số hỏng.
    vec3 face = cross(dFdx(vPos), dFdy(vPos));
    float area = length(face);
    vec3 n = area > 1e-12 ? face / area : vec3(0.0, 1.0, 0.0);
    #else
    vec3 n = normalize(vNormal);
    #endif
    gl_FragColor = vec4(shade(vColor, n, sunlight(vPos, n)) * 1.15 + vColor * 0.06, 1.0);
    // Con đang nổi lên trong mắt loài đang nhập vai.
    gl_FragColor.rgb += (vColor + 0.12) * vGlow * 0.55;
    ${MIST}
    ${OUTPUT}
  }
`;

/** Hạt rơi quanh chỗ đang nhìn: ra khỏi hộp phía này thì vòng lại phía kia. */
const FALLING = /* glsl */ `
  attribute vec4 aSeed;
  uniform vec3 uCenter;
  uniform float uBox;
  vec3 falling(vec3 moved) {
    vec3 p = aSeed.xyz * uBox + moved;
    return uCenter + mod(p - uCenter, uBox) - uBox * 0.5;
  }
`;

export const rainVertex = /* glsl */ `
  ${FALLING}
  attribute float aEnd;
  uniform vec3 uRainFall;
  uniform float uRain;
  uniform float uWind;
  uniform vec2 uWindDir;
  varying float vAlpha;
  void main() {
    vec3 p = falling(uRainFall);
    vec3 along = normalize(vec3(uWindDir.x * uWind * 9.0, -26.0, uWindDir.y * uWind * 9.0));
    p -= along * aEnd * uBox * 0.022;
    vAlpha = step(aSeed.w, uRain) * (1.0 - aEnd * 0.8) * step(0.0, p.y);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;
export const rainFragment = /* glsl */ `
  uniform vec3 uSkyColor;
  varying float vAlpha;
  void main() {
    gl_FragColor = vec4(uSkyColor * 1.1 + 0.12, vAlpha * 0.42);
    ${OUTPUT}
  }
`;

export const snowVertex = /* glsl */ `
  ${FALLING}
  uniform vec3 uSnowFall;
  uniform float uSnowfall;
  uniform float uTime;
  varying float vAlpha;
  void main() {
    vec3 p = falling(uSnowFall);
    p.xz += vec2(sin(uTime * 0.9 + aSeed.w * 40.0), cos(uTime * 0.7 + aSeed.w * 70.0)) * 0.4;
    vAlpha = step(aSeed.w, uSnowfall) * step(0.0, p.y);
    vec4 view = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * view;
    gl_PointSize = clamp((130.0 + aSeed.w * 110.0) / -view.z, 2.4, 8.0);
  }
`;
export const snowFragment = /* glsl */ `
  uniform vec3 uSkyColor;
  varying float vAlpha;
  void main() {
    float round = smoothstep(0.5, 0.2, length(gl_PointCoord - 0.5));
    gl_FragColor = vec4(uSkyColor * 1.4 + 0.2, vAlpha * round * 0.85);
    ${OUTPUT}
  }
`;

const BILLBOARD = /* glsl */ `
  attribute vec3 aBase;
  attribute float aSeed;
  uniform sampler2D uFields;
  uniform sampler2D uScars;
  uniform float uSize;
  uniform float uTime;
  uniform float uWind;
  uniform vec2 uWindDir;
  varying vec2 vUv;
  varying float vHeat;
  varying float vSeed;
  vec3 right() { return vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); }
  vec3 up() { return vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); }
`;

export const flameVertex = /* glsl */ `
  ${BILLBOARD}
  void main() {
    vec2 uv = (floor(aBase.xz) + 0.5) / uSize;
    vHeat = texture2D(uScars, uv).r;
    float tree = texture2D(uFields, uv).g;
    float size = smoothstep(0.0, 0.25, vHeat) * (0.5 + tree * 1.35) * (0.7 + aSeed * 0.6);
    vUv = vec2(position.x + 0.5, position.y);
    vSeed = aSeed;
    vec3 p = aBase + right() * position.x * size * 0.85;
    p.y += position.y * size * (1.25 + 0.2 * sin(uTime * 7.0 + aSeed * 40.0));
    p.xz += uWindDir * uWind * position.y * position.y * size * 0.5;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;
export const flameFragment = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying float vHeat;
  varying float vSeed;
  ${NOISE}
  void main() {
    float lick = noise(vec2(vUv.x * 4.0 + vSeed * 30.0, vUv.y * 3.0 - uTime * 3.2)) - 0.5;
    float x = abs(vUv.x - 0.5 + lick * 0.35 * vUv.y) * 2.0;
    float body = smoothstep(1.0 - vUv.y, (1.0 - vUv.y) * 0.25, x) * (1.0 - vUv.y);
    vec3 color = mix(vec3(1.0, 0.16, 0.02), vec3(1.0, 0.72, 0.25), smoothstep(0.25, 0.85, body));
    gl_FragColor = vec4(color, body * smoothstep(0.0, 0.2, vHeat) * 0.42);
    ${OUTPUT}
  }
`;

export const smokeVertex = /* glsl */ `
  ${BILLBOARD}
  varying float vAlpha;
  void main() {
    vHeat = texture2D(uScars, (floor(aBase.xz) + 0.5) / uSize).r;
    vUv = vec2(position.x + 0.5, position.y);
    vSeed = aSeed;
    float life = fract(uTime * 0.16 + aSeed * 7.0);
    float size = 0.9 + life * 3.6;
    vec3 p = aBase + vec3(0.0, 0.8 + life * 9.0, 0.0);
    p.xz += uWindDir * life * (1.0 + uWind * 8.0);
    p += right() * position.x * size + up() * (position.y - 0.5) * size;
    vAlpha = smoothstep(0.0, 0.15, life) * (1.0 - life) * smoothstep(0.0, 0.3, vHeat) * 0.6;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;
export const smokeFragment = /* glsl */ `
  uniform vec3 uSkyColor;
  uniform vec3 uSunColor;
  varying vec2 vUv;
  varying float vHeat;
  varying float vSeed;
  varying float vAlpha;
  ${NOISE}
  void main() {
    float soft = smoothstep(0.5, 0.12, length(vUv - 0.5) + (noise(vUv * 4.0 + vSeed * 50.0) - 0.5) * 0.22);
    gl_FragColor = vec4((uSkyColor + uSunColor * 0.35) * 0.16, soft * vAlpha);
    ${OUTPUT}
  }
`;

/** Mỗi dấu chân là một tấm vuông nằm trên ảnh phủ cả thung lũng */
export const printVertex = /* glsl */ `
  attribute vec3 aSpot;
  attribute vec2 aSize;
  uniform float uSize;
  varying vec2 vAt;
  varying vec2 vHalf;
  void main() {
    // Chừa chỗ cho phần tuyết xốp bị xô ra quanh dấu.
    vHalf = aSize;
    vAt = position.xy * (aSize.x + 0.12);
    float c = cos(aSpot.z), s = sin(aSpot.z);
    vec2 p = aSpot.xy + mat2(c, s, -s, c) * vAt;
    gl_Position = vec4(p / uSize * 2.0 - 1.0, 0.0, 1.0);
  }
`;

export const printFragment = /* glsl */ `
  varying vec2 vAt;
  varying vec2 vHalf;
  void main() {
    float d = length(vAt / vHalf);
    float hole = 1.0 - smoothstep(0.7, 1.15, d);
    float loose = 0.36 * (1.0 - smoothstep(0.0, 1.0, length(vAt / (vHalf + 0.11))));
    gl_FragColor = vec4(max(hole, loose), 0.0, 0.0, 1.0);
  }
`;

export const fadeVertex = /* glsl */ `
  void main() {
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const fadeFragment = /* glsl */ `
  uniform float uFade;
  void main() {
    gl_FragColor = vec4(uFade, 0.0, 0.0, 0.0);
  }
`;
