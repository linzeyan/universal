import { test } from "node:test";
import assert from "node:assert/strict";
import * as A from "../src/astro.js";
import { PLANETS } from "../src/bodies.js";

const renderToGal = (r) => [r[0], -r[2], r[1]];
const lb = (r) => {
  const g = renderToGal(r);
  const d = Math.hypot(g[0], g[1], g[2]);
  let l = Math.atan2(g[1], g[0]) / A.DEG;
  if (l < 0) l += 360;
  return [l, Math.asin(g[2] / d) / A.DEG];
};
const near = (a, b, tol, msg) =>
  assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} (±${tol})`);

test("Sgr A* (ICRS) maps to the galactic origin direction", () => {
  const [l, b] = lb(A.eqToRender(A.radecToEq(266.41683, -29.00781)));
  near(((l + 180) % 360) - 180, -0.056, 0.01, "l");
  near(b, -0.046, 0.01, "b");
});

test("north celestial pole sits at l=122.93°, b=27.13°", () => {
  const [l, b] = lb(A.eqToRender([0, 0, 1]));
  near(l, 122.932, 0.01, "l");
  near(b, 27.128, 0.01, "b");
});

test("lbToRender round-trips through galactic l,b", () => {
  const [l, b] = lb(A.lbToRender(276, 30));
  near(l, 276, 1e-9, "l");
  near(b, 30, 1e-9, "b");
});

test("Sun starts 8.178 kpc from the Galactic Center, 20.8 pc above the plane", () => {
  const s = A.sunGalactocentricPc(0);
  near(s[0], -8178, 1e-6, "x");
  near(s[1], 0, 1e-6, "y");
  near(s[2], 20.8, 1e-9, "z");
});

test("Sun moves toward l=90° at about V0+V☉ and drifts upward at W☉", () => {
  const dt = 1e-3;
  const a = A.sunGalactocentricPc(0),
    b = A.sunGalactocentricPc(dt);
  const vy = (b[1] - a[1]) / dt / A.KMS_TO_PC_PER_MYR;
  const vz = (b[2] - a[2]) / dt / A.KMS_TO_PC_PER_MYR;
  const vx = (b[0] - a[0]) / dt / A.KMS_TO_PC_PER_MYR;
  near(vy, A.V0_KMS + A.V_SUN, 2, "vy");
  near(vz, A.W_SUN, 0.05, "vz");
  near(vx, A.U_SUN, 0.05, "vx toward GC");
});

test("Earth is 0.983–1.017 AU from the Sun through 2026", () => {
  const earth = PLANETS.find((p) => p.en === "Earth");
  const j0 = A.dateToJD(new Date("2026-01-01T00:00Z"));
  for (let d = 0; d < 365; d += 5) {
    const e = A.planetEcl(earth, j0 + d);
    const r = Math.hypot(e[0], e[1], e[2]);
    assert.ok(r > 0.983 && r < 1.0168, `day ${d}: ${r} AU`);
  }
});

test("ecliptic north pole lies at the IAU galactic position (l=96.38°, b=29.81°)", () => {
  const [l, b] = lb(A.eclToRender([0, 0, 1]));
  near(l, 96.38, 0.05, "l");
  near(b, 29.81, 0.05, "b");
});
