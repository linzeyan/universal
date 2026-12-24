export const J2000 = 2451545;
export const DEG = Math.PI / 180;
export const TAU = Math.PI * 2;

export const KM_AU = 149597870.7;
export const KM_PC = 3.0856775814913673e13;
export const KM_KPC = KM_PC * 1e3;
export const KM_MPC = KM_PC * 1e6;
export const KM_LY = 9.4607304725808e12;
export const KMS_TO_PC_PER_MYR = 1.0227121650537077;

export const R0_KPC = 8.178;
export const Z_SUN_PC = 20.8;
export const V0_KMS = 233;
export const U_SUN = 11.1;
export const V_SUN = 12.24;
export const W_SUN = 7.25;
export const R_OBS_MPC = 14260;

export const dateToJD = (d) => d.getTime() / 864e5 + 2440587.5;
export const jdToDate = (jd) => new Date((jd - 2440587.5) * 864e5);
export const normDeg = (x) => (((x % 360) + 540) % 360) - 180;
export const yearsSinceJ2000 = (jd) => (jd - J2000) / 365.25;
export const universeAgeGyr = (jd) => 13.8 + yearsSinceJ2000(jd) / 1e9;

const EQ_TO_GAL = [
  [-0.0548755604162154, -0.873437090234885, -0.4838350155487132],
  [0.4941094278755837, -0.4448296299600112, 0.7469822444972189],
  [-0.8676661490190047, -0.1980763734312015, 0.4559837761750669],
];
const OBLIQUITY = 23.4392911 * DEG;

const mul = (m, v) => [
  m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
  m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
  m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
];

export const galToRender = (g) => [g[0], g[2], -g[1]];
export const eqToRender = (e) => galToRender(mul(EQ_TO_GAL, e));
export function eclToEq(v) {
  const c = Math.cos(OBLIQUITY),
    s = Math.sin(OBLIQUITY);
  return [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c];
}
export const eclToRender = (v) => eqToRender(eclToEq(v));

export function lbToRender(lDeg, bDeg, d = 1) {
  const l = lDeg * DEG,
    b = bDeg * DEG;
  return galToRender([
    d * Math.cos(b) * Math.cos(l),
    d * Math.cos(b) * Math.sin(l),
    d * Math.sin(b),
  ]);
}

export function radecToEq(raDeg, decDeg) {
  const a = raDeg * DEG,
    d = decDeg * DEG;
  return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
}

const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / l, a[1] / l, a[2] / l];
};

export function bodyFrame(raDeg, decDeg) {
  const poleEq = radecToEq(raDeg, decDeg);
  let nodeEq = cross([0, 0, 1], poleEq);
  if (Math.hypot(nodeEq[0], nodeEq[1], nodeEq[2]) < 1e-9) nodeEq = [1, 0, 0];
  nodeEq = norm(nodeEq);
  const x = eqToRender(nodeEq);
  const y = eqToRender(poleEq);
  return { x: x, y: y, z: cross(x, y) };
}

export function solveKepler(M, e) {
  let E = e < 0.8 ? M : Math.PI;
  for (let i = 0; i < 50; i++) {
    const dE = (M - (E - e * Math.sin(E))) / (1 - e * Math.cos(E));
    E += dE;
    if (Math.abs(dE) < 1e-12) break;
  }
  return E;
}

function fromPerifocal(xp, yp, I, omega, Omega) {
  const co = Math.cos(omega),
    so = Math.sin(omega);
  const cO = Math.cos(Omega),
    sO = Math.sin(Omega);
  const ci = Math.cos(I),
    si = Math.sin(I);
  return [
    (co * cO - so * sO * ci) * xp + (-so * cO - co * sO * ci) * yp,
    (co * sO + so * cO * ci) * xp + (-so * sO + co * cO * ci) * yp,
    so * si * xp + co * si * yp,
  ];
}

export function eclFromElements(a, e, I, omega, Omega, E) {
  const xp = a * (Math.cos(E) - e);
  const yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
  return fromPerifocal(xp, yp, I, omega, Omega);
}

export function planetEcl(p, jd) {
  const T = (jd - J2000) / 36525;
  const a = p.a + p.aDot * T;
  const e = p.e + p.eDot * T;
  const I = (p.I + p.IDot * T) * DEG;
  const L = p.L + p.LDot * T;
  const peri = p.peri + p.periDot * T;
  const node = p.node + p.nodeDot * T;
  const M = normDeg(L - peri) * DEG;
  return eclFromElements(
    a,
    e,
    I,
    (peri - node) * DEG,
    node * DEG,
    solveKepler(M, e),
  );
}

export function moonElements(m, d, rate = {}) {
  const dt = d - (m.epoch_jd - J2000);
  return [
    (m.node_deg + (rate.node || 0) * dt) * DEG,
    (m.w_deg + (rate.w || 0) * dt) * DEG,
    normDeg(m.M_deg + (rate.M || 360 / m.P_days) * dt) * DEG,
  ];
}

export function moonInPlane(m, d, rate) {
  const [node, w, M] = moonElements(m, d, rate);
  return eclFromElements(
    m.a_km,
    m.e,
    m.i_deg * DEG,
    w,
    node,
    solveKepler(M, m.e),
  );
}

export function smallBodyEcl(d, jd) {
  const n = 0.9856076686 / Math.sqrt(d.a * d.a * d.a);
  const M = normDeg(d.M0 + n * (jd - J2000)) * DEG;
  return eclFromElements(
    d.a,
    d.e,
    d.I * DEG,
    (d.peri - d.node) * DEG,
    d.node * DEG,
    solveKepler(M, d.e),
  );
}

const GAUSS_K = 0.01720209895;

export function cometPerifocal(el, jd) {
  const { e, q } = el;
  const a = q / Math.abs(1 - e);
  const M = (GAUSS_K * (jd - el.tp)) / Math.pow(a, 1.5);
  if (e < 1) {
    const m = normDeg(M / DEG) * DEG;
    let E = Math.PI;
    for (let i = 0; i < 100; i++) {
      const dE = (E - e * Math.sin(E) - Math.abs(m)) / (1 - e * Math.cos(E));
      E -= dE;
      if (Math.abs(dE) < 1e-13) break;
    }
    E *= Math.sign(m);
    return [a * (Math.cos(E) - e), a * Math.sqrt(1 - e * e) * Math.sin(E)];
  }
  const m = Math.abs(M),
    c = Math.cbrt(6 * m);
  let F = Math.min(c, Math.asinh((m + c) / e));
  for (let i = 0; i < 100; i++) {
    const dF = (e * Math.sinh(F) - F - m) / (e * Math.cosh(F) - 1);
    F -= dF;
    if (!(Math.abs(dF) > 1e-13)) break;
  }
  F *= Math.sign(M);
  return [a * (e - Math.cosh(F)), a * Math.sqrt(e * e - 1) * Math.sinh(F)];
}

export const cometElements = (b, jd) =>
  b.next && Math.abs(jd - b.next.tp) < Math.abs(jd - b.tp) ? b.next : b;

export function cometEcl(b, jd) {
  const el = cometElements(b, jd);
  const [x, y] = cometPerifocal(el, jd);
  return fromPerifocal(x, y, el.i * DEG, el.w * DEG, el.node * DEG);
}

export function cometPathEcl(el, rMax, n = 720) {
  const p = el.q * (1 + el.e);
  const c = (p / rMax - 1) / el.e;
  const nuMax = c <= -1 ? Math.PI : Math.acos(c);
  const pts = [];
  for (let k = 0; k <= n; k++) {
    const nu = nuMax * ((2 * k) / n - 1);
    const r = p / (1 + el.e * Math.cos(nu));
    pts.push(
      fromPerifocal(
        r * Math.cos(nu),
        r * Math.sin(nu),
        el.i * DEG,
        el.w * DEG,
        el.node * DEG,
      ),
    );
  }
  return pts;
}

const ESCAPE_KMS = 11.2;
const AUD_KMS = KM_AU / 86400;

function elementsFromState(r, v) {
  const mu = GAUSS_K * GAUSS_K;
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const R = Math.hypot(...r);
  const h = cross(r, v),
    H = Math.hypot(...h);
  const vxh = cross(v, h);
  const ev = [0, 1, 2].map((k) => vxh[k] / mu - r[k] / R);
  const e = Math.hypot(...ev);
  const node = Math.atan2(h[0], -h[1]);
  const n = [Math.cos(node), Math.sin(node), 0];
  const w = Math.atan2(dot(cross(n, ev), h) / H, dot(n, ev));
  return {
    q: (H * H) / mu / (1 + e),
    e: e,
    i: Math.acos(h[2] / H) / DEG,
    node: (node / DEG + 360) % 360,
    w: (w / DEG + 360) % 360,
  };
}

export function showerOrbit(s) {
  const mu = GAUSS_K * GAUSS_K;
  const e = 0.01671123,
    p = 1.00000261 * (1 - e * e);
  const lon = (s.lon + 180) * DEG,
    nu = lon - 102.93768193 * DEG;
  const r = p / (1 + e * Math.cos(nu));
  const vr = Math.sqrt(mu / p) * e * Math.sin(nu),
    vt = Math.sqrt(mu / p) * (1 + e * Math.cos(nu));
  const c = Math.cos(lon),
    d = Math.sin(lon);
  const pos = [r * c, r * d, 0];
  const ra = s.ra * DEG,
    dec = s.dec * DEG;
  const x = Math.cos(dec) * Math.cos(ra),
    y = Math.cos(dec) * Math.sin(ra),
    z = Math.sin(dec);
  const co = Math.cos(OBLIQUITY),
    so = Math.sin(OBLIQUITY);
  const vg = Math.sqrt(s.v * s.v - ESCAPE_KMS * ESCAPE_KMS) / AUD_KMS;
  let vel = [
    vr * c - vt * d - vg * x,
    vr * d + vt * c - vg * (co * y + so * z),
    -vg * (co * z - so * y),
  ];
  const max = Math.sqrt(mu * (2 / r - 1 / 20));
  const speed = Math.hypot(...vel);
  if (speed > max) vel = vel.map((v) => (v * max) / speed);
  return { pos: pos, vel: vel, el: elementsFromState(pos, vel) };
}

export function orbitEclPoints(el, n = 360) {
  const pts = [];
  for (let i = 0; i <= n; i++)
    pts.push(
      eclFromElements(
        el.a,
        el.e,
        el.I * DEG,
        (el.peri - el.node) * DEG,
        el.node * DEG,
        (i / n) * TAU,
      ),
    );
  return pts;
}

export function wrapPlanetJD(jd) {
  const P = 600 * 365.25;
  let w = (((jd - J2000) % P) + P) % P;
  if (w > P / 2) w -= P;
  return J2000 + w;
}

const V0_PC_MYR = V0_KMS * KMS_TO_PC_PER_MYR;
const R0_PC = R0_KPC * 1e3;
const RG_PC = R0_PC * (1 + V_SUN / V0_KMS);
export const OMEGA_G = V0_PC_MYR / RG_PC;
const KAPPA = Math.SQRT2 * OMEGA_G;
const EPI_COS = R0_PC - RG_PC;
const EPI_SIN = (U_SUN * KMS_TO_PC_PER_MYR) / KAPPA;
const EPI_A = Math.hypot(EPI_COS, EPI_SIN);
const EPI_PHI = Math.atan2(EPI_SIN, EPI_COS);
const NU_Z = TAU / 80;
const Z_A = Math.hypot(Z_SUN_PC, (W_SUN * KMS_TO_PC_PER_MYR) / NU_Z);
const Z_PHI = Math.atan2(Z_SUN_PC, (W_SUN * KMS_TO_PC_PER_MYR) / NU_Z);

export function sunGalactocentricPc(tMyr) {
  const r = RG_PC + EPI_A * Math.cos(KAPPA * tMyr + EPI_PHI);
  const theta =
    Math.PI -
    (OMEGA_G * tMyr -
      ((2 * OMEGA_G) / KAPPA) *
        (EPI_A / RG_PC) *
        (Math.sin(KAPPA * tMyr + EPI_PHI) - Math.sin(EPI_PHI)));
  const z = Z_A * Math.sin(NU_Z * tMyr + Z_PHI);
  return [r * Math.cos(theta), r * Math.sin(theta), z];
}

const H0_GYR = 1 / 13.97;
export function sunVelocityKms(tMyr) {
  const h = 1e-3,
    a = sunGalactocentricPc(tMyr - h),
    b = sunGalactocentricPc(tMyr + h);
  return [0, 1, 2].map((i) => (b[i] - a[i]) / (2 * h) / KMS_TO_PC_PER_MYR);
}

const OMEGA_L = 0.685;
const T_CH = 2 / (3 * H0_GYR * Math.sqrt(OMEGA_L));
const A_NORM = 1 / Math.pow(Math.sinh(13.8 / T_CH), 2 / 3);
export function scaleFactor(jd) {
  const T = universeAgeGyr(jd);
  if (T <= 5e-4) return 5e-4;
  return A_NORM * Math.pow(Math.sinh(T / T_CH), 2 / 3);
}

export const LG_CMB = { l: 276, b: 30, kms: 627 };
