import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  LODGES,
  SECTIONS,
  buildGroups,
  constellationZh,
  designation,
  makeSearch,
} from "../src/groups.js";
import { PLANETS, DWARFS } from "../src/bodies.js";
import { SHOWERS, REMNANTS } from "../src/extras.js";
import { HOLES } from "../src/holes.js";
import { I18N } from "../src/i18n.js";
import { bodyFacts } from "../src/facts.js";

const dir = new URL("../src/data/", import.meta.url);
const read = (f) => JSON.parse(fs.readFileSync(new URL(f, dir), "utf8"));
const stars = read("famous.json").map((s) => ({
  ...s,
  pos: s.pos || [1, 0, 0],
}));
const small = read("smallbodies.json");
const PHOTOS = read("photos.json");
const ABOUT = read("about.json");
const majors = Object.keys(ABOUT)
  .filter((id) => /^(lg|gc):/.test(id))
  .map((id) => ({ id, kind: id.startsWith("lg") ? "galaxy" : "globular" }));
const groups = buildGroups({
  stars,
  small,
  planets: PLANETS,
  moons: read("moons.json"),
  dwarfs: DWARFS,
  showers: SHOWERS,
  remnants: REMNANTS,
  holes: HOLES,
  majors,
});
const listed = new Set(
  groups.flatMap((g) => g.items.filter((x) => typeof x === "string")),
);

test("everything in the guide has an introduction in both languages", () => {
  for (const id of listed) {
    const a = ABOUT[id];
    assert.ok(a, `${id} has no text`);
    assert.ok(a.zh.length >= 60 && a.zh.length <= 150, `${id} zh`);
    const words = a.en.split(/\s+/).length;
    assert.ok(words >= 35 && words <= 90, `${id} en ${words}`);
    assert.doesNotMatch(a.zh + a.en, /[<>—]/, id);
  }
  for (const id of Object.keys(ABOUT))
    assert.ok(listed.has(id), `${id} has a text but no way to reach it`);
});

test("every group on the home view exists and has a title", () => {
  const shown = SECTIONS.flatMap(([, ids]) => ids);
  assert.deepEqual([...shown].sort(), groups.map((g) => g.id).sort());
  for (const T of [I18N.zh.g, I18N.en.g]) {
    for (const id of shown) assert.ok(T.groups[id], id);
    for (const [sec] of SECTIONS) assert.ok(T.sections[sec], sec);
  }
});

test("the 28 lodges are 28 different known stars in order", () => {
  const all = LODGES.flatMap((q) => q.stars.map(([, en]) => en));
  assert.equal(new Set(all).size, 28);
  for (const en of all)
    assert.ok(
      stars.some((s) => s.en === en),
      en,
    );
  const zh = LODGES.flatMap((q) => q.stars.map(([ch]) => ch)).join("");
  assert.equal(zh, "角亢氐房心尾箕斗牛女虛危室壁奎婁胃昴畢觜參井鬼柳星張翼軫");
});

test("every photo has a file, a credit, a free licence and a caption", () => {
  for (const [key, p] of Object.entries(PHOTOS.photos)) {
    assert.ok(fs.existsSync(new URL(`photos/${key}.avif`, dir)), key);
    assert.ok(p.credit && !/[<>{}]/.test(p.credit), `${key}: ${p.credit}`);
    assert.match(p.lic, /^(Public domain|CC0|No restrictions|FAL|CC BY)/, key);
    assert.doesNotMatch(p.lic, /NC|ND/, key);
    assert.ok(p.con ? constellationZh(p.con) : p.zh && p.en, key);
  }
  for (const f of fs.readdirSync(new URL("photos/", dir)))
    assert.ok(PHOTOS.photos[f.replace(".avif", "")], `${f} is not used`);
});

test("no photo carries a colour profile: Chrome refuses a grey one", () => {
  for (const f of fs.readdirSync(new URL("photos/", dir)))
    assert.ok(
      !fs.readFileSync(new URL(`photos/${f}`, dir)).includes("colrprof"),
      f,
    );
});

test("wide-field photos mark every star they stand for", () => {
  for (const [id, key] of Object.entries(PHOTOS.of)) {
    assert.ok(listed.has(id), id);
    if (!PHOTOS.photos[key].con) continue;
    const m = PHOTOS.marks[id];
    assert.ok(m && m.every((v) => v > 0.01 && v < 0.99), `${id} ${m}`);
  }
});

test("meteor showers point at a parent body we have", () => {
  for (const s of SHOWERS)
    assert.ok(
      small.some((b) => b.en === s.parent),
      s.parent,
    );
});

test("search finds stars by Chinese, English, designation and old names", () => {
  const find = makeSearch(
    stars.map((s) => ({
      id: s.en,
      names: [s.zh, s.en, s.cn, s.des, designation(s.des, "zh")].filter(
        Boolean,
      ),
    })),
  );
  assert.equal(find("織女")[0], "Vega");
  assert.equal(find("vega")[0], "Vega");
  assert.equal(find("α lyr")[0], "Vega");
  assert.equal(find("天琴座 α")[0], "Vega");
  assert.equal(find("河鼓二")[0], "Altair");
  assert.equal(find("北斗七")[0], "Alkaid");
  assert.equal(find("barnards star")[0], "Barnard's Star");
  assert.deepEqual(find("  "), []);
  assert.deepEqual(find("qqqq"), []);
});

test("star facts show literature values and compact stars in kilometres", () => {
  const ctx = { F: I18N.en.f, lang: "en", dSunKm: 2.37e14, fmtDist: String };
  const of = (en) =>
    Object.fromEntries(
      bodyFacts(
        {
          kind: "star",
          star: { ...stars.find((s) => s.en === en), absMag: 0 },
        },
        ctx,
      ).rows,
    );
  assert.equal(of("Betelgeuse").Radius, "764 R☉");
  assert.equal(of("Vega")["Surface temp"], "9,490 K");
  assert.equal(of("Vela Pulsar").Radius, "≈ 12 km");
});
