import * as THREE from "three";
import { KM_KPC } from "./astro.js";
import { bvToRgb } from "./color.js";

export const JET_KM = 5.1 * KM_KPC;
export const CLUSTER_MAG = -7.4;
const R_KPC = 60;

const LOG_VERT = `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}`;

function glow() {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color().setRGB(...bvToRgb(0.95)) },
        uAlpha: { value: 1 },
      },
      vertexShader: LOG_VERT,
      fragmentShader: `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 uColor; uniform float uAlpha;
varying vec2 vUv;
void main() {
  #include <logdepthbuf_fragment>
  vec2 q = (vUv * 2.0 - 1.0) * vec2(1.0, 1.12);
  float r = length(q);
  if (r > 1.0) discard;
  float s = 150.0 * exp(-7.67 * pow(r * ${(R_KPC / 7).toFixed(2)} + 0.004, 0.25));
  s = s / (1.0 + s / 2.5);
  gl_FragColor = vec4(uColor * s * (1.0 - smoothstep(0.55, 1.0, r)), uAlpha);
}`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  mesh.scale.setScalar(R_KPC * KM_KPC);
  mesh.renderOrder = 2;
  return mesh;
}

const KNOTS = [
  [0.86, 1.3, 0.12],
  [2.8, 0.55, 0.3],
  [5.9, 0.4, 0.35],
  [8.2, 0.45, 0.4],
  [12.4, 1.6, 0.45],
  [14.4, 1.0, 0.5],
  [17.6, 0.8, 0.5],
  [19.4, 0.3, 0.6],
];

function jet() {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1, 1, 1).translate(0.5, 0, 0),
    new THREE.ShaderMaterial({
      uniforms: {
        uDir: { value: new THREE.Vector3(1, 0, 0) },
        uLen: { value: JET_KM },
        uAlpha: { value: 1 },
        uKnot: { value: KNOTS.map((k) => new THREE.Vector3(...k)) },
      },
      vertexShader: `
#include <common>
#include <logdepthbuf_pars_vertex>
uniform vec3 uDir; uniform float uLen;
varying vec2 vUv;
void main() {
  vUv = vec2(position.x, position.y * 2.0);
  vec4 base = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  vec3 d = normalize(mat3(viewMatrix) * uDir);
  vec3 at = base.xyz + d * uLen * position.x;
  vec3 side = normalize(cross(d, normalize(at)));
  gl_Position = projectionMatrix * vec4(at + side * position.y * uLen * 0.1, 1.0);
  #include <logdepthbuf_vertex>
}`,
      fragmentShader: `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float uAlpha; uniform vec3 uKnot[${KNOTS.length}];
varying vec2 vUv;
void main() {
  #include <logdepthbuf_fragment>
  float s = vUv.x * 20.5;
  float wave = smoothstep(11.0, 20.0, s) * 0.1 * sin(s * 1.7);
  float y = vUv.y - wave;
  float w = 0.02 + 0.16 * smoothstep(0.0, 13.0, s) + 0.1 * smoothstep(13.0, 20.0, s);
  float body = exp(-y * y / (w * w)) * (0.1 + 0.05 * exp(-s * 0.6));
  float edge = exp(-pow((abs(y) - 0.8 * w) / (0.35 * w), 2.0)) * 0.05;
  float sum = (body + edge) * smoothstep(0.0, 0.25, s);
  for (int i = 0; i < ${KNOTS.length}; i++) {
    vec3 k = uKnot[i];
    float dx = (s - k.x) / k.z, dy = y / (w * 0.8);
    sum += k.y * exp(-dx * dx * (dx > 0.0 ? 0.35 : 1.6) - dy * dy);
  }
  sum *= 1.0 - smoothstep(19.2, 20.5, s);
  gl_FragColor = vec4(vec3(0.72, 0.84, 1.0) * sum * 1.3, uAlpha);
}`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return mesh;
}

export function m87(axis) {
  const halo = glow(),
    beam = jet();
  beam.material.uniforms.uDir.value.copy(axis).negate();
  return {
    halo,
    beam,
    clusters: null,
    update(camKm) {
      const kpc = camKm / KM_KPC;
      this.clusters.material.uniforms.uMlim.value =
        CLUSTER_MAG + 5 * Math.log10(Math.max(kpc, 3) * 1e3) - 5.6;
      halo.material.uniforms.uAlpha.value =
        0.12 * THREE.MathUtils.smoothstep(kpc, 0.05, 2.5) +
        0.88 * THREE.MathUtils.smoothstep(kpc, 4, 40);
      halo.visible = kpc > 0.05;
      beam.material.uniforms.uAlpha.value = THREE.MathUtils.smoothstep(
        kpc,
        0.02,
        1,
      );
      beam.visible = kpc > 0.02;
    },
  };
}
