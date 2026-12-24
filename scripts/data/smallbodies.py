#!/usr/bin/env python3
"""Fetch orbital elements of famous comets and asteroids from the JPL Small-Body Database.

Usage: python3 -I scripts/data/smallbodies.py [--refresh]
Reads  the LIST below (JPL designation, names, kind).
Writes data/raw/about/sbdb/<designation>.json and .elements.txt (cached), src/data/smallbodies.json.
Sources: https://ssd-api.jpl.nasa.gov/doc/sbdb.html (sizes, rotation, approximate perihelion) and
https://ssd-api.jpl.nasa.gov/doc/horizons.html (osculating elements). The elements are taken at
NOW for short-period bodies and asteroids, and at the last perihelion for long-period and unbound
comets, so the unperturbed orbit is closest to the truth where people look at it.
"""
import json, os, re, subprocess, sys, urllib.parse

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
RAW = os.path.join(ROOT, "data", "raw", "about", "sbdb")
OUT = os.path.join(ROOT, "src", "data", "smallbodies.json")

NOW = 2461398.5  # 2026-12-24

# JPL designation | en | zh | kind | mean radius km used when JPL has no diameter | English Wikipedia title
LIST = """
1P|Halley|哈雷彗星|comet|5.5|Halley's Comet
2P|Encke|恩克彗星|comet|2.4|Comet Encke
9P|Tempel 1|坦普爾 1 號彗星|comet|3|Tempel 1
17P|Holmes|霍姆斯彗星|comet|1.7|Comet Holmes
8P|Tuttle|塔特爾彗星|comet|2.2|8P/Tuttle
21P|Giacobini–Zinner|賈可比尼－秦諾彗星|comet|1|21P/Giacobini–Zinner
55P|Tempel–Tuttle|坦普爾－塔特爾彗星|comet|1.8|55P/Tempel–Tuttle
62P|Tsuchinshan 1|紫金山一號彗星|comet|0.8|62P/Tsuchinshan
67P|Churyumov–Gerasimenko|丘留莫夫－格拉西緬科彗星|comet|1.7|67P/Churyumov–Gerasimenko
81P|Wild 2|維爾特 2 號彗星|comet|2|81P/Wild
96P|Machholz 1|梅克賀茲 1 號彗星|comet|3.2|96P/Machholz
103P|Hartley 2|哈特利 2 號彗星|comet|0.6|103P/Hartley
109P|Swift–Tuttle|斯威夫特－塔特爾彗星|comet|13|Comet Swift–Tuttle
C/1861 G1|Thatcher|佘契爾彗星|comet|1|C/1861 G1 (Thatcher)
C/1965 S1-A|Ikeya–Seki|池谷－關彗星|comet|4.4|Comet Ikeya–Seki
C/1995 O1|Hale–Bopp|海爾－博普彗星|comet|30|Comet Hale–Bopp
C/1996 B2|Hyakutake|百武彗星|comet|2.1|Comet Hyakutake
C/2006 P1|McNaught|麥克諾特彗星|comet|12|Comet McNaught
C/2011 W3|Lovejoy|洛夫喬伊彗星|comet|0.25|C/2011 W3 (Lovejoy)
C/2014 UN271|Bernardinelli–Bernstein|伯納迪內利－伯恩斯坦彗星|comet|69|C/2014 UN271 (Bernardinelli–Bernstein)
C/2020 F3|NEOWISE|新智彗星|comet|2.5|Comet NEOWISE
C/2023 A3|Tsuchinshan–ATLAS|紫金山－阿特拉斯彗星|comet|2.9|C/2023 A3 (Tsuchinshan–ATLAS)
C/2024 G3|ATLAS (2025)|阿特拉斯彗星（2025 大彗星）|comet|1|C/2024 G3 (ATLAS)
1I|ʻOumuamua|斥候星（ʻOumuamua）|interstellar|0.1|ʻOumuamua
2I|Borisov|鮑里索夫彗星|interstellar|0.4|2I/Borisov
3I|3I/ATLAS|3I/ATLAS|interstellar|0.3|3I/ATLAS
4|Vesta|灶神星|asteroid|261|4 Vesta
2|Pallas|智神星|asteroid|256|2 Pallas
3|Juno|婚神星|asteroid|123|3 Juno
10|Hygiea|健神星|asteroid|217|10 Hygiea
16|Psyche|靈神星|asteroid|111|16 Psyche
21|Lutetia|司琴星|asteroid|49|21 Lutetia
243|Ida|艾女星|asteroid|16|243 Ida
433|Eros|愛神星|asteroid|8.4|433 Eros
1125|China|中華星|asteroid|14|1125 China
3200|Phaethon|法厄同|asteroid|2.9|3200 Phaethon
4179|Toutatis|圖塔蒂斯|asteroid|1.2|4179 Toutatis
25143|Itokawa|糸川|asteroid|0.165|25143 Itokawa
65803|Didymos|迪迪莫斯|asteroid|0.38|65803 Didymos
99942|Apophis|毀神星（阿波菲斯）|asteroid|0.17|99942 Apophis
101955|Bennu|貝努|asteroid|0.245|101955 Bennu
162173|Ryugu|龍宮|asteroid|0.448|162173 Ryugu
196256|2003 EH1|2003 EH1|asteroid|1.3|(196256) 2003 EH1
469219|Kamoʻoalewa|震盪天星（Kamoʻoalewa）|asteroid|0.01|469219 Kamoʻoalewa
50000|Quaoar|創神星|tno|545|50000 Quaoar
90377|Sedna|賽德娜|tno|500|90377 Sedna
225088|Gonggong|共工星|tno|615|225088 Gonggong
486958|Arrokoth|天涯海角（Arrokoth）|tno|9|486958 Arrokoth
"""

# Sizes in km measured by spacecraft (or the light-curve model for ʻOumuamua) that JPL does not list.
DIMS = {
    "Churyumov–Gerasimenko": [4.34, 2.6, 2.12], "Arrokoth": [35.95, 19.9, 9.75], "Hartley 2": [2.33, 0.9, 0.9],
    "Wild 2": [5.5, 4, 3.3], "ʻOumuamua": [0.115, 0.111, 0.019],
}


def cached(path, refresh, args):
    if refresh or not os.path.exists(path):
        subprocess.run(["curl", "-fsS", "--retry", "3", "-m", "60", "-A", "universe-data-pipeline/1.0", "-o", path, *args], check=True)
    with open(path) as f:
        return f.read()


def get(des, refresh):
    path = os.path.join(RAW, re.sub(r"[^A-Za-z0-9]+", "_", des) + ".json")
    url = "https://ssd-api.jpl.nasa.gov/sbdb.api?" + urllib.parse.urlencode({"des": des, "phys-par": 1, "full-prec": 1})
    return json.loads(cached(path, refresh, [url]))


def is_long(el):
    return el["e"] >= 1 or el["q"] / (1 - el["e"]) > 7.4


def next_return(des, el, refresh):
    """Elements at the next perihelion. Jupiter shifts the period of these comets by a year or two each orbit."""
    guess = el["tp"] + 365.25 * (el["q"] / (1 - el["e"])) ** 1.5
    first = elements_at(des, round(guess) + 0.5, refresh)
    return elements_at(des, round(first["tp"]) + 0.5, refresh)


def osculating(des, kind, el, refresh):
    return elements_at(des, min(round(el["tp"]) + 0.5, NOW) if kind in ("comet", "interstellar") and is_long(el) else NOW, refresh)


def elements_at(des, epoch, refresh):
    if des.isdigit():
        cmd = des + ";"
    else:
        cmd = f"DES={des};" + ("CAP;NOFRAG" if des.endswith("P") else "")
    q = {"format": "text", "COMMAND": f"'{cmd}'", "EPHEM_TYPE": "ELEMENTS", "CENTER": "'500@10'", "TLIST": f"'{epoch}'",
         "TLIST_TYPE": "JD", "OBJ_DATA": "NO", "OUT_UNITS": "AU-D", "REF_PLANE": "ECLIPTIC"}
    path = os.path.join(RAW, re.sub(r"[^A-Za-z0-9]+", "_", des) + f".{epoch}.elements.txt")
    text = cached(path, refresh, ["-G", "https://ssd.jpl.nasa.gov/api/horizons.api"] + [a for k, v in q.items() for a in ("--data-urlencode", f"{k}={v}")])
    body = text.split("$$SOE")[1].split("$$EOE")[0]
    v = {k: float(x) for k, x in re.findall(r"(EC|QR|IN|OM|W|Tp)\s*=\s*([-+.\dE]+)", body)}
    return {"e": v["EC"], "q": v["QR"], "i": v["IN"], "node": v["OM"], "w": v["W"], "tp": v["Tp"], "epoch": epoch}


def main():
    os.makedirs(RAW, exist_ok=True)
    out, bad = [], 0
    for line in LIST.strip().split("\n"):
        des, en, zh, kind, r_km, wiki = line.split("|")
        try:
            d = get(des, "--refresh" in sys.argv)
            el = {x["name"]: float(x["value"]) for x in d["orbit"]["elements"] if x["value"] is not None}
            phys = {x["name"]: x["value"] for x in d.get("phys_par", [])}
            try:
                r = float(phys["diameter"]) / 2
            except (KeyError, ValueError):
                r = float(r_km)
            rec = {"en": en, "zh": zh, "kind": kind, "des": d["object"].get("des", des), "wiki": wiki,
                   **osculating(des, kind, el, "--refresh" in sys.argv), "radiusKm": round(r, 4)}
            ext = [float(v) for v in re.findall(r"[\d.]+", phys.get("extent") or "")]
            ext = DIMS.get(en, ext)
            if kind == "comet" and is_long(rec) and rec["e"] < 0.98:
                rec["next"] = next_return(des, rec, "--refresh" in sys.argv)
            if len(ext) == 2:
                ext.append(ext[1])
            if len(ext) == 3:
                rec["dims"] = ext
                rec["radiusKm"] = round((ext[0] * ext[1] * ext[2]) ** (1 / 3) / 2, 4)
            if "rot_per" in phys:
                try:
                    rec["rotH"] = float(phys["rot_per"])
                except ValueError:
                    pass
            out.append(rec)
            print(f"{en:26} next={rec.get('next', {}).get('tp')} e={rec['e']:.5f} q={rec['q']:.3f} tp={rec['tp']:.1f} epoch={rec['epoch']} R={rec['radiusKm']} jpl_diam={phys.get('diameter')} rot={rec.get('rotH')} extent={phys.get('extent')}")
        except Exception as ex:
            bad += 1
            print("FAILED", des, en, repr(ex))
    with open(OUT, "w") as f:
        json.dump(out, f, separators=(",", ":"), ensure_ascii=False)
    print("small bodies", len(out), "failed", bad)
    sys.exit(bad > 0)


main()
