// Weather: smooth transitions between sunny / cloudy / foggy / rainy / storm, wind, GPU rain & snow streaks,
// lightning bolts with thunder, rainbow after rain, ocean wave height.
import * as THREE from 'three';
import { clamp, damp, lerp, rng } from '../core/util.js';

const PRESETS = {
  sunny: { cloud: 0.22, storm: 0, fog: 0, rain: 0, wind: 0.65, waves: 0.85 },
  cloudy: { cloud: 0.85, storm: 0, fog: 0, rain: 0, wind: 0.8, waves: 1.0 },
  foggy: { cloud: 0.5, storm: 0, fog: 1, rain: 0, wind: 0.35, waves: 0.7 },
  rainy: { cloud: 1, storm: 0.25, fog: 0.15, rain: 1, wind: 0.95, waves: 1.15 },
  storm: { cloud: 1, storm: 1, fog: 0.1, rain: 1, wind: 1.25, waves: 1.75 },
};
const NEXT = { sunny: ['sunny', 'sunny', 'cloudy', 'cloudy', 'foggy'], cloudy: ['sunny', 'rainy', 'cloudy', 'foggy', 'sunny'], foggy: ['sunny', 'cloudy'], rainy: ['cloudy', 'storm', 'sunny', 'rainy'], storm: ['rainy', 'cloudy'] };

function rainMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uWind: { value: new THREE.Vector2() }, uAmount: { value: 0 }, uSnow: { value: 0 }, uColor: { value: new THREE.Color(0.8, 0.86, 0.95) }, uBox: { value: new THREE.Vector3(70, 36, 70) } },
    vertexShader: `
      attribute vec4 aSeed; attribute vec2 aCorner;
      uniform float uTime, uAmount, uSnow; uniform vec3 uCam, uBox; uniform vec2 uWind;
      varying float vA; varying vec2 vUv;
      void main(){
        float speed = mix(24.0 + aSeed.w * 10.0, 2.2 + aSeed.w * 1.3, uSnow);
        vec3 p;
        p.y = mod(aSeed.y * uBox.y - uTime * speed, uBox.y) - uBox.y * 0.35;
        vec2 drift = uWind * (uTime * mix(1.2, 0.8, uSnow)) * mix(1.0, 1.4, aSeed.w);
        drift += uSnow * vec2(sin(uTime * 1.3 + aSeed.x * 40.0), cos(uTime * 1.1 + aSeed.z * 40.0)) * 0.8;
        p.x = mod(aSeed.x * uBox.x + drift.x - uCam.x, uBox.x) - uBox.x * 0.5;
        p.z = mod(aSeed.z * uBox.z + drift.y - uCam.z, uBox.z) - uBox.z * 0.5;
        vec3 wp = vec3(uCam.x + p.x, uCam.y + p.y, uCam.z + p.z);
        // streak direction: falling + wind
        vec3 dir = normalize(vec3(uWind.x * 0.06, -1.0, uWind.y * 0.06));
        float len = mix(1.2, 0.08, uSnow);
        float wid = mix(0.022, 0.09, uSnow);
        vec3 toCam = normalize(cameraPosition - wp);
        vec3 side = normalize(cross(dir, toCam));
        if (uSnow > 0.5) { side = normalize(cross(vec3(0.0,1.0,0.0), toCam)); dir = vec3(0.0,1.0,0.0); }
        wp += side * aCorner.x * wid + dir * aCorner.y * len;
        float visible = step(aSeed.w, uAmount);
        vA = visible * (0.35 + 0.4 * aSeed.x) * smoothstep(36.0, 6.0, length(p.xz));
        vUv = aCorner;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uSnow; varying float vA; varying vec2 vUv;
      void main(){
        float a = vA;
        if (uSnow > 0.5) { float d = length(vUv * vec2(1.0, 1.0)); a *= smoothstep(1.0, 0.3, d) * 1.6; }
        else a *= (1.0 - abs(vUv.x)) * smoothstep(-1.0, 0.2, vUv.y);
        if (a < 0.01) discard;
        gl_FragColor = vec4(mix(uColor, vec3(1.0), uSnow), a);
      }`,
  });
}

function makeBolt(seed) {
  const r = rng(seed); const pts = []; let x = 0, y = 0, z = 0; const H = 160;
  const segs = []; const branch = (x0, y0, z0, len, w, depth) => {
    let px = x0, py = y0, pz = z0;
    const n = Math.round(len / 9);
    for (let i = 0; i < n; i++) {
      const nx = px + (r() - 0.5) * 14, ny = py - len / n, nz = pz + (r() - 0.5) * 14;
      segs.push([px, py, pz, nx, ny, nz, w]);
      if (depth < 2 && r() < 0.22) branch(nx, ny, nz, len * 0.35, w * 0.5, depth + 1);
      px = nx; py = ny; pz = nz;
    }
  };
  branch(x, H, z, H, 1.6, 0); void pts; void y;
  const pos = [], uv = [];
  for (const [ax, ay, az, bx, by, bz, w] of segs) {
    // two crossed quads
    for (const [ox, oz] of [[w, 0], [0, w]]) {
      pos.push(ax - ox, ay, az - oz, ax + ox, ay, az + oz, bx + ox, by, bz + oz, ax - ox, ay, az - oz, bx + ox, by, bz + oz, bx - ox, by, bz - oz);
      uv.push(-1, 0, 1, 0, 1, 1, -1, 0, 1, 1, -1, 1);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide,
    uniforms: { uA: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform float uA; varying vec2 vUv; void main(){ float c = 1.0 - abs(vUv.x); gl_FragColor = vec4(vec3(0.75,0.85,1.0) * (0.6 + c * 2.5), c * uA); }',
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.visible = false; return mesh;
}

function makeRainbow() {
  const g = new THREE.RingGeometry(520, 600, 96, 1, 0, Math.PI);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uA: { value: 0 } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uA; varying vec2 vP;
      vec3 hue(float h){ return clamp(abs(mod(h*6.0+vec3(0.0,4.0,2.0),6.0)-3.0)-1.0,0.0,1.0); }
      void main(){ float r = (length(vP) - 520.0) / 80.0; float edge = smoothstep(0.0,0.15,r) * smoothstep(1.0,0.85,r);
        float foot = smoothstep(0.0, 120.0, vP.y);
        vec3 c = hue(r * 0.8); gl_FragColor = vec4(c * 0.55, edge * uA * foot * 0.55); }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.visible = false; return mesh;
}

export class Weather {
  constructor(game) {
    this.game = game; const scene = game.scene;
    this.type = 'sunny'; this.target = { ...PRESETS.sunny }; this.cur = { ...PRESETS.sunny };
    this.cloud = this.cur.cloud; this.storm = 0; this.fog = 0; this.rain = 0;
    this.timer = 160 + Math.random() * 120; this.locked = null;
    this.windAngle = Math.random() * Math.PI * 2; this.windTarget = this.windAngle; this.wind = { x: 0, z: 1, strength: 0.7 };
    this.rainbowT = 0; this.wasRaining = false; this.boltT = 3; this.thunderQueue = [];
    this.snowZone = 0; this.wet = 0; // surface wetness: follows the rain slowly (soaks in ~8 s, dries in ~30 s), read by fx/envlight.js
    // rain streaks
    const N = 2600; const g = new THREE.BufferGeometry();
    const seed = new Float32Array(N * 4 * 4), corner = new Float32Array(N * 4 * 2), idx = new Uint32Array(N * 6);
    const r = rng(77);
    for (let i = 0; i < N; i++) {
      const s = [r(), r(), r(), r()];
      for (let k = 0; k < 4; k++) { seed.set(s, (i * 4 + k) * 4); }
      corner.set([-1, -1, 1, -1, 1, 1, -1, 1], i * 8);
      idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 4 * 3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4)); g.setAttribute('aCorner', new THREE.BufferAttribute(corner, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    this.rainMat = rainMaterial(); this.rainMesh = new THREE.Mesh(g, this.rainMat); this.rainMesh.frustumCulled = false; this.rainMesh.renderOrder = 5; scene.add(this.rainMesh);
    this.bolts = [makeBolt(1), makeBolt(2), makeBolt(3)]; for (const b of this.bolts) scene.add(b);
    this.rainbow = makeRainbow(); scene.add(this.rainbow);
    this.activeBolt = null; this.boltLife = 0;
  }
  get icon() { return this.type; }
  set(type, instant = false) {
    if (!PRESETS[type]) type = 'sunny';
    this.type = type; this.target = { ...PRESETS[type] }; this.timer = 150 + Math.random() * 200;
    if (instant) { Object.assign(this.cur, this.target); this.wet = this.target.rain; }
  }
  lock(type) { this.locked = type; if (type) this.set(type); }

  update(dt, center, camera) {
    const g = this.game; const sky = g.sky;
    if (!this.locked) { this.timer -= dt; if (this.timer <= 0) { const opts = NEXT[this.type]; this.set(opts[Math.floor(Math.random() * opts.length)]); } }
    // regional overrides: storm wall around the secret island, fog near ice
    let regionStorm = 0;
    if (g.world?.stormWall && g.world.stormWall.active) { const d = Math.hypot(center.x - g.world.stormWall.x, center.z - g.world.stormWall.z); regionStorm = clamp(1 - (d - g.world.stormWall.r) / 260, 0, 1); }
    const ice = g.world?.islandById?.('ice'); this.snowZone = ice ? clamp(1 - (Math.hypot(center.x - ice.x, center.z - ice.z) - ice.r * 1.2) / 260, 0, 1) : 0;
    const T = this.target; const k = dt * 0.08;
    for (const key of ['cloud', 'storm', 'fog', 'rain', 'wind', 'waves']) this.cur[key] += (T[key] - this.cur[key]) * Math.min(1, k * (key === 'rain' ? 1.6 : 1));
    this.cloud = Math.max(this.cur.cloud, regionStorm); this.storm = Math.max(this.cur.storm, regionStorm); this.fog = Math.max(this.cur.fog, this.snowZone * 0.25 * (1 - regionStorm));
    this.rain = Math.max(this.cur.rain, regionStorm * 0.9);
    if (g.inInterior) { this.rain = 0; }
    { const wt = this.rain * (1 - this.snowZone); this.wet += (wt - this.wet) * Math.min(1, dt * (wt > this.wet ? 0.12 : 0.035)); }
    sky.weather.cloud = this.cloud; sky.weather.storm = this.storm; sky.weather.fog = this.fog; sky.weather.rain = this.rain;
    // wind wanders
    if (Math.random() < dt * 0.01) this.windTarget = this.windAngle + (Math.random() - 0.5) * 1.6;
    this.windAngle = damp(this.windAngle, this.windTarget, 0.05, dt);
    const ws = clamp(this.cur.wind + regionStorm * 0.4 + Math.sin(g.time * 0.23) * 0.08, 0.2, 1.6);
    this.wind.x = Math.sin(this.windAngle) * ws; this.wind.z = Math.cos(this.windAngle) * ws; this.wind.strength = ws;
    g.ocean.targetWaveScale = clamp(Math.max(this.cur.waves, 1 + regionStorm * 0.8), 0.5, 1.9);
    // rain / snow
    const RU = this.rainMat.uniforms; RU.uTime.value += dt; RU.uCam.value.copy(camera.position); RU.uWind.value.set(this.wind.x * 9, this.wind.z * 9);
    RU.uAmount.value = this.rain * (g.quality?.particles ?? 1); RU.uSnow.value = this.snowZone > 0.5 ? 1 : 0;
    const night = sky.night; RU.uColor.value.setRGB(0.75, 0.82, 0.92).multiplyScalar(1 - night * 0.6);
    this.rainMesh.visible = this.rain > 0.02 && !g.inInterior && !g.underwater;
    // rain splashes on the water near the camera
    if (this.rainMesh.visible && this.snowZone < 0.5 && g.particles) {
      const n = Math.floor(this.rain * dt * 70 + Math.random());
      for (let i = 0; i < n; i++) { const x = center.x + (Math.random() - 0.5) * 40, z = center.z + (Math.random() - 0.5) * 40; const h = g.terrain.heightAt(x, z); g.particles.rainSplash({ x, y: h > 0 ? h + 0.05 : g.ocean.heightAt(x, z) + 0.05, z }); }
    }
    // rainbow after rain (daytime)
    if (this.rain > 0.5) this.wasRaining = true;
    if (this.wasRaining && this.rain < 0.15 && this.storm < 0.1) { this.wasRaining = false; if (sky.night < 0.2) { this.rainbowT = 70; g.onRainbow?.(); } }
    this.rainbowT = Math.max(0, this.rainbowT - dt);
    const ra = clamp(Math.min(this.rainbowT / 8, 1) * (1 - sky.night * 2), 0, 1) * (1 - this.cloud * 0.5);
    this.rainbow.visible = ra > 0.01 && !g.inInterior;
    if (this.rainbow.visible) {
      this.rainbow.material.uniforms.uA.value = ra;
      // opposite the sun, far away
      const sd = sky.sunDir; const ax = -sd.x, az = -sd.z; const l = Math.hypot(ax, az) || 1;
      this.rainbow.position.set(center.x + (ax / l) * 1500, -40, center.z + (az / l) * 1500);
      this.rainbow.lookAt(center.x, -40, center.z);
    }
    // lightning
    if (this.storm > 0.55 && !g.inInterior) {
      this.boltT -= dt;
      if (this.boltT <= 0) { this.boltT = 3 + Math.random() * 9 * (1.6 - this.storm); this.strike(center); }
    }
    if (this.activeBolt) {
      this.boltLife -= dt; const a = this.boltLife > 0 ? (Math.random() < 0.7 ? 1 : 0.3) * Math.min(1, this.boltLife * 5) : 0;
      this.activeBolt.material.uniforms.uA.value = a;
      if (this.boltLife <= 0) { this.activeBolt.visible = false; this.activeBolt = null; }
    }
    for (let i = this.thunderQueue.length - 1; i >= 0; i--) {
      const q = this.thunderQueue[i]; q.t -= dt;
      if (q.t <= 0) { this.thunderQueue.splice(i, 1); g.audio?.play('thunder', { volume: q.vol }); g.cameraCtl?.shake(0.25 * q.vol); g.vibrate?.(40); }
    }
  }
  strike(center, at = null) {
    const g = this.game; const b = this.bolts[Math.floor(Math.random() * this.bolts.length)];
    const ang = Math.random() * Math.PI * 2, dist = 250 + Math.random() * 600;
    const x = at ? at.x : center.x + Math.sin(ang) * dist, z = at ? at.z : center.z + Math.cos(ang) * dist;
    b.position.set(x, 0, z); b.rotation.y = Math.random() * 6.28; b.visible = true; this.activeBolt = b; this.boltLife = 0.35;
    g.sky.flash = 1; const dd = Math.hypot(x - center.x, z - center.z);
    g.audio?.play('lightningCrack', { volume: clamp(1 - dd / 900, 0.2, 1) });
    this.thunderQueue.push({ t: Math.min(2.5, dd / 340), vol: clamp(1.1 - dd / 1000, 0.3, 1) });
  }
  state() { return { type: this.type }; }
}
export { PRESETS as WEATHER_PRESETS };
