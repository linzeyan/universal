import * as THREE from "three";
import { SUN_RGB } from "./color.js";
import sunUrl from "./data/tex/sun.jpg";
import mercuryUrl from "./data/tex/mercury.jpg";
import venusUrl from "./data/tex/venus_atmosphere.jpg";
import earthDayUrl from "./data/tex/earth_day.jpg";
import earthNightUrl from "./data/tex/earth_night.jpg";
import earthCloudsUrl from "./data/tex/earth_clouds.jpg";
import moonUrl from "./data/tex/moon.jpg";
import marsUrl from "./data/tex/mars.jpg";
import jupiterUrl from "./data/tex/jupiter.jpg";
import saturnUrl from "./data/tex/saturn.jpg";
import saturnRingUrl from "./data/tex/saturn_ring.png";
import uranusUrl from "./data/tex/uranus.jpg";
import neptuneUrl from "./data/tex/neptune.jpg";

const loader = new THREE.TextureLoader();
function tex(url, onLoad) {
  const t = loader.load(url, onLoad);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const MAPS = {
  Mercury: mercuryUrl,
  Venus: venusUrl,
  Mars: marsUrl,
  Jupiter: jupiterUrl,
  Saturn: saturnUrl,
  Uranus: uranusUrl,
  Neptune: neptuneUrl,
  Moon: moonUrl,
};

const ATMOS = {
  Earth: [0x5a9bff, 1.0],
  Venus: [0xffe2b0, 0.7],
  Mars: [0xffa070, 0.25],
  Jupiter: [0xffe6c0, 0.35],
  Saturn: [0xffe6c0, 0.35],
  Uranus: [0xdbf3ff, 0.5],
  Neptune: [0xcef1ff, 0.5],
  Titan: [0xffb060, 0.8],
};

const LOGDEPTH_V = `#include <common>
#include <logdepthbuf_pars_vertex>`;
const LOGDEPTH_F = `#include <common>
#include <logdepthbuf_pars_fragment>`;

const VIEW_VERT = `${LOGDEPTH_V}
varying vec2 vUv; varying vec3 vN; varying vec3 vView;
void main() {
  vUv = uv;
  vN = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vView = -mv.xyz;
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}`;

export const litMaterials = [];

function earthMaterial() {
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uDay: { value: tex(earthDayUrl) },
      uNight: { value: tex(earthNightUrl) },
      uClouds: { value: tex(earthCloudsUrl) },
      uSunDir: { value: new THREE.Vector3(1, 0, 0) },
    },
    vertexShader: VIEW_VERT,
    fragmentShader: `${LOGDEPTH_F}
uniform sampler2D uDay; uniform sampler2D uNight; uniform sampler2D uClouds; uniform vec3 uSunDir;
varying vec2 vUv; varying vec3 vN; varying vec3 vView;
void main() {
  #include <logdepthbuf_fragment>
  vec3 n = normalize(vN);
  float ndl = dot(n, uSunDir);
  float light = max(ndl, 0.0);
  vec3 day = texture2D(uDay, vUv).rgb;
  float cloud = texture2D(uClouds, vUv).r;
  vec3 night = texture2D(uNight, vUv).rgb * smoothstep(0.08, -0.2, ndl) * 2.2;
  vec3 h = normalize(uSunDir + normalize(vView));
  float water = 1.0 - smoothstep(0.04, 0.12, day.r + day.g * 0.3);
  float spec = pow(max(dot(n, h), 0.0), 60.0) * water * light * 0.6;
  vec3 col = mix(day * light + spec, vec3(light * 1.05), cloud * 0.85);
  col += night * (1.0 - cloud);
  gl_FragColor = vec4(col, 1.0);
}`,
  });
  litMaterials.push(m);
  return m;
}

function atmosphere(radius, color, strength) {
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uSunDir: { value: new THREE.Vector3(1, 0, 0) },
      uStrength: { value: strength },
    },
    vertexShader: VIEW_VERT,
    fragmentShader: `${LOGDEPTH_F}
uniform vec3 uColor; uniform vec3 uSunDir; uniform float uStrength;
varying vec2 vUv; varying vec3 vN; varying vec3 vView;
void main() {
  #include <logdepthbuf_fragment>
  vec3 n = normalize(vN);
  vec3 v = normalize(vView);
  float rim = pow(1.0 - abs(dot(n, v)), 2.5);
  float lit = smoothstep(-0.25, 0.4, dot(n, uSunDir));
  gl_FragColor = vec4(uColor * rim * lit * uStrength, 1.0);
}`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
  litMaterials.push(m);
  return new THREE.Mesh(new THREE.SphereGeometry(radius * 1.03, 64, 48), m);
}

const TRUE_COLOR = {
  Uranus: [0.706, 0.898, 1],
  Neptune: [0.616, 0.88, 1],
};

const srgbToLinear = (v) =>
  v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
const LINEAR = Float64Array.from({ length: 256 }, (_, i) =>
  srgbToLinear(i / 255),
);
const luma = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

function recolor(tex, target) {
  const img = tex.image;
  const cv = document.createElement("canvas");
  cv.width = img.width;
  cv.height = img.height;
  const g = cv.getContext("2d");
  g.drawImage(img, 0, 0);
  const im = g.getImageData(0, 0, cv.width, cv.height),
    d = im.data;
  const L = new Float32Array(d.length / 4);
  let sum = 0;
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    L[p] =
      0.2126 * LINEAR[d[i]] +
      0.7152 * LINEAR[d[i + 1]] +
      0.0722 * LINEAR[d[i + 2]];
    sum += L[p];
  }
  const gain = (0.5 * L.length) / sum / luma(target);
  const SRGB = Uint8ClampedArray.from({ length: 65537 }, (_, i) =>
    linearToSrgb8(i / 65536),
  );
  for (let i = 0, p = 0; i < d.length; i += 4, p++)
    for (let c = 0; c < 3; c++)
      d[i + c] =
        SRGB[Math.min(65536, Math.round(target[c] * L[p] * gain * 65536))];
  g.putImageData(im, 0, 0);
  tex.image = cv;
  tex.needsUpdate = true;
}
const linearToSrgb8 = (v) =>
  Math.round(
    255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055),
  );

export function bodyMaterial(name, fallbackMap) {
  if (name === "Earth") return earthMaterial();
  const url = MAPS[name];
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
  const target = TRUE_COLOR[name];
  mat.map = url ? tex(url, target && ((t) => recolor(t, target))) : fallbackMap;
  return mat;
}

export function bodyExtras(name, radius) {
  const out = [];
  const a = ATMOS[name];
  if (a) out.push(atmosphere(radius, a[0], a[1]));
  return out;
}

export function saturnRings() {
  const ri = 74500,
    ro = 140220;
  const geo = new THREE.RingGeometry(ri, ro, 256, 1);
  const pos = geo.attributes.position,
    uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getY(i));
    uv.setXY(i, (r - ri) / (ro - ri), 0.5);
  }
  const m = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      map: tex(saturnRingUrl),
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      roughness: 1,
      metalness: 0,
    }),
  );
  m.rotation.x = Math.PI / 2;
  return m;
}

export function sunMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: tex(sunUrl) },
      uTint: { value: new THREE.Vector3(...SUN_RGB) },
    },
    vertexShader: VIEW_VERT,
    fragmentShader: `${LOGDEPTH_F}
uniform sampler2D uMap; uniform vec3 uTint;
varying vec2 vUv; varying vec3 vN; varying vec3 vView;
void main() {
  #include <logdepthbuf_fragment>
  float mu = max(dot(normalize(vN), normalize(vView)), 0.0);
  float limb = 1.0 - 0.6 * (1.0 - mu) - 0.2 * (1.0 - mu) * (1.0 - mu);
  vec3 t = texture2D(uMap, vUv).rgb;
  vec3 c = mix(vec3(dot(t, vec3(0.3, 0.55, 0.15))), t, 0.2) * uTint;
  gl_FragColor = vec4(c * limb * 3.0, 1.0);
}`,
  });
}
