import * as THREE from "three";
import {
  KM_KPC,
  KM_MPC,
  R_OBS_MPC,
  TAU,
  galToRender,
  lbToRender,
} from "./astro.js";
import { glowSprite } from "./textures.js";
import { bvToRgb, grToBv } from "./color.js";

const STRUCT = [
  ["室女座星系團", "Virgo Cluster", 279.7, 74.5, 16.5, 0.6],
  ["天爐座星系團", "Fornax Cluster", 236.7, -53.6, 19, 0.4],
  ["長蛇座星系團", "Hydra Cluster", 269.6, 26.5, 50, 0.5],
  ["半人馬座星系團", "Centaurus Cluster", 302.4, 21.6, 48, 0.7],
  ["矩尺座星系團·巨引源", "Norma / Great Attractor", 325.3, -7.1, 65, 1],
  ["英仙–雙魚超星系團", "Perseus–Pisces", 150.6, -13.3, 73, 0.85],
  ["后髮座星系團", "Coma Cluster", 58.1, 88, 100, 0.85],
  ["武仙座超星系團", "Hercules SC", 31.5, 44.5, 110, 0.7],
  ["沙普利超星系團", "Shapley SC", 312, 30.7, 200, 1.25],
];

const VERT = `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  uniform float uProj;
  attribute float aSize; attribute float aRot; attribute float aAspect; attribute float aType; attribute vec3 aColor;
  varying vec3 vColor; varying float vRot; varying float vAspect; varying float vType; varying float vAlpha;
  void main() {
    vColor = aColor; vRot = aRot; vAspect = aAspect; vType = aType;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float px = aSize * uProj / max(-mv.z, 1.0);
    vAlpha = clamp(px / 0.7, 0.6, 1.0);
    gl_PointSize = clamp(px, 1.2, 48.0);
    #include <logdepthbuf_vertex>
  }`;

const FRAG = `
  #include <common>
  #include <logdepthbuf_pars_fragment>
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
    gl_FragColor = vec4(vColor, b * vAlpha);
  }`;

export const R_REAL_MPC = 300;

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

export function makeCosmicWeb(makeLabel, real) {
  const R = R_OBS_MPC;
  const g = () =>
    Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(TAU * Math.random());
  const inBall = () => {
    let x, y, z;
    do {
      x = Math.random() * 2 - 1;
      y = Math.random() * 2 - 1;
      z = Math.random() * 2 - 1;
    } while (x * x + y * y + z * z > 1);
    return [x, y, z];
  };
  const px = [],
    sz = [],
    cx = [],
    rt = [],
    asp = [],
    ty = [];
  const gal = (mpc, sizeKpc, type, c, observed) => {
    if (!observed && Math.hypot(mpc[0], mpc[1], mpc[2]) < R_REAL_MPC) return;
    px.push(mpc[0] * KM_MPC, mpc[1] * KM_MPC, mpc[2] * KM_MPC);
    sz.push(sizeKpc * KM_KPC);
    ty.push(type);
    rt.push(Math.random() * TAU);
    asp.push(
      type > 0.5 ? 0.35 + Math.random() * 0.6 : 0.72 + Math.random() * 0.28,
    );
    cx.push(c.r, c.g, c.b);
  };
  const grColor = (gr) =>
    new THREE.Color().setRGB(
      ...bvToRgb(grToBv(gr + (Math.random() - 0.5) * 0.06)),
    );
  const ellColor = () => grColor(0.77);
  const spiColor = () => grColor(0.5);
  const scatter = (c, s) => [c[0] + g() * s, c[1] + g() * s, c[2] + g() * s];
  const nodes = [],
    labels = [];
  for (let i = 0; i < real.length; i += 5) {
    const mk = real[i + 3],
      t = real[i + 4];
    const known = t <= 10;
    const sp = known ? t > 0 : Math.random() < 0.5;
    gal(
      galToRender([real[i], real[i + 1], real[i + 2]]),
      Math.min(80, Math.max(4, 18 * Math.pow(10, -0.2 * (mk + 24)))),
      sp ? 1 : 0,
      grColor(known ? grByType(t) : sp ? 0.55 : 0.75),
      true,
    );
  }
  for (const st of STRUCT) {
    const c = lbToRender(st[2], st[3], st[4]),
      rich = st[5];
    nodes.push({ c: c, rich: rich });
    const cnt = 60 + ((rich * 280) | 0),
      sg = 1.2 + rich * 2.5;
    for (let k = 0; k < cnt; k++) {
      const sp = Math.random() < 0.35;
      gal(
        scatter(c, sg),
        20 + Math.random() * 40,
        sp ? 1 : 0,
        sp ? spiColor() : ellColor(),
      );
    }
    gal(c, 150 + rich * 150, 0, ellColor());
    const lab = makeLabel(st[0], "gx");
    lab.position.set(c[0] * KM_MPC, c[1] * KM_MPC, c[2] * KM_MPC);
    labels.push({ obj: lab, zh: st[0], en: st[1], dMpc: st[4] });
  }
  for (let i = 0; i < 400; i++) {
    const u = inBall(),
      len = Math.hypot(u[0], u[1], u[2]) || 1;
    const r = R_REAL_MPC + Math.pow(Math.random(), 1 / 3) * (R - R_REAL_MPC);
    const c = [(u[0] / len) * r, (u[1] / len) * r, (u[2] / len) * r],
      rich = 0.3 + Math.random() * 0.7;
    nodes.push({ c: c, rich: rich });
    const cnt = 20 + ((rich * 80) | 0),
      sg = 1.2 + rich * 2.5;
    for (let k = 0; k < cnt; k++) {
      const sp = Math.random() < 0.45;
      gal(
        scatter(c, sg),
        20 + Math.random() * 30,
        sp ? 1 : 0,
        sp ? spiColor() : ellColor(),
      );
    }
  }
  const MAX_LINK = 900;
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i].c;
    const ord = nodes
      .map((m, j) => [
        j,
        (m.c[0] - a[0]) ** 2 + (m.c[1] - a[1]) ** 2 + (m.c[2] - a[2]) ** 2,
      ])
      .filter((o) => o[0] !== i)
      .sort((p, q) => p[1] - q[1]);
    for (let q = 0; q < 3 && q < ord.length; q++) {
      const j = ord[q][0];
      if (j < i || ord[q][1] > MAX_LINK * MAX_LINK) continue;
      const b = nodes[j].c,
        cnt = 40 + ((Math.random() * 60) | 0);
      for (let k = 0; k < cnt; k++) {
        const t = Math.random();
        const sp = Math.random() < 0.78;
        gal(
          scatter(
            [
              a[0] + (b[0] - a[0]) * t,
              a[1] + (b[1] - a[1]) * t,
              a[2] + (b[2] - a[2]) * t,
            ],
            3,
          ),
          15 + Math.random() * 20,
          sp ? 1 : 0,
          (sp ? spiColor() : ellColor()).multiplyScalar(
            1 - Math.random() * 0.4,
          ),
        );
      }
    }
  }
  const voids = [
    [lbToRender(60, -15, 25), 20],
    [lbToRender(79.7, 59.9, 200), 50],
  ];
  const inVoid = (p) =>
    voids.some(
      (v) =>
        (p[0] - v[0][0]) ** 2 + (p[1] - v[0][1]) ** 2 + (p[2] - v[0][2]) ** 2 <
        v[1] * v[1],
    );
  for (let k = 0; k < 6000; k++) {
    const u = inBall();
    const p = [u[0] * R, u[1] * R, u[2] * R];
    if (inVoid(p)) continue;
    const sp = Math.random() < 0.7;
    gal(
      p,
      15 + Math.random() * 20,
      sp ? 1 : 0,
      (sp ? spiColor() : ellColor()).multiplyScalar(0.6 - Math.random() * 0.3),
    );
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute(
    "position",
    new THREE.BufferAttribute(new Float32Array(px), 3),
  );
  geo.setAttribute("aSize", new THREE.BufferAttribute(new Float32Array(sz), 1));
  geo.setAttribute(
    "aColor",
    new THREE.BufferAttribute(new Float32Array(cx), 3),
  );
  geo.setAttribute("aRot", new THREE.BufferAttribute(new Float32Array(rt), 1));
  geo.setAttribute(
    "aAspect",
    new THREE.BufferAttribute(new Float32Array(asp), 1),
  );
  geo.setAttribute("aType", new THREE.BufferAttribute(new Float32Array(ty), 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uProj: { value: 1 } },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  const glows = new THREE.Group();
  for (const n of nodes) {
    if (n.rich < 0.55) continue;
    const glow = glowSprite(
      new THREE.Color().setRGB(...bvToRgb(grToBv(0.77))),
      (2 + n.rich * 5) * KM_MPC,
    );
    glow.position.set(n.c[0] * KM_MPC, n.c[1] * KM_MPC, n.c[2] * KM_MPC);
    glows.add(glow);
  }
  const vlab = (zh, en, l, b, d) => {
    const c = lbToRender(l, b, d);
    const lab = makeLabel(zh, "gx");
    lab.position.set(c[0] * KM_MPC, c[1] * KM_MPC, c[2] * KM_MPC);
    labels.push({ obj: lab, zh: zh, en: en, dMpc: d });
  };
  vlab("本空洞", "Local Void", 60, -15, 25);
  vlab("牧夫座空洞", "Boötes Void", 79.7, 59.9, 200);
  return { points: pts, mat: mat, glows: glows, labels: labels };
}
