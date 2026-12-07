import { test } from "node:test";
import assert from "node:assert/strict";
import { bodyFacts, bvToKelvin, apparentMag } from "../src/facts.js";
import { I18N } from "../src/i18n.js";
import { PLANETS } from "../src/bodies.js";
import { KM_AU, KM_LY } from "../src/astro.js";

const ctx = (extra) => ({
  F: I18N.en.f,
  lang: "en",
  dSunKm: KM_AU,
  fmtDist: (km) => String(km),
  parentName: "",
  ...extra,
});
const row = (facts, key) => facts.rows.find(([k]) => k === I18N.en.f[key])?.[1];

test("Earth's card shows a sidereal year and sidereal day", () => {
  const earth = PLANETS.find((p) => p.en === "Earth");
  const f = bodyFacts({ kind: "planet", body: earth }, ctx());
  assert.equal(row(f, "orbit"), "365.26 d");
  assert.equal(row(f, "day"), "23.93 h");
  assert.equal(f.type, "Planet");
});

test("Venus rotation is flagged retrograde", () => {
  const venus = PLANETS.find((p) => p.en === "Venus");
  const f = bodyFacts({ kind: "planet", body: venus }, ctx());
  assert.match(row(f, "day"), /retrograde/);
});

test("Sirius seen from the Sun is about magnitude −1.46", () => {
  assert.ok(Math.abs(apparentMag(1.42, 8.6 * KM_LY) + 1.46) < 0.05);
});

test("B−V maps to sensible temperatures", () => {
  assert.ok(Math.abs(bvToKelvin(0.65) - 5800) < 200, "Sun-like");
  assert.ok(bvToKelvin(0) > 9000 && bvToKelvin(0) < 11000, "A0");
  assert.ok(bvToKelvin(1.5) < 4000, "M-type");
});
