import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as A from "../src/astro.js";
import { perihelionNear } from "../src/facts.js";
import { SHOWERS } from "../src/extras.js";
import { PLANETS } from "../src/bodies.js";

const read = (p) =>
  JSON.parse(fs.readFileSync(new URL(p, import.meta.url), "utf8"));
const H = read("./fixtures/horizons.json");
const SMALL = read("../src/data/smallbodies.json");
const body = (en) => SMALL.find((b) => b.en === en);

const TOL_DEG = { Encke: 3 };
for (const b of SMALL.filter((x) => H.bodies[x.en]))
  test(`${b.en} matches JPL Horizons within ${TOL_DEG[b.en] || 1}°`, () => {
    for (const r of H.bodies[b.en]) {
      const e = A.cometEcl(b, r.jd);
      const [da, dh] = [Math.hypot(...e), Math.hypot(...r.xyz)];
      const c = (e[0] * r.xyz[0] + e[1] * r.xyz[1] + e[2] * r.xyz[2]) / da / dh;
      const deg = Math.acos(Math.min(1, c)) / A.DEG;
      assert.ok(deg < (TOL_DEG[b.en] || 1), `JD ${r.jd}: ${deg.toFixed(3)}°`);
      assert.ok(Math.abs(da / dh - 1) < 0.02, `JD ${r.jd}: ${da / dh}`);
    }
  });

test("the fixture covers ellipses, near-parabolas and hyperbolas", () => {
  const es = SMALL.filter((x) => H.bodies[x.en]).map((b) => b.e);
  assert.ok(es.some((e) => e < 0.5) && es.some((e) => e > 0.99 && e < 1.01));
  assert.ok(es.some((e) => e > 1.1));
});

test("every small body is at its perihelion distance at perihelion", () => {
  for (const b of SMALL) {
    const r = Math.hypot(...A.cometEcl(b, b.tp));
    assert.ok(Math.abs(r / b.q - 1) < 1e-6, `${b.en}: ${r} vs ${b.q}`);
  }
});

test("orbit lines pass through the body", () => {
  for (const en of ["Halley", "Hale–Bopp", "3I/ATLAS", "Vesta"]) {
    const b = body(en);
    if (!b) continue;
    const p = A.cometEcl(b, b.tp + 40);
    const gap = Math.min(
      ...A.cometPathEcl(b, 60, 4000).map((q) =>
        Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]),
      ),
    );
    assert.ok(gap < 0.03, `${en}: ${gap} AU off its line`);
  }
});

test("Halley comes back in 2061", () => {
  const jd = perihelionNear(
    body("Halley"),
    A.dateToJD(new Date(Date.UTC(2055, 0, 1))),
  );
  assert.equal(A.jdToDate(jd).getUTCFullYear(), 2061);
});

const STREAM = {
  Perseids: { q: 0.949, i: 113.1, w: 150.4 },
  Geminids: { q: 0.145, i: 22.9, w: 324.3 },
  Leonids: { q: 0.985, i: 162.2, w: 172.5 },
  Orionids: { q: 0.571, i: 163.9, w: 82.5 },
  Quadrantids: { q: 0.977, i: 71.2, w: 171.2 },
};
for (const [en, el] of Object.entries(STREAM))
  test(`the ${en} radiant and speed give the published stream orbit`, () => {
    const got = A.showerOrbit(SHOWERS.find((s) => s.en === en)).el;
    assert.ok(Math.abs(got.q - el.q) < 0.06, `q ${got.q}`);
    assert.ok(Math.abs(got.i - el.i) < 5, `i ${got.i}`);
    assert.ok(Math.abs(got.w - el.w) < 12, `w ${got.w}`);
  });

test("Earth is inside each stream on the night of the peak", () => {
  const earth = PLANETS.find((p) => p.en === "Earth");
  for (const s of SHOWERS) {
    const jd = A.dateToJD(new Date(Date.UTC(2026, s.peak[0] - 1, s.peak[1])));
    const e = A.planetEcl(earth, jd);
    const p = A.showerOrbit(s).pos;
    const d = Math.hypot(e[0] - p[0], e[1] - p[1], e[2] - p[2]);
    assert.ok(d < 0.03, `${s.en}: Earth is ${d.toFixed(3)} AU away`);
  }
});
