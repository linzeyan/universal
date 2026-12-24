import * as THREE from "three";
import { DEG, KM_KPC, KM_PC, TAU, galToRender, eqToRender } from "./astro.js";
import { bvToRgb, HII_RGB, linToSrgb255 } from "./color.js";
import GLOBULARS from "./data/globulars.json";
import LOCAL_GROUP from "./data/localgroup.json";

const VERT = `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  uniform float uProj; uniform float uKmPerPc; uniform float uMlim; uniform float uAlpha;
  attribute float aSize; attribute float aAbsMag; attribute vec3 aColor;
  varying vec3 vColor; varying float vI;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float dpc = max(length(mv.xyz / uKmPerPc), 1e-6);
    float d = dpc * uKmPerPc;
    float m = aAbsMag + 5.0 * log(dpc) / log(10.0) - 5.0;
    float flux = pow(10.0, -0.4 * (m - uMlim));
    float px = aSize * uProj / d;
    vI = clamp(flux, 0.0, 1.0) * clamp(6.0 / max(px, 1.0), 0.25, 1.0) * uAlpha;
    vColor = aColor;
    gl_PointSize = clamp(px, 2.0, 120.0);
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
    gl_FragColor = vec4(vColor, vI * exp(-d * d * 4.0));
  }`;

const kpcToRender = (o) => {
  const r = galToRender([o.x, o.y, o.z]);
  return [r[0] * KM_KPC, r[1] * KM_KPC, r[2] * KM_KPC];
};

const MAJOR = {
  "Andromeda (M31)": {
    zh: "仙女座星系 M31",
    en: "Andromeda Galaxy M31",
    rKpc: 23,
    incl: 77,
    pa: 38,
    ra: 10.6847,
    dec: 41.2687,
    Mv: -21.5,
  },
  "Triangulum (M33)": {
    zh: "三角座星系 M33",
    en: "Triangulum Galaxy M33",
    rKpc: 9,
    incl: 55,
    pa: 23,
    ra: 23.4621,
    dec: 30.66,
  },
  LMC: {
    zh: "大麥哲倫雲",
    en: "Large Magellanic Cloud",
    rKpc: 4.5,
    incl: 34.7,
    pa: 170,
    ra: 80.894,
    dec: -69.756,
    irregular: true,
  },
  SMC: {
    zh: "小麥哲倫雲",
    en: "Small Magellanic Cloud",
    rKpc: 2.5,
    irregular: true,
  },
  "Sagittarius dSph": {
    zh: "人馬座矮橢球星系",
    en: "Sagittarius Dwarf",
    rKpc: 2.6,
  },
  "Canis Major": { zh: "大犬座矮星系", en: "Canis Major Dwarf", rKpc: 1.5 },
  M32: { zh: "M32", en: "M32", rKpc: 0.3 },
  "NGC 205": { zh: "M110", en: "M110", rKpc: 0.9 },
  "NGC 6822": { zh: "巴納德星系", en: "Barnard's Galaxy", rKpc: 1.2 },
  Fornax: { zh: "天爐座矮星系", en: "Fornax Dwarf", rKpc: 1 },
};

const GLOB_NAMES = {
  "omega Cen": ["半人馬座 ω 星團", "Omega Centauri"],
  "47 Tuc": ["杜鵑座 47", "47 Tucanae"],
  M13: ["武仙座球狀星團 M13", "Hercules Cluster M13"],
  M22: ["M22", "M22"],
  M4: ["M4", "M4"],
};

const css = (bv) => linToSrgb255(bvToRgb(bv)).join(",");
const HII_CSS = linToSrgb255(HII_RGB).join(",");

function spiralTexture(irregular) {
  const S = 512,
    cv = document.createElement("canvas");
  cv.width = cv.height = S;
  const g = cv.getContext("2d");
  g.globalCompositeOperation = "lighter";
  const blob = (x, y, r, c, a) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(${c},${a})`);
    gr.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
  };
  const h = S / 2;
  if (irregular) {
    for (let i = 0; i < 260; i++) {
      const r = Math.pow(Math.random(), 0.7) * h * 0.8;
      const a = Math.random() * TAU;
      const sx = Math.cos(a) * r * 1.3,
        sy = Math.sin(a) * r * 0.7;
      blob(h + sx, h + sy, 10 + Math.random() * 30, css(0.3), 0.03);
    }
    blob(h, h, h * 0.5, css(0.7), 0.2);
  } else {
    blob(h, h, h, css(0.9), 0.08);
    blob(h, h, h * 0.3, css(1.0), 0.45);
    for (let arm = 0; arm < 2; arm++)
      for (let i = 0; i < 900; i++) {
        const t = Math.random() * 3.2;
        const r = h * 0.18 * Math.exp(0.55 * t);
        if (r > h * 0.95) continue;
        const a = t * 1.0 + arm * Math.PI + (Math.random() - 0.5) * 0.35;
        blob(
          h + Math.cos(a) * r,
          h + Math.sin(a) * r,
          4 + Math.random() * 12,
          Math.random() < 0.08 ? HII_CSS : css(0.0),
          0.035,
        );
      }
  }
  g.globalCompositeOperation = "destination-in";
  const fade = g.createRadialGradient(h, h, h * 0.6, h, h, h);
  fade.addColorStop(0, "rgba(0,0,0,1)");
  fade.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = fade;
  g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function diskQuaternion(m, toObj) {
  const n = new THREE.Vector3(...toObj).normalize();
  const north = new THREE.Vector3(...eqToRender([0, 0, 1]));
  const N = north.addScaledVector(n, -north.dot(n)).normalize();
  const E = new THREE.Vector3().crossVectors(N, n).normalize();
  const major = N.clone()
    .multiplyScalar(Math.cos(m.pa * DEG))
    .addScaledVector(E, Math.sin(m.pa * DEG));
  const normal = n
    .clone()
    .multiplyScalar(Math.cos(m.incl * DEG))
    .addScaledVector(
      new THREE.Vector3().crossVectors(major, n),
      Math.sin(m.incl * DEG),
    )
    .normalize();
  const third = new THREE.Vector3().crossVectors(normal, major);
  const mat = new THREE.Matrix4().makeBasis(major, third, normal);
  return new THREE.Quaternion().setFromRotationMatrix(mat);
}

function galaxyPlane(m, posKm) {
  const r = m.rKpc * KM_KPC;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2 * r, 2 * r),
    new THREE.MeshBasicMaterial({
      map: spiralTexture(m.irregular),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  if (m.incl !== undefined) mesh.quaternion.copy(diskQuaternion(m, posKm));
  else mesh.userData.billboard = true;
  return mesh;
}

export function buildLocal(pixelRatio) {
  const pos = [],
    size = [],
    mag = [],
    col = [];
  const cGlob = new THREE.Color().setRGB(...bvToRgb(0.7)),
    cDwarf = new THREE.Color().setRGB(...bvToRgb(0.75));
  const majors = [];
  for (const g of GLOBULARS) {
    if (g.Mv === null) continue;
    const p = kpcToRender(g);
    const rhPc = ((g.rh || 1) / 3437.75) * g.dist_kpc * 1000;
    pos.push(...p);
    size.push(rhPc * 6 * KM_PC);
    mag.push(g.Mv);
    col.push(cGlob.r, cGlob.g, cGlob.b);
    const nm = GLOB_NAMES[g.name] || GLOB_NAMES[g.id];
    if (nm)
      majors.push({
        id: "gc:" + g.id,
        zh: nm[0],
        en: nm[1],
        pos: p,
        radius: rhPc * 3 * KM_PC,
        kind: "globular",
      });
  }
  for (const d of LOCAL_GROUP) {
    const p = kpcToRender(d);
    const m = MAJOR[d.name];
    if (m) {
      majors.push({
        id: "lg:" + d.name,
        zh: m.zh,
        en: m.en,
        pos: p,
        radius: m.rKpc * KM_KPC,
        kind: "galaxy",
        mesh: m.incl || m.irregular ? galaxyPlane(m, p) : null,
      });
      if (m.incl || m.irregular) continue;
    }
    const Mv = d.Mv ?? -10;
    const rPc = d.rh_pc ? d.rh_pc * 3 : Math.pow(10, -0.2 * Mv) * 2;
    pos.push(...p);
    size.push(rPc * KM_PC);
    mag.push(Mv);
    col.push(cDwarf.r, cDwarf.g, cDwarf.b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("aSize", new THREE.Float32BufferAttribute(size, 1));
  geo.setAttribute("aAbsMag", new THREE.Float32BufferAttribute(mag, 1));
  geo.setAttribute("aColor", new THREE.Float32BufferAttribute(col, 3));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uProj: { value: 1 },
      uKmPerPc: { value: KM_PC },
      uMlim: { value: 9 },
      uAlpha: { value: 1 },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 2;
  return { pts: pts, mat: mat, majors: majors };
}
