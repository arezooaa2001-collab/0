import { THREE, G, clamp, lerp, damp } from './core.js';
import { updateNightMaterials } from './materials.js';
import { fxFog } from './particles.js';
import { QL } from './gfx.js';

const skyVS = `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const skyFS = `
uniform vec3 uTop, uHor, uGround, uSun, uSunCol; uniform float uTime, uNight, uCloud, uSpace;
varying vec3 vDir;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x), mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x), f.y); }
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<5;i++){ v+=a*noise(p); p*=2.03; a*=.5; } return v; }
void main(){
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(uHor, uTop, pow(clamp(h,0.,1.), 0.42));
  col = mix(col, uGround, smoothstep(0.0, -0.25, h));
  float sd = max(dot(d, uSun), 0.);
  col += uSunCol * (pow(sd, 1400.)*40. + (pow(sd, 60.)*0.5 + pow(sd, 6.)*0.18) * (1.0 - uSpace*0.9));
  if(h > 0.){
    vec2 uv = d.xz / (h + 0.12);
    float c = fbm(uv*0.8 + vec2(uTime*0.006, uTime*0.002));
    c = smoothstep(0.52 - uCloud*0.22, 0.86, c) * smoothstep(0.0, 0.2, h);
    float shade = fbm(uv*0.8 + vec2(uTime*0.006+0.06, uTime*0.002+0.04));
    vec3 cc = mix(vec3(1.0), uHor, 0.3) * (1.0 - uNight*0.88) * (0.82 + 0.25*(1.0-shade)) + uSunCol*pow(sd,3.)*0.5;
    c *= 1.0 - uSpace;
    col = mix(col, cc, c*0.92);
    vec3 sp = floor(d*240.);
    float st = fract(sin(dot(sp, vec3(12.9898,78.233,45.164)))*43758.5453);
    col += vec3(smoothstep(0.9972, 1.0, st)) * max(uNight, uSpace) * (1.0 - c) * 2.0;
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const C = (h) => new THREE.Color(h);
const WARM_S = new THREE.Color(0xffe9cc), WARM_G = new THREE.Color(0x8a7f70);
const PAL = {
  day: { top: C(0x2f6fd0), hor: C(0xb3d1ec), sun: C(0xfff0da), sunI: 3.4, hemiS: C(0xcfe3ff), hemiG: C(0x7a6a55), hemiI: 1.1, fog: C(0xb9d0e4) },
  gold: { top: C(0x3a5c9c), hor: C(0xf0a46c), sun: C(0xffa25a), sunI: 2.4, hemiS: C(0xf2c9a8), hemiG: C(0x5a4636), hemiI: 0.9, fog: C(0xd9a98a) },
  night: { top: C(0x040a1c), hor: C(0x1a2848), sun: C(0x9fb6ff), sunI: 0.55, hemiS: C(0x3b4f80), hemiG: C(0x141820), hemiI: 0.75, fog: C(0x18233a) },
};

export class Environment {
  constructor(scene, renderer) {
    this.scene = scene; this.renderer = renderer;
    this.uni = { uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uGround: { value: new THREE.Color(0x3a3530) }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() }, uTime: { value: 0 }, uNight: { value: 0 }, uCloud: { value: 0.5 }, uSpace: { value: 0 } };
    const mat = new THREE.ShaderMaterial({ vertexShader: skyVS, fragmentShader: skyFS, uniforms: this.uni, side: THREE.BackSide, depthWrite: false, fog: false });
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
    else this.lightDir = new THREE.Vector3(-0.35, 0.8, 0.45).normalize();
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
    this.scene.fog.near = (90 - 60 * w) * (1 - 0.78 * dz) * (space ? 2 : 1); this.scene.fog.far = (420 - 230 * w) * (1 - 0.72 * dz) * (space ? 1.6 : 1);
    this.sun.shadow.intensity = 1 - 0.55 * w; // overcast: soft shadows
    this.hemiBase = this.hemi.intensity;
    (this.hemiS0 || (this.hemiS0 = new THREE.Color())).copy(this.hemi.color); (this.hemiG0 || (this.hemiG0 = new THREE.Color())).copy(this.hemi.groundColor);
    fxFog(this.scene.fog.color, this.scene.fog.near, this.scene.fog.far);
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
    this.atmo = a ? { top: C(a.top), hor: C(a.hor), fog: C(a.fog), k: a.k, space: !!a.space, dustCol: a.dust != null ? C(a.dust) : null } : null;
    this.atmoKey = ((this.atmoKey || 0) + 1) % 97;
    this.dust = 0;
    this.birds.off = !!(a && a.space);
    this.setTime(this.hours);
  }
  refreshEnv() {
    const rt = this.pmrem.fromScene(this.envScene, 0, 0.1, 500);
    if (this.envRT) this.envRT.dispose();
    this.envRT = rt; this.scene.environment = rt.texture;
  }
  update(dt, target, camPos) {
    this.uni.uTime.value += dt;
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
