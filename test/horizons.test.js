import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as A from "../src/astro.js";
import { PLANETS, MOON_RATES } from "../src/bodies.js";

const H = JSON.parse(
  fs.readFileSync(new URL("./fixtures/horizons.json", import.meta.url)),
);
const MOONS = JSON.parse(
  fs.readFileSync(new URL("../src/data/moons.json", import.meta.url)),
);

const sepArcsec = (a, b) => {
  const da = Math.hypot(...a),
    db = Math.hypot(...b);
  const c = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / da / db;
  return (Math.acos(Math.min(1, c)) / A.DEG) * 3600;
};
const distRatio = (a, b) => Math.hypot(...a) / Math.hypot(...b) - 1;

const TOL_ARCSEC = {
  Mercury: 20,
  Venus: 30,
  Earth: 15,
  Mars: 90,
  Jupiter: 450,
  Saturn: 900,
  Uranus: 120,
  Neptune: 70,
};

for (const p of PLANETS) {
  test(`${p.en} matches JPL Horizons within ${TOL_ARCSEC[p.en]}″`, () => {
    for (const r of H.bodies[p.en]) {
      const e = A.planetEcl(p, r.jd);
      const s = sepArcsec(e, r.xyz);
      assert.ok(s < TOL_ARCSEC[p.en], `JD ${r.jd}: ${s.toFixed(1)}″`);
      assert.ok(Math.abs(distRatio(e, r.xyz)) < 0.002, `JD ${r.jd}: distance`);
    }
  });
}

test("Moon mean orbit stays within 3° and 2% of Horizons", () => {
  const m = MOONS.find((x) => x.name === "Moon");
  for (const r of H.bodies.Moon) {
    const e = A.moonInPlane(m, r.jd - A.J2000, MOON_RATES.Moon);
    const h = r.xyz.map((x) => x * A.KM_AU);
    const s = sepArcsec(e, h) / 3600;
    assert.ok(s < 3, `JD ${r.jd}: ${s.toFixed(2)}°`);
    assert.ok(Math.abs(distRatio(e, h)) < 0.02, `JD ${r.jd}: distance`);
  }
});
