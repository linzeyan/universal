import * as THREE from "three";
import { KM_AU, cometPathEcl, eclToRender, showerOrbit } from "./astro.js";
import { glowSprite, rockMaterial } from "./textures.js";

const ION_RGB = [0.36, 0.62, 1];
const DUST_RGB = [1, 0.86, 0.64];
const COMA = new THREE.Color(0.5, 0.95, 0.78);
const ACTIVE_AU = 4;

const TAIL_VERT = `
#include <common>
#include <logdepthbuf_pars_vertex>
uniform vec3 uAxis; uniform vec3 uLag; uniform float uLen; uniform float uCurve; uniform vec2 uWidth;
varying vec2 vST;
void main() {
  float t = position.y, s = position.x;
  vec3 c = uLen * (uAxis * t + uLag * uCurve * t * t);
  vec4 mv = modelViewMatrix * vec4(c, 1.0);
  vec3 along = mat3(modelViewMatrix) * normalize(uAxis + 2.0 * uCurve * t * uLag);
  vec3 side = cross(along, normalize(-mv.xyz));
  float k = length(side);
  mv.xyz += side / max(k, 1e-3) * s * uLen * mix(uWidth.x, uWidth.y, pow(t, 0.75));
  vST = vec2(s, t);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}`;

const TAIL_FRAG = `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 uColor; uniform float uGain; uniform float uRays;
varying vec2 vST;
float ray(float x) {
  float i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(fract(sin(i * 127.1) * 43758.5453), fract(sin((i + 1.0) * 127.1) * 43758.5453), f);
}
void main() {
  #include <logdepthbuf_fragment>
  float s = vST.x, t = vST.y;
  float across = exp(-s * s * 4.5) * (1.0 - s * s);
  float along = pow(1.0 - t, 1.7) * smoothstep(0.0, 0.015, t + 0.01);
  float rays = mix(1.0, 0.45 + 1.1 * ray(s * 7.0 + 20.0), uRays);
  gl_FragColor = vec4(uColor, uGain * across * along * rays);
}`;

function tailMesh(rgb, width, curve, rays) {
  const geo = new THREE.PlaneGeometry(2, 1, 16, 48).translate(0, 0.5, 0);
  const uniforms = {
    uAxis: { value: new THREE.Vector3(1, 0, 0) },
    uLag: { value: new THREE.Vector3() },
    uLen: { value: 1 },
    uCurve: { value: curve },
    uWidth: { value: new THREE.Vector2(...width) },
    uColor: { value: new THREE.Color().setRGB(...rgb) },
    uGain: { value: 1 },
    uRays: { value: rays },
  };
  const m = new THREE.Mesh(
    geo,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: TAIL_VERT,
      fragmentShader: TAIL_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    }),
  );
  m.frustumCulled = false;
  return m;
}

export function cometTail(radiusKm) {
  const group = new THREE.Group();
  const dust = tailMesh(DUST_RGB, [0.012, 0.16], 0.32, 0);
  const ion = tailMesh(ION_RGB, [0.006, 0.05], 0.03, 1);
  const coma = glowSprite(COMA, 1);
  group.add(dust, ion, coma);
  group.visible = false;
  const size = THREE.MathUtils.clamp(Math.sqrt(radiusKm / 5), 0.45, 1.8);
  const active = (rAU) => THREE.MathUtils.smoothstep(ACTIVE_AU - rAU, 0, 3);
  const lengthAt = (rAU) =>
    (0.3 * size * active(rAU) * KM_AU) / Math.max(0.35, Math.sqrt(rAU));
  return {
    group,
    lengthAt,
    update(rAU, away, lag, camKm) {
      group.visible = rAU < ACTIVE_AU;
      if (!group.visible) return;
      const act = active(rAU);
      const len = lengthAt(rAU);
      const comaKm = 3.2e5 * size * (0.35 + act);
      const open = THREE.MathUtils.smoothstep(
        camKm,
        comaKm * 0.1,
        comaKm * 1.5,
      );
      for (const [m, k, g] of [
        [dust, 0.75, 0.6],
        [ion, 1, 0.55],
      ]) {
        const u = m.material.uniforms;
        u.uAxis.value.copy(away);
        u.uLag.value.copy(lag);
        u.uLen.value = len * k;
        u.uGain.value = g * act * open;
      }
      coma.scale.setScalar(comaKm);
      coma.material.opacity = 0.85 * act * open;
    },
  };
}

const NECK = {
  Halley: 0.18,
  Tuttle: 0.4,
  "Churyumov–Gerasimenko": 0.45,
  "Hartley 2": 0.3,
  Toutatis: 0.3,
  Itokawa: 0.2,
  Arrokoth: 0.6,
};
const RIDGE = { Bennu: 0.1, Ryugu: 0.13, Didymos: 0.08 };
const ROCK_COLOR = {
  comet: 0x8d867c,
  interstellar: 0x9a7f6d,
  asteroid: 0x9b9085,
  tno: 0xb0846a,
};
const GREY = /^(Pallas|Hygiea|Psyche|Lutetia|Phaethon|Bennu|Ryugu)$/;

export function rockMesh(b) {
  const dims = b.dims || [2, 2, 2].map((x) => x * b.radiusKm);
  const mesh = new THREE.Mesh(
    rockGeometry(b),
    rockMaterial(GREY.test(b.en) ? 0x8a8a8c : ROCK_COLOR[b.kind]),
  );
  mesh.scale.set(dims[0] / 2, dims[2] / 2, dims[1] / 2);
  const tilt = new THREE.Group();
  tilt.add(mesh);
  tilt.rotation.set((b.i * Math.PI) / 180, 0, 0.3);
  tilt.userData.spin = mesh;
  return tilt;
}

function rockGeometry(b) {
  const geo = new THREE.SphereGeometry(1, 128, 88);
  const p = geo.attributes.position;
  const rough = THREE.MathUtils.clamp(90 / b.radiusKm, 0.06, 1);
  const neck = NECK[b.en] || 0,
    ridge = RIDGE[b.en] || 0;
  let s = Math.round(b.node * 1000) * 9301 + 49297;
  const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const lumps = Array.from({ length: 34 }, (_, k) => {
    const z = rnd() * 2 - 1,
      a = rnd() * Math.PI * 2,
      r = Math.sqrt(1 - z * z);
    const w = k < 8 ? 0.5 + rnd() * 0.4 : 0.1 + rnd() * 0.18;
    const h = k < 8 ? 0.16 * (rnd() - 0.35) : -0.035 * (0.4 + rnd());
    return [r * Math.cos(a), z, r * Math.sin(a), w, h];
  });
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    let k = 1;
    for (const [cx, cy, cz, w, h] of lumps) {
      const d2 = (x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2;
      k += h * Math.exp(-d2 / (w * w));
    }
    k = 1 + (k - 1) * rough + ridge * Math.exp(-((y / 0.22) ** 2));
    const waist = 1 - neck * Math.exp(-(((x - 0.12) / 0.3) ** 2));
    p.setXYZ(i, x * k, y * k * waist, z * k * waist);
  }
  geo.computeVertexNormals();
  return geo;
}

export function meteorStream(shower) {
  const { pos, el } = showerOrbit(shower);
  const base = eclToRender(pos);
  const path = cometPathEcl({ ...el, tp: 0 }, 3.2, 2400).map(eclToRender);
  const near = path.map((p, k) => {
    const d = Math.hypot(p[0] - base[0], p[1] - base[1], p[2] - base[2]);
    return [k, 1 / (0.12 + d)];
  });
  let sum = 0;
  const cdf = near.map(([, w]) => (sum += w));
  const n = 2600,
    xyz = new Float32Array(n * 6),
    rgb = new Float32Array(n * 6);
  const gauss = () =>
    Math.sqrt(-2 * Math.log(1 - Math.random())) *
    Math.cos(2 * Math.PI * Math.random());
  for (let i = 0; i < n; i++) {
    const want = Math.random() * sum;
    let lo = 0,
      hi = cdf.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cdf[mid] < want) lo = mid + 1;
      else hi = mid;
    }
    const k = Math.min(Math.max(lo, 1), path.length - 2);
    const a = path[k - 1],
      b = path[k + 1],
      c = path[k];
    const t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const len = Math.hypot(...t) || 1;
    const spread = 0.022,
      streak = 0.008 + 0.012 * Math.random();
    const dim = 0.25 + 0.75 * Math.random();
    for (let j = 0; j < 3; j++) {
      const head = c[j] - base[j] + gauss() * spread;
      xyz[i * 6 + j] = head * KM_AU;
      xyz[i * 6 + 3 + j] = (head - (t[j] / len) * streak) * KM_AU;
      rgb[i * 6 + j] = [1, 0.9, 0.72][j] * dim;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(xyz, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
  const lines = new THREE.LineSegments(
    geo,
    new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  lines.frustumCulled = false;
  return lines;
}

const REMNANT_FRAC = {
  "SN 185": 0.95,
  "SN 1006": 0.84,
  "SN 1054": 0.95,
  "SN 1181": 0.68,
  "SN 1572": 0.93,
  "SN 1604": 0.8,
  "Cas A": 0.82,
  "SN 1987A": 0.27,
};

export function remnantPhoto(r, url, radiusKm) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: null }, uGain: { value: 0 } },
    vertexShader: `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}`,
    fragmentShader: `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform sampler2D uMap; uniform float uGain;
varying vec2 vUv;
void main() {
  #include <logdepthbuf_fragment>
  vec3 c = max(texture2D(uMap, vUv).rgb - 0.012, 0.0);
  float r = length(vUv - 0.5) * 2.0;
  gl_FragColor = vec4(c * uGain * (1.0 - smoothstep(0.78, 1.0, r)), 1.0);
}`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  mesh.visible = false;
  new THREE.TextureLoader().load(url, (tex) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    const { width: w, height: h } = tex.image;
    const size = (2 * radiusKm) / REMNANT_FRAC[r.en];
    mesh.scale.set(size, (size * h) / w, 1);
    mat.uniforms.uMap.value = tex;
    mat.uniforms.uGain.value = 1;
    mesh.visible = true;
  });
  return mesh;
}
