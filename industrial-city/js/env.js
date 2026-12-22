import { THREE, G, clamp, lerp, damp } from './core.js';
import { updateNightMaterials } from './materials.js';
import { fxLight, SUNV } from './particles.js';
import { QL } from './gfx.js';
import { ATM, SU, SkyMap } from './surface.js';

const skyVS = `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
// The sky: a clear-air gradient, heaped clouds lit by the sun with their own shaded sides, high
// thin cirrus, the moon with its seas, stars and the Milky Way, polar lights and, away from the
// Earth, nebulas. Clouds come from the shared noise texture, so they cost a few lookups.
const skyFS = `
uniform vec3 uTop, uHor, uGround, uSun, uSunCol, uFogC, uGlow, uMoon; uniform float uTime, uNight, uCloud, uSpace, uAurora, uGlowK, uGold;
uniform sampler2D uNoiT;
varying vec3 vDir;
float hash(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7)))*43758.5453); }
float cl(vec2 p){
  vec2 w = vec2(uTime*0.0011, uTime*0.0004);
  float v = texture2D(uNoiT, p*0.055 + w).r*0.55 + texture2D(uNoiT, p*0.13 + w*1.7 + 0.37).b*0.27;
  v += texture2D(uNoiT, p*0.31 + w*2.6).g*0.12 + texture2D(uNoiT, p*0.83 + w*4.0).r*0.06;
  return v;
}
vec3 stars(vec3 d, float dens){
  vec3 c = vec3(0.0);
  for (int k = 0; k < 2; k++) {
    float sc = k == 0 ? 70.0 : 130.0; vec3 p = d*sc, i = floor(p); float h = hash(i + float(k)*31.0);
    if (h > dens) {
      vec3 o = vec3(hash(i+1.7), hash(i+5.3), hash(i+9.1))*0.6 + 0.2; float r = length(p - i - o), m = (h - dens)/(1.0 - dens);
      float tw = 0.75 + 0.25*sin(uTime*(2.0 + 5.0*m) + h*90.0);
      c += smoothstep(0.16 + 0.12*m, 0.0, r)*(0.35 + 1.9*m*m)*tw*mix(vec3(0.7,0.82,1.0), vec3(1.0,0.86,0.66), hash(i+3.3));
    }
  }
  return c;
}
void main(){
  vec3 d = normalize(vDir);
  float h = d.y, hp = max(h, 0.0);
  vec3 col = mix(uHor, uTop, 1.0 - exp(-hp*3.4));
  col = mix(col, uTop*0.72, smoothstep(0.45, 1.0, h)*0.6);
  float sd = max(dot(d, uSun), 0.0), day = 1.0 - max(uNight, uSpace);
  // warm band along the horizon under a low sun
  vec2 hd = normalize(d.xz + 1e-5), hs = normalize(uSun.xz + 1e-5); float az = max(0.0, dot(hd, hs));
  col += uSunCol*uGold*(pow(az, 3.0)*exp(-hp*7.0)*0.42 + pow(az, 14.0)*exp(-hp*12.0)*0.4);
  col += vec3(0.75,0.25,0.42)*uGold*(1.0-az)*exp(-abs(h-0.16)*9.0)*0.1;
  // stars, and the band of the galaxy
  float dark = max(uNight, uSpace);
  vec3 night = vec3(0.0);
  if (dark > 0.02 && h > -0.02) {
    vec3 gp = normalize(vec3(0.46, 0.52, -0.72)); float gb = exp(-pow(dot(d, gp)*3.6, 2.0));
    vec2 gu = vec2(atan(d.x, d.z)*0.9, d.y*1.3); float gn = texture2D(uNoiT, gu*0.4).r*0.6 + texture2D(uNoiT, gu*1.3 + 0.2).b*0.4;
    night = stars(d, 0.985 - gb*0.02);
    night += mix(vec3(0.16,0.2,0.36), vec3(0.42,0.32,0.36), gn)*gb*smoothstep(0.32, 0.85, gn)*0.4;
    if (uSpace > 0.5) {
      float n1 = texture2D(uNoiT, gu*0.22 + 0.5).r, n2 = texture2D(uNoiT, gu*0.35 + 0.13).b;
      night += vec3(0.42,0.12,0.5)*pow(n1, 3.0)*0.34 + vec3(0.06,0.26,0.42)*pow(n2, 3.0)*0.34;
    }
    night *= dark*smoothstep(-0.02, 0.18, h + uSpace);
  }
  // the moon: a lit ball with darker seas
  float md = dot(d, uMoon); vec3 moon = vec3(0.0); float mcov = 0.0;
  if (uNight > 0.02 && uSpace < 0.5) {
    vec3 mx = normalize(cross(uMoon, vec3(0.0,1.0,0.0))), my = cross(mx, uMoon); vec2 q = vec2(dot(d, mx), dot(d, my))/0.034; float r2 = dot(q, q);
    if (md > 0.0 && r2 < 1.0) {
      vec3 mn = vec3(q, sqrt(1.0 - r2)); float lit = smoothstep(-0.12, 0.5, dot(mn, normalize(vec3(0.62, 0.25, 0.74))));
      float sea = smoothstep(0.42, 0.62, texture2D(uNoiT, q*0.11 + 0.2).r), pit = texture2D(uNoiT, q*0.45).g;
      moon = vec3(1.0,0.97,0.9)*(0.06 + lit*(1.55 - sea*0.6 - pit*0.25))*1.5; mcov = smoothstep(1.0, 0.93, r2);
    }
    night *= 1.0 - mcov;
    col += vec3(0.5,0.6,0.85)*(pow(max(md,0.0), 90.0)*0.22 + pow(max(md,0.0), 12.0)*0.06)*uNight;
  }
  col += night + moon*mcov*uNight;
  // the sun: a hard disc in a soft glow
  col += uSunCol*(smoothstep(0.99985, 0.99995, sd)*46.0*step(0.01, day + uSpace) + pow(sd, 900.0)*5.0*(1.0 - uSpace*0.7) + (pow(sd, 90.0)*0.42 + pow(sd, 9.0)*0.16)*(1.0 - uSpace*0.95));
  if (h > 0.005) {
    // polar lights: curtains of light folded by the noise
    if (uAurora > 0.01) {
      vec3 au = vec3(0.0);
      for (int i = 0; i < 10; i++) {
        float y = 1.0 + float(i)*0.085; vec2 p = d.xz/(h + 0.16)*y; float n = texture2D(uNoiT, p*0.045 + vec2(uTime*0.0016, 0.0)).r + texture2D(uNoiT, p*0.12 - vec2(uTime*0.0024, 0.1)).b*0.3;
        float ln = exp(-abs(n - 0.62)*34.0), k = float(i)/10.0; ln *= 0.55 + 0.45*texture2D(uNoiT, vec2(p.x*0.6 + p.y*0.2, uTime*0.004)).g;
        au += mix(vec3(0.12,1.0,0.5), vec3(0.55,0.2,0.95), k*k)*ln*(1.0 - k*0.75);
      }
      col += au*0.17*uAurora*smoothstep(0.02, 0.25, h);
    }
    if (uSpace < 0.5) {
      vec2 uv = d.xz/(h + 0.09); float cov = mix(0.6, 0.34, uCloud), fade = smoothstep(0.012, 0.17, h);
      // thin ice clouds, combed by the wind
      vec2 cu = vec2(uv.x*0.05 + uv.y*0.02, uv.y*0.19 - uv.x*0.05) + uTime*0.0005; float ci = texture2D(uNoiT, cu*0.6).r*0.6 + texture2D(uNoiT, cu*2.1).b*0.4;
      ci = smoothstep(0.5, 0.95, ci)*0.42*fade*(1.0 - uCloud*0.6);
      vec3 lc = mix(vec3(1.0), uSunCol, 0.55)*(1.0 - uNight*0.93) + vec3(0.035,0.045,0.075)*uNight;
      col = mix(col, lc*1.05 + uSunCol*pow(sd, 8.0)*0.7, ci);
      float c = cl(uv), dn = smoothstep(cov, cov + 0.2, c);
      if (dn > 0.0) {
        // light: how much cloud lies between here and the sun
        vec2 sv = (uSun.y > 0.02 ? uSun.xz : -uMoon.xz)/(abs(uSun.y) + 0.35);
        #ifdef SKY_HQ
        float o = max(0.0, cl(uv + sv*0.22) - cov) + max(0.0, cl(uv + sv*0.55) - cov)*0.8 + max(0.0, cl(uv + sv*1.1) - cov)*0.6;
        #else
        float o = max(0.0, cl(uv + sv*0.35) - cov)*2.2;
        #endif
        float li = exp(-o*4.6), thick = smoothstep(cov, cov + 0.42, c);
        vec3 shade = mix(uTop*0.5 + uHor*0.42, uHor*0.62, 0.5)*(1.0 - uCloud*0.25);
        vec3 cc = mix(shade, lc*1.28, li*(1.0 - thick*0.28));
        cc += uSunCol*(pow(sd, 7.0)*0.55 + pow(sd, 60.0)*1.6)*(1.0 - thick)*day;
        col = mix(col, cc, dn*fade*0.96);
      }
    }
  }
  // down at the horizon everything melts into the air
  float s = max(0.0, dot(d, uSun)); vec3 air = uFogC + uGlow*(pow(s, 5.0)*0.45 + pow(s, 40.0)*0.55)*uGlowK;
  col = mix(air, col, smoothstep(-0.015, 0.11, h));
  col = mix(col, uGround, smoothstep(0.0, -0.3, h));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const C = (h) => new THREE.Color(h);
const MOON = new THREE.Vector3(-0.42, 0.5, 0.62).normalize();
const WARM_S = new THREE.Color(0xffe9cc), WARM_G = new THREE.Color(0x8a7f70);
const PAL = {
  day: { top: C(0x1f5fcc), hor: C(0xa9cdf0), sun: C(0xfff0d8), sunI: 3.9, hemiS: C(0xbcd8ff), hemiG: C(0x8a7a62), hemiI: 1.0, fog: C(0xb0cbe6) },
  gold: { top: C(0x355cb0), hor: C(0xf4b684), sun: C(0xffa354), sunI: 4.3, hemiS: C(0xc2cef0), hemiG: C(0x6e5646), hemiI: 1.0, fog: C(0xd2b2a2) },
  night: { top: C(0x050a1e), hor: C(0x18264a), sun: C(0xc0ccf0), sunI: 0.72, hemiS: C(0x4d5f86), hemiG: C(0x1d1f26), hemiI: 0.86, fog: C(0x16213c) },
};

export class Environment {
  constructor(scene, renderer) {
    this.scene = scene; this.renderer = renderer;
    this.uni = { uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uGround: { value: new THREE.Color(0x3a3530) }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() }, uTime: { value: 0 }, uNight: { value: 0 }, uCloud: { value: 0.5 }, uSpace: { value: 0 }, uAurora: { value: 0 }, uFogC: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uGlowK: { value: 0 }, uGold: { value: 0 }, uMoon: { value: new THREE.Vector3(-0.35, 0.8, 0.45).normalize() }, uNoiT: SU.uNoiT };
    this.map = new SkyMap(renderer);
    const mat = new THREE.ShaderMaterial({ vertexShader: skyVS, fragmentShader: skyFS, uniforms: this.uni, side: THREE.BackSide, depthWrite: false, fog: false, defines: G.quality === 'high' || G.quality === 'ultra' ? { SKY_HQ: '' } : {} });
    this.skyMat = mat;
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 16), mat);
    this.sky.renderOrder = -10; this.sky.frustumCulled = false;
    scene.add(this.sky);
    this.envScene = new THREE.Scene();
    this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), mat));
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envRT = null; this.lastEnvSun = -9;

    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.03;
    scene.add(this.sun); scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
    scene.add(this.hemi);
    this.birds = new Birds(scene);
    scene.fog = new THREE.Fog(0xb9d0e4, 90, 420);
    this.setShadowQuality('high');
    this.hours = 8.5; this.tmp = new THREE.Color(); this.sunDir = new THREE.Vector3();
  }
  setShadowQuality(q) {
    const s = this.sun.shadow;
    const L = QL[q] || QL.high;
    const size = Math.min(L.shadow || 1024, this.renderer.capabilities.maxTextureSize || 4096);
    this.sun.castShadow = L.shadow > 0;
    if (s.map) { s.map.dispose(); s.map = null; }
    s.mapSize.set(size, size);
    // a wider box with the bigger maps: sharp shadows reach further from the player
    const r = L.sr || 30;
    s.radius = q === 'ultra' ? 3 : 2; s.blurSamples = q === 'ultra' ? 12 : 8;
    const cam = s.camera; cam.left = -r; cam.right = r; cam.top = r; cam.bottom = -r; cam.near = 1; cam.far = 260; cam.updateProjectionMatrix();
    this.shadowR = r; this.shadowTexel = (2 * r) / size;
  }
  setTime(h) {
    this.hours = ((h % 24) + 24) % 24;
    const dayT = (this.hours - 6) / 12; // 0 at 6am, 1 at 6pm
    const el = Math.sin(dayT * Math.PI) * 1.08;
    const az = dayT * Math.PI;
    const s = Math.sin(el);
    const night = clamp((0.06 - s) / 0.2, 0, 1);
    const day = clamp((s - 0.12) / 0.3, 0, 1);
    const gold = clamp(1 - night - day, 0, 1);
    const mix = (k) => { const t = this.tmp.setRGB(0, 0, 0); t.r = PAL.day[k].r * day + PAL.gold[k].r * gold + PAL.night[k].r * night; t.g = PAL.day[k].g * day + PAL.gold[k].g * gold + PAL.night[k].g * night; t.b = PAL.day[k].b * day + PAL.gold[k].b * gold + PAL.night[k].b * night; return t; };
    const num = (k) => PAL.day[k] * day + PAL.gold[k] * gold + PAL.night[k] * night;
    // sun direction (east in the morning, high in the south at noon)
    const sd = this.sunDir.set(Math.cos(az) * Math.cos(el), Math.sin(el), 0.35 + 0.4 * Math.cos(el)).normalize();
    this.uni.uSun.value.copy(sd);
    this.uni.uTop.value.copy(mix('top')); this.uni.uHor.value.copy(mix('hor'));
    this.uni.uSunCol.value.copy(mix('sun')).multiplyScalar(1 - night * 0.9);
    this.uni.uNight.value = night;
    this.uni.uGround.value.copy(mix('fog')).multiplyScalar(0.55);
    // light: sun by day, moon by night
    if (s > -0.02) { this.lightDir = sd.clone(); if (this.lightDir.y < 0.12) this.lightDir.y = 0.12; this.lightDir.normalize(); }
    else this.lightDir = MOON.clone();
    this.sun.color.copy(mix('sun')); this.sun.intensity = num('sunI');
    this.hemi.color.copy(mix('hemiS')); this.hemi.groundColor.copy(mix('hemiG')); this.hemi.intensity = num('hemiI');
    this.scene.fog.color.copy(mix('fog'));
    // a themed region: its own sky and air (desert haze, icy blue, volcanic red, airless black)
    const A = this.atmo, space = A && A.space ? 1 : 0;
    this.uni.uSpace.value = space;
    if (A) {
      const k = A.k * (1 - night * 0.55);
      this.uni.uTop.value.lerp(A.top, k); this.uni.uHor.value.lerp(A.hor, k);
      this.scene.fog.color.lerp(A.fog, k); this.uni.uGround.value.lerp(A.fog, k * 0.6).multiplyScalar(1 - 0.3 * k);
      this.hemi.color.lerp(A.hor, k * 0.4);
      if (space) { this.uni.uTop.value.setRGB(0, 0, 0); this.uni.uHor.value.setRGB(0.02, 0.02, 0.04); this.scene.fog.color.setRGB(0.05, 0.05, 0.07); this.uni.uGround.value.setRGB(0.04, 0.04, 0.05); this.sun.intensity = Math.max(this.sun.intensity, 2.6); this.sun.color.setRGB(1, 0.97, 0.92); this.hemi.intensity *= 0.55; this.uni.uSunCol.value.setRGB(1, 0.95, 0.85); }
    }
    // rain: grey sky, dim sun, thick fog
    const w = this.wet || 0;
    if (w > 0.001) {
      const grey = this.tmp2 || (this.tmp2 = new THREE.Color());
      grey.setRGB(0.42, 0.46, 0.5).multiplyScalar(1 - night * 0.8);
      this.uni.uTop.value.lerp(grey, 0.7 * w); this.uni.uHor.value.lerp(grey, 0.6 * w);
      this.uni.uSunCol.value.multiplyScalar(1 - 0.85 * w);
      this.scene.fog.color.lerp(grey, 0.65 * w);
      this.sun.intensity *= 1 - 0.7 * w; this.hemi.intensity *= 1 - 0.2 * w;
    }
    // a sand storm or a blizzard: the air closes in
    const dz = this.dust || 0;
    if (dz > 0.001 && A) { const dc = this.tmp3 || (this.tmp3 = new THREE.Color()); dc.copy(A.dustCol || A.fog).multiplyScalar(1 - night * 0.7); this.scene.fog.color.lerp(dc, dz * 0.85); this.uni.uHor.value.lerp(dc, dz * 0.8); this.uni.uTop.value.lerp(dc, dz * 0.6); this.sun.intensity *= 1 - 0.6 * dz; }
    this.scene.fog.near = (90 - 60 * w) * (1 - 0.78 * dz) * (space ? 2 : 1); this.scene.fog.far = (860 - 610 * w) * (1 - 0.82 * dz) * (space ? 1.6 : 1);
    // the air: hazy down low, clear up high, glowing towards a low sun
    const F = this.scene.fog, U = this.uni, gk = (day * 0.2 + gold * 0.85) * (1 - 0.8 * w) * (space ? 0 : 1);
    F.color.lerp(U.uHor.value, 0.35);
    U.uFogC.value.copy(F.color); U.uGlow.value.copy(U.uSunCol.value); U.uGlowK.value = gk; U.uGold.value = gold * (1 - 0.85 * w) * (space ? 0 : 1);
    U.uCloud.value = clamp((this.cloud ?? 0.42) + 0.6 * w, 0, 1); U.uMoon.value.copy(MOON);
    U.uAurora.value = A && A.aurora ? clamp((night - 0.35) / 0.5, 0, 1) * (1 - dz * 0.7) : 0;
    SU.uLampC.value.w = space ? 0.7 : clamp((night - 0.25) / 0.5, 0, 1);
    ATM.set([F.color.r, F.color.g, F.color.b, F.near * 0.35, U.uGlow.value.r, U.uGlow.value.g, U.uGlow.value.b, F.far * 1.12, sd.x, sd.y, sd.z, gk, 1 / (64 + 60 * Math.max(w, dz)), 0, 0.86 * (1 - 0.6 * Math.max(w, dz)), 0]);
    // clouds in front of the sun make moving patches of shade by day
    SU.uEnvA.value.z = day * (1 - w) * (space ? 0 : 1) * 0.5;
    this.map.sun(this.lightDir); SUNV.value.copy(this.lightDir);
    this.sun.shadow.intensity = 1 - 0.55 * w; // overcast: soft shadows
    this.hemiBase = this.hemi.intensity;
    (this.hemiS0 || (this.hemiS0 = new THREE.Color())).copy(this.hemi.color); (this.hemiG0 || (this.hemiG0 = new THREE.Color())).copy(this.hemi.groundColor);
    { const h = this.hemi, k = this.sun, a = h.intensity * 0.42, b = k.intensity * 0.17; fxLight(h.color.r * a + k.color.r * b, h.color.g * a + k.color.g * b, h.color.b * a + k.color.b * b); }
    this.scene.environmentIntensity = 0.55 + day * 0.35 - night * 0.3;
    G.night = night;
    updateNightMaterials(night);
    // refresh reflections when the sky changed enough
    const key = Math.round(this.hours * 3) * 100 + Math.round(w * 3) * 10 + Math.round(dz * 3) + (this.atmoKey || 0) * 1000;
    if (key !== this.lastEnvSun) { this.lastEnvSun = key; this.refreshEnv(); }
  }
  // the themed air of a region (or null for the home zones)
  setAtmo(a) {
    const C = (h) => new THREE.Color(h);
    this.atmo = a ? { top: C(a.top), hor: C(a.hor), fog: C(a.fog), k: a.k, space: !!a.space, aurora: !!a.aurora, dustCol: a.dust != null ? C(a.dust) : null } : null;
    this.atmoKey = ((this.atmoKey || 0) + 1) % 97;
    this.dust = 0;
    this.birds.off = !!(a && a.space);
    this.setTime(this.hours);
  }
  // a new zone: photograph it from above (roofs, walls, grass) and pick what settles on it
  setZone(K, isGrass) {
    this.map.bake(K, isGrass);
    const A = K && K.atmo, c = SU.uCover.value; c.set(1, 1, 1, 0);
    const cov = A && A.fall === 'snow' ? [0xf2f7ff, 0.92] : A && A.fall === 'sand' ? [0xd9b67c, 0.42] : A && A.fall === 'ash' ? [0x4a4340, 0.5] : A && A.k === 'salt' ? [0xf6f2ee, 0.35] : null;
    if (cov) { const q = new THREE.Color(cov[0]); c.set(q.r, q.g, q.b, cov[1]); }
    if (this.lightDir) this.map.sun(this.lightDir);
  }
  refreshEnv() {
    const rt = this.pmrem.fromScene(this.envScene, 0, 0.1, 500);
    if (this.envRT) this.envRT.dispose();
    this.envRT = rt; this.scene.environment = rt.texture;
  }
  update(dt, target, camPos) {
    this.uni.uTime.value += dt;
    // what every surface needs to know this frame: rain, time, and where the real shadows end
    SU.uEnvA.value.x = this.wet || 0; SU.uEnvA.value.y = this.uni.uTime.value; SU.uEnvA.value.w = clamp(((this.rainNow || 0) - 0.05) * 1.6, 0, 1);
    SU.uShC.value.set(target.x, target.z, this.sun.castShadow ? this.shadowR : 0.01, 1);
    // under a roof at night the hall's own lights are on: warm, even light instead of moonlight
    this.ind = damp(this.ind || 0, this.indoor ? 1 : 0, 2.2, dt);
    const fi = this.ind * (G.night || 0);
    let I = lerp(this.hemiBase || 1, 1.55, fi);
    if (this.hemiS0) { this.hemi.color.copy(this.hemiS0).lerp(WARM_S, fi); this.hemi.groundColor.copy(this.hemiG0).lerp(WARM_G, fi); }
    // lightning flash (dimmer indoors)
    if (this.flash > 0 || this.flashOn) {
      this.flash = Math.max(0, (this.flash || 0) - dt * 3.2);
      const f = this.flash > 0.6 ? 1 : this.flash > 0.35 ? 0.2 : this.flash > 0.15 ? 0.8 : this.flash;
      I *= 1 + f * 5 * (1 - this.ind * 0.75); this.flashOn = this.flash > 0;
    }
    this.hemi.intensity = I;
    this.sky.position.copy(camPos);
    this.birds.update(dt, target, this.uni.uNight.value, this.uni.uCloud.value);
    // shadow box follows the player, snapped to texels to avoid shimmering
    const tx = Math.round(target.x / this.shadowTexel) * this.shadowTexel, tz = Math.round(target.z / this.shadowTexel) * this.shadowTexel;
    this.sun.target.position.set(tx, 0, tz);
    this.sun.position.set(tx + this.lightDir.x * 120, this.lightDir.y * 120, tz + this.lightDir.z * 120);
  }
}

// flocks of birds wheeling over the site by day: all of them in one small mesh rebuilt each frame
class Birds {
  constructor(scene) {
    const R = Math.random;
    this.flocks = [];
    for (let f = 0; f < 3; f++) {
      const n = 7 + Math.floor(R() * 6), birds = [];
      for (let i = 0; i < n; i++) birds.push({ ox: (R() - 0.5) * 9, oy: (R() - 0.5) * 3, oz: (R() - 0.5) * 9, ph: R() * 6.3, ph2: R() * 6.3, fq: 6 + R() * 3 });
      this.flocks.push({ birds, a: R() * 6.3, r: 35 + R() * 40, h: 26 + R() * 16, w: (R() < 0.5 ? -1 : 1) * (0.1 + R() * 0.08), cx: (R() - 0.5) * 60, cz: (R() - 0.5) * 60, drift: R() * 6.3 });
    }
    this.n = this.flocks.reduce((k, f) => k + f.birds.length, 0);
    const geo = this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(this.n * 9 * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x24282c, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this.t = 0; this.home = new THREE.Vector3();
  }
  update(dt, target, night, cloud) {
    this.t += dt;
    const show = night < 0.55 && cloud < 0.85 && !this.off;
    this.mesh.visible = show;
    if (!show) return;
    // the flocks' common centre drifts after the player slowly
    this.home.x += (target.x - this.home.x) * Math.min(1, dt * 0.15);
    this.home.z += (target.z - this.home.z) * Math.min(1, dt * 0.15);
    const P = this.pos, t = this.t; let k = 0;
    const put = (x, y, z) => { P[k++] = x; P[k++] = y; P[k++] = z; };
    for (const F of this.flocks) {
      F.a += F.w * dt;
      F.drift += dt * 0.05;
      const cx = this.home.x + F.cx + Math.cos(F.drift) * 20, cz = this.home.z + F.cz + Math.sin(F.drift * 1.3) * 20;
      const yaw = Math.atan2(-Math.sin(F.a) * F.w, Math.cos(F.a) * F.w);   // tangent of the circle
      const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
      const bank = F.w > 0 ? 0.22 : -0.22;
      for (const b of F.birds) {
        const wob = Math.sin(t * 0.8 + b.ph) * 1.2;
        const x = cx + Math.cos(F.a) * F.r + b.ox * rx + b.oz * fx + wob * rx;
        const z = cz + Math.sin(F.a) * F.r + b.ox * rz + b.oz * fz + wob * rz;
        const y = F.h + b.oy + Math.sin(t * 0.6 + b.ph2) * 1.5;
        // flap in bursts, glide in between
        const burst = Math.sin(t * 0.5 + b.ph2) > -0.2;
        const lift = burst ? Math.sin(t * b.fq + b.ph) * 0.42 : 0.1;
        const s = 0.62, hl = (lift - bank) * s, hr = (lift + bank) * s;
        // body
        put(x + fx * 0.32, y, z + fz * 0.32); put(x - fx * 0.3 + rx * 0.05, y, z - fz * 0.3 + rz * 0.05); put(x - fx * 0.3 - rx * 0.05, y, z - fz * 0.3 - rz * 0.05);
        // wings
        put(x + fx * 0.14, y, z + fz * 0.14); put(x - fx * 0.12, y, z - fz * 0.12); put(x + rx * s - fx * 0.12, y + hr, z + rz * s - fz * 0.12);
        put(x - fx * 0.12, y, z - fz * 0.12); put(x + fx * 0.14, y, z + fz * 0.14); put(x - rx * s - fx * 0.12, y + hl, z - rz * s - fz * 0.12);
      }
    }
    this.geo.attributes.position.needsUpdate = true;
  }
}
