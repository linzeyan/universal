#!/usr/bin/env python3
"""Build src/data/famous.json: the famous stars, tied to their row in src/data/stars.bin.

Usage: uv run --with numpy --with astropy python -I scripts/data/famous.py   (after build.py --only hyg and wiki.py)
Reads  scripts/data/stars.tsv, data/raw/hyg_v44.csv.gz, data/raw/about/wiki/wikitext.json, src/data/stars.bin.
Record: en zh cn des g(roups) i(row in stars.bin or null) pos([x,y,z] pc, only when it replaces HYG) mag bv
        sp T(K) R(R_sun, equatorial) Rp(polar, when measured) M(M_sun)
Radii, masses, temperatures and spectral types are the values in the Wikipedia infobox of each star
(see the article for the paper behind each one); OVERRIDE lists the ones set by hand and why.
"""
import csv, gzip, io, json, math, os, re
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
RAW = os.path.join(ROOT, "data", "raw")

# Stars HYG has no usable distance for (or a distance far from the modern value): distance pc, V, B-V.
SKY = {
    "Polis": (1500, 3.85, 0.22), "Trapezium": (410, 5.13, 0.02), "Wolf 359": (2.409, 13.507, 2.0),
    "TRAPPIST-1": (12.47, 18.8, 2.0), "Mu Cephei": (421, 4.08, 2.0), "Rho Cassiopeiae": (2810, 4.5, 1.26),
    "Eta Carinae": (2300, 4.2, 0.61), "P Cygni": (1610, 4.82, 0.42), "VY Canis Majoris": (1170, 7.95, 2.0),
    "UY Scuti": (1800, 9.0, 2.0), "Stephenson 2-18": (5800, 15.3, 2.0), "WOH G64": (50000, 18.2, 2.0),
    "R Sculptoris": (361, 6.7, 2.0), "CW Leonis": (94.7, 14.5, 2.0), "T Coronae Borealis": (916, 10.0, 1.34),
    "RS Puppis": (1910, 7.0, 1.5), "V838 Monocerotis": (5900, 15.6, 2.0), "HL Tauri": (140, 15.1, 0.92),
    "Tabby's Star": (443.6, 11.7, 0.557), "WR 124": (6378, 11.5, 0.69), "WR 140": (1518, 6.85, 0.4),
    "R136a1": (49970, 12.23, 0.03), "HDE 226868": (2220, 8.84, 0.73), "Gaia BH1's star": (478, 13.77, 0.8),
    "Vela Pulsar": (294, 23.6, -0.3), "PSR B1919+21": (300, 25.0, -0.3),
}
# HYG keeps the Hipparcos parallax, which is far off for these; distance pc from the article (Pleiades: cluster distance).
DIST = {
    "Alcyone": 136.2, "Maia": 136.2, "Merope": 136.2, "Atlas": 136.2, "Electra": 136.2, "Alnitak": 387, "Alnilam": 384,
    "Mintaka": 382, "Alniyat": 174, "Sadalmelik": 211.9, "Algenib": 143.9, "Zeta Ophiuchi": 135,
}
SOLAR_LT = lambda logl, t: 10 ** (logl / 2) * (5772 / t) ** 2
SOLAR_AD = lambda mas, pc: mas * pc * 0.10753
KM = 1 / 695700
OVERRIDE = {
    # Infobox uses a calculator template; same inputs, evaluated here.
    "Hadar": {"R": SOLAR_AD(0.77, 110.6)}, "Deneb": {"R": SOLAR_LT(5.03, 8900)},
    "Sadalmelik": {"R": SOLAR_AD(3.066, 211.9)}, "Sheratan": {"R": SOLAR_AD(1.0819, 18.27)},
    "Alpheratz": {"R": SOLAR_LT(2.2, 11950)}, "Avior": {"R": SOLAR_LT(3.91, 4460)},
    "Alnair": {"R": SOLAR_AD(1.17, 31.1)}, "Van Maanen's Star": {"R": SOLAR_LT(-3.79, 6130)},
    "Stephenson 2-18": {"R": SOLAR_LT(math.log10(321000), 3200)}, "CW Leonis": {"R": 3.9e8 * KM},
    # The infobox lists several components, a range or an oddly written number.
    "Toliman": {"sp": "K1V", "T": 5250, "R": 0.859, "M": 0.909},
    "Achernar": {"R": 9.16, "Rp": 6.78, "T": 14900}, "Betelgeuse": {"R": 764},
    "Alkes": {"T": 4691}, "35 Arietis": {"R": 3.0}, "Saiph": {"R": 13.5}, "Eta Carinae": {"R": 240, "sp": "LBV + O"},
    "Rho Cassiopeiae": {"T": 6000}, "Alnilam": {"R": 33.6, "Rp": 22.3}, "Naos": {"R": 13.72, "Rp": 11.25, "T": 40000},
    "Zeta Ophiuchi": {"R": 9.1, "Rp": 7.5, "T": 34300}, "Algol": {"sp": "B8V + K0IV"},
    "Trapezium": {"sp": "O6Vp + B0V"}, "HL Tauri": {"sp": "K5", "T": 4000, "R": 7, "M": 2.1},
    # Two-star systems where the O star, not the Wolf-Rayet star, gives most of the visible light.
    "Regor": {"sp": "WC8 + O7.5III", "R": 17, "T": 35000, "M": 28.5},
    "WR 140": {"sp": "WC7pd + O5.5", "R": 26, "T": 35000, "M": 29.3},
    # Neutron stars: canonical radius and mass.
    "Vela Pulsar": {"sp": "pulsar", "R": 12 * KM, "T": 1e6, "M": 1.4},
    "PSR B1919+21": {"sp": "pulsar", "R": 10 * KM, "T": 1e6, "M": 1.4},
    # Miller-Jones et al. 2021, the same solution as the black hole in src/holes.js.
    "Gaia BH1's star": {"sp": "G"}, "HDE 226868": {"R": 22.3, "T": 31138, "M": 40.6},
}
# Infobox spectral types that list a dispute or every component, cut to the main ones.
TYPE = {
    "Achernar": "B3 Vpe + A V", "Acrux": "B0.5 IV + B1 V", "Markab": "A0 IV", "Zeta Andromedae": "K1 III", "Adhara": "B2 II",
    "Acrab": "B1 V", "Deneb Algedi": "A7m III", "Alrescha": "A0p + A2m", "Mira": "M7 IIIe + DA", "Rho Cassiopeiae": "G2 0",
    "Almaaz": "F0 Iab + B5 V", "P Cygni": "B1–2 Ia-0ep", "VY Canis Majoris": "M3–M4.5", "UY Scuti": "M2–M4 Ia", "Pi1 Gruis": "S5,7 + G0 V",
    "V838 Monocerotis": "M7.5 I", "RS Puppis": "F9–G7 Ib", "Bellatrix": "B2 III", "Phact": "B9 Ve", "Alderamin": "A8 Vn",
    "Kapteyn's Star": "sdM1", "Capella": "G3 III", "Mizar": "A2 Vp", "Alcor": "A5 Vn", "Porrima": "F0 V + F0 V", "WOH G64": "M5–M7.5 I",
}


def clean(v):
    v = re.sub(r"<ref[^>]*?/>", "", v)
    v = re.sub(r"<ref.*?</ref>", "", v, flags=re.S)
    v = re.sub(r"<!--.*?(-->|$)", "", v, flags=re.S)
    v = re.sub(r"fmt\s*=\s*commas\|?|u\s*=\s*[^|}]*", "", v)
    v = v.replace("{{snd}}", " – ").replace("{{endash}}", "–")
    v = re.sub(r"\{\{(?:nowrap|nobr|val)\|([^{}]*)\}\}", lambda m: m.group(1).replace("|", " "), v, flags=re.I)
    v = re.sub(r"\{\{(?:efn|refn|sfn|cite|citation|r)\b[^{}]*(\}\}|$)", "", v, flags=re.I)
    v = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]*)\]\]", r"\1", v)
    v = re.sub(r"<[^>]+>", " ", v).replace("&nbsp;", " ").replace("''", "")
    return re.sub(r"\s+", " ", v).strip()


def infobox(text):
    d = {}
    for m in re.finditer(r"^\s*\|\s*([A-Za-z0-9_\- ]+?)\s*=(.*?)(?=^\s*\||^\s*\}\})", text, flags=re.S | re.M):
        k = m.group(1).strip().lower().replace(" ", "_")
        v = clean(m.group(2))
        if v and k not in d:
            d[k] = v
    return d


def nums(v):
    return [float(x) for x in re.findall(r"\d+(?:\.\d+)?", re.sub(r"(?<=\d),(?=\d{3})", "", v))]


def first(v):
    n = nums(v or "")
    return n[0] if n else None


def eq_polar(v):
    out = {}
    for x, tag in re.findall(r"(\d[\d,]*(?:\.\d+)?)[^()]*?\((equat\w*|pol\w*)\)", v or ""):
        out["eq" if tag.startswith("eq") else "po"] = float(x.replace(",", ""))
    return out


def sexa(text):
    ra = re.search(r"\{\{\s*(?:RA|right ascension)\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)\s*(?:\|\s*([\d.]+))?", text, flags=re.I)
    de = re.search(r"\{\{\s*(?:DEC|declination)\s*\|\s*([+\-−–]?)\s*([\d.]+)\s*\|\s*([\d.]+)\s*(?:\|\s*([\d.]+))?", text, flags=re.I)
    if not ra or not de:
        raise SystemExit("no coordinates in article")
    s = -1 if de.group(1) in ("-", "−", "–") else 1
    return ((float(ra.group(1)) + float(ra.group(2)) / 60 + float(ra.group(3) or 0) / 3600) * 15,
            s * (float(de.group(2)) + float(de.group(3)) / 60 + float(de.group(4) or 0) / 3600))


def gal_xyz(ra, dec, d):
    from astropy.coordinates import SkyCoord
    import astropy.units as u
    g = SkyCoord(ra=ra * u.deg, dec=dec * u.deg, frame="icrs").galactic
    l, b = g.l.rad, g.b.rad
    return [d * math.cos(b) * math.cos(l), d * math.cos(b) * math.sin(l), d * math.sin(b)]


def sig(x, n=4):
    return None if x is None else float(f"{x:.{n}g}")


def main():
    rows = list(csv.DictReader(io.TextIOWrapper(gzip.open(os.path.join(RAW, "hyg_v44.csv.gz")), encoding="utf-8")))
    keep = [r for r in rows if r["dist"] and 0 < float(r["dist"]) < 100000]
    order = np.argsort(np.array([float(r["mag"]) for r in keep]), kind="stable")
    row_of = {keep[o]["hip"]: i for i, o in enumerate(order) if keep[o]["hip"]}
    by_name = {keep[o]["proper"]: i for i, o in enumerate(order) if keep[o]["proper"]}
    by_hip = {r["hip"]: r for r in keep if r["hip"]}
    stars = np.fromfile(os.path.join(ROOT, "src", "data", "stars.bin"), "<f4").reshape(-1, 5)
    if len(stars) != len(keep):
        raise SystemExit("stars.bin does not match hyg_v44.csv.gz; run build.py --only hyg")
    wiki = json.load(open(os.path.join(RAW, "about", "wiki", "wikitext.json")))
    out = []
    for line in open(os.path.join(ROOT, "scripts", "data", "stars.tsv"), encoding="utf-8"):
        if not line.strip() or line[0] == "#":
            continue
        en, zh, cn, des, hip, groups, title = line.rstrip("\n").split("|")
        box = infobox(wiki[title])
        i = row_of.get(hip, by_name.get(en))
        rec = {"en": en, "zh": zh, "cn": cn, "des": des, "g": groups.split(","), "i": i}
        if en in SKY:
            d, mag, bv = SKY[en]
            rec["pos"] = [round(v, 5) for v in gal_xyz(*sexa(wiki[title]), d)]
        else:
            h = by_hip[hip]
            mag, bv = float(h["mag"]), float(h["ci"])
            got = float(np.linalg.norm(stars[i][:3]))
            if abs(got / float(h["dist"]) - 1) > 1e-3:
                raise SystemExit(f"{en}: row {i} of stars.bin is at {got} pc, HYG says {h['dist']}")
            if en in DIST:
                rec["pos"] = [round(float(v) * DIST[en] / got, 5) for v in stars[i][:3]]
        r, t = eq_polar(box.get("radius")), eq_polar(box.get("temperature"))
        rec.update(mag=mag, bv=bv, sp=re.sub(r"\{\{.*", "", box.get("class", "")).strip(),
                   T=sum(t.values()) / len(t) if t else first(box.get("temperature")),
                   R=r.get("eq") or first(box.get("radius")), M=first(box.get("mass")))
        if "po" in r and "eq" in r:
            rec["Rp"] = r["po"]
        rec.update(OVERRIDE.get(en, {}))
        rec["sp"] = TYPE.get(en, rec["sp"])
        for k in ("T", "R", "Rp", "M"):
            if k in rec:
                rec[k] = sig(rec[k])
        out.append(rec)
        print(f"{en:22} i={i} mag={mag} bv={bv} {rec['sp'][:34]:34} T={rec['T']} R={rec['R']} Rp={rec.get('Rp')} M={rec['M']}")
        if not rec["R"] or not rec["T"]:
            print("  !! missing", box.get("radius"), box.get("temperature"))
    path = os.path.join(ROOT, "src", "data", "famous.json")
    with open(path, "w") as f:
        json.dump(out, f, separators=(",", ":"), ensure_ascii=False)
    print("famous stars", len(out), "bytes", os.path.getsize(path))


main()
