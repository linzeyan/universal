import * as THREE from "three";
import { TAU } from "./astro.js";

export function planetTexture(
  colorHex,
  { bands: bands = false, caps: caps = false } = {},
) {
  const w = 512,
    h = 256;
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const g = cv.getContext("2d");
  const base = new THREE.Color(colorHex);
  g.fillStyle = "#" + base.getHexString();
  g.fillRect(0, 0, w, h);
  if (bands) {
    let y = 0;
    while (y < h) {
      const bh = 6 + Math.random() * 18;
      const c = base
        .clone()
        .offsetHSL(
          0,
          (Math.random() - 0.5) * 0.05,
          (Math.random() - 0.5) * 0.22,
        );
      g.fillStyle = "#" + c.getHexString();
      g.fillRect(0, y, w, bh);
      y += bh;
    }
  } else {
    for (let i = 0; i < 1400; i++) {
      const c = base.clone().offsetHSL(0, 0, (Math.random() - 0.5) * 0.28);
      g.fillStyle = "#" + c.getHexString();
      g.beginPath();
      g.arc(
        Math.random() * w,
        Math.random() * h,
        1 + Math.random() * 5,
        0,
        TAU,
      );
      g.fill();
    }
  }
  if (caps) {
    g.fillStyle = "rgba(255,255,255,0.85)";
    g.fillRect(0, 0, w, 10 + Math.random() * 8);
    g.fillRect(0, h - 18, w, 18);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
export function glowSprite(color, size) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 128;
  const g = cv.getContext("2d");
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  const c = new THREE.Color(color);
  grad.addColorStop(
    0,
    `rgba(${(c.r * 255) | 0},${(c.g * 255) | 0},${(c.b * 255) | 0},0.95)`,
  );
  grad.addColorStop(
    0.25,
    `rgba(${(c.r * 255) | 0},${(c.g * 255) | 0},${(c.b * 255) | 0},0.55)`,
  );
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const mat = new THREE.SpriteMaterial({
    map: new THREE.CanvasTexture(cv),
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
  });
  const s = new THREE.Sprite(mat);
  s.scale.set(size, size, 1);
  return s;
}
export function softDiscTexture() {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 64;
  const g = cv.getContext("2d");
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.4, "rgba(255,255,255,0.45)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
}
