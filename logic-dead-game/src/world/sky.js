// Sky, sun, day/night, 3D clouds, rain, snow, fog, lightning, environment map
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { G } from '../core/ctx.js';
import { Audio } from '../core/audio.js';
import { clamp, lerp, rand, mulberry, smooth } from '../core/util.js';
import { TEX } from './textures.js';

export const WEATHER = { clear: 'آفتابی', cloudy: 'ابری', rain: 'بارانی', snow: 'برفی', storm: 'طوفانی', fog: 'مه‌آلود', sandwich: 'باران ساندویچ', money: 'باران پول' };

/** the physical sky shader outputs large HDR values (sun disk ~10^4); scale + clamp so tone mapping, bloom and the env map stay sane */
function tameSky(sky) { const m = sky.material; const before = m.fragmentShader; m.uniforms.skyMul = { value: 1 }; m.fragmentShader = 'uniform float skyMul;\n' + before.replace('gl_FragColor = vec4( texColor, 1.0 );', 'gl_FragColor = vec4( min( texColor * 0.55 * skyMul, vec3( 2.5 ) ), 1.0 );'); if (m.fragmentShader === before) console.warn('sky shader patch not applied'); m.needsUpdate = true; }
export class SkySystem {
  constructor() {
    const s = G.scene;
    this.sky = new Sky(); tameSky(this.sky); this.sky.scale.setScalar(450000); this.sky.material.uniforms.cloudCoverage.value = 0.35; this.sky.frustumCulled = false; s.add(this.sky);
    this.grad = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(0x000010) }, bot: { value: new THREE.Color(0x101030) }, sun: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color(0xffffff) }, t: { value: 0 }, rainbow: { value: 0 } },
      vertexShader: 'varying vec3 vP; void main(){ vP=normalize(position); vec4 p=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*p; gl_Position.z=gl_Position.w*0.9999; }',
      fragmentShader: `uniform vec3 top,bot,sun,sunCol; uniform float t,rainbow; varying vec3 vP;
        vec3 hue(float h){ return clamp(abs(mod(h*6.0+vec3(0,4,2),6.0)-3.0)-1.0,0.0,1.0); }
        void main(){ float h=clamp(vP.y*0.5+0.5,0.0,1.0); vec3 c=mix(bot,top,smoothstep(0.35,0.95,h));
        if(rainbow>0.0) c=mix(c, hue(h*0.8+t*0.05)*0.8+0.1, rainbow);
        float sd=max(dot(vP,normalize(sun)),0.0); c+=sunCol*(pow(sd,600.0)*3.0+pow(sd,8.0)*0.25); gl_FragColor=vec4(c,1.0);}`,
    }));
    this.grad.scale.setScalar(5000); this.grad.frustumCulled = false; this.grad.renderOrder = -10; this.grad.visible = false; s.add(this.grad);
    this.sun = new THREE.DirectionalLight(0xffffff, 3); this.sun.castShadow = true; s.add(this.sun); s.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xcfe6ff, 0x5a4a3a, 1.1); s.add(this.hemi);
    this.amb = new THREE.AmbientLight(0xffffff, 0.15); s.add(this.amb);
    // stars
    const N = 2500, p = new Float32Array(N * 3), r = mulberry(7);
    for (let i = 0; i < N; i++) { const u = r() * 2 - 1, a = r() * Math.PI * 2, q = Math.sqrt(1 - u * u); p[i * 3] = q * Math.cos(a) * 4000; p[i * 3 + 1] = Math.abs(u) * 4000; p[i * 3 + 2] = q * Math.sin(a) * 4000; }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    this.stars.frustumCulled = false; s.add(this.stars);
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(90, 24, 16), new THREE.MeshBasicMaterial({ color: 0xf2f0e0, fog: false })); s.add(this.moon);
    // clouds (instanced puffs)
    this.cloudMax = 64 * 6;
    // soft lit billboard puffs (procedural cloud texture, sun-side highlight, darker bellies)
    const ctex = (() => { const N = 128, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'), img = x.createImageData(N, N), r = mulberry(3);
      const blobs = []; for (let i = 0; i < 14; i++) blobs.push([0.25 + r() * 0.5, 0.3 + r() * 0.45, 0.12 + r() * 0.2]);
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const u = i / N, v = j / N; let d = 0; for (const [bx, by, br] of blobs) d = Math.max(d, 1 - Math.hypot(u - bx, (v - by) * 1.3) / br); const n = 0.75 + 0.25 * Math.sin(u * 31 + Math.sin(v * 23) * 2) * Math.sin(v * 27 + u * 9); const a = Math.max(0, Math.min(1, d * 1.6 * n)); const k = (j * N + i) * 4; img.data[k] = img.data[k + 1] = img.data[k + 2] = 255; img.data[k + 3] = a * 255; }
      x.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
    const cmat = new THREE.MeshBasicMaterial({ color: 0xffffff, map: ctex, transparent: true, depthWrite: false, fog: true });
    cmat.onBeforeCompile = sh => {
      sh.uniforms.sunDir = this.cloudSun = { value: new THREE.Vector3(0, 1, 0) };
      sh.vertexShader = 'uniform vec3 sunDir; varying float vShade;\n' + sh.vertexShader.replace('#include <project_vertex>', `
        vec3 cc = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; float sx = length(instanceMatrix[0].xyz), sy = length(instanceMatrix[1].xyz);
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 wp = cc + right * position.x * sx * 2.2 + up * position.y * sy * 2.6;
        vShade = 0.55 + 0.45 * (position.y + 0.5) + 0.25 * max(dot(normalize(right * position.x + vec3(0.0, position.y, 0.0)), normalize(sunDir)), 0.0);
        vec4 mvPosition = viewMatrix * vec4(wp, 1.0); gl_Position = projectionMatrix * mvPosition;`);
      sh.fragmentShader = 'varying float vShade;\n' + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= vShade; diffuseColor.a *= 0.9;');
    };
    this.clouds = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), cmat, this.cloudMax);
    this.clouds.frustumCulled = false; s.add(this.clouds); this.cloudData = [];
    const cr = mulberry(11);
    for (let i = 0; i < 64; i++) { const c = { x: (cr() - 0.5) * 3000, z: (cr() - 0.5) * 3000, y: 260 + cr() * 140, puffs: [] }; for (let k = 0; k < 6; k++) c.puffs.push([(cr() - 0.5) * 60, (cr() - 0.3) * 14, (cr() - 0.5) * 30, 14 + cr() * 22]); this.cloudData.push(c); }
    // rain (line segments) & snow (points)
    const RN = 3000; const rp = new Float32Array(RN * 6); this.rainSeed = new Float32Array(RN * 3);
    for (let i = 0; i < RN; i++) { this.rainSeed[i * 3] = rand(-40, 40); this.rainSeed[i * 3 + 1] = rand(0, 40); this.rainSeed[i * 3 + 2] = rand(-40, 40); }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xaaccff, transparent: true, opacity: 0.45 })); this.rain.frustumCulled = false; this.rain.visible = false; s.add(this.rain);
    const sp = new Float32Array(RN * 3); const sgeo = new THREE.BufferGeometry(); sgeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.snow = new THREE.Points(sgeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.25, map: TEX.glow(), transparent: true, depthWrite: false })); this.snow.frustumCulled = false; this.snow.visible = false; s.add(this.snow);
    this.bolt = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 0.5, 1, 4, 12), new THREE.MeshBasicMaterial({ color: 0xddeeff, fog: false })); this.bolt.visible = false; s.add(this.bolt);
    this.flash = 0; this.nextBolt = 5; this.envTimer = 0; this.mode = 'earth'; this.fogMul = 1; this.uNight = { value: 0 };
    this.pmrem = new THREE.PMREMGenerator(G.renderer); this.envScene = new THREE.Scene(); this.envSky = new Sky(); tameSky(this.envSky); this.envSky.scale.setScalar(1000); this.envScene.add(this.envSky);
    this.envGround = new THREE.Mesh(new THREE.CircleGeometry(900, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x5d5850, fog: false })); this.envGround.position.y = -12; this.envScene.add(this.envGround);
    this.applyQuality();
  }
  applyQuality() {
    const Q = G.Q; this.sun.castShadow = Q.shadow > 0;
    if (Q.shadow) {
      const sh = this.sun.shadow; if (sh.mapSize.x !== Q.shadowSize) { sh.mapSize.set(Q.shadowSize, Q.shadowSize); sh.map?.dispose(); sh.map = null; }
      const d = Q.shadowDist; Object.assign(sh.camera, { left: -d, right: d, top: d, bottom: -d, near: 1, far: d * 6 + 800 }); sh.camera.updateProjectionMatrix(); sh.bias = -0.0003; sh.normalBias = 0.03; sh.radius = Q.shadow >= 3 ? 3 : Q.shadow === 2 ? 2.2 : 1.4; sh.blurSamples = 12;
    }
    this.envTimer = 999;
  }
  /** mode: earth | mars | space | alien | sky | zero | horror | voxel | custom */
  setMode(mode, opt = {}) {
    this.mode = mode; this.opt = opt;
    const earthLike = mode === 'earth' || mode === 'voxel' || mode === 'sky';
    this.sky.visible = earthLike; this.grad.visible = !earthLike;
    if (!earthLike) { this.grad.material.uniforms.top.value.set(opt.top ?? 0x000010); this.grad.material.uniforms.bot.value.set(opt.bot ?? 0x101030); this.grad.material.uniforms.rainbow.value = opt.rainbow || 0; }
    this.clouds.visible = mode === 'earth' || mode === 'voxel' || mode === 'sky' || !!opt.clouds;
    this.clouds.material.color.set(opt.cloudColor ?? 0xffffff);
    this.moon.visible = mode !== 'space';
    this.envTimer = 999;
  }
  get night() { return this.uNight.value; }
  update(dt) {
    const S = G.S, cam = G.camera.position, mode = this.mode, o = this.opt || {};
    // ---- time of day
    const hour = o.fixedHour ?? S.world.time;
    const ang = (hour / 24) * Math.PI * 2 - Math.PI / 2; // 6h = sunrise
    const sunDir = new THREE.Vector3(Math.cos(ang) * 0.8, Math.sin(ang), 0.45).normalize();
    const sunUp = sunDir.y; const day = smooth(-0.12, 0.25, sunUp);
    this.uNight.value = 1 - smooth(-0.05, 0.18, sunUp);
    const sc = G.player ? Math.max(1, G.player.scale) : 1;
    this.sun.position.copy(G.player ? G.player.pos : cam).addScaledVector(sunUp > -0.05 ? sunDir : sunDir.clone().negate().setY(Math.abs(sunDir.y) + 0.3).normalize(), 400 + G.Q.shadowDist * 2);
    { const tgt = G.player ? G.player.pos : cam; const sh = this.sun.shadow; const texel = (2 * G.Q.shadowDist) / (sh.mapSize.x || 1024);
      // snap the light-space position of the target to whole shadow-map texels
      const lz = this._lz ||= new THREE.Vector3(), lx = this._lx ||= new THREE.Vector3(), ly = this._ly ||= new THREE.Vector3();
      lz.copy(this.sun.position).sub(tgt).normalize(); lx.set(0, 1, 0).cross(lz); if (lx.lengthSq() < 1e-6) lx.set(1, 0, 0); lx.normalize(); ly.copy(lz).cross(lx);
      const px = tgt.dot(lx), py = tgt.dot(ly), sx = Math.round(px / texel) * texel - px, sy = Math.round(py / texel) * texel - py;
      this.sun.target.position.copy(tgt).addScaledVector(lx, sx).addScaledVector(ly, sy); this.sun.position.addScaledVector(lx, sx).addScaledVector(ly, sy); }
    const warm = 1 - smooth(0.05, 0.4, sunUp);
    this.sun.color.setRGB(1, lerp(0.97, 0.62, warm), lerp(0.92, 0.38, warm));
    let sunI = day * 2.7 + (1 - day) * 0.32, hemiI = 0.22 + day * 0.82;
    if (mode === 'earth' || mode === 'voxel' || mode === 'sky') {
      const u = this.sky.material.uniforms; u.sunPosition.value.copy(sunDir); u.time.value += dt;
      const w = S.world.weather; const stormy = w === 'storm' || w === 'rain';
      u.turbidity.value = stormy ? 12 : 2.5; u.rayleigh.value = stormy ? 2.5 : 1.2 + warm; u.cloudCoverage.value = stormy ? 0.85 : w === 'cloudy' ? 0.7 : 0.3;
      if (stormy) { sunI *= 0.35; hemiI *= 0.6; }
      u.skyMul.value = lerp(u.skyMul.value, stormy ? 0.42 : w === 'cloudy' ? 0.8 : 1, 1 - Math.exp(-dt * 0.8));
      this.hemi.color.setRGB(lerp(0.12, 0.8, day), lerp(0.15, 0.88, day), lerp(0.3, 1, day)); this.hemi.groundColor.setRGB(lerp(0.05, 0.4, day), lerp(0.05, 0.33, day), lerp(0.08, 0.25, day));
      const fogC = new THREE.Color().setRGB(lerp(0.05, 0.75, day) * (stormy ? 0.6 : 1), lerp(0.06, 0.83, day) * (stormy ? 0.65 : 1), lerp(0.12, 0.95, day) * (stormy ? 0.7 : 1));
      if (warm > 0.3 && day > 0.2) fogC.lerp(new THREE.Color(1, 0.6, 0.4), (warm - 0.3) * 0.6);
      G.scene.fog.color.copy(fogC);
      this.stars.material.opacity = this.uNight.value * 0.95;
    } else {
      const u = this.grad.material.uniforms; u.sun.value.copy(sunDir); u.t.value += dt; u.sunCol.value.set(o.sunColor ?? 0xffffff);
      sunI = o.sunI ?? sunI; hemiI = o.hemiI ?? hemiI;
      this.hemi.color.set(o.hemiTop ?? 0xffffff); this.hemi.groundColor.set(o.hemiBot ?? 0x444444);
      G.scene.fog.color.set(o.fog ?? 0x000000);
      this.stars.material.opacity = o.stars ?? this.uNight.value;
    }
    this.sun.intensity = sunI; this.hemi.intensity = hemiI + this.flash * 4; this.amb.intensity = 0.12 + this.flash * 2;
    this.stars.position.copy(cam); this.grad.position.copy(cam); this.sky.position.copy(cam);
    this.moon.position.copy(cam).addScaledVector(sunDir, -3500); this.moon.visible = this.mode !== 'space' && this.uNight.value > 0.05;
    // fog distance
    const view = (G.Q.view * Math.max(1, Math.sqrt(sc)) + (sc > 20 ? sc * 14 : 0)) * (o.viewMul || 1); // giants see the whole planet
    const w = S.world.weather;
    let fogNear = view * 0.35, fogFar = view;
    if (w === 'fog') { fogNear = 5 * sc; fogFar = 120 * sc; } else if (w === 'storm' || w === 'rain' || w === 'snow') { fogNear = view * 0.1; fogFar = view * 0.6; }
    if (o.fogFar) { fogNear = o.fogNear * sc; fogFar = o.fogFar * sc; }
    G.scene.fog.near = lerp(G.scene.fog.near, fogNear, 1 - Math.exp(-dt * 2)); G.scene.fog.far = lerp(G.scene.fog.far, fogFar, 1 - Math.exp(-dt * 2));
    G.camera.far = Math.max(fogFar * 1.1, 600) + 6000; G.camera.updateProjectionMatrix();
    // ---- clouds
    if (this.cloudSun) this.cloudSun.value.copy(sunDir);
    if (this.clouds.visible) {
      const n = Math.min(64, G.Q.clouds), m = new THREE.Matrix4(), wind = (S.world.weather === 'storm' ? 25 : 6) * (S.sim?.time ?? 1) * dt;
      let k = 0;
      const R = 1600, cy = mode === 'sky' ? cam.y - 60 : 0;
      for (let i = 0; i < n; i++) {
        const c = this.cloudData[i]; c.x += wind;
        let dx = c.x - cam.x, dz = c.z - cam.z; if (dx > R) c.x -= 2 * R; if (dx < -R) c.x += 2 * R; if (dz > R) c.z -= 2 * R; if (dz < -R) c.z += 2 * R;
        for (const p of c.puffs) { m.makeScale(p[3] * 1.6, p[3] * 0.7, p[3]); m.setPosition(c.x + p[0] * 1.5, c.y + p[1] + cy, c.z + p[2]); this.clouds.setMatrixAt(k++, m); }
      }
      this.clouds.count = k; this.clouds.instanceMatrix.needsUpdate = true;
      const dark = S.world.weather === 'storm' || S.world.weather === 'rain' ? 0.45 : 1;
      if (mode === 'earth' || mode === 'voxel') this.clouds.material.color.setRGB(lerp(0.15, 1, day) * dark, lerp(0.15, 1, day) * dark, lerp(0.22, 1, day) * dark);
    }
    // ---- precipitation
    const w2 = S.world.weather; const raining = (w2 === 'rain' || w2 === 'storm') && (mode === 'earth' || mode === 'sky' || mode === 'custom');
    const snowing = w2 === 'snow' && mode !== 'space';
    this.rain.visible = raining; this.snow.visible = snowing;
    const pc = Math.min(3000, G.Q.particles);
    if (raining) {
      const a = this.rain.geometry.attributes.position.array, sd = this.rainSeed, t = G.time;
      for (let i = 0; i < pc; i++) { const y = ((sd[i * 3 + 1] - t * 30) % 40 + 40) % 40 - 10; const x = cam.x + sd[i * 3], z = cam.z + sd[i * 3 + 2]; a[i * 6] = x; a[i * 6 + 1] = cam.y + y; a[i * 6 + 2] = z; a[i * 6 + 3] = x + 0.1; a[i * 6 + 4] = cam.y + y - 0.8; a[i * 6 + 5] = z; }
      this.rain.geometry.setDrawRange(0, pc * 2); this.rain.geometry.attributes.position.needsUpdate = true;
    }
    if (snowing) {
      const a = this.snow.geometry.attributes.position.array, sd = this.rainSeed, t = G.time;
      for (let i = 0; i < pc; i++) { const y = ((sd[i * 3 + 1] - t * 2.2) % 40 + 40) % 40 - 10; a[i * 3] = cam.x + sd[i * 3] + Math.sin(t + i) * 1.2; a[i * 3 + 1] = cam.y + y; a[i * 3 + 2] = cam.z + sd[i * 3 + 2] + Math.cos(t * 0.7 + i) * 1.2; }
      this.snow.geometry.setDrawRange(0, pc); this.snow.geometry.attributes.position.needsUpdate = true;
    }
    Audio.ambience(raining ? (w2 === 'storm' ? 1 : 0.6) : 0, w2 === 'storm' ? 0.8 : snowing ? 0.3 : 0.05);
    // ---- lightning
    this.flash = Math.max(0, this.flash - dt * 3);
    if (w2 === 'storm' && mode !== 'space') {
      this.nextBolt -= dt;
      if (this.nextBolt < 0) { this.nextBolt = rand(3, 9); this.strike(); }
    }
    if (this.boltT > 0) { this.boltT -= dt; this.bolt.visible = this.boltT > 0 && Math.random() > 0.2; }
    // ---- environment map refresh
    this.envTimer += dt;
    if ((this.envTimer > (G.Q.level >= 4 ? 8 : 30) || Math.abs(day - (this.envDay ?? -1)) > 0.06) && (mode === 'earth' || mode === 'voxel' || mode === 'sky')) {
      this.envTimer = 0; this.envDay = day; const u = this.envSky.material.uniforms; u.sunPosition.value.copy(sunDir); u.turbidity.value = 3; u.rayleigh.value = 1.5; u.cloudCoverage.value = 0; this.envGround.material.color.setRGB(lerp(0.26, 0.36, day), lerp(0.16, 0.34, day), lerp(0.09, 0.31, day)).multiplyScalar(0.5 + 0.5 * day); this.envGround.visible = mode !== 'sky';
      const old = this.envRT; this.envRT = this.pmrem.fromScene(this.envScene, 0, 1, 2000); G.scene.environment = this.envRT.texture; old?.dispose();
    } else if (this.envTimer > 30 && !(mode === 'earth' || mode === 'voxel' || mode === 'sky')) {
      // other worlds: environment from a simple LDR gradient of that world's own sky colours
      this.envTimer = 0; if (!this.gEnvScene) { this.gEnvScene = new THREE.Scene(); this.gEnvMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { top: { value: new THREE.Color() }, bot: { value: new THREE.Color() } }, vertexShader: 'varying vec3 vP; void main(){ vP=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}', fragmentShader: 'uniform vec3 top; uniform vec3 bot; varying vec3 vP; void main(){ gl_FragColor=vec4(mix(bot,top,smoothstep(-0.3,0.8,vP.y)),1.0);}' }); this.gEnvScene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 24, 12), this.gEnvMat)); }
      this.gEnvMat.uniforms.top.value.set(o.top ?? 0x000010).lerp(new THREE.Color(o.hemiTop ?? 0xffffff), 0.35); this.gEnvMat.uniforms.bot.value.set(o.bot ?? 0x101030);
      const old = this.envRT; this.envRT = this.pmrem.fromScene(this.gEnvScene, 0, 1, 500); G.scene.environment = this.envRT.texture; old?.dispose();
    }
    // the Sky shader is HDR (values well above 1): keep its reflection contribution small, otherwise everything washes out
    G.scene.environmentIntensity = (mode === 'earth' || mode === 'voxel' || mode === 'sky') ? 0.3 + (1 - day) * 0.6 : 0.55 + day * 0.35;
  }
  strike(pos) {
    const cam = G.camera.position; const p = pos || new THREE.Vector3(cam.x + rand(-300, 300), 0, cam.z + rand(-300, 300));
    const h = 500; this.bolt.scale.set(1, h, 1); this.bolt.position.set(p.x, p.y + h / 2, p.z); this.bolt.rotation.set(rand(-0.1, 0.1), 0, rand(-0.1, 0.1));
    this.boltT = 0.25; this.flash = 1; Audio.sfx('thunder', clamp(cam.distanceTo(p) / 340, 0.05, 2));
  }
}
