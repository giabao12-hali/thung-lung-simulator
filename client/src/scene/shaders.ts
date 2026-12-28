/** Phần GLSL dùng chung cho mọi vật liệu. */
export const LIGHTING = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyColor;
  uniform float uSnow;

  uniform highp sampler2D uShadowMap;
  uniform mat4 uShadowMatrix;
  uniform float uShadowTexel;
  uniform float uShadowGrain;

  /** 0 = trong bóng, 1 = ngoài nắng. p là vị trí trong thung lũng. */
  float sunlight(vec3 p, vec3 n) {
    float slant = 1.0 - max(dot(n, uSunDir), 0.0);
    vec3 s = (uShadowMatrix * vec4(p + n * (0.03 + uShadowGrain * (1.0 + 2.0 * slant)), 1.0)).xyz;
    if (s.x < 0.0 || s.y < 0.0 || s.x > 1.0 || s.y > 1.0) return 1.0;
    float depth = s.z - 0.0004 - uShadowGrain * 0.004;
    float lit = 0.0;
    for (int x = -1; x <= 1; x++) {
      for (int y = -1; y <= 1; y++) {
        lit += step(depth, textureLod(uShadowMap, s.xy + vec2(x, y) * uShadowTexel, 0.0).r);
      }
    }
    // Mờ dần ở mép bản đồ bóng để bóng phía xa không bị cắt thành đường thẳng.
    vec2 border = abs(s.xy * 2.0 - 1.0);
    return mix(lit / 9.0, 1.0, smoothstep(0.85, 1.0, max(border.x, border.y)));
  }

  vec3 shade(vec3 albedo, vec3 n, float lit) {
    float sun = clamp(dot(n, uSunDir) * 0.85 + 0.15, 0.0, 1.0) * lit;
    float sky = 0.65 + 0.35 * n.y;
    return albedo * (uSunColor * sun + uSkyColor * sky);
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

const OUTPUT = /* glsl */ `
  #include <colorspace_fragment>
`;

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
  uniform float uRain;
  uniform float uTime;
  varying float vRiver;
  varying vec3 vPos;
  varying vec3 vNormal;
  ${LIGHTING}
  ${NOISE}

  void main() {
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

    // Lòng và bờ sông: sỏi cuội ướt.
    float pebble = noise(vPos.xz * 9.0);
    vec3 bed = mix(vec3(0.16, 0.14, 0.11), vec3(0.42, 0.38, 0.31), smoothstep(0.35, 0.75, pebble));
    color = mix(color, bed, smoothstep(0.08, 0.38, vRiver + (grain - 0.5) * 0.18));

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
    float strata = noise(vec2((vPos.x - vPos.z) * 0.9 + grain, vPos.y * 1.7)) * 0.4 + grain * 0.35 + pebble * 0.25;
    color = mix(color, mix(vec3(0.17, 0.168, 0.175), vec3(0.35, 0.34, 0.335), smoothstep(0.25, 0.75, strata)), cliff * 0.9);
    vec3 mud = vec3(0.135, 0.09, 0.055) * (0.75 + 0.5 * pebble);
    float puddle = smoothstep(0.62, 0.72, noise(vPos.xz * 1.1 + 31.0) * (0.55 + 0.5 * scar.a));
    mud = mix(mud, uSkyColor * 0.42 + vec3(0.03, 0.045, 0.045), puddle * 0.8);
    color = mix(color, mud, mire * 0.85);
    color = mix(color, vec3(0.035, 0.032, 0.03) * (0.6 + grain), smoothstep(0.05, 0.7, scar.g + (grain - 0.5) * 0.3) * 0.88);
    color *= 1.0 - 0.32 * uRain;

    // Tuyết đọng quanh năm trên đỉnh núi, phủ khắp thung lũng vào mùa đông.
    float cap = smoothstep(uSnowline, uSnowline + 3.0, vPos.y + grain * 2.5);
    float snow = max(cap, uSnow * smoothstep(0.25, 0.6, 0.35 + grain * 0.6)) * smoothstep(0.55, 0.8, n.y) * (1.0 - cliff * (0.95 - 0.45 * smoothstep(0.55, 0.85, grain)));
    color = mix(color, vec3(0.60, 0.67, 0.76), snow * step(0.0, vPos.y) * 0.92);

    // Phủ màu nhạt theo vùng sống và kẻ đậm ở ranh giới.
    vec2 zuv = vPos.xz / uSize;
    vec4 zone = texture2D(uZones, zuv);
    vec2 e = vec2(0.55 / uSize, 0.0);
    float edge = length(texture2D(uZones, zuv + e.xy).rgb - texture2D(uZones, zuv - e.xy).rgb)
               + length(texture2D(uZones, zuv + e.yx).rgb - texture2D(uZones, zuv - e.yx).rgb);
    float border = smoothstep(0.12, 0.4, edge);
    color = mix(color, zone.rgb * 0.8, uZoneMix * zone.a * mix(0.2, 0.75, border));

    gl_FragColor = vec4(shade(color, n, sunlight(vPos, n)), 1.0);
    float ember = smoothstep(0.35, 0.75, noise(vPos.xz * 6.0 + uTime * 0.8));
    gl_FragColor.rgb += vec3(1.5, 0.36, 0.05) * scar.r * ember * 0.8;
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

export const waterVertex = /* glsl */ `
  attribute float aDepth;
  uniform float uLake;
  varying float vDepth;
  varying vec3 vPos;
  varying vec3 vView;
  void main() {
    vDepth = aDepth + uLake;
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
  uniform float uWind;
  uniform sampler2D uScars;
  uniform float uSize;
  varying float vDepth;
  varying vec3 vPos;
  varying vec3 vView;
  ${LIGHTING}
  ${NOISE}

${ICE}
  float waves(vec2 p) {
    return noise(p * 0.9 + uTime * 0.25) * 0.6 + noise(p * 2.3 - uTime * 0.35) * 0.4
         + noise(p * 8.0 + vec2(uTime * 3.1, -uTime * 2.7)) * 0.07 * uRain;
  }

  void main() {
    vec2 p = vPos.xz;
    float thick = texture2D(uScars, p / uSize).b;
    float rough = noise(p * 1.3) * 0.6 + noise(p * 4.0) * 0.4;
    // Băng lan thành từng mảng lởm chởm chứ không theo ô vuông.
    float iced = smoothstep(0.06, 0.2, thick + (rough - 0.5) * 0.14 * step(0.01, thick));
    float firm = smoothstep(0.3, 0.8, thick);
    float e = 0.12;
    float h = waves(p);
    vec3 n = normalize(vec3(h - waves(p + vec2(e, 0)), e * 2.6 / (0.8 + uWind * 0.8), h - waves(p + vec2(0, e))));
    n = normalize(mix(n, vec3(0, 1, 0), iced * 0.93));
    vec3 view = normalize(vView);

    vec3 color = mix(uShallow, uDeep, smoothstep(0.0, 2.6, vDepth));
    float fresnel = pow(1.0 - max(dot(n, view), 0.0), 3.0);
    float lit = sunlight(vPos, vec3(0.0, 1.0, 0.0));
    color = shade(color, n, lit) + uSkyColor * fresnel * 1.1;
    float glint = pow(max(dot(reflect(-uSunDir, n), view), 0.0), 120.0);
    color += uSunColor * glint * 0.8 * lit * (1.0 - iced * 0.8);
    float foam = smoothstep(0.22, 0.0, vDepth + (h - 0.5) * 0.25);
    color = mix(color, shade(vec3(0.75, 0.82, 0.8), n, lit), foam * 0.55 * (1.0 - iced));

    vec3 ice = iceColor(p, rough, thick);
    color = mix(color, shade(ice, n, lit), iced * 0.95);
    gl_FragColor = vec4(color, mix(0.82, 0.97, max(iced, smoothstep(0.0, 1.5, vDepth))));
    ${OUTPUT}
  }
`;

export const riverVertex = /* glsl */ `
  attribute vec2 aFlow;
  attribute float aDepth;
  attribute float aRapid;
  uniform float uLake;
  varying vec2 vFlow;
  varying float vDepth;
  varying float vRapid;
  varying vec3 vPos;
  varying vec3 vView;
  void main() {
    // Hạn thì sông cạn bớt, mưa thì dâng.
    float level = uLake * 0.55 + 0.02;
    vFlow = aFlow;
    vDepth = aDepth + level;
    vRapid = aRapid;
    vPos = position + vec3(0.0, level, 0.0);
    vec4 world = modelMatrix * vec4(vPos, 1.0);
    vView = cameraPosition - world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

export const riverFragment = /* glsl */ `
  uniform float uTime;
  uniform float uRain;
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

  /** Gợn kéo dài theo dòng chảy */
  float ripple(vec2 p, vec2 dir) {
    vec2 q = vec2(dot(p, dir) * 1.5, dot(p, vec2(-dir.y, dir.x)) * 4.5);
    return noise(q) * 0.6 + noise(q * 2.3 + 7.0) * 0.4;
  }

  /** Hai lớp gợn trôi so le rồi hòa vào nhau, để chảy mãi mà không bị kéo giãn ở khúc quanh. */
  float current(vec2 p, vec2 dir) {
    float t = uTime * 0.55;
    float a = fract(t), b = fract(t + 0.5);
    float first = ripple(p - vFlow * a * 1.7, dir);
    float second = ripple(p - vFlow * b * 1.7 + 13.0, dir);
    return mix(first, second, abs(a * 2.0 - 1.0));
  }

  void main() {
    vec2 p = vPos.xz;
    vec2 dir = normalize(vFlow + 1e-4);
    float e = 0.08;
    float h = current(p, dir);
    vec3 n = normalize(vec3(h - current(p + vec2(e, 0.0), dir), 0.3, h - current(p + vec2(0.0, e), dir)));
    float thick = texture2D(uScars, p / uSize).b;
    float rough = noise(p * 1.3) * 0.6 + noise(p * 4.0) * 0.4;
    float iced = smoothstep(0.06, 0.2, thick + (rough - 0.5) * 0.14 * step(0.01, thick));
    n = normalize(mix(n, vec3(0.0, 1.0, 0.0), iced * 0.93));
    float lit = sunlight(vPos, vec3(0.0, 1.0, 0.0));

    vec3 clear = mix(vec3(0.16, 0.36, 0.34), vec3(0.05, 0.19, 0.23), smoothstep(0.0, 0.6, vDepth));
    // Mưa to cuốn đất xuống làm nước đục.
    vec3 color = mix(clear, vec3(0.27, 0.21, 0.13), uRain * 0.6);
    float fresnel = pow(1.0 - max(dot(n, normalize(vView)), 0.0), 3.0);
    color = shade(color, n, lit) + uSkyColor * fresnel * 0.8;
    float white = smoothstep(0.78 - vRapid * 0.42, 0.95 - vRapid * 0.3, h) * (0.35 + vRapid * 0.6);
    white = max(white, smoothstep(0.10, 0.0, vDepth + (h - 0.5) * 0.12) * 0.4);
    color = mix(color, shade(vec3(0.78, 0.85, 0.84), n, lit), white * (1.0 - iced));

    color = mix(color, shade(iceColor(p, rough, thick), n, lit), iced * 0.95);
    // Ra tới hồ thì hòa vào mặt hồ.
    float mouth = smoothstep(0.02, 0.35, vPos.y - uLake);
    gl_FragColor = vec4(color, mix(0.62, 0.95, max(max(iced, white), smoothstep(0.0, 0.7, vDepth))) * mouth);
    ${OUTPUT}
  }
`;

export const grassVertex = /* glsl */ `
  attribute vec3 aOffset;
  attribute vec3 aRandom;
  uniform sampler2D uFields;
  uniform float uTime;
  uniform float uSize;
  uniform float uWind;
  uniform vec2 uWindDir;
  uniform float uBlade;
  varying float vStraw;
  varying float vTip;
  varying float vTint;
  varying vec3 vPos;
  void main() {
    vec4 field = texture2D(uFields, aOffset.xz / uSize);
    float grow = smoothstep(0.12 + aRandom.y * 0.3, 0.75, field.r) * (1.0 - smoothstep(0.35, 0.8, field.g));
    float height = grow * (0.45 + aRandom.y * 0.4) * uBlade;
    float a = aRandom.x * 6.2831;
    vec3 p = vec3(position.x * cos(a), position.y * height, position.x * sin(a)) ;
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
    gl_FragColor = vec4(shade(color, vec3(0.0, 1.0, 0.0), sunlight(vPos, vec3(0.0, 1.0, 0.0))), 1.0);
    ${OUTPUT}
  }
`;

export const treeVertex = /* glsl */ `
  attribute float aLeaf;
  attribute vec3 aOffset;
  attribute vec2 aTile;
  attribute vec3 aRandom;
  uniform sampler2D uFields;
  uniform float uTime;
  uniform float uFoliage;
  uniform float uEvergreen;
  uniform sampler2D uScars;
  uniform float uWind;
  uniform vec2 uWindDir;
  varying float vChar;
  varying float vFire;
  varying vec3 vNormal;
  varying float vLeaf;
  varying float vTint;
  varying float vUp;
  varying vec3 vPos;
  void main() {
    float age = texture2D(uFields, aTile).g;
    float scale = age < 0.03 ? 0.0 : mix(0.28, 1.25, age) * (0.8 + aRandom.y * 0.4);
    vec3 p = position;
    vec3 crown = vec3(0.0, 1.45, 0.0);
    vFire = texture2D(uScars, aTile).r;
    // Cháy tới đâu thì tán lá đen và rụng tới đó.
    vChar = step(0.004, vFire) * (1.0 - vFire * 0.8);
    float full = mix(uFoliage, 1.0, uEvergreen) * (1.0 - 0.7 * vChar);
    p = mix(p, crown + (p - crown) * full, aLeaf);
    float a = aRandom.x * 6.2831;
    mat2 turn = mat2(cos(a), -sin(a), sin(a), cos(a));
    p.xz = turn * p.xz;
    p.xz += uWindDir * (sin(uTime * 1.3 + aOffset.x * 0.4 + aOffset.z * 0.3) * 0.035 * (0.6 + uWind * 1.6) + max(0.0, uWind - 0.3) * 0.09) * p.y;
    vNormal = normal;
    vNormal.xz = turn * vNormal.xz;
    vLeaf = aLeaf;
    vTint = aRandom.z;
    vUp = position.y;
    vPos = p * scale + aOffset;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(vPos, 1.0);
  }
`;

export const treeFragment = /* glsl */ `
  uniform vec3 uLeafColor;
  uniform float uEvergreen;
  uniform vec4 uFocus;
  uniform vec2 uFocusDir;
  uniform float uTime;
  varying float vChar;
  varying float vFire;
  varying vec3 vNormal;
  varying float vLeaf;
  varying float vTint;
  varying float vUp;
  varying vec3 vPos;
  ${LIGHTING}
  void main() {
    vec3 n = normalize(vNormal);
    // Đục lưới những cây nằm giữa camera và con vật đang chọn.
    vec2 off = vPos.xz - uFocus.xz;
    float near = length(off - uFocusDir * clamp(dot(off, uFocusDir), 0.0, 6.0));
    float hidden = uFocus.w * smoothstep(3.2, 1.8, near) * 0.85;
    if (hidden > fract(dot(floor(gl_FragCoord.xy), vec2(0.754877, 0.569840)))) discard;

    vec3 leaf = mix(uLeafColor * mix(vec3(0.8, 0.9, 0.8), vec3(1.2, 1.05, 0.95), vTint),
                    vec3(0.055, 0.15, 0.085) * (0.8 + vTint * 0.6), uEvergreen);
    leaf *= 0.72 + 0.2 * vUp;
    vec3 color = mix(vec3(0.13, 0.08, 0.05), leaf, vLeaf);
    color = mix(color, vec3(0.60, 0.67, 0.76), uSnow * smoothstep(0.25, 0.7, n.y) * vLeaf * 0.9);
    color = mix(color, vec3(0.02, 0.018, 0.016), vChar);
    gl_FragColor = vec4(shade(color, n, sunlight(vPos, n)), 1.0);
    gl_FragColor.rgb += vec3(1.1, 0.3, 0.04) * vFire * vLeaf * (0.35 + 0.25 * sin(uTime * 9.0 + vPos.x * 5.0 + vPos.y * 7.0));
    ${OUTPUT}
  }
`;

export const animalVertex = /* glsl */ `
  attribute vec3 aColor;
  varying vec3 vColor;
  varying vec3 vNormal;
  varying vec3 vPos;
  void main() {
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
  varying vec3 vColor;
  varying vec3 vPos;
  vec3 pose(vec4 a) {
    vec3 p = texelFetch(uPoses, ivec2(gl_VertexID, int(a.x)), 0).xyz;
    return a.z > 0.0 ? mix(p, texelFetch(uPoses, ivec2(gl_VertexID, int(a.y)), 0).xyz, a.z) : p;
  }
  void main() {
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
  ${LIGHTING}
  void main() {
    // Sáng hơn cảnh vật một chút để dễ dõi theo, nhất là ban đêm.
    #ifdef FLAT
    // Mỗi tam giác một mặt phẳng, khỏi phải lưu pháp tuyến cho từng tư thế.
    vec3 n = normalize(cross(dFdx(vPos), dFdy(vPos)));
    #else
    vec3 n = normalize(vNormal);
    #endif
    gl_FragColor = vec4(shade(vColor, n, sunlight(vPos, n)) * 1.15 + vColor * 0.06, 1.0);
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
