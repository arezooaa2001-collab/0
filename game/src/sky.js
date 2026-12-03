// Sky dome, sun/moon, day-night cycle, lighting, fog, weather (rain / snow / lightning), env map
import * as THREE from 'three';
import { G } from './ctx.js';
import { U } from './materials.js';
import { noiseTex } from './textures.js';
import { clamp, lerp, smoothstep } from './noise.js';

const skyVS = `varying vec3 vDir; void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vDir = wp.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * wp; gl_Position.z = gl_Position.w * 0.99999; }`;
const skyFS = `
uniform vec3 uZenith, uHorizon, uSunDir, uMoonDir, uSunCol, uCloudCol, uCloudShade;
uniform float uNightK, uT, uCover, uFlash, uCloudQ;
uniform sampler2D uNoiseT;
varying vec3 vDir;
float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float cn(vec2 uv){ return texture2D(uNoiseT, uv).r; }
void main(){
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.45));
  if (h < 0.0) col = mix(uHorizon, uHorizon * 0.55, clamp(-h * 3.0, 0.0, 1.0));
  float sd = max(dot(d, uSunDir), 0.0);
  col += uSunCol * (pow(sd, 6.0) * 0.35 + pow(sd, 64.0) * 0.6) * (1.0 - uNightK * 0.8);
  col += uSunCol * smoothstep(0.99955, 0.99975, sd) * 8.0 * (1.0 - uNightK);
  float md = max(dot(d, uMoonDir), 0.0);
  col += vec3(0.85, 0.9, 1.0) * smoothstep(0.99935, 0.9996, md) * 1.8 * uNightK;
  col += vec3(0.2, 0.25, 0.4) * pow(md, 30.0) * 0.4 * uNightK;
  // stars
  if (uNightK > 0.01 && h > 0.0) {
    vec3 sp = floor(d * 380.0);
    float s = hash(sp);
    float tw = 0.6 + 0.4 * sin(uT * 3.0 + s * 80.0);
    col += vec3(smoothstep(0.9975, 1.0, s)) * tw * uNightK * 1.6 * clamp(h * 4.0, 0.0, 1.0);
  }
  // clouds
  if (h > -0.02 && uCloudQ > 0.5) {
    vec2 uv = d.xz / (h + 0.12) * 0.09 + vec2(uT * 0.0016, uT * 0.0007);
    float n = cn(uv) * 0.55 + cn(uv * 2.3 + 0.37) * 0.28 + cn(uv * 5.1 - 0.71) * 0.17;
    float c = smoothstep(1.0 - uCover, 1.0 - uCover + 0.32, n);
    float lit = cn(uv + uSunDir.xz * 0.02);
    vec3 cc = mix(uCloudShade, uCloudCol, clamp(0.55 + (n - lit) * 3.0, 0.0, 1.0));
    cc += uSunCol * pow(sd, 8.0) * 0.4 * (1.0 - uNightK);
    float fade = smoothstep(-0.02, 0.18, h);
    col = mix(col, cc, c * fade * 0.95);
  }
  col += vec3(0.8, 0.85, 1.0) * uFlash;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Sky {
  constructor(scene, renderer) {
    this.scene = scene; this.renderer = renderer;
    this.uni = {
      uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uMoonDir: { value: new THREE.Vector3(0, -1, 0) },
      uSunCol: { value: new THREE.Color(1, 0.9, 0.7) }, uCloudCol: { value: new THREE.Color(1, 1, 1) }, uCloudShade: { value: new THREE.Color(0.6, 0.65, 0.72) },
      uNightK: { value: 0 }, uT: { value: 0 }, uCover: { value: 0.45 }, uFlash: { value: 0 }, uNoiseT: { value: noiseTex() }, uCloudQ: { value: 1 },
    };
    const mat = new THREE.ShaderMaterial({ uniforms: this.uni, vertexShader: skyVS, fragmentShader: skyFS, side: THREE.BackSide, depthWrite: false, fog: false });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1800, 48, 24), mat);
    this.dome.frustumCulled = false; this.dome.renderOrder = -10;
    scene.add(this.dome);
    // env scene for PMREM
    this.envScene = new THREE.Scene();
    this.envDome = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), mat);
    this.envScene.add(this.envDome);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(90, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x4a5a40 }));
    ground.position.y = -4; this.envGround = ground; this.envScene.add(ground);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envRT = null; this.lastEnvKey = '';

    this.sun = new THREE.DirectionalLight(0xffffff, 2.6);
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.04;
    scene.add(this.sun); scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbfd8ff, 0x5a5040, 0.9);
    scene.add(this.hemi);
    this.fog = new THREE.Fog(0xaabbcc, 80, 500);
    scene.fog = this.fog;
    this.sunDir = new THREE.Vector3();
    this.weather = 'clear'; this.weatherT = 0; this.cover = 0.35; this.rain = 0; this.snow = 0; this.fogK = 0; this.flash = 0; this.nextBolt = 8;
    this.autoWeather = true; this.forced = null;
    this.buildPrecip();
    this.underwater = false;
  }

  buildPrecip() {
    const N = 3000;
    const pos = new Float32Array(N * 2 * 3);
    this.drops = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { this.drops[i * 3] = (Math.random() - 0.5) * 60; this.drops[i * 3 + 1] = Math.random() * 30; this.drops[i * 3 + 2] = (Math.random() - 0.5) * 60; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rainMesh = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xaabbd0, transparent: true, opacity: 0.45, depthWrite: false }));
    this.rainMesh.frustumCulled = false; this.rainMesh.visible = false;
    this.scene.add(this.rainMesh);
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    this.snowMesh = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.12, transparent: true, opacity: 0.9, depthWrite: false }));
    this.snowMesh.frustumCulled = false; this.snowMesh.visible = false;
    this.scene.add(this.snowMesh);
    this.precipN = N;
  }

  setShadows(q) {
    const s = this.sun;
    s.castShadow = q.shadows > 0;
    if (q.shadows > 0) {
      s.shadow.mapSize.set(q.shadowSize, q.shadowSize);
      if (s.shadow.map) { s.shadow.map.dispose(); s.shadow.map = null; }
      const d = q.shadowDist;
      Object.assign(s.shadow.camera, { left: -d, right: d, top: d, bottom: -d, near: 1, far: 600 });
      s.shadow.camera.updateProjectionMatrix();
    }
  }

  setWeather(w) { this.forced = w === 'auto' ? null : w; this.autoWeather = w === 'auto'; if (w !== 'auto') this.weather = w; }

  update(dt, focus, regionType, viewDist) {
    const t = G.time;
    // time of day
    G.dayTime = (G.dayTime + dt * (G.settings.timeSpeed || 1) / 60) % 24;
    const hr = G.dayTime;
    const ang = (hr - 6) / 24 * Math.PI * 2; // sunrise at 6
    const elev = Math.sin(ang);
    this.sunDir.set(Math.cos(ang) * 0.85, elev, 0.42).normalize();
    this.uni.uSunDir.value.copy(this.sunDir);
    this.uni.uMoonDir.value.copy(this.sunDir).negate();
    const night = 1 - smoothstep(-0.16, 0.06, elev);
    G.night = night; U.uNight.value = night;
    const sunset = smoothstep(0.35, 0.0, Math.abs(elev)) * (1 - night * 0.6);

    // weather
    if (this.autoWeather) {
      this.weatherT -= dt;
      if (this.weatherT <= 0) {
        const r = Math.random();
        this.weather = r < 0.5 ? 'clear' : r < 0.72 ? 'cloudy' : r < 0.88 ? 'rain' : r < 0.95 ? 'storm' : 'fog';
        this.weatherT = 120 + Math.random() * 180;
      }
    }
    let w = this.weather;
    let regionSnow = 0, regionFog = 0, ash = 0;
    if (regionType === 7) regionSnow = 1; // SNOW region
    if (regionType === 25) regionFog = 0.8; // swamp
    if (regionType === 15) ash = 1; // volcano
    const tgtCover = { clear: 0.3, cloudy: 0.62, rain: 0.82, storm: 0.95, fog: 0.6, snow: 0.75 }[w] ?? 0.4;
    const tgtRain = (w === 'rain' ? 0.7 : w === 'storm' ? 1 : 0) * (regionSnow ? 0 : 1) * (regionType === 6 ? 0 : 1);
    const tgtSnow = Math.max(w === 'snow' ? 1 : 0, regionSnow * (w === 'clear' ? 0.45 : 1));
    const tgtFog = Math.max(w === 'fog' ? 0.85 : w === 'storm' ? 0.35 : w === 'rain' ? 0.25 : 0, regionFog, ash * 0.35);
    const k = 1 - Math.exp(-dt * 0.35);
    this.cover = lerp(this.cover, tgtCover, k); this.rain = lerp(this.rain, tgtRain, k * 1.5); this.snow = lerp(this.snow, tgtSnow, k * 1.5); this.fogK = lerp(this.fogK, tgtFog, k);
    U.uRain.value = Math.min(1, this.rain * 1.2);
    U.uSnow.value = regionSnow ? 0.0 : 0;
    this.uni.uCover.value = this.cover;
    this.uni.uCloudQ.value = G.q.clouds > 0 ? 1 : 0;
    // lightning
    this.flash = Math.max(0, this.flash - dt * 5);
    if (w === 'storm') {
      this.nextBolt -= dt;
      if (this.nextBolt <= 0) { this.flash = 1; this.nextBolt = 4 + Math.random() * 9; if (G.audio) setTimeout(() => G.audio.thunder(), 400 + Math.random() * 1600); }
    }
    this.uni.uFlash.value = this.flash * 0.6;

    // colours
    const overcast = smoothstep(0.5, 0.95, this.cover);
    const zen = new THREE.Color(0.16, 0.38, 0.82).lerp(new THREE.Color(0.22, 0.24, 0.5), sunset).lerp(new THREE.Color(0.006, 0.01, 0.03), night);
    const hor = new THREE.Color(0.62, 0.77, 0.93).lerp(new THREE.Color(0.98, 0.56, 0.32), sunset).lerp(new THREE.Color(0.025, 0.035, 0.07), night);
    const grey = new THREE.Color(0.55, 0.58, 0.62).multiplyScalar(1 - night * 0.93);
    zen.lerp(grey, overcast * 0.85); hor.lerp(grey, overcast * 0.75);
    if (ash) { hor.lerp(new THREE.Color(0.45, 0.32, 0.25).multiplyScalar(1 - night * 0.8), 0.5); zen.lerp(new THREE.Color(0.3, 0.22, 0.2).multiplyScalar(1 - night * 0.8), 0.4); }
    this.uni.uZenith.value.copy(zen); this.uni.uHorizon.value.copy(hor);
    const sunCol = new THREE.Color(1, 0.93, 0.82).lerp(new THREE.Color(1, 0.5, 0.22), sunset);
    this.uni.uSunCol.value.copy(sunCol).multiplyScalar(1 - overcast * 0.7);
    this.uni.uCloudCol.value.setRGB(1, 1, 1).lerp(new THREE.Color(1, 0.7, 0.5), sunset).multiplyScalar(lerp(1, 0.12, night) * (1 - overcast * 0.35));
    this.uni.uCloudShade.value.setRGB(0.6, 0.64, 0.72).lerp(new THREE.Color(0.55, 0.42, 0.45), sunset).multiplyScalar(lerp(1, 0.1, night) * (1 - overcast * 0.3));
    this.uni.uNightK.value = night;
    this.uni.uT.value = t;

    // lights
    const sunUp = elev > -0.05;
    const ld = sunUp ? this.sunDir : this.uni.uMoonDir.value;
    const dayI = smoothstep(-0.05, 0.25, elev);
    this.sun.intensity = (sunUp ? lerp(0.25, 3.0, dayI) : 0.32) * (1 - overcast * 0.72) * (this.underwater ? 0.5 : 1);
    this.sun.color.copy(sunUp ? sunCol : new THREE.Color(0.6, 0.7, 1.0));
    this.hemi.intensity = lerp(0.22, 1.05, 1 - night) * (1 + overcast * 0.25) + this.flash * 2;
    this.hemi.color.copy(zen).lerp(new THREE.Color(1, 1, 1), 0.35);
    this.hemi.groundColor.setRGB(0.34, 0.3, 0.24).multiplyScalar(lerp(0.15, 1, 1 - night));
    const fx = focus.x, fz = focus.z;
    const sd = G.q.shadowDist || 60;
    const texel = (sd * 2) / (G.q.shadowSize || 1024);
    const cx = Math.round(fx / texel) * texel, cz = Math.round(fz / texel) * texel;
    this.sun.target.position.set(cx, focus.y, cz);
    this.sun.position.set(cx + ld.x * 300, focus.y + Math.max(0.15, ld.y) * 300, cz + ld.z * 300);
    this.sun.target.updateMatrixWorld();
    this.dome.position.copy(G.camera.position);

    // fog
    const fogCol = hor.clone().lerp(zen, 0.15);
    if (this.underwater) {
      this.fog.color.setRGB(0.05, 0.22, 0.28).multiplyScalar(1 - night * 0.8); this.fog.near = 0.5; this.fog.far = 28;
    } else {
      this.fog.color.copy(fogCol);
      const far = viewDist * lerp(1.25, 0.3, this.fogK);
      this.fog.far = far; this.fog.near = far * lerp(0.42, 0.02, this.fogK);
    }
    this.renderer.setClearColor(this.fog.color);

    // env map refresh
    const key = Math.round(elev * 30) + '|' + Math.round(this.cover * 8) + '|' + Math.round(night * 10);
    if (key !== this.lastEnvKey && (!this._envCool || this._envCool <= 0)) {
      this.lastEnvKey = key; this._envCool = 1.5;
      this.envGround.material.color.copy(hor).multiplyScalar(0.35).lerp(new THREE.Color(0.25, 0.28, 0.2), 0.5);
      const prev = this.envRT;
      this.envDome.position.set(0, 0, 0);
      this.envRT = this.pmrem.fromScene(this.envScene, 0, 0.1, 400);
      this.scene.environment = this.envRT.texture;
      this.scene.environmentIntensity = lerp(0.12, 1.0, 1 - night);
      if (prev) prev.dispose();
    }
    this._envCool = (this._envCool || 0) - dt;

    this.updatePrecip(dt);
  }

  updatePrecip(dt) {
    const cam = G.camera.position;
    const N = this.precipN;
    const rainOn = this.rain > 0.03 && !this.underwater, snowOn = this.snow > 0.03 && !this.underwater;
    this.rainMesh.visible = rainOn; this.snowMesh.visible = snowOn;
    if (!rainOn && !snowOn) return;
    const p = this.drops;
    const n = Math.floor(N * Math.max(this.rain, this.snow) * (G.q.id >= 2 ? 1 : 0.5));
    if (rainOn) {
      const arr = this.rainMesh.geometry.attributes.position.array;
      const wx = 1.5, wz = 0.6, sp = 22;
      for (let i = 0; i < N; i++) {
        let y = p[i * 3 + 1] - sp * dt;
        if (y < -2) { y += 30; p[i * 3] = (Math.random() - 0.5) * 60; p[i * 3 + 2] = (Math.random() - 0.5) * 60; }
        p[i * 3 + 1] = y;
        const o = i * 6;
        if (i >= n) { arr[o] = arr[o + 3] = 0; arr[o + 1] = arr[o + 4] = -999; continue; }
        const X = cam.x + p[i * 3], Y = cam.y - 8 + y, Z = cam.z + p[i * 3 + 2];
        arr[o] = X; arr[o + 1] = Y; arr[o + 2] = Z; arr[o + 3] = X - wx * 0.035; arr[o + 4] = Y + 0.7; arr[o + 5] = Z - wz * 0.035;
      }
      this.rainMesh.geometry.attributes.position.needsUpdate = true;
      this.rainMesh.material.opacity = 0.3 + this.rain * 0.3;
    }
    if (snowOn) {
      const arr = this.snowMesh.geometry.attributes.position.array;
      for (let i = 0; i < N; i++) {
        let y = p[i * 3 + 1] - 1.6 * dt;
        if (y < -2) { y += 30; p[i * 3] = (Math.random() - 0.5) * 60; p[i * 3 + 2] = (Math.random() - 0.5) * 60; }
        p[i * 3 + 1] = y;
        if (i >= n) { arr[i * 3 + 1] = -999; continue; }
        arr[i * 3] = cam.x + p[i * 3] + Math.sin(G.time * 0.8 + i) * 0.6; arr[i * 3 + 1] = cam.y - 8 + y; arr[i * 3 + 2] = cam.z + p[i * 3 + 2] + Math.cos(G.time * 0.7 + i * 1.3) * 0.6;
      }
      this.snowMesh.geometry.attributes.position.needsUpdate = true;
    }
  }
}
