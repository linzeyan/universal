import * as THREE from "three";
import { DEG, KM_KPC, KM_PC, TAU, V0_KMS } from "./astro.js";
import ARMS from "./data/mw_arms.json";
import { bvToRgb, HII_RGB } from "./color.js";

const KMSKPC_TO_RAD_MYR = 1.0227121650537077e-3;
const OMEGA_ARMS = 28 * KMSKPC_TO_RAD_MYR;
const OMEGA_BAR = 39 * KMSKPC_TO_RAD_MYR;
const THICK_LAG_KMS = 30;
const omegaAt = (Rkpc, lagKms) =>
  ((V0_KMS - lagKms) / Math.sqrt(Rkpc * Rkpc + 0.36)) * KMSKPC_TO_RAD_MYR;
const BAR_ANGLE = 27 * DEG;
const ARM_EXTEND_DEG = 150;
const WIDTH_SLOPE = ARMS.arm_width_pc_at_R.slope_pc_per_kpc / 1000;

const ARM_NAMES = {
  "3-kpc(N)": ["3 kpc 臂", "3-kpc Arm"],
  Norma: ["矩尺臂", "Norma Arm"],
  "Sct-Cen": ["盾牌–半人馬臂", "Scutum–Centaurus Arm"],
  "Sgr-Car": ["人馬–船底臂", "Sagittarius–Carina Arm"],
  Local: ["本地臂（獵戶臂）", "Local (Orion) Arm"],
  Perseus: ["英仙臂", "Perseus Arm"],
  Outer: ["外臂", "Outer Arm"],
};

function randn() {
  return (
    Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(TAU * Math.random())
  );
}

const VERT = `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  uniform float uTimeMyr; uniform float uProj; uniform float uFadeNear; uniform float uFadeFar; uniform float uAlpha;
  attribute float aR; attribute float aAng; attribute float aY; attribute float aSize; attribute float aOmega; attribute float aLum;
  attribute vec3 aColor;
  varying vec3 vColor; varying float vAlpha;
  void main() {
    vColor = aColor;
    float ang = aAng - aOmega * uTimeMyr;
    vec3 p = vec3(aR * cos(ang), aY, -aR * sin(ang));
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float d = -mv.z;
    float px = aSize * uProj / max(d, 1.0);
    float cover = clamp(px / 1.2, 0.0, 1.0);
    float spread = 1.2 / max(px, 1.2);
    vAlpha = uAlpha * aLum * smoothstep(uFadeNear, uFadeFar, d) * cover * mix(1.0, spread, 0.5);
    gl_PointSize = clamp(px, 1.2, 40.0);
    #include <logdepthbuf_vertex>
  }`;

const FRAG = `
  #include <common>
  #include <logdepthbuf_pars_fragment>
  varying vec3 vColor; varying float vAlpha;
  void main() {
    #include <logdepthbuf_fragment>
    float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
    if (d > 1.0) discard;
    gl_FragColor = vec4(vColor, vAlpha * exp(-d * d * 3.5));
  }`;

const armR = (a, beta) => {
  const psi = (beta < a.beta_kink_deg ? a.psi_lt_deg : a.psi_gt_deg) * DEG;
  return (
    a.R_kink_kpc * Math.exp(-(beta - a.beta_kink_deg) * DEG * Math.tan(psi))
  );
};

function sampleArms(count, push) {
  const segs = ARMS.arms.map((a) => {
    const lo = Math.min(a.beta_min, a.beta_max) - ARM_EXTEND_DEG,
      hi = Math.max(a.beta_min, a.beta_max) + ARM_EXTEND_DEG;
    return { a: a, lo: lo, hi: hi };
  });
  const total = segs.reduce((s, g) => s + (g.hi - g.lo), 0);
  for (let i = 0; i < count; i++) {
    let u = Math.random() * total,
      g = segs[0];
    for (const s of segs) {
      if (u < s.hi - s.lo) {
        g = s;
        break;
      }
      u -= s.hi - s.lo;
    }
    const beta = g.lo + Math.random() * (g.hi - g.lo);
    const R = armR(g.a, beta);
    if (R < 2.5 || R > 17) continue;
    const w = Math.max(0.1, g.a.width_kpc + WIDTH_SLOPE * (R - g.a.R_kink_kpc));
    push(R, beta, w, g.a);
  }
}

const bv = (x) => new THREE.Color().setRGB(...bvToRgb(x));

export function buildGalaxyDisk() {
  const cols = {
    old: bv(0.95),
    bulge: bv(1.1),
    thick: bv(1.0),
    halo: bv(0.75),
    young: bv(0.0),
    hii: new THREE.Color().setRGB(...HII_RGB),
    dust: new THREE.Color(0x140c06),
  };
  const stars = [],
    dust = [];
  const put = (arr, Rkpc, ang, ykpc, sizeKpc, omega, lum, c) =>
    arr.push(
      Rkpc * KM_KPC,
      ang,
      ykpc * KM_KPC,
      sizeKpc * KM_KPC,
      omega,
      lum,
      c.r,
      c.g,
      c.b,
    );
  const betaToAng = (beta) => Math.PI - beta * DEG;
  const scatterXY = (R, ang, s) => {
    const x = R * Math.cos(ang) + randn() * s,
      y = R * Math.sin(ang) + randn() * s;
    return [Math.hypot(x, y), Math.atan2(y, x)];
  };
  const tint = (c, j) => c.clone().offsetHSL(0, 0, (Math.random() - 0.5) * j);

  for (let i = 0; i < 140000; i++) {
    const R = -2.6 * Math.log((1 - Math.random()) * (1 - Math.random()));
    if (R > 16) continue;
    const z = randn() * 0.3 * (R < 3 ? 1.4 : 1);
    put(
      stars,
      Math.max(R, 0.05),
      Math.random() * TAU,
      z,
      0.4,
      omegaAt(R, 0),
      0.09,
      tint(cols.old, 0.08),
    );
  }
  for (let i = 0; i < 25000; i++) {
    const R = -2.0 * Math.log((1 - Math.random()) * (1 - Math.random()));
    if (R > 16) continue;
    const z =
      (Math.random() < 0.5 ? -1 : 1) * -0.9 * Math.log(1 - Math.random());
    put(
      stars,
      Math.max(R, 0.05),
      Math.random() * TAU,
      z,
      0.5,
      omegaAt(R, THICK_LAG_KMS),
      0.038,
      tint(cols.thick, 0.08),
    );
  }
  for (let i = 0; i < 20000; i++) {
    const inner = Math.random() < 0.627,
      u = Math.random();
    const r = inner
      ? (u * (Math.sqrt(27) - 1) + 1) ** 2
      : 1 / (1 / Math.sqrt(27) - u * (1 / Math.sqrt(27) - 0.1)) ** 2;
    const cz = Math.random() * 2 - 1,
      phi = Math.random() * TAU,
      s = Math.sqrt(1 - cz * cz);
    put(
      stars,
      Math.max(r * s, 0.05),
      phi,
      r * cz * 0.6,
      0.15,
      0,
      0.023,
      tint(cols.halo, 0.1),
    );
  }
  const cb = Math.cos(BAR_ANGLE),
    sb = Math.sin(BAR_ANGLE);
  for (let i = 0; i < 30000; i++) {
    const a = randn() * 1.9,
      b = randn() * 0.75,
      z = randn() * 0.55;
    const x = -a * cb - b * sb,
      y = a * sb - b * cb;
    put(
      stars,
      Math.max(Math.hypot(x, y), 0.02),
      Math.atan2(y, x),
      z,
      0.3,
      OMEGA_BAR,
      0.075,
      tint(cols.bulge, 0.1),
    );
  }
  sampleArms(50000, (R, beta, w) => {
    const [r, ang] = scatterXY(R, betaToAng(beta), w * 2.5);
    put(
      stars,
      r,
      ang,
      randn() * 0.2,
      0.4,
      OMEGA_ARMS,
      0.09,
      tint(cols.old, 0.1),
    );
  });
  sampleArms(90000, (R, beta, w) => {
    const [r, ang] = scatterXY(R, betaToAng(beta), w);
    put(
      stars,
      r,
      ang,
      randn() * 0.09,
      0.25,
      OMEGA_ARMS,
      0.038,
      tint(cols.young, 0.12),
    );
  });
  sampleArms(4000, (R, beta, w) => {
    const [r, ang] = scatterXY(R, betaToAng(beta), w * 0.4);
    put(
      stars,
      r,
      ang,
      randn() * 0.05,
      0.12 + Math.random() * 0.2,
      OMEGA_ARMS,
      0.19,
      cols.hii,
    );
  });
  sampleArms(45000, (R, beta, w) => {
    const [r, ang] = scatterXY(R - w * 0.35, betaToAng(beta), w * 0.35);
    put(dust, r, ang, randn() * 0.05, 0.35, OMEGA_ARMS, 0.35, cols.dust);
  });

  const make = (arr, blending, order) => {
    const n = arr.length / 9;
    const f = new Float32Array(arr);
    const geo = new THREE.BufferGeometry();
    const ib = new THREE.InterleavedBuffer(f, 9);
    geo.setAttribute(
      "position",
      new THREE.InterleavedBufferAttribute(ib, 3, 0),
    );
    geo.setAttribute("aR", new THREE.InterleavedBufferAttribute(ib, 1, 0));
    geo.setAttribute("aAng", new THREE.InterleavedBufferAttribute(ib, 1, 1));
    geo.setAttribute("aY", new THREE.InterleavedBufferAttribute(ib, 1, 2));
    geo.setAttribute("aSize", new THREE.InterleavedBufferAttribute(ib, 1, 3));
    geo.setAttribute("aOmega", new THREE.InterleavedBufferAttribute(ib, 1, 4));
    geo.setAttribute("aLum", new THREE.InterleavedBufferAttribute(ib, 1, 5));
    geo.setAttribute("aColor", new THREE.InterleavedBufferAttribute(ib, 3, 6));
    geo.drawRange.count = n;
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTimeMyr: { value: 0 },
        uProj: { value: 1 },
        uFadeNear: { value: 500 * KM_PC },
        uFadeFar: { value: 4000 * KM_PC },
        uAlpha: { value: 1 },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: blending,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = order;
    return { pts: pts, mat: mat };
  };
  const s = make(stars, THREE.AdditiveBlending, 1);
  const d = make(dust, THREE.NormalBlending, 2);
  const group = new THREE.Group();
  group.add(s.pts, d.pts);
  const armLabels = ARMS.arms
    .filter((a) => ARM_NAMES[a.name])
    .map((a) => {
      let beta = a.beta_kink_deg + 40;
      while (armR(a, beta) < 6 && beta > -180) beta -= 10;
      const R = armR(a, beta);
      const ang = betaToAng(beta);
      return {
        zh: ARM_NAMES[a.name][0],
        en: ARM_NAMES[a.name][1],
        R: R * KM_KPC,
        ang: ang,
      };
    });
  return {
    group: group,
    mats: [s.mat, d.mat],
    armLabels: armLabels,
    omegaArms: OMEGA_ARMS,
  };
}
