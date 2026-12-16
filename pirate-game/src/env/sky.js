// Sky dome (gradient, sun, moon, stars, aurora), time of day, lights and volumetric-looking clouds.
import * as THREE from 'three';
import { clamp, lerp, smoothstep, rng } from '../core/util.js';
import { cloudTexture, skyNoiseTexture } from '../core/textures.js';
import { CLOUD_DECK_GLSL } from '../fx/envlight.js';
const _sx = new THREE.Vector3(), _sy = new THREE.Vector3(), _sz = new THREE.Vector3(), _sc = new THREE.Vector3();

const _c1 = new THREE.Color(), _lit = new THREE.Color(); // scratch (no per-frame allocations)

// Key frames for the day cycle (hour -> colors, linear-ish values picked by eye)
const KEYS = [
  { h: 0, zen: 0x02060f, hor: 0x0b1530, sun: 0x9fb8ff, sunI: 0.0, amb: 0x1a2648, ambI: 0.55, fog: 0x0b1530 },
  { h: 4.6, zen: 0x060c22, hor: 0x1a2147, sun: 0x9fb8ff, sunI: 0.0, amb: 0x1c284d, ambI: 0.55, fog: 0x141c3c },
  { h: 5.5, zen: 0x24346e, hor: 0xf59fb0, sun: 0xff9a8a, sunI: 0.5, amb: 0x8a6c90, ambI: 0.7, fog: 0xd99aac },
  { h: 6.5, zen: 0x4479cc, hor: 0xffc7a0, sun: 0xffc08a, sunI: 1.6, amb: 0xa6b4d6, ambI: 0.85, fog: 0xf2c6aa },
  { h: 8.5, zen: 0x2d7fe2, hor: 0xbfe2ff, sun: 0xfff0d6, sunI: 2.6, amb: 0xb8d4f0, ambI: 1.0, fog: 0xc4e2f8 },
  { h: 12, zen: 0x1f6fe2, hor: 0xc9e9ff, sun: 0xfff6e8, sunI: 3.0, amb: 0xc4dcf4, ambI: 1.05, fog: 0xcde8fb },
  { h: 16, zen: 0x2a77da, hor: 0xd4e9ff, sun: 0xfff0d8, sunI: 2.7, amb: 0xc0d6ee, ambI: 1.0, fog: 0xd2e6f8 },
  { h: 17.8, zen: 0x3f68b8, hor: 0xffbf7a, sun: 0xffbe72, sunI: 2.0, amb: 0xc8b0a8, ambI: 0.9, fog: 0xf5c08c },
  { h: 18.8, zen: 0x2a3470, hor: 0xff7a48, sun: 0xff8a50, sunI: 1.0, amb: 0x9a7090, ambI: 0.75, fog: 0xe88a60 },
  { h: 19.6, zen: 0x121a44, hor: 0x5a3462, sun: 0xd67a80, sunI: 0.15, amb: 0x45406c, ambI: 0.6, fog: 0x3c2c58 },
  { h: 20.6, zen: 0x050b1f, hor: 0x16204a, sun: 0x9fb8ff, sunI: 0.0, amb: 0x1d2a52, ambI: 0.55, fog: 0x121a3c },
  { h: 24, zen: 0x02060f, hor: 0x0b1530, sun: 0x9fb8ff, sunI: 0.0, amb: 0x1a2648, ambI: 0.55, fog: 0x0b1530 },
];
const KC = KEYS.map((k) => ({ ...k, zenC: new THREE.Color(k.zen), horC: new THREE.Color(k.hor), sunC: new THREE.Color(k.sun), ambC: new THREE.Color(k.amb), fogC: new THREE.Color(k.fog) }));

const skyVert = /* glsl */`
varying vec3 vDir;
void main(){
  vDir = normalize(position);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;
const skyFrag = /* glsl */`
uniform vec3 uZenith, uHorizon, uSunDir, uSunColor, uMoonDir, uStormTint, uCloudLit, uCloudShade;
uniform float uTime, uNight, uAurora, uStorm, uFlash, uSunVis, uMoonVis, uCloudFx;
varying vec3 vDir;
${CLOUD_DECK_GLSL}
float hash(vec3 p){ p = fract(p*0.3183099+.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash2(i),hash2(i+vec2(1,0)),f.x), mix(hash2(i+vec2(0,1)),hash2(i+vec2(1,1)),f.x), f.y); }
void main(){
  vec3 d = normalize(vDir);
  float h = d.y;
  float t = pow(clamp(h, 0.0, 1.0), 0.45);
  vec3 col = mix(uHorizon, uZenith, t);
  // below horizon: deep sea color haze
  if (h < 0.0) col = mix(uHorizon, uHorizon*0.55, clamp(-h*4.0, 0.0, 1.0));
  // sun glow
  float sd = max(dot(d, uSunDir), 0.0);
  col += uSunColor * (pow(sd, 8.0)*0.35 + pow(sd, 64.0)*0.6) * uSunVis;
  float sunDisc = smoothstep(0.9993, 0.99965, sd);
  col += uSunColor * sunDisc * 14.0 * uSunVis;
  // horizon warm band near sun at dawn/dusk
  col += uSunColor * pow(1.0 - abs(h), 12.0) * pow(sd, 2.0) * 0.5 * uSunVis;
  // stars
  if (uNight > 0.01 && h > 0.0) {
    vec3 cell = floor(d * 260.0);
    float s = hash(cell);
    if (s > 0.9965) {
      vec3 c = (cell + 0.5) / 260.0; float dd = length(d - normalize(c)) * 260.0;
      float tw = 0.6 + 0.4 * sin(uTime * (2.0 + s * 10.0) + s * 100.0);
      float b = smoothstep(0.6, 0.0, dd) * tw * (s - 0.9965) / 0.0035;
      vec3 sc = mix(vec3(0.8,0.85,1.0), vec3(1.0,0.9,0.7), hash(cell+3.0));
      col += sc * b * 2.2 * uNight * smoothstep(0.0, 0.25, h) * (1.0 - uStorm);
    }
    // milky band
    float band = exp(-pow(dot(d, normalize(vec3(0.3, 0.6, 0.75))) * 3.0, 2.0));
    col += vec3(0.18,0.2,0.32) * band * (vnoise(d.xz * 7.0 + d.y * 3.0) * 0.55 + vnoise(d.xz * 21.0 + 3.1) * 0.3 + vnoise(d.xz * 70.0 - 1.7) * 0.15) * 0.4 * uNight * (1.0 - uStorm);
    // shooting stars: in most 5 s slots a short bright streak with a fading tail crosses part of the sky
    float slot = floor(uTime / 5.0), ph = fract(uTime / 5.0) * 5.0;
    if (hash2(vec2(slot, 7.13)) > 0.4 && ph < 1.0) {
      float az = hash2(vec2(slot, 1.7)) * 6.2832, el = 0.35 + hash2(vec2(slot, 3.1)) * 0.45;
      vec3 a0 = vec3(cos(az) * cos(el), sin(el), sin(az) * cos(el));
      vec3 dv = normalize(normalize(cross(a0, vec3(0.0, 1.0, 0.0))) * (hash2(vec2(slot, 5.3)) > 0.5 ? 1.0 : -1.0) - a0.y * vec3(0.0, 0.45, 0.0)); dv = normalize(dv - a0 * dot(dv, a0)); // tangent at the start point, heading a little downward
      vec3 rel = d - a0 * dot(d, a0); float along = dot(rel, dv), across = length(rel - dv * along);
      float head = ph * 0.32; float tl = clamp((head - along) / 0.14, 0.0, 1.0);
      float m = step(0.0, along) * step(along, head) * (1.0 - tl) * smoothstep(0.0035, 0.0, across) * step(0.9, dot(d, a0));
      col += vec3(0.9, 0.95, 1.0) * m * (1.0 + (1.0 - tl) * 2.0) * sin(ph * 3.1416) * 2.0 * uNight * (1.0 - uStorm);
    }
  }
  // moon
  float md = max(dot(d, uMoonDir), 0.0);
  float moonDisc = smoothstep(0.99935, 0.9996, md);
  if (moonDisc > 0.0) {
    vec3 mu = normalize(cross(uMoonDir, vec3(0,1,0)));
    vec3 mv = cross(mu, uMoonDir);
    vec2 mp = vec2(dot(d - uMoonDir, mu), dot(d - uMoonDir, mv)) * 1300.0;
    float crater = vnoise(mp * 1.3) * 0.5 + vnoise(mp * 3.1) * 0.3;
    col = mix(col, vec3(0.95, 0.95, 1.0) * (1.6 - crater * 0.9), moonDisc * uMoonVis);
  }
  col += vec3(0.5, 0.6, 0.85) * pow(md, 300.0) * 0.6 * uMoonVis;
  col += vec3(0.25, 0.3, 0.5) * pow(md, 20.0) * 0.12 * uMoonVis;
  // aurora curtains
  if (uAurora > 0.01 && h > 0.05) {
    float az = atan(d.z, d.x); vec2 ring = normalize(d.xz + vec2(1e-5));
    float a = 0.0;
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float wave = sin(az * (3.0 + fi) + uTime * (0.07 + fi * 0.03) + vnoise(ring * 2.0 + vec2(fi, uTime * 0.05)) * 3.0);
      float y0 = 0.25 + 0.08 * wave + fi * 0.06;
      float curtain = smoothstep(y0 - 0.02, y0 + 0.02, h) * (1.0 - smoothstep(y0 + 0.02, y0 + 0.32, h));
      curtain *= 0.5 + 0.5 * vnoise(ring * 30.0 + vec2(fi * 7.0, uTime * 0.3));
      a += curtain;
    }
    vec3 ac = mix(vec3(0.1, 1.0, 0.55), vec3(0.55, 0.25, 1.0), smoothstep(0.3, 0.6, h));
    col += ac * a * 0.35 * uAurora * uNight;
  }
  // high cloud deck (medium quality and up; a uniform switch, no recompiles): lit tops, shaded cores, silver lining
  // near the sun, hazy toward the horizon. The same deck is in the environment map, so the sea and metal reflect it.
  if (uCloudFx > 0.0 && h > 0.0) {
    vec2 cd = cloudDeck(d, uSunDir, 0.0);
    if (cd.x > 0.003) {
      vec3 cc = mix(uCloudShade, uCloudLit, cd.y);
      float sdc = max(dot(d, uSunDir), 0.0);
      cc += uSunColor * (pow(sdc, 5.0) * (1.0 - cd.x) * 1.3 + pow(sdc, 28.0) * 0.5) * uSunVis * (1.0 - uNight);
      cc += vec3(0.6, 0.65, 0.8) * pow(max(dot(d, uMoonDir), 0.0), 12.0) * (1.0 - cd.x) * 0.25 * uMoonVis;
      cc = mix(cc, uHorizon, (1.0 - smoothstep(0.0, 0.3, h)) * 0.6);
      col = mix(col, cc, cd.x * 0.9 * uCloudFx);
    }
  }
  // storm overcast
  col = mix(col, uStormTint * (0.6 + 0.4 * t), uStorm * 0.85);
  col += vec3(0.7, 0.75, 1.0) * uFlash * 1.5;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const cloudVert = /* glsl */`
attribute vec4 aOffset; // xyz pos, w scale
attribute vec2 aShade;  // x: puff shade, y: rotation
uniform vec3 uCamRight, uCamUp, uSunDir;
varying vec2 vUv; varying float vShade; varying float vH; varying float vDist; varying vec3 vView; varying vec2 vSunUv;
void main(){
  float c = cos(aShade.y), s = sin(aShade.y);
  vec2 p = vec2(position.x * c - position.y * s, position.x * s + position.y * c);
  vUv = uv; vShade = aShade.x; vH = p.y + 0.5; // top of the puff on screen (the quad itself is spun at random)
  // the sun's direction across the screen, taken into the puff's own (spun, squashed) uv frame: self-shadow lookups
  vec2 sd = vec2(dot(uSunDir, uCamRight), dot(uSunDir, uCamUp) / 0.62);
  vSunUv = vec2(sd.x * c + sd.y * s, -sd.x * s + sd.y * c) * 0.08;
  vec3 wp = aOffset.xyz + (uCamRight * p.x + uCamUp * p.y * 0.62) * aOffset.w;
  vDist = length(wp - cameraPosition); vView = (wp - cameraPosition) / max(vDist, 0.001);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;
const cloudFrag = /* glsl */`
uniform sampler2D uTex; uniform vec3 uLit, uShadow, uFogColor, uSunDir, uSunCol; uniform float uOpacity, uFlash, uFar, uSunAmt, uCloudFx;
varying vec2 vUv; varying float vShade; varying float vH; varying float vDist; varying vec3 vView; varying vec2 vSunUv;
void main(){
  vec4 t = texture2D(uTex, vUv);
  float a = t.a * uOpacity;
  if (a < 0.01) discard;
  float lit = clamp(vH * 0.9 + vShade * 0.5, 0.0, 1.0);
  // medium+: self-shadowing — denser puff toward the sun means this side is in shade, the sun-facing rim is lit
  if (uCloudFx > 0.0) { float ts = texture2D(uTex, vUv + vSunUv).a; lit = clamp(lit * 0.6 + 0.4 + (t.a - ts) * 2.4, 0.0, 1.0); }
  vec3 col = mix(uShadow, uLit, lit) * (0.85 + t.r * 0.25);
  // silver lining: thin cloud edges light up when the sun is behind them, and the sun side gets a warm glow
  float toSun = max(dot(vView, uSunDir), 0.0);
  col += uSunCol * (pow(toSun, 6.0) * (0.25 + (1.0 - smoothstep(0.12, 0.7, t.a)) * 1.6) + pow(toSun, 2.0) * 0.08) * uSunAmt;
  col += vec3(0.8,0.85,1.0) * uFlash;
  float fog = smoothstep(uFar * 0.45, uFar, vDist);
  col = mix(col, uFogColor, fog * 0.8);
  gl_FragColor = vec4(col, a * (1.0 - fog * 0.6));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Sky {
  constructor(scene) {
    this.scene = scene;
    this.hour = 9.0; // start in the morning
    this.dayLength = 14 * 60; // seconds per full day
    this.paused = false;
    this.zenith = new THREE.Color(); this.horizon = new THREE.Color(); this.sunColor = new THREE.Color(); this.ambColor = new THREE.Color(); this.fogColor = new THREE.Color();
    this.sunDir = new THREE.Vector3(0, 1, 0); this.moonDir = new THREE.Vector3(0, 1, 0); this.lightDir = new THREE.Vector3(0, 1, 0);
    this.sunI = 1; this.ambI = 1; this.night = 0; this.flash = 0;
    this.weather = { cloud: 0.3, storm: 0, fog: 0, rain: 0 };
    this.uniforms = {
      uZenith: { value: this.zenith }, uHorizon: { value: this.horizon }, uSunDir: { value: this.sunDir }, uSunColor: { value: this.sunColor },
      uMoonDir: { value: this.moonDir }, uTime: { value: 0 }, uNight: { value: 0 }, uAurora: { value: 0.6 }, uStorm: { value: 0 }, uFlash: { value: 0 },
      uSunVis: { value: 1 }, uMoonVis: { value: 0 }, uStormTint: { value: new THREE.Color(0x3a4450) },
      uCloudFx: { value: 0 }, uSkyNoise: { value: skyNoiseTexture() }, uCloudDrift: { value: new THREE.Vector2() }, uCloudCover: { value: 0.3 },
      uCloudLit: { value: new THREE.Color(1, 1, 1) }, uCloudShade: { value: new THREE.Color(0.6, 0.65, 0.75) },
    };
    this.hemiScale = 1; this.hemiI = 1; // hemisphere fill = hemiI * hemiScale (lower when the sky environment map lights the scene)
    const geo = new THREE.SphereGeometry(1, 48, 24);
    this.dome = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: skyVert, fragmentShader: skyFrag, uniforms: this.uniforms, side: THREE.BackSide, depthWrite: false, depthTest: true }));
    this.dome.frustumCulled = false; this.dome.renderOrder = -10; this.dome.scale.setScalar(4000);
    scene.add(this.dome);

    // Lights
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.camera.layers.enable(1); // shadow-only proxies (see shadowProxy in core/materials.js)
    const sc = this.sun.shadow.camera; sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 1; sc.far = 600;
    scene.add(this.sun); scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbfdcff, 0x6b8f6a, 0.8); scene.add(this.hemi);
    this.ambient = new THREE.AmbientLight(0xffffff, 0.2); scene.add(this.ambient);
    scene.fog = new THREE.FogExp2(0xcde8fb, 0.0004);

    this.buildClouds();
    this.update(0, new THREE.Vector3());
  }

  buildClouds() {
    const r = rng(77); const clusters = 70; const perCluster = 7; const count = clusters * perCluster;
    const base = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry(); geo.index = base.index; geo.attributes.position = base.attributes.position; geo.attributes.uv = base.attributes.uv;
    const off = new Float32Array(count * 4), shade = new Float32Array(count * 2);
    this.cloudData = [];
    for (let c = 0; c < clusters; c++) {
      const cx = (r() - 0.5) * 5200, cz = (r() - 0.5) * 5200, cy = 220 + r() * 160; const big = 0.7 + r() * 0.9;
      this.cloudData.push({ x: cx, z: cz, y: cy, big, cover: r() });
      for (let p = 0; p < perCluster; p++) {
        const i = c * perCluster + p;
        off[i * 4] = (r() - 0.5) * 150 * big; off[i * 4 + 1] = (r() - 0.3) * 30 * big; off[i * 4 + 2] = (r() - 0.5) * 80 * big; off[i * 4 + 3] = (90 + r() * 110) * big;
        shade[i * 2] = r() * 0.6; shade[i * 2 + 1] = r() * 6.28;
      }
    }
    this.cloudLocal = off.slice();
    this.cloudOffsets = new THREE.InstancedBufferAttribute(off, 4); this.cloudOffsets.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aOffset', this.cloudOffsets); geo.setAttribute('aShade', new THREE.InstancedBufferAttribute(shade, 2));
    geo.instanceCount = count;
    this.cloudUniforms = { uTex: { value: cloudTexture() }, uLit: { value: new THREE.Color(1, 1, 1) }, uShadow: { value: new THREE.Color(0.6, 0.65, 0.75) }, uOpacity: { value: 0.85 }, uCamRight: { value: new THREE.Vector3() }, uCamUp: { value: new THREE.Vector3() }, uFogColor: { value: new THREE.Color() }, uFlash: { value: 0 }, uFar: { value: 2600 }, uCloudFx: { value: 0 }, uSunDir: { value: this.sunDir }, uSunCol: { value: new THREE.Color() }, uSunAmt: { value: 0 } };
    this.clouds = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: cloudVert, fragmentShader: cloudFrag, uniforms: this.cloudUniforms, transparent: true, depthWrite: false }));
    this.clouds.frustumCulled = false; this.clouds.renderOrder = -5;
    this.scene.add(this.clouds);
    this.cloudDrift = new THREE.Vector2();
  }

  sample(hour) {
    let a = KC[0], b = KC[1];
    for (let i = 0; i < KC.length - 1; i++) if (hour >= KC[i].h && hour <= KC[i + 1].h) { a = KC[i]; b = KC[i + 1]; break; }
    const t = smoothstep(0, 1, (hour - a.h) / Math.max(0.0001, b.h - a.h));
    this.zenith.copy(a.zenC).lerp(b.zenC, t); this.horizon.copy(a.horC).lerp(b.horC, t); this.sunColor.copy(a.sunC).lerp(b.sunC, t);
    this.ambColor.copy(a.ambC).lerp(b.ambC, t); this.fogColor.copy(a.fogC).lerp(b.fogC, t);
    this.sunI = lerp(a.sunI, b.sunI, t); this.ambI = lerp(a.ambI, b.ambI, t);
  }

  get isNight() { return this.hour < 5.3 || this.hour > 19.8; }
  timeLabel() { const h = Math.floor(this.hour), m = Math.floor((this.hour - h) * 60); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; }

  update(dt, center, camera = null, windVec = null, quality = null) {
    if (!this.paused) this.hour = (this.hour + (dt / this.dayLength) * 24) % 24;
    const U = this.uniforms; U.uTime.value += dt;
    this.sample(this.hour);
    // sun path: rise 6:00 east (+x), set 19:00 west
    const sunT = (this.hour - 6) / 13; const el = Math.sin(sunT * Math.PI) * 1.15 - 0.08; const az = sunT * Math.PI;
    this.sunDir.set(Math.cos(az), Math.sin(el), -0.35).normalize();
    const moonT = ((this.hour + 24 - 19.3) % 24) / 11; const mel = Math.sin(clamp(moonT, 0, 1) * Math.PI) * 0.95 - 0.05;
    this.moonDir.set(Math.cos(moonT * Math.PI), Math.sin(mel), 0.4).normalize();
    this.night = 1 - smoothstep(-0.12, 0.08, this.sunDir.y);
    U.uNight.value = this.night; U.uSunVis.value = smoothstep(-0.08, 0.02, this.sunDir.y); U.uMoonVis.value = smoothstep(-0.05, 0.08, this.moonDir.y) * this.night;

    const W = this.weather; const storm = W.storm, over = Math.max(W.cloud * 0.5, storm);
    U.uStorm.value = clamp(storm * 0.9 + W.rain * 0.25 + W.fog * 0.35, 0, 0.95);
    U.uStormTint.value.setRGB(0.22, 0.26, 0.31).lerp(this.horizon, 0.25).multiplyScalar(1 - this.night * 0.8);
    if (W.fog > 0.01) U.uStormTint.value.lerp(_c1.setRGB(0.75, 0.8, 0.85).multiplyScalar(1 - this.night * 0.85), W.fog * (1 - storm));
    // light setup
    const useMoon = this.sunDir.y < 0.02;
    this.lightDir.copy(useMoon ? this.moonDir : this.sunDir);
    if (this.lightDir.y < 0.15) this.lightDir.y = 0.15, this.lightDir.normalize();
    const dim = 1 - over * 0.65 - W.fog * 0.3;
    if (useMoon) { this.sun.color.setRGB(0.55, 0.65, 1.0); this.sun.intensity = 0.55 * U.uMoonVis.value * dim + 0.05; }
    else { this.sun.color.copy(this.sunColor); this.sun.intensity = this.sunI * dim; }
    this.flash = Math.max(0, this.flash - dt * 4);
    U.uFlash.value = this.flash;
    this.hemi.color.copy(this.zenith).lerp(this.horizon, 0.5).lerp(_c1.setRGB(0.75, 0.82, 0.95), 0.45);
    this.hemi.groundColor.setRGB(0.32, 0.36, 0.3).multiplyScalar(0.5 + 0.5 * (1 - this.night));
    this.hemiI = this.ambI * (1.45 - over * 0.3) + this.flash * 3;
    this.hemi.intensity = this.hemiI * this.hemiScale + this.flash * 3 * (1 - this.hemiScale);
    this.ambient.color.copy(this.ambColor); this.ambient.intensity = 0.28 + this.night * 0.15 + this.flash * 2;
    // fog
    const fogC = (this._fogC || (this._fogC = new THREE.Color())).copy(this.fogColor).lerp(U.uStormTint.value, clamp(storm + W.fog * 0.8 + W.rain * 0.3, 0, 1));
    this.scene.fog.color.copy(fogC);
    const viewFar = quality ? quality.viewDist : 1600;
    this.scene.fog.density = (1.6 / viewFar) * 0.5 + W.fog * 0.0055 + storm * 0.0012 + W.rain * 0.0006;
    this.renderClearColor = fogC;

    this.dome.position.copy(center);
    // snap the shadow box to whole shadow-map texels (in the light's view) so shadows don't shimmer while moving
    const sc = this.sun.shadow.camera; const texel = (sc.right - sc.left) / (this.sun.shadow.mapSize.x || 1024);
    const z = _sz.copy(this.lightDir).normalize(); const x = _sx.set(0, 1, 0).cross(z); if (x.lengthSq() < 1e-6) x.set(1, 0, 0); x.normalize(); const y = _sy.copy(z).cross(x);
    const cx = center.dot(x), cy = center.dot(y); const snapped = _sc.copy(center).addScaledVector(x, Math.round(cx / texel) * texel - cx).addScaledVector(y, Math.round(cy / texel) * texel - cy);
    this.sun.position.copy(snapped).addScaledVector(this.lightDir, 250);
    this.sun.target.position.copy(snapped);
    this.sun.target.updateMatrixWorld();

    // clouds
    if (windVec) this.cloudDrift.addScaledVector(windVec, dt * (6 + storm * 14));
    const cover = clamp(W.cloud * 0.9 + storm, 0.08, 1);
    const off = this.cloudOffsets.array, loc = this.cloudLocal; const per = 7; const span = 5200;
    for (let c = 0; c < this.cloudData.length; c++) {
      const cd = this.cloudData[c];
      const show = cd.cover < cover ? 1 : 0;
      let x = cd.x + this.cloudDrift.x - center.x, z = cd.z + this.cloudDrift.y - center.z;
      x = ((x % span) + span * 1.5) % span - span / 2; z = ((z % span) + span * 1.5) % span - span / 2;
      const y = cd.y - storm * 90;
      for (let p = 0; p < per; p++) {
        const i = (c * per + p) * 4;
        off[i] = center.x + x + loc[i]; off[i + 1] = y + loc[i + 1]; off[i + 2] = center.z + z + loc[i + 2]; off[i + 3] = loc[i + 3] * show * (1 + storm * 0.6);
      }
    }
    this.cloudOffsets.needsUpdate = true;
    const CU = this.cloudUniforms;
    if (camera) { CU.uCamRight.value.setFromMatrixColumn(camera.matrixWorld, 0); CU.uCamUp.value.setFromMatrixColumn(camera.matrixWorld, 1); }
    const lit = _lit.copy(this.sunColor).multiplyScalar(Math.max(0.25, this.sunI * 0.45)).lerp(this.horizon, 0.25);
    if (this.night > 0.5) lit.lerp(_c1.setRGB(0.18, 0.22, 0.36), this.night);
    lit.lerp(_c1.setRGB(0.45, 0.48, 0.52).multiplyScalar(1 - this.night * 0.75), storm * 0.85);
    CU.uLit.value.copy(lit);
    CU.uShadow.value.copy(this.zenith).lerp(this.horizon, 0.4).multiplyScalar(0.7).lerp(_c1.setRGB(0.2, 0.22, 0.25).multiplyScalar(1 - this.night * 0.7), storm);
    CU.uSunCol.value.copy(this.sunColor); CU.uSunAmt.value = U.uSunVis.value * (1 - this.night) * (1 - storm) * 0.9;
    CU.uOpacity.value = 0.78 + storm * 0.2; CU.uFogColor.value.copy(fogC); CU.uFlash.value = this.flash * 0.8; CU.uFar.value = viewFar * 1.6;
    // cloud deck on the dome (and in the environment map): same colours as the puffs, coverage from the weather
    U.uCloudLit.value.copy(CU.uLit.value); U.uCloudShade.value.copy(CU.uShadow.value);
    U.uCloudCover.value = clamp(0.25 + cover * 0.62, 0, 0.88); U.uCloudDrift.value.set((this.cloudDrift.x * 0.00006) % 10, (this.cloudDrift.y * 0.00006) % 10); // wraps where both noise layers repeat
    U.uCloudFx.value = CU.uCloudFx.value = quality && (quality.fx ?? 0) >= 1 ? 1 : 0;
  }
}
