import {
  LODGES,
  SECTIONS,
  constellationZh,
  designation,
  makeSearch,
} from "./groups.js";
import PHOTOS from "./data/photos.json";

const FILES = import.meta.glob("./data/photos/*.avif", {
  query: "?url",
  import: "default",
  eager: true,
});
export const photoUrl = (key) => FILES[`./data/photos/${key}.avif`];
export const photoOf = (id) => {
  const key = PHOTOS.of[id];
  return key ? { key, url: photoUrl(key), ...PHOTOS.photos[key] } : null;
};

const LODGE_OF = {};
for (const q of LODGES)
  for (const [ch, en] of q.stars)
    LODGE_OF["star:" + en] = { ch, seal: `${q.zh}　${ch}宿` };

const LICENCE_URL = {
  CC0: "https://creativecommons.org/publicdomain/zero/1.0/",
};
function licenceUrl(lic) {
  if (LICENCE_URL[lic]) return LICENCE_URL[lic];
  const m = lic.match(/^CC (BY(?:-SA)?) (\d\.\d)(?: (\w+))?/i);
  return (
    m &&
    `https://creativecommons.org/licenses/${m[1].toLowerCase()}/${m[2]}/${m[3] ? m[3].toLowerCase() + "/" : ""}`
  );
}
const commonsUrl = (page) =>
  "https://commons.wikimedia.org/wiki/File:" +
  encodeURIComponent(page.replaceAll(" ", "_"));

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "style")
      for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...kids.flat().filter((x) => x || x === 0));
  return el;
}
const chevron = (d) => {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 16 16");
  s.setAttribute("width", "14");
  s.setAttribute("height", "14");
  s.setAttribute("aria-hidden", "true");
  s.innerHTML = `<path d="${d}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`;
  return s;
};
const LEFT = "M10 3L5 8l5 5",
  RIGHT = "M6 3l5 5-5 5";

export function creditLine(p, T) {
  const lic = licenceUrl(p.lic);
  return h(
    "span",
    { class: "credit" },
    T.credit,
    h(
      "a",
      { href: commonsUrl(p.page), target: "_blank", rel: "noopener" },
      p.credit || "Wikimedia Commons",
    ),
    " ",
    lic
      ? h("a", { href: lic, target: "_blank", rel: "noopener license" }, p.lic)
      : p.lic,
  );
}

export function photoCredits(T) {
  return Object.values(PHOTOS.photos).map((p) =>
    h("li", null, creditLine(p, T)),
  );
}

export function createGuide({
  byId,
  groups,
  env,
  about,
  onVisit,
  onGroup,
  onOpen,
}) {
  const $ = (id) => document.getElementById(id);
  const root = $("guide"),
    box = $("guideBox"),
    body = $("guideBody"),
    input = $("guideInput"),
    nav = $("guideNav"),
    back = $("guideBack"),
    shot = $("shotView");
  const byGroup = Object.fromEntries(groups.map((g) => [g.id, g]));
  const idsOf = (g) => g.items.filter((x) => typeof x === "string");
  let view = { at: "home" },
    open = false,
    arrived = true,
    reveal = null,
    factCells = [],
    homeScroll = 0,
    texts = null;

  const T = () => env().T;
  const name = (n) => n[env().lang];
  const parts = (s) => s.match(/[^（）]+/g);
  const search = makeSearch(
    [...new Set(groups.flatMap(idsOf))].map((id) => {
      const n = byId[id],
        s = n.star;
      return {
        id,
        names: [
          n.zh,
          n.en,
          ...(s ? [s.cn, s.des, designation(s.des, "zh")] : []),
          ...(n.body?.des ? [n.body.des] : []),
          ...(n.hole ? ["黑洞", "black hole"] : []),
          ...(LODGE_OF[id] ? [LODGE_OF[id].ch + "宿"] : []),
        ].filter(Boolean),
      };
    }),
  );

  function meta(n) {
    const { lang, F } = env();
    if (n.star) return designation(n.star.des, lang);
    if (n.shower) {
      const [m, d] = n.shower.peak;
      return `${m}/${d}`;
    }
    if (n.remnant?.seen) return String(n.remnant.seen);
    if (n.body?.wiki)
      return /^\d+$/.test(n.body.des) ? `(${n.body.des})` : n.body.des;
    return F.types[n.kind] || "";
  }

  function row(id, group) {
    const n = byId[id];
    const lodge = group === "xiu" && LODGE_OF[id];
    return h(
      "button",
      {
        class: "row" + (n.moon ? " sub" : ""),
        type: "button",
        "aria-current": env().focus === n && "true",
        onclick: () => onVisit(id, group),
      },
      lodge && h("b", { class: "ch", lang: "zh-Hant" }, lodge.ch),
      h("span", { class: "nm" }, name(n)),
      h("span", { class: "mt" }, meta(n)),
    );
  }

  function home() {
    const g = T();
    return SECTIONS.map(([sec, list]) =>
      h(
        "section",
        null,
        h("h3", null, g.sections[sec]),
        list.map((id) =>
          h(
            "button",
            {
              class: "row",
              type: "button",
              onclick: () => {
                homeScroll = box.scrollTop;
                go({ at: "group", id });
              },
            },
            h("span", { class: "nm" }, g.groups[id]),
            h("span", { class: "mt" }, String(idsOf(byGroup[id]).length)),
            chevron(RIGHT),
          ),
        ),
      ),
    );
  }

  const groupRows = (g) =>
    g.items.map((x) =>
      typeof x === "string" ? row(x, g.id) : h("h3", null, x[env().lang]),
    );

  function results(q) {
    const hits = search(q);
    return hits.length
      ? hits.slice(0, 40).map((id) => row(id))
      : [h("p", { class: "none" }, T().noHit(q.trim()))];
  }

  function seal(n) {
    const lodge = LODGE_OF[n.id];
    if (lodge) return lodge.seal;
    if (!n.star) return "";
    const cn = n.star.cn.replace(/（.*/, "");
    return env().lang === "zh" ? (cn && cn !== n.zh ? cn : "") : cn || n.zh;
  }

  function caption(p, n) {
    if (!p.con) return p[env().lang];
    return T().field(
      env().lang === "zh" ? constellationZh(p.con) : p.con,
      name(n),
    );
  }

  function plate(p, n) {
    const mark = PHOTOS.marks[n.id];
    const img = h("img", {
      src: p.url,
      width: p.w,
      height: p.h,
      alt: caption(p, n),
      decoding: "async",
    });
    return {
      img,
      vars: { "--ar": (p.h / p.w).toFixed(4), "--my": mark ? mark[1] : 0.5 },
      el: h(
        "span",
        { class: "plate" },
        img,
        mark &&
          h("i", {
            class: "mark",
            style: { left: mark[0] * 100 + "%", top: mark[1] * 100 + "%" },
          }),
      ),
    };
  }

  function figure(n) {
    const p = photoOf(n.id);
    const s = seal(n);
    const sealEl = s && h("span", { class: "seal", lang: "zh-Hant" }, s);
    if (!p) return { fig: null, sealEl };
    const { el, img, vars } = plate(p, n);
    const fig = h(
      "figure",
      { class: "shot" },
      h(
        "button",
        {
          class: "frame",
          type: "button",
          style: vars,
          "aria-label": T().enlarge,
          onclick: () => enlarge(p, n),
        },
        el,
        sealEl || null,
      ),
      h("figcaption", null, caption(p, n), " ", creditLine(p, T())),
    );
    const ready = img.decode().catch(() => {});
    reveal = () => ready.then(() => fig.classList.add("on"));
    if (arrived) reveal();
    return { fig, sealEl: null };
  }

  function enlarge(p, n) {
    const { el, vars } = plate(p, n);
    shot.replaceChildren(
      h(
        "figure",
        { class: "big", style: { ...vars, "--w": p.w + "px" } },
        el,
        h("figcaption", null, caption(p, n), " ", creditLine(p, T())),
      ),
      h(
        "button",
        { class: "btn", type: "button", onclick: () => shot.close() },
        T().close,
      ),
    );
    shot.showModal();
  }

  function facts(n) {
    const dl = h("dl", { class: "facts" });
    factCells = env()
      .facts(n)
      .map(([k, v]) => {
        const dd = h("dd", null, v);
        dl.append(h("dt", null, k), dd);
        return dd;
      });
    return dl;
  }

  function card(n) {
    const g = T(),
      { lang, F } = env();
    const { fig, sealEl } = figure(n);
    const [title, ...aka] = parts(name(n));
    const other = lang === "zh" ? n.en : null;
    const des = n.star ? designation(n.star.des, lang) : "";
    const text = h("p", { class: "about" });
    if (texts) text.textContent = texts[n.id]?.[lang] || "";
    else
      about().then((d) => {
        texts = d;
        text.textContent = d[n.id]?.[env().lang] || "";
      });
    return [
      fig,
      h(
        "header",
        { class: "who" },
        h(
          "div",
          null,
          h("h2", { tabindex: "-1" }, title),
          h(
            "p",
            { class: "alt" },
            [F.types[n.kind], ...aka, other !== title && other, des]
              .filter(Boolean)
              .map((x) => h("span", null, x)),
          ),
        ),
        sealEl,
      ),
      text,
      actions(n),
      links(n),
      facts(n),
      h(
        "p",
        { class: "note" },
        [
          !fig && g.noPhoto,
          n.id !== "m:Moon" && (g.notes[n.id] || g.notes[n.kind]),
        ]
          .filter(Boolean)
          .join(""),
      ),
    ];
  }

  function actions(n) {
    const list = env().actions(n);
    return (
      list.length > 0 &&
      h(
        "div",
        { class: "acts" },
        list.map(([label, run]) =>
          h("button", { class: "btn", type: "button", onclick: run }, label),
        ),
      )
    );
  }

  function links(n) {
    return env()
      .links(n)
      .map(([label, ids]) =>
        h(
          "div",
          { class: "links" },
          h("span", null, label),
          ids.map((id) =>
            h(
              "button",
              { type: "button", onclick: () => onVisit(id, view.group) },
              name(byId[id]),
            ),
          ),
        ),
      );
  }

  function render() {
    const g = T();
    reveal = null;
    factCells = [];
    const isCard = view.at === "card";
    const group = byGroup[view.at === "group" ? view.id : view.group];
    root.dataset.view = view.at;
    back.hidden = view.at === "home";
    back.replaceChildren(
      chevron(LEFT),
      h("span", null, isCard && group ? g.groups[group.id] : g.title),
    );
    back.setAttribute("aria-label", g.back);
    $("guideTitle").textContent =
      view.at === "home"
        ? g.title
        : view.at === "group"
          ? g.groups[view.id]
          : "";
    const kids =
      view.at === "home"
        ? home()
        : view.at === "group"
          ? groupRows(group)
          : view.at === "search"
            ? results(view.q)
            : card(byId[view.id]);
    body.replaceChildren(...kids.flat().filter(Boolean));
    nav.hidden = !(isCard && group);
    if (!nav.hidden) {
      const ids = idsOf(group),
        at = ids.indexOf(view.id);
      const step = (d, label, icon) => {
        const id = ids[(at + d + ids.length) % ids.length];
        const inner = [
          chevron(icon),
          h("span", null, h("small", null, label), name(byId[id])),
        ];
        return h(
          "button",
          { type: "button", onclick: () => onVisit(id, group.id) },
          d < 0 ? inner : inner.reverse(),
        );
      };
      nav.replaceChildren(step(-1, g.prev, LEFT), step(1, g.next, RIGHT));
    }
    onGroup(open && group ? group.id : null, group ? idsOf(group) : []);
  }

  function go(next, scroll = 0) {
    const inside = box.contains(document.activeElement);
    view = next;
    if (view.at !== "search") input.value = "";
    render();
    box.scrollTop = scroll;
    if (inside && document.activeElement !== input)
      (body.querySelector("h2") || (back.hidden ? input : back)).focus({
        preventScroll: true,
      });
  }

  function setOpen(on) {
    if (open === on) return;
    open = on;
    root.classList.toggle("open", on);
    document.body.classList.toggle("guide-open", on);
    $("guideOpen").setAttribute("aria-expanded", String(on));
    if (on) onOpen();
    else onGroup(null, []);
  }

  function show(id, group) {
    const keep =
      group ||
      (view.group && idsOf(byGroup[view.group]).includes(id)
        ? view.group
        : null);
    const q = keep ? null : view.q;
    setOpen(true);
    go({ at: "card", id, group: keep, q });
  }

  function close() {
    if (!open) return;
    const inside = box.contains(document.activeElement);
    setOpen(false);
    if (inside) $("guideOpen").focus();
  }

  function browse() {
    setOpen(true);
    go(
      view.at !== "card"
        ? view
        : view.group
          ? { at: "group", id: view.group }
          : { at: "home" },
    );
    if (view.at !== "home") back.focus();
    else if (matchMedia("(hover: hover)").matches) input.focus();
    else $("guideClose").focus();
  }

  function find() {
    setOpen(true);
    go({ at: "home" });
    input.focus();
  }

  $("guideOpen").addEventListener("click", browse);
  $("guideClose").addEventListener("click", close);
  back.addEventListener("click", () => {
    if (view.at === "card" && view.group) go({ at: "group", id: view.group });
    else if (view.at === "card" && view.q) {
      const q = view.q;
      go({ at: "search", q });
      input.value = q;
    } else go({ at: "home" }, homeScroll);
  });
  input.addEventListener("input", () => {
    const q = input.value;
    if (q.trim()) go({ at: "search", q });
    else go({ at: "home" }, homeScroll);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && view.at === "search")
      body.querySelector(".row")?.click();
  });
  shot.addEventListener("click", (e) => {
    if (e.target === shot) shot.close();
  });

  return {
    show,
    close,
    find,
    relang() {
      if (open) go(view, box.scrollTop);
      input.placeholder = T().search;
      input.setAttribute("aria-label", T().search);
      $("guideClose").setAttribute("aria-label", T().close);
    },
    depart() {
      arrived = false;
    },
    arrive() {
      arrived = true;
      reveal?.();
    },
    refresh() {
      if (!open || view.at !== "card") return;
      const rows = env().facts(byId[view.id]);
      rows.forEach(([, v], i) => {
        if (factCells[i] && factCells[i].textContent !== v)
          factCells[i].textContent = v;
      });
    },
    get isOpen() {
      return open;
    },
    get cardId() {
      return open && view.at === "card" ? view.id : null;
    },
    get height() {
      return box.offsetHeight;
    },
  };
}
