#!/usr/bin/env python3
"""Convert the raw downloads in data/raw/ into the compact assets in src/data/.

Usage (after scripts/data/fetch.sh):
    uv run --with numpy --with pillow --with astropy python -I scripts/data/build.py [--only a,b] [--promote-restricted]

Steps (names for --only): gaia hyg harris localgroup galaxies cmb tex moons arms
Coordinates everywhere: galactic Cartesian, Sun at origin, X to the Galactic centre (l=0,b=0),
Y to l=90,b=0, Z to the north Galactic pole.
Outputs whose licence could not be confirmed (galaxies.bin) go to data/raw/restricted/ unless
--promote-restricted is given. See docs/data-sources.md.
"""
import argparse, csv, gzip, html, io, json, math, os, re, sys, tarfile
import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
RAW = os.path.join(ROOT, "data", "raw")
OUT = os.path.join(ROOT, "src", "data")
RESTRICTED = os.path.join(RAW, "restricted")
MANIFEST = {}
ARGS = None


def log(*a):
    print(*a, flush=True)


def gal_xyz(l_deg, b_deg, d):
    l, b = np.radians(l_deg), np.radians(b_deg)
    return d * np.cos(b) * np.cos(l), d * np.cos(b) * np.sin(l), d * np.sin(b)


def eq_to_gal(ra_deg, dec_deg):
    from astropy.coordinates import SkyCoord
    import astropy.units as u
    g = SkyCoord(ra=np.asarray(ra_deg) * u.deg, dec=np.asarray(dec_deg) * u.deg, frame="fk5").galactic
    return g.l.deg, g.b.deg


def write_json(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        json.dump(obj, f, separators=(",", ":"), ensure_ascii=False)


def note(name, **kw):
    MANIFEST.setdefault(name, {}).update(kw)


def roman_to_int(s):
    v = {"I": 1, "V": 5, "X": 10, "L": 50}
    t = 0
    for i, c in enumerate(s):
        t += -v[c] if i + 1 < len(s) and v[c] < v[s[i + 1]] else v[c]
    return t


# ---------------------------------------------------------------- 1. Gaia sky
def build_gaia():
    im = Image.open(os.path.join(RAW, "gaia_4k.png")).convert("RGB")
    log("gaia source", im.size)
    path = os.path.join(OUT, "gaia_sky.webp")
    chosen = None
    for width in (4000, 3000):
        img = im if width == im.width else im.resize((width, width // 2), Image.LANCZOS)
        for q in (85, 80, 75, 70, 65, 60, 55, 50):
            buf = io.BytesIO()
            img.save(buf, "WEBP", quality=q, method=6)
            if buf.tell() <= 3_000_000:
                chosen = (width, q, buf.getvalue())
                break
        if chosen:
            break
    width, q, data = chosen
    with open(path, "wb") as f:
        f.write(data)
    note("gaia_sky.webp", size=len(data), dims=f"{width}x{width // 2}", quality=q)
    log("gaia_sky.webp", width, q, len(data))


# ---------------------------------------------------------------- 2. HYG stars
def build_hyg():
    rows = list(csv.DictReader(io.TextIOWrapper(gzip.open(os.path.join(RAW, "hyg_v44.csv.gz")), encoding="utf-8")))
    n_raw = len(rows)
    keep = []
    for r in rows:
        try:
            d = float(r["dist"])
        except ValueError:
            continue
        if d <= 0 or d >= 100000:
            continue
        keep.append(r)
    ra = np.array([float(r["ra"]) * 15.0 for r in keep])
    dec = np.array([float(r["dec"]) for r in keep])
    dist = np.array([float(r["dist"]) for r in keep])
    mag = np.array([float(r["mag"]) for r in keep])
    absmag = np.array([float(r["absmag"]) for r in keep])
    ci = np.array([float(r["ci"]) if r["ci"].strip() != "" else 0.65 for r in keep])
    l, b = eq_to_gal(ra, dec)
    x, y, z = gal_xyz(l, b, dist)
    order = np.argsort(mag, kind="stable")
    arr = np.stack([x, y, z, absmag, ci], axis=1)[order].astype("<f4")
    path = os.path.join(OUT, "stars.bin")
    arr.tofile(path)
    names = []
    for new_i, old_i in enumerate(order):
        p = keep[old_i]["proper"].strip()
        if p:
            names.append({"i": new_i, "n": p})
    write_json(os.path.join(OUT, "stars_names.json"), names)
    note("stars.bin", size=os.path.getsize(path), raw=n_raw, kept=len(keep), floats_per_star=5)
    note("stars_names.json", size=os.path.getsize(os.path.join(OUT, "stars_names.json")), count=len(names))
    log("stars", n_raw, "->", len(keep), "named", len(names))


# ---------------------------------------------------------------- 3. Harris globulars
def build_harris():
    L = open(os.path.join(RAW, "mwgc.dat"), encoding="latin-1").read().split("\n")

    def block(header_key):
        i = [k for k, s in enumerate(L) if s.strip().startswith("ID") and header_key in s][0]
        out = []
        for s in L[i + 1:]:
            if not s.strip():
                if out:
                    break
                continue
            out.append(s)
        return out

    def num(s):
        s = s.strip()
        try:
            return float(s)
        except ValueError:
            return None

    p1, p2, p3 = block("R_Sun"), block("M_V,t"), block("r_h")
    mv = {s[:12].strip(): num(s[46:54]) for s in p2}
    rh = {s[:12].strip(): num(s[64:70]) for s in p3}
    out = []
    for s in p1:
        cid = s[:11].strip()
        name = s[11:24].strip() or cid
        t = s[24:].split()
        l, b, dist = float(t[6]), float(t[7]), float(t[8])
        x, y, z = gal_xyz(l, b, dist)
        out.append({
            "id": cid, "name": name,
            "x": round(float(x), 3), "y": round(float(y), 3), "z": round(float(z), 3),
            "Mv": mv.get(cid), "rh": rh.get(cid), "dist_kpc": dist,
        })
    path = os.path.join(OUT, "globulars.json")
    write_json(path, out)
    note("globulars.json", size=os.path.getsize(path), count=len(out))
    log("globulars", len(out), "missing Mv", sum(o["Mv"] is None for o in out), "missing rh", sum(o["rh"] is None for o in out))


# ---------------------------------------------------------------- 4. Local Group
def lg_key(name, vizier):
    s = re.sub(r"^\*", "", name)
    if vizier:
        s = re.sub(r"\([^)]{4,}\)", "", s)
        s = re.sub(r"\((I|II|III|IV|V|VI|VII|VIII|IX|X)\)", r" \1", s)
        toks = s.split()
        if toks and re.fullmatch(r"[IVX]+", toks[-1]) and len(toks) > 1:
            toks[-1] = str(roman_to_int(toks[-1]))
        s = " ".join(toks)
    else:
        m = re.fullmatch(r"Andromeda([IVX]+)", s)
        if m:
            s = f"Andromeda{roman_to_int(m.group(1))}"
    return re.sub(r"[^a-z0-9]", "", s.lower())


def pretty_name(raw):
    s = raw.lstrip("*")
    special = {"SagittariusdSph": "Sagittarius dSph", "SagittariusdIrr": "Sagittarius dIrr", "PegasusdIrr": "Pegasus dIrr",
               "Triangulum": "Triangulum (M33)", "ComaBerenices": "Coma Berenices"}
    if s in special:
        return special[s]
    s = re.sub(r"\((\d)\)", r"\1", s)
    s = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", s)
    s = re.sub(r"(?<=[A-Za-z])(\d)$", lambda m: " " + ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"][int(m.group(1))], s)
    return s


def sexa(s, hours):
    from astropy.coordinates import Angle
    import astropy.units as u
    s = s.strip().replace(" ", ":")
    return float(Angle(s, unit=u.hourangle if hours else u.deg).deg)


def build_localgroup():
    from astropy.io import fits
    import warnings
    warnings.simplefilter("ignore")
    d = fits.open(os.path.join(RAW, "NearbyGalaxies_Jan2021_PUBLIC.fits"))[1].data
    viz = {}
    rows = [l.rstrip("\n").split("\t") for l in open(os.path.join(RAW, "mcconnachie2012.tsv"), encoding="utf-8") if l.strip() and not l.startswith("#")]
    hdr = rows[0]
    for r in rows[2:]:
        rec = dict(zip(hdr, [c.strip() for c in r]))
        viz[lg_key(rec["Name"], True)] = rec
    out, diffs = [], []
    seen = set()
    for r in d:
        raw = str(r["GalaxyName"]).strip()
        key = lg_key(raw, False)
        v = viz.get(key)
        seen.add(key)
        dmod, vmag, ebv, rh = float(r["dmod"]), float(r["Vmag"]), float(r["EB-V"]), float(r["rh"])
        dist_kpc = 10 ** ((dmod + 5) / 5) / 1000
        mv = vmag - dmod if vmag < 900 else None
        if v and v["VMag"] and mv is not None:
            diffs.append(mv - float(v["VMag"]))
        name = pretty_name(raw)
        if v:
            name = re.sub(r"\s*\([^)]{4,}\)", "", v["Name"]).strip()
            name = re.sub(r"\((I|II|III|IV|V)\)", r"\1", name)
            name = re.sub(r"\s+-", "-", name)
            if v["Name"] == "Triangulum":
                name = "Triangulum (M33)"
        ra, dec = sexa(str(r["RA"]), True), sexa(str(r["Dec"]), False)
        l, b = eq_to_gal(ra, dec)
        l, b = float(l), float(b)
        x, y, z = gal_xyz(l, b, dist_kpc)
        item = {"name": name, "l": round(l, 3), "b": round(b, 3), "dist_kpc": round(dist_kpc, 2),
                "x": round(float(x), 3), "y": round(float(y), 3), "z": round(float(z), 3),
                "Mv": round(mv, 2) if mv is not None else None}
        if rh < 900:
            item["rh_pc"] = round(math.radians(rh / 60.0) * dist_kpc * 1000, 1)
        if v and v["MType"] and v["MType"] != "????":
            item["type"] = v["MType"]
        out.append(item)
    for key, v in viz.items():
        if key in seen or v["Name"] == "The Galaxy" or not v["D"]:
            continue
        ra, dec = sexa(v["RAJ2000"], True), sexa(v["DEJ2000"], False)
        l, b = eq_to_gal(ra, dec)
        l, b = float(l), float(b)
        dist_kpc = float(v["D"])
        x, y, z = gal_xyz(l, b, dist_kpc)
        name = "Andromeda (M31)" if v["Name"] == "Andromeda" else v["Name"]
        mv = float(v["VMag"]) if v["VMag"] else None
        item = {"name": name, "l": round(l, 3), "b": round(b, 3), "dist_kpc": dist_kpc,
                "x": round(float(x), 3), "y": round(float(y), 3), "z": round(float(z), 3), "Mv": mv}
        if v["R1"]:
            item["rh_pc"] = round(math.radians(float(v["R1"]) / 60.0) * dist_kpc * 1000, 1)
        if v["MType"]:
            item["type"] = v["MType"]
        out.append(item)
        log("added from 2012 table only:", name, dist_kpc)
    out.sort(key=lambda o: o["dist_kpc"])
    path = os.path.join(OUT, "localgroup.json")
    write_json(path, out)
    note("localgroup.json", size=os.path.getsize(path), count=len(out), raw_cadc=len(d), raw_vizier=len(viz),
         typed=sum("type" in o for o in out))
    log("localgroup", len(out), "typed", sum("type" in o for o in out))
    if diffs:
        diffs = np.array(diffs)
        log("Mv (V-dmod) minus 2012 VMag: n=%d median=%.2f max|d|=%.2f" % (len(diffs), np.median(diffs), np.abs(diffs).max()))


# ---------------------------------------------------------------- 5. 2MRS galaxies
V_CMB_KMS, L_APEX, B_APEX = 369.82, 264.021, 48.253  # Planck 2018 CMB dipole (Planck 2018 I, A&A 641, A1)
H0 = 70.0


def build_galaxies():
    rows = [l.rstrip("\n").split("\t") for l in open(os.path.join(RAW, "2mrs.tsv"), encoding="utf-8") if l.strip() and not l.startswith("#")]
    hdr = rows[0]
    ix = {k: i for i, k in enumerate(hdr)}
    recs = [r for r in rows[2:] if len(r) == len(hdr)]
    n_raw = len(recs)
    ok = [r for r in recs if r[ix["cz"]].strip() and r[ix["Ktmag"]].strip()]
    ra = np.array([float(r[ix["RAJ2000"]]) for r in ok])
    dec = np.array([float(r[ix["DEJ2000"]]) for r in ok])
    kt = np.array([float(r[ix["Ktmag"]]) for r in ok])
    cz_hel = np.array([float(r[ix["cz"]]) for r in ok])
    ttype = []
    for r in ok:
        t = r[ix["type"]][:2].strip()
        try:
            v = int(t)
        except ValueError:
            v = 99
        ttype.append(v if -6 <= v <= 10 else 99)
    ttype = np.array(ttype, dtype=float)
    l, b = eq_to_gal(ra, dec)
    lr, br, la, ba = np.radians(l), np.radians(b), math.radians(L_APEX), math.radians(B_APEX)
    cos_th = np.sin(br) * math.sin(ba) + np.cos(br) * math.cos(ba) * np.cos(lr - la)
    cz = cz_hel + V_CMB_KMS * cos_th
    sel = cz >= 500
    d_mpc = cz[sel] / H0
    x, y, z = gal_xyz(l[sel], b[sel], d_mpc)
    absk = kt[sel] - 5 * np.log10(d_mpc * 1e6) + 5
    arr = np.stack([x, y, z, absk, ttype[sel]], axis=1).astype("<f4")
    outdir = OUT if ARGS.promote_restricted else RESTRICTED
    os.makedirs(outdir, exist_ok=True)
    path = os.path.join(outdir, "galaxies.bin")
    arr.tofile(path)
    note("galaxies.bin", size=os.path.getsize(path), raw=n_raw, with_cz_and_K=len(ok), kept=int(sel.sum()), dropped_cz_lt_500=int((~sel).sum()), path=path)
    log("galaxies", n_raw, "->", int(sel.sum()), "written to", path)


# ---------------------------------------------------------------- 6. Planck CMB
def spread_bits(v):
    v = v.astype(np.int64)
    v = (v | (v << 16)) & 0x0000FFFF0000FFFF
    v = (v | (v << 8)) & 0x00FF00FF00FF00FF
    v = (v | (v << 4)) & 0x0F0F0F0F0F0F0F0F
    v = (v | (v << 2)) & 0x3333333333333333
    v = (v | (v << 1)) & 0x5555555555555555
    return v


def ang2pix_nest(nside, theta, phi):
    z = np.cos(theta)
    za = np.abs(z)
    tt = np.mod(phi, 2 * np.pi) / (np.pi / 2)
    face = np.zeros(z.shape, dtype=np.int64)
    ix = np.zeros(z.shape, dtype=np.int64)
    iy = np.zeros(z.shape, dtype=np.int64)
    eq = za <= 2.0 / 3.0
    t1 = nside * (0.5 + tt[eq])
    t2 = nside * z[eq] * 0.75
    jp = (t1 - t2).astype(np.int64)
    jm = (t1 + t2).astype(np.int64)
    ifp, ifm = jp // nside, jm // nside
    face[eq] = np.where(ifp == ifm, ifp | 4, np.where(ifp < ifm, ifp, ifm + 8))
    ix[eq] = jm & (nside - 1)
    iy[eq] = nside - (jp & (nside - 1)) - 1
    po = ~eq
    ntt = np.minimum(tt[po].astype(np.int64), 3)
    tp = tt[po] - ntt
    tmp = nside * np.sqrt(3 * (1 - za[po]))
    jp = np.minimum((tp * tmp).astype(np.int64), nside - 1)
    jm = np.minimum(((1 - tp) * tmp).astype(np.int64), nside - 1)
    north = z[po] >= 0
    face[po] = np.where(north, ntt, ntt + 8)
    ix[po] = np.where(north, nside - jm - 1, jp)
    iy[po] = np.where(north, nside - jp - 1, jm)
    return face * nside * nside + spread_bits(ix) + (spread_bits(iy) << 1)


PLANCK_STOPS = [(0.0, (0, 0, 255)), (1 / 6, (0, 112, 255)), (2 / 6, (0, 221, 255)), (0.5, (255, 237, 217)),
                (4 / 6, (255, 180, 0)), (5 / 6, (255, 75, 0)), (1.0, (100, 0, 0))]


def planck_cmap(t):
    t = np.clip(t, 0, 1)
    xs = [s[0] for s in PLANCK_STOPS]
    return np.stack([np.interp(t, xs, [s[1][c] for s in PLANCK_STOPS]) for c in range(3)], axis=-1)


def build_cmb(width=2048, ss=4, range_uk=300.0):
    from astropy.io import fits
    import warnings
    warnings.simplefilter("ignore")
    h = fits.open(os.path.join(RAW, "planck_smica_2048.fits"), memmap=True)
    tab = h[1]
    names = tab.columns.names
    col = "I_STOKES_INP" if "I_STOKES_INP" in names else "I_STOKES"
    hdr = tab.header
    log("planck", col, hdr.get("COORDSYS"), hdr.get("ORDERING"), hdr.get("NSIDE"), hdr.get("TUNIT1"))
    assert hdr["ORDERING"].strip() == "NESTED" and hdr["COORDSYS"].strip() == "GALACTIC" and hdr["NSIDE"] == 2048
    m = np.asarray(tab.data[col], dtype=np.float32).reshape(-1)
    nside = 2048
    assert m.size == 12 * nside * nside
    height = width // 2
    W, H = width * ss, height * ss
    sky = np.empty((height, width), dtype=np.float32)
    uu = (np.arange(W) + 0.5) / W
    lon = np.radians(180.0 - 360.0 * uu)
    for j0 in range(0, height, 64):
        j1 = min(j0 + 64, height)
        vv = (np.arange(j0 * ss, j1 * ss) + 0.5) / H
        lat = np.radians(90.0 - 180.0 * vv)
        LON, LAT = np.meshgrid(lon, lat)
        pix = ang2pix_nest(nside, np.pi / 2 - LAT, LON)
        vals = m[pix].reshape(j1 - j0, ss, width, ss).mean(axis=(1, 3))
        sky[j0:j1] = vals
    uk = sky * 1e6
    rgb = planck_cmap(0.5 + 0.5 * uk / range_uk).astype(np.uint8)
    img = Image.fromarray(rgb, "RGB")
    path = os.path.join(OUT, "cmb.webp")
    for q in (90, 85, 80, 75, 70):
        img.save(path, "WEBP", quality=q, method=6)
        if os.path.getsize(path) <= 1_500_000:
            break
    np.save(os.path.join(RAW, "cmb_uk_equirect.npy"), uk)
    note("cmb.webp", size=os.path.getsize(path), dims=f"{width}x{height}", quality=q, column=col,
         stats_uK=[float(uk.min()), float(uk.std()), float(uk.max())])
    log("cmb", path, os.path.getsize(path), "std uK", float(uk.std()))


# ---------------------------------------------------------------- 7. Textures
TEX = [("2k_sun.jpg", "sun.jpg"), ("2k_mercury.jpg", "mercury.jpg"), ("2k_venus_atmosphere.jpg", "venus_atmosphere.jpg"),
       ("2k_earth_daymap.jpg", "earth_day.jpg"), ("2k_earth_nightmap.jpg", "earth_night.jpg"),
       ("2k_earth_clouds.jpg", "earth_clouds.jpg"), ("2k_moon.jpg", "moon.jpg"), ("2k_mars.jpg", "mars.jpg"),
       ("2k_jupiter.jpg", "jupiter.jpg"), ("2k_saturn.jpg", "saturn.jpg"), ("2k_uranus.jpg", "uranus.jpg"),
       ("2k_neptune.jpg", "neptune.jpg")]


def build_tex(quality=80):
    od = os.path.join(OUT, "tex")
    os.makedirs(od, exist_ok=True)
    total, files = 0, {}
    for src, dst in TEX:
        im = Image.open(os.path.join(RAW, "tex", src)).convert("RGB")
        a = np.asarray(im, dtype=np.int16)
        gray = np.abs(a[..., 0] - a[..., 1]).max() <= 2 and np.abs(a[..., 1] - a[..., 2]).max() <= 2
        if gray:
            im = im.convert("L")
        p = os.path.join(od, dst)
        im.save(p, "JPEG", quality=quality, optimize=True, progressive=True)
        files[dst] = os.path.getsize(p)
        total += files[dst]
        if gray:
            log("  grayscale jpeg:", dst)
    ring = Image.open(os.path.join(RAW, "tex", "2k_saturn_ring_alpha.png"))
    p = os.path.join(od, "saturn_ring.png")
    ring.save(p, "PNG", optimize=True)
    files["saturn_ring.png"] = os.path.getsize(p)
    total += files["saturn_ring.png"]
    note("tex/", size=total, files=files, jpeg_quality=quality)
    log("tex total", total)


# ---------------------------------------------------------------- 8. JPL moons
MOONS = {
    "Earth": ["Moon"], "Mars": ["Phobos", "Deimos"], "Jupiter": ["Io", "Europa", "Ganymede", "Callisto"],
    "Saturn": ["Mimas", "Enceladus", "Tethys", "Dione", "Rhea", "Titan", "Iapetus"],
    "Uranus": ["Miranda", "Ariel", "Umbriel", "Titania", "Oberon"], "Neptune": ["Triton"], "Pluto": ["Charon"],
}


def table_rows(htm, table_id):
    i = htm.index(f'id="{table_id}"')
    j = htm.index("</table>", i)
    body = htm[i:j]
    rows = []
    for tr in re.findall(r"<tr>(.*?)</tr>", body, flags=re.S):
        cells = [html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", c))).strip() for c in re.findall(r"<td[^>]*>(.*?)</td>", tr, flags=re.S)]
        if cells:
            rows.append(cells)
    return rows


def epoch_to_jd(s):
    m = re.fullmatch(r"(\d{4})-(\d{2})-(\d{2})(\.\d+)?", s)
    y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
    frac = float(m.group(4) or 0)
    a = (14 - mo) // 12
    yy, mm = y + 4800 - a, mo + 12 * a - 3
    jdn = d + (153 * mm + 2) // 5 + 365 * yy + yy // 4 - yy // 100 + yy // 400 - 32045
    return jdn - 0.5 + frac


def fnum(s):
    s = s.strip().rstrip(".")
    try:
        return float(s)
    except ValueError:
        return None


def build_moons():
    elem = table_rows(open(os.path.join(RAW, "jpl_sat_elem.html"), encoding="utf-8").read(), "sat_elem")
    phys = table_rows(open(os.path.join(RAW, "jpl_sat_phys_par.html"), encoding="utf-8").read(), "sat_phys_par")
    radius = {}
    for c in phys:
        if len(c) > 4 and c[4].split() and fnum(c[4].split()[0]) is not None:
            radius.setdefault(c[1], fnum(c[4].split()[0]))
    out = []
    for parent, names in MOONS.items():
        for nm in names:
            rs = [c for c in elem if c[1] == parent and c[2] == nm]
            assert len(rs) == 1, (nm, len(rs))
            c = rs[0]
            frame = c[5]
            laplace = frame.lower().startswith("laplace")
            item = {"parent": parent, "name": nm, "a_km": fnum(c[7]), "e": fnum(c[8]), "i_deg": fnum(c[11]),
                    "node_deg": fnum(c[12]), "w_deg": fnum(c[9]), "M_deg": fnum(c[10]), "P_days": fnum(c[13]),
                    "epoch_jd": epoch_to_jd(c[6]), "ref_plane": frame, "radius_km": radius.get(nm)}
            if laplace:
                item["laplace_pole_ra_deg"] = fnum(c[16])
                item["laplace_pole_dec_deg"] = fnum(c[17])
                item["laplace_tilt_deg"] = fnum(c[18])
            out.append(item)
    path = os.path.join(OUT, "moons.json")
    write_json(path, out)
    note("moons.json", size=os.path.getsize(path), count=len(out), raw_rows=len(elem))
    log("moons", len(out), "frames", sorted({o["ref_plane"] for o in out}))


# ---------------------------------------------------------------- 9. Reid 2019 spiral arms
def build_arms():
    tex = ""
    with tarfile.open(os.path.join(RAW, "reid2019_src.tar.gz")) as t:
        for m in t.getmembers():
            if m.name.endswith("Reid_arXiv.tex"):
                tex = t.extractfile(m).read().decode("utf-8", "replace")
    i = tex.index("\\tablecaption{Spiral Arm Characteristics}")
    s = tex.index("\\startdata", i)
    e = tex.index("\\enddata", s)
    arms = []

    def n(c):
        c = re.split(r"\\pm", c)[0]
        return float(c.replace("\\p", "").replace("$", "").replace("~", "").strip())

    for line in tex[s + len("\\startdata"):e].split("\\\\"):
        cells = [c.strip() for c in line.split("&")]
        if len(cells) < 9:
            continue
        rng = cells[3].replace("\\p", "").replace("$", "").replace("~", "").replace(" ", "").split("\\rightarrow")
        arms.append({"name": cells[0], "n_sources": int(cells[1]),
                     "l_tangency_deg": None if cells[2].strip("$ ") == "..." else float(cells[2]),
                     "beta_min": float(rng[0]), "beta_max": float(rng[1]),
                     "beta_kink_deg": n(cells[4]), "R_kink_kpc": n(cells[5]),
                     "psi_lt_deg": n(cells[6]), "psi_gt_deg": n(cells[7]), "width_kpc": n(cells[8])})
    assert len(arms) == 7, arms
    obj = {
        "source": "Reid et al. 2019, ApJ 885, 131 (arXiv:1910.03357), Table 2",
        "model": "ln(R/R_kink) = -(beta - beta_kink) * tan(psi); psi = psi_lt for beta <= beta_kink, psi_gt for beta > beta_kink",
        "beta_convention": "Galactocentric azimuth in degrees: 0 toward the Sun, increasing in the direction of Galactic rotation (clockwise seen from the north Galactic pole)",
        "R0_kpc": 8.15, "R0_err_kpc": 0.15, "Theta0_kms": 236, "Theta0_err_kms": 7, "Zsun_pc": 5.5, "Zsun_err_pc": 5.8,
        "arm_width_pc_at_R": {"w0_pc": 336, "R_ref_kpc": 8.15, "slope_pc_per_kpc": 36},
        "bar": None,
        "arms": arms,
    }
    path = os.path.join(OUT, "mw_arms.json")
    write_json(path, obj)
    note("mw_arms.json", size=os.path.getsize(path), count=len(arms))
    log("arms", [a["name"] for a in arms])


STEPS = {"gaia": build_gaia, "hyg": build_hyg, "harris": build_harris, "localgroup": build_localgroup,
         "galaxies": build_galaxies, "cmb": build_cmb, "tex": build_tex, "moons": build_moons, "arms": build_arms}


def main():
    global ARGS
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default=",".join(STEPS))
    ap.add_argument("--promote-restricted", action="store_true")
    ARGS = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)
    mpath = os.path.join(RAW, "logs", "manifest.json")
    if os.path.exists(mpath):
        MANIFEST.update(json.load(open(mpath)))
    fail = 0
    for name in ARGS.only.split(","):
        try:
            STEPS[name]()
        except Exception as ex:
            import traceback
            traceback.print_exc()
            log("STEP FAILED:", name, ex)
            fail += 1
    os.makedirs(os.path.dirname(mpath), exist_ok=True)
    json.dump(MANIFEST, open(mpath, "w"), indent=1)
    log("build done, failures =", fail)
    sys.exit(1 if fail else 0)


if __name__ == "__main__":
    main()
