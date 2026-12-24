import {
  DEG,
  KM_AU,
  KM_MPC,
  eclFromElements,
  eqToRender,
  radecToEq,
  solveKepler,
  TAU,
} from "./astro.js";

export const RS_KM = 2.95325;
export const SHADOW_RS = Math.sqrt(27) / 2;

export const HOLES = [
  {
    id: "gc",
    zh: "銀河中心 · 人馬座 A*",
    en: "Galactic Center · Sgr A*",
    kind: "smbh",
    mass: 4.3e6,
    gas: "glow",
    spin: { i: 154.9, node: 177.3 },
    swarm: { young: 0.12, coreKm: 40 * 3.0857e13 },
    src: {
      zh: "GRAVITY 2019（距離）、2022（質量）、2023（氣體轉動方向）",
      en: "GRAVITY 2019 (distance), 2022 (mass), 2023 (gas orbit)",
    },
  },
  {
    id: "h:Cygnus X-1",
    zh: "天鵝座 X-1",
    en: "Cygnus X-1",
    kind: "hole",
    mass: 21.2,
    gas: "disc",
    discKm: 3.5e6,
    mate: "HDE 226868",
    mateMass: 40.6,
    orbit: {
      P: 5.599829,
      a: 0.244,
      e: 0.0189,
      i: 152.49,
      node: 64.1,
      peri: 306.6,
      tp: 2441875.256,
    },
    src: {
      zh: "Miller-Jones 2021、Brocksopp 1999（週期）",
      en: "Miller-Jones 2021, Brocksopp 1999 (period)",
    },
  },
  {
    id: "h:Gaia BH1",
    zh: "蓋亞 BH1",
    en: "Gaia BH1",
    kind: "hole",
    mass: 9.27,
    gas: "none",
    mate: "Gaia BH1's star",
    mateMass: 0.93,
    orbit: {
      P: 185.387,
      a: 1.4,
      e: 0.4323,
      i: 126.8,
      node: 97.0,
      peri: 16.509,
      tp: 2457387.9,
    },
    src: {
      zh: "El-Badry 2023、Nagarajan 2024",
      en: "El-Badry 2023, Nagarajan 2024",
    },
  },
  {
    id: "h:M87*",
    zh: "M87*（室女座 A）",
    en: "M87*",
    kind: "smbh",
    mass: 6.5e9,
    gas: "glow",
    ra: 187.70593,
    dec: 12.39112,
    km: 16.8 * KM_MPC,
    spin: { i: 163, node: 18 },
    swarm: { young: 0, coreKm: 200 * 3.0857e13 },
    src: {
      zh: "事件視界望遠鏡 2019、Mertens 2016（噴流方向）",
      en: "Event Horizon Telescope 2019, Mertens 2016 (jet angle)",
    },
  },
];

export const horizonKm = (h) => h.mass * RS_KM;

const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a) => {
  const l = Math.hypot(...a);
  return a.map((x) => x / l);
};

export function skyAxes(toObj) {
  const away = unit(toObj);
  const pole = eqToRender([0, 0, 1]);
  const k = pole[0] * away[0] + pole[1] * away[1] + pole[2] * away[2];
  const north = unit(pole.map((x, i) => x - k * away[i]));
  return { north, east: cross(north, away), away };
}

const onSky = ({ north, east, away }, [n, e, z]) =>
  [0, 1, 2].map((i) => n * north[i] + e * east[i] + z * away[i]);

export function orbitPoint(o, sky, E) {
  const p = eclFromElements(
    o.a * KM_AU,
    o.e,
    o.i * DEG,
    o.peri * DEG,
    o.node * DEG,
    E,
  );
  return onSky(sky, p);
}

export const mateAt = (o, sky, jd) =>
  orbitPoint(o, sky, solveKepler((TAU * ((jd - o.tp) % o.P)) / o.P, o.e));

export function spinAxis({ i, node }, sky) {
  const at = (u) =>
    onSky(sky, eclFromElements(1, 0, i * DEG, 0, node * DEG, u * DEG));
  return unit(cross(at(0), at(90)));
}

export const holePlace = (h) =>
  eqToRender(radecToEq(h.ra, h.dec)).map((x) => x * h.km);
