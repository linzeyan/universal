const CONSTELLATIONS = {
  And: ["仙女座", "Andromeda"],
  Aqr: ["寶瓶座", "Aquarius"],
  Aql: ["天鷹座", "Aquila"],
  Ari: ["白羊座", "Aries"],
  Aur: ["御夫座", "Auriga"],
  Boo: ["牧夫座", "Boötes"],
  CMa: ["大犬座", "Canis Major"],
  CMi: ["小犬座", "Canis Minor"],
  CVn: ["獵犬座", "Canes Venatici"],
  Cap: ["摩羯座", "Capricornus"],
  Car: ["船底座", "Carina"],
  Cas: ["仙后座", "Cassiopeia"],
  Cen: ["半人馬座", "Centaurus"],
  Cep: ["仙王座", "Cepheus"],
  Cet: ["鯨魚座", "Cetus"],
  Cnc: ["巨蟹座", "Cancer"],
  Col: ["天鴿座", "Columba"],
  CrB: ["北冕座", "Corona Borealis"],
  Crt: ["巨爵座", "Crater"],
  Cru: ["南十字座", "Crux"],
  Crv: ["烏鴉座", "Corvus"],
  Cyg: ["天鵝座", "Cygnus"],
  Dor: ["劍魚座", "Dorado"],
  Dra: ["天龍座", "Draco"],
  Eri: ["波江座", "Eridanus"],
  Gem: ["雙子座", "Gemini"],
  Gru: ["天鶴座", "Grus"],
  Her: ["武仙座", "Hercules"],
  Hya: ["長蛇座", "Hydra"],
  Leo: ["獅子座", "Leo"],
  Lep: ["天兔座", "Lepus"],
  Lib: ["天秤座", "Libra"],
  Lyr: ["天琴座", "Lyra"],
  Mic: ["顯微鏡座", "Microscopium"],
  Mon: ["麒麟座", "Monoceros"],
  Oph: ["蛇夫座", "Ophiuchus"],
  Ori: ["獵戶座", "Orion"],
  Pav: ["孔雀座", "Pavo"],
  Peg: ["飛馬座", "Pegasus"],
  Per: ["英仙座", "Perseus"],
  Phe: ["鳳凰座", "Phoenix"],
  Pic: ["繪架座", "Pictor"],
  Psc: ["雙魚座", "Pisces"],
  PsA: ["南魚座", "Piscis Austrinus"],
  Pup: ["船尾座", "Puppis"],
  Scl: ["玉夫座", "Sculptor"],
  Sco: ["天蠍座", "Scorpius"],
  Sct: ["盾牌座", "Scutum"],
  Ser: ["巨蛇座", "Serpens"],
  Sgr: ["人馬座", "Sagittarius"],
  Tau: ["金牛座", "Taurus"],
  TrA: ["南三角座", "Triangulum Australe"],
  UMa: ["大熊座", "Ursa Major"],
  UMi: ["小熊座", "Ursa Minor"],
  Vel: ["船帆座", "Vela"],
  Vir: ["室女座", "Virgo"],
  Vul: ["狐狸座", "Vulpecula"],
};
const BY_NAME = Object.fromEntries(
  Object.values(CONSTELLATIONS).map(([zh, en]) => [en, zh]),
);
BY_NAME["Serpens Caput"] = "巨蛇座";

export const constellationZh = (en) => BY_NAME[en];

export function designation(des, lang) {
  if (lang !== "zh") return des;
  const m = des.match(/^(.+) ([A-Z][A-Za-z]{2})( [A-D])?$/);
  const con = m && CONSTELLATIONS[m[2]];
  return con ? `${con[0]} ${m[1]}${m[3] || ""}` : des;
}

export const LODGES = [
  {
    zh: "東方蒼龍",
    en: "Azure Dragon of the East",
    stars: [
      ["角", "Spica"],
      ["亢", "Kang"],
      ["氐", "Zubenelgenubi"],
      ["房", "Fang"],
      ["心", "Alniyat"],
      ["尾", "Xamidimura"],
      ["箕", "Alnasl"],
    ],
  },
  {
    zh: "北方玄武",
    en: "Black Tortoise of the North",
    stars: [
      ["斗", "Phi Sagittarii"],
      ["牛", "Dabih"],
      ["女", "Albali"],
      ["虛", "Sadalsuud"],
      ["危", "Sadalmelik"],
      ["室", "Markab"],
      ["壁", "Algenib"],
    ],
  },
  {
    zh: "西方白虎",
    en: "White Tiger of the West",
    stars: [
      ["奎", "Zeta Andromedae"],
      ["婁", "Sheratan"],
      ["胃", "35 Arietis"],
      ["昴", "Electra"],
      ["畢", "Ain"],
      ["觜", "Meissa"],
      ["參", "Alnitak"],
    ],
  },
  {
    zh: "南方朱雀",
    en: "Vermilion Bird of the South",
    stars: [
      ["井", "Tejat"],
      ["鬼", "Theta Cancri"],
      ["柳", "Delta Hydrae"],
      ["星", "Alphard"],
      ["張", "Zhang"],
      ["翼", "Alkes"],
      ["軫", "Gienah"],
    ],
  },
];

const SEASONS = [
  ["冬季", "Winter", "Rigel"],
  ["春季", "Spring", "Algieba"],
  ["夏季", "Summer", "Zubeneschamali"],
  ["秋季", "Autumn", "Algedi"],
  ["南天", "Far southern sky", "Gacrux"],
];

export function buildGroups({
  stars,
  small,
  planets,
  moons,
  dwarfs,
  showers,
  remnants,
  holes,
  majors,
}) {
  const of = (g) => stars.filter((s) => s.g.includes(g));
  const ids = (list) => list.map((s) => "star:" + s.en);
  const dist = (s) => Math.hypot(...s.pos);
  const body = (keep) => small.filter(keep).map((b) => "b:" + b.en);
  const head = (zh, en) => ({ zh, en });
  const planetRows = ["sun"];
  for (const p of planets) {
    planetRows.push("p:" + p.en);
    for (const m of moons)
      if (m.parent === p.en) planetRows.push("m:" + m.name);
  }
  planetRows.push(head("矮行星", "Dwarf planets"));
  for (const d of dwarfs) {
    planetRows.push("d:" + d.en);
    for (const m of moons)
      if (m.parent === d.en) planetRows.push("m:" + m.name);
  }
  const season = [];
  for (const s of of("season")) {
    const h = SEASONS.find((x) => x[2] === s.en);
    if (h) season.push(head(h[0], h[1]));
    season.push("star:" + s.en);
  }
  const comet = (b) => b.kind === "comet";
  const periodic = (b) => comet(b) && /^\d+P/.test(b.des);
  const rock = (b) => b.kind === "asteroid";
  const deep = (kind) => majors.filter((m) => m.kind === kind).map((m) => m.id);
  return [
    { id: "planets", items: planetRows },
    {
      id: "comets",
      items: [
        head("週期彗星", "Periodic comets"),
        ...body(periodic),
        head("長週期彗星", "Long-period comets"),
        ...body((b) => comet(b) && !periodic(b)),
        head("來自太陽系外", "From other stars"),
        ...body((b) => b.kind === "interstellar"),
      ],
    },
    {
      id: "asteroids",
      items: [
        head("小行星帶", "Main belt"),
        ...body((b) => rock(b) && b.q > 1.5),
        head("會接近地球的小行星", "Near-Earth asteroids"),
        ...body((b) => rock(b) && b.q <= 1.5),
        head("海王星以外", "Beyond Neptune"),
        ...body((b) => b.kind === "tno"),
      ],
    },
    { id: "showers", items: showers.map((s) => "s:" + s.en) },
    { id: "bright", items: ids(of("bright")) },
    { id: "dipper", items: ids(of("dipper")) },
    { id: "south", items: ids(of("south")) },
    {
      id: "xiu",
      items: LODGES.flatMap((q) => [
        head(q.zh, q.en),
        ...q.stars.map(([, en]) => "star:" + en),
      ]),
    },
    { id: "pole", items: ids(of("pole")) },
    { id: "story", items: ids(of("story")) },
    { id: "season", items: season },
    { id: "near", items: ids(of("near").sort((a, b) => dist(a) - dist(b))) },
    { id: "odd", items: ids(of("odd")) },
    { id: "holes", items: holes.map((h) => h.id) },
    { id: "guest", items: remnants.map((r) => "x:" + r.en) },
    {
      id: "deep",
      items: [
        head("球狀星團", "Globular clusters"),
        ...deep("globular"),
        head("鄰近星系", "Nearby galaxies"),
        ...deep("galaxy"),
      ],
    },
  ];
}

export const SECTIONS = [
  ["solar", ["planets", "comets", "asteroids", "showers"]],
  [
    "stars",
    [
      "bright",
      "dipper",
      "south",
      "xiu",
      "pole",
      "story",
      "season",
      "near",
      "odd",
    ],
  ],
  ["far", ["holes", "guest", "deep"]],
];

const fold = (s) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[ʻ'’]/g, "")
    .replace(/[–—-]/g, " ")
    .replace(/台/g, "臺")
    .toLowerCase();

export function makeSearch(entries) {
  const rows = entries.map((e) => ({ id: e.id, keys: e.names.map(fold) }));
  return (query) => {
    const q = fold(query.trim());
    if (!q) return [];
    const hits = [];
    for (const r of rows) {
      let best = 9;
      for (const k of r.keys) {
        const at = k.indexOf(q);
        if (at < 0) continue;
        best = Math.min(
          best,
          (k === q ? 0 : at === 0 ? 1 : k[at - 1] === " " ? 2 : 3) +
            k.length / 1000,
        );
      }
      if (best < 9) hits.push([best, r.id]);
    }
    return hits.sort((a, b) => a[0] - b[0]).map((h) => h[1]);
  };
}
