#!/usr/bin/env python3
"""Fetch the wikitext of the English Wikipedia articles named in stars.tsv (cached).

Usage: python3 -I scripts/data/wiki.py
Writes data/raw/about/wiki/wikitext.json ({title: wikitext}); famous.py reads the infoboxes.
One request at a time on purpose: the API answers 429 to parallel clients.
"""
import json, os, subprocess, time

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
TSV = os.path.join(ROOT, "scripts", "data", "stars.tsv")
OUT = os.path.join(ROOT, "data", "raw", "about", "wiki", "wikitext.json")


def fetch(titles):
    q = {"action": "query", "format": "json", "formatversion": "2", "redirects": "1", "prop": "revisions",
         "rvprop": "content", "rvslots": "main", "titles": "|".join(titles)}
    args = [a for k, v in q.items() for a in ("--data-urlencode", f"{k}={v}")]
    for wait in (0, 10, 30, 60):
        time.sleep(wait)
        r = subprocess.run(["curl", "-fsS", "--compressed", "-m", "30", "-A", "universe-data-pipeline/1.0", *args,
                            "https://en.wikipedia.org/w/api.php"], capture_output=True, text=True)
        if r.returncode == 0:
            break
    else:
        raise SystemExit("wikipedia: " + r.stderr)
    d = json.loads(r.stdout)["query"]
    to = {x["from"]: x["to"] for k in ("normalized", "redirects") for x in d.get(k, [])}
    pages = {p["title"]: p["revisions"][0]["slots"]["main"]["content"] for p in d["pages"] if "revisions" in p}
    out = {}
    for t in titles:
        u = t
        while u in to:
            u = to[u]
        if u not in pages:
            raise SystemExit("no article: " + t)
        out[t] = pages[u]
    return out


def main():
    have = json.load(open(OUT)) if os.path.exists(OUT) else {}
    want = sorted({l.rstrip("\n").split("|")[6] for l in open(TSV, encoding="utf-8") if l.strip() and l[0] != "#"})
    todo = [t for t in want if t not in have]
    for i in range(0, len(todo), 25):
        have.update(fetch(todo[i:i + 25]))
        time.sleep(1.5)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w") as f:
        json.dump(have, f, ensure_ascii=False)
    print("articles", len(want), "fetched", len(todo))


main()
