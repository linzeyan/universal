import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  CSS2DRenderer,
  CSS2DObject,
} from "three/addons/renderers/CSS2DRenderer.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import * as A from "./astro.js";
import { DEG, TAU, J2000, KM_AU, KM_PC, KM_KPC, KM_MPC } from "./astro.js";
import {
  PLANETS,
  DWARFS,
  SUN,
  MOON_ZH,
  MOON_COLOR,
  MOON_POLE,
  MOON_RATES,
} from "./bodies.js";
import MOON_DATA from "./data/moons.json";
import {
  bodyMaterial,
  bodyExtras,
  saturnRings,
  sunMaterial,
} from "./planets.js";
import { I18N } from "./i18n.js";
import { glowSprite, rockMaterial, softDiscTexture } from "./textures.js";
import { buildGalaxyDisk } from "./galaxy.js";
import { makeCosmicWeb, R_REAL_MPC, LIGHTCONE } from "./web.js";
import galaxiesUrl from "./data/galaxies.bin?url";
import webUrl from "./data/web.bin?url";
import iconUrl from "./icon.svg?url";
import touchIconUrl from "./icon-180.png?url";
import { gaiaSky, cmbSphere } from "./sky.js";
import { loadStars, starSwarm } from "./stars.js";
import { bodyFacts, apparentMag, perihelionNear, R_SUN_KM } from "./facts.js";
import { starCloseup } from "./closeup.js";
import {
  HOLES,
  holePlace,
  horizonKm,
  mateAt,
  orbitPoint,
  skyAxes,
  spinAxis,
} from "./holes.js";
import { blackHoleLens, ringMarker } from "./lens.js";
import { CLUSTER_MAG, JET_KM, m87 } from "./m87.js";
import { cometTail, meteorStream, remnantPhoto, rockMesh } from "./comets.js";
import { SHOWERS, REMNANTS } from "./extras.js";
import { buildGroups } from "./groups.js";
import { createGuide, photoCredits, photoOf } from "./guide.js";
import SMALL from "./data/smallbodies.json";
import { SUN_RGB } from "./color.js";
for (const [rel, href] of [
  ["icon", iconUrl],
  ["apple-touch-icon", touchIconUrl],
])
  document.head.append(
    Object.assign(document.createElement("link"), { rel, href }),
  );
const linColor = (rgb) => new THREE.Color().setRGB(...rgb);
import { buildLocal } from "./local.js";

const FAR = 1e25;
const LABEL_PX = 36;
const LABEL_MAG = 2.6;
const EYE_MAG = 6.5;
const SKY_VIEW_KM = 3e6;
const WEB_VIS = 1.5;
const WEB_BRIGHTNESS = [
  [60, 0.4],
  [300, 0.19],
  [2000, 0.018],
  [25000, 0.06],
];
const WEB_BRIGHTNESS_EYE = [
  [60, 0.15],
  [300, 0.025],
  [2000, 0.005],
  [25000, 0.012],
];
const CMB_OUT = 0.05;
function logInterp(x, table) {
  if (x <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    const [x1, y1] = table[i];
    if (x > x1) continue;
    const [x0, y0] = table[i - 1];
    return y0 + ((y1 - y0) * Math.log(x / x0)) / Math.log(x1 / x0);
  }
  return table[table.length - 1][1];
}

const appEl = document.getElementById("app");
const renderer = new THREE.WebGLRenderer({
  depth: false,
  logarithmicDepthBuffer: true,
});
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
appEl.appendChild(renderer.domElement);
const starsP = loadStars(renderer.getPixelRatio());
const labelR = new CSS2DRenderer();
labelR.setSize(innerWidth, innerHeight);
labelR.domElement.className = "label-layer";
document.body.appendChild(labelR.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(
  55,
  innerWidth / innerHeight,
  1e-3,
  FAR,
);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.enablePan = false;
controls.zoomSpeed = 2;
controls.maxDistance = 1e24;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const lens = blackHoleLens();
composer.addPass(lens.pass);
const bloom = new UnrealBloomPass(
  new THREE.Vector2(innerWidth, innerHeight),
  0.3,
  0.4,
  0.95,
);
composer.addPass(bloom);
composer.addPass(new OutputPass());
scene.add(new THREE.AmbientLight(0xffffff, 0.06));

const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const discTex = softDiscTexture();
const ringTex = ringMarker();
const i18nLabels = [];
const state = {
  simJD: A.dateToJD(new Date()),
  playing: true,
  speed: 2629800,
  view: "solar",
  follow: false,
  exposure: "eye",
  lang: "zh",
  shift: 0,
  gas: 0,
  layers: {
    orbits: true,
    labels: true,
    belt: true,
    moons: true,
    galaxy: true,
    cosmos: true,
    web: true,
    trails: true,
  },
};

function makeLabel(text, cls) {
  const div = document.createElement("div");
  div.className = "lbl" + (cls ? " " + cls : "");
  div.textContent = text;
  return new CSS2DObject(div);
}

function tr(el, zh, en) {
  i18nLabels.push({ el: el, zh: zh, en: en });
}

const LABEL_RANK = {
  sun: 1,
  planet: 2,
  gx: 3,
  hole: 4,
  dwarf: 5,
  moon: 6,
  star: 7,
  comet: 12,
  stream: 13,
  rock: 14,
};
const nodes = [];
const byId = {};
function addNode(id, parent, o) {
  const n = {
    id: id,
    parent: parent,
    local: [0, 0, 0],
    rel: new THREE.Vector3(),
    obj: new THREE.Group(),
    radius: o.radius || 1,
    sig: o.sig || 0,
    view: o.view || (o.radius || 1) * 5,
    solar: !!o.solar,
    moon: !!o.moon,
    label: null,
    marker: null,
    zh: o.zh,
    en: o.en,
    rank: LABEL_RANK[o.cls || "planet"],
    vis: o.vis || o.radius || 1,
  };
  scene.add(n.obj);
  if (o.zh) {
    const el = (n.label = makeLabel(o.zh, (o.cls || "") + " hit")).element;
    n.label.center.y = 0;
    el.addEventListener("pointerdown", (e) => e.stopPropagation());
    el.addEventListener("click", () => {
      if (n === sun && state.sunFar) setView("solar");
      else visit(n);
    });
    el.addEventListener("pointerenter", () => setHover(n));
    el.addEventListener("pointerleave", () => setHover(null));
    tr(el, o.zh, o.en);
    n.obj.add(n.label);
  }
  if (o.marker !== undefined) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute([0, 0, 0], 3),
    );
    n.marker = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        color: o.marker,
        size: o.markerSize || 6,
        sizeAttenuation: false,
        map: o.hollow ? ringTex : discTex,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    n.marker.frustumCulled = false;
    n.obj.add(n.marker);
  }
  nodes.push(n);
  byId[id] = n;
  return n;
}

function basisQuaternion(f) {
  const m = new THREE.Matrix4().makeBasis(v3(f.x), v3(f.y), v3(f.z));
  return new THREE.Quaternion().setFromRotationMatrix(m);
}

function addHole(h, parent, o) {
  const rs = horizonKm(h);
  const n = addNode(h.id, parent, {
    zh: h.zh,
    en: h.en,
    cls: "hole",
    radius: rs,
    vis: 6.5 * rs,
    view: 17 * rs,
    ...o,
  });
  n.kind = h.kind;
  n.hole = h;
  return n;
}
const gc = addHole(HOLES[0], null, { cls: "gx", sig: 12 * KM_KPC });
const galaxy = buildGalaxyDisk();
const galaxyGroup = new THREE.Group();
galaxyGroup.add(galaxy.group);
gc.obj.add(galaxyGroup);
const armLabels = galaxy.armLabels.map((a) => {
  const l = makeLabel("", "gx arm");
  tr(l.element, a.zh, a.en);
  galaxyGroup.add(l);
  return { ...a, obj: l };
});

const lgDir = v3(A.lbToRender(A.LG_CMB.l, A.LG_CMB.b)).normalize();
const arrow = new THREE.ArrowHelper(
  lgDir,
  new THREE.Vector3(),
  0.5 * KM_MPC,
  0x66ccff,
  0.05 * KM_MPC,
  0.025 * KM_MPC,
);
gc.obj.add(arrow);
const motionLabel = makeLabel("", "gx");
motionLabel.position.copy(lgDir).multiplyScalar(0.55 * KM_MPC);
gc.obj.add(motionLabel);
tr(
  motionLabel.element,
  "本星系群 627 km/s →（相對 CMB）",
  "Local Group 627 km/s → (rel. CMB)",
);

const webGroup = new THREE.Group();
let webData = null;
async function loadWeb() {
  const [g, w] = await Promise.all(
    [galaxiesUrl, webUrl].map(async (u) => (await fetch(u)).arrayBuffer()),
  );
  webData = makeCosmicWeb(makeLabel, new Float32Array(g), w);
  webData.uniforms.uProj.value = projPx;
  webGroup.add(webData.points, webData.proc.group);
  for (const l of webData.labels) {
    webGroup.add(l.obj);
    tr(l.obj.element, l.zh, l.en);
    l.obj.element.textContent = l[state.lang];
  }
  wake();
}
const webBoundary = new THREE.Mesh(
  new THREE.SphereGeometry(A.R_OBS_MPC * KM_MPC, 48, 24),
  new THREE.MeshBasicMaterial({
    color: 0x2a3a66,
    wireframe: true,
    transparent: true,
    opacity: 0.12,
    depthWrite: false,
  }),
);
const cmb = cmbSphere(A.R_OBS_MPC * KM_MPC);
if (cmb) webGroup.add(cmb.mesh);
else webGroup.add(webBoundary);
const gaia = gaiaSky();
scene.add(gaia.mesh);
gc.obj.add(webGroup);
const local = buildLocal();
const billboards = [];
const lateNodes = [];
function addLateNodes() {
  for (const m of local.majors) {
    const n = addNode(m.id, sun, {
      zh: m.zh,
      en: m.en,
      cls: m.kind === "galaxy" ? "gx" : "dwarf",
      radius: m.radius * 0.05,
      vis: m.radius,
      sig: m.kind === "galaxy" ? m.radius * 10 : m.radius * 40,
      view: m.radius * 4,
    });
    n.local = m.pos;
    n.kind = m.kind;
    n.info = m;
    n.viewDir = new THREE.Vector3(...m.pos).negate().normalize();
    if (m.mesh) {
      n.obj.add(m.mesh);
      if (m.mesh.userData.billboard) billboards.push(m.mesh);
    }
  }
}
const lgLabel = makeLabel("", "gx");
gc.obj.add(lgLabel);
tr(lgLabel.element, "本星系群（我們）", "Local Group (us)");
const uniLabel = makeLabel("", "gx");
uniLabel.position.set(0, A.R_OBS_MPC * KM_MPC * 0.72, 0);
webGroup.add(uniLabel);
tr(
  uniLabel.element,
  "可觀測宇宙 · 直徑約 930 億光年",
  "Observable universe · ~93 Gly across",
);
const epochDir = new THREE.Vector3(0.97, -0.1, -0.18).normalize();
const epochLabels = [
  [LIGHTCONE.zToChi(14), -0.1, "最早的星系（z≈14）", "First galaxies (z≈14)"],
  [12200, 0.02, "黑暗時代：還沒有星系", "Dark Ages: no galaxies yet"],
  [
    A.R_OBS_MPC,
    0.14,
    "宇宙微波背景（z≈1100）",
    "Cosmic microwave background (z≈1100)",
  ],
].map(([mpc, tilt, zh, en]) => {
  const l = makeLabel("", "gx epoch");
  l.center.set(0, 0.5);
  l.position
    .copy(epochDir)
    .applyAxisAngle(new THREE.Vector3(0, 0, 1), tilt)
    .multiplyScalar(mpc * KM_MPC);
  webGroup.add(l);
  tr(l.element, zh, en);
  return l;
});

const sun = addNode("sun", gc, {
  zh: SUN.zh,
  en: SUN.en,
  cls: "sun",
  radius: SUN.radiusKm,
  sig: 3 * KM_KPC,
  view: 60 * KM_AU,
  marker: linColor(SUN_RGB),
  markerSize: 7,
  solar: true,
});
sun.kind = "sun";
sun.body = SUN;
const sunMesh = new THREE.Mesh(
  new THREE.SphereGeometry(SUN.radiusKm, 64, 64),
  sunMaterial(),
);
sun.obj.add(sunMesh);
const sunGlow = glowSprite(linColor(SUN_RGB), SUN.radiusKm * 6);
sun.obj.add(sunGlow);
sun.obj.add(new THREE.PointLight(linColor(SUN_RGB), 3, 0, 0));

const holes = [gc];
gc.away = () => v3(sun.local).negate();
{
  const h = HOLES.find((x) => x.id === "h:M87*");
  const n = addHole(h, sun, { sig: 0.4 * KM_MPC });
  n.local = holePlace(h);
  n.away = () => v3(n.local);
  holes.push(n);
}

const orbitsGroup = new THREE.Group();
sun.obj.add(orbitsGroup);
function orbitLine(points, color, opacity, scale) {
  const arr = [];
  for (const p of points) {
    const r = A.eclToRender(p);
    arr.push(r[0] * scale, r[1] * scale, r[2] * scale);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(arr, 3));
  return new THREE.Line(
    geo,
    new THREE.LineBasicMaterial({
      color: color,
      transparent: true,
      opacity: opacity,
    }),
  );
}

const SMOOTH = new Set(["Io", "Europa", "Enceladus", "Titan", "Triton"]);
const bodies = [];
function addSpinningBody(id, parent, b, o) {
  const n = addNode(id, parent, o);
  const pole = new THREE.Group();
  if (b.poleRa !== undefined)
    pole.quaternion.copy(basisQuaternion(A.bodyFrame(b.poleRa, b.poleDec)));
  n.obj.add(pole);
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(b.radiusKm, 64, 48),
    o.plain
      ? new THREE.MeshStandardMaterial({ color: b.color, roughness: 0.95 })
      : o.pitted
        ? rockMaterial(b.color, o.pitted)
        : bodyMaterial(o.en),
  );
  pole.add(mesh);
  for (const x of bodyExtras(o.en, b.radiusKm)) pole.add(x);
  n.lit = [];
  pole.traverse((c) => {
    if (c.material && c.material.uniforms && c.material.uniforms.uSunDir)
      n.lit.push(c.material.uniforms.uSunDir.value);
  });
  n.pole = pole;
  n.mesh = mesh;
  n.body = b;
  return n;
}

for (const p of PLANETS) {
  const n = addSpinningBody("p:" + p.en, sun, p, {
    zh: p.name,
    en: p.en,
    radius: p.radiusKm,
    sig: p.a * KM_AU,
    marker: p.color,
    solar: true,
  });
  if (p.rings) n.pole.add(saturnRings());
  n.orbit = orbitLine(A.orbitEclPoints(p), p.color, 0.4, KM_AU);
  n.orbit.userData.a = p.a * KM_AU;
  orbitsGroup.add(n.orbit);
  n.kind = "planet";
  bodies.push(n);
}

for (const d of DWARFS) {
  const n = addSpinningBody("d:" + d.en, sun, d, {
    zh: d.name,
    en: d.en,
    cls: "dwarf",
    radius: d.radiusKm,
    sig: d.a * KM_AU * 0.6,
    marker: d.color,
    markerSize: 5,
    solar: true,
    pitted: 1,
  });
  n.orbit = orbitLine(A.orbitEclPoints(d), 0x6b7a99, 0.3, KM_AU);
  n.orbit.userData.a = d.a * KM_AU;
  orbitsGroup.add(n.orbit);
  n.kind = "dwarf";
  bodies.push(n);
}

const eclPole = v3(A.eclToRender([0, 0, 1])).normalize();
function planeAxes(m, host) {
  let f;
  if (m.ref_plane === "ecliptic")
    return [
      v3(A.eclToRender([1, 0, 0])),
      v3(A.eclToRender([0, 1, 0])),
      v3(A.eclToRender([0, 0, 1])),
    ];
  if (m.ref_plane === "Laplace")
    f = A.bodyFrame(m.laplace_pole_ra_deg, m.laplace_pole_dec_deg);
  else f = A.bodyFrame(host.body.poleRa, host.body.poleDec);
  return [v3(f.x), v3(f.z).negate(), v3(f.y)];
}
function moonLocal(m, axes, d) {
  const e = A.moonInPlane(m, d, MOON_RATES[m.name]);
  const [ax, ay, az] = axes;
  return [
    ax.x * e[0] + ay.x * e[1] + az.x * e[2],
    ax.y * e[0] + ay.y * e[1] + az.y * e[2],
    ax.z * e[0] + ay.z * e[1] + az.z * e[2],
  ];
}
for (const host of [...bodies]) {
  for (const m of MOON_DATA.filter((x) => x.parent === host.body.en)) {
    const body = {
      ...m,
      en: m.name,
      radiusKm: m.radius_km,
      T: m.P_days * (m.i_deg > 90 ? -1 : 1),
      color: MOON_COLOR[m.name] || 0xb4aea6,
    };
    if (m.name === "Moon")
      [body.poleRa, body.poleDec, body.W0, body.Wd] = MOON_POLE;
    const n = addSpinningBody("m:" + m.name, host, body, {
      zh: MOON_ZH[m.name] || m.name,
      en: m.name,
      cls: "moon",
      radius: m.radius_km,
      sig: m.a_km,
      marker: body.color,
      markerSize: 5,
      solar: true,
      moon: true,
      plain: SMOOTH.has(m.name),
      pitted: m.name === "Moon" ? 0 : 2,
    });
    n.axes = planeAxes(m, host);
    const pts = [];
    const [node, w] = A.moonElements(m, 0, MOON_RATES[m.name]);
    for (let i = 0; i <= 256; i++) {
      const e = A.eclFromElements(
        m.a_km,
        m.e,
        m.i_deg * DEG,
        w,
        node,
        (i / 256) * TAU,
      );
      const [ax, ay, az] = n.axes;
      pts.push(
        ax.x * e[0] + ay.x * e[1] + az.x * e[2],
        ax.y * e[0] + ay.y * e[1] + az.y * e[2],
        ax.z * e[0] + ay.z * e[1] + az.z * e[2],
      );
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    n.orbit = new THREE.Line(
      geo,
      new THREE.LineBasicMaterial({
        color: 0x8090b0,
        transparent: true,
        opacity: 0.3,
      }),
    );
    n.orbit.userData.a = m.a_km;
    host.obj.add(n.orbit);
    n.kind = "moon";
    bodies.push(n);
  }
}

const ROCK_TINT = {
  comet: 0x9fd8dc,
  interstellar: 0xd9a5ff,
  asteroid: 0xb9a488,
  tno: 0xb9a488,
};
const small = SMALL.map((b) => {
  const icy = b.kind === "comet" || b.kind === "interstellar";
  const n = addNode("b:" + b.en, sun, {
    zh: b.zh,
    en: b.en,
    cls: icy ? "comet" : "rock",
    radius: b.dims ? Math.max(...b.dims) / 2 : b.radiusKm,
    marker: ROCK_TINT[b.kind],
    markerSize: icy ? 5 : 4,
    solar: true,
  });
  n.kind = b.kind;
  n.body = b;
  n.reach = icy ? 0.07 : 0.035;
  if (icy && b.en !== "ʻOumuamua") {
    n.tail = cometTail(b.radiusKm);
    n.obj.add(n.tail.group);
  }
  return n;
});
for (const s of SHOWERS) {
  const n = addNode("s:" + s.en, sun, {
    zh: s.zh,
    en: s.en,
    cls: "stream",
    radius: 0.02 * KM_AU,
    vis: 1,
    sig: 0.06 * KM_AU,
    view: 0.42 * KM_AU,
    marker: 0xffc977,
    markerSize: 5,
    solar: true,
  });
  const p = A.eclToRender(A.showerOrbit(s).pos);
  n.local = p.map((x) => x * KM_AU);
  n.kind = "shower";
  n.shower = s;
  const out = v3(p).normalize();
  n.viewDir = out
    .clone()
    .multiplyScalar(0.35)
    .addScaledVector(eclPole, 0.75)
    .addScaledVector(out.clone().cross(eclPole), 0.55);
}
for (const r of REMNANTS) {
  const size = r.pc * KM_PC;
  const n = addNode("x:" + r.en, sun, {
    zh: r.zh,
    en: r.name,
    cls: "star",
    radius: size * 0.2,
    vis: size,
    sig: 0.05 * r.kpc * KM_KPC,
    view: size * (r.back || 3.4),
  });
  n.local = A.eqToRender(A.radecToEq(r.ra, r.dec)).map(
    (x) => x * r.kpc * KM_KPC,
  );
  n.kind = "remnant";
  n.remnant = r;
}

function addPairs() {
  for (const h of HOLES.filter((x) => x.mate)) {
    const star = byId["star:" + h.mate];
    const sky = skyAxes(star.local);
    const n = addHole(h, star, {
      sig: h.orbit.a * KM_AU,
      marker: 0xd9d4c6,
      markerSize: 11,
      hollow: true,
    });
    n.sky = sky;
    n.axis = v3(spinAxis(h.orbit, sky));
    n.mate = star;
    star.partner = n;
    star.home = star.local;
    const pts = [];
    for (let k = 0; k <= 360; k++)
      pts.push(...orbitPoint(h.orbit, sky, (k * TAU) / 360));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    n.orbit = new THREE.Line(
      geo,
      new THREE.LineBasicMaterial({
        color: 0x8090b0,
        transparent: true,
        opacity: 0.45,
      }),
    );
    n.orbit.userData.a = h.orbit.a * KM_AU;
    n.obj.add(n.orbit);
    holes.push(n);
  }
}
const axisOf = (n) =>
  (n.axis ||= v3(spinAxis(n.hole.spin, skyAxes(n.away().toArray()))));
function dressHole(n) {
  const h = n.hole;
  axisOf(n);
  if (!h.swarm) return;
  n.swarm = starSwarm(stars, {
    count: 14000,
    inner: 0.0006 * h.swarm.coreKm,
    outer: h.swarm.coreKm,
    slope: 1.75,
    young: h.swarm.young,
    mags: [-1.5, 6.6],
  });
  n.obj.add(n.swarm);
  if (n === gc) return;
  n.host = m87(axisOf(n));
  n.host.clusters = starSwarm(stars, {
    count: 5000,
    inner: 1.5 * KM_KPC,
    outer: 70 * KM_KPC,
    slope: 2.2,
    young: 0,
    clusterMag: CLUSTER_MAG,
  });
  n.obj.add(n.host.halo, n.host.beam, n.host.clusters);
  billboards.push(n.host.halo);
}

function dress(n) {
  if (n.dressed) return;
  n.dressed = true;
  if (n.hole) dressHole(n);
  else if (small.includes(n)) {
    n.rock = rockMesh(n.body);
    n.obj.add(n.rock);
    n.path = orbitLine(
      A.cometPathEcl(
        A.cometElements(n.body, A.wrapPlanetJD(state.simJD)),
        n.body.e < 0.9 ? 2000 : Math.max(90, 1.5 * n.rAU),
      ),
      ROCK_TINT[n.kind],
      0.65,
      KM_AU,
    );
    n.path.visible = false;
    sun.obj.add(n.path);
  } else if (n.shower) {
    n.stream = meteorStream(n.shower);
    n.obj.add(n.stream);
  } else if (n.remnant) {
    n.photo = remnantPhoto(n.remnant, photoOf(n.id).url, n.vis);
    n.obj.add(n.photo);
    billboards.push(n.photo);
  }
}

const TRAIL_N = 600;
const KMS_DAY = 86400;
function trailLine(rgb, n) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute(
    "position",
    new THREE.BufferAttribute(new Float32Array(n * 3), 3),
  );
  const col = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) {
    const f = Math.pow(1 - k / (n - 1), 1.5);
    col.set([rgb[0] * f, rgb[1] * f, rgb[2] * f], k * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const line = new THREE.Line(
    geo,
    new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  line.frustumCulled = false;
  return line;
}
const trailNodes = [sun, ...bodies.filter((n) => n.kind === "planet")];
for (const n of trailNodes) {
  const c = n === sun ? SUN_RGB : new THREE.Color(n.body.color).toArray();
  n.trail = trailLine(c, TRAIL_N);
  scene.add(n.trail);
}
const ORBIT_RGB = [1.0, 0.72, 0.32];
const ORBIT_N = 720;
const ORBIT_MYR = TAU / A.OMEGA_G;
const SUN_AGE_MYR = 4570;
const sunPathGal = trailLine(
  ORBIT_RGB.map((c) => c * 1.4),
  ORBIT_N,
);
sun.obj.add(sunPathGal);
const sunPathAhead = (() => {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute(
    "position",
    new THREE.BufferAttribute(new Float32Array(ORBIT_N * 3), 3),
  );
  const col = new Float32Array(ORBIT_N * 3);
  for (let k = 0; k < ORBIT_N; k++) {
    const f = 0.8 * (1 - (k - (k % 2)) / ORBIT_N);
    col.set(
      ORBIT_RGB.map((c) => c * f),
      k * 3,
    );
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const line = new THREE.LineSegments(
    geo,
    new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  line.frustumCulled = false;
  return line;
})();
sun.obj.add(sunPathAhead);
const galArrow = new THREE.ArrowHelper(
  new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(),
  1,
  new THREE.Color().setRGB(...ORBIT_RGB),
);
sun.obj.add(galArrow);
const sunTag = (() => {
  const div = document.createElement("div");
  div.className = "sun-tag";
  div.innerHTML =
    '<span class="ring" aria-hidden="true"></span><span class="laps"></span>';
  return new CSS2DObject(div);
})();
sun.obj.add(sunTag);
const sunLaps = sunTag.element.querySelector(".laps");
const velArrow = new THREE.ArrowHelper(
  new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(),
  1,
  linColor(SUN_RGB),
);
velArrow.line.material.transparent = true;
velArrow.line.material.opacity = 0.7;
sun.obj.add(velArrow);
const velLabel = makeLabel("", "vel");
sun.obj.add(velLabel);
const _sunS = new Float64Array(TRAIL_N * 3);

function sunGalKm(jd, out, o) {
  const s = A.galToRender(A.sunGalactocentricPc(A.yearsSinceJ2000(jd) / 1e6));
  out[o] = s[0] * KM_PC;
  out[o + 1] = s[1] * KM_PC;
  out[o + 2] = s[2] * KM_PC;
}
function updateTrails(jd, camDist) {
  const L = state.layers;
  const camSun = _tmp.copy(sun.rel).sub(camera.position).length();
  const near =
    L.trails &&
    sun.obj.visible &&
    camSun < 0.5 * KM_PC &&
    camSun > 60 * SUN.radiusKm;
  const winDays = Math.min(
    (3 * camSun) / ((A.V0_KMS + A.V_SUN) * KMS_DAY),
    300 * 365.25,
  );
  const step = winDays / (TRAIL_N - 1);
  if (near)
    for (let k = 0; k < TRAIL_N; k++) sunGalKm(jd - k * step, _sunS, k * 3);
  for (const n of trailNodes) {
    const on =
      near &&
      n.obj.visible &&
      (n === sun || apparentPx(n.orbit.userData.a, sun) > 12);
    n.trail.visible = on;
    if (!on) continue;
    const pos = n.trail.geometry.attributes.position;
    const p0 = n === sun ? null : A.planetEcl(n.body, A.wrapPlanetJD(jd));
    for (let k = 0; k < TRAIL_N; k++) {
      let dx = _sunS[k * 3] - _sunS[0],
        dy = _sunS[k * 3 + 1] - _sunS[1],
        dz = _sunS[k * 3 + 2] - _sunS[2];
      if (p0) {
        const e = A.planetEcl(n.body, A.wrapPlanetJD(jd - k * step));
        const r = A.eclToRender([e[0] - p0[0], e[1] - p0[1], e[2] - p0[2]]);
        dx += r[0] * KM_AU;
        dy += r[1] * KM_AU;
        dz += r[2] * KM_AU;
      }
      pos.setXYZ(k, n.rel.x + dx, n.rel.y + dy, n.rel.z + dz);
    }
    pos.needsUpdate = true;
  }
  const v = A.galToRender(A.sunVelocityKms(A.yearsSinceJ2000(jd) / 1e6));
  const speed = Math.hypot(...v);
  velArrow.visible = velLabel.visible = near;
  if (near) {
    const len = 0.35 * camSun;
    velArrow.setDirection(_tmp2.set(v[0], v[1], v[2]).normalize());
    velArrow.setLength(len, len * 0.08, len * 0.04);
    velLabel.position.copy(_tmp2).multiplyScalar(len * 1.08);
    setText(
      velLabel.element,
      Math.round(speed) + " km/s · " + I18N[state.lang].velGal,
    );
  }
  state.vGalKms = speed;
  const camGC = _tmp.copy(gc.rel).sub(camera.position).length();
  const pathOn =
    L.trails &&
    sun.obj.visible &&
    !near &&
    camGC < 400 * KM_KPC &&
    !(focus.hole && camera.position.length() < 1e5 * focus.radius);
  const galOn = pathOn && L.galaxy && camSun > 0.8 * KM_KPC;
  sunPathGal.visible = sunPathAhead.visible = pathOn;
  galArrow.visible = galOn;
  sunTag.visible = galOn && L.labels;
  if (!pathOn) return;
  const tMyr = A.yearsSinceJ2000(jd) / 1e6;
  const span = Math.min(ORBIT_MYR, (3 * camSun) / (speed * KMS_DAY * 365.25e6));
  const s0 = A.galToRender(A.sunGalactocentricPc(tMyr));
  const back = sunPathGal.geometry.attributes.position,
    ahead = sunPathAhead.geometry.attributes.position;
  for (let k = 0; k < ORBIT_N; k++) {
    const f = k / (ORBIT_N - 1);
    const b = A.galToRender(A.sunGalactocentricPc(tMyr - f * span));
    back.setXYZ(
      k,
      (b[0] - s0[0]) * KM_PC,
      (b[1] - s0[1]) * KM_PC,
      (b[2] - s0[2]) * KM_PC,
    );
    const a = A.galToRender(A.sunGalactocentricPc(tMyr + f * span));
    ahead.setXYZ(
      k,
      (a[0] - s0[0]) * KM_PC,
      (a[1] - s0[1]) * KM_PC,
      (a[2] - s0[2]) * KM_PC,
    );
  }
  back.needsUpdate = ahead.needsUpdate = true;
  if (!galOn) return;
  const len = 0.09 * camSun;
  galArrow.setDirection(_tmp2.set(v[0], v[1], v[2]).normalize());
  galArrow.setLength(len, len * 0.28, len * 0.14);
  setText(
    sunLaps,
    I18N[state.lang].sunLaps((SUN_AGE_MYR + tMyr) / ORBIT_MYR, ORBIT_MYR),
  );
}

const beltGroup = new THREE.Group();
sun.obj.add(beltGroup);
{
  const n = 6000,
    pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const ang = Math.random() * TAU,
      r = (2.1 + Math.random() * 1.2) * KM_AU,
      z = (Math.random() - 0.5) * 0.25 * KM_AU;
    const p = A.eclToRender([Math.cos(ang) * r, Math.sin(ang) * r, z]);
    pos.set(p, i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(
    geo,
    new THREE.PointsMaterial({
      color: 0x9b8b7a,
      size: 1.5,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
    }),
  );
  pts.frustumCulled = false;
  beltGroup.add(pts);
}

function updateLocals(jd) {
  const tMyr = A.yearsSinceJ2000(jd) / 1e6;
  const s = A.galToRender(A.sunGalactocentricPc(tMyr));
  sun.local = [s[0] * KM_PC, s[1] * KM_PC, s[2] * KM_PC];
  const pjd = A.wrapPlanetJD(jd);
  const d = pjd - J2000;
  for (const n of bodies) {
    const b = n.body;
    if (n.kind === "planet" || n.kind === "dwarf") {
      const e =
        n.kind === "planet" ? A.planetEcl(b, pjd) : A.smallBodyEcl(b, pjd);
      const r = A.eclToRender(e);
      n.local = [r[0] * KM_AU, r[1] * KM_AU, r[2] * KM_AU];
    } else n.local = moonLocal(b, n.axes, d);
    if (b.W0 !== undefined) n.mesh.rotation.y = (b.W0 + b.Wd * d) * DEG;
    else if (b.T) n.mesh.rotation.y = TAU * (d / b.T);
  }
  for (const n of small) {
    const e = A.cometEcl(n.body, pjd);
    const r = A.eclToRender(e);
    n.local = [r[0] * KM_AU, r[1] * KM_AU, r[2] * KM_AU];
    n.rAU = Math.hypot(...r);
    n.sig = n.reach * n.rAU * KM_AU;
    if (n.tail) {
      const s = A.eclToRender(A.cometEcl(n.body, pjd + 0.01));
      n.away = (n.away || new THREE.Vector3()).set(...r).normalize();
      n.lag = (n.lag || new THREE.Vector3()).set(
        r[0] - s[0],
        r[1] - s[1],
        r[2] - s[2],
      );
      n.lag.addScaledVector(n.away, -n.lag.dot(n.away)).normalize();
    }
    if (n.rock)
      n.rock.userData.spin.rotation.y = (TAU * d * 24) / (n.body.rotH || 24);
  }
  for (const n of holes) {
    const { orbit, mass, mateMass } = n.hole;
    if (!orbit) continue;
    const r = mateAt(orbit, n.sky, pjd),
      k = mass / (mass + mateMass);
    n.local = r.map((x) => -x);
    n.mate.local = n.mate.home.map((x, i) => x + k * r[i]);
  }
  sunMesh.rotation.y = (SUN.W0 + SUN.Wd * d) * DEG;
  beltGroup.quaternion.setFromAxisAngle(eclPole, 0.222 * DEG * d);
  for (const m of galaxy.mats) m.uniforms.uTimeMyr.value = tMyr;
  for (const a of armLabels) {
    const ang = a.ang - galaxy.omegaArms * tMyr;
    a.obj.position.set(a.R * Math.cos(ang), 0, -a.R * Math.sin(ang));
  }
}

let focus = sun;
function updateRel() {
  const offF = new Map();
  let acc = [0, 0, 0];
  for (let a = focus; a; a = a.parent) {
    offF.set(a, acc);
    acc = [acc[0] + a.local[0], acc[1] + a.local[1], acc[2] + a.local[2]];
  }
  for (const n of nodes) {
    const f = offF.get(n);
    if (f) n.rel.set(-f[0], -f[1], -f[2]);
    else
      n.rel
        .copy(n.parent.rel)
        .add(_tmp.set(n.local[0], n.local[1], n.local[2]));
    n.obj.position.copy(n.rel);
  }
}

const _tmp = new THREE.Vector3();
const _tmp2 = new THREE.Vector3();
const _tmp3 = new THREE.Vector3();
let pxPerRad = 1;
let projPx = 1;
function setProj(proj) {
  for (const m of galaxy.mats) m.uniforms.uProj.value = proj;
  if (webData) webData.uniforms.uProj.value = proj;
  local.mat.uniforms.uProj.value = proj;
}
function updateProj() {
  const h = renderer.getDrawingBufferSize(new THREE.Vector2()).y;
  projPx = h / (2 * Math.tan((camera.fov * DEG) / 2));
  setProj(projPx);
  pxPerRad = innerHeight / (2 * Math.tan((camera.fov * DEG) / 2));
}

function apparentPx(sizeKm, n) {
  const d = Math.max(_tmp.copy(n.rel).sub(camera.position).length(), 1e-6);
  return (sizeKm / d) * pxPerRad;
}

const _fwd = new THREE.Vector3();
const apparentAt = (n) =>
  Math.max(_tmp.copy(n.rel).sub(camera.position).length(), 1e-6);

const LABEL_FONT = { moon: 9, dwarf: 10, star: 10, rock: 10, gx: 12 };
const ruler = document.createElement("canvas").getContext("2d");
function labelBox(n) {
  const text = n.label.element.textContent;
  if (n.boxText === text) return n.box;
  const cls = n.label.element.classList;
  const px =
    Object.entries(LABEL_FONT).find(([k]) => cls.contains(k))?.[1] || 11;
  ruler.font = `600 ${px}px -apple-system, "PingFang TC", sans-serif`;
  n.boxText = text;
  return (n.box = [ruler.measureText(text).width, px * 1.3]);
}
const placed = [];
function placeLabels(show) {
  const w = innerWidth,
    h = innerHeight;
  const list = [];
  for (const n of nodes) {
    n.front = _tmp.copy(n.rel).sub(camera.position).dot(_fwd) > 0;
    if (!n.obj.visible || !n.front) {
      n.pick = false;
      if (n.label) n.label.visible = false;
      continue;
    }
    _tmp.copy(n.rel).project(camera);
    n.sx = ((_tmp.x + 1) / 2) * w;
    n.sy = ((1 - _tmp.y) / 2) * h;
    if (!n.label) continue;
    n.up = n.label.visible;
    n.label.visible = false;
    if (show && n.seen) list.push(n);
  }
  const rank = (n) =>
    n === hover
      ? -2
      : n === focus
        ? -1
        : (n.pin ? 0 : n.rank) +
          (n.star ? Math.min(4, (n.star.mag + 1.5) / 2) : 0) -
          (n.up ? 0.6 : 0);
  for (const n of list) n.order = rank(n);
  const discAt = apparentAt(focus),
    disc = focus.front ? (focus.vis / discAt) * pxPerRad : 0;
  list.sort((a, b) => a.order - b.order);
  placed.length = 0;
  for (const n of list) {
    const [bw, bh] = labelBox(n);
    const off = (n.vis / apparentAt(n)) * pxPerRad + 6;
    const x0 = n.sx - bw / 2,
      y0 = n.sy + off;
    if (off > h * 0.45 || x0 > w || x0 + bw < 0 || y0 > h || y0 + bh < 0)
      continue;
    const box = [x0 - 3, y0 - 1, x0 + bw + 3, y0 + bh + 1];
    if (
      n !== focus &&
      disc > 30 &&
      apparentAt(n) > discAt &&
      Math.hypot(
        Math.max(box[0] - focus.sx, focus.sx - box[2], 0),
        Math.max(box[1] - focus.sy, focus.sy - box[3], 0),
      ) < disc
    )
      continue;
    if (
      n !== hover &&
      placed.some(
        (q) => box[0] < q[2] && box[2] > q[0] && box[1] < q[3] && box[3] > q[1],
      )
    )
      continue;
    placed.push(box);
    n.label.visible = true;
    n.label.center.y = -off / bh;
    n.label.element.classList.toggle("on", n === hover);
    n.label.element.classList.toggle("pin", !!n.pin);
  }
}

function pickAt(x, y, reach) {
  let best = null,
    score = 1;
  for (const n of nodes) {
    if (!n.pick) continue;
    const r = (n.radius / apparentAt(n)) * pxPerRad;
    const d = Math.hypot(n.sx - x, n.sy - y);
    const s = r > reach ? (d < r ? 0.9 : 1) : d / reach;
    if (s < score) {
      score = s;
      best = n;
    }
  }
  return best;
}
let hover = null;
function setHover(n) {
  if (n === hover) return;
  hover = n;
  if (n && !n.remnant) dress(n);
  appEl.classList.toggle("point", !!n);
  wake();
}

function updateVisibility(jd) {
  const uAge = A.universeAgeGyr(jd);
  const ssOn = uAge >= 9.2,
    mwOn = uAge >= 0.4,
    webOn = uAge >= 0.3;
  const L = state.layers;
  const showLbl = L.labels;
  const camGC = _tmp2.copy(gc.rel).sub(camera.position).length();
  const camD = camera.position.length();
  const occR =
    focus && focus.radius < camD ? Math.asin(focus.radius / camD) : 0;
  const toFocus = _tmp3.copy(camera.position).negate().normalize();
  const occluded = (n) => {
    if (n === focus || !occR) return false;
    const v = _tmp.copy(n.rel).sub(camera.position);
    const d = v.length();
    return d > camD && v.angleTo(toFocus) < occR;
  };
  const skyView = camD < SKY_VIEW_KM && !focus.stream;
  camera.getWorldDirection(_fwd);
  for (const n of nodes) {
    let on = n.solar ? ssOn : true;
    if (n.moon && !L.moons) on = false;
    n.obj.visible = on;
    n.seen = n.pick = false;
    if (!on) {
      if (n.label) n.label.visible = false;
      continue;
    }
    const cam = apparentAt(n);
    const near = n === focus || n === hover;
    const tiny = (n.radius / cam) * pxPerRad < 3;
    const hid = occluded(n);
    if (n.star) {
      const m = apparentMag(n.star.absMag, cam);
      n.seen = m < LABEL_MAG;
      n.pick = !hid && m < EYE_MAG;
    } else if (n.reach || n.shower)
      n.seen = !skyView && (n.sig / cam) * pxPerRad > LABEL_PX;
    else n.seen = (n.sig / cam) * pxPerRad > LABEL_PX;
    n.seen = near || ((n.seen || n.pin) && !hid);
    n.pick ||= n.seen;
    if (n.marker) n.marker.visible = n.seen && tiny;
    if (n.mesh) n.mesh.visible = !tiny || n === focus;
    if (n.orbit) {
      const op = apparentPx(n.orbit.userData.a, n.parent);
      n.orbit.visible =
        L.orbits && op > 12 && !(n.hole && cam < 0.05 * n.orbit.userData.a);
    }
    if (n.rock) n.rock.visible = !tiny;
    if (n.hole?.discKm)
      n.vis = Math.max(6.5 * n.radius, Math.min(n.hole.discKm, 0.03 * cam));
    if (n.path) n.path.visible = near && L.orbits && cam > 2e5;
    if (n.stream) n.stream.visible = near;
    if (n.tail) n.tail.update(n.rAU, n.away, n.lag, cam);
  }
  closeup.update((n) => apparentPx(n.radius, n));
  placeLabels(showLbl);
  const sunFar = (state.sunFar = apparentPx(200 * KM_AU, sun) < 60);
  setText(
    sun.label.element,
    sunFar ? I18N[state.lang].solarSystem : I18N[state.lang].sun,
  );
  const sunPx = apparentPx(SUN.radiusKm, sun);
  sunMesh.visible = sunPx > 1.5;
  sunGlow.material.opacity = 1 - 0.5 * THREE.MathUtils.smoothstep(sunPx, 4, 60);
  beltGroup.visible = L.belt && ssOn && apparentPx(3 * KM_AU, sun) > 30;
  const camSun = _tmp2.copy(sun.rel).sub(camera.position).length();
  const inside = THREE.MathUtils.smoothstep(camSun, 0.2 * KM_KPC, 2 * KM_KPC);
  const lgPc = Math.log10(camGC / KM_PC);
  const core =
    0.04 * THREE.MathUtils.smoothstep(lgPc, -1, 1.8) +
    0.96 * THREE.MathUtils.smoothstep(lgPc, 2.6, 3.9) ** 2.5;
  galaxyGroup.visible = mwOn && L.galaxy && (inside * core > 0.0005 || !warm);
  const veil = focus.remnant
    ? Math.max(
        0.06,
        THREE.MathUtils.smoothstep(
          camera.position.length(),
          5 * focus.view,
          90 * focus.view,
        ),
      )
    : 1;
  for (const m of galaxy.mats) m.uniforms.uAlpha.value = inside * veil * core;
  const yrs = Math.abs(A.yearsSinceJ2000(jd));
  const nowness = 1 - THREE.MathUtils.smoothstep(yrs, 1e6, 5e6);
  gaia.mat.uniforms.uAlpha.value =
    (1 - THREE.MathUtils.smoothstep(camSun, 30 * KM_PC, 600 * KM_PC)) * nowness;
  gaia.mesh.visible = gaia.mat.uniforms.uAlpha.value > 0.001;
  stars.mat.uniforms.uAlpha.value = nowness;
  stars.pts.visible = ssOn && nowness > 0.001;
  local.mat.uniforms.uAlpha.value = mwOn ? core : 0;
  for (const b of billboards) b.quaternion.copy(camera.quaternion);
  const camDist = camera.position.length();
  for (const n of holes) {
    if (!n.swarm) continue;
    const d = apparentAt(n),
      r = n.hole.swarm.coreKm;
    const a = 1 - THREE.MathUtils.smoothstep(Math.log10(d / r), -0.5, 1.6);
    n.swarm.material.uniforms.uAlpha.value = a;
    n.swarm.visible = a > 0.001;
    n.host?.update(d);
  }
  for (const m of local.majors)
    if (m.mesh) {
      m.mesh.visible =
        _tmp.copy(byId[m.id].rel).sub(camera.position).length() < camDist * 1e6;
      m.mesh.material.opacity = veil;
    }
  if (cmb) {
    cmb.mesh.visible = camDist > KM_MPC && state.exposure === "long";
    const rIn = camGC / (A.R_OBS_MPC * KM_MPC * A.scaleFactor(jd));
    cmb.mat.uniforms.uAlpha.value = CMB_OUT * Math.min(1, rIn * rIn);
  }
  const armsOn = showLbl && camGC > 18 * KM_KPC && camGC < 400 * KM_KPC;
  for (const a of armLabels) a.obj.visible = armsOn;
  const lgOn = L.cosmos && camGC > 80 * KM_KPC && camGC < 60 * KM_MPC;
  arrow.visible = lgOn;
  motionLabel.visible = lgOn && showLbl;
  const farU = camGC > 1.5 * KM_MPC;
  webGroup.visible = L.web && webOn && farU;
  lgLabel.visible = showLbl && farU && webGroup.visible;
  uniLabel.visible = showLbl && camGC > 2000 * KM_MPC && webGroup.visible;
  for (const l of epochLabels) l.visible = uniLabel.visible;
  for (const l of webData ? webData.labels : [])
    l.obj.visible =
      showLbl &&
      webGroup.visible &&
      camGC > 8 * KM_MPC &&
      camGC < l.dMpc * KM_MPC * 40;
  const a = A.scaleFactor(jd);
  webGroup.scale.setScalar(a);
  if (webGroup.visible && webData) {
    const visR = WEB_VIS * camDist;
    webData.uniforms.uVisR.value = visR;
    webData.uniforms.uGain.value = webData.gainFor(
      visR,
      logInterp(
        camDist / KM_MPC,
        state.exposure === "long" ? WEB_BRIGHTNESS : WEB_BRIGHTNESS_EYE,
      ),
    );
    webData.uniforms.uEye.value = state.exposure === "long" ? 0 : 1;
    webData.proc.update(camera, webGroup, projPx, LIGHTCONE.growth(a), visR);
  }
}

let tween = null;
const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
function setFocusNode(n) {
  camera.position.sub(n.rel);
  controls.target.sub(n.rel);
  focus = n;
  controls.minDistance = n.radius * (n.hole ? 2.5 : 1.1);
  dress(n);
  closeup.attach(n.mate || n);
  lens.attach(n.hole ? n : n.partner || null);
  if (n.partner) dress(n.partner);
}
function holeDir(n) {
  if (!n.mate) return n.away().negate();
  const star = n.mate.rel.clone().sub(n.rel).normalize();
  if (n.hole.gas === "none") return star.negate();
  const up = n.axis.clone().multiplyScalar(n.axis.y < 0 ? -1 : 1);
  return star
    .clone()
    .negate()
    .addScaledVector(up, 0.24)
    .addScaledVector(up.cross(star), 0.42);
}
function approachDir(n) {
  if (n.hole) return holeDir(n);
  if (n.viewDir || !n.solar || n === sun) return null;
  const from = camera.position.clone().sub(n.rel).normalize();
  const lit = _tmp.copy(sun.rel).sub(n.rel).normalize();
  const off = from.angleTo(lit) - 0.95;
  if (off <= 0) return null;
  const axis = from.clone().cross(lit).normalize();
  return from.applyAxisAngle(axis, off);
}
const viewOf = (n) =>
  (n === sun ? 5.5 * n.radius : n.view) *
  (!sheet.matches ? 1 : n.hole?.gas === "none" ? 3.2 : 1.25);
function visit(n, group) {
  if (state.follow) setFollow(false);
  const d = camera.position.length(),
    dist = viewOf(n);
  const there = n === focus && !tween && d > dist * 0.4 && d < dist * 3;
  if (!there) guide.depart();
  guide.show(n.id, group);
  if (there) return;
  const { orbit } = (n.partner || n).hole || {};
  if (orbit) setSpeed(Math.min(state.speed, (orbit.P * 86400) / 90));
  else if (n.hole) setSpeed(Math.min(state.speed, 2629800));
  flyTo(n, approachDir(n), dist);
}
function flyTo(n, dir, dist) {
  const prevTarget = controls.target.clone().sub(n.rel);
  setFocusNode(n);
  const from = camera.position.clone();
  const fromDir = from.clone().normalize();
  const toDir = (dir || n.viewDir || fromDir).clone().normalize();
  tween = {
    t: 0,
    dur: calm.matches ? 0.001 : 2.6,
    fromDir: fromDir,
    q: new THREE.Quaternion().setFromUnitVectors(fromDir, toDir),
    d0: Math.log(from.length()),
    d1: Math.log(Math.max(dist || viewOf(n), controls.minDistance * 1.5)),
    target0: prevTarget,
  };
  controls.enabled = false;
  markView(null);
}
function markView(v) {
  document
    .querySelectorAll("#viewSeg button")
    .forEach((b) => b.classList.toggle("active", b.dataset.view === v));
}

const VIEWS = {
  solar: () => [
    sun,
    eclPole
      .clone()
      .multiplyScalar(0.55)
      .add(v3(A.eclToRender([0, -1, 0]))),
    60 * KM_AU,
    2629800,
  ],
  galaxy: () => [
    gc,
    new THREE.Vector3(0.25, 0.75, 0.6),
    36 * KM_KPC,
    1e7 * 31557600,
  ],
  universe: () => [
    gc,
    new THREE.Vector3(0.2, 0.45, 0.85),
    40000 * KM_MPC,
    1e8 * 31557600,
  ],
};
const GAL_UP = new THREE.Vector3(0, 1, 0);
let sunAngPrev = null;
function setExposure(x) {
  state.exposure = x;
  for (const b of $("expSeg").querySelectorAll("button")) {
    const on = b.dataset.exp === x;
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", String(on));
  }
}
function setFollow(on) {
  state.follow = on;
  $("followBtn").setAttribute("aria-pressed", String(on));
  if (!on) return;
  guide.close();
  const out = v3(sun.local).setY(0).normalize();
  flyTo(
    sun,
    out.multiplyScalar(0.75).add(GAL_UP.clone().multiplyScalar(0.55)),
    4.5 * KM_KPC,
  );
  setSpeed(1e7 * 31557600);
  setPlaying(true);
}
function followSun() {
  const ang = Math.atan2(-sun.local[2], sun.local[0]);
  if (state.follow && focus !== sun) setFollow(false);
  if (state.follow && !tween && sunAngPrev !== null) {
    let d = ang - sunAngPrev;
    d -= TAU * Math.round(d / TAU);
    camera.position.applyAxisAngle(GAL_UP, d);
  }
  sunAngPrev = ang;
}
function setView(v) {
  if (state.follow) setFollow(false);
  guide.close();
  state.view = v;
  const [n, dir, dist, speed] = VIEWS[v]();
  setSpeed(speed);
  flyTo(n, dir, dist);
  markView(v);
}

function setSpeed(x) {
  state.speed = x;
  $("speed").value = speedToSlider(x);
  $("speedRead").textContent = fmtSpeed(x);
}
const MIN_EXP = Math.log10(3600);
const MAX_EXP = Math.log10(315576e11);
const sliderToSpeed = (v) =>
  Math.pow(10, MIN_EXP + (v / 1e3) * (MAX_EXP - MIN_EXP));
const speedToSlider = (s) =>
  Math.round(((Math.log10(s) - MIN_EXP) / (MAX_EXP - MIN_EXP)) * 1e3);
const T_SPAN_YR = 138e8;
const T_B = Math.log(T_SPAN_YR + 1);
const sliderToYears = (v) => {
  const u = v * 2 - 1;
  return Math.sign(u) * (Math.exp(T_B * Math.abs(u)) - 1);
};
const yearsToSlider = (yr) => {
  const u = Math.sign(yr) * Math.min(1, Math.log(Math.abs(yr) + 1) / T_B);
  return (u + 1) / 2;
};
function fmtSpeed(s) {
  const T = I18N[state.lang];
  const yr = s / 31557600;
  if (yr >= 1e9) return (yr / 1e9).toFixed(2) + " " + T.u_gyr;
  if (yr >= 1e6) {
    const m = yr / 1e6;
    return (m < 100 ? m.toFixed(1) : Math.round(m)) + " " + T.u_myr;
  }
  if (yr >= 1) return (yr < 10 ? yr.toFixed(2) : Math.round(yr)) + " " + T.u_yr;
  const day = s / 86400;
  if (day >= 1) return day.toFixed(1) + " " + T.u_day;
  return (s / 3600).toFixed(1) + " " + T.u_hr;
}
function fmtDate(jd) {
  const yrs = A.yearsSinceJ2000(jd),
    a = Math.abs(yrs),
    sgn = yrs >= 0 ? "+" : "";
  if (a > 4e3) {
    if (a >= 1e8) return `J2000 ${sgn}${(yrs / 1e9).toFixed(3)} Gyr`;
    if (a >= 1e5) return `J2000 ${sgn}${(yrs / 1e6).toFixed(2)} Myr`;
    return `J2000 ${sgn}${Math.round(yrs)} ${I18N[state.lang].d_yr}`;
  }
  return A.jdToDate(jd).toISOString().slice(0, 16).replace("T", " ") + " UTC";
}
function fmtDist(km) {
  const T = I18N[state.lang];
  const n = (x) => Number(x.toPrecision(3)).toLocaleString("en-US");
  if (km < 1e6) return Math.round(km).toLocaleString("en-US") + " km";
  if (km < 0.05 * KM_PC) return n(km / KM_AU) + " AU";
  if (km < 1e3 * KM_PC) return n(km / A.KM_LY) + " " + T.ly;
  if (km < 1e3 * KM_KPC) return n(km / KM_KPC) + " kpc";
  if (km < 1e3 * KM_MPC) return n(km / KM_MPC) + " Mpc";
  return n(km / KM_MPC / 1e3) + " Gpc";
}

let scrubbing = false;
let last = performance.now();
let awakeUntil = 0;
let warm = false;
const wake = () => (awakeUntil = performance.now() + 500);
for (const type of [
  "click",
  "input",
  "change",
  "keydown",
  "resize",
  "visibilitychange",
  "webglcontextrestored",
])
  addEventListener(type, wake, true);
controls.addEventListener("change", wake);
THREE.DefaultLoadingManager.onProgress = wake;
const sheet = matchMedia("(max-width: 900px) and (min-height: 501px)");
const calm = matchMedia("(prefers-reduced-motion: reduce)");
function liftSubject(dt) {
  const want = guide.isOpen && sheet.matches ? (guide.height - 56) / 2 : 0;
  const k = calm.matches ? 1 : 1 - Math.exp(-9 * dt);
  state.shift += (want - state.shift) * k;
  if (Math.abs(want - state.shift) > 0.5) wake();
  else state.shift = want;
  if (state.shift)
    camera.setViewOffset(
      innerWidth,
      innerHeight,
      0,
      state.shift,
      innerWidth,
      innerHeight,
    );
  else if (camera.view?.enabled) camera.clearViewOffset();
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(Math.max((now - last) / 1e3, 0), 0.1);
  last = now;
  if (!state.playing && !tween && now > awakeUntil) return;
  if (state.playing && !scrubbing) state.simJD += (state.speed * dt) / 86400;
  updateLocals(state.simJD);
  updateRel();
  followSun();
  if (tween) {
    tween.t += dt / tween.dur;
    const k = ease(Math.min(1, tween.t));
    const q = new THREE.Quaternion().slerp(tween.q, k);
    const dist = Math.exp(tween.d0 + (tween.d1 - tween.d0) * k);
    camera.position.copy(tween.fromDir).applyQuaternion(q).multiplyScalar(dist);
    controls.target.copy(tween.target0).multiplyScalar(1 - k);
    camera.lookAt(controls.target);
    if (tween.t >= 1) {
      tween = null;
      controls.target.set(0, 0, 0);
      controls.enabled = true;
      guide.arrive();
      wake();
    }
  } else controls.update();
  liftSubject(dt);
  camera.updateMatrixWorld();
  for (const n of nodes) {
    if (!n.lit || !n.lit.length) continue;
    _tmp.copy(sun.rel).sub(n.rel).normalize();
    _tmp.transformDirection(camera.matrixWorldInverse);
    for (const u of n.lit) u.copy(_tmp);
  }
  const camDist = camera.position.length();
  camera.near = Math.max(1e-3, Math.min(camDist * 1e-3, focus.radius * 0.5));
  camera.updateProjectionMatrix();
  camera.projectionMatrix.multiplyScalar(1 / camDist);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  gaia.mat.uniforms.uUnscale.value = camDist;
  updateVisibility(state.simJD);
  if (state.playing && !calm.matches) state.gas += dt;
  updateLens(camDist);
  updateTrails(state.simJD, camDist);
  if (galaxyGroup.visible) galaxy.setCamera(camera);
  composer.render();
  labelR.render(scene, camera);
  if (!scrubbing)
    $("timeSlider").value = yearsToSlider(A.yearsSinceJ2000(state.simJD)) * 1e5;
  updateReadouts(camDist);
  warm = true;
}

function updateLens(camDist) {
  const n = lens.host;
  if (!n) return;
  const D = apparentAt(n) / n.radius;
  const ring = Math.sqrt(2 / D) * pxPerRad,
    disc = n.hole.discKm ? (n.hole.discKm / apparentAt(n)) * pxPerRad : 0;
  lens.pass.enabled = n.obj.visible && (ring > 0.7 || disc > 1);
  if (!lens.pass.enabled) return;
  const back = THREE.MathUtils.smoothstep(Math.log10(D), 3, 5.5);
  const look =
    n.mate &&
    closeup.expose(n.hole.discKm ? 0.22 + 0.78 * back : 1, 0.12 + 0.88 * back);
  lens.aim(
    camera,
    state.gas * 0.16,
    look && { ...look, rel: n.mate.rel, radius: n.mate.radius },
  );
  if (galaxyGroup.visible) galaxy.setCamera(camera);
  const age = Math.round(A.yearsSinceJ2000(state.simJD) / 2000);
  if (ring < 6) return;
  const size = Math.max(innerWidth, innerHeight) > 900 ? 1024 : 512;
  const busy = lens.capture(
    renderer,
    scene,
    [n.id, age, state.exposure, state.layers.galaxy].join(),
    1 / camDist,
    size,
    (draw) => {
      const off = [n.marker, n.orbit, ...closeup.parts].filter(
        (o) => o?.visible,
      );
      const dot = stars.mat.uniforms.uPixel,
        px = dot.value;
      for (const o of off) o.visible = false;
      dot.value = size / 1280;
      setProj(size / 2);
      draw();
      for (const o of off) o.visible = true;
      dot.value = px;
      setProj(projPx);
    },
  );
  if (busy) wake();
}

const $ = (id) => document.getElementById(id);
const ICON_PLAY =
  '<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2.5 1l7 4-7 4z" fill="currentColor"/></svg>';
const ICON_PAUSE =
  '<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 1h2v8H2zM6 1h2v8H6z" fill="currentColor"/></svg>';
const setText = (el, t) => {
  if (el.textContent !== t) el.textContent = t;
};

const PROV_BANDS = [
  [KM_PC, "fit"],
  [600 * KM_PC, "obs"],
  [150 * KM_KPC, "fit"],
  [5 * KM_MPC, "obs"],
  [R_REAL_MPC * KM_MPC, "obs"],
  [4000 * KM_MPC, "ill"],
  [Infinity, "obs"],
];
const LADDER_MARKS = [
  6371,
  384400,
  KM_AU,
  30.07 * KM_AU,
  A.KM_LY,
  8.178 * KM_KPC,
  765 * KM_KPC,
  16.5 * KM_MPC,
  A.R_OBS_MPC * KM_MPC,
];
const L_MIN = 3,
  L_MAX = Math.log10(A.R_OBS_MPC * KM_MPC) + 0.3;
const ladderPos = (km) =>
  Math.min(1, Math.max(0, (Math.log10(km) - L_MIN) / (L_MAX - L_MIN)));
function buildLadder() {
  const track = $("ladderTrack");
  track.textContent = "";
  let lo = 0;
  for (const [hi, kind] of PROV_BANDS) {
    const b0 = ladderPos(lo);
    const b1 = ladderPos(hi);
    const seg = document.createElement("div");
    seg.className = "band " + kind;
    seg.style.bottom = b0 * 100 + "%";
    seg.style.height = (b1 - b0) * 100 + "%";
    track.appendChild(seg);
    lo = hi;
  }
  LADDER_MARKS.forEach((km, i) => {
    const t = document.createElement("div");
    t.className = "tick";
    t.style.bottom = ladderPos(km) * 100 + "%";
    t.dataset.i = i;
    t.textContent = I18N[state.lang].ladder[i];
    track.appendChild(t);
  });
}
const SOLID_KINDS = [
  "sun",
  "planet",
  "dwarf",
  "moon",
  "star",
  "comet",
  "interstellar",
  "asteroid",
  "tno",
];
let factsAt = 0;
const factsOf = (n) =>
  bodyFacts(n, {
    F: I18N[state.lang].f,
    lang: state.lang,
    dSunKm: _tmp.copy(n.rel).sub(sun.rel).length(),
    fmtDist: fmtDist,
    parentName: (n.shower ? byId["b:" + n.shower.parent] : n.parent)?.[
      state.lang
    ],
    vGalKms: state.vGalKms || 0,
    jd: state.simJD,
  }).rows;

function showTail(n) {
  const el = n.body,
    r = Math.max(el.q * 1.02, 0.6);
  let after = 0;
  while (after < 400 && Math.hypot(...A.cometEcl(el, el.tp + after)) < r)
    after += 0.25;
  state.simJD = perihelionNear(el, state.simJD) + after;
  setSpeed(Math.min(state.speed, 43200));
  settle();
  const up = n.away.clone().cross(n.lag).normalize();
  if (up.dot(eclPole) < 0) up.negate();
  if (n !== focus) guide.depart();
  flyTo(
    n,
    up.addScaledVector(n.away, 0.35),
    n.tail.lengthAt(n.rAU) * (innerWidth < innerHeight ? 2.2 : 1.5),
  );
}
function showOrbit(n) {
  settle();
  const { q, e } = n.body;
  const reach =
    e < 1 ? Math.min((q * (1 + e)) / (1 - e), 3 * n.rAU + 2) : n.rAU;
  flyTo(
    n,
    eclPole.clone().add(v3(A.eclToRender([0, -0.5, 0]))),
    1.7 * (reach + n.rAU) * KM_AU,
  );
}
function showCrossing(n) {
  const [m, d] = n.shower.peak;
  let y = A.jdToDate(A.wrapPlanetJD(state.simJD)).getUTCFullYear();
  let jd = A.dateToJD(new Date(Date.UTC(y, m - 1, d, 12)));
  if (jd < state.simJD - 2)
    jd = A.dateToJD(new Date(Date.UTC(++y, m - 1, d, 12)));
  state.simJD = jd - 5;
  setSpeed(86400);
  setPlaying(true);
  flyTo(n, null, n.view * 0.7);
}
function holeViews(n, g) {
  if (n === gc)
    return [[g.milkyWay, () => flyTo(n, VIEWS.galaxy()[1], 45 * KM_KPC)]];
  if (n.mate) {
    const side = new THREE.Vector3().crossVectors(n.axis, GAL_UP).normalize();
    const dir = n.axis.clone().multiplyScalar(n.axis.y < 0 ? -0.6 : 0.6);
    return [
      [g.pair, () => flyTo(n, dir.add(side), 3.6 * n.hole.orbit.a * KM_AU)],
    ];
  }
  const jet = axisOf(n).clone().negate();
  const across = new THREE.Vector3().crossVectors(jet, GAL_UP).normalize();
  return [
    [g.jet, () => flyTo(n, across.addScaledVector(jet, 0.35), 2.5 * JET_KM)],
    [g.hostGalaxy, () => flyTo(n, null, 150 * KM_KPC)],
  ];
}
function settle() {
  updateLocals(state.simJD);
  updateRel();
}
const guideEnv = () => {
  const T = I18N[state.lang];
  return {
    T: T.g,
    F: T.f,
    lang: state.lang,
    focus,
    facts: factsOf,
    actions(n) {
      const near = [T.g.near, () => flyTo(n, approachDir(n))];
      if (n.shower) return [[T.g.cross, () => showCrossing(n)]];
      if (n.hole) return [near, ...holeViews(n, T.g)];
      if (!n.reach) return [];
      return [
        near,
        ...(n.tail && n.body.q < 3 ? [[T.g.tail, () => showTail(n)]] : []),
        [T.g.orbit, () => showOrbit(n)],
      ];
    },
    links(n) {
      const out = [];
      const moons = bodies.filter((m) => m.parent === n).map((m) => m.id);
      const streams = SHOWERS.filter((s) => "b:" + s.parent === n.id);
      if (moons.length) out.push([n === sun ? T.g.planets : T.g.moons, moons]);
      if (n.moon) out.push([T.g.host, [n.parent.id]]);
      if (streams.length)
        out.push([T.g.brings, streams.map((s) => "s:" + s.en)]);
      if (n.shower) out.push([T.g.source, ["b:" + n.shower.parent]]);
      if (n.mate) out.push([T.g.mate, [n.mate.id]]);
      if (n.partner) out.push([T.g.partner, [n.partner.id]]);
      return out;
    },
  };
};
const UNPINNED = new Set(["planets", "deep"]);
function pinGroup(id, ids) {
  for (const n of nodes) n.pin = false;
  if (id && !UNPINNED.has(id)) for (const x of ids) byId[x].pin = true;
  wake();
}
function fmtSpan(yr) {
  const a = Math.abs(yr),
    T = I18N[state.lang];
  if (a >= 1e9) return (a / 1e9).toFixed(2) + " Gyr";
  if (a >= 1e6) return (a / 1e6).toFixed(1) + " Myr";
  return Math.round(a).toLocaleString() + " " + T.d_yr;
}
function updateReadouts(camDist) {
  const T = I18N[state.lang];
  setText($("timeRead"), fmtDate(state.simJD));
  setText(
    $("ageRead"),
    T.uAge +
      " " +
      Math.max(0, A.universeAgeGyr(state.simJD)).toFixed(2) +
      " Gyr",
  );
  setText($("focusRead"), focus.label ? focus.label.element.textContent : "");
  setText($("focusType"), T.f.types[focus.kind] || "");
  const now = performance.now();
  if (now - factsAt > 500) {
    factsAt = now;
    guide.refresh();
  }
  const solid = SOLID_KINDS.includes(focus.kind);
  setText(
    $("distRead"),
    fmtDist(Math.max(0, camDist - (solid ? focus.radius : 0))) +
      " " +
      (solid ? T.fromSurface : T.fromCenter),
  );
  const scale = Math.max(camDist, _tmp.copy(focus.rel).sub(sun.rel).length());
  const bi = PROV_BANDS.findIndex(([hi]) => scale < hi);
  const close =
    camDist < 60 * focus.vis &&
    (focus.star
      ? "star"
      : focus.reach
        ? "small"
        : focus.remnant
          ? "remnant"
          : focus.hole
            ? "hole"
            : null);
  const near = close || (focus.shower && camDist < 2 * KM_AU && "shower");
  const kind = near ? (near === "remnant" ? "obs" : "ill") : PROV_BANDS[bi][1];
  const prov = $("prov");
  prov.dataset.kind = kind;
  setText(
    prov.lastChild,
    T.prov[kind] + " · " + (near ? T.provNear[near] : T.provBand[bi]),
  );
  $("cardBtn").hidden = guide.cardId === focus.id;
  const yr = (state.simJD - A.dateToJD(new Date())) / 365.25;
  const pt = $("provTime");
  pt.classList.toggle("hidden", Math.abs(yr) < 300);
  if (Math.abs(yr) >= 300) setText(pt.lastChild, T.provTime(fmtSpan(yr)));
  $("ladderMark").style.bottom = ladderPos(camDist) * 100 + "%";
  $("ladderMark").dataset.kind = kind;
}
function applyLayers() {
  labelR.domElement.style.display = state.layers.labels ? "" : "none";
}
function setSpeedFromSlider() {
  state.speed = sliderToSpeed(+$("speed").value);
  $("speedRead").textContent = fmtSpeed(state.speed);
}
function setPlaying(p) {
  state.playing = p;
  $("playBtn").innerHTML =
    (p ? ICON_PAUSE : ICON_PLAY) +
    (p ? I18N[state.lang].pause : I18N[state.lang].play);
}
function applyLang(lang) {
  state.lang = lang;
  const T = I18N[lang];
  document.documentElement.lang = lang === "zh" ? "zh-Hant" : "en";
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    el.textContent = T[el.dataset.i18n];
  });
  $("sponsor").querySelector("a").href = T.sponsorUrl;
  document.querySelectorAll("#presets button").forEach((b, i) => {
    b.textContent = T.presets[i];
  });
  $("infoList").innerHTML = T.infoList
    .map((x) => "<li>" + x + "</li>")
    .join("");
  document
    .querySelectorAll("#langSeg button")
    .forEach((b) => b.classList.toggle("active", b.dataset.lang === lang));
  setPlaying(state.playing);
  $("speedRead").textContent = fmtSpeed(state.speed);
  for (const Lb of i18nLabels) Lb.el.textContent = Lb[lang];
  buildLadder();
  setText($("guideOpen").querySelector("span"), T.g.open);
  setText($("cardBtn"), T.g.card);
  const credits = $("photoCredits");
  setText(credits.querySelector("summary"), T.g.photoCredits);
  credits.querySelector("ul").replaceChildren(...photoCredits(T.g));
  guide.relang();
}
function collapse(c) {
  $("panel").classList.toggle("collapsed", c);
  $("collapseBtn").setAttribute("aria-expanded", String(!c));
}
function closeInfo() {
  if ($("info").classList.contains("hidden")) return;
  $("info").classList.add("hidden");
  $("infoBtn").focus();
}
function wireUI() {
  $("speed").value = speedToSlider(state.speed);
  $("speedRead").textContent = fmtSpeed(state.speed);
  $("viewSeg").addEventListener("click", (e) => {
    const v = e.target.dataset.view;
    if (v) setView(v);
  });
  $("playBtn").addEventListener("click", () => setPlaying(!state.playing));
  $("followBtn").addEventListener("click", () => setFollow(!state.follow));
  $("expSeg").addEventListener("click", (e) => {
    const x = e.target.dataset.exp;
    if (x) setExposure(x);
  });
  $("speed").addEventListener("input", setSpeedFromSlider);
  $("presets").addEventListener("click", (e) => {
    const sec = e.target.dataset.sec;
    if (!sec) return;
    setSpeed(+sec);
  });
  $("nowBtn").addEventListener("click", () => {
    state.simJD = A.dateToJD(new Date());
  });
  $("timeSlider").addEventListener("input", () => {
    state.simJD = J2000 + sliderToYears(+$("timeSlider").value / 1e5) * 365.25;
  });
  $("timeSlider").addEventListener("pointerdown", () => (scrubbing = true));
  addEventListener("pointerup", () => (scrubbing = false));
  $("langSeg").addEventListener("click", (e) => {
    const l = e.target.dataset.lang;
    if (l) applyLang(l);
  });
  const lyMap = {
    lyOrbits: "orbits",
    lyLabels: "labels",
    lyBelt: "belt",
    lyMoons: "moons",
    lyGalaxy: "galaxy",
    lyCosmos: "cosmos",
    lyWeb: "web",
    lyTrails: "trails",
  };
  for (const id in lyMap)
    $(id).addEventListener("change", (e) => {
      state.layers[lyMap[id]] = e.target.checked;
      applyLayers();
    });
  $("collapseBtn").addEventListener("click", () =>
    collapse(!$("panel").classList.contains("collapsed")),
  );
  if (matchMedia("(max-width: 640px)").matches) collapse(true);
  $("infoBtn").addEventListener("click", () => {
    const open = !$("info").classList.toggle("hidden");
    if (open) $("infoClose").focus({ preventScroll: true });
  });
  $("infoClose").addEventListener("click", closeInfo);
  $("cardBtn").addEventListener("click", () => guide.show(focus.id));
  addEventListener("keydown", (e) => {
    if ($("shotView").open) return;
    if (e.key === "Escape")
      return $("info").classList.contains("hidden")
        ? guide.close()
        : closeInfo();
    if (e.target.matches("input:not([type=range]):not([type=checkbox])"))
      return;
    if (e.key === "/") {
      e.preventDefault();
      guide.find();
    } else if (e.code === "Space") {
      if (
        e.target.matches("button, summary, a, input") &&
        e.target.matches(":focus-visible")
      )
        return;
      e.preventDefault();
      setPlaying(!state.playing);
    } else if (e.key === "[") {
      $("speed").value = Math.max(0, +$("speed").value - 25);
      setSpeedFromSlider();
    } else if (e.key === "]") {
      $("speed").value = Math.min(1e3, +$("speed").value + 25);
      setSpeedFromSlider();
    }
  });
  const canvas = renderer.domElement;
  let down = null;
  canvas.addEventListener("pointerdown", (e) => {
    down = e.isPrimary ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null;
  });
  canvas.addEventListener("pointerup", (e) => {
    const from = down;
    down = null;
    if (!from || tween || e.timeStamp - from.t > 600) return;
    if (Math.hypot(e.clientX - from.x, e.clientY - from.y) > 6) return;
    const n = pickAt(e.clientX, e.clientY, e.pointerType === "mouse" ? 18 : 28);
    if (n) visit(n);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse" || e.buttons) return;
    setHover(pickAt(e.clientX, e.clientY, 18));
  });
  canvas.addEventListener("pointerleave", () => setHover(null));
  addEventListener("resize", () => {
    renderer.setSize(innerWidth, innerHeight);
    composer.setSize(innerWidth, innerHeight);
    labelR.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    updateProj();
  });
}

const params = new URLSearchParams(location.search);
if (params.has("t")) state.simJD = A.dateToJD(new Date(params.get("t")));
if (params.has("paused")) state.playing = false;
updateProj();
addLateNodes();
sun.obj.add(local.pts);
const stars = await starsP;
sun.obj.add(stars.pts);
const closeup = starCloseup(stars);
for (const st of stars.named) {
  const n = addNode("star:" + st.en, sun, {
    zh: st.zh,
    en: st.en,
    cls: "star",
    radius: st.R * R_SUN_KM,
  });
  n.local = st.pos;
  n.kind = "star";
  n.star = st;
}
addPairs();
const guide = createGuide({
  byId,
  groups: buildGroups({
    stars: stars.named,
    small: SMALL,
    planets: PLANETS,
    moons: MOON_DATA,
    dwarfs: DWARFS,
    showers: SHOWERS,
    remnants: REMNANTS,
    holes: HOLES,
    majors: local.majors,
  }),
  env: guideEnv,
  about: () => import("./data/about.json").then((m) => m.default),
  onVisit: (id, group) => visit(byId[id], group),
  onGroup: pinGroup,
  onOpen: () => sheet.matches && collapse(true),
});
wireUI();
applyLang(state.lang);
setPlaying(state.playing);
applyLayers();
updateLocals(state.simJD);
const startFocus = byId[params.get("focus")] || null;
const startView = params.get("view") || "solar";
if (startFocus) {
  setFocusNode(startFocus);
  updateRel();
  camera.position
    .copy(startFocus.viewDir || new THREE.Vector3(0.3, 0.4, 1))
    .normalize()
    .multiplyScalar(+params.get("dist") || viewOf(startFocus));
  const lit = approachDir(startFocus);
  if (lit) camera.position.copy(lit.setLength(camera.position.length()));
  markView(null);
  if (params.has("card")) guide.show(startFocus.id);
} else {
  const [n, dir, dist, speed] = VIEWS[startView]();
  setFocusNode(n);
  updateRel();
  camera.position.copy(dir).normalize().multiplyScalar(dist);
  if (!params.has("paused")) state.speed = speed;
  $("speed").value = speedToSlider(state.speed);
  $("speedRead").textContent = fmtSpeed(state.speed);
  markView(startView);
}
controls.target.set(0, 0, 0);
controls.update();
if (params.has("follow")) setFollow(true);
if (params.get("exposure") === "long") setExposure("long");
$("loading").classList.add("hidden");
requestAnimationFrame((t) => {
  last = t;
  wake();
  frame(t);
  setTimeout(loadWeb, 300);
});
