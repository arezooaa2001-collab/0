// «بالن هوای گرم» — a striped hot-air balloon waits on a wooden pad east of the Coral Port shipyard. Climb into
// the basket (✋) and fly: hold the 🔥 burner to heat the air and rise, let go to cool and sink slowly, open the
// 💨 vent to drop faster. The wind carries you (stronger up high) and a little pedal propeller steers with the
// joystick. Ten golden sky stars float over the nearby islands; land on any dry ground (🏝️) to step out — the
// balloon waits there for you, and floats home by itself once you walk away.
import * as THREE from 'three';
import { clamp, damp, dampAngle, lerp } from '../../core/util.js';
import { colorGeo, mtx, fa, puff } from './util.js';
import { moreOf } from './more-data.js';

// pad candidates (flat, clear ground east of the shipyard); the first one that fits wins
const PADS = [[121, 303], [183, 373], [162, 465], [-189, 414]];
// golden sky stars: [x, z, height above the sea]
export const SKY_STARS = [
  [-150, 256, 72], [40, 480, 100], [-40, 120, 58], [165, 42, 80], [380, -240, 88],
  [-10, 1110, 112], [-860, 470, 92], [-520, -260, 120], [300, 650, 195], [500, 960, 125],
];
const CEIL = 250; // the burner can't lift the balloon higher than this
const STRIPES = [0xe8463a, 0xffc93c, 0x2f8fd8, 0xfff4dc];
const FLAME = { additive: true, tile: 0, color: 0xffb347, colorEnd: 0xff3d00, size: 0.55, grow: 0.3, life: 0.35, alpha: 1 };
const SPARK = { additive: true, tile: 11, color: 0xfff3a0, size: 0.9, life: 0.9, alpha: 1 };
const _v = new THREE.Vector3();
const ARROWS = ['⬆️', '↗️', '➡️', '↘️', '⬇️', '↙️', '⬅️', '↖️'];

export class Balloon {
  constructor(fun) {
    this.fun = fun; this.g = fun.game; this.key = 'balloon'; this.mode = 'balloon'; this.btns = [];
    this.state = 'idle'; this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.heat = 0.35; this.yaw = 0; this.t = 0;
    this.grounded = true; this.water = false; this.burning = false; this.roarT = 0; this.pillKey = null; this.from = new THREE.Vector3(); this.hintT = 0; this.landX = 0; this.landZ = 0;
  }
  get D() { return moreOf(this.fun).balloon; }

  plan() {
    const g = this.g; const T = g.terrain; const port = g.islands.find((i) => i.id === 'port'); if (!port) return;
    const flat = (x, z) => { const h0 = T.heightAt(x, z); let mx = 0; for (let a = 0; a < 6.28; a += 0.8) for (const d of [3, 6]) mx = Math.max(mx, Math.abs(T.heightAt(x + Math.sin(a) * d, z + Math.cos(a) * d) - h0)); return h0 > 1.2 && mx < 1.0; };
    const p = PADS.find(([x, z]) => flat(x, z)) || PADS[0];
    this.pad = { x: p[0], z: p[1], y: T.heightAt(p[0], p[1]) };
    port.keep = port.keep || []; port.keep.push({ x: p[0], z: p[1], r: 8 });
  }
  init() {
    const g = this.g; if (!this.pad) return;
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
    this.envMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, emissive: 0xff8a2a, emissiveIntensity: 0 }); // glows a little while the burner roars
    // envelope: a striped teardrop (16 gores), crown and skirt bands
    const prof = [];
    for (let i = 0; i <= 10; i++) { const t = i / 10; prof.push(new THREE.Vector2(0.75 + 3.95 * Math.pow(Math.sin(t * Math.PI / 2), 1.25), t * 6.4)); }
    for (let i = 1; i <= 10; i++) { const a = (i / 10) * Math.PI / 2; prof.push(new THREE.Vector2(Math.max(0.001, Math.cos(a) * 4.7), 6.4 + Math.sin(a) * 4.7)); }
    const env = new THREE.LatheGeometry(prof, 16).toNonIndexed(); const pos = env.attributes.position; const col = new Float32Array(pos.count * 3); const c = new THREE.Color();
    for (let i = 0; i < pos.count; i += 3) {
      const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3, cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3, cy = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
      const gore = Math.floor(((Math.atan2(cx, cz) + Math.PI) / (Math.PI * 2)) * 16) % 16;
      c.set(cy < 1.1 ? 0xa8322a : cy > 10.2 ? 0xffc93c : (cy > 5.6 && cy < 6.6) ? 0xfff4dc : STRIPES[gore % 4]);
      for (let j = 0; j < 3; j++) { col[(i + j) * 3] = c.r; col[(i + j) * 3 + 1] = c.g; col[(i + j) * 3 + 2] = c.b; }
    }
    env.setAttribute('color', new THREE.BufferAttribute(col, 3)); env.deleteAttribute('uv'); env.computeVertexNormals();
    this.envelope = new THREE.Mesh(env, this.envMat); this.envelope.position.y = 3.0; this.envelope.castShadow = true;
    // basket, sandbags, burner frame, ropes
    const parts = [
      { geo: new THREE.BoxGeometry(1.6, 1.0, 1.6), color: 0xb98348, m: mtx(0, 0.5, 0) },
      { geo: new THREE.BoxGeometry(1.72, 0.16, 1.72), color: 0x7a4a24, m: mtx(0, 1.02, 0) },
      { geo: new THREE.BoxGeometry(1.66, 0.1, 1.66), color: 0x8a5a30, m: mtx(0, 0.25, 0) },
      { geo: new THREE.CylinderGeometry(0.28, 0.22, 0.5, 10), color: 0x5b5f66, m: mtx(0, 2.75, 0) },
      { geo: new THREE.BoxGeometry(1.2, 0.06, 0.06), color: 0x3b3f45, m: mtx(0, 2.55, 0) }, { geo: new THREE.BoxGeometry(0.06, 0.06, 1.2), color: 0x3b3f45, m: mtx(0, 2.55, 0) },
    ];
    for (const [x, z] of [[0.86, 0.4], [-0.86, -0.4], [0.4, -0.86], [-0.4, 0.86]]) parts.push({ geo: new THREE.SphereGeometry(0.19, 8, 6), color: 0xc9a46a, m: mtx(x, 0.7, z, 0, 0, 0, 1, 1.25, 1) });
    for (const [x, z] of [[0.75, 0.75], [-0.75, 0.75], [0.75, -0.75], [-0.75, -0.75]]) {
      const a = new THREE.Vector3(x, 1.05, z), b = new THREE.Vector3(x * 1.05, 3.1, z * 1.05); const d = b.clone().sub(a); const L = d.length();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); const m = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1));
      parts.push({ geo: new THREE.CylinderGeometry(0.03, 0.03, L, 4), color: 0x5a4028, m });
    }
    this.basket = new THREE.Mesh(colorGeo(parts), this.mat); this.basket.castShadow = true;
    this.flame = new THREE.Mesh(new THREE.ConeGeometry(0.26, 1.1, 8), new THREE.MeshBasicMaterial({ color: 0xffa940, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.flame.position.y = 3.2; this.flame.visible = false;
    this.root = new THREE.Group(); this.root.add(this.envelope, this.basket, this.flame); g.scene.add(this.root);
    // launch pad: round deck, two tether posts and a little balloon sign
    const P = this.pad; const deck = [
      { geo: new THREE.CylinderGeometry(3.1, 3.3, 0.5, 18), color: 0xa87448, m: mtx(0, 0.15, 0) },
      { geo: new THREE.CylinderGeometry(2.6, 2.6, 0.04, 18), color: 0xd9b27a, m: mtx(0, 0.41, 0) },
      { geo: new THREE.CylinderGeometry(0.12, 0.15, 1.6, 6), color: 0x6b4426, m: mtx(2.9, 0.8, 0) }, { geo: new THREE.CylinderGeometry(0.12, 0.15, 1.6, 6), color: 0x6b4426, m: mtx(-2.9, 0.8, 0) },
      { geo: new THREE.CylinderGeometry(0.08, 0.08, 3.4, 6), color: 0x6b4426, m: mtx(0, 1.7, 3.35) },
      { geo: new THREE.BoxGeometry(1.5, 1.0, 0.1), color: 0xffe2a8, m: mtx(0, 3.2, 3.35) },
      { geo: new THREE.SphereGeometry(0.32, 10, 8), color: 0xe8463a, m: mtx(0, 3.32, 3.28, 0, 0, 0, 1, 1.15, 0.6) }, { geo: new THREE.BoxGeometry(0.22, 0.18, 0.08), color: 0x8a5a30, m: mtx(0, 2.88, 3.28) },
    ];
    this.padMesh = new THREE.Mesh(colorGeo(deck), this.mat); this.padMesh.position.set(P.x, P.y - 0.2, P.z); this.padMesh.receiveShadow = true; this.padMesh.castShadow = true; g.scene.add(this.padMesh);
    g.world.colliders.add({ type: 'cyl', x: P.x, z: P.z, r: 3.2, y: P.y - 0.2, h: 0.42 }, 'balloon');
    // sky stars (one shared geometry & material; collected ones are hidden)
    const sh = new THREE.Shape(); for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI * 2, r = i % 2 ? 0.95 : 2.2; const x = Math.sin(a) * r, y = Math.cos(a) * r; if (i) sh.lineTo(x, y); else sh.moveTo(x, y); }
    const sg = new THREE.ExtrudeGeometry(sh, { depth: 0.45, bevelEnabled: true, bevelSize: 0.18, bevelThickness: 0.18, bevelSegments: 1 }); sg.translate(0, 0, -0.22);
    const smat = new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xffa000, emissiveIntensity: 0.85, roughness: 0.3, metalness: 0.35 });
    this.stars = SKY_STARS.map(([x, z, h], i) => { const m = new THREE.Mesh(sg, smat); m.position.set(x, h, z); m.visible = false; g.scene.add(m); return { i, x, z, h, m, sp: 0 }; });
    this.it = g.world.addInteract({ id: 'balloon', x: P.x, y: P.y + 0.3, z: P.z, r: 4.2, dy: 3.5, label: 'پرواز با بالن هوای گرم', icon: '🎈', enabled: () => (this.state === 'idle' || this.state === 'parked') && g.mode === 'foot', use: () => this.board() });
    this.home(); this.syncStars();
  }

  // ---------- state ----------
  home() { // back on the pad, nobody aboard
    const P = this.pad; if (!P || !this.root) return;
    this.state = 'idle'; this.pos.set(P.x, P.y + 0.35, P.z); this.vel.set(0, 0, 0); this.heat = 0.35; this.grounded = true; this.burning = false; this.yaw = 0;
    this.it.x = P.x; this.it.y = P.y + 0.3; this.it.z = P.z; this.it.label = 'پرواز با بالن هوای گرم';
    this.flame.visible = false; this.envMat.emissiveIntensity = 0; this.place(0);
  }
  reset() { this.leave(true); this.home(); this.syncStars(); }
  load() { this.leave(true); this.home(); this.syncStars(); }
  abort() { this.leave(true); this.home(); }
  syncStars() { if (!this.stars) return; const got = this.D.stars; for (const s of this.stars) { s.m.visible = !got[s.i]; s.sp = 0; } }
  wants() { return false; }

  // the player climbs in
  board() {
    const g = this.g; const p = g.player; if (this.state !== 'idle' && this.state !== 'parked') return;
    this.state = 'board'; this.t = 0; this.from.copy(p.pos); this.fun.enterMode(this, 'balloon');
    p.vel.set(0, 0); p.action = null; p.seq = null; p.char.setTool?.(null); p.char.play('jump', true);
    if (!this.zoomed) { g.cameraCtl.zoom *= 1.75; this.zoomed = true; }
    g.cameraCtl.pitch = Math.max(g.cameraCtl.pitch, 0.32); g.audio.play('rope'); this.landX = this.pos.x; this.landZ = this.pos.z;
    const D = this.D; D.flights++; this.fun.ach('balloon1');
    const tt = this.fun.touchy() ? 'سوار بالن شدی! 🎈 دکمه‌ی 🔥 «مشعل» رو نگه دار تا بالا بری، ولش کن تا آروم پایین بیای. با جوی‌استیک پروانه‌ی بالن رو بچرخون؛ ستاره‌های طلایی 🌟 رو جمع کن!' : 'سوار بالن شدی! 🎈 Space رو نگه دار تا مشعل روشن شه و بالا بری، ولش کن تا آروم پایین بیای. Shift دریچه رو باز می‌کنه. با W A S D پروانه رو بچرخون و ستاره‌های طلایی 🌟 رو جمع کن!';
    this.fun.tip('balloonFly', tt, 8);
  }
  // the player steps out (or is forced out: load / new game / another mode took over)
  leave(force) {
    const g = this.g; const p = g.player; const aboard = this.state === 'board' || this.state === 'fly';
    if (this.zoomed) { g.cameraCtl.zoom /= 1.75; this.zoomed = false; }
    this.fun.setPill('balloon', null); this.pillKey = null; this.burning = false; if (this.flame) this.flame.visible = false; if (this.envMat) this.envMat.emissiveIntensity = 0;
    if (!aboard) return;
    p.group.rotation.set(0, p.heading, 0);
    if (force) { this.state = 'idle'; return; }
    // step out beside the basket, on the camera's side
    const yaw = g.cameraCtl.yaw; let x = this.pos.x - Math.sin(yaw) * 1.9, z = this.pos.z - Math.cos(yaw) * 1.9;
    if (g.terrain.heightAt(x, z) < g.ocean.heightAt(x, z) - 0.6) { x = this.pos.x + Math.sin(yaw) * 1.9; z = this.pos.z + Math.cos(yaw) * 1.9; }
    const gy = Math.max(g.terrain.heightAt(x, z), g.world.colliders.groundAt(x, z, this.pos.y + 1.5, 0.3));
    p.setPos(x, gy, z, yaw); this.fun.exitMode('foot'); g.audio.play('land'); g.cameraCtl.snapBehind(yaw, 0.3); // looking back at the balloon
    const P = this.pad; const atPad = Math.hypot(this.pos.x - P.x, this.pos.z - P.z) < 14;
    if (atPad) { this.home(); g.toast('🎈 بالن برگشت سر جاش. پرواز خوبی بود!', 'green'); return; }
    this.state = 'parked'; this.it.x = this.pos.x; this.it.z = this.pos.z; this.it.y = this.pos.y; this.it.label = 'دوباره سوار بالن شو';
    const isl = g.terrain.islandAt(this.pos.x, this.pos.z); const far = Math.hypot(this.pos.x - P.x, this.pos.z - P.z);
    if (isl && isl.id !== 'port' && far > 300) { this.fun.ach('balloonLand'); g.toast(`🎈 فرود روی ${isl.name}!`, 'gold'); }
    else g.toast('🎈 فرود آرام! بالن همین‌جا منتظرت می‌مونه.', 'green');
    this.dinghy(isl);
    this.fun.tip('balloonPark', 'بالن همین‌جا منتظرته 🎈 هر وقت خواستی دوباره سوارش شو. اگه دور بشی خودش برمی‌گرده بندر!', 6);
  }
  // landed far from the ship: the crew leaves the little rowboat on the nearest beach
  dinghy(isl) {
    const g = this.g; const s = g.ship; if (!isl || isl.id === 'port' || isl.id === 'port2' || !g.placeDinghy) return;
    if (g.dinghy && Math.hypot(g.dinghy.x - this.pos.x, g.dinghy.z - this.pos.z) < 250) return;
    try { const land = g.world.landingSpot(isl, s.pos.x, s.pos.z); g.placeDinghy(land.water.x, land.water.z); } catch (e) { console.warn('dinghy', e); }
  }

  // ---------- update ----------
  update(dt, blocked) {
    const g = this.g; if (!this.root) return; this.t += dt;
    const P = this.pad; const cam = g.camera.position; const near = Math.abs(cam.x - this.pos.x) + Math.abs(cam.z - this.pos.z) < 1600;
    // a parked balloon floats home once the player is far away and can't see it go
    if (this.state === 'parked' && (Math.hypot(g.player.pos.x - this.pos.x, g.player.pos.z - this.pos.z) > 180 || g.mode === 'ship' || g.inInterior)) {
      if (Math.hypot(cam.x - this.pos.x, cam.z - this.pos.z) > 160 || g.inInterior) this.home();
    }
    // first visit: point the balloon out
    if (g.mode === 'foot' && !g.inInterior && this.state === 'idle' && !this.fun.S.tips.balloon) {
      this.hintT -= dt; if (this.hintT <= 0) { this.hintT = 0.5; if (Math.hypot(g.player.pos.x - P.x, g.player.pos.z - P.z) < 95) this.fun.tip('balloon', this.fun.touchy() ? 'اون بالن رنگی رو می‌بینی؟ 🎈 کنار کارگاه کشتی‌سازیه! برو تو سبدش و دکمه‌ی ✋ رو بزن تا پرواز کنی!' : 'اون بالن رنگی رو می‌بینی؟ 🎈 کنار کارگاه کشتی‌سازیه! برو تو سبدش و کلید E رو بزن تا پرواز کنی!', 7); }
    }
    if (this.state === 'board') this.updateBoard(dt);
    else if (this.state === 'fly' && g.mode === this.mode) this.updateFly(dt, blocked);
    else if (near) { // idle / parked: gentle bob on the ground
      const gy = this.state === 'idle' ? P.y + 0.35 : this.pos.y; this.pos.y = gy; this.place(dt);
    }
    this.updateStars(dt, near);
  }
  updateBoard(dt) {
    const g = this.g; const p = g.player; const u = clamp(this.t / 0.6, 0, 1);
    p.pos.lerpVectors(this.from, _v.set(this.pos.x, this.pos.y + 0.28, this.pos.z), u); p.pos.y += Math.sin(u * Math.PI) * 1.2;
    p.char.update(dt, 0); p.group.position.copy(p.pos); this.place(dt);
    if (u >= 1) { this.state = 'fly'; this.t = 0; this.grounded = true; this.heat = Math.max(this.heat, 0.42); this.vel.set(0, 0, 0); }
  }
  updateFly(dt, blocked) {
    const g = this.g; const I = g.input; const p = g.player; const T = g.terrain; const D = this.D;
    // controls
    const burn = !blocked && (I.held.has('burner') || I.held.has('space') || I.held.has('jump'));
    const vent = !blocked && (I.held.has('vent') || I.held.has('run'));
    let mx = 0, mz = 0, mag = 0;
    if (!blocked) { const mv = I.move(); const yaw = g.cameraCtl.yaw; mx = -Math.cos(yaw) * mv.x + Math.sin(yaw) * mv.y; mz = Math.sin(yaw) * mv.x + Math.cos(yaw) * mv.y; mag = mv.mag; }
    if (burn !== this.burning) { this.burning = burn; this.flame.visible = burn; g.touch.setOn('burner', burn); if (burn) { this.roarT = 0; g.vibrate(12); } }
    // heat: the burner warms the envelope, it cools slowly by itself and fast with the vent open
    this.heat = clamp(this.heat + (burn ? 0.34 : -0.055) * dt - (vent ? 0.45 * dt : 0), 0, 1);
    const ground = T.heightAt(this.pos.x, this.pos.z); const sea = g.ocean.heightAt(this.pos.x, this.pos.z); const floor = Math.max(ground, sea + 0.15);
    const alt = this.pos.y - Math.max(0, sea);
    let tvy = (this.heat - 0.45) * 11 - (vent ? 2.2 : 0); if (this.pos.y > CEIL - 15) tvy = Math.min(tvy, (CEIL - this.pos.y) * 0.3);
    const storm = g.weather.storm; if (storm > 0.3) tvy += Math.sin(this.t * 1.7) * storm * 1.6;
    this.vel.y = damp(this.vel.y, clamp(tvy, -5, 4.6), 0.9, dt);
    // wind (stronger up high) + the pedal propeller
    const w = g.weather.wind; const wk = Math.min(5.5, 1.1 + alt / 45) * (this.grounded ? 0 : 1);
    const prop = mag > 0.15 ? 3.4 * mag : 0;
    const tx = w.x * wk + mx * prop, tz = w.z * wk + mz * prop;
    this.vel.x = damp(this.vel.x, tx, this.grounded ? 4 : 0.7, dt); this.vel.z = damp(this.vel.z, tz, this.grounded ? 4 : 0.7, dt);
    if (mag > 0.15) this.yaw = dampAngle(this.yaw, Math.atan2(mx, mz), 0.8, dt);
    this.pos.addScaledVector(this.vel, dt);
    g.outdoorSpace?.bounds?.(this.pos); this.stormWall(dt);
    if (this.pos.y - floor < 6) { _v.set(this.pos.x, this.pos.y, this.pos.z); if (g.world.colliders.push(_v, 1.1, 2.4, 0.4)) { this.pos.x = _v.x; this.pos.z = _v.z; } }
    // touch down
    const fl = Math.max(T.heightAt(this.pos.x, this.pos.z), g.ocean.heightAt(this.pos.x, this.pos.z) + 0.15);
    if (this.pos.y <= fl) {
      const hitV = this.vel.y; this.pos.y = fl; this.vel.y = Math.max(0, this.vel.y);
      const wet = T.heightAt(this.pos.x, this.pos.z) < g.ocean.heightAt(this.pos.x, this.pos.z) - 0.3;
      if (!this.grounded) {
        this.grounded = true; this.water = wet;
        if (wet) { g.particles.splash(_v.set(this.pos.x, fl, this.pos.z), 0.9); g.audio.play('splash'); this.heat = Math.max(this.heat, 0.62); g.toast('🎈 شالاپ! بالن روی آب نمی‌شینه؛ مشعل رو روشن کن!', 'info'); }
        else { g.audio.play('land'); g.particles.dust(_v.set(this.pos.x, fl + 0.1, this.pos.z), 0xe6d3a3, 8); if (hitV < -3) { g.cameraCtl.shake(0.2); g.vibrate(30); } }
      }
      if (wet) this.heat = Math.max(this.heat, 0.55);
    } else if (this.pos.y > fl + 0.25) this.grounded = false;
    const canLand = this.grounded && !this.water;
    g.touch.setGlow('bLand', canLand); g.touch.setEnabled('bLand', canLand);
    g.ui.hud?.prompt(canLand ? 'از بالن پیاده شو' : null, '🏝️');
    // rider: hands on the burner valve while burning
    p.pos.set(this.pos.x, this.pos.y + 0.28, this.pos.z); p.heading = dampAngle(p.heading, this.yaw, 2, dt); p.speed = 0; p.state = 'ground'; p.onGround = true; p.vy = 0;
    p.char.play('idle'); p.char.update(dt, 0);
    if (burn) { const ch = p.char; ch.shR.rotation.x = -2.9; ch.shR.rotation.z = -0.25; ch.elR.rotation.x = -0.2; }
    p.group.position.copy(p.pos); p.group.rotation.set(0, p.heading, 0);
    this.place(dt);
    // burner roar + flame particles, warm glow on the envelope (bright at night)
    if (burn) {
      this.roarT -= dt; if (this.roarT <= 0) { this.roarT = 0.5; g.audio.play('funBurner', { vol: 0.75 }); }
      this.flame.scale.set(1, 0.8 + Math.random() * 0.5, 1);
      if (Math.random() < dt * 18) { _v.set(0, 3.7, 0).applyMatrix4(this.root.matrixWorld); puff(g.particles, FLAME, _v.x, _v.y, _v.z, (Math.random() - 0.5) * 0.6, 3 + Math.random() * 2, (Math.random() - 0.5) * 0.6); }
    }
    this.envMat.emissiveIntensity = damp(this.envMat.emissiveIntensity, burn ? 0.04 + g.sky.night * 0.14 : 0, 6, dt);
    if (!this.windT || (this.windT -= dt) <= 0) { this.windT = 3 + Math.random() * 3; if (alt > 40) g.audio.play('gust', { vol: 0.25 + Math.min(0.35, alt / 500) }); }
    // records
    if (alt > D.best) { D.best = Math.round(alt); if (alt >= 200) this.fun.ach('balloonHigh'); }
    // status pill: altitude, heat meter, wind arrow, stars
    const got = Object.keys(D.stars).length; const altR = Math.max(0, Math.round(alt));
    const wa = Math.atan2(w.x, w.z) - g.cameraCtl.yaw; const ai = ((Math.round(-wa / (Math.PI / 4)) % 8) + 8) % 8;
    const key = altR * 1000 + Math.round(this.heat * 20) * 10 + ai + got * 1e7;
    if (key !== this.pillKey) { this.pillKey = key; this.fun.setPill('balloon', `🎈 ${fa(altR)} متر <span class="det-bar"><i style="width:${Math.round(this.heat * 100)}%"></i></span> باد ${ARROWS[ai]} · 🌟 ${fa(got)}/${fa(SKY_STARS.length)}`, 'fp-balloon'); }
    // step out
    if (!blocked && canLand && (I.pressed.has('bLand') || I.pressed.has('interact') || I.pressed.has('disembark'))) this.leave(false);
  }
  // the balloon model follows this.pos; the envelope sways a little behind the basket
  place(dt) {
    const r = this.root; const sway = this.state === 'fly' && !this.grounded ? 1 : 0.35;
    r.position.set(this.pos.x, this.pos.y + (this.state === 'idle' ? Math.sin(this.g.time * 1.3) * 0.08 : 0), this.pos.z);
    r.rotation.set(Math.sin(this.g.time * 0.9) * 0.025 * sway - clamp(this.vel.z, -4, 4) * 0.004, this.yaw, Math.sin(this.g.time * 0.7) * 0.03 * sway + clamp(this.vel.x, -4, 4) * 0.004);
    this.envelope.rotation.y += dt * 0.05;
  }
  stormWall(dt) {
    const s = this.g.world.stormWall; if (!s || !s.active || this.g.state.story.chapter >= 10) return;
    const dx = this.pos.x - s.x, dz = this.pos.z - s.z; const d = Math.hypot(dx, dz) || 1; const lim = s.r + 40; if (d > lim) return;
    const push = Math.min(lim - d, 30 * dt); this.pos.x += dx / d * push; this.pos.z += dz / d * push;
  }
  // stars spin and sparkle; flying through one collects it
  updateStars(dt, near) {
    const g = this.g; const D = this.D; const flying = this.state === 'fly' && g.mode === this.mode; const cam = g.camera.position;
    for (const s of this.stars) {
      if (!s.m.visible) continue; const m = s.m;
      if (s.sp > 0) { s.sp += dt; m.scale.setScalar(Math.max(0.01, 1 + s.sp * 3 - s.sp * s.sp * 9)); m.rotation.y += dt * 14; if (s.sp > 0.5) m.visible = false; continue; }
      const dc = Math.abs(cam.x - s.x) + Math.abs(cam.z - s.z); if (dc > 2200) continue;
      m.rotation.y = g.time * 1.2 + s.i; m.position.y = s.h + Math.sin(g.time * 1.1 + s.i) * 0.6;
      if (dc < 220 && Math.random() < dt * 3 * g.particles.scale) puff(g.particles, SPARK, s.x + (Math.random() - 0.5) * 5, m.position.y + (Math.random() - 0.5) * 4, s.z + (Math.random() - 0.5) * 5, 0, 0.4, 0);
      if (flying && !D.stars[s.i] && Math.hypot(this.pos.x - s.x, this.pos.y + 1.2 - m.position.y, this.pos.z - s.z) < 7.5) this.collect(s);
    }
    void near;
  }
  collect(s) {
    const g = this.g; const D = this.D; D.stars[s.i] = 1; s.sp = 0.001; const got = Object.keys(D.stars).length;
    g.audio.play('funStar'); g.particles.stars?.(_v.set(s.x, s.h, s.z), 14); g.particles.confetti(_v.set(s.x, s.h, s.z), 0.6); g.vibrate(25);
    g.addGold(40); g.addXP?.(30);
    if (got >= SKY_STARS.length) { this.fun.ach('skyStars'); g.addGold(400); g.ui.hud?.banner?.('🌟 همه‌ی ستاره‌های آسمان!', 'جایزه‌ی ویژه: ۴۰۰ سکه'); g.audio.play('achievement'); }
    else g.toast(`🌟 ستاره‌ی آسمانی ${fa(got)} از ${fa(SKY_STARS.length)}!`, 'gold');
  }
  save(S) {
    // flying when the game saves: the save puts the hero on the ground under the balloon (or by the pad over water)
    if (this.state !== 'fly' && this.state !== 'board') return; const g = this.g; const P = this.pad; if (!S.pos) return;
    const x = this.pos.x, z = this.pos.z; const h = g.terrain.heightAt(x, z);
    if (h > g.ocean.heightAt(x, z) + 0.3) Object.assign(S.pos, { mode: 'foot', x, y: h, z }); else Object.assign(S.pos, { mode: 'foot', x: P.x + 4.5, y: g.terrain.heightAt(P.x + 4.5, P.z), z: P.z });
  }
  markers() {
    if (!this.pad) return []; const out = [{ x: this.pad.x, z: this.pad.z, icon: '🎈', label: 'بالن هوای گرم' }];
    const D = this.D; if (D.flights > 0) for (const s of this.stars) if (!D.stars[s.i]) out.push({ x: s.x, z: s.z, icon: '🌟', label: 'ستاره‌ی آسمانی' });
    return out;
  }
  onBack() { return false; }
}
