import * as THREE from "three";
import gaiaUrl from "./data/gaia_sky.webp";

const optional = import.meta.glob("./data/cmb.webp", {
  eager: true,
  import: "default",
});
const cmbUrl = optional["./data/cmb.webp"] || null;

const loader = new THREE.TextureLoader();
function equirect(url) {
  const t = loader.load(url);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

const GAL_UV = `
  vec2 galUv(vec3 d) {
    d = normalize(d);
    float l = atan(-d.z, d.x);
    float b = asin(clamp(d.y, -1.0, 1.0));
    return vec2(0.5 - l / 6.28318530718, 0.5 + b / 3.14159265359);
  }
  vec4 sampleSky(sampler2D t, vec3 d) {
    vec2 uv = galUv(d);
    vec2 uv2 = vec2(fract(uv.x + 0.5) - 0.5, uv.y);
    vec2 dx = dFdx(uv), dy = dFdy(uv), dx2 = dFdx(uv2), dy2 = dFdy(uv2);
    if (abs(dx2.x) + abs(dy2.x) < abs(dx.x) + abs(dy.x)) { dx = dx2; dy = dy2; }
    return textureGrad(t, uv, dx, dy);
  }`;

export function gaiaSky() {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: equirect(gaiaUrl) },
      uAlpha: { value: 1 },
      uUnscale: { value: 1 },
    },
    vertexShader: `
      uniform float uUnscale;
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        p.z = 0.0;
        gl_Position = p * uUnscale;
      }`,
    fragmentShader: `
      uniform sampler2D uMap; uniform float uAlpha;
      varying vec3 vDir;
      ${GAL_UV}
      void main() {
        vec3 c = sampleSky(uMap, vDir).rgb;
        gl_FragColor = vec4(c * 0.5, uAlpha);
      }`,
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 48), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return { mesh: mesh, mat: mat };
}

export function cmbSphere(radiusKm) {
  if (!cmbUrl) return null;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: equirect(cmbUrl) }, uAlpha: { value: 1 } },
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D uMap; uniform float uAlpha;
      varying vec3 vDir;
      ${GAL_UV}
      void main() {
        #include <logdepthbuf_fragment>
        gl_FragColor = vec4(sampleSky(uMap, vDir).rgb, uAlpha);
      }`,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 64), mat);
  mesh.scale.setScalar(radiusKm);
  mesh.frustumCulled = false;
  mesh.renderOrder = -5;
  return { mesh: mesh, mat: mat };
}
