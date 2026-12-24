import * as THREE from "three";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { kelvinToRgb } from "./color.js";
import { horizonKm } from "./holes.js";

const EDGE = 30;
const VERT = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const FRAG = `
#define EDGE ${EDGE.toFixed(1)}
#define STEPS 110
uniform sampler2D tDiffuse; uniform samplerCube uSky; uniform bool uAround;
uniform mat3 uRay; uniform mat3 uUnray; uniform vec3 uCam; uniform float uPix;
uniform vec3 uAxis; uniform vec3 uE1; uniform vec3 uE2;
uniform int uGas; uniform float uOuter; uniform float uGain; uniform float uPhase;
uniform vec3 uHot; uniform vec3 uCool;
uniform vec4 uMate; uniform vec3 uMateColor; uniform float uMateLimb;
varying vec2 vUv;

vec3 light, dir, from;
float fog, through, near, blur;
bool lost, enter;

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
float soft(float n, float wide, float period) {
  return mix(n, 0.5, smoothstep(0.3, 0.9, wide / period));
}
float swirl(float r, float a, float turn, float wide) {
  a -= turn * pow(r, -1.5);
  vec2 c = vec2(cos(a), sin(a));
  float s = log(r) * 9.0;
  float n = soft(noise(vec3(c * 1.6, s)), wide, 0.11) * 0.5
          + soft(noise(vec3(c * 3.4 + 7.0, s * 2.7)), wide, 0.041) * 0.3
          + soft(noise(vec3(c * 7.0 + 3.0, s * 6.1)), wide, 0.018) * 0.2;
  return smoothstep(0.22, 0.78, n);
}

float shift(float r, vec3 p, vec3 v) {
  float beta = sqrt(0.5 / (max(r, 3.0) - 1.0));
  float mu = -dot(normalize(cross(uAxis, p)), normalize(v));
  return sqrt(max(1.0 - 1.0 / r, 0.0)) * sqrt(1.0 - beta * beta) / (1.0 - beta * mu);
}

float hit(vec3 o, vec3 d, vec4 s) {
  if (s.w <= 0.0) return 1e30;
  vec3 c = s.xyz - o;
  float t = dot(c, d), k = length(c - t * d);
  if (t <= 0.0 || k > s.w) return 1e30;
  return t - sqrt(s.w * s.w - k * k);
}

void disc(vec3 o, vec3 d, float tMax) {
  if (uGas != 1) return;
  float t = -dot(o, uAxis) / dot(d, uAxis);
  if (!(t > 0.0 && t < tMax)) return;
  vec3 p = o + t * d;
  float r = length(p);
  if (r < 3.0 || r > uOuter) return;
  float heat = pow(3.0 / r, 0.75) * pow(max(1.0 - sqrt(3.0 / r), 0.0), 0.25) / 0.488;
  float g = shift(r, p, d);
  float wide = blur * uPix * length(uCam - p) / (abs(dot(d, uAxis)) * r);
  blur *= 8.0;
  float a = atan(dot(p, uE2), dot(p, uE1));
  float k = fract(uPhase), w = abs(2.0 * k - 1.0);
  float n = mix(swirl(r, a, 60.0 * k, wide), swirl(r, a + 2.0, 60.0 * fract(k + 0.5), wide), w);
  float body = smoothstep(3.0, 3.5, r) * (1.0 - smoothstep(0.35 * uOuter, uOuter, r));
  float glow = heat * g * g * g * uGain * (0.22 + 1.35 * n * n);
  glow = glow / (1.0 + glow / 7.0);
  light += through * body * glow * mix(uCool, uHot, smoothstep(0.0005, 0.012, heat));
  through *= 1.0 - 0.97 * body;
}

vec3 mateFace(vec3 o, vec3 d, float t) {
  vec3 n = normalize(o + t * d - uMate.xyz);
  float mu = max(-dot(n, d), 0.0);
  return uMateColor * (1.0 - uMateLimb * (1.0 - mu) - 0.2 * (1.0 - mu) * (1.0 - mu));
}

void trace(vec2 q) {
  light = vec3(0.0);
  fog = 0.0;
  through = 1.0;
  blur = 1.0;
  lost = false;
  enter = false;
  vec3 rd = normalize(uRay * vec3(q, 1.0));
  float D = length(uCam);
  vec3 up = uCam / D;
  float t0 = -dot(uCam, rd);
  vec3 foot = uCam + t0 * rd;
  float b = length(foot);
  vec3 v = rd;
  float tEnd = 1e30, bend = 0.0;
  vec3 inward = -foot / max(b, 1e-4);
  from = uCam;
  near = b * sqrt(1.0 - 1.0 / D);

  if (D < EDGE || (b < EDGE && t0 > 0.0)) {
    enter = true;
    v = normalize(rd + up * dot(rd, up) * (sqrt(1.0 - 1.0 / D) - 1.0) * (1.0 - smoothstep(0.4 * EDGE, EDGE, b)));
    tEnd = 0.0;
    if (D > EDGE) {
      t0 = -dot(uCam, v);
      foot = uCam + t0 * v;
      b = length(foot);
      tEnd = t0 - sqrt(max(EDGE * EDGE - b * b, 0.0));
    }
  }
  float tMate = hit(uCam, v, uMate);
  if (tMate < min(tEnd, max(t0, 0.0))) {
    disc(uCam, v, tMate);
    enter = false;
    dir = rd;
    return;
  }
  disc(uCam, v, enter ? tEnd : tMate);
  if (!enter) {
    from = foot;
    dir = normalize(v + min((1.0 + t0 / D) / b, 0.5) * inward);
    return;
  }
  vec3 p = uCam + tEnd * v;
  vec3 l = cross(p, v);
  float h2 = dot(l, l);
  lost = true;
  for (int i = 0; i < STEPS; i++) {
    float r2 = dot(p, p), r = sqrt(r2);
    float dt = r * mix(0.07, 0.2, smoothstep(1.5, 6.0, r));
    vec3 vh = v - 0.75 * dt * h2 * p / (r2 * r2 * r);
    vec3 q = p + dt * vh;
    float q2 = dot(q, q);
    vec3 w = vh - 0.75 * dt * h2 * q / (q2 * q2 * sqrt(q2));
    if (uGas == 1 && dot(p, uAxis) * dot(q, uAxis) < 0.0) disc(p, normalize(q - p), length(q - p));
    if (uGas == 2 && r < 12.0) {
      float c = dot(p, uAxis) / r;
      float a = atan(dot(p, uE2), dot(p, uE1));
      float lr = log(r);
      float knot = 1.0 + 0.32 * sin(2.0 * a + 2.1 * lr - 4.0 * uPhase) + 0.24 * sin(3.0 * a - 3.0 * lr - 9.0 * uPhase + 1.0)
                 + 0.14 * sin(5.0 * a + 5.0 * lr - 11.0 * uPhase + 2.5);
      float g = shift(r, p, v);
      fog += 8.0 / (r2 * r2) * exp(-c * c / 0.2) * g * g * g * knot * dt * (1.0 - smoothstep(5.0, 12.0, r));
    }
    p = q;
    v = w;
    if (q2 < 1.0) break;
    if (q2 > EDGE * EDGE && dot(p, v) > 0.0) {
      lost = false;
      break;
    }
  }
  v = normalize(v);
  foot = p - dot(p, v) * v;
  float be = max(length(foot), 1e-3);
  float s = sqrt(max(1.0 - be * be / (EDGE * EDGE), 0.0));
  bend = (1.0 - s) / be;
  if (D > EDGE) bend += max(t0 / D - s, 0.0) / max(b, 1e-3);
  if (!lost) disc(p, v, hit(p, v, uMate));
  from = p;
  dir = normalize(v - bend * foot / be);
}

vec3 seen(vec3 dx, vec3 dy) {
  vec3 back = vec3(0.0);
  if (!lost) {
    vec3 s = uUnray * dir;
    vec2 e = abs(s.xy / s.z);
    float on = s.z > 0.0 ? 1.0 : 0.0;
    if (uAround) on *= 1.0 - smoothstep(0.96, 1.0, max(e.x, e.y));
    if (uAround && enter) on *= 1.0 - smoothstep(1.6, 3.2, max(length(dx), length(dy)) / uPix);
    if (on > 0.0) back += on * texture2D(tDiffuse, s.xy / s.z * 0.5 + 0.5).rgb;
    if (uAround && on < 1.0) {
      float t = hit(from, dir, uMate);
      back += (1.0 - on) * (t < 1e29 ? mateFace(from, dir, t) : textureGrad(uSky, dir, dx, dy).rgb);
    }
  }
  vec3 ember = vec3(1.9 * fog, 0.62 * pow(fog, 1.7), 0.17 * pow(fog, 2.8)) * uGain;
  return back * through + light + ember;
}

void main() {
  vec2 q = vUv * 2.0 - 1.0;
  trace(q);
  vec3 dx = dFdx(dir), dy = dFdy(dir);
  vec3 c = seen(dx, dy);
  float rough = fwidth(dot(c, vec3(0.4, 0.4, 0.2)));
  if (enter && (abs(near - 2.62) < 0.2 || rough > 0.12)) {
    vec2 px = fwidth(vUv) * 2.0;
    for (int i = 0; i < 3; i++) {
      vec2 o = i == 0 ? vec2(0.33, 0.12) : i == 1 ? vec2(-0.12, 0.36) : vec2(-0.3, -0.3);
      trace(q + o * px);
      c += seen(dx, dy);
    }
    c *= 0.25;
  }
  gl_FragColor = vec4(c, 1.0);
}`;

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();

export function blackHoleLens() {
  const uniforms = {
    tDiffuse: { value: null },
    uSky: { value: null },
    uAround: { value: false },
    uRay: { value: new THREE.Matrix3() },
    uUnray: { value: new THREE.Matrix3() },
    uCam: { value: new THREE.Vector3() },
    uPix: { value: 1e-3 },
    uAxis: { value: new THREE.Vector3(0, 1, 0) },
    uE1: { value: new THREE.Vector3(1, 0, 0) },
    uE2: { value: new THREE.Vector3(0, 0, 1) },
    uGas: { value: 0 },
    uOuter: { value: 0 },
    uGain: { value: 1 },
    uPhase: { value: 0 },
    uHot: { value: new THREE.Color().setRGB(...kelvinToRgb(40000)) },
    uCool: { value: new THREE.Color().setRGB(...kelvinToRgb(7500)) },
    uMate: { value: new THREE.Vector4() },
    uMateColor: { value: new THREE.Color() },
    uMateLimb: { value: 0.4 },
  };
  const pass = new ShaderPass(
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      depthTest: false,
      depthWrite: false,
    }),
  );
  pass.uniforms = uniforms;
  pass.enabled = false;
  let host = null,
    target = null,
    rig = null,
    face = 6,
    shot = "";

  function openSky(size) {
    target = new THREE.WebGLCubeRenderTarget(size, {
      type: THREE.HalfFloatType,
      generateMipmaps: false,
      minFilter: THREE.LinearMipmapLinearFilter,
    });
    rig = new THREE.CubeCamera(1e-3, 1e25, target);
    rig.coordinateSystem = THREE.WebGLCoordinateSystem;
    rig.updateCoordinateSystem();
    uniforms.uSky.value = target.texture;
    uniforms.uAround.value = true;
  }
  function closeSky() {
    target?.dispose();
    target = rig = uniforms.uSky.value = null;
    uniforms.uAround.value = false;
    face = 6;
    shot = "";
  }

  return {
    pass,
    get host() {
      return host;
    },
    attach(n) {
      if (n === host) return;
      host = n;
      closeSky();
      if (!n) pass.enabled = false;
    },
    aim(camera, gasPhase, mate) {
      const h = host.hole,
        rs = horizonKm(h);
      uniforms.uCam.value.copy(camera.position).sub(host.rel).divideScalar(rs);
      const e = camera.projectionMatrix.elements,
        w = -e[11];
      const right = _v.setFromMatrixColumn(camera.matrixWorld, 0);
      const r = right.clone(),
        u = _w.setFromMatrixColumn(camera.matrixWorld, 1).clone(),
        f = new THREE.Vector3()
          .setFromMatrixColumn(camera.matrixWorld, 2)
          .negate()
          .addScaledVector(r, e[8] / e[0])
          .addScaledVector(u, e[9] / e[5]);
      r.multiplyScalar(w / e[0]);
      u.multiplyScalar(w / e[5]);
      uniforms.uRay.value.set(r.x, u.x, f.x, r.y, u.y, f.y, r.z, u.z, f.z);
      uniforms.uUnray.value.copy(uniforms.uRay.value).invert();
      const D = uniforms.uCam.value.length();
      const axis = uniforms.uAxis.value.copy(host.axis);
      uniforms.uE1.value.set(axis.y, axis.z, axis.x).cross(axis).normalize();
      uniforms.uE2.value.crossVectors(axis, uniforms.uE1.value);
      uniforms.uGas.value = { none: 0, disc: 1, glow: 2 }[h.gas];
      uniforms.uOuter.value = (h.discKm || 0) / rs;
      uniforms.uGain.value =
        h.gas === "disc"
          ? Math.pow(
              THREE.MathUtils.clamp(D * 0.25, 4, uniforms.uOuter.value * 0.08) /
                4,
              0.75,
            )
          : 1;
      uniforms.uPhase.value = gasPhase;
      if (mate) {
        _v.copy(mate.rel).sub(host.rel).divideScalar(rs);
        uniforms.uMate.value.set(_v.x, _v.y, _v.z, mate.radius / rs);
        uniforms.uMateColor.value.copy(mate.color).multiplyScalar(mate.gain);
        uniforms.uMateLimb.value = mate.limb;
      } else uniforms.uMate.value.set(0, 0, 0, 0);
    },
    capture(renderer, scene, key, scale, size, around) {
      if (!target) openSky(size);
      if (key !== shot && face >= 6) {
        shot = key;
        face = 0;
      }
      if (face >= 6) return false;
      rig.position.copy(host.rel);
      rig.updateMatrixWorld(true);
      const cam = rig.children[face];
      cam.updateProjectionMatrix();
      cam.projectionMatrix.multiplyScalar(scale);
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      target.texture.generateMipmaps = face === 5;
      const was = renderer.getRenderTarget();
      around(() => {
        renderer.setRenderTarget(target, face);
        renderer.clear();
        renderer.render(scene, cam);
      });
      renderer.setRenderTarget(was);
      face++;
      return true;
    },
  };
}

export function ringMarker() {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 64;
  const g = cv.getContext("2d");
  g.strokeStyle = "#fff";
  g.lineWidth = 5;
  g.beginPath();
  g.arc(32, 32, 24, 0, 2 * Math.PI);
  g.stroke();
  return new THREE.CanvasTexture(cv);
}
