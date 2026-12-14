#!/usr/bin/env python3
"""Generate the procedural cosmic web beyond the 2MRS sphere: a periodic Zel'dovich box.

Usage:
    uv run --with numpy --with scipy python -I scripts/data/web.py [--box 500] [--grid 256] [--keep 220000] [--seed 7]

Gaussian random field with the Eisenstein & Hu (1998) no-wiggle LCDM power spectrum
(Planck 2018: h=0.674, Om=0.315, Ob=0.049, ns=0.965, sigma8=0.811), Gaussian-smoothed
(truncated Zel'dovich, Coles+ 1993) and displaced to z=0. Galaxies are a density-biased
subsample of the grid particles, shuffled so any prefix is a fair random subsample.

Output src/data/web.bin: little-endian records of 8 bytes
    qx qy qz   uint8   Lagrangian grid cell (box side --box Mpc, --grid cells)
    dx dy dz   int8    Zel'dovich displacement at z=0 in units of PSI_UNIT_MPC
    dens       uint8   log10(1+delta) of the final density, 0..255 over [-1, 2]
    rnd        uint8   uniform random byte (luminosity / morphology scatter)
The JS side (src/web.js) must use the same box, grid and PSI_UNIT_MPC.
"""
import argparse, os
import numpy as np
from scipy import fft

PSI_UNIT_MPC = 0.3
H, OM, OB, NS, SIGMA8 = 0.674, 0.315, 0.049, 0.965, 0.811
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))


def transfer_eh_nowiggle(k):
    """k in 1/Mpc. Eisenstein & Hu 1998 eq. 26-31."""
    omh2, obh2 = OM * H * H, OB * H * H
    fb = OB / OM
    theta = 2.7255 / 2.7
    s = 44.5 * np.log(9.83 / omh2) / np.sqrt(1 + 10 * obh2 ** 0.75)
    alpha = 1 - 0.328 * np.log(431 * omh2) * fb + 0.38 * np.log(22.3 * omh2) * fb * fb
    gamma_eff = OM * H * (alpha + (1 - alpha) / (1 + (0.43 * k * s) ** 4))
    q = k * theta * theta / gamma_eff * H
    l0 = np.log(2 * np.e + 1.8 * q)
    c0 = 14.2 + 731 / (1 + 62.5 * q)
    return l0 / (l0 + c0 * q * q)


def power(k):
    return k ** NS * transfer_eh_nowiggle(k) ** 2


def sigma_r(r):
    k = np.logspace(-4, 2, 4000)
    x = k * r
    w = 3 * (np.sin(x) - x * np.cos(x)) / x ** 3
    return np.sqrt(np.trapezoid(k * k * power(k) * w * w, k) / (2 * np.pi ** 2))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--grid", type=int, default=256)
    ap.add_argument("--box", type=float, default=500.0, help="box side, Mpc")
    ap.add_argument("--keep", type=int, default=220000)
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--smooth", type=float, default=1.5, help="Gaussian smoothing radius, Mpc")
    ap.add_argument("--bias", type=float, default=2.0, help="selection weight (1+delta)^bias")
    a = ap.parse_args()
    L_MPC = a.box
    n, rng = a.grid, np.random.default_rng(a.seed)
    amp = (SIGMA8 / sigma_r(8 / H)) ** 2
    cell = L_MPC / n

    kf = 2 * np.pi / L_MPC
    kx = fft.fftfreq(n, d=1 / n).astype(np.float32) * kf
    kz = fft.rfftfreq(n, d=1 / n).astype(np.float32) * kf
    KX, KY, KZ = np.meshgrid(kx, kx, kz, indexing="ij", sparse=True)
    k2 = KX * KX + KY * KY + KZ * KZ
    k2[0, 0, 0] = 1
    kk = np.sqrt(k2)
    pk = amp * power(kk) * np.exp(-k2 * a.smooth ** 2)
    white = rng.standard_normal((n, n, n), dtype=np.float32)
    dk = fft.rfftn(white, workers=-1) * np.sqrt(pk * n ** 3 / L_MPC ** 3).astype(np.float32)
    dk[0, 0, 0] = 0
    del white, pk
    psi = []
    for K in (KX, KY, KZ):
        psi.append(fft.irfftn(1j * K / k2 * dk, s=(n, n, n), workers=-1).astype(np.float32))
    del dk
    rms = float(np.sqrt(np.mean(psi[0] ** 2)))
    print(f"grid {n}^3, cell {cell:.2f} Mpc, psi rms {rms:.2f} Mpc/axis")

    q = np.indices((n, n, n), dtype=np.float32) * cell + cell / 2
    x = [(q[i] + psi[i]) % L_MPC for i in range(3)]
    idx = [np.minimum((x[i] / cell).astype(np.int32), n - 1) for i in range(3)]
    flat = (idx[0] * n + idx[1]) * n + idx[2]
    counts = np.bincount(flat.ravel(), minlength=n ** 3).astype(np.float32).reshape(n, n, n)
    k2[0, 0, 0] = 0
    counts = fft.irfftn(fft.rfftn(counts, workers=-1) * np.exp(-k2 * (1.5 * cell) ** 2), s=(n, n, n), workers=-1)
    rho = np.maximum(counts, 1e-3)[idx[0], idx[1], idx[2]].ravel()
    print(f"density 1+delta: p1 {np.percentile(rho, 1):.3f} p50 {np.median(rho):.3f} p99 {np.percentile(rho, 99):.2f}")

    w = rho.astype(np.float64) ** a.bias
    pick = rng.choice(n ** 3, size=a.keep, replace=False, p=w / w.sum())
    rng.shuffle(pick)
    qi = np.stack(np.unravel_index(pick, (n, n, n)), axis=1).astype(np.uint8)
    d = np.stack([psi[i].ravel()[pick] for i in range(3)], axis=1)
    clipped = int((np.abs(d) > 127 * PSI_UNIT_MPC).any(axis=1).sum())
    di = np.clip(np.round(d / PSI_UNIT_MPC), -127, 127).astype(np.int8)
    lg = np.log10(rho[pick])
    dens = np.clip(np.round((lg + 1) / 3 * 255), 0, 255).astype(np.uint8)
    rnd = rng.integers(0, 256, a.keep, dtype=np.uint8)
    rec = np.empty((a.keep, 8), np.uint8)
    rec[:, 0:3] = qi
    rec[:, 3:6] = di.view(np.uint8)
    rec[:, 6] = dens
    rec[:, 7] = rnd
    path = os.path.join(ROOT, "src", "data", "web.bin")
    rec.tofile(path)
    print(f"kept {a.keep}, clipped displacement {clipped}, dens byte p50 {int(np.median(dens))}, wrote {path} {os.path.getsize(path)} bytes")


if __name__ == "__main__":
    main()
