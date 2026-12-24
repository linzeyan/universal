"""Fetch JPL Horizons reference positions used by test/horizons.test.js.

Usage: uv run --with truststore python -I scripts/data/horizons.py
Writes test/fixtures/horizons.json: heliocentric ecliptic J2000 vectors (AU) for
the planets (Earth = Earth-Moon barycenter) and the geocentric Moon, at fixed JDs,
plus a few comets and asteroids at dates near the epoch of their JPL elements.
Needs network access to ssd.jpl.nasa.gov. truststore makes Python use the macOS
keychain, which this machine needs to pass TLS verification.
"""

import json
import os
import urllib.parse
import urllib.request

try:
    import truststore

    truststore.inject_into_ssl()
except ImportError:
    pass

JDS = [2396758.5, 2433447.5, 2451545.0, 2461381.5, 2469807.5]
TARGETS = {
    "Mercury": ("199", "500@10"),
    "Venus": ("299", "500@10"),
    "Earth": ("3", "500@10"),
    "Mars": ("499", "500@10"),
    "Jupiter": ("599", "500@10"),
    "Saturn": ("699", "500@10"),
    "Uranus": ("799", "500@10"),
    "Neptune": ("899", "500@10"),
    "Moon": ("301", "500@399"),
}
SMALL = {
    "Halley": ("DES=1P;CAP;NOFRAG", [2446431.5, 2446470.5, 2446531.5]),
    "Encke": ("DES=2P;CAP;NOFRAG", [2460240.5, 2461041.5]),
    "Churyumov–Gerasimenko": ("DES=67P;CAP;NOFRAG", [2461041.5, 2461401.5]),
    "Tsuchinshan–ATLAS": ("DES=C/2023 A3;", [2460581.5, 2460781.5]),
    "ʻOumuamua": ("DES=1I;", [2458006.5, 2458206.5]),
    "3I/ATLAS": ("DES=3I;", [2460977.5, 2461341.5]),
    "Bennu": ("101955;", [2455562.5, 2457562.5]),
    "Sedna": ("90377;", [2451545.0, 2461381.5]),
}
URL = "https://ssd.jpl.nasa.gov/api/horizons.api"


def fetch(cmd, center, jds=JDS):
    q = {
        "format": "json",
        "COMMAND": f"'{cmd}'",
        "EPHEM_TYPE": "VECTORS",
        "CENTER": f"'{center}'",
        "TLIST": " ".join(f"'{j}'" for j in jds),
        "TLIST_TYPE": "JD",
        "REF_PLANE": "ECLIPTIC",
        "REF_SYSTEM": "J2000",
        "OUT_UNITS": "AU-D",
        "VEC_TABLE": "1",
        "CSV_FORMAT": "YES",
        "OBJ_DATA": "NO",
    }
    with urllib.request.urlopen(URL + "?" + urllib.parse.urlencode(q), timeout=60) as r:
        text = json.load(r)["result"]
    body = text.split("$$SOE")[1].split("$$EOE")[0]
    rows = []
    for line in body.strip().splitlines():
        f = [x.strip() for x in line.split(",")]
        rows.append({"jd": float(f[0]), "xyz": [float(f[2]), float(f[3]), float(f[4])]})
    assert len(rows) == len(jds), (cmd, len(rows))
    return rows


def main():
    out = {"source": URL, "frame": "ecliptic J2000, AU", "bodies": {}}
    for name, (cmd, center) in TARGETS.items():
        out["bodies"][name] = fetch(cmd, center)
        print(name, "ok")
    for name, (cmd, jds) in SMALL.items():
        out["bodies"][name] = fetch(cmd, "500@10", jds)
        print(name, "ok")
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    path = os.path.join(root, "test", "fixtures", "horizons.json")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        json.dump(out, f, indent=1)
    print("wrote", path)


if __name__ == "__main__":
    main()
