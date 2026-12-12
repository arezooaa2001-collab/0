import { THREE, G, PI, clamp, damp, rand, faNum } from './core.js';
import { GRAVITY } from './physics.js';
import { Audio } from './audio.js';
import { emit, FX } from './particles.js';
import { terrainAt } from './terrain.js';

// ---------------------------------------------------------------------------------------------
// Wild world events: a tornado that wanders over open land (it lifts you up and throws you out,
// and sucks the loose props in), a flying saucer at night that beams you up for a reward, and a
// rainbow after the rain.
// ---------------------------------------------------------------------------------------------
const TORNADO_LANDS = ['desert', 'wind', 'farm', 'salt', 'canyon', 'solar'];
const UFO_LANDS = ['space', 'moon', 'desert', 'salt', 'canyon', 'crystal', 'tech'];
const ach = (id) => G.game && G.game.achieve && G.game.achieve(id);
const trick = (id) => G.game && G.game.tricks && G.game.tricks.add(id);
const ui = () => G.ui;

function streakTex() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const x = c.getContext('2d'); x.clearRect(0, 0, 128, 256);
  for (let i = 0; i < 70; i++) {
    const a = 0.08 + Math.random() * 0.35; x.strokeStyle = `rgba(255,255,255,${a})`; x.lineWidth = 2 + Math.random() * 8;
    const x0 = Math.random() * 128, y0 = Math.random() * 256; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x0 + 40, y0 - 30 - Math.random() * 40); x.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

export class Wild {
  constructor(scene, env, weather) {
    this.scene = scene; this.env = env; this.weather = weather;
    this.nextT = rand(70, 140); this.ufoT = rand(60, 150);
    // ---- the tornado: stacked open cones turning at different speeds
    const tex = streakTex();
    const tg = this.tor = new THREE.Group(); tg.visible = false; scene.add(tg);
    this.torParts = [];
    const H = 62, n = 5;
    for (let i = 0; i < n; i++) {
      const y0 = (i / n) * H, y1 = ((i + 1) / n) * H, r0 = 1.6 + Math.pow(i / n, 1.6) * 16, r1 = 1.6 + Math.pow((i + 1) / n, 1.6) * 16;
      const m = new THREE.MeshBasicMaterial({ color: 0x9a8668, map: tex, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide });
      const c = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, y1 - y0 + 1.5, 28, 1, true), m); c.position.y = (y0 + y1) / 2; c.renderOrder = 4;
      tg.add(c); this.torParts.push(c);
      const inner = c.clone(); inner.material = m.clone(); inner.material.opacity = 0.35; inner.scale.set(0.7, 1, 0.7); tg.add(inner); this.torParts.push(inner);
    }
    // ---- the saucer
    const ug = this.ufo = new THREE.Group(); ug.visible = false; scene.add(ug);
    const metal = new THREE.MeshStandardMaterial({ color: 0xb9c2cc, roughness: 0.2, metalness: 0.95 });
    const disc = new THREE.Mesh(new THREE.SphereGeometry(5, 32, 12), metal); disc.scale.set(1, 0.22, 1); ug.add(disc);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(5, 0.25, 8, 40), new THREE.MeshStandardMaterial({ color: 0x2a2f36, metalness: 0.8, roughness: 0.3 })); rim.rotation.x = PI / 2; ug.add(rim);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(2, 24, 12, 0, PI * 2, 0, PI / 2), new THREE.MeshStandardMaterial({ color: 0x9ff3ff, emissive: 0x3ad0ff, emissiveIntensity: 1.2, transparent: true, opacity: 0.75, roughness: 0.05 }));
    dome.position.y = 0.7; ug.add(dome);
    this.ufoLights = new THREE.Group(); ug.add(this.ufoLights);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * PI * 2; const l = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: [0xff3b30, 0x3dff6a, 0xffd60a, 0x38e1ff][i % 4] })); l.position.set(Math.cos(a) * 4.4, -0.35, Math.sin(a) * 4.4); this.ufoLights.add(l); }
    const beam = this.beam = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 4.2, 1, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0x9dffb0, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    beam.renderOrder = 4; beam.visible = false; scene.add(beam);
    // ---- the rainbow: seven arcs
    const rb = this.rainbow = new THREE.Group(); rb.visible = false; scene.add(rb);
    const cols = [0xff2a2a, 0xff8a00, 0xffe600, 0x3dd65a, 0x2a8cff, 0x4b3cff, 0x9b3cff];
    cols.forEach((c, i) => { const m = new THREE.Mesh(new THREE.TorusGeometry(230 - i * 6.5, 3.6, 6, 80, PI), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, depthWrite: false, fog: false })); m.renderOrder = -1; rb.add(m); });
    this.rbK = 0; this.rbT = 0; this.wasRain = 0;
    this.T = null; this.U = null;
  }
  // ---------------------------------------------------------------- tornado
  tornado(at) {
    if (this.T) return;
    const sp = at ? (Array.isArray(at) ? at : [at.x, at.z]) : [rand(-50, 50), rand(-30, 55)];
    this.T = { x: sp[0], z: sp[1], dir: rand(0, PI * 2), t: 0, life: 48, k: 0 };
    this.tor.visible = true;
    ui().toast('گردباد! از آن دور بمان... یا اگر جرئت داری سوارش شو!', 'warn', 'هشدار هوا', 4200);
    Audio.play('thunder', 0.5);
  }
  stepTornado(dt, p) {
    const T = this.T; T.t += dt;
    T.k = clamp(Math.min(T.t / 4, (T.life - T.t) / 4), 0, 1);
    if (T.t > T.life) { this.T = null; this.tor.visible = false; if (p.fling && p.fling.kind === 'tor') this.release(p); return; }
    // wander, turning back from the edges
    T.dir += Math.sin(T.t * 0.4) * 0.4 * dt;
    let vx = Math.sin(T.dir) * 3.2, vz = Math.cos(T.dir) * 3.2;
    if (Math.abs(T.x) > 55 || T.z < -38 || T.z > 60) { T.dir = Math.atan2(-T.x, 10 - T.z); }
    T.x += vx * dt; T.z += vz * dt;
    const gy = Math.max(0, terrainAt(T.x, T.z));
    this.tor.position.set(T.x, gy, T.z); this.tor.scale.set(T.k, T.k, T.k);
    this.torParts.forEach((c, i) => { c.rotation.y += dt * (2.5 + (i % 2) * 1.5); c.material.map.offset.y -= dt * 0.3; c.position.x = Math.sin(G.t * 0.7 + i) * 0.6 * (i / 4); });
    // dust at the foot, debris in the funnel
    const q = G.quality === 'low' ? 0.5 : 1;
    for (let i = 0; i < 3 * q; i++) { const a = Math.random() * PI * 2, r = 2 + Math.random() * 4; FX.smoke.spawn(T.x + Math.cos(a) * r, gy + 0.3, T.z + Math.sin(a) * r, -Math.sin(a) * 9, 2 + Math.random() * 4, Math.cos(a) * 9, 1.6, 1.5, 4.5, 0.72, 0.64, 0.52, 0.5 * T.k, 0.6, -0.8); }
    if (Math.random() < 0.6 * q) { const a = Math.random() * PI * 2, r = 3 + Math.random() * 5; FX.add.spawn(T.x + Math.cos(a) * r, gy + Math.random() * 25, T.z + Math.sin(a) * r, -Math.sin(a) * 14, 6, Math.cos(a) * 14, 1.4, 0.18, 0.12, 0.25, 0.2, 0.15, 0.9, 0.2, 0); }
    const d = Math.hypot(p.pos.x - T.x, p.pos.z - T.z);
    if ((this.whT = (this.whT || 0) - dt) <= 0 && d < 90) { this.whT = 1.2; Audio.play('whoosh', clamp(1 - d / 90, 0.15, 1)); }
    if (d < 60) G.game.shake(0.04 * (1 - d / 60));
    G.game.props && G.game.props.suck(T.x, T.z, 13 * T.k, dt);
    // caught: round and round, up, and out
    const free = !p.drive && !p.perch && !p.seated && !p.seq && !p.fling;
    if (free && d < 4.5 * T.k && p.pos.y - gy < 6 && T.k > 0.6) {
      p.fling = { kind: 'tor', t: 0, a: Math.atan2(p.pos.z - T.z, p.pos.x - T.x), r: Math.max(2.5, d), y: p.pos.y };
      p.glide = false; p.grap = null; p.hover = false; p.action = null; p.cancelWork && p.cancelWork();
      Audio.play('whoosh'); ui().toast('گردباد گرفتت!!! 🌪️', 'warn', null, 2200);
    }
  }
  // ---------------------------------------------------------------- flying saucer
  ufoCome() {
    if (this.U) return;
    const p = G.player, a = rand(0, PI * 2);
    this.U = { x: p.pos.x + Math.cos(a) * 40, z: p.pos.z + Math.sin(a) * 40, y: 90, t: 0, life: 55, beamT: 0, beaming: false, leave: false, took: false };
    this.ufo.visible = true; Audio.play('ufo');
    ui().toast('یک بشقاب‌پرنده در آسمان است! 🛸 زیر نورش بایست...', 'radio', 'رادیو', 4500);
  }
  stepUfo(dt, p) {
    const U = this.U; U.t += dt;
    if (U.t > U.life && !U.leave) U.leave = true;
    if (U.leave) { U.y += dt * (12 + U.t); U.x += dt * 25; if (U.y > 220) { this.U = null; this.ufo.visible = false; this.beam.visible = false; return; } }
    else {
      // drift over towards the player, staying a little to one side
      const tx = p.pos.x + Math.sin(U.t * 0.3) * 6, tz = p.pos.z + Math.cos(U.t * 0.3) * 6;
      U.x = damp(U.x, tx, 0.35, dt); U.z = damp(U.z, tz, 0.35, dt);
      U.y = damp(U.y, Math.max(0, terrainAt(U.x, U.z)) + 21, 0.8, dt);
    }
    this.ufo.position.set(U.x, U.y + Math.sin(U.t * 1.5) * 0.4, U.z);
    this.ufo.rotation.y += dt * 0.6; this.ufoLights.rotation.y -= dt * 2.5;
    this.ufoLights.children.forEach((l, i) => { l.visible = Math.sin(G.t * 8 + i) > -0.3; });
    // the beam: on for six seconds, off for three
    U.beamT += dt; const cyc = U.beamT % 9;
    U.beaming = !U.leave && U.y < 40 && cyc < 6;
    const gy = Math.max(0, terrainAt(U.x, U.z));
    this.beam.visible = U.beaming;
    if (U.beaming) {
      const h = U.y - gy; this.beam.scale.set(1, h, 1); this.beam.position.set(U.x, gy + h / 2, U.z);
      this.beam.material.opacity = 0.2 + Math.sin(G.t * 10) * 0.06;
      if (Math.random() < 0.5) FX.add.spawn(U.x + rand(-3, 3), gy + 0.2, U.z + rand(-3, 3), 0, 4, 0, 1.5, 0.2, 0.05, 0.6, 1, 0.7, 0.8, 0, -0.5);
      const d = Math.hypot(p.pos.x - U.x, p.pos.z - U.z);
      if (!U.took && !p.drive && !p.perch && !p.seated && !p.seq && !p.fling && d < 3.6 && p.pos.y - gy < 3) {
        p.fling = { kind: 'ufo', t: 0, y0: p.pos.y }; p.glide = false; p.hover = false; p.action = null;
        Audio.play('ufo'); ui().toast('داری به بشقاب‌پرنده کشیده می‌شوی!!! 👽', 'warn', null, 2200);
      }
    }
    if ((this.uT = (this.uT || 0) - dt) <= 0) { this.uT = 2.2; const d = Math.hypot(p.pos.x - U.x, p.pos.z - U.z); if (d < 120) Audio.play('ufo', clamp(1 - d / 120, 0.15, 0.7)); }
  }
  // ---------------------------------------------------------------- the player caught by either (inside the physics step)
  force(p, dt) {
    const F = p.fling; if (!F) return;
    F.t += dt;
    const g = G.grav || 1;
    if (F.kind === 'tor') {
      const T = this.T; if (!T) { this.release(p); return; }
      F.a += dt * (3.2 + F.t * 0.4); F.r = damp(F.r, 3 + F.t * 0.7, 1, dt);
      const ty = Math.min(28, F.y + F.t * 6.5);
      const tx = T.x + Math.cos(F.a) * F.r, tz = T.z + Math.sin(F.a) * F.r;
      p.vel.set((tx - p.pos.x) / dt, (ty - p.pos.y) / dt + GRAVITY * g * dt, (tz - p.pos.z) / dt);
      p.facing += dt * 9; p.grounded = false;
      if (F.t > 4.2) {
        // out it throws you, along the turn
        p.fling = null; p.vel.set(-Math.sin(F.a) * 15, 7, Math.cos(F.a) * 15);
        trick('tornado'); ach('tornado'); G.save.stats.tornado = (G.save.stats.tornado || 0) + 1;
        ui().toast('پرت شدی! بال پرواز داری؟ بازش کن!', 'good', null, 2400); Audio.play('whoosh');
      }
    } else if (F.kind === 'ufo') {
      const U = this.U; if (!U) { this.release(p); return; }
      const top = U.y - 3.2;
      if (!F.top) {
        const tx = damp(p.pos.x, U.x, 2, dt), tz = damp(p.pos.z, U.z, 2, dt), ty = Math.min(top, p.pos.y + dt * 4.5);
        p.vel.set((tx - p.pos.x) / dt, (ty - p.pos.y) / dt + GRAVITY * g * dt, (tz - p.pos.z) / dt);
        p.facing += dt * 1.5; p.grounded = false;
        if (p.pos.y >= top - 0.15) { F.top = true; F.tt = 0; Audio.play('ufo'); Audio.play('tele'); }
      } else {
        F.tt += dt;
        p.vel.set(0, GRAVITY * g * dt, 0);
        if (F.tt > 1.6) {
          // scanned, rewarded, let go: a slow float down
          p.fling = { kind: 'float', t: 0 }; U.took = true; U.life = Math.min(U.life, U.t + 6);
          const pay = 250; ui().addMoney(pay, p.pos); emit.coin(p.pos.x, p.pos.y, p.pos.z); emit.confetti(p.pos.x, p.pos.y, p.pos.z);
          ui().big('آدم‌فضایی‌ها تو را دیدند! 👽', 'یک هدیهٔ فضایی گرفتی: +' + faNum(pay) + ' سکه', 3600);
          trick('ufo'); ach('ufo'); G.save.stats.ufo = (G.save.stats.ufo || 0) + 1;
        }
      }
    } else if (F.kind === 'float') {
      p.vel.y = Math.max(p.vel.y, -3.2); p.vel.x *= 0.9; p.vel.z *= 0.9;
      if (Math.random() < 0.4) FX.add.spawn(p.pos.x, p.pos.y + 1, p.pos.z, rand(-0.5, 0.5), 0.3, rand(-0.5, 0.5), 0.7, 0.25, 0.05, 0.6, 1, 0.7, 0.9, 0, 0);
      if (p.grounded && F.t > 0.3) p.fling = null;
    }
  }
  release(p) { if (p.fling) { p.fling = null; p.vel.set(0, 2, 0); } }
  // ---------------------------------------------------------------- per frame
  update(dt, p) {
    const K = G.zone; if (!K || !p) return;
    const th = K.theme && K.theme.k, h = this.env.hours ?? 12, night = h > 19.5 || h < 5;
    if (G.state === 'play') {
      if ((this.nextT -= dt) <= 0) { this.nextT = rand(150, 260); if (th && TORNADO_LANDS.includes(th) && !this.T && Math.random() < 0.7) this.tornado(); }
      if ((this.ufoT -= dt) <= 0) { this.ufoT = rand(120, 240); if (night && !this.U && Math.random() < (th && UFO_LANDS.includes(th) ? 0.75 : 0.25)) this.ufoCome(); }
    }
    if (this.T) this.stepTornado(dt, p);
    if (this.U) this.stepUfo(dt, p);
    if (p.fling && (p.drive || p.seated || p.seq)) p.fling = null;
    // a rainbow when the rain clears in daylight
    const r = this.weather ? this.weather.rain : 0;
    if (this.wasRain > 0.3 && r < 0.08 && h > 7 && h < 18) { this.rbT = 70; this.wasRain = 0; }
    this.wasRain = Math.max(r, this.wasRain * Math.exp(-dt * 0.02));
    if (r > 0.3) this.wasRain = r;
    if (this.rbT > 0) { this.rbT -= dt; if (this.rbT <= 0) this.wasRain = 0; }
    this.rbK = damp(this.rbK, this.rbT > 0 ? 1 : 0, 0.5, dt);
    this.rainbow.visible = this.rbK > 0.01;
    if (this.rainbow.visible) {
      const cam = G.camera, sun = this.env.sunDir || new THREE.Vector3(0.4, 0.6, 0.3);
      const a = Math.atan2(-sun.x, -sun.z);
      this.rainbow.position.set(cam.position.x + Math.sin(a) * 420, -40, cam.position.z + Math.cos(a) * 420);
      this.rainbow.rotation.y = a;
      this.rainbow.children.forEach((m) => { m.material.opacity = 0.3 * this.rbK; });
      if (this.rbK > 0.5 && !this.rbSeen) { this.rbSeen = true; ach('rainbow'); }
    } else this.rbSeen = false;
  }
  reset(p) {
    if (this.T) { this.T = null; this.tor.visible = false; }
    if (this.U) { this.U = null; this.ufo.visible = false; this.beam.visible = false; }
    if (p) p.fling = null;
  }
}
