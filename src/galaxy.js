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
const BAR_AXIS = Math.PI - BAR_ANGLE;
const ARM_TAPER_DEG = 35;
const WIDTH_SLOPE = ARMS.arm_width_pc_at_R.slope_pc_per_kpc / 1000;
const R_MAX = 17;
const H_BOX = 2.2;
const MAP_N = 1024;

const ARM_NAMES = {
  "3-kpc(N)": ["3 kpc 臂", "3-kpc Arm"],
  Norma: ["矩尺臂", "Norma Arm"],
  "Sct-Cen": ["盾牌–半人馬臂", "Scutum–Centaurus Arm"],
  "Sgr-Car": ["人馬–船底臂", "Sagittarius–Carina Arm"],
  Local: ["本地臂（獵戶臂）", "Local (Orion) Arm"],
  Perseus: ["英仙臂", "Perseus Arm"],
  Outer: ["外臂", "Outer Arm"],
};
const ARM_WEIGHT = {
  "3-kpc(N)": { old: 0, young: 0.35, ext: 40 },
  Norma: { old: 0, young: 0.8, ext: 90 },
  "Sct-Cen": { old: 1, young: 1, ext: 210 },
  "Sgr-Car": { old: 0, young: 0.9, ext: 90 },
  Local: { old: 0, young: 0.55, ext: 25 },
  Perseus: { old: 1, young: 1, ext: 210 },
  Outer: { old: 0, young: 0.6, ext: 120 },
};

function randn() {
  return (
    Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(TAU * Math.random())
  );
}

const armR = (a, beta) => {
  const psi = (beta < a.beta_kink_deg ? a.psi_lt_deg : a.psi_gt_deg) * DEG;
  return (
    a.R_kink_kpc * Math.exp(-(beta - a.beta_kink_deg) * DEG * Math.tan(psi))
  );
};
const betaToAng = (beta) => Math.PI - beta * DEG;

function sampleArms(count, weightKey, push) {
  const segs = ARMS.arms
    .map((a) => ({
      a: a,
      w: ARM_WEIGHT[a.name]?.[weightKey] ?? 0,
      lo: Math.min(a.beta_min, a.beta_max) - (ARM_WEIGHT[a.name]?.ext ?? 0),
      hi: Math.max(a.beta_min, a.beta_max) + (ARM_WEIGHT[a.name]?.ext ?? 0),
    }))
    .filter((g) => g.w > 0);
  const total = segs.reduce((s, g) => s + (g.hi - g.lo) * g.w, 0);
  for (let i = 0; i < count; i++) {
    let u = Math.random() * total,
      g = segs[0];
    for (const s of segs) {
      if (u < (s.hi - s.lo) * s.w) {
        g = s;
        break;
      }
      u -= (s.hi - s.lo) * s.w;
    }
    const beta = g.lo + Math.random() * (g.hi - g.lo);
    const out = Math.max(
      0,
      g.lo + ARM_TAPER_DEG - beta,
      beta - g.hi + ARM_TAPER_DEG,
    );
    if (Math.random() > Math.exp(-((out / ARM_TAPER_DEG) ** 2) * 2)) continue;
    const R = armR(g.a, beta);
    if (R < 2.8 || R > 16) continue;
    const w = Math.max(0.1, g.a.width_kpc + WIDTH_SLOPE * (R - g.a.R_kink_kpc));
    push(R, betaToAng(beta), w, g.a);
  }
}

const polar = (R, ang, sx, sy) => {
  const x = R * Math.cos(ang) + sx,
    y = R * Math.sin(ang) + sy;
  return [Math.hypot(x, y), Math.atan2(y, x), x, y];
};

function buildMaps() {
  const N = MAP_N;
  const ch = [0, 1, 2, 3].map(() => new Float32Array(N * N));
  const splat = (c, x, y, amp) => {
    const fx = (x / (2 * R_MAX) + 0.5) * N - 0.5,
      fy = (y / (2 * R_MAX) + 0.5) * N - 0.5;
    const ix = Math.round(fx),
      iy = Math.round(fy);
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const px = ix + dx,
          py = iy + dy;
        if (px < 0 || py < 0 || px >= N || py >= N) continue;
        const r2 = (px - fx) ** 2 + (py - fy) ** 2;
        ch[c][py * N + px] += amp * Math.exp(-r2 / 1.5);
      }
  };
  sampleArms(70000, "old", (R, ang, w) => {
    const p = polar(R, ang, randn() * w * 2.2, randn() * w * 2.2);
    splat(1, p[2], p[3], 1);
  });
  sampleArms(5000, "young", (R, ang, w) => {
    const cx = randn() * w * 0.9,
      cy = randn() * w * 0.9;
    const rich = Math.random() ** 2;
    const m = 6 + ((rich * 50) | 0),
      s = 0.04 + 0.12 * rich;
    for (let k = 0; k < m; k++) {
      const p = polar(R, ang, cx + randn() * s, cy + randn() * s);
      splat(0, p[2], p[3], 1);
    }
    if (Math.random() < 0.35) {
      const p = polar(R, ang, cx, cy);
      splat(3, p[2], p[3], 1 + rich * 6);
    }
  });
  sampleArms(60000, "young", (R, ang, w) => {
    const p = polar(R - w * 0.45, ang, randn() * w * 0.4, randn() * w * 0.4);
    splat(2, p[2], p[3], 1);
  });
  const tmp = new Float32Array(N * N),
    acc = new Float64Array(N);
  const blur = (a, sigma) => {
    const rad = Math.ceil(sigma * 2.5),
      k = [];
    let ks = 0;
    for (let i = -rad; i <= rad; i++) {
      k.push(Math.exp(-(i * i) / (2 * sigma * sigma)));
      ks += k[k.length - 1];
    }
    const pass = (from, to, stepX) => {
      for (let y = 0; y < N; y++) {
        acc.fill(0);
        for (let i = -rad; i <= rad; i++) {
          const dx = stepX ? i : 0,
            yy = stepX ? y : y + i;
          if (yy < 0 || yy >= N) continue;
          const w = k[i + rad],
            x1 = Math.min(N, N - dx);
          for (let x = Math.max(0, -dx); x < x1; x++)
            acc[x] += from[yy * N + x + dx] * w;
        }
        for (let x = 0; x < N; x++) to[y * N + x] = acc[x] / ks;
      }
    };
    pass(a, tmp, true);
    pass(tmp, a, false);
  };
  blur(ch[0], 1.2);
  blur(ch[1], 4);
  blur(ch[2], 1.6);
  blur(ch[3], 1.5);
  const data = new Uint8Array(N * N * 4);
  ch.forEach((a, c) => {
    const nz = [];
    for (let i = 0; i < a.length; i += 7) if (a[i] > 0) nz.push(a[i]);
    nz.sort((p, q) => p - q);
    const top = nz[Math.floor(nz.length * 0.995)] || 1;
    for (let i = 0; i < a.length; i++)
      data[i * 4 + c] = Math.round(Math.sqrt(Math.min(1, a[i] / top)) * 255);
  });
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

const lin = (bv) => new THREE.Vector3(...bvToRgb(bv));

const MAP_GLSL = `
  uniform sampler2D uMap; uniform float uTimeMyr;
  vec2 rot2(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
  vec4 mapAt(vec3 p) {
    vec2 q = rot2(vec2(p.x, -p.z), ${OMEGA_ARMS.toFixed(8)} * uTimeMyr);
    vec4 m = texture(uMap, q / ${(2 * R_MAX).toFixed(1)} + 0.5);
    return m * m;
  }
  float dustAt(vec3 p, vec4 m) {
    float R = length(p.xz);
    return (m.b * 2.6 + 0.9 * exp(-R / 4.0) * smoothstep(1.0, 3.0, R)) * exp(-abs(p.y) / 0.1);
  }`;

const VOL_VERT = `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  varying vec3 vPos;
  void main() {
    vPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    #include <logdepthbuf_vertex>
  }`;

const VOL_FRAG = `
  #include <common>
  #include <logdepthbuf_pars_fragment>
  ${MAP_GLSL}
  uniform vec3 uCam; uniform float uAlpha; uniform float uExposure;
  uniform vec3 cOld; uniform vec3 cBulge; uniform vec3 cYoung; uniform vec3 cHii; uniform vec3 cThick;
  varying vec3 vPos;
  float bar(vec3 p) {
    vec2 b = rot2(rot2(vec2(p.x, -p.z), ${OMEGA_BAR.toFixed(8)} * uTimeMyr), ${(-BAR_AXIS).toFixed(6)});
    float boxy = pow(pow(abs(b.x) / 1.7, 3.0) + pow(abs(b.y) / 0.7, 3.0), 1.0 / 3.0);
    float peanut = 1.0 + 0.6 * smoothstep(0.3, 1.2, abs(b.x)) * smoothstep(0.0, 0.5, abs(p.y));
    float r = sqrt(boxy * boxy + pow(abs(p.y) / (0.42 * peanut), 2.0));
    float longBar = exp(-pow(abs(b.x) / 4.6, 4.0)) * exp(-abs(b.y) / 0.45) * exp(-abs(p.y) / 0.18);
    return 1.5 * exp(-r * 1.4) + 0.45 * longBar + 1.2 * exp(-length(p) / 0.12);
  }
  void main() {
    #include <logdepthbuf_fragment>
    vec3 ro = uCam, rd = normalize(vPos - uCam);
    vec3 bmin = vec3(-${R_MAX.toFixed(1)}, -${H_BOX.toFixed(1)}, -${R_MAX.toFixed(1)});
    vec3 inv = 1.0 / rd;
    vec3 t0 = (bmin - ro) * inv, t1 = (-bmin - ro) * inv;
    vec3 tn = min(t0, t1), tf = max(t0, t1);
    float tA = max(max(max(tn.x, tn.y), tn.z), 0.0);
    float tB = min(min(tf.x, tf.y), tf.z);
    if (tB <= tA) discard;
    float t = tA;
    float jitter = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    vec3 L = vec3(0.0), T = vec3(1.0);
    for (int i = 0; i < 110; i++) {
      vec3 p = ro + rd * t;
      float dt = min(0.4, max(0.012, 0.3 * abs(p.y) + 0.01) / max(abs(rd.y), 0.025));
      float dtj = i == 0 ? dt * jitter : dt;
      vec3 ps = ro + rd * (t + dtj * 0.5);
      float R = length(ps.xz);
      float ay = abs(ps.y);
      vec4 m = mapAt(ps);
      float edge = 1.0 - smoothstep(13.0, 16.5, R);
      float disk = exp(-R / 2.6) * (0.3 + 1.3 * m.g) * exp(-ay / 0.3) * smoothstep(0.6, 3.2, R) * edge;
      float thick = 0.07 * exp(-R / 2.0) * exp(-ay / 0.9) * edge;
      vec3 e = cOld * disk + cThick * thick + cBulge * bar(ps)
             + cYoung * (m.r * 0.5 * exp(-ay / 0.09)) + cHii * (m.a * 1.2 * exp(-ay / 0.06));
      float tau = dustAt(ps, m) * edge * 10.0 * dtj;
      vec3 tr = exp(-tau * vec3(0.78, 1.0, 1.32));
      L += T * e * dtj;
      T *= tr;
      t += dtj;
      if (t >= tB || T.g < 0.004) break;
    }
    gl_FragColor = vec4(L * uExposure * uAlpha, mix(1.0, T.g, uAlpha));
  }`;

const PT_VERT = `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  ${MAP_GLSL}
  uniform float uProj; uniform float uFadeNear; uniform float uFadeFar; uniform float uAlpha; uniform vec3 uCam; uniform float uMaxPx;
  attribute float aR; attribute float aAng; attribute float aY; attribute float aSize; attribute float aOmega; attribute float aLum;
  attribute vec3 aColor;
  varying vec3 vColor; varying float vAlpha; varying float vSoft;
  void main() {
    float ang = aAng - aOmega * uTimeMyr;
    vec3 p = vec3(aR * cos(ang), aY, -aR * sin(ang));
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float d = max(-mv.z, 1.0);
    vec3 pk = p / ${KM_KPC.toExponential(8)};
    vec3 toCam = uCam - pk;
    float above = toCam.y > 0.0 ? 1.0 : -1.0;
    float yy = pk.y * above;
    float frac = yy > 0.0 ? 0.5 * exp(-yy / 0.1) : 1.0 - 0.5 * exp(yy / 0.1);
    vec4 m = mapAt(pk);
    float column = dustAt(vec3(pk.x, 0.0, pk.z), m) * 0.2;
    float tau = min(10.0 * column * frac / max(abs(normalize(toCam).y), 0.03), 12.0);
    vec3 tr = exp(-tau * vec3(0.78, 1.0, 1.32));
    float px = aSize * uProj / d;
    vSoft = smoothstep(1.5, 5.0, px);
    vColor = aColor * tr;
    vAlpha = uAlpha * aLum * smoothstep(uFadeNear, uFadeFar, d) * min(1.0, px * px * 2.0);
    gl_PointSize = clamp(px, 1.0, uMaxPx);
    #include <logdepthbuf_vertex>
  }`;

const PT_FRAG = `
  #include <common>
  #include <logdepthbuf_pars_fragment>
  varying vec3 vColor; varying float vAlpha; varying float vSoft;
  void main() {
    #include <logdepthbuf_fragment>
    float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
    if (d > 1.0) discard;
    float core = exp(-d * d * mix(2.0, 5.0, vSoft));
    gl_FragColor = vec4(vColor, vAlpha * core);
  }`;

export function buildGalaxyDisk() {
  const map = buildMaps();
  const stars = [],
    nebulae = [];
  const putIn = (arr, Rkpc, ang, ykpc, sizeKpc, omega, lum, rgb) =>
    arr.push(
      Rkpc * KM_KPC,
      ang,
      ykpc * KM_KPC,
      sizeKpc * KM_KPC,
      omega,
      lum,
      rgb[0],
      rgb[1],
      rgb[2],
    );
  const put = (...a) => putIn(stars, ...a);
  const bvRgb = (bv) => bvToRgb(bv);

  for (let i = 0; i < 70000; i++) {
    const R = -2.6 * Math.log((1 - Math.random()) * (1 - Math.random()));
    if (R > 16 || R < 0.8) continue;
    put(
      R,
      Math.random() * TAU,
      randn() * 0.3,
      0.025,
      omegaAt(R, 0),
      0.35 + Math.random() * 0.4,
      bvRgb(1.15 + Math.random() * 0.5),
    );
  }
  for (let i = 0; i < 10000; i++) {
    const R = -2.0 * Math.log((1 - Math.random()) * (1 - Math.random()));
    if (R > 16) continue;
    const z =
      (Math.random() < 0.5 ? -1 : 1) * -0.9 * Math.log(1 - Math.random());
    put(
      Math.max(R, 0.05),
      Math.random() * TAU,
      z,
      0.025,
      omegaAt(R, THICK_LAG_KMS),
      0.3,
      bvRgb(1.2 + Math.random() * 0.3),
    );
  }
  for (let i = 0; i < 6000; i++) {
    const inner = Math.random() < 0.627,
      u = Math.random();
    const r = inner
      ? (u * (Math.sqrt(27) - 1) + 1) ** 2
      : 1 / (1 / Math.sqrt(27) - u * (1 / Math.sqrt(27) - 0.1)) ** 2;
    const cz = Math.random() * 2 - 1,
      phi = Math.random() * TAU,
      s = Math.sqrt(1 - cz * cz);
    put(
      Math.max(r * s, 0.05),
      phi,
      r * cz * 0.6,
      0.025,
      0,
      0.3,
      bvRgb(0.8 + Math.random() * 0.4),
    );
  }
  const cb = Math.cos(BAR_AXIS),
    sb = Math.sin(BAR_AXIS);
  for (let i = 0; i < 25000; i++) {
    const a = randn() * 1.6,
      b = randn() * 0.6,
      z = randn() * 0.4;
    const x = a * cb - b * sb,
      y = a * sb + b * cb;
    put(
      Math.max(Math.hypot(x, y), 0.02),
      Math.atan2(y, x),
      z,
      0.025,
      OMEGA_BAR,
      0.35,
      bvRgb(1.2 + Math.random() * 0.4),
    );
  }
  sampleArms(4500, "young", (R, ang, w) => {
    const cx = randn() * w * 0.9,
      cy = randn() * w * 0.9;
    const rich = Math.random() ** 2;
    const m = 4 + ((rich * 30) | 0),
      s = 0.03 + 0.1 * rich;
    for (let k = 0; k < m; k++) {
      const p = polar(R, ang, cx + randn() * s, cy + randn() * s);
      put(
        p[0],
        p[1],
        randn() * 0.06,
        0.035,
        OMEGA_ARMS,
        0.5 + Math.random() * 0.9,
        bvRgb(-0.3 + Math.random() * 0.35),
      );
    }
    if (Math.random() < 0.3) {
      const p = polar(R, ang, cx, cy);
      putIn(
        nebulae,
        p[0],
        p[1],
        randn() * 0.03,
        0.025 + 0.06 * rich,
        OMEGA_ARMS,
        0.5 + 0.8 * rich,
        HII_RGB,
      );
    }
  });

  const shared = {
    uMap: { value: map },
    uTimeMyr: { value: 0 },
    uAlpha: { value: 1 },
    uProj: { value: 1 },
    uCam: { value: new THREE.Vector3() },
  };
  const makePoints = (arr, maxPx) => {
    const ib = new THREE.InterleavedBuffer(new Float32Array(arr), 9);
    const geo = new THREE.BufferGeometry();
    const at = (size, off) =>
      new THREE.InterleavedBufferAttribute(ib, size, off);
    geo.setAttribute("position", at(3, 0));
    geo.setAttribute("aR", at(1, 0));
    geo.setAttribute("aAng", at(1, 1));
    geo.setAttribute("aY", at(1, 2));
    geo.setAttribute("aSize", at(1, 3));
    geo.setAttribute("aOmega", at(1, 4));
    geo.setAttribute("aLum", at(1, 5));
    geo.setAttribute("aColor", at(3, 6));
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        ...shared,
        uFadeNear: { value: 300 * KM_PC },
        uFadeFar: { value: 2000 * KM_PC },
        uMaxPx: { value: maxPx },
      },
      vertexShader: PT_VERT,
      fragmentShader: PT_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 2;
    return pts;
  };
  const starPts = makePoints(stars, 2.2);
  const nebPts = makePoints(nebulae, 40);

  const volMat = new THREE.ShaderMaterial({
    uniforms: {
      ...shared,
      uExposure: { value: 1 },
      cOld: { value: lin(0.95) },
      cBulge: { value: lin(1.12) },
      cYoung: { value: lin(-0.15) },
      cHii: { value: new THREE.Vector3(...HII_RGB) },
      cThick: { value: lin(1.0) },
    },
    vertexShader: VOL_VERT,
    fragmentShader: VOL_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.SrcAlphaFactor,
  });
  const vol = new THREE.Mesh(
    new THREE.BoxGeometry(2 * R_MAX, 2 * H_BOX, 2 * R_MAX),
    volMat,
  );
  vol.scale.setScalar(KM_KPC);
  vol.frustumCulled = false;
  vol.renderOrder = 1;

  const group = new THREE.Group();
  group.add(vol, starPts, nebPts);
  const armLabels = ARMS.arms
    .filter((a) => ARM_NAMES[a.name])
    .map((a) => {
      let beta = a.beta_kink_deg + 40;
      while (armR(a, beta) < 6 && beta > -180) beta -= 10;
      const R = armR(a, beta);
      return {
        zh: ARM_NAMES[a.name][0],
        en: ARM_NAMES[a.name][1],
        R: R * KM_KPC,
        ang: betaToAng(beta),
      };
    });
  const camLocal = new THREE.Vector3();
  function setCamera(camera) {
    vol.updateWorldMatrix(true, false);
    camLocal.setFromMatrixPosition(camera.matrixWorld);
    vol.worldToLocal(camLocal);
    shared.uCam.value.copy(camLocal);
  }
  return {
    group: group,
    mats: [starPts.material, nebPts.material, volMat],
    armLabels: armLabels,
    omegaArms: OMEGA_ARMS,
    setCamera: setCamera,
  };
}
