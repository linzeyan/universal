"""Generate the app icon (src/icon.svg): CMB-speckled rim, two-arm spiral, Sun marker.

Usage:
  python3 -I scripts/icon.py src/icon.svg
  rsvg-convert -b '#080c1c' -w 180 -h 180 src/icon.svg -o /tmp/t.png
  magick /tmp/t.png -strip -colors 192 PNG8:src/icon-180.png
"""

import math, random, sys

random.seed(11)
C = 128
out = sys.argv[1]

INK = "#080c1c"
COOL = ["#22488f", "#2f5fb8", "#4a7fd0"]
WARM = ["#b8552f", "#d9733f", "#e89a5a"]
GOLD = "#ffc977"
CORE = "#fff1d6"

cmb = []
for _ in range(340):
    a = random.random() * math.tau
    r = 104 + random.random() * 80
    x, y = C + r * math.cos(a), C + r * math.sin(a)
    col = random.choice(COOL if random.random() < 0.55 else WARM)
    cmb.append(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{random.uniform(4, 9):.0f}" fill="{col}"/>')

def arm(phase, t0=0.0, t1=4.4, n=80):
    pts = []
    for i in range(n + 1):
        t = t0 + (t1 - t0) * i / n
        r = 10 * math.exp(0.48 * t)
        a = t + phase
        x = r * math.cos(a)
        y = r * math.sin(a)
        pts.append((C + x, C + y))
    return "M" + " L".join(f"{x:.1f} {y:.1f}" for x, y in pts)

arms = [arm(0.0), arm(math.pi)]
core_segs = []
SEG = 12
for ph in (0.0, math.pi):
    for j in range(SEG):
        u = j / SEG
        w = 8.5 - 6.0 * u
        o = 0.95 - 0.45 * u
        a0, a1 = 4.4 * j / SEG, 4.4 * (j + 1) / SEG + 0.02
        core_segs.append(f'<path d="{arm(ph, a0, a1, 8)}" stroke-width="{w:.1f}" opacity="{o:.2f}"/>')
sun_t = 3.55
sr = 10 * math.exp(0.48 * sun_t)
sx, sy = C + sr * math.cos(sun_t), C + sr * math.sin(sun_t)

stars = []
for _ in range(70):
    a = random.random() * math.tau
    r = abs(random.gauss(0, 45))
    stars.append(
        f'<circle cx="{C + r * math.cos(a):.1f}" cy="{C + r * math.sin(a):.1f}" r="{random.uniform(0.6, 1.4):.1f}" fill="#fff6e6" opacity="{random.uniform(0.35, 0.9):.2f}"/>'
    )

svg = f'''<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256" role="img" aria-label="Universe">
<defs>
<clipPath id="m"><rect width="256" height="256" rx="57.3"/></clipPath>
<filter id="b1" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3.5"/></filter>
<filter id="b2" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="5"/></filter>
<radialGradient id="hole" cx="0.5" cy="0.5" r="0.5"><stop offset="0.62" stop-color="{INK}"/><stop offset="0.8" stop-color="{INK}" stop-opacity="0.55"/><stop offset="1" stop-color="{INK}" stop-opacity="0"/></radialGradient>
<radialGradient id="core" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fffaf0"/><stop offset="0.25" stop-color="{CORE}"/><stop offset="0.6" stop-color="{GOLD}" stop-opacity="0.45"/><stop offset="1" stop-color="{GOLD}" stop-opacity="0"/></radialGradient>
</defs>
<g clip-path="url(#m)">
<rect width="256" height="256" fill="{INK}"/>
<g filter="url(#b1)" opacity="0.8">{"".join(cmb)}</g>
<circle cx="{C}" cy="{C}" r="124" fill="url(#hole)"/>
<circle cx="{C}" cy="{C}" r="70" fill="url(#core)" opacity="0.35"/>
<g fill="none" stroke-linecap="round">
<g filter="url(#b2)" stroke="{GOLD}" stroke-width="22" opacity="0.5">{"".join(f'<path d="{d}"/>' for d in arms)}</g>
<g stroke="{CORE}">{"".join(core_segs)}</g>
</g>
{"".join(stars)}
<circle cx="{C}" cy="{C}" r="40" fill="url(#core)"/>
<circle cx="{sx:.1f}" cy="{sy:.1f}" r="12" fill="none" stroke="{INK}" stroke-width="9"/><circle cx="{sx:.1f}" cy="{sy:.1f}" r="12" fill="none" stroke="{GOLD}" stroke-width="3.5"/>
<circle cx="{sx:.1f}" cy="{sy:.1f}" r="4.2" fill="{GOLD}"/>
</g>
<rect x="0.75" y="0.75" width="254.5" height="254.5" rx="56.5" fill="none" stroke="#7f7f7f" stroke-opacity="0.22" stroke-width="1.5"/>
</svg>
'''
open(out, "w").write(svg)
print(len(svg), "bytes; sun at", round(sx), round(sy))
