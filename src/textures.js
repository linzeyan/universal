import * as THREE from "three";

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
let skin = null;
function rockTexture() {
  const w = 1024,
    h = 512;
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const g = cv.getContext("2d");
  g.fillStyle = "#e4e4e4";
  g.fillRect(0, 0, w, h);
  const pit = (x, y, r, wide) => {
    g.setTransform(wide, 0, 0, 1, x, y);
    const grad = g.createRadialGradient(0, r * 0.12, 0, 0, 0, r);
    grad.addColorStop(0, "rgba(118,118,118,0.5)");
    grad.addColorStop(0.68, "rgba(156,156,156,0.42)");
    grad.addColorStop(0.84, "rgba(255,255,255,0.5)");
    grad.addColorStop(1, "rgba(228,228,228,0)");
    g.fillStyle = grad;
    g.fillRect(-r, -r, 2 * r, 2 * r);
  };
  for (let k = 0; k < 2600; k++) {
    const x = Math.random() * w,
      y = (Math.acos(1 - 2 * Math.random()) / Math.PI) * h;
    const r = Math.min(46, 1.6 / Math.pow(Math.random(), 0.62));
    const wide = 1 / Math.max(0.12, Math.sin((y / h) * Math.PI));
    for (const dx of [-w, 0, w]) pit(x + dx, y, r, wide);
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  const px = g.getImageData(0, 0, w, h);
  for (let k = 0; k < px.data.length; k += 4) {
    const d = (Math.random() - 0.5) * 26;
    for (let c = 0; c < 3; c++) px.data[k + c] += d;
  }
  g.putImageData(px, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
export function rockMaterial(color, bumpScale = 3) {
  skin ||= rockTexture();
  return new THREE.MeshStandardMaterial({
    color,
    map: skin,
    bumpMap: skin,
    bumpScale,
    roughness: 1,
  });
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
