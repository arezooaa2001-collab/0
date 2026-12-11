import { THREE, G, clamp, damp, rand, PI } from './core.js';
import { T } from './textures.js';
import { Audio } from './audio.js';
import { emit, FX } from './particles.js';
import { GEO } from './build.js';

// ---------------------------------------------------------------------------------------------
// The sky of the themed regions: falling snow, sand, ash or leaves around the camera; sand storms
// and blizzards; the northern lights; shooting stars and meteor showers; airliners passing over;
// the Earth over the Moon; and the volcano that erupts now and then, throwing glowing rocks.
// ---------------------------------------------------------------------------------------------
const FALL = {
  snow: { col: 0xffffff, size: 0.22, vy: -1.6, wob: 0.8, wind: 0.6, n: 1, op: 0.95 },
  sand: { col: 0xe8c48a, size: 0.11, vy: -0.4, wob: 0.3, wind: 7, n: 0.5, op: 0.8 },
  ash: { col: 0x6a5a55, size: 0.16, vy: -0.9, wob: 0.5, wind: 1.2, n: 0.6, op: 0.85 },
  leaves: { col: 0xd98a2a, size: 0.3, vy: -1.1, wob: 1.6, wind: 1, n: 0.12, op: 1 },
};
const BOX = 36, HGT = 26;
const $ = (id) => document.getElementById(id);
const say = (t, tag, dur = 4200) => G.ui && G.ui.toast(t, 'radio', tag, dur);
const ach = (id) => G.game && G.game.achieve && G.game.achieve(id);

export class Sky {
  constructor(scene, env) {
    this.scene = scene; this.env = env;
    this.kind = null; this.storm = 0; this.stormWant = 0; this.stormT = rand(90, 160); this.stormLeft = 0;
    // falling particles: one Points cloud kept round the camera
    const N = this.N = 2600;
    const pos = this.pos = new Float32Array(N * 3), seed = this.seed = new Float32Array(N);
    for (let i = 0; i < N; i++) { pos[i * 3] = rand(-BOX, BOX); pos[i * 3 + 1] = rand(0, HGT); pos[i * 3 + 2] = rand(-BOX, BOX); seed[i] = Math.random() * 6.28; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.pmat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.2, map: T.glow, transparent: true, depthWrite: false, opacity: 0.9, sizeAttenuation: true });
    this.points = new THREE.Points(g, this.pmat); this.points.frustumCulled = false; this.points.visible = false; this.points.renderOrder = 2;
    scene.add(this.points);
    // the northern lights: two curtains far away in the north
    this.auroraMat = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uA: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      vertexShader: 'varying vec2 vUv; uniform float uT; void main(){ vUv = uv; vec3 p = position; p.z += sin(uv.x*9.0 + uT*0.25)*30.0 + sin(uv.x*23.0 - uT*0.4)*8.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.0); }',
      fragmentShader: 'varying vec2 vUv; uniform float uT, uA; void main(){ float b = 0.55 + 0.45*sin(vUv.x*40.0 + uT*0.9) * sin(vUv.x*13.0 - uT*0.5); float v = smoothstep(0.0, 0.18, vUv.y) * pow(1.0 - vUv.y, 1.6); vec3 c = mix(vec3(0.1,1.0,0.55), vec3(0.65,0.25,1.0), smoothstep(0.35,1.0,vUv.y)); float e = smoothstep(0.0,0.12,vUv.x)*smoothstep(1.0,0.88,vUv.x); gl_FragColor = vec4(c * b * v * e * uA * 1.6, 1.0); }',
    });
    this.aurora = new THREE.Group();
    for (const [z, y, w, r] of [[-520, 170, 900, 0.15], [-470, 210, 700, -0.25]]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 120, 96, 1), this.auroraMat); m.position.set(0, y, z); m.rotation.y = r; m.frustumCulled = false; this.aurora.add(m);
    }
    this.aurora.visible = false; scene.add(this.aurora);
    // shooting stars
    this.metMat = new THREE.MeshBasicMaterial({ color: 0xfff4d0, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    this.mets = [];
    for (let i = 0; i < 14; i++) { const m = new THREE.Mesh(GEO.cyl(5), this.metMat.clone()); m.visible = false; m.frustumCulled = false; scene.add(m); this.mets.push({ m, t: 0, life: 0, v: new THREE.Vector3() }); }
    this.metT = rand(3, 8); this.shower = 0; this.showerT = rand(150, 300);
    // the Earth over the Moon
    const earth = this.earth = new THREE.Group();
    const em = new THREE.MeshStandardMaterial({ color: 0x2f6fd0, roughness: 0.6, emissive: 0x1a4a9a, emissiveIntensity: 0.9, fog: false });
    const ball = new THREE.Mesh(new THREE.SphereGeometry(38, 40, 24), em); earth.add(ball);
    const land = new THREE.MeshStandardMaterial({ color: 0x3f8a3a, roughness: 0.8, emissive: 0x2a5a22, emissiveIntensity: 0.8, fog: false });
    for (let i = 0; i < 9; i++) { const c = new THREE.Mesh(new THREE.SphereGeometry(38.4, 20, 12, rand(0, 6.28), rand(0.5, 1.2), rand(0.6, 2.2), rand(0.3, 0.8)), land); earth.add(c); }
    const cl = new THREE.Mesh(new THREE.SphereGeometry(39.2, 32, 18), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, roughness: 1, emissive: 0x888888, fog: false })); earth.add(cl);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.glow, color: 0x6aa8ff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.5, fog: false })); halo.scale.setScalar(110); halo.material.opacity = 0.22; halo.renderOrder = -5; earth.add(halo);
    earth.visible = false; scene.add(earth);
    // an airliner: built once, crossing high over the site now and then
    this.plane = this.makePlane(); this.plane.visible = false; scene.add(this.plane);
    this.planeT = rand(30, 60); this.fly = null;
    // the volcano's rocks
    this.bombs = [];
    this.bombMat = new THREE.MeshStandardMaterial({ color: 0x3a2a20, emissive: 0xff5a10, emissiveIntensity: 2.2, roughness: 0.6 });
    for (let i = 0; i < 18; i++) { const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.5, 0), this.bombMat); m.visible = false; m.castShadow = true; scene.add(m); this.bombs.push({ m, on: false, v: new THREE.Vector3() }); }
    this.erupt = 0; this.eruptT = rand(40, 70); this.first = true;
  }
  makePlane() {
    const g = new THREE.Group(), w = new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.4, metalness: 0.2 }), b = new THREE.MeshStandardMaterial({ color: 0x1f5fbf, roughness: 0.4 });
    const add = (geo, m, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.rotation.set(rx, ry, rz); g.add(o); return o; };
    add(GEO.cyl(16), w, 0, 0, 0, 1.9, 34, 1.9, PI / 2);
    add(GEO.sph, w, 0, 0, 17, 1.9, 1.9, 3.4);
    add(new THREE.ConeGeometry(1, 1, 16), w, 0, 0.4, -19.5, 1.9, 6, 1.6, -PI / 2);
    add(GEO.box, w, 0, -0.4, 1, 36, 0.35, 5.2, 0, 0, 0);
    add(GEO.box, w, 0, 0.8, -18.5, 12, 0.25, 2.6);
    add(GEO.box, b, 0, 4, -19, 0.35, 7, 3.6, 0.35);
    add(GEO.box, b, 0, 0.2, 0, 1.95, 0.5, 30.5);
    for (const x of [-7, 7]) add(GEO.cyl(14), new THREE.MeshStandardMaterial({ color: 0x8a8e94, metalness: 0.6, roughness: 0.35 }), x, -1.6, 2.5, 1.1, 4, 1.1, PI / 2);
    this.planeLights = [];
    for (const [x, c] of [[-18, 0xff2020], [18, 0x20ff40]]) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.glow, color: c, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); s.position.set(x, -0.4, 1); s.scale.setScalar(6); g.add(s); this.planeLights.push(s); }
    g.scale.setScalar(0.9);
    return g;
  }
  // a new zone: the theme of a region decides it all; the home zones have none of it
  setZone(K) {
    const A = K && K.atmo;
    this.A = A || null;
    this.env.setAtmo(A ? A.atmo && Object.assign({}, A.atmo, { dust: A.fall === 'sand' ? 0xc89a5a : A.fall === 'snow' ? 0xe8eef6 : A.fall === 'ash' ? 0x5a4a44 : null }) : null);
    const F = A && FALL[A.fall];
    this.kind = A ? A.fall || null : null;
    this.points.visible = !!F;
    if (F) { this.pmat.color.setHex(F.col); this.pmat.size = F.size; this.pmat.opacity = F.op; this.F = F; }
    this.aurora.visible = !!(A && A.aurora);
    this.earth.visible = !!(A && A.atmo && A.atmo.space);
    this.storm = this.stormWant = 0; this.stormLeft = 0; this.stormT = rand(70, 140); this.env.dust = 0;
    this.shower = 0; this.showerT = rand(90, 200);
    this.volcano = K && K.volcano ? K.volcano : null; this.erupt = 0; this.eruptT = rand(25, 50);
    for (const b of this.bombs) { b.on = false; b.m.visible = false; }
    this.planeT = rand(8, 20); this.fly = null; this.plane.visible = false;
    // gravity for everyone in this zone
    G.grav = (A && A.gravity) || 1;
    this.moonT = 0;
  }
  update(dt, cam) {
    const A = this.A, night = G.night || 0, q = G.quality === 'low' ? 0.45 : G.quality === 'med' ? 0.75 : 1;
    // ---- falling particles
    if (this.points.visible) {
      const F = this.F, P = this.pos, n = Math.floor(this.N * clamp(F.n * (1 + this.storm * 4) * q, 0.05, 1));
      this.points.geometry.setDrawRange(0, n);
      const wind = F.wind * (1 + this.storm * 3), t = G.t;
      const cx = cam.x, cy = cam.y, cz = cam.z;
      for (let i = 0; i < n; i++) {
        const k = i * 3, s = this.seed[i];
        P[k] += (wind + Math.sin(t * 1.3 + s) * F.wob) * dt; P[k + 1] += (F.vy * (0.7 + (s % 1) * 0.6) - this.storm * 1.5) * dt; P[k + 2] += (Math.cos(t * 1.1 + s * 1.7) * F.wob + wind * 0.35) * dt;
        let x = P[k] - cx, y = P[k + 1] - cy, z = P[k + 2] - cz;
        if (x > BOX) P[k] -= 2 * BOX; else if (x < -BOX) P[k] += 2 * BOX;
        if (z > BOX) P[k + 2] -= 2 * BOX; else if (z < -BOX) P[k + 2] += 2 * BOX;
        if (y < -6) P[k + 1] += HGT; else if (y > HGT - 6) P[k + 1] -= HGT;
      }
      this.points.geometry.attributes.position.needsUpdate = true;
      this.pmat.color.setHex(F.col).multiplyScalar(1 - night * 0.6);
    }
    // ---- storms: a sand storm in the desert, a blizzard in the snow
    if (A && (A.fall === 'sand' || A.fall === 'snow') && G.state === 'play') {
      if (this.stormLeft > 0) { this.stormLeft -= dt; if (this.stormLeft <= 0) { this.stormWant = 0; say(A.fall === 'sand' ? 'طوفان شن آرام شد.' : 'کولاک تمام شد.', 'هواشناسی', 3000); } }
      else if ((this.stormT -= dt) <= 0) {
        this.stormT = rand(150, 260); this.stormLeft = rand(28, 45); this.stormWant = 1;
        say(A.fall === 'sand' ? 'طوفان شن در راه است! دید کم می‌شود؛ مراقب باش.' : 'کولاک! برف سنگین و باد شدید.', 'هواشناسی', 4500);
        Audio.play('whoosh'); G.save.stats.storms = (G.save.stats.storms || 0) + 1;
      }
    } else this.stormWant = 0;
    const s0 = this.storm; this.storm = damp(this.storm, this.stormWant, 0.5, dt);
    if (Math.abs(this.storm - s0) > 1e-4 || (this.storm > 0.001) !== ((this.env.dust || 0) > 0.001)) { this.env.dust = this.storm < 0.002 ? 0 : this.storm; }
    // ---- northern lights at night
    if (this.aurora.visible) {
      this.auroraMat.uniforms.uT.value += dt; this.auroraMat.uniforms.uA.value = clamp((night - 0.3) / 0.5, 0, 1);
      this.aurora.position.set(cam.x, 0, cam.z);
    }
    // ---- shooting stars: at night (always on the Moon); now and then a whole shower
    const space = !!(A && A.atmo && A.atmo.space), dark = space ? 1 : night;
    if (A && (A.meteors || A.aurora || space || A.fall === 'snow') && G.state === 'play') {
      if ((this.showerT -= dt) <= 0 && dark > 0.6) { this.showerT = rand(220, 420); this.shower = 25; say('بارش شهابی! به آسمان نگاه کن.', 'رصدخانه', 4000); ach('meteor'); }
    }
    if (this.shower > 0) this.shower -= dt;
    if (dark > 0.5) {
      this.metT -= dt * (A && A.meteors ? 1.6 : 1) * (this.shower > 0 ? 12 : 1);
      if (this.metT <= 0) { this.metT = rand(3, 9); this.shoot(cam); }
    }
    for (const M of this.mets) {
      if (!M.m.visible) continue;
      M.t += dt; const k = M.t / M.life;
      if (k >= 1) { M.m.visible = false; continue; }
      M.m.position.addScaledVector(M.v, dt); M.m.material.opacity = Math.sin(k * PI) * dark;
    }
    // ---- the Earth hangs in the black sky
    if (this.earth.visible) { this.earth.position.set(cam.x + 260, cam.y + 330, cam.z + 520); this.earth.rotation.y += dt * 0.01; }
    // ---- airliners
    const busy = A && A.planes;
    if (A && G.state === 'play' && !space) {
      if (!this.fly && (this.planeT -= dt) <= 0) {
        const a = rand(0, 6.28), h = 120 + rand(0, 60), sx = cam.x + Math.cos(a) * 700, sz = cam.z + Math.sin(a) * 700;
        const ex = cam.x - Math.cos(a) * 700 + rand(-150, 150), ez = cam.z - Math.sin(a) * 700 + rand(-150, 150);
        this.fly = { x: sx, z: sz, y: h, dx: ex - sx, dz: ez - sz, t: 0, T: 19 };
        this.plane.visible = true; this.plane.rotation.set(0, Math.atan2(ex - sx, ez - sz), 0);
        Audio.play('whoosh', 0.25);
      }
    }
    if (this.fly) {
      const f = this.fly; f.t += dt; const k = f.t / f.T;
      if (k >= 1 || !A) { this.fly = null; this.plane.visible = false; this.planeT = busy ? rand(25, 45) : rand(100, 200); }
      else {
        this.plane.position.set(f.x + f.dx * k, f.y, f.z + f.dz * k);
        const bl = Math.sin(G.t * 6) > 0.7 ? 1 : 0.2; for (const s of this.planeLights) s.material.opacity = bl;
        if (G.quality !== 'low' && Math.random() < 0.8) { const b = -18, sy = Math.sin(this.plane.rotation.y), cy = Math.cos(this.plane.rotation.y); for (const x of [-7, 7]) FX.smoke.spawn(this.plane.position.x + cy * x + sy * b, f.y - 1.2, this.plane.position.z - sy * x + cy * b, 0, 0, 0, 7, 1.2, 4.5, 0.96, 0.97, 1, 0.5, 0, 0); }
      }
    }
    // ---- the volcano
    if (this.volcano && G.state === 'play') this.volcanoTick(dt, cam);
    for (const b of this.bombs) {
      if (!b.on) continue;
      b.v.y -= 24 * dt; b.m.position.addScaledVector(b.v, dt); b.m.rotation.x += dt * 4; b.m.rotation.z += dt * 3;
      if (Math.random() < 0.6 * q) FX.smoke.spawn(b.m.position.x, b.m.position.y, b.m.position.z, 0, 0.5, 0, 1.4, 0.5, 1.8, 0.3, 0.27, 0.25, 0.55, 0.6, 0);
      if (b.m.position.y < 0.3) {
        b.on = false; b.m.visible = false;
        emit.fire && emit.fire(b.m.position.x, 0.2, b.m.position.z, 6);
        for (let i = 0; i < 6; i++) FX.smoke.spawn(b.m.position.x, 0.4, b.m.position.z, rand(-1.5, 1.5), rand(1, 3), rand(-1.5, 1.5), 2, 0.8, 2.6, 0.35, 0.3, 0.28, 0.6, 1, 0);
        const p = G.player;
        if (p) { const d = Math.hypot(p.pos.x - b.m.position.x, p.pos.z - b.m.position.z); if (d < 16) Audio.play('thunder', clamp(1 - d / 16, 0.1, 0.5) * 0.5); if (d < 2.4 && p.pos.y < 1.5 && !p.drive && !p.perch) { p.vel.set((p.pos.x - b.m.position.x) * 4, 9, (p.pos.z - b.m.position.z) * 4); p.grounded = false; p.boostT = 1.2; G.ui.toast('سنگ آتشفشانی کنارت افتاد! مراقب باش.', 'warn', null, 2200); } }
      }
    }
    // the Moon: low gravity is worth a badge after a big jump
    if (space && A.gravity && G.player && !G.player.grounded && G.player.airTime > 1.2) ach('moon');
  }
  shoot(cam) {
    const M = this.mets.find((m) => !m.m.visible); if (!M) return;
    const a = rand(0, 6.28), r = rand(250, 450);
    M.m.position.set(cam.x + Math.cos(a) * r, cam.y + rand(160, 280), cam.z + Math.sin(a) * r);
    const b = a + PI / 2 + rand(-0.6, 0.6), sp = rand(160, 300);
    M.v.set(Math.cos(b) * sp, -rand(40, 110), Math.sin(b) * sp);
    M.m.quaternion.setFromUnitVectors(UP, _d.copy(M.v).normalize());
    M.m.scale.set(0.5, rand(18, 34), 0.5);
    M.t = 0; M.life = rand(0.5, 1.1); M.m.visible = true;
  }
  volcanoTick(dt, cam) {
    const V = this.volcano, p = G.player;
    if (this.erupt > 0) {
      this.erupt -= dt;
      const q = G.quality === 'low' ? 0.5 : 1;
      for (let i = 0; i < 3 * q; i++) FX.smoke.spawn(V.x + rand(-2, 2), V.y, V.z + rand(-2, 2), rand(-1.5, 1.5), rand(9, 16), rand(-1.5, 1.5), rand(4, 7), 3, 12, 0.22, 0.2, 0.2, 0.75, 0.3, -1);
      if (Math.random() < 0.6 * q) FX.add.spawn(V.x + rand(-1.5, 1.5), V.y + 0.5, V.z + rand(-1.5, 1.5), rand(-3, 3), rand(10, 18), rand(-3, 3), 0.9, 1.6, 0.4, 1, 0.45, 0.1, 1, 1, 9);
      if (Math.random() < dt * 3) { const b = this.bombs.find((x) => !x.on); if (b) { b.on = true; b.m.visible = true; b.m.position.set(V.x, V.y + 1, V.z); const a = rand(0, 6.28), s = rand(4, 13); b.v.set(Math.cos(a) * s, rand(14, 24), Math.sin(a) * s); b.m.scale.setScalar(rand(0.6, 1.4)); } }
      if (p) { const d = Math.hypot(p.pos.x - V.x, p.pos.z - V.z); G.game.shake(clamp(0.25 - d / 400, 0, 0.25) * dt * 6); }
      if (V.crater) V.crater.material.emissiveIntensity = 3 + Math.random() * 1.5;
      if (this.erupt <= 0 && V.crater) V.crater.material.emissiveIntensity = 2.2;
    } else if ((this.eruptT -= dt) <= 0) {
      this.eruptT = rand(70, 130); this.erupt = rand(10, 15);
      Audio.play('boom'); Audio.play('thunder', 0.6);
      if (p) { const d = Math.hypot(p.pos.x - V.x, p.pos.z - V.z); G.game.shake(clamp(1 - d / 160, 0.15, 0.9)); }
      say(this.first ? 'آتشفشان فوران کرد!! سنگ‌های داغ به هوا پرتاب می‌شوند؛ از دهانه فاصله بگیر.' : 'فوران دوباره!', 'زلزله‌نگار', 4500);
      this.first = false; ach('volcano');
      G.save.stats.eruptions = (G.save.stats.eruptions || 0) + 1;
    }
  }
}
const UP = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3();
