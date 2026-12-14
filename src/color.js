const lobe = (l, mu, s1, s2) => {
  const t = (l - mu) / (l < mu ? s1 : s2);
  return Math.exp(-0.5 * t * t);
};

export function cie1931(l) {
  return [
    1.056 * lobe(l, 599.8, 37.9, 31.0) +
      0.362 * lobe(l, 442.0, 16.0, 26.7) -
      0.065 * lobe(l, 501.1, 20.4, 26.2),
    0.821 * lobe(l, 568.8, 46.9, 40.5) + 0.286 * lobe(l, 530.9, 16.3, 31.1),
    1.217 * lobe(l, 437.0, 11.8, 36.0) + 0.681 * lobe(l, 459.0, 26.0, 13.8),
  ];
}

export function planckXYZ(T) {
  const xyz = [0, 0, 0];
  for (let l = 380; l <= 780; l += 5) {
    const b = Math.pow(l, -5) / Math.expm1(1.4387769e7 / (l * T));
    const c = cie1931(l);
    for (let i = 0; i < 3; i++) xyz[i] += b * c[i];
  }
  return xyz;
}

export function linesXYZ(lines) {
  const xyz = [0, 0, 0];
  for (const [l, w] of lines) {
    const c = cie1931(l);
    for (let i = 0; i < 3; i++) xyz[i] += w * c[i];
  }
  return xyz;
}

export function chromaticity(xyz) {
  const s = xyz[0] + xyz[1] + xyz[2];
  return [xyz[0] / s, xyz[1] / s];
}

export function xyzToLinearRgb(xyz) {
  const [x, y, z] = xyz;
  const rgb = [
    3.2406 * x - 1.5372 * y - 0.4986 * z,
    -0.9689 * x + 1.8758 * y + 0.0415 * z,
    0.0557 * x - 0.204 * y + 1.057 * z,
  ].map((v) => Math.max(v, 0));
  const m = Math.max(...rgb);
  return rgb.map((v) => v / m);
}

const T_MIN = 1500,
  T_MAX = 40000,
  N = 256;
const TABLE = Array.from({ length: N }, (_, i) =>
  xyzToLinearRgb(planckXYZ(T_MIN * Math.pow(T_MAX / T_MIN, i / (N - 1)))),
);

export function kelvinToRgb(T) {
  const u =
    (Math.log(Math.min(Math.max(T, T_MIN), T_MAX) / T_MIN) /
      Math.log(T_MAX / T_MIN)) *
    (N - 1);
  const i = Math.min(Math.floor(u), N - 2),
    f = u - i;
  return TABLE[i].map((v, k) => v + (TABLE[i + 1][k] - v) * f);
}

export function bvToKelvin(bv) {
  return 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62));
}

export const bvToRgb = (bv) =>
  kelvinToRgb(bvToKelvin(Math.min(Math.max(bv, -0.4), 2.0)));

export const grToBv = (gr) => (gr + 0.22) / 1.02;

export const HII_RGB = xyzToLinearRgb(
  linesXYZ([
    [656.3, 2.86],
    [486.1, 1],
    [434.0, 0.47],
    [500.7, 0.5],
    [495.9, 0.17],
    [658.4, 0.9],
    [654.8, 0.3],
    [671.7, 0.5],
  ]),
);

export const linToSrgb255 = (lin) =>
  lin.map((v) =>
    Math.round(
      255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055),
    ),
  );

export const SUN_RGB = kelvinToRgb(5772);
