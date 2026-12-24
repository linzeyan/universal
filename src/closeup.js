import * as THREE from "three";
import { kelvinToRgb } from "./color.js";
import { glowSprite } from "./textures.js";

const T_SUN = 5772;

const VERT = `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vN; varying vec3 vView; varying vec3 vObj;
void main() {
  vObj = position;
  vN = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vView = -mv.xyz;
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}`;

const FRAG = `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 uColor; uniform vec3 uHot; uniform float uCells; uniform float uAmp;
uniform float uLimb; uniform float uFlat; uniform float uGain;
varying vec3 vN; varying vec3 vView; varying vec3 vObj;
float hash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x),
        mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x),
        mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float lanes(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  float a = 9.0, b = 9.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 g = vec3(x, y, z), k = i + g;
    vec3 r = g + vec3(hash(k), hash(k + 31.7), hash(k + 67.3)) - f;
    float d = dot(r, r);
    if (d < a) { b = a; a = d; } else b = min(b, d);
  }
  return smoothstep(0.0, 0.6, sqrt(b) - sqrt(a));
}
void main() {
  #include <logdepthbuf_fragment>
  vec3 p = normalize(vObj);
  vec3 q = p * uCells;
  float fine = fwidth(q.x) + fwidth(q.y) + fwidth(q.z);
  float cell = 0.0;
  if (uAmp > 0.03 && fine < 1.6) {
    vec3 w = vec3(noise(q * 1.7), noise(q * 1.7 + 11.0), noise(q * 1.7 + 23.0)) - 0.5;
    cell = lanes(q + 0.9 * w) * 0.9 + lanes(q * 2.6 + w) * 0.45 - 0.7 + (noise(q * 0.5 + 3.0) - 0.5) * 2.0;
    cell *= 1.0 - smoothstep(0.5, 1.6, fine);
  }
  float mu = max(dot(normalize(vN), normalize(vView)), 0.0);
  float limb = 1.0 - uLimb * (1.0 - mu) - 0.2 * (1.0 - mu) * (1.0 - mu);
  float pole = 1.0 + 1.4 * uFlat * p.y * p.y;
  vec3 c = mix(uColor, uHot, clamp(0.5 + 0.5 * cell, 0.0, 1.0));
  gl_FragColor = vec4(c * (1.0 + uAmp * cell) * limb * pole * uGain, 1.0);
}`;

export function starSurface(s) {
  const kelvin = s.T || 5772;
  const loose = ((kelvin / T_SUN) * s.R) / (s.M || Math.max(0.1, s.R ** 0.6));
  const convective =
    s.R < 0.05 ? 0 : 1 - THREE.MathUtils.smoothstep(kelvin, 6800, 8500);
  return {
    kelvin,
    cells: THREE.MathUtils.clamp(90 * Math.pow(loose, -0.85), 2.6, 90),
    amp:
      0.02 +
      convective *
        (0.1 + 0.4 * THREE.MathUtils.smoothstep(Math.log10(loose), 0.6, 2.6)),
    limb: THREE.MathUtils.lerp(
      0.62,
      0.3,
      THREE.MathUtils.smoothstep(kelvin, 5000, 15000),
    ),
    gain:
      1.05 +
      0.85 * THREE.MathUtils.smoothstep(kelvin, 3000, 11000) +
      0.9 * THREE.MathUtils.smoothstep(kelvin, 11000, 45000),
    flat: s.Rp ? 1 - s.Rp / s.R : 0,
  };
}

export function starCloseup(cloud) {
  const uniforms = {
    uColor: { value: new THREE.Color() },
    uHot: { value: new THREE.Color() },
    uCells: { value: 30 },
    uAmp: { value: 0.1 },
    uLimb: { value: 0.6 },
    uFlat: { value: 0 },
    uGain: { value: 1 },
  };
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(1, 128, 96),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
    }),
  );
  mesh.frustumCulled = false;
  const src = cloud.pts.geometry.attributes;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0], 3));
  geo.setAttribute("aAbsMag", new THREE.Float32BufferAttribute([0], 1));
  geo.setAttribute("aColor", new THREE.Float32BufferAttribute([1, 1, 1], 3));
  const point = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({
      uniforms: { ...cloud.mat.uniforms, uHide: { value: -1 } },
      vertexShader: cloud.mat.vertexShader,
      fragmentShader: cloud.mat.fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  point.frustumCulled = false;
  let host = null,
    glow = null,
    gain = 1;
  return {
    get parts() {
      return host ? [mesh, point, glow] : [];
    },
    expose(dim, haze) {
      if (!host) return null;
      uniforms.uGain.value = gain * dim;
      glow.material.opacity = 0.5 * haze;
      return {
        color: uniforms.uColor.value.clone().lerp(uniforms.uHot.value, 0.5),
        gain: gain * dim,
        limb: uniforms.uLimb.value,
      };
    },
    attach(n) {
      const star = n.kind === "star" ? n : null;
      if (star === host) return;
      if (host) {
        host.obj.remove(mesh, point, glow);
        glow.material.map.dispose();
        glow.material.dispose();
      }
      host = star;
      cloud.mat.uniforms.uHide.value = host ? host.star.i : -1;
      if (!host) return;
      const s = host.star,
        look = starSurface(s);
      uniforms.uColor.value.setRGB(
        ...kelvinToRgb(look.kelvin * (1 - look.amp * 0.5)),
      );
      uniforms.uHot.value.setRGB(
        ...kelvinToRgb(look.kelvin * (1 + look.amp * 0.3)),
      );
      uniforms.uCells.value = look.cells;
      uniforms.uAmp.value = look.amp;
      uniforms.uLimb.value = look.limb;
      uniforms.uGain.value = gain = look.gain;
      uniforms.uFlat.value = look.flat;
      mesh.scale.set(n.radius, n.radius * (1 - look.flat), n.radius);
      mesh.rotation.z = look.flat ? 0.35 : 0;
      geo.attributes.aAbsMag.setX(0, src.aAbsMag.getX(s.i));
      geo.attributes.aColor.setXYZ(
        0,
        src.aColor.getX(s.i),
        src.aColor.getY(s.i),
        src.aColor.getZ(s.i),
      );
      geo.attributes.aAbsMag.needsUpdate = true;
      geo.attributes.aColor.needsUpdate = true;
      glow = glowSprite(uniforms.uColor.value, n.radius * 5.2);
      glow.material.opacity = 0.5;
      host.obj.add(mesh, point, glow);
    },
    update(pxOf) {
      if (!host) return;
      const px = pxOf(host);
      mesh.visible = glow.visible = px > 0.7;
      point.visible = px < 3;
    },
  };
}
