import { test } from "node:test";
import assert from "node:assert/strict";
import {
  planckXYZ,
  chromaticity,
  kelvinToRgb,
  bvToKelvin,
  cie1931,
} from "../src/color.js";

const near = (a, b, tol, msg) =>
  assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} (±${tol})`);

test("equal-energy spectrum lands on the E white point", () => {
  const xyz = [0, 0, 0];
  for (let l = 380; l <= 780; l += 5)
    cie1931(l).forEach((v, i) => (xyz[i] += v));
  const [x, y] = chromaticity(xyz);
  near(x, 1 / 3, 0.005, "x");
  near(y, 1 / 3, 0.005, "y");
});

test("Planckian locus matches CIE illuminant A and 6500 K", () => {
  const [xa, ya] = chromaticity(planckXYZ(2856));
  near(xa, 0.4476, 0.004, "A x");
  near(ya, 0.4074, 0.004, "A y");
  const [x65, y65] = chromaticity(planckXYZ(6500));
  near(x65, 0.3135, 0.004, "6500K x");
  near(y65, 0.3236, 0.004, "6500K y");
});

test("hot stars are blue-white, cool stars orange, the Sun near white", () => {
  const hot = kelvinToRgb(30000),
    cool = kelvinToRgb(3200),
    sun = kelvinToRgb(5772);
  assert.ok(hot[2] === 1 && hot[0] < 0.8, "B star: blue dominant");
  assert.ok(cool[0] === 1 && cool[2] < 0.4, "M star: red dominant");
  const srgb = (v) =>
    v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
  assert.ok(sun[0] === 1 && srgb(sun[2]) > 0.9, "Sun: nearly white");
});

test("B−V of the Sun gives about its effective temperature", () => {
  near(bvToKelvin(0.65), 5772, 150, "T☉");
});

test("B−V maps to sensible temperatures across spectral types", () => {
  assert.ok(bvToKelvin(0) > 9000 && bvToKelvin(0) < 11000, "A0");
  assert.ok(bvToKelvin(1.5) < 4000, "M-type");
});
