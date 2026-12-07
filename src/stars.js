import * as THREE from "three";
import { KM_PC } from "./astro.js";
import starsUrl from "./data/stars.bin?url";
import NAMES from "./data/stars_names.json";

export const STAR_ZH = {
  Sirius: "天狼星",
  Canopus: "老人星",
  Arcturus: "大角星",
  "Rigil Kentaurus": "南門二",
  Vega: "織女星",
  Capella: "五車二",
  Rigel: "參宿七",
  Procyon: "南河三",
  Achernar: "水委一",
  Betelgeuse: "參宿四",
  Hadar: "馬腹一",
  Altair: "牛郎星",
  Acrux: "十字架二",
  Aldebaran: "畢宿五",
  Spica: "角宿一",
  Antares: "心宿二",
  Pollux: "北河三",
  Fomalhaut: "北落師門",
  Mimosa: "十字架三",
  Deneb: "天津四",
  Regulus: "軒轅十四",
  Adhara: "弧矢七",
  Castor: "北河二",
  Gacrux: "十字架一",
  Shaula: "尾宿八",
  Bellatrix: "參宿五",
  Elnath: "五車五",
  Alnilam: "參宿二",
  Alnitak: "參宿一",
  Mintaka: "參宿三",
  Saiph: "參宿六",
  Alioth: "玉衡",
  Dubhe: "天樞",
  Merak: "天璇",
  Alkaid: "搖光",
  Mizar: "開陽",
  Mirfak: "天船三",
  Polaris: "北極星",
  Kochab: "北極二",
  Algol: "大陵五",
  Hamal: "婁宿三",
  Denebola: "五帝座一",
  Alphard: "星宿一",
  Rasalhague: "候",
  Alpheratz: "壁宿二",
  Wezen: "弧矢一",
  Menkent: "庫樓三",
  Eltanin: "天棓四",
  Enif: "危宿三",
  Sadr: "天津一",
  "Proxima Centauri": "比鄰星",
  "Barnard's Star": "巴納德星",
};

function bvToRgb(bv) {
  bv = Math.min(Math.max(bv, -0.4), 2.0);
  const T = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62));
  const t = T / 100;
  let r, g, b;
  if (t <= 66) {
    r = 255;
    g = 99.47 * Math.log(t) - 161.12;
    b = t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
  } else {
    r = 329.7 * Math.pow(t - 60, -0.1332);
    g = 288.12 * Math.pow(t - 60, -0.0755);
    b = 255;
  }
  const c = (x) => Math.min(Math.max(x, 0), 255) / 255;
  return [c(r), c(g), c(b)];
}

const VERT = `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  uniform float uKmPerPc; uniform float uMlim; uniform float uAlpha; uniform float uPixel;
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
    if (vI < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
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
  const n = f.length / 5;
  const pos = new Float32Array(n * 3),
    absMag = new Float32Array(n),
    col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const x = f[i * 5],
      y = f[i * 5 + 1],
      z = f[i * 5 + 2];
    pos[i * 3] = x * KM_PC;
    pos[i * 3 + 1] = z * KM_PC;
    pos[i * 3 + 2] = -y * KM_PC;
    absMag[i] = f[i * 5 + 3];
    col.set(bvToRgb(f[i * 5 + 4]), i * 3);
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
  const named = NAMES.filter((o) => STAR_ZH[o.n]).map((o) => ({
    en: o.n,
    zh: STAR_ZH[o.n],
    pos: [pos[o.i * 3], pos[o.i * 3 + 1], pos[o.i * 3 + 2]],
    absMag: absMag[o.i],
    bv: f[o.i * 5 + 4],
  }));
  return { pts: pts, mat: mat, named: named };
}
