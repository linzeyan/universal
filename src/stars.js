import * as THREE from "three";
import { KM_PC } from "./astro.js";
import { bvToRgb } from "./color.js";
import starsUrl from "./data/stars.bin?url";
import FAMOUS from "./data/famous.json";

const VERT = `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  uniform float uKmPerPc; uniform float uMlim; uniform float uAlpha; uniform float uPixel;
  uniform int uHide;
  attribute float aAbsMag; attribute vec3 aColor;
  varying vec3 vColor; varying float vI;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float dpc = max(length(mv.xyz / uKmPerPc), 1e-6);
    float m = aAbsMag + 5.0 * log(dpc) / log(10.0) - 5.0;
    float flux = pow(10.0, -0.4 * (m - uMlim));
    vI = clamp(flux, 0.0, 1.0) * uAlpha;
    vColor = aColor * (1.0 + clamp(log(max(flux, 1.0)) * 0.25, 0.0, 2.0));
    gl_PointSize = uPixel * clamp(1.6 + 1.6 * log(max(flux, 1.0)), 1.6, 14.0);
    if (vI < 0.004 || gl_VertexID == uHide) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    #include <logdepthbuf_vertex>
  }`;

const FRAG = `
  #include <common>
  #include <logdepthbuf_pars_fragment>
  varying vec3 vColor; varying float vI;
  void main() {
    #include <logdepthbuf_fragment>
    float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
    if (d > 1.0) discard;
    float core = exp(-d * d * 9.0);
    float halo = exp(-d * 3.5) * 0.35;
    gl_FragColor = vec4(vColor, vI * (core + halo));
  }`;

export async function loadStars(pixelRatio) {
  const buf = await (await fetch(starsUrl)).arrayBuffer();
  const f = new Float32Array(buf);
  const extra = FAMOUS.filter((s) => s.i === null);
  const base = f.length / 5,
    n = base + extra.length;
  extra.forEach((s, k) => (s.i = base + k));
  const pos = new Float32Array(n * 3),
    absMag = new Float32Array(n),
    col = new Float32Array(n * 3);
  for (let i = 0; i < base; i++) {
    const x = f[i * 5],
      y = f[i * 5 + 1],
      z = f[i * 5 + 2];
    pos[i * 3] = x * KM_PC;
    pos[i * 3 + 1] = z * KM_PC;
    pos[i * 3 + 2] = -y * KM_PC;
    absMag[i] = f[i * 5 + 3];
    col.set(bvToRgb(f[i * 5 + 4]), i * 3);
  }
  for (const s of FAMOUS) {
    if (!s.pos) continue;
    const [x, y, z] = s.pos;
    pos.set([x * KM_PC, z * KM_PC, -y * KM_PC], s.i * 3);
    absMag[s.i] = s.mag - 5 * Math.log10(Math.hypot(x, y, z)) + 5;
    col.set(bvToRgb(s.bv), s.i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aAbsMag", new THREE.BufferAttribute(absMag, 1));
  geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uKmPerPc: { value: KM_PC },
      uMlim: { value: 6.5 },
      uAlpha: { value: 1 },
      uPixel: { value: pixelRatio },
      uHide: { value: -1 },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 3;
  const named = FAMOUS.map((s) => ({
    ...s,
    pos: Array.from(pos.subarray(s.i * 3, s.i * 3 + 3)),
    absMag: absMag[s.i],
  }));
  return { pts: pts, mat: mat, named: named };
}

export function starSwarm(
  cloud,
  { count, inner, outer, slope, young, mags, clusterMag },
) {
  const pos = new Float32Array(count * 3),
    absMag = new Float32Array(count),
    col = new Float32Array(count * 3);
  const k = 3 - slope,
    a = Math.pow(inner, k),
    b = Math.pow(outer, k);
  for (let i = 0; i < count; i++) {
    const r =
      Math.pow(a + Math.random() * (b - a), 1 / k) * (0.5 + Math.random());
    const y = 2 * Math.random() - 1,
      t = 2 * Math.PI * Math.random(),
      s = Math.sqrt(1 - y * y);
    pos.set([r * s * Math.cos(t), r * y, r * s * Math.sin(t)], i * 3);
    if (clusterMag) absMag[i] = clusterMag + 2.6 * (Math.random() - 0.5);
    else {
      const m = mags[1] + Math.log10(Math.random() + 1e-4) / 0.42;
      absMag[i] = Math.max(mags[0], m) - 5 * Math.log10(r / KM_PC) + 5;
    }
    const bv = Math.random() < young ? -0.25 : 0.85 + 0.8 * Math.random();
    col.set(bvToRgb(bv), i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aAbsMag", new THREE.BufferAttribute(absMag, 1));
  geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...cloud.mat.uniforms,
      uMlim: { value: 6.5 },
      uAlpha: { value: 1 },
      uHide: { value: -1 },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 3;
  return pts;
}
