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

export function eclFromElements(a, e, I, omega, Omega, E) {
  const xp = a * (Math.cos(E) - e);
  const yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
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
