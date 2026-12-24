import {
  KM_AU,
  KM_KPC,
  KM_LY,
  KM_PC,
  cometElements,
  jdToDate,
} from "./astro.js";
import { RS_KM, SHADOW_RS } from "./holes.js";

export const R_SUN_KM = 695700;

export function apparentMag(absMag, dKm) {
  return absMag + 5 * Math.log10(dKm / KM_PC) - 5;
}

const num = (x, d, lang) =>
  x.toLocaleString(lang === "zh" ? "zh-TW" : "en-US", {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  });

function period(days, F, lang) {
  const a = Math.abs(days);
  if (a < 2) return num(a * 24, 2, lang) + " " + F.hours;
  if (a < 730) return num(a, 2, lang) + " " + F.days;
  return num(a / 365.25, a < 365.25 * 100 ? 2 : 0, lang) + " " + F.years;
}

export const orbitDays = (el) =>
  el.e < 1 ? Math.pow(el.q / (1 - el.e), 1.5) * 365.25 : Infinity;

export function perihelionNear(b, jd) {
  const el = cometElements(b, jd),
    P = orbitDays(el);
  return P < 300 * 365.25 ? el.tp + Math.round((jd - el.tp) / P) * P : el.tp;
}

function sizeOf(b, F, lang) {
  const d = b.radiusKm < 1 ? 2 : b.radiusKm < 100 ? 1 : 0;
  if (b.dims) {
    const m = b.dims[0] < 1;
    return (
      b.dims
        .map((x) => (m ? Math.round(x * 1000) : +x.toFixed(d)))
        .join(" × ") + (m ? " m" : " km")
    );
  }
  return b.radiusKm < 0.2
    ? "≈ " + num(b.radiusKm * 2000, 0, lang) + " m"
    : "≈ " + num(b.radiusKm * 2, d, lang) + " km";
}

export function bodyFacts(n, ctx) {
  const { F, lang, dSunKm, fmtDist, parentName } = ctx;
  const rows = [];
  const km = (x) => num(x, 0, lang) + " km";
  const add = (k, v) => rows.push([F[k], v]);
  const b = n.body;
  switch (n.kind) {
    case "sun":
      add("radius", km(b.radiusKm));
      add("mass", "1 M☉ = 333,000 M⊕");
      add("spectral", "G2V · 5,772 K");
      add("galOrbit", "≈ 230 Myr");
      add("vGal", num(ctx.vGalKms, 0, lang) + " km/s");
      add("vLsr", "18 km/s");
      add("vCmb", "370 km/s");
      break;
    case "planet":
      add("radius", km(b.radiusKm));
      add("mass", num(b.massEarth, b.massEarth < 10 ? 3 : 1, lang) + " M⊕");
      add("semiMajor", num(b.a, 3, lang) + " AU");
      add("orbit", period((36000 / b.LDot) * 365.25, F, lang));
      add("day", period(b.rot, F, lang) + (b.rot < 0 ? " · " + F.retro : ""));
      add("tilt", num(b.tilt, 2, lang) + "°");
      break;
    case "dwarf":
      add("radius", km(b.radiusKm));
      add("semiMajor", num(b.a, 2, lang) + " AU");
      add("orbit", period(Math.pow(b.a, 1.5) * 365.25, F, lang));
      add("ecc", num(b.e, 3, lang));
      break;
    case "moon":
      add("parent", parentName);
      add("radius", km(b.radius_km));
      add("orbitR", km(b.a_km));
      add(
        "orbit",
        period(b.P_days, F, lang) + (b.i_deg > 90 ? " · " + F.retro : ""),
      );
      break;
    case "star":
      add(
        "distance",
        num(dSunKm / KM_LY, dSunKm < 100 * KM_LY ? 2 : 0, lang) + " " + F.ly,
      );
      add("appMag", num(apparentMag(n.star.absMag, dSunKm), 2, lang));
      add("absMag", num(n.star.absMag, 2, lang));
      add("radius", starRadius(n.star.R, lang));
      if (n.star.M)
        add("mass", num(n.star.M, n.star.M < 10 ? 2 : 0, lang) + " M☉");
      add("temp", num(n.star.T, 0, lang) + " K");
      add("spectral", n.star.sp);
      break;
    case "comet":
    case "interstellar":
    case "asteroid":
    case "tno": {
      const days = orbitDays(b),
        icy = n.kind === "comet" || n.kind === "interstellar";
      add(
        icy && n.body.dims === undefined ? "nucleus" : "size",
        sizeOf(b, F, lang),
      );
      if (icy) add("perihelion", num(b.q, b.q < 0.1 ? 4 : 2, lang) + " AU");
      else add("semiMajor", num(b.q / (1 - b.e), 2, lang) + " AU");
      if (n.kind === "interstellar")
        add(
          "vInf",
          num(29.785 * Math.sqrt((b.e - 1) / b.q), 0, lang) + " km/s",
        );
      else
        add("orbit", days < 1e5 * 365.25 ? period(days, F, lang) : F.veryLong);
      if (icy)
        add(
          "tp",
          jdToDate(perihelionNear(b, ctx.jd)).toISOString().slice(0, 10),
        );
      if (b.rotH) add("day", num(b.rotH, 1, lang) + " " + F.hours);
      add("ecc", num(b.e, b.e > 0.99 && b.e < 1.01 ? 4 : 3, lang));
      break;
    }
    case "shower": {
      const s = n.shower;
      add("peak", F.monthDay(...s.peak));
      add("zhr", F.perHour(s.zhr));
      add("entry", s.v + " km/s");
      add("parentBody", parentName);
      break;
    }
    case "remnant": {
      const r = n.remnant;
      add(
        "distance",
        num(+(dSunKm / KM_LY).toPrecision(2), 0, lang) + " " + F.ly,
      );
      const ly = (2 * r.pc * KM_PC) / KM_LY;
      add("size", "≈ " + num(ly, ly < 10 ? 1 : 0, lang) + " " + F.ly);
      add("seen", r.seen ? F.ad(r.seen) : F.unseen);
      break;
    }
    case "galaxy":
    case "globular":
      add("distance", fmtDist(dSunKm));
      add(
        "radius",
        n.info.radius >= KM_KPC
          ? num(n.info.radius / KM_KPC, 1, lang) + " kpc"
          : num(n.info.radius / KM_PC, 0, lang) + " pc",
      );
      break;
    case "hole":
    case "smbh": {
      const h = n.hole,
        big = n.kind === "smbh";
      add(
        "distance",
        big ? fmtDist(dSunKm) : num(dSunKm / KM_LY, 0, lang) + " " + F.ly,
      );
      add(big ? "mass" : "holeMass", sunMasses(h.mass, lang));
      if (h.orbit) {
        add("mateMass", sunMasses(h.mateMass, lang));
        add("apart", num(h.orbit.a, 2, lang) + " AU");
        add("orbit", period(h.orbit.P, F, lang));
      }
      const wide = 2 * SHADOW_RS * RS_KM * h.mass;
      add(
        "shadow",
        "≈ " +
          (big ? fmtDist(wide) : num(+wide.toPrecision(2), 0, lang) + " km"),
      );
      break;
    }
  }
  if (
    [
      "planet",
      "dwarf",
      "moon",
      "comet",
      "interstellar",
      "asteroid",
      "tno",
    ].includes(n.kind)
  )
    add(
      "fromSun",
      fmtDist(dSunKm) +
        (dSunKm > 0.1 * KM_AU ? " · " + lightTime(dSunKm, F, lang) : ""),
    );
  const src = n.hole ? n.hole.src[lang] : F.src[n.kind];
  if (src) add("source", src);
  return { type: F.types[n.kind] || "", rows: rows };
}

function sunMasses(m, lang) {
  if (m < 1e5) return num(m, m < 10 ? 2 : 1, lang) + " M☉";
  const p = Math.floor(Math.log10(m));
  const up = String(p).replace(/\d/g, (d) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[d]);
  return `≈ ${num(m / 10 ** p, 1, lang)} × 10${up} M☉`;
}

function starRadius(R, lang) {
  if (R < 0.05)
    return "≈ " + num(+(R * R_SUN_KM).toPrecision(2), 0, lang) + " km";
  return num(R, R < 10 ? 2 : R < 100 ? 1 : 0, lang) + " R☉";
}

function lightTime(km, F, lang) {
  const s = km / 299792.458;
  if (s < 3600) return num(s / 60, 1, lang) + " " + F.lightMin;
  return num(s / 3600, 1, lang) + " " + F.lightHr;
}
