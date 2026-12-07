#!/usr/bin/env python3
"""Print sanity checks for the files produced by build.py.

Usage: uv run --with numpy python -I scripts/data/check.py
Reads src/data/ (and data/raw/restricted/galaxies.bin when galaxies.bin is not promoted).
Exits 1 if any assertion fails.
"""
import json, math, os, sys
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
SRC = os.path.join(ROOT, "src", "data")
fails = []


def check(label, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + label + (" : " + detail if detail else ""))
    if not ok:
        fails.append(label)


stars = np.fromfile(os.path.join(SRC, "stars.bin"), dtype="<f4").reshape(-1, 5)
names = json.load(open(os.path.join(SRC, "stars_names.json")))
sirius = next(n["i"] for n in names if n["n"] == "Sirius")
x, y, z, am, ci = stars[sirius]
d = math.sqrt(x * x + y * y + z * z)
print(f"Sirius: index={sirius} xyz=({x:.3f},{y:.3f},{z:.3f}) pc  |d|={d:.3f}  absmag={am:.2f}  ci={ci:.3f}  (stars total {len(stars)})")
check("Sirius ~2.64 pc, absmag ~1.4, galactic l~227 b~-9", abs(d - 2.64) < 0.05 and abs(am - 1.43) < 0.1
      and abs(math.degrees(math.atan2(y, x)) % 360 - 227.2) < 0.5 and abs(math.degrees(math.asin(z / d)) + 8.9) < 0.5)
app = stars[:, 3] + 5 * np.log10(np.sqrt((stars[:, :3] ** 2).sum(1)) / 10)
viol = np.maximum.accumulate(app) - app
check("stars sorted by apparent mag (recomputed from absmag+dist, tolerance 0.5 mag; HYG mag and absmag/dist disagree slightly for some stars)", float(viol.max()) < 0.5, f"max violation {viol.max():.3f} mag")

lg = json.load(open(os.path.join(SRC, "localgroup.json")))
by = {g["name"]: g for g in lg}
m31 = by["Andromeda (M31)"]
print(f"M31: dist={m31['dist_kpc']} kpc  l={m31['l']} b={m31['b']}  xyz=({m31['x']},{m31['y']},{m31['z']})")
check("M31 ~783 kpc at l~121.2 b~-21.6", abs(m31["dist_kpc"] - 783) < 5 and abs(m31["l"] - 121.17) < 0.1 and abs(m31["b"] + 21.57) < 0.1)
for nm, dd in (("Triangulum (M33)", 809), ("LMC", 50), ("SMC", 62), ("Sagittarius dSph", 26)):
    g = by[nm]
    check(f"{nm} present, dist {g['dist_kpc']} kpc", abs(g["dist_kpc"] - dd) < 0.1 * dd)

gc = json.load(open(os.path.join(SRC, "globulars.json")))
tuc = next(g for g in gc if g["id"] == "NGC 104")
print(f"47 Tuc: dist={tuc['dist_kpc']} kpc xyz=({tuc['x']},{tuc['y']},{tuc['z']}) Mv={tuc['Mv']} rh={tuc['rh']} arcmin")
check("47 Tuc 4.5 kpc, Mv -9.42, rh 3.17", tuc["dist_kpc"] == 4.5 and tuc["Mv"] == -9.42 and tuc["rh"] == 3.17)

moons = json.load(open(os.path.join(SRC, "moons.json")))
moon = next(m for m in moons if m["name"] == "Moon")
print(f"Moon: a_km={moon['a_km']} e={moon['e']} i={moon['i_deg']} P={moon['P_days']} ref_plane={moon['ref_plane']} r={moon['radius_km']}")
check("Moon a = 384400 km", moon["a_km"] == 384400.0)

gpath = os.path.join(SRC, "galaxies.bin")
if not os.path.exists(gpath):
    gpath = os.path.join(ROOT, "data", "raw", "restricted", "galaxies.bin")
if os.path.exists(gpath):
    g = np.fromfile(gpath, dtype="<f4").reshape(-1, 5)
    r = np.sqrt((g[:, :3] ** 2).sum(1))
    l = np.degrees(np.arctan2(g[:, 1], g[:, 0])) % 360
    b = np.degrees(np.arcsin(g[:, 2] / r))
    ang = np.degrees(np.arccos(np.clip(np.sin(np.radians(b)) * math.sin(math.radians(75)) + np.cos(np.radians(b)) * math.cos(math.radians(75)) * np.cos(np.radians(l - 280)), -1, 1)))
    near = ang < 10
    ang2 = np.degrees(np.arccos(np.clip(np.sin(np.radians(b)) * math.sin(math.radians(-75)) + np.cos(np.radians(b)) * math.cos(math.radians(-75)) * np.cos(np.radians(l - 100)), -1, 1)))
    anti = int(((ang2 < 10) & (r < 30)).sum())
    nearv = int(((ang < 10) & (r < 30)).sum())
    print(f"2MRS ({gpath}): {len(g)} galaxies, distance median {np.median(r):.1f} Mpc max {r.max():.0f} Mpc; "
          f"within 10 deg of (l=280,b=75): {int(near.sum())} galaxies (median d {np.median(r[near]):.1f} Mpc); "
          f"d<30 Mpc within 10 deg of Virgo: {nearv}; same cone around opposite point (l=100,b=-75): {anti}")
    check("Virgo direction: d<30 Mpc galaxies over-dense vs antipode (>2x)", nearv > 2 * anti)
else:
    print("galaxies.bin not found")

total = 0
print("--- src/data sizes")
for dp, _, fs in os.walk(SRC):
    for f in sorted(fs):
        p = os.path.join(dp, f)
        total += os.path.getsize(p)
        print(f"{os.path.getsize(p):>10,}  {os.path.relpath(p, SRC)}")
print(f"{total:>10,}  TOTAL src/data  (x4/3 when base64-inlined = {total * 4 // 3:,})")
sys.exit(1 if fails else 0)
