import * as THREE from "three";
import { KM_KPC, KM_MPC, TAU, galToRender, lbToRender } from "./astro.js";
import { bvToRgb, grToBv } from "./color.js";

const STRUCT = [
  ["室女座星系團", "Virgo Cluster", 279.7, 74.5, 16.5],
  ["天爐座星系團", "Fornax Cluster", 236.7, -53.6, 19],
  ["長蛇座星系團", "Hydra Cluster", 269.6, 26.5, 50],
  ["半人馬座星系團", "Centaurus Cluster", 302.4, 21.6, 48],
  ["矩尺座星系團·巨引源", "Norma / Great Attractor", 325.3, -7.1, 65],
  ["英仙–雙魚超星系團", "Perseus–Pisces", 150.6, -13.3, 73],
  ["后髮座星系團", "Coma Cluster", 58.1, 88, 100],
  ["武仙座超星系團", "Hercules SC", 31.5, 44.5, 110],
  ["沙普利超星系團", "Shapley SC", 312, 30.7, 200],
];

export const R_REAL_MPC = 300;
const BOX_MPC = 500;
const GRID = 256;
const PSI_UNIT_MPC = 0.3;
const OM = 0.315;
const HUBBLE_MPC = 299792.458 / 67.4;
const Z_FIRST = 14;
const LUT_N = 64;
const S_REF_KM = 30 * KM_KPC;
const POINT_BUDGET = 2.5e6;
const TILE_REC = 10;

function mulberry32(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function lightcone() {
  const E = (z) => Math.sqrt(OM * (1 + z) ** 3 + 1 - OM);
  const growth = (a) => {
    const e2 = OM / a ** 3 + 1 - OM;
    const om = OM / a ** 3 / e2,
      ol = (1 - OM) / e2;
    return (a * 2.5 * om) / (om ** (4 / 7) - ol + (1 + om / 2) * (1 + ol / 70));
  };
  const g0 = growth(1);
  const zs = [0],
    chis = [0];
  for (let z = 0, chi = 0; z < Z_FIRST + 2;) {
    const dz = 0.01 * (1 + z);
    chi += (HUBBLE_MPC * dz) / E(z + dz / 2);
    z += dz;
    zs.push(z);
    chis.push(chi);
  }
  const chiMax = chis[chis.length - 1];
  const step = chiMax / (LUT_N - 1);
  const lutZ = [],
    lutD = [];
  for (let i = 0, j = 0; i < LUT_N; i++) {
    const c = i * step;
    while (j < chis.length - 2 && chis[j + 1] < c) j++;
    const f = (c - chis[j]) / (chis[j + 1] - chis[j]);
    const z = zs[j] + f * (zs[j + 1] - zs[j]);
    lutZ.push(z);
    lutD.push(growth(1 / (1 + z)) / g0);
  }
  const zToChi = (zq) => {
    let j = 0;
    while (j < zs.length - 2 && zs[j + 1] < zq) j++;
    return (
      chis[j] + ((zq - zs[j]) / (zs[j + 1] - zs[j])) * (chis[j + 1] - chis[j])
    );
  };
  return { lutZ, lutD, step, chiMax, zToChi, growth: (a) => growth(a) / g0 };
}
export const LIGHTCONE = lightcone();

const COMMON = `
  uniform float uProj; uniform float uGain; uniform float uVisR;
  float fluxAlpha(float lum, float sizeKm, float dKm) {
    float px = sizeKm * uProj / dKm;
    float ref = ${S_REF_KM.toExponential(6)} * uProj / dKm;
    float win = dKm / uVisR;
    return uGain * lum * ref * ref / max(1.0, px * px) * exp(-win * win);
  }`;

const EYE = `
  uniform float uEye;
  vec3 eye(vec3 c, float i) {
    float y = dot(c, vec3(0.2126, 0.7152, 0.0722));
    return mix(c, vec3(y), uEye * (1.0 - smoothstep(0.08, 0.5, i)));
  }`;

const REAL_VERT = `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  ${COMMON}
  attribute float aSize; attribute float aRot; attribute float aAspect; attribute float aType; attribute float aLum; attribute vec3 aColor;
  varying vec3 vColor; varying float vRot; varying float vAspect; varying float vType; varying float vAlpha;
  void main() {
    vColor = aColor; vRot = aRot; vAspect = aAspect; vType = aType;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float d = max(length(mv.xyz * 1e-19) * 1e19, 1.0);
    float px = aSize * uProj / d;
    vAlpha = min(fluxAlpha(aLum, aSize, d), 1.0);
    gl_PointSize = clamp(px, 1.0, 48.0);
    #include <logdepthbuf_vertex>
  }`;

const REAL_FRAG = `
  #include <common>
  #include <logdepthbuf_pars_fragment>
  ${EYE}
  varying vec3 vColor; varying float vRot; varying float vAspect; varying float vType; varying float vAlpha;
  void main() {
    #include <logdepthbuf_fragment>
    vec2 p = gl_PointCoord - vec2(0.5);
    float cr = cos(vRot), sr = sin(vRot);
    vec2 q = vec2(p.x * cr - p.y * sr, p.x * sr + p.y * cr);
    q.y /= max(vAspect, 0.15);
    float r = length(q) * 2.0;
    if (r > 1.0) discard;
    float b = exp(-r * r * 5.0);
    if (vType > 0.5) {
      float ang = atan(q.y, q.x);
      float arm = 0.55 + 0.45 * cos(2.0 * ang + 7.0 * r);
      b *= mix(1.0, arm, smoothstep(0.12, 0.7, r));
    }
    float a = b * vAlpha;
    gl_FragColor = vec4(eye(vColor, a), a);
  }`;

const PROC_VERT = `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  ${COMMON}
  uniform float uLutZ[${LUT_N}]; uniform float uLutD[${LUT_N}]; uniform float uLutStep;
  uniform float uGrowth; uniform float uLod; uniform float uLumMean;
  uniform vec3 uBlue; uniform vec3 uRed;
  attribute vec3 aQ; attribute vec3 aPsi; attribute vec2 aMeta;
  attribute vec3 aTile; attribute vec3 aFlip; attribute vec4 aXf;
  varying vec3 vColor; varying float vAlpha;
  vec3 orient(vec3 v) {
    float k = aXf.x;
    vec3 o = k < 0.5 ? v.xyz : k < 1.5 ? v.yzx : k < 2.5 ? v.zxy : k < 3.5 ? v.xzy : k < 4.5 ? v.yxz : v.zyx;
    return o * aFlip;
  }
  void main() {
    vec3 l = mod((aQ + 0.5) * ${(BOX_MPC / GRID).toFixed(6)} + aXf.yzw, ${BOX_MPC.toFixed(1)});
    vec3 q = aTile + orient(l - ${(BOX_MPC / 2).toFixed(1)});
    float u = clamp(length(q) / uLutStep, 0.0, ${LUT_N - 1.001});
    int i = int(u);
    float f = u - float(i);
    float z = mix(uLutZ[i], uLutZ[i + 1], f);
    float D = mix(uLutD[i], uLutD[i + 1], f) * uGrowth;
    vec3 p = q + orient(aPsi) * (${PSI_UNIT_MPC} * D);
    float r = length(p);
    float lg = aMeta.x / 255.0 * 3.0 - 1.0;
    float rnd = aMeta.y / 255.0;
    float w = smoothstep(${(R_REAL_MPC / 3).toFixed(1)}, ${R_REAL_MPC.toFixed(1)}, r)
      * (1.0 - smoothstep(6.0, ${Z_FIRST.toFixed(1)}, z));
    float lum = uLumMean * uLod * w * exp2((rnd - 0.5) * 2.0) * 0.9;
    vColor = mix(uBlue, uRed, smoothstep(0.0, 0.7, lg) * (1.0 - smoothstep(0.5, 3.0, z)));
    vec4 mv = modelViewMatrix * vec4(p * ${KM_MPC.toExponential(8)}, 1.0);
    gl_Position = projectionMatrix * mv;
    float d = max(length(mv.xyz * 1e-19) * 1e19, 1.0);
    vAlpha = min(fluxAlpha(lum, ${S_REF_KM.toExponential(6)}, d), 1.0);
    gl_PointSize = clamp(${S_REF_KM.toExponential(6)} * uProj / d, 2.0, 6.0);
    if (vAlpha < 1e-5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    #include <logdepthbuf_vertex>
  }`;

const PROC_FRAG = `
  #include <common>
  #include <logdepthbuf_pars_fragment>
  ${EYE}
  varying vec3 vColor; varying float vAlpha;
  void main() {
    #include <logdepthbuf_fragment>
    float r = length(gl_PointCoord - vec2(0.5)) * 2.0;
    if (r > 1.0) discard;
    float a = vAlpha * exp(-r * r * 3.0) * 1.9;
    gl_FragColor = vec4(eye(vColor, a), a);
  }`;

const grByType = (t) =>
  t <= -4
    ? 0.77
    : t <= 0
      ? 0.72
      : t <= 2
        ? 0.65
        : t <= 4
          ? 0.58
          : t <= 6
            ? 0.5
            : 0.42;

function realGalaxies(real, uniforms) {
  const n = real.length / 5;
  const pos = new Float32Array(n * 3),
    size = new Float32Array(n),
    lum = new Float32Array(n),
    col = new Float32Array(n * 3),
    rot = new Float32Array(n),
    asp = new Float32Array(n),
    type = new Float32Array(n);
  let lumShell = 0;
  for (let i = 0; i < n; i++) {
    const mk = real[i * 5 + 3],
      t = real[i * 5 + 4];
    const known = t <= 10;
    const sp = known ? t > 0 : Math.random() < 0.5;
    const p = galToRender([real[i * 5], real[i * 5 + 1], real[i * 5 + 2]]);
    pos.set([p[0] * KM_MPC, p[1] * KM_MPC, p[2] * KM_MPC], i * 3);
    const L = Math.pow(10, -0.4 * (mk + 24));
    const d = Math.hypot(p[0], p[1], p[2]);
    if (d > 30 && d < 120) lumShell += L;
    lum[i] = L;
    size[i] = Math.min(80, Math.max(4, 18 * Math.sqrt(L))) * KM_KPC;
    const gr =
      (known ? grByType(t) : sp ? 0.55 : 0.75) + (Math.random() - 0.5) * 0.06;
    col.set(bvToRgb(grToBv(gr)), i * 3);
    rot[i] = Math.random() * TAU;
    asp[i] = sp ? 0.35 + Math.random() * 0.6 : 0.72 + Math.random() * 0.28;
    type[i] = sp ? 1 : 0;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
  geo.setAttribute("aLum", new THREE.BufferAttribute(lum, 1));
  geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
  geo.setAttribute("aRot", new THREE.BufferAttribute(rot, 1));
  geo.setAttribute("aAspect", new THREE.BufferAttribute(asp, 1));
  geo.setAttribute("aType", new THREE.BufferAttribute(type, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: uniforms,
    vertexShader: REAL_VERT,
    fragmentShader: REAL_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  const shellVol = (4 / 3) * Math.PI * (120 ** 3 - 30 ** 3);
  return { pts: pts, mat: mat, lumDensity: (lumShell / shellVol) * 1.5 };
}

function proceduralWeb(webBin, uniforms, lumDensity) {
  const rec = new Uint8Array(webBin);
  const n = rec.length / 8;
  const q = new Uint8Array(n * 3),
    psi = new Int8Array(n * 3),
    meta = new Uint8Array(n * 2);
  const s8 = new Int8Array(webBin);
  for (let i = 0; i < n; i++) {
    q[i * 3] = rec[i * 8];
    q[i * 3 + 1] = rec[i * 8 + 1];
    q[i * 3 + 2] = rec[i * 8 + 2];
    psi[i * 3] = s8[i * 8 + 3];
    psi[i * 3 + 1] = s8[i * 8 + 4];
    psi[i * 3 + 2] = s8[i * 8 + 5];
    meta[i * 2] = rec[i * 8 + 6];
    meta[i * 2 + 1] = rec[i * 8 + 7];
  }
  const aQ = new THREE.BufferAttribute(q, 3);
  const aPsi = new THREE.BufferAttribute(psi, 3);
  const aMeta = new THREE.BufferAttribute(meta, 2);
  const lc = LIGHTCONE;
  const reach = lc.zToChi(Z_FIRST) + BOX_MPC;
  const tiles = [];
  const kMax = Math.ceil(reach / BOX_MPC);
  for (let i = -kMax; i < kMax; i++)
    for (let j = -kMax; j < kMax; j++)
      for (let k = -kMax; k < kMax; k++) {
        const c = [
          (i + 0.5) * BOX_MPC,
          (j + 0.5) * BOX_MPC,
          (k + 0.5) * BOX_MPC,
        ];
        if (Math.hypot(c[0], c[1], c[2]) - 0.87 * BOX_MPC > reach) continue;
        const rnd = mulberry32(
          (i * 73856093) ^ (j * 19349663) ^ (k * 83492791),
        );
        const flip = () => (rnd() < 0.5 ? -1 : 1);
        tiles.push(
          ...c,
          flip(),
          flip(),
          flip(),
          Math.floor(rnd() * 6),
          rnd() * BOX_MPC,
          rnd() * BOX_MPC,
          rnd() * BOX_MPC,
        );
      }
  const recs = new Float32Array(tiles);
  const count = recs.length / TILE_REC;
  const levels = [];
  const group = new THREE.Group();
  const lumMean = lumDensity / (n / BOX_MPC ** 3);
  for (let k = 0; n >> k >= 16; k++) {
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute("aQ", aQ);
    geo.setAttribute("aPsi", aPsi);
    geo.setAttribute("aMeta", aMeta);
    geo.setAttribute("position", aQ);
    const tileAttr = new THREE.InstancedInterleavedBuffer(
      new Float32Array(recs.length),
      TILE_REC,
    );
    tileAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute(
      "aTile",
      new THREE.InterleavedBufferAttribute(tileAttr, 3, 0),
    );
    geo.setAttribute(
      "aFlip",
      new THREE.InterleavedBufferAttribute(tileAttr, 3, 3),
    );
    geo.setAttribute(
      "aXf",
      new THREE.InterleavedBufferAttribute(tileAttr, 4, 6),
    );
    geo.setDrawRange(0, n >> k);
    geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        ...uniforms,
        uLutZ: { value: lc.lutZ },
        uLutD: { value: lc.lutD },
        uLutStep: { value: lc.step },
        uGrowth: { value: 1 },
        uLod: { value: 2 ** k },
        uLumMean: { value: lumMean },
        uBlue: { value: new THREE.Color().setRGB(...bvToRgb(grToBv(0.4))) },
        uRed: { value: new THREE.Color().setRGB(...bvToRgb(grToBv(0.77))) },
      },
      vertexShader: PROC_VERT,
      fragmentShader: PROC_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.visible = false;
    group.add(pts);
    levels.push({ geo: geo, attr: tileAttr, mat: mat, pts: pts, count: 0 });
  }
  const frustum = new THREE.Frustum();
  const m = new THREE.Matrix4();
  const inverse = new THREE.Matrix4();
  const cam = new THREE.Vector3();
  const s2 = new Float64Array(count);
  const planes = new Float64Array(24);
  const R_TILE = 0.87 * BOX_MPC + 40;
  function update(camera, root, uProj, growth, visR) {
    root.updateWorldMatrix(true, false);
    m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(m);
    const e = root.matrixWorld.elements;
    const sc = Math.hypot(e[0], e[1], e[2]);
    const unit = sc * KM_MPC;
    cam
      .setFromMatrixPosition(camera.matrixWorld)
      .applyMatrix4(inverse.copy(root.matrixWorld).invert())
      .divideScalar(KM_MPC);
    frustum.planes.forEach((plane, i) => {
      const { x, y, z } = plane.normal;
      for (let c = 0; c < 3; c++)
        planes[i * 4 + c] =
          (x * e[c * 4] + y * e[c * 4 + 1] + z * e[c * 4 + 2]) / sc;
      planes[i * 4 + 3] =
        (x * e[12] + y * e[13] + z * e[14] + plane.constant) / unit;
    });
    const far = R_TILE + (2.5 * visR) / unit;
    let total = 0;
    tile: for (let t = 0; t < count; t++) {
      const x = recs[t * TILE_REC],
        y = recs[t * TILE_REC + 1],
        z = recs[t * TILE_REC + 2];
      s2[t] = -1;
      const dx = x - cam.x,
        dy = y - cam.y,
        dz = z - cam.z;
      const d = Math.max(Math.sqrt(dx * dx + dy * dy + dz * dz), R_TILE * 0.5);
      if (d > far) continue;
      for (let i = 0; i < 24; i += 4)
        if (
          planes[i] * x +
            planes[i + 1] * y +
            planes[i + 2] * z +
            planes[i + 3] <
          -R_TILE
        )
          continue tile;
      const s = (BOX_MPC * uProj) / d;
      s2[t] = s * s;
      total += Math.min(n, s * s);
    }
    const alpha = Math.min(1, POINT_BUDGET / Math.max(total, 1));
    for (const L of levels) L.count = 0;
    for (let t = 0; t < count; t++) {
      if (s2[t] < 0) continue;
      const want = alpha * Math.min(n, s2[t]);
      const k = Math.min(
        levels.length - 1,
        Math.max(0, Math.round(Math.log2(n / want))),
      );
      const L = levels[k];
      for (let i = 0, o = L.count * TILE_REC; i < TILE_REC; i++)
        L.attr.array[o + i] = recs[t * TILE_REC + i];
      L.count++;
    }
    for (const L of levels) {
      L.geo.instanceCount = L.count;
      L.pts.visible = L.count > 0;
      L.mat.uniforms.uGrowth.value = growth;
      if (L.count) {
        L.attr.clearUpdateRanges();
        L.attr.addUpdateRange(0, L.count * TILE_REC);
        L.attr.needsUpdate = true;
      }
    }
  }
  return { group: group, update: update };
}

export function makeCosmicWeb(makeLabel, real, webBin) {
  const uniforms = {
    uProj: { value: 1 },
    uGain: { value: 1 },
    uVisR: { value: 1 },
    uEye: { value: 1 },
  };
  const r = realGalaxies(real, uniforms);
  const proc = proceduralWeb(webBin, uniforms, r.lumDensity);
  const labels = [];
  const lab = (zh, en, c, dMpc) => {
    const o = makeLabel(zh, "gx");
    o.position.set(c[0] * KM_MPC, c[1] * KM_MPC, c[2] * KM_MPC);
    labels.push({ obj: o, zh: zh, en: en, dMpc: dMpc });
  };
  for (const st of STRUCT)
    lab(st[0], st[1], lbToRender(st[2], st[3], st[4]), st[4]);
  lab("本空洞", "Local Void", lbToRender(60, -15, 25), 25);
  lab("牧夫座空洞", "Boötes Void", lbToRender(79.7, 59.9, 200), 200);
  const reach = 1.4 * LIGHTCONE.zToChi(Z_FIRST);
  const gainFor = (visRkm, b) =>
    b /
    (r.lumDensity *
      (S_REF_KM / KM_MPC) ** 2 *
      Math.min((0.886 * visRkm) / KM_MPC, reach));
  return {
    points: r.pts,
    proc: proc,
    uniforms: uniforms,
    labels: labels,
    gainFor: gainFor,
  };
}
