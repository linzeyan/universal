#!/usr/bin/env python3
"""Fetch the photographs listed in photos.tsv and pack them for the cards.

Usage: uv run --with pillow --with numpy --with scipy python -I scripts/data/photos.py [id-substring ...]
Reads  photos.tsv, src/data/stars.bin, src/data/famous.json.
Writes data/raw/photos/ (metadata and originals, cached), src/data/photos/<key>.avif, src/data/photos.json.
With arguments only the matching rows are encoded again; photos.json always covers every row.

Only free licences are accepted (public domain, CC0, CC BY, CC BY-SA, Free Art License).
On the constellation wide fields the position of each star is found by matching the bright stars in the
picture against the HYG catalogue; the pictures are north-up mosaics in an equidistant projection at one of
eight scales, which a wrong match does not reproduce. Hydra is stretched too much for that and is marked by eye.
"""
import hashlib, html, io, json, os, re, subprocess, sys, time
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image, ImageCms

Image.MAX_IMAGE_PIXELS = None
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
RAW = os.path.join(ROOT, "data", "raw", "photos")
OUT = os.path.join(ROOT, "src", "data", "photos")
AGENT = "universe-data-pipeline/1.0"
FREE = re.compile(r"^(Public domain|CC0|No restrictions|FAL|CC BY(-SA)? [\d.]+.*)$")
NASA_IMAGES = {"PIA18317-SaturnMoon-Tethys-Cassini-20150411.jpg", "PIA24168-Asteroid-99942Apophis-RadarImages-20210326.jpg"}
SIDE, SIDE_FIELD = 1200, 1000
BUDGET, BUDGET_FIELD = 72_000, 100_000


BY_EYE = {"con-hydra": {"star:Alphard": [0.763, 0.4608], "star:Zhang": [0.704, 0.5158], "star:Delta Hydrae": [0.897, 0.3366]}}


def field_file(con):
    if con == "Leo":
        return "Leo (leoh).jpg"
    slug = con.lower().replace(" ", "-").replace("ö", "o")
    return f"Photo of the constellation {con} produced by NOIRLab in collaboration with Eckhard Slawik, a German astrophotographer ({slug}).jpg"


def rows():
    out = []
    with open(os.path.join(ROOT, "scripts", "data", "photos.tsv"), encoding="utf-8") as f:
        for line in f:
            if line.startswith("#") or not line.strip():
                continue
            ids, file, crop, zh, en, credit = line.rstrip("\n").split("|")
            con = file[4:] if file.startswith("con:") else None
            ids = ids.split(";")
            key = re.sub(r"[^a-z0-9]+", "-", ("con-" + con if con else ids[0]).lower().replace("ö", "o")).strip("-")
            out.append(dict(key=key, ids=ids, con=con, file=field_file(con) if con else file, zh=zh, en=en, credit=credit,
                            crop=[float(v) for v in crop.split(",")] if crop else None))
    return out


def clean(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s or ""))).strip()


def metadata(files):
    path = os.path.join(RAW, "meta.json")
    meta = json.load(open(path)) if os.path.exists(path) else {}
    todo = [f for f in files if f not in meta]
    for k in range(0, len(todo), 25):
        q = dict(action="query", titles="|".join("File:" + f for f in todo[k:k + 25]), prop="imageinfo", iiprop="url|size|extmetadata", iiurlwidth=1920,
                 iiextmetadatafilter="LicenseShortName|LicenseUrl|Artist", format="json", formatversion=2, redirects=1)
        args = sum((["--data-urlencode", f"{a}={b}"] for a, b in q.items()), [])
        r = subprocess.run(["curl", "-fsS", "-m", "60", "-A", AGENT, *args, "https://commons.wikimedia.org/w/api.php"], capture_output=True, check=True)
        d = json.loads(r.stdout)["query"]
        back = {x["to"]: x["from"] for x in d.get("normalized", []) + d.get("redirects", [])}
        for p in d["pages"]:
            t = p["title"]
            while t in back:
                t = back[t]
            if "imageinfo" in p:
                meta[t[5:]] = {**p["imageinfo"][0], "page": p["title"]}
        time.sleep(1)
    with open(path, "w") as f:
        json.dump(meta, f, ensure_ascii=False)
    return meta


# Wikimedia throttles originals and asks for thumbnails in these widths (https://w.wiki/GHai).
STEPS = (3840, 1920, 1280, 960, 500, 330)


def source(row, m):
    """Local path and URL: the thumbnail in the largest useful standard width, or the original when it is tiny."""
    c = row["crop"]
    want = 1920 / (c[2] - c[0]) if c and row["file"].endswith((".jpg", ".png", ".jpeg", ".tif")) else 1920
    url = re.sub(r"\?.*", "", m["url"])
    base = os.path.join(RAW, hashlib.md5(row["file"].encode()).hexdigest()[:16])
    fits = [w for w in STEPS if w < m["width"]]
    if not fits:
        return base + ".full", url
    w = min((x for x in fits if x >= want), default=fits[0])
    for old in (".full", ".1920"):
        if os.path.exists(base + old) and (old == ".full" or w == 1920):
            return base + old, url
    name = url.rsplit("/", 1)[1]
    thumb = url.replace("/commons/", "/commons/thumb/") + "/"
    return f"{base}.{w}", thumb + (f"lossy-page1-{w}px-{name}.jpg" if name.endswith((".tif", ".tiff")) else f"{w}px-{name}")


def download(todo):
    for _ in range(3):
        left = [(u, p) for p, u in todo if not (os.path.exists(p) and os.path.getsize(p) > 1000)]
        for u, p in left:
            r = subprocess.run(["curl", "-fsS", "-m", "300", "-A", AGENT, "-o", p + ".part", "-w", "%{http_code}", u], capture_output=True, text=True)
            if r.returncode == 0:
                os.replace(p + ".part", p)
            print("get", os.path.basename(p), r.stdout, u.rsplit("/", 1)[1], flush=True)
            time.sleep(2)
        if not any(not os.path.exists(p) for _, p in left):
            return
        time.sleep(20)
    left = [u for p, u in todo if not os.path.exists(p)]
    if left:
        sys.exit("not downloaded: " + " ".join(left))


# Equatorial J2000 from the galactic axes used in stars.bin and famous.json (columns: galactic x, y, z).
GAL_TO_EQ = np.array([[-0.0548755604, 0.4941094279, -0.8676661490],
                      [-0.8734370902, -0.4448296300, -0.1980763734],
                      [-0.4838350155, 0.7469822445, 0.4559837762]])


def catalogue():
    f = np.fromfile(os.path.join(ROOT, "src", "data", "stars.bin"), dtype="<f4").reshape(-1, 5).astype(float)
    dist = np.linalg.norm(f[:, :3], axis=1)
    mag = f[:, 3] + 5 * np.log10(dist) - 5
    unit = f[:, :3] / dist[:, None] @ GAL_TO_EQ.T
    famous = {}
    for s in json.load(open(os.path.join(ROOT, "src", "data", "famous.json"))):
        v = np.array(s["pos"], float) if s.get("pos") else f[s["i"], :3]
        famous["star:" + s["en"]] = GAL_TO_EQ @ v / np.linalg.norm(v)
    return unit, mag, famous


def equidistant(v, c):
    east = np.cross([0, 0, 1.0], c)
    east /= np.linalg.norm(east)
    north = np.cross(c, east)
    d = v @ c
    a = np.arccos(np.clip(d, -1, 1))
    return np.stack([-(v @ east), -(v @ north)], axis=1) * (a / np.maximum(np.sin(a), 1e-9))[:, None], d


def blobs(gray, n):
    from scipy import ndimage as nd
    bg = nd.median_filter(gray[::4, ::4], 15)
    bg = np.kron(bg, np.ones((4, 4)))[:gray.shape[0], :gray.shape[1]]
    s = nd.gaussian_filter(np.clip(gray - bg, 0, None), 2.2)
    peak = (s == nd.maximum_filter(s, 15)) & (s > 4)
    y, x = np.nonzero(peak)
    order = np.argsort(-s[y, x])[:n]
    return np.stack([x[order], y[order]], axis=1).astype(float)


def camera(centre, east, north, p):
    """Unit vectors to pixels for a lens pointed at an offset from centre: p = dx, dy, scale, roll, k1."""
    c = centre + p[0] * east + p[1] * north
    c = c / np.linalg.norm(c)

    def project(v):
        s, d = equidistant(v, c)
        r2 = (s ** 2).sum(axis=1, keepdims=True)
        s = s * (1 + p[4] * r2) * p[2]
        co, si = np.cos(p[3]), np.sin(p[3])
        return np.stack([s[:, 0] * co - s[:, 1] * si, s[:, 0] * si + s[:, 1] * co], axis=1), d
    return project


def locate(img, ids, cat):
    for scales, faintest, peaks in (((883, 955, 1040, 1145, 1273, 1435), 4.0, 45), ((1637, 1910), 4.8, 45), ((1637, 1910), 4.4, 110), ((883, 955, 1145, 1273), 3.6, 90)):
        try:
            return fit(img, ids, cat, scales, faintest, peaks)
        except ValueError as e:
            error = e
    raise error


def fit(img, ids, cat, scales, faintest, peaks):
    from scipy import ndimage as nd
    from scipy.optimize import least_squares, minimize
    unit, mag, famous = cat
    gray = np.asarray(img.convert("L").resize((1000, round(1000 * img.height / img.width))), float)
    size = np.array([1000, gray.shape[0]], float)
    pts = blobs(gray, peaks)
    grid = np.ones(gray.shape, bool)
    grid[pts[:, 1].astype(int), pts[:, 0].astype(int)] = False
    away = nd.distance_transform_edt(grid)
    centre = sum(famous[i] for i in ids)
    centre /= np.linalg.norm(centre)
    east = np.cross([0, 0, 1.0], centre)
    east /= np.linalg.norm(east)
    north = np.cross(centre, east)
    near = (unit @ centre > np.cos(np.radians(75))) & (mag < faintest)
    sky, weight = unit[near], faintest + 0.6 - mag[near]

    def score(p, sigma):
        z, d = camera(centre, east, north, p)(sky)
        z = z + size / 2
        ok = (d > 0.4) & np.all((z > 2) & (z < size - 3), axis=1)
        if ok.sum() < 6:
            return -9
        q = z[ok].astype(int)
        hit = np.exp(-away[q[:, 1], q[:, 0]] ** 2 / (2 * sigma ** 2))
        return float((weight[ok] * (hit - 0.45)).sum())

    tries = []
    for scale in scales:
        reach = np.tan(480 / scale)
        for dx in np.arange(-reach, reach, 0.012):
            for dy in np.arange(-reach, reach, 0.012):
                tries.append((score((dx, dy, scale, 0, 0), 11), dx, dy, scale, 0, 0))
    tries.sort(reverse=True)
    if tries[0][0] <= 0:
        raise ValueError("no match")
    best = (-9, ())
    for t in tries[:12]:
        p = np.array(t[1:])
        for sigma in (12, 7, 4):
            step = np.array([0.012, 0.012, 25, 0.03, 0.02])
            p = minimize(lambda q: -score(q, sigma), p, method="Nelder-Mead",
                         options=dict(initial_simplex=np.vstack([p, p + np.diag(step)]), maxiter=500)).x
        best = max(best, (score(p, 5), tuple(p)))
    if best[0] <= 0:
        raise ValueError("no match")
    p = np.array(best[1])
    for tol in (12, 7, 5):
        z, d = camera(centre, east, north, p)(sky)
        z = z + size / 2
        dist = np.linalg.norm(z[:, None] - pts[None], axis=2)
        near_pt = dist.argmin(axis=1)
        ok = (d > 0.4) & (dist.min(axis=1) < tol) & np.all((z > 0) & (z < size), axis=1)
        inside = (d > 0.4) & np.all((z > 10) & (z < size - 10), axis=1) & (mag[near] < faintest - 0.8)
        if ok.sum() < 7:
            raise ValueError(f"only {ok.sum()} stars match")
        p = least_squares(lambda q: (camera(centre, east, north, q)(sky[ok])[0] + size / 2 - pts[near_pt[ok]]).ravel(), p,
                          x_scale=[0.01, 0.01, 10, 0.01, 0.01], loss="soft_l1", f_scale=2).x
    err = np.linalg.norm(camera(centre, east, north, p)(sky[ok])[0] + size / 2 - pts[near_pt[ok]], axis=1)
    rms = float(np.sqrt((err ** 2).mean()))
    share = (ok & inside).sum() / inside.sum() if inside.sum() > 2 else 1
    marks = {}
    for i in ids:
        z = camera(centre, east, north, p)(famous[i][None])[0][0] + size / 2
        marks[i] = [round(float(v), 4) for v in z / size]
    info = f"{ok.sum()} stars, {share:.0%} of the bright ones, rms {rms:.1f}, scale {p[2]:.0f}, roll {np.degrees(p[3]):.1f}, k1 {p[4]:.3f}"
    if ok.sum() < 8 or rms > 4 or share < 0.4 or abs(p[3]) > 0.05 or abs(p[4]) > 0.06 or not all(0.01 < v < 0.99 for m in marks.values() for v in m):
        raise ValueError(f"{info}, marks {marks}")
    return marks, info


def encode(job):
    row, src, cat = job
    img = Image.open(src)
    if img.mode in ("I;16", "I", "F"):
        a = np.asarray(img, float)
        img = Image.fromarray((255 * (a - a.min()) / (a.max() - a.min())).astype("uint8"))
    note = ""
    if icc := img.info.get("icc_profile"):
        try:
            img = ImageCms.profileToProfile(img, ImageCms.ImageCmsProfile(io.BytesIO(icc)), ImageCms.createProfile("sRGB"), outputMode="RGB")
        except ImageCms.PyCMSError as e:
            note = f"profile ignored ({img.mode}: {e})"
    img = img.convert("RGB")
    img.info.clear()
    marks = None
    if row["crop"]:
        c = row["crop"]
        img = img.crop((round(c[0] * img.width), round(c[1] * img.height), round(c[2] * img.width), round(c[3] * img.height)))
    side, budget = (SIDE_FIELD, BUDGET_FIELD) if row["con"] else (SIDE, BUDGET)
    if row["key"] in BY_EYE:
        marks = BY_EYE[row["key"]]
    elif row["con"]:
        try:
            marks, note = locate(img, row["ids"], cat)
        except ValueError as e:
            note = f"FAILED {e}"
    if max(img.size) > side:
        img.thumbnail((side, side), Image.LANCZOS)
    lo, hi, best = 30, 72, None
    while lo <= hi:
        q = (lo + hi) // 2
        buf = io.BytesIO()
        img.save(buf, "AVIF", quality=q, speed=6)
        if buf.tell() <= budget or q <= 30:
            best, lo = (q, buf.getvalue()), q + 1
        else:
            hi = q - 1
        if q <= 30:
            break
    with open(os.path.join(OUT, row["key"] + ".avif"), "wb") as f:
        f.write(best[1])
    return row["key"], img.width, img.height, best[0], len(best[1]), marks, note


def main():
    os.makedirs(RAW, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
    table = rows()
    keys = [r["key"] for r in table]
    assert len(set(keys)) == len(keys), "duplicate key"
    meta = metadata([r["file"] for r in table])
    missing = [r["file"] for r in table if r["file"] not in meta]
    if missing:
        sys.exit(f"not on Commons: {missing}")
    for r in table:
        lic = clean(meta[r["file"]]["extmetadata"].get("LicenseShortName", {}).get("value"))
        if r["file"] in NASA_IMAGES:
            lic = "Public domain"
        if not FREE.match(lic):
            sys.exit(f"licence {lic!r}: {r['file']}")
        r["lic"] = lic
    src = {r["key"]: source(r, meta[r["file"]]) for r in table}
    download(list(dict.fromkeys(src.values())))

    path = os.path.join(ROOT, "src", "data", "photos.json")
    old = json.load(open(path)) if os.path.exists(path) else {"photos": {}, "marks": {}}
    pick = sys.argv[1:]
    todo = [r for r in table if (not pick and r["key"] not in old["photos"]) or any(p in r["key"] for p in pick)]
    cat = catalogue()
    sizes, marks = {k: (v["w"], v["h"]) for k, v in old["photos"].items()}, dict(old["marks"])
    total = failed = 0
    with ProcessPoolExecutor(8) as pool:
        for key, w, h, q, n, mk, note in pool.map(encode, [(r, src[r["key"]][0], cat if r["con"] else None) for r in todo]):
            sizes[key] = (w, h)
            marks.update(mk or {})
            failed += note.startswith("FAILED")
            print(f"{key:28s} {w}x{h} q{q} {n / 1000:.0f} KB {note}", flush=True)
    photos, of = {}, {}
    for r in table:
        if r["key"] not in sizes:
            continue
        m = meta[r["file"]]
        w, h = sizes[r["key"]]
        credit = r["credit"] or ("E. Slawik/NOIRLab/NSF/AURA/M. Zamani" if r["con"] else clean(m["extmetadata"].get("Artist", {}).get("value")))
        photos[r["key"]] = dict(w=w, h=h, credit=credit, lic=r["lic"], page=m.get("page", "File:" + r["file"])[5:],
                                **(dict(con=r["con"]) if r["con"] else dict(zh=r["zh"], en=r["en"])))
        total += os.path.getsize(os.path.join(OUT, r["key"] + ".avif"))
        for i in r["ids"]:
            of[i] = r["key"]
    ids = set(of)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(dict(photos=photos, of=of, marks={k: v for k, v in marks.items() if k in ids and photos[of[k]].get("con")}), f, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(photos)} photos, {len(of)} objects, {total / 1e6:.1f} MB, {failed} constellation fits failed")


if __name__ == "__main__":
    main()
