import { test } from "node:test";
import assert from "node:assert/strict";
import { KM_AU, eqToRender, radecToEq } from "../src/astro.js";
import {
  HOLES,
  SHADOW_RS,
  holePlace,
  horizonKm,
  mateAt,
  orbitPoint,
  skyAxes,
  spinAxis,
} from "../src/holes.js";

const hole = (id) => HOLES.find((h) => h.id === id);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const sky = (ra, dec) => skyAxes(eqToRender(radecToEq(ra, dec)));

test("sky axes: north raises declination, east raises right ascension", () => {
  const s = sky(40, 20);
  const step = (dRa, dDec) => {
    const a = eqToRender(radecToEq(40, 20)),
      b = eqToRender(radecToEq(40 + dRa, 20 + dDec));
    return a.map((x, i) => b[i] - x);
  };
  assert.ok(dot(step(0, 0.01), s.north) > 1.7e-4);
  assert.ok(Math.abs(dot(step(0, 0.01), s.east)) < 1e-6);
  assert.ok(dot(step(0.01, 0), s.east) > 1.6e-4);
});

test("shadows are as large as the Event Horizon Telescope rings", () => {
  const uas = (id, km) =>
    ((2 * SHADOW_RS * horizonKm(hole(id))) / km) * (180 / Math.PI) * 3.6e9;
  assert.ok(Math.abs(uas("h:M87*", hole("h:M87*").km) - 42) < 4);
  assert.ok(Math.abs(uas("gc", 8.178 * 3.0857e16) - 51.8) < 4);
});

test("gas south of M87* comes toward Earth, so the ring is brighter there", () => {
  const h = hole("h:M87*"),
    s = skyAxes(holePlace(h));
  const axis = spinAxis(h.spin, s);
  const toward = (r) => -dot(cross(axis, r), s.away);
  assert.ok(toward(s.north.map((x) => -x)) > 0.2);
  assert.ok(toward(s.north) < -0.2);
  const jet = axis.map((x) => -x);
  assert.ok(
    Math.abs(-dot(jet, s.away) - Math.cos((17 * Math.PI) / 180)) < 1e-9,
  );
  const pa =
    (Math.atan2(dot(jet, s.east), dot(jet, s.north)) * 180) / Math.PI + 360;
  assert.ok(Math.abs(pa - 288) < 1e-6, String(pa));
});

test("Cygnus X-1: 5.6 days later the star is back, and the hole is behind it at the published epoch", () => {
  const h = hole("h:Cygnus X-1"),
    s = sky(299.5903, 35.2016),
    T0 = 2441874.707;
  const at = mateAt(h.orbit, s, T0);
  const sep = Math.hypot(...at);
  assert.ok(Math.abs(sep / KM_AU - 0.244) < 0.005);
  assert.ok(dot(at, s.away) < 0, "the star is on our side of the hole");
  assert.ok(
    Math.abs(dot(at, cross(spinAxis(h.orbit, s), s.away))) < 0.03 * sep,
  );
  const back = mateAt(h.orbit, s, T0 + h.orbit.P * 3000);
  assert.ok(Math.hypot(...at.map((x, i) => x - back[i])) < 1e-6 * sep);
});

test("Gaia BH1: the star comes within 0.8 AU and goes out to 2 AU, all in one plane", () => {
  const h = hole("h:Gaia BH1"),
    s = sky(262.171, -0.581),
    axis = spinAxis(h.orbit, s);
  const r = [];
  for (let k = 0; k < 360; k++) {
    const p = orbitPoint(h.orbit, s, (k * Math.PI) / 180);
    r.push(Math.hypot(...p) / KM_AU);
    assert.ok(Math.abs(dot(p, axis)) < 1);
  }
  assert.ok(Math.abs(Math.min(...r) - 0.795) < 0.01);
  assert.ok(Math.abs(Math.max(...r) - 2.005) < 0.01);
});
