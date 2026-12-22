import { THREE, G, clamp, lerp, damp, smooth, PI } from './core.js';
import { bodyGeo, bodyLod, bodyMats, dropMats, EYE } from './body.js';
import { M, paint } from './materials.js';
import { T } from './textures.js';
import { groundHeight } from './physics.js';

// ---------------- the people ----------------
// The skin, its paint and its shape come from body.js: one smooth mesh for cloth and skin, one for
// what shines, so a whole person costs two draw calls. Here are the bones and all they can do.
export const L1 = 0.43, L2 = 0.43, ANKLE = 0.08, HIPOFF = 0.06, PIVOT_Y = ANKLE + HIPOFF + L1 + L2; // 1.0

const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'uArmL', 'fArmL', 'handL', 'uArmR', 'fArmR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];
const BI = {}; BONES.forEach((b, i) => (BI[b] = i));
const NB = BONES.length;

// finer bones that move by themselves: fingers, lids, eyes and the jaw
const FINE = ['fingL', 'tipL', 'thumbL', 'fingR', 'tipR', 'thumbR', 'jaw', 'lidL', 'lidR', 'eyeL', 'eyeR'];
FINE.forEach((b, i) => (BI[b] = NB + i));

// hand tools shared by every worker
let toolGeos = null;
// a little street map on the phone screen
let phoneTex = null;
function phoneMapTexture() {
  if (phoneTex) return phoneTex;
  const c = document.createElement('canvas'); c.width = 64; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#e9efe6'; x.fillRect(0, 0, 64, 128);
  x.fillStyle = '#ffffff'; x.fillRect(26, 0, 12, 128); x.fillRect(0, 54, 64, 10);
  x.fillStyle = '#c7d8b9'; x.fillRect(4, 8, 18, 40); x.fillRect(42, 70, 18, 50);
  x.strokeStyle = '#1a73e8'; x.lineWidth = 3; x.beginPath(); x.moveTo(32, 120); x.lineTo(32, 60); x.lineTo(58, 59); x.stroke();
  x.fillStyle = '#e8453c'; x.beginPath(); x.arc(32, 92, 5, 0, 7); x.fill();
  x.fillStyle = '#202124'; x.fillRect(0, 0, 64, 9);
  phoneTex = new THREE.CanvasTexture(c); phoneTex.colorSpace = THREE.SRGBColorSpace;
  return phoneTex;
}
function toolMeshes() {
  if (!toolGeos) {
    toolGeos = {
      wrench: (() => { const g = new THREE.Group();
        const h = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.26, 0.015), M.chrome); h.position.y = -0.1; g.add(h);
        const hd = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.014, 6, 12, PI * 1.5), M.chrome); hd.position.y = -0.25; hd.rotation.z = PI * 0.75; g.add(hd); return g; })(),
      hammer: (() => { const g = new THREE.Group();
        const h = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.32, 8), paint(0x8a5a2b, 0.7, 0)); h.position.y = -0.12; g.add(h);
        const hd = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.14), M.darkSteel); hd.position.set(0, -0.27, 0.02); g.add(hd); return g; })(),
      clip: (() => { const g = new THREE.Group();
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.26, 0.012), paint(0x7a4f2a, 0.8, 0)); g.add(b);
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.2, 0.004), M.white); p.position.set(0, -0.02, 0.008); g.add(p);
        g.position.set(0, -0.05, 0.08); g.rotation.x = -1.0; return g; })(),
      ext: (() => { const g = new THREE.Group();
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.42, 12), paint(0xd21f1f, 0.35, 0.2)); b.position.y = -0.2; g.add(b);
        const n = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.03, 0.16, 8), M.black); n.position.set(0, 0.04, 0.05); n.rotation.x = 0.8; g.add(n); return g; })(),
      drill: (() => { const g = new THREE.Group();
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.2), paint(0xffc21a, 0.4, 0.1)); b.position.set(0, -0.05, 0.08); g.add(b);
        const hnd = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.05), M.black); hnd.position.set(0, -0.12, 0.02); g.add(hnd);
        const bit = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.1, 6), M.chrome); bit.rotation.x = PI / 2; bit.position.set(0, -0.05, 0.22); g.add(bit); return g; })(),
      bottle: (() => { const g = new THREE.Group();
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 10), new THREE.MeshStandardMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.7, roughness: 0.1 })); b.position.y = -0.08; g.add(b); return g; })(),
      rag: (() => { const g = new THREE.Group();
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.1), new THREE.MeshStandardMaterial({ color: 0x3a8de0, roughness: 1 })); b.position.y = -0.06; g.add(b); return g; })(),
      phone: (() => { const g = new THREE.Group();
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.012, 0.15), paint(0x1c1f24, 0.3, 0.4)); g.add(b);
        const sc = new THREE.Mesh(new THREE.PlaneGeometry(0.068, 0.135), new THREE.MeshBasicMaterial({ map: phoneMapTexture() })); sc.rotation.x = -PI / 2; sc.position.y = 0.0065; g.add(sc);
        g.position.set(0, -0.07, 0.05); g.rotation.set(-0.35, 0, 0); return g; })(),
      torch: (() => { const g = new THREE.Group();
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.22, 8), M.darkSteel); b.rotation.x = PI / 2; b.position.set(0, -0.06, 0.08); g.add(b); return g; })(),
    };
  }
  return toolGeos;
}
export const ANIM_TOOL = { phone: 'phone', wrench: 'wrench', valve: null, hammer: 'hammer', panel: null, inspect: 'clip', spray: 'ext', drill: 'drill', sample: 'bottle', clean: 'rag', weld: 'torch', crouch: 'wrench', type: null };

const boxGeo = new THREE.BoxGeometry(1, 1, 1);
export function carryItemMesh(kind) {
  let m;
  if (kind === 'cyl') { m = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.62, 14), paint(0x2f7fd0, 0.35, 0.3)); m.rotation.z = PI / 2; }
  else if (kind === 'barrel') { m = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.5, 14), paint(0x1f5fa8, 0.4, 0.4)); }
  else if (kind === 'jerry') { m = new THREE.Mesh(boxGeo, paint(0xf2f2f2, 0.5, 0)); m.scale.set(0.3, 0.38, 0.16); }
  else if (kind === 'insul') { m = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.42, 10), M.glassDark); }
  else if (kind === 'sheet') { m = new THREE.Mesh(boxGeo, M.cardboard); m.scale.set(0.62, 0.09, 0.5); }
  else if (kind === 'crate') { m = new THREE.Mesh(boxGeo, M.crateBlue); m.scale.set(0.44, 0.3, 0.36); }
  else if (kind === 'bag') {
    // paper shopping bag with groceries poking out
    m = new THREE.Mesh(boxGeo, paint(0xc9a26a, 0.85, 0)); m.scale.set(0.36, 0.4, 0.22);
    const top = new THREE.Mesh(boxGeo, paint(0x3aa655, 0.7, 0)); top.scale.set(0.5, 0.25, 0.6); top.position.set(-0.12, 0.55, 0.05); m.add(top);
    const loaf = new THREE.Mesh(boxGeo, paint(0xb5743a, 0.8, 0)); loaf.scale.set(0.35, 0.3, 0.5); loaf.position.set(0.2, 0.5, -0.1); m.add(loaf);
  }
  else if (kind === 'tools') { m = new THREE.Mesh(boxGeo, paint(0xd2261f, 0.4, 0.3)); m.scale.set(0.46, 0.22, 0.22); }
  else if (kind === 'scrap') {
    // a bundle of rusty scrap: bent bars and a plate
    m = new THREE.Mesh(boxGeo, paint(0x7a4a2a, 0.85, 0.5)); m.scale.set(0.5, 0.06, 0.34); m.rotation.z = 0.12;
    for (let i = 0; i < 3; i++) { const r = new THREE.Mesh(boxGeo, paint(0x5c3b25, 0.8, 0.6)); r.scale.set(1.3, 0.9, 0.12); r.position.set(0.05, 0.9 + i * 0.6, -0.3 + i * 0.3); r.rotation.y = -0.3 + i * 0.35; m.add(r); }
  }
  else if (kind === 'plank') {
    m = new THREE.Mesh(boxGeo, M.wood); m.scale.set(0.24, 0.07, 1.1);
    for (let i = 1; i < 3; i++) { const q = new THREE.Mesh(boxGeo, M.wood); q.scale.set(1, 1, 1); q.position.set(0, i * 1.05, (i - 1) * 0.04); m.add(q); }
  }
  else if (kind === 'sack') { m = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8), paint(0xd8cdb2, 0.95, 0)); m.scale.set(0.42, 0.18, 0.3); }
  else if (kind === 'ingot') {
    m = new THREE.Mesh(boxGeo, paint(0x8a9198, 0.35, 0.85)); m.scale.set(0.44, 0.1, 0.16);
    const b2 = new THREE.Mesh(boxGeo, paint(0x8a9198, 0.35, 0.85)); b2.position.set(0, 1.0, 0); b2.scale.set(0.9, 1, 1); m.add(b2);
  }
  else if (kind === 'freight') {
    m = new THREE.Mesh(boxGeo, paint(0xa87a4a, 0.85, 0)); m.scale.set(0.5, 0.4, 0.42);
    for (const y of [-0.3, 0.3]) { const st = new THREE.Mesh(boxGeo, paint(0x5c3b25, 0.8, 0)); st.scale.set(1.02, 0.12, 1.02); st.position.y = y; m.add(st); }
  }
  else if (kind === 'bale') { m = new THREE.Mesh(boxGeo, paint(0x4f7a9a, 0.8, 0.1)); m.scale.set(0.46, 0.34, 0.34); }
  else if (kind === 'ore') {
    // a lump of ore with glinting metal veins
    m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2, 0), paint(0x6b5a4c, 0.9, 0.1)); m.scale.set(1.1, 0.8, 0.95);
    for (let i = 0; i < 3; i++) { const g = new THREE.Mesh(boxGeo, paint(0xd9a441, 0.3, 0.9)); g.scale.set(0.12, 0.1, 0.12); g.position.set(-0.6 + i * 0.6, 0.6 - i * 0.3, 0.7); g.rotation.set(i, i * 2, 0); m.add(g); }
  }
  else if (kind === 'log') {
    m = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.95, 10), M.bark || M.wood); m.rotation.z = PI / 2;
    for (const s of [-1, 1]) { const e = new THREE.Mesh(boxGeo, paint(0xd8b27a, 0.8, 0)); e.scale.set(0.2, 0.012, 0.2); e.position.y = s * 0.48; m.add(e); }
  }
  else if (kind === 'crystal') {
    m = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), new THREE.MeshStandardMaterial({ color: 0x7af0ff, emissive: 0x2aa8ff, emissiveIntensity: 1.2, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.88 }));
    m.material.userData.carryOwn = true; m.scale.set(0.8, 1.5, 0.8);
  }
  else if (kind === 'fish') {
    m = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), paint(0x6f9fb8, 0.3, 0.5)); m.scale.set(0.5, 0.42, 1.25);
    const tail = new THREE.Mesh(boxGeo, paint(0x55819a, 0.4, 0.4)); tail.scale.set(0.05, 0.7, 0.45); tail.position.z = -1.1; m.add(tail);
  }
  else if (kind === 'ice') {
    m = new THREE.Mesh(boxGeo, new THREE.MeshStandardMaterial({ color: 0xcfefff, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.78 }));
    m.material.userData.carryOwn = true; m.scale.set(0.42, 0.32, 0.36);
  }
  else if (kind === 'fruit') {
    m = new THREE.Mesh(boxGeo, M.wood); m.scale.set(0.46, 0.2, 0.34);
    for (let i = 0; i < 6; i++) { const f = new THREE.Mesh(boxGeo, paint([0xe8332a, 0xf2a71b, 0x8bc34a][i % 3], 0.5, 0)); f.scale.set(0.3, 0.6, 0.38); f.position.set(-0.32 + (i % 3) * 0.32, 0.75, i < 3 ? -0.22 : 0.22); m.add(f); }
  }
  else if (kind === 'salt') { m = new THREE.Mesh(boxGeo, paint(0xf4f1ea, 0.9, 0)); m.scale.set(0.44, 0.28, 0.34); }
  else if (kind === 'trash') { m = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.5 })); m.material.userData.carryOwn = true; m.scale.y = 0.85; }
  else { m = new THREE.Mesh(boxGeo, M.cardboard); m.scale.set(0.42, 0.32, 0.34); }
  m.castShadow = true;
  return m;
}

const BLOB = {};
const _q = new THREE.Quaternion(), _qi = new THREE.Quaternion(), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _v = new THREE.Vector3(), _e = new THREE.Euler();
// poses that own the legs: everywhere else the feet stand on the ground and the legs reach for them
const FREE_LEGS = { hang: 1, glide: 1, surf: 1, spin: 1, slide: 1, dash: 1, kick: 1, flail: 1 };
// small things people do while they stand about: name, seconds
const FIDGETS = [['look', 3.4], ['stretch', 3.2], ['wipe', 2.6], ['hips', 4.5], ['watch', 2.8], ['helmet', 2.4], ['shrug', 1.8], ['tap', 3.2], ['belt', 2.4]];
export class Humanoid {
  constructor(look = {}) {
    this.look = Object.assign({ skin: '#d9a77c', shirt: '#2f4a6d', pants: '#2c3440', vest: '#ff7a00', helmet: '#ffc21a', hair: '#2a1d14', boots: '#3b2a1f', gloves: '#e6c15a', beard: false, female: false, glasses: true }, look);
    this.root = new THREE.Group();
    this.pivot = new THREE.Group(); this.pivot.position.y = PIVOT_Y; this.root.add(this.pivot);
    this.bones = []; this.T = new Float32Array(NB * 3); this.C = new Float32Array(NB * 3);
    this.build();
    this.phase = 0; this.t = Math.random() * 10;
    this.air = 0; this.land = 0; this.carryW = 0; this.workW = 0; this.emoteW = 0; this.chatW = 0;
    this.pv = { y: PIVOT_Y, z: 0 };
    this.tool = null; this.carried = [];
    // legs that reach for the ground: per foot the height of the ground, its slope and how far it lags
    this.ik = 0; this.gh = [0, 0]; this.gs = [0, 0]; this.gT = [0, 0]; this.sp = 0; this.acc = 0; this.yaw0 = null; this.yv = 0; this.shift = 1; this.shiftS = 1; this.shiftT = 3; this.fidT = 3 + Math.random() * 7; this.fidW = 0; this.lift = 0; this.near = 1;
    // a soft contact shadow under the feet for the level without shadow maps
    if (!BLOB.geo) { BLOB.geo = new THREE.CircleGeometry(0.42, 18).rotateX(-PI / 2); BLOB.geo.userData.shared = true; BLOB.mat = new THREE.MeshBasicMaterial({ map: T.soft, color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }); }
    this.blob = new THREE.Mesh(BLOB.geo, BLOB.mat); this.blob.position.y = 0.02; this.blob.renderOrder = 2; this.blob.visible = false; this.root.add(this.blob);
  }

  build() {
    const B = {};
    const mk = (name, parent, x, y, z) => { const g = new THREE.Bone(); g.position.set(x, y, z); parent.add(g); B[name] = g; this.bones[BI[name]] = g; return g; };
    const hips = mk('hips', this.pivot, 0, 0, 0), spine = mk('spine', hips, 0, 0.06, 0), chest = mk('chest', spine, 0, 0.16, 0), neck = mk('neck', chest, 0, 0.33, 0), head = mk('head', neck, 0, 0.043, 0);
    for (const [S, s] of [['L', 1], ['R', -1]]) {
      const u = mk('uArm' + S, chest, s * 0.188, 0.247, 0), f = mk('fArm' + S, u, 0, -0.257, 0), h = mk('hand' + S, f, 0, -0.25, 0);
      const g = mk('fing' + S, h, 0, -0.084, 0); mk('tip' + S, g, 0, -0.036, 0); mk('thumb' + S, h, -s * 0.004, -0.022, 0.028);
      const t = mk('thigh' + S, hips, s * 0.095, -HIPOFF, 0), k = mk('shin' + S, t, 0, -L1, 0); mk('foot' + S, k, 0, -L2, 0);
      mk('lid' + S, head, s * EYE[0], EYE[1], EYE[2]); mk('eye' + S, head, s * EYE[0], EYE[1], EYE[2]);
    }
    mk('jaw', head, 0, 0.088, 0.0);
    this.B = B;
    this.root.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(this.bones);
    this.lod = this.lod0 = bodyLod(this.look.big); this.skins = [];
    const g = bodyGeo(this.look, BI, this.lod), m = this.mats = bodyMats(this.look, this.look.big);
    for (const [geo, mat] of [[g.a, m.a], [g.s, m.s]]) {
      if (!geo) continue;
      const mesh = new THREE.SkinnedMesh(geo, mat); mesh.castShadow = true; mesh.receiveShadow = true;
      this.root.add(mesh); this.root.updateMatrixWorld(true); mesh.bind(this.skeleton); this.skins.push(mesh);
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.35); // any pose fits in it
    }
    this.blinkT = 1 + Math.random() * 3; this.lookT = 0; this.ex = this.ey = this.exW = this.eyW = 0; this.talk = 0; this.grip = 0.25;
  }

  setTool(name) {
    if (this.toolName === name) return;
    if (this.tool) { this.B.handR.remove(this.tool); this.tool = null; }
    this.toolName = name;
    if (name) { const src = toolMeshes()[name]; if (src) { this.tool = src.clone(); this.tool.traverse((o) => (o.castShadow = true)); this.B.handR.add(this.tool); } }
  }
  setCarry(kind, n) {
    for (const m of this.carried) { this.pivot.remove(m); if (m.geometry !== boxGeo) m.geometry.dispose(); if (m.material && m.material.userData.carryOwn) m.material.dispose(); }
    this.carried = [];
    for (let i = 0; i < n; i++) {
      const m = carryItemMesh(kind);
      m.position.set(0, 0.32 + i * 0.3, 0.33);
      this.pivot.add(m); this.carried.push(m);
    }
  }

  // ---- pose helpers ----
  set(b, x, y, z) { const i = BI[b] * 3, T = this.T; T[i] = x; T[i + 1] = y; T[i + 2] = z; }
  mix(b, x, y, z, w) { if (w <= 0) return; const i = BI[b] * 3, T = this.T; T[i] += (x - T[i]) * w; T[i + 1] += (y - T[i + 1]) * w; T[i + 2] += (z - T[i + 2]) * w; }
  addR(b, x, y, z) { const i = BI[b] * 3, T = this.T; T[i] += x; T[i + 1] += y; T[i + 2] += z; }
  rx(b) { return this.T[BI[b] * 3]; }

  // a = {speed, run, grounded, vy, flip:{dir,rot,tuck,crouch}, sit, work, carry, emote, lookYaw, sway, drive}
  update(dt, a) {
    this.t += dt;
    this.blob.visible = G.quality === 'low' && !(a.sit > 0.01) && this.air < 0.4;
    const t = this.t, T = this.T;
    T.fill(0);
    const speed = a.speed || 0, run = clamp(a.run || 0, 0, 1);
    let py = PIVOT_Y, pz = 0, prx = 0, prz = 0;
    // ---------- locomotion ----------
    // one step cycle is 0..1 for the left foot, half a turn later for the right; a foot is on the
    // ground for the first `st` of it. Long strides at speed, never longer than a leg can reach.
    const stride = lerp(Math.min(0.78 + 0.46 * speed, 1.82), Math.max(1.5, 0.75 + 0.5 * speed), run);
    const st = this.st = Math.min(0.62, 0.94 / stride);
    const yw = this.root.rotation.y; let yd = this.yaw0 === null ? 0 : yw - this.yaw0; this.yaw0 = yw; yd = Math.atan2(Math.sin(yd), Math.cos(yd));
    this.yv = damp(this.yv, dt > 0 ? clamp(yd / dt, -9, 9) : 0, 10, dt);
    const spin = clamp((Math.abs(this.yv) - 0.5) / 1.5, 0, 1) * (1 - clamp(speed / 0.8, 0, 1)); // turning on the spot: small steps instead of sliding round
    const ph0 = this.phase; this.phase += (speed / stride + spin * 1.35) * PI * 2 * dt; this.stride = stride;
    this.acc = damp(this.acc, dt > 0 ? clamp((speed - this.sp) / dt, -14, 14) : 0, 7, dt); this.sp = speed;
    if (this.onStep && (speed > 0.6 || spin > 0.3) && a.grounded) for (const o of [0, PI]) if (Math.floor((this.phase + o) / (2 * PI)) > Math.floor((ph0 + o) / (2 * PI))) this.onStep(o ? -1 : 1, speed, run);
    const w = clamp(speed / 1.1, 0, 1), ph = this.phase, cy = ph + 0.35, s = Math.cos(cy + PI), c = Math.sin(cy), idle = (1 - w) * (1 - spin); // s < 0: the left leg is in front
    const A = lerp(0.44, 0.82, run) * w; // the plain swing, used where the feet have no ground to stand on
    this.set('thighL', A * s - 0.05 * run, 0, 0.02); this.set('thighR', -A * s - 0.05 * run, 0, -0.02);
    const kb = lerp(0.62, 1.45, run);
    this.set('shinL', w * (0.1 + kb * Math.max(0, c) + 0.18 * run), 0, 0); this.set('shinR', w * (0.1 + kb * Math.max(0, -c) + 0.18 * run), 0, 0);
    const br = Math.sin(t * 1.7), jog = w * clamp((speed - 1.8) / 2.6, 0, 1); // breathing; how much of the arm work of a runner
    const AA = (0.24 + 0.2 * jog + 0.42 * run) * w, el = 0.2 + 0.14 * w + 0.5 * jog + 0.72 * run * w;
    // arms swing against the legs; the elbow closes as the arm comes forward, the hand crosses a little
    this.set('uArmL', -AA * s - 0.1 * jog + 0.16 * run * w, (0.1 + 0.16 * run) * w * Math.max(0, s), 0.1 + 0.07 * jog + idle * 0.018 * br);
    this.set('uArmR', AA * s - 0.1 * jog + 0.16 * run * w, -(0.1 + 0.16 * run) * w * Math.max(0, -s), -0.1 - 0.07 * jog - idle * 0.018 * br);
    this.set('fArmL', -(el + (0.18 + 0.3 * run) * w * s), 0, 0); this.set('fArmR', -(el - (0.18 + 0.3 * run) * w * s), 0, 0);
    this.set('handL', 0.05 * w * s, 0, 0.05); this.set('handR', -0.05 * w * s, 0, -0.05);
    // the pelvis turns with the leading leg and dips over the lifted one; chest turns against it, head stays level
    const hy = -(0.09 + 0.07 * run) * s * w, sw2 = Math.sin(cy - PI * 2 * st * 0.25);
    this.set('hips', 0.02 * run, hy, 0.045 * (1 - 0.4 * run) * sw2 * w);
    this.set('spine', 0.03 + 0.05 * jog + 0.1 * run * w, -hy * 0.9, -0.03 * sw2 * w);
    this.set('chest', 0.02 + 0.03 * jog + 0.08 * run * w + idle * 0.02 * br, -hy * 1.45, -0.02 * sw2 * w);
    this.set('neck', -0.04 - 0.06 * jog - 0.12 * run * w, hy * 1.2 + (a.lookYaw || 0), 0.012 * sw2 * w);
    this.set('head', 0.01 - 0.01 * jog, 0, 0);
    // weight: high over the standing leg when walking, low when running, with a bounce into the air
    this.bx = 0.026 * (1 - 0.5 * run) * w * Math.sin(ph + PI * 0.5 - PI * st) * 1; // over the standing foot
    const two = Math.cos(2 * (ph - PI * st));
    this.by = w * lerp(-0.042 - 0.012 * jog + 0.017 * two, -0.055 - 0.036 * two, run) - spin * 0.02;
    // lean into turns, into a start and back against a stop
    if (a.turn) prz = clamp(-a.turn * speed * 0.013, -0.26, 0.26);
    this.lean = clamp(this.acc * 0.016, -0.16, 0.15) * (a.grounded ? 1 : 0.3) + 0.045 * run * w;
    // ---------- standing about ----------
    if ((this.shiftT -= dt) < 0) { this.shiftT = 3 + Math.random() * 6; this.shift = Math.random() < 0.25 ? 0 : -Math.sign(this.shift || 1); }
    this.shiftS = damp(this.shiftS, this.shift, 2.6, dt);
    const calm = idle * (a.work || a.carry || a.emote || a.sit > 0.01 || !a.grounded ? 0.25 : 1);
    if (idle > 0.02) {
      const q = this.shiftS * calm;
      this.bx += 0.034 * q; this.by -= 0.006 * Math.abs(q) * 1 + idle * 0.002 * br;
      this.addR('hips', 0, 0.05 * q, -0.045 * q); this.addR('spine', 0, -0.03 * q, 0.055 * q); this.addR('neck', 0, Math.sin(t * 0.37) * 0.2 * idle, 0.01 * q);
      this.addR('uArmL', idle * 0.02 * br, 0, 0.012 * q); this.addR('uArmR', -idle * 0.02 * br, 0, 0.012 * q);
    }
    if (calm > 0.95 && !a.chat && !a.phone && !a.drive && this.near) {
      if ((this.fidT -= dt) < 0 && !this.fid) { const F = FIDGETS[Math.floor(Math.random() * FIDGETS.length)]; this.fid = F[0]; this.fidE = this.fidD = F[1]; }
    } else if (this.fid) this.fidE = Math.min(this.fidE, 0.3);
    if (this.fid) {
      this.fidE -= dt; const fw = smooth(clamp(this.fidE / 0.45, 0, 1)) * smooth(clamp((this.fidD - this.fidE) / 0.5, 0, 1)) * idle;
      this.fidget(this.fid, fw, this.fidD - this.fidE); if (this.fidE <= 0) { this.fid = null; this.fidT = 4 + Math.random() * 9; }
    }
    // ---------- airborne ----------
    this.air = damp(this.air, a.grounded ? 0 : 1, a.grounded ? 18 : 10, dt);
    if (this.air > 0.01) {
      const fall = clamp(-(a.vy || 0) / 6, 0, 1), wA = this.air;
      this.mix('thighL', lerp(-0.85, -0.4, fall), 0, 0.05, wA);
      this.mix('shinL', lerp(1.3, 0.5, fall), 0, 0, wA);
      this.mix('thighR', lerp(-0.2, -0.15, fall), 0, -0.05, wA);
      this.mix('shinR', lerp(0.55, 0.35, fall), 0, 0, wA);
      this.mix('uArmL', lerp(-0.6, -0.3, fall), 0, lerp(0.5, 0.75, fall), wA);
      this.mix('uArmR', lerp(-0.6, -0.3, fall), 0, -lerp(0.5, 0.75, fall), wA);
      this.mix('fArmL', -0.5, 0, 0, wA); this.mix('fArmR', -0.5, 0, 0, wA);
      this.mix('spine', 0.08, 0, 0, wA);
    }
    // ---------- landing squash ----------
    if (a.landed) this.land = Math.min(1, a.landed);
    this.land = Math.max(0, this.land - dt * 4.5);
    if (this.land > 0) {
      const k = smooth(this.land);
      this.crouch(0.22 * k, k);
      py = this.cpy;
      this.addR('spine', 0.25 * k, 0, 0);
      this.addR('uArmL', -0.4 * k, 0, 0.2 * k); this.addR('uArmR', -0.4 * k, 0, -0.2 * k);
    }
    // ---------- carry ----------
    this.carryW = damp(this.carryW, a.carry ? 1 : 0, 10, dt);
    if (this.carryW > 0.01) {
      const wc = this.carryW, h = Math.min(this.carried.length, 3);
      this.mix('uArmL', -0.75 - h * 0.12, -0.25, 0.12, wc); this.mix('uArmR', -0.75 - h * 0.12, 0.25, -0.12, wc);
      this.mix('fArmL', -0.95, 0, 0, wc); this.mix('fArmR', -0.95, 0, 0, wc);
      this.addR('spine', -0.06 * wc, 0, 0);
    }
    // ---------- work ----------
    this.workW = damp(this.workW, a.work ? 1 : 0, 8, dt);
    if (this.workW > 0.01 && (a.work || this.lastWork)) {
      if (a.work) this.lastWork = a.work;
      py = this.workPose(this.lastWork, this.workW, py);
    }
    // walking with the phone out (surveyors): forearm up, eyes on the screen now and then
    this.phoneW = damp(this.phoneW || 0, a.phone && !a.work ? 1 : 0, 6, dt);
    if (this.phoneW > 0.01) {
      const pw = this.phoneW, look = 0.5 + 0.5 * Math.sin(this.t * 0.7);
      this.mix('uArmR', -0.45, 0.1, -0.12, pw); this.mix('fArmR', -1.45, 0.2, 0, pw);
      this.mix('neck', 0.15 + 0.3 * look, 0, 0, pw);
    }
    this.setTool(a.work && this.workW > 0.3 ? ANIM_TOOL[a.work] || null : a.phone && this.phoneW > 0.3 ? 'phone' : null);
    // ---------- emotes ----------
    this.emoteW = damp(this.emoteW, a.emote ? 1 : 0, 9, dt);
    if (this.emoteW > 0.01 && (a.emote || this.lastEmote)) {
      if (a.emote) this.lastEmote = a.emote;
      py = this.emotePose(this.lastEmote, this.emoteW, py, a.emoteT || 0);
    }
    // ---------- talking gestures ----------
    this.chatW = damp(this.chatW, a.chat ? 1 : 0, 6, dt);
    if (this.chatW > 0.01) {
      const wch = this.chatW;
      this.mix('uArmR', -0.5 + 0.25 * Math.sin(t * 3.1), 0.2, -0.25, wch);
      this.mix('fArmR', -1.1 + 0.3 * Math.sin(t * 4.3), 0, 0, wch);
      this.addR('neck', 0.06 * Math.sin(t * 5) * wch, 0, 0);
    }
    // ---------- sitting (driven externally, no damping on hips) ----------
    let sitOverride = false;
    if (a.sit > 0.001) {
      sitOverride = true;
      const sv = a.sit;
      const ang = sv * (PI / 2) * 0.98;
      const knee = ang * 1.0 + Math.sin(PI * sv) * 0.25; // knees bend a touch more mid-way
      const ay = ANKLE + HIPOFF + L1 * Math.cos(ang) + L2 * Math.cos(ang - knee);
      const az = -(L1 * Math.sin(ang) + L2 * Math.sin(ang - knee));
      const sw = 1;
      for (const sd of ['L', 'R']) {
        this.mix('thigh' + sd, -ang, 0, sd === 'L' ? 0.07 * sv : -0.07 * sv, sw);
        this.mix('shin' + sd, knee, 0, 0, sw);
      }
      const lean = Math.sin(PI * Math.min(1, sv * 1.1)) * 0.55 + sv * 0.04;
      this.mix('spine', lean * 0.6 + (a.sway ? a.sway * 0.03 : 0), 0, (a.sway || 0) * 0.05, sw);
      this.mix('chest', lean * 0.4, 0, (a.sway || 0) * 0.04, sw);
      this.mix('neck', -lean * 0.5, (a.lookYaw || 0) + Math.sin(t * 0.4) * 0.25 * sv, 0, sw);
      const reach = Math.sin(PI * sv);
      if (!a.drive) {
        this.mix('uArmL', -0.35 * sv + 0.35 * reach, 0, 0.12 + 0.15 * reach, sw);
        this.mix('uArmR', -0.35 * sv + 0.35 * reach, 0, -0.12 - 0.15 * reach, sw);
        this.mix('fArmL', -0.95 * sv - 0.2 * reach, 0, 0, sw);
        this.mix('fArmR', -0.95 * sv - 0.2 * reach, 0, 0, sw);
      } else {
        this.mix('uArmL', -1.05, 0, 0.18, 1); this.mix('uArmR', -1.05, 0, -0.18, 1);
        this.mix('fArmL', -0.55 + 0.05 * Math.sin(t * 0.7), 0, 0, 1); this.mix('fArmR', -0.55 - 0.05 * Math.sin(t * 0.7), 0, 0, 1);
      }
      py = ay; pz = az;
    }
    // ---------- flips ----------
    let flipping = false;
    if (a.flip) {
      flipping = true;
      const f = a.flip, tu = f.tuck, cr = f.crouch;
      if (cr > 0) {
        this.crouch(0.28 * cr, cr); py = this.cpy;
        if (f.dir < 0) { this.mix('uArmL', 0.9, 0, 0.2, cr); this.mix('uArmR', 0.9, 0, -0.2, cr); } // arms back before the backflip swing
        else { this.mix('uArmL', 0.8, 0, 0.15, cr); this.mix('uArmR', 0.8, 0, -0.15, cr); }
        this.addR('spine', 0.35 * cr, 0, 0);
      }
      if (f.reach > 0) { // explosive arm swing at take-off
        const r = f.reach;
        this.mix('uArmL', -2.85, 0, 0.25, r); this.mix('uArmR', -2.85, 0, -0.25, r);
        this.mix('fArmL', -0.2, 0, 0, r); this.mix('fArmR', -0.2, 0, 0, r);
        this.mix('spine', f.dir < 0 ? -0.35 : 0.1, 0, 0, r);
        this.mix('neck', f.dir < 0 ? -0.45 : 0.1, 0, 0, r);
      }
      if (tu > 0) {
        for (const sd of ['L', 'R']) {
          const zz = sd === 'L' ? 0.12 : -0.12;
          this.mix('thigh' + sd, -2.25, 0, zz, tu);
          this.mix('shin' + sd, 2.35, 0, 0, tu);
          this.mix('foot' + sd, 0.4, 0, 0, tu);
          this.mix('uArm' + sd, -1.35, sd === 'L' ? -0.2 : 0.2, zz * 1.6, tu);
          this.mix('fArm' + sd, -1.25, 0, 0, tu);
        }
        this.mix('spine', 0.55, 0, 0, tu);
        this.mix('chest', 0.35, 0, 0, tu);
        this.mix('neck', 0.45, 0, 0, tu);
        py = lerp(py, PIVOT_Y - 0.05, tu);
      }
      prx = f.dir * f.rot * PI * 2;
    }
    // ---------- feet stay level with the ground ----------
    for (const sd of ['L', 'R']) {
      const i = BI['foot' + sd] * 3;
      if (!flipping || a.flip.tuck < 0.5) {
        const sum = T[BI['hips'] * 3] + T[BI['thigh' + sd] * 3] + T[BI['shin' + sd] * 3];
        let toe = 0;
        if (!sitOverride && w > 0.05 && this.air < 0.5) {
          const sg = sd === 'L' ? s : -s;
          toe = w * (0.42 * Math.max(0, -sg) * Math.max(0, sd === 'L' ? -c : c) - 0.2 * Math.max(0, sg) * (1 - run * 0.5));
        }
        T[i] = -sum * 0.92 + toe + (this.air > 0.3 ? 0.25 * this.air : 0);
      }
    }
    // ---------- damp current pose toward target ----------
    const lam = flipping ? 30 : (sitOverride ? 22 : lerp(15, 26, w)), k = 1 - Math.exp(-lam * dt), C = this.C;
    for (let i = 0; i < NB * 3; i++) C[i] += (T[i] - C[i]) * k;
    for (let b = 0; b < NB; b++) this.bones[b].rotation.set(C[b * 3], C[b * 3 + 1], C[b * 3 + 2]);
    const own = a.emote && FREE_LEGS[a.emote] ? 1 : 0, onFeet = a.grounded && !sitOverride && !flipping && !own;
    this.ik = damp(this.ik, onFeet ? 1 : 0, onFeet ? 16 : 24, dt); if (sitOverride) this.ik = 0;
    if (sitOverride) { this.pv.y = py; this.pv.z = pz; }
    else { this.pv.y = damp(this.pv.y, py, flipping ? 30 : 16, dt); this.pv.z = damp(this.pv.z, pz, 14, dt); }
    this.ground(dt, onFeet, w);
    const g = this.ik * (1 - this.workW * 0.5);
    this.pivot.position.set(this.bx * g, this.pv.y + this.by * this.ik + this.lift * this.ik, this.pv.z);
    if (flipping) this.pivot.rotation.x = prx;
    else { const r0 = this.pivot.rotation.x, rn = ((r0 + PI) % (PI * 2) + PI * 2) % (PI * 2) - PI; this.pivot.rotation.x = damp(rn, sitOverride ? 0 : this.lean, 14, dt); }
    this.pivot.rotation.z = damp(this.pivot.rotation.z, prz, 6, dt);
    if (this.ik > 0.01) this.legs(w, run, spin, idle);
    this.fine(dt, a);
    for (let i = 0; i < this.carried.length; i++) this.carried[i].position.y = 0.32 + i * 0.3 + Math.sin(this.phase * 2) * 0.01 * w;
  }

  // fewer triangles further off: the same bones and paint on a simpler shape
  detail(d) {
    const top = this.lod0, k = this.lod === top ? 1.12 : 1, l = d < 9 * k ? top : d < 26 * k ? Math.min(top, 0) : -1;
    if (l === this.lod || this.skins.length < 2) return; this.lod = l;
    const g = bodyGeo(this.look, BI, l); this.skins[0].geometry = g.a; this.skins[1].geometry = g.s;
  }

  // what each foot stands on: stairs, kerbs and slopes near the camera, else flat
  ground(dt, on, w) {
    const r = this.root, cam = G.camera; if (cam && (this.lodT = (this.lodT || 0) - dt) < 0) { this.lodT = 0.25 + Math.random() * 0.1; r.getWorldPosition(_v); this.detail(Math.hypot(cam.position.x - _v.x, cam.position.y - _v.y - 1, cam.position.z - _v.z) * (cam.fov || 60) / 60); }
    const near = this.near = cam && r.parent === G.scene && Math.abs(cam.position.x - r.position.x) + Math.abs(cam.position.z - r.position.z) < 34 ? 1 : 0;
    let lo = 0;
    if (near && on) {
      const sn = Math.sin(r.rotation.y), cs = Math.cos(r.rotation.y), y = r.position.y;
      for (let i = 0; i < 2; i++) {
        if (!this.fz) this.fz = [0, 0];
        const lx = i ? -0.1 : 0.1, z = this.fz[i], at = (zz) => clamp(groundHeight(r.position.x + cs * lx + sn * zz, y + 0.12, r.position.z - sn * lx + cs * zz, 0.05) - y, -0.42, 0.42);
        const moved = Math.abs(r.position.x - (this.gx || 0)) + Math.abs(r.position.z - (this.gz || 0)) > 0.01 || w > 0.05;
        if (moved || (this.gT[i] -= dt) < 0) { this.gT[i] = 0.4; const h = at(z + 0.1), b = at(z - 0.05); this.gH = this.gH || [0, 0]; this.gS = this.gS || [0, 0]; const st = Math.abs(h - b) > 0.09; this.gH[i] = st ? Math.max(h, b) : (h + b) / 2; this.gS[i] = st ? 0 : Math.atan2(h - b, 0.15); }
        this.gh[i] = damp(this.gh[i], this.gH[i], 20, dt); this.gs[i] = damp(this.gs[i], this.gS[i], 16, dt); lo = Math.min(lo, this.gh[i]);
      }
      this.gx = r.position.x; this.gz = r.position.z;
    } else for (let i = 0; i < 2; i++) { this.gh[i] = damp(this.gh[i], 0, 14, dt); this.gs[i] = damp(this.gs[i], 0, 14, dt); }
    this.lift = damp(this.lift, lo, 12, dt);
  }

  // two bones and a boot from the hip to where the foot should be
  legs(w, run, spin, idle) {
    const st = this.st, half = (this.stride * st) / 2, wk = this.ik;
    if (!this.fz) this.fz = [0, 0];
    _q.copy(this.pivot.quaternion).multiply(this.bones[0].quaternion); _qi.copy(_q).invert();
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1, S = i ? 'R' : 'L', f = (((this.phase / (2 * PI) + (i ? 0.5 : 0)) % 1) + 1) % 1;
      // where the sole is, how high and how it is tipped (toes down is positive)
      let z, y = 0, pt, off = 0;
      if (f < st) {
        const u = f / st; z = half - 2 * half * u;
        const heel = 1 - smooth(clamp(u / lerp(0.2, 0.14, run), 0, 1)), roll = Math.pow(clamp((u - lerp(0.52, 0.42, run)) / lerp(0.48, 0.58, run), 0, 1), 1.6);
        pt = -lerp(0.34, 0.12, run) * heel + lerp(0.78, 0.95, run) * roll;
      } else {
        const u = (f - st) / (1 - st), m = -this.stride * (1 - st) * 0.55, u2 = u * u, u3 = u2 * u; // hermite: leaves and meets the ground at its speed
        z = (2 * u3 - 3 * u2 + 1) * -half + (u3 - 2 * u2 + u) * m + (-2 * u3 + 3 * u2) * half + (u3 - u2) * m;
        const jog = clamp((this.sp - 1.6) / 2.5, 0, 1), up = lerp(0.055 + 0.075 * jog, 0.3, run);
        y = up * Math.pow(Math.sin(PI * Math.pow(u, lerp(0.75, 0.68, run))), 1.25);
        pt = lerp(lerp(0.78, 0.95, run), -lerp(0.34, 0.12, run), smooth(clamp(u * 1.12, 0, 1))) + 0.35 * run * Math.sin(PI * clamp(u * 1.7, 0, 1)); off = Math.sin(PI * u);
      }
      const q = this.shiftS * s, free = Math.max(0, -q); // standing: the leg without weight rests a little forward and out
      const mv = Math.max(w, spin), kz = w;
      z = z * kz + idle * (0.012 + free * 0.055 - (s > 0 ? 0.012 : -0.012)) + 0.02 * w * run; y = y * w + spin * (1 - w) * (f < st ? 0 : Math.sin(PI * (f - st) / (1 - st)) * 0.07); pt = pt * w + idle * free * 0.0;
      const x = s * lerp(lerp(0.103 + free * 0.018, 0.084, w), 0.055, run * w), gs = this.gs[i] * (1 - off * w), gy = this.gh[i];
      this.fz[i] = z;
      const pitch = pt - gs, cp = Math.cos(pitch), sp = Math.sin(pitch);
      // the boot tips over its ball or its heel, whichever touches
      const bz = pt > 0 ? 0.115 : -0.07, az = z + bz + ANKLE * sp - bz * cp, ay = gy + y + ANKLE * cp + bz * sp + (pt > 0 ? 0 : 0);
      _v.set(x, ay, az).sub(this.pivot.position).applyQuaternion(_qi);
      const jx = _v.x - s * 0.095, jy = _v.y + HIPOFF, jz = _v.z, d = clamp(Math.hypot(jx, jy, jz), 0.22, L1 + L2 - 0.0015);
      const kn = PI - Math.acos(clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1)), ey = L1 + L2 * Math.cos(kn), ez = -L2 * Math.sin(kn);
      const rz = Math.asin(clamp(jx / ey, -0.6, 0.6)), rx = Math.atan2(jz, jy) - Math.atan2(ez, -Math.cos(rz) * ey);
      const th = this.bones[BI['thigh' + S]], sh = this.bones[BI['shin' + S]], ft = this.bones[BI['foot' + S]];
      _qa.setFromEuler(_e.set(rx, 0, rz)); th.quaternion.slerp(_qa, wk);
      _qa.setFromEuler(_e.set(kn, 0, 0)); sh.quaternion.slerp(_qa, wk);
      // the sole lies as the ground does, toes turned out a little
      _qb.copy(_q).multiply(th.quaternion).multiply(sh.quaternion).invert(); _qa.setFromEuler(_e.set(pitch, s * lerp(0.17, 0.06, mv), 0, 'YXZ')); _e.order = 'XYZ';
      ft.quaternion.slerp(_qb.multiply(_qa), wk);
    }
  }

  // looking about, a stretch, wiping the brow, a glance at the watch ... u seconds into it
  fidget(kind, w, u) {
    const t = this.t;
    if (kind === 'look') { const y = Math.sin(clamp(u / 3.2, 0, 1) * PI * 2) * 0.85; this.addR('neck', 0.04 * w, y * 0.7 * w, 0); this.addR('chest', 0, y * 0.22 * w, 0); this.exW = clamp(y, -0.3, 0.3); }
    else if (kind === 'stretch') { const k = Math.sin(clamp(u / 3, 0, 1) * PI); this.mix('uArmL', -2.7, 0, 0.42 - 0.2 * k, w); this.mix('uArmR', -2.7, 0, -0.42 + 0.2 * k, w); this.mix('fArmL', -0.75 + 0.5 * k, 0, 0, w); this.mix('fArmR', -0.75 + 0.5 * k, 0, 0, w); this.addR('chest', -0.16 * k * w, 0, 0); this.addR('spine', -0.1 * k * w, 0, 0); this.addR('neck', -0.22 * k * w, 0, 0); this.by += 0.012 * k * w; }
    else if (kind === 'wipe') { this.mix('uArmR', -1.32, 0.35 + 0.14 * Math.sin(u * 4), 0.24, w); this.mix('fArmR', -2.12, 0, 0, w); this.mix('handR', 0, 0, 0.2, w); this.addR('neck', 0.16 * w, -0.1 * w, 0); }
    else if (kind === 'hips') { for (const [S, s] of [['L', 1], ['R', -1]]) { this.mix('uArm' + S, 0.5, 0, s * 0.72, w); this.mix('fArm' + S, -0.95, 0, -s * 1.25, w); this.mix('hand' + S, 0.2, 0, -s * 0.3, w); } this.addR('chest', -0.05 * w, 0, 0); this.addR('neck', -0.03 * w, Math.sin(t * 0.8) * 0.3 * w, 0); }
    else if (kind === 'watch') { this.mix('uArmL', -0.72, -0.2, 0.12, w); this.mix('fArmL', -1.5, 0, -0.75, w); this.mix('neck', 0.42, 0.22, 0, w); this.addR('head', 0.1 * w, 0, 0); this.eyW = 0.18; }
    else if (kind === 'helmet') { const k = Math.sin(u * 7) * 0.05; for (const [S, s] of [['L', 1], ['R', -1]]) { this.mix('uArm' + S, -1.5 + k, -s * 0.12, s * 0.62, w); this.mix('fArm' + S, -1.95, 0, 0, w); } this.addR('neck', 0.12 * w, k * w, k * w); }
    else if (kind === 'shrug') { const k = Math.sin(clamp(u / 1.7, 0, 1) * PI * 2); this.addR('uArmL', 0.18 * k * w, 0, 0.12 * w); this.addR('uArmR', 0.18 * k * w, 0, -0.12 * w); this.addR('neck', 0.1 * w, 0, 0.24 * Math.sin(u * 3.6) * w); this.addR('chest', -0.06 * k * w, 0, 0); }
    else if (kind === 'tap') { this.mix('uArmL', -0.42, -0.35, 0.02, w); this.mix('uArmR', -0.42, 0.35, -0.02, w); this.mix('fArmL', -1.38, 0, -0.95, w); this.mix('fArmR', -1.55, 0, 0.95, w); this.addR('neck', 0.03 * w, 0.28 * Math.sin(u * 1.4) * w, 0.05 * w); }
    else if (kind === 'belt') { this.mix('uArmL', -0.12, -0.1, 0.26, w); this.mix('uArmR', -0.12, 0.1, -0.26, w); this.mix('fArmL', -1.15 + 0.05 * Math.sin(u * 9), 0, -0.6, w); this.mix('fArmR', -1.15 + 0.05 * Math.sin(u * 9), 0, 0.6, w); this.addR('neck', 0.3 * w, 0, 0); this.by += 0.006 * Math.sin(u * 9) * w; }
  }

  // the small things that make somebody look alive: blinking, glancing about, a moving jaw, hands
  // that hang loose, hold a tool or a load, or clench on the run
  fine(dt, a) {
    const B = this.bones, t = this.t;
    if ((this.blinkT -= dt) < -0.16) this.blinkT = Math.random() < 0.15 ? 0.12 : 1.6 + Math.random() * 4;
    const bl = this.blinkT < 0 ? Math.sin(clamp(-this.blinkT / 0.16, 0, 1) * PI) : 0;
    if ((this.lookT -= dt) < 0) { this.lookT = 0.5 + Math.random() * 2.6; const c = Math.random() < 0.4; this.exW = c ? 0 : (Math.random() - 0.5) * 0.62; this.eyW = c ? 0 : (Math.random() - 0.6) * 0.2; }
    this.ex = damp(this.ex, this.exW, 30, dt); this.ey = damp(this.ey, this.eyW, 30, dt);
    for (const S of ['L', 'R']) { B[BI['eye' + S]].rotation.set(this.ey, this.ex, 0); B[BI['lid' + S]].rotation.x = lerp(-0.42 + this.ey * 0.7, 0.42, Math.max(bl, a.asleep ? 1 : 0)); }
    this.talk = damp(this.talk, a.chat || a.talk ? 1 : 0, 8, dt);
    const effort = Math.max(this.air * 0.35, clamp((a.run || 0) - 0.4, 0, 1) * clamp((a.speed || 0) / 6, 0, 1) * 0.3);
    B[BI.jaw].rotation.x = this.talk * (0.05 + 0.075 * Math.abs(Math.sin(t * 9.1) * Math.sin(t * 5.3 + 1))) + effort * (0.07 + 0.03 * Math.sin(t * 8));
    const run = clamp(a.run || 0, 0, 1) * clamp((a.speed || 0) / 3, 0, 1), hold = this.toolName && this.toolName !== 'phone';
    for (const S of ['L', 'R']) {
      const s = S === 'L' ? 1 : -1; let g = 0.3 + 0.05 * Math.sin(t * 0.9 + s) + run * 0.85;
      if (this.fid && (this.fid === 'stretch' || this.fid === 'wipe')) g = 0.12; if (this.carryW > 0.3) g = 0.55; if (S === 'R' && hold) g = 1.25; if (a.drive) g = 1.2; if (this.air > 0.5) g = 0.15;
      if (this.emoteW > 0.4 && (this.lastEmote === 'wave' || this.lastEmote === 'glide' || this.lastEmote === 'cheer')) g = this.lastEmote === 'wave' ? 0.02 : 1.1;
      const k = 'g' + S, c = (this[k] = damp(this[k] ?? g, g, 9, dt));
      B[BI['fing' + S]].rotation.z = -s * c * 0.95; B[BI['tip' + S]].rotation.z = -s * c * 1.15; B[BI['thumb' + S]].rotation.set(-0.12 * c, 0, -s * c * 0.45);
    }
  }

  // bend both legs keeping the feet planted; depth in metres
  crouch(depth, w) {
    const d = clamp(depth, 0, 0.6);
    const a = Math.acos(clamp(1 - d / (L1 + L2), -1, 1));
    for (const sd of ['L', 'R']) { this.mix('thigh' + sd, -a, 0, sd === 'L' ? 0.05 : -0.05, w); this.mix('shin' + sd, 2 * a, 0, 0, w); }
    this.cpy = PIVOT_Y - d * w;
  }

  workPose(kind, w, py) {
    const t = this.t;
    switch (kind) {
      case 'valve': {
        const r = t * 2.2;
        this.mix('uArmL', -1.35 + 0.2 * Math.sin(r), 0, 0.25 + 0.2 * Math.cos(r), w);
        this.mix('uArmR', -1.35 - 0.2 * Math.sin(r), 0, -0.25 + 0.2 * Math.cos(r), w);
        this.mix('fArmL', -0.55, 0, 0, w); this.mix('fArmR', -0.55, 0, 0, w);
        this.mix('spine', 0.18, 0.12 * Math.sin(r), 0, w);
        this.mix('neck', 0.1, 0, 0, w);
        break;
      }
      case 'hammer': {
        const ph = (t * 1.8) % 1, sw = ph < 0.7 ? smooth(ph / 0.7) : 1 - smooth((ph - 0.7) / 0.3);
        this.mix('uArmR', -0.9 - sw * 1.6, 0, -0.15, w);
        this.mix('fArmR', -0.4 - sw * 0.9, 0, 0, w);
        this.mix('uArmL', -0.9, 0, 0.15, w); this.mix('fArmL', -0.9, 0, 0, w);
        this.mix('spine', 0.3 - sw * 0.15, -0.15, 0, w);
        this.crouch(0.12, w); py = lerp(py, this.cpy, w);
        break;
      }
      case 'panel': case 'type': {
        this.mix('uArmL', -1.05, 0, 0.12, w); this.mix('uArmR', -1.05 + 0.12 * Math.sin(t * 9), 0, -0.12, w);
        this.mix('fArmL', -0.75 + 0.1 * Math.sin(t * 7), 0, 0, w); this.mix('fArmR', -0.75, 0, 0, w);
        this.mix('spine', 0.1, 0, 0, w); this.mix('neck', 0.15 + 0.05 * Math.sin(t * 1.3), 0.15 * Math.sin(t * 0.8), 0, w);
        break;
      }
      case 'inspect': {
        this.mix('uArmL', -0.75, 0.2, 0.1, w); this.mix('fArmL', -1.35, 0, 0, w);
        this.mix('uArmR', -0.7, -0.2, -0.05, w); this.mix('fArmR', -1.2 + 0.08 * Math.sin(t * 11), 0, 0, w);
        this.mix('neck', 0.35 + 0.15 * Math.sin(t * 0.9), 0.25 * Math.sin(t * 0.6), 0, w);
        break;
      }
      case 'spray': {
        const sw = Math.sin(t * 2.4) * 0.45;
        this.mix('uArmL', -1.0, 0, 0.2, w); this.mix('uArmR', -0.9, 0, -0.18, w);
        this.mix('fArmL', -0.7, 0, 0, w); this.mix('fArmR', -0.6, 0, 0, w);
        this.mix('chest', 0.1, sw, 0, w); this.mix('spine', 0.12, sw * 0.5, 0, w);
        this.crouch(0.1, w); py = lerp(py, this.cpy, w);
        break;
      }
      case 'clean': {
        const r = t * 7;
        this.mix('uArmR', -1.2 + 0.25 * Math.sin(r), 0, -0.3 + 0.25 * Math.cos(r), w);
        this.mix('fArmR', -0.55, 0, 0, w);
        this.mix('uArmL', -0.5, 0, 0.2, w); this.mix('fArmL', -0.6, 0, 0, w);
        this.mix('spine', 0.35, 0.1 * Math.sin(r), 0, w);
        this.crouch(0.08, w); py = lerp(py, this.cpy, w);
        break;
      }
      case 'drill': case 'wrench': {
        const r = t * (kind === 'drill' ? 2 : 6);
        this.mix('uArmR', -1.25, 0, -0.18 + 0.22 * Math.sin(r), w);
        this.mix('fArmR', -0.6 + 0.15 * Math.cos(r), 0, 0, w);
        this.mix('uArmL', -1.1, 0, 0.2, w); this.mix('fArmL', -0.85, 0, 0, w);
        this.mix('spine', 0.22, 0, 0, w); this.mix('neck', 0.12, 0, 0, w);
        break;
      }
      case 'phone': {
        // surveying with a phone: look at the map, look up at the street, hold it out to take a point
        const ph = (t * 0.32) % 1, up = smooth(clamp((ph - 0.55) / 0.1, 0, 1)) * (1 - smooth(clamp((ph - 0.85) / 0.1, 0, 1)));
        this.mix('uArmR', -0.5 - 0.7 * up, 0.1, -0.12, w); this.mix('fArmR', -1.45 + 0.6 * up, 0.2, 0, w);
        this.mix('uArmL', -0.55, -0.15, 0.1, w); this.mix('fArmL', -1.35 + 0.12 * Math.sin(t * 8) * (1 - up), -0.3, 0, w);
        this.mix('neck', 0.5 - 0.55 * up, 0.35 * Math.sin(t * 0.5) * up, 0, w);
        this.mix('spine', 0.06, 0.2 * Math.sin(t * 0.4), 0, w);
        break;
      }
      case 'sample': case 'crouch': case 'weld': {
        this.crouch(0.5, w); py = lerp(py, this.cpy, w);
        const r = t * (kind === 'weld' ? 1.5 : 4);
        this.mix('spine', 0.5, 0, 0, w); this.mix('chest', 0.2, 0, 0, w);
        this.mix('uArmR', -1.1 + 0.15 * Math.sin(r), 0, -0.2, w); this.mix('fArmR', -0.4, 0, 0, w);
        this.mix('uArmL', -0.9, 0, 0.25, w); this.mix('fArmL', -0.7, 0, 0, w);
        this.mix('neck', 0.25, 0, 0, w);
        break;
      }
    }
    return py;
  }

  emotePose(kind, w, py, et) {
    const t = this.t;
    if (kind === 'wave') {
      this.mix('uArmR', -0.2, 0, -2.6, w);
      this.mix('fArmR', 0, 0, -0.5 + 0.5 * Math.sin(t * 9), w);
      this.mix('neck', -0.05, 0, 0.1, w);
      this.mix('hips', 0, 0, 0.04, w);
    } else if (kind === 'dance') {
      const b = t * 7.5, s = Math.sin(b), c = Math.cos(b * 0.5);
      this.mix('hips', 0, 0.35 * c, 0.12 * s, w);
      this.mix('spine', 0.05, -0.2 * c, -0.1 * s, w);
      this.mix('uArmL', -1.2 + 0.9 * s, 0, 0.9 + 0.5 * c, w); this.mix('uArmR', -1.2 - 0.9 * s, 0, -0.9 + 0.5 * c, w);
      this.mix('fArmL', -1.2, 0, 0, w); this.mix('fArmR', -1.2, 0, 0, w);
      this.mix('neck', 0.1 * s, 0.3 * c, 0, w);
      this.crouch(0.07 + 0.07 * Math.abs(s), w); py = lerp(py, this.cpy, w);
    } else if (kind === 'cheer') {
      const j = Math.abs(Math.sin(t * 6));
      this.mix('uArmL', -2.9, 0, 0.35, w); this.mix('uArmR', -2.9, 0, -0.35, w);
      this.mix('fArmL', -0.3 * j, 0, 0, w); this.mix('fArmR', -0.3 * j, 0, 0, w);
      this.mix('neck', -0.25, 0, 0, w);
      py += 0.04 * j * w;
    } else if (kind === 'hang') {
      // hanging from a trolley or a rope: both hands up on the grip, legs swinging a little
      const sw = Math.sin(t * 2.2) * 0.18;
      this.mix('uArmL', -2.95, 0, 0.12, w); this.mix('uArmR', -2.95, 0, -0.12, w);
      this.mix('fArmL', -0.25, 0, 0, w); this.mix('fArmR', -0.25, 0, 0, w);
      this.mix('thighL', -0.3 + sw, 0, 0, w); this.mix('thighR', -0.12 - sw, 0, 0, w);
      this.mix('shinL', 0.5, 0, 0, w); this.mix('shinR', 0.35, 0, 0, w);
      this.mix('neck', -0.2, 0, 0, w);
    } else if (kind === 'glide') {
      // under a glider: arms up and out to the bar, body leaning forward, legs trailing
      const fl = Math.sin(t * 3) * 0.05;
      this.mix('spine', 0.35, 0, 0, w); this.mix('chest', 0.1, 0, 0, w);
      this.mix('uArmL', -2.3, 0, 0.75 + fl, w); this.mix('uArmR', -2.3, 0, -0.75 - fl, w);
      this.mix('fArmL', -0.2, 0, 0, w); this.mix('fArmR', -0.2, 0, 0, w);
      this.mix('thighL', 0.32, 0, 0, w); this.mix('thighR', 0.22, 0, 0, w);
      this.mix('shinL', 0.4, 0, 0, w); this.mix('shinR', 0.3, 0, 0, w);
      this.mix('neck', -0.45, 0, 0, w);
    } else if (kind === 'surf') {
      // on the hoverboard: sideways stance, knees bent, arms out for balance
      const b = Math.sin(t * 2.6) * 0.06;
      this.mix('hips', 0, 0.9, 0, w); this.mix('spine', 0.12, -0.7, 0, w); this.mix('neck', 0, -0.25, 0, w);
      this.mix('uArmL', -0.3, 0, 1.25 + b, w); this.mix('uArmR', -0.3, 0, -1.25 + b, w);
      this.mix('fArmL', -0.35, 0, 0, w); this.mix('fArmR', -0.35, 0, 0, w);
      this.crouch(0.16, w); py = lerp(py, this.cpy, w);
    } else if (kind === 'spin') {
      // an air spin: arms thrown wide, knees tucked
      this.mix('uArmL', -0.2, 0, 1.45, w); this.mix('uArmR', -0.2, 0, -1.45, w);
      this.mix('fArmL', -0.2, 0, 0, w); this.mix('fArmR', -0.2, 0, 0, w);
      this.mix('thighL', -0.75, 0, 0.08, w); this.mix('thighR', -0.6, 0, -0.08, w);
      this.mix('shinL', 1.2, 0, 0, w); this.mix('shinR', 1.0, 0, 0, w);
      this.mix('spine', 0.1, 0, 0, w); this.mix('neck', -0.15, 0, 0, w);
    } else if (kind === 'slide') {
      // a power slide: leaning back, the front leg out straight, one hand down
      this.crouch(0.5, w); py = lerp(py, this.cpy, w);
      this.mix('hips', -0.55, 0.25, 0, w); this.mix('spine', -0.15, -0.2, 0, w); this.mix('neck', 0.45, 0.15, 0, w);
      this.mix('thighL', -1.25, 0, 0.05, w); this.mix('shinL', 0.15, 0, 0, w);
      this.mix('thighR', -0.35, 0, -0.1, w); this.mix('shinR', 1.65, 0, 0, w);
      this.mix('uArmL', 0.5, 0, 0.55, w); this.mix('fArmL', -0.2, 0, 0, w);
      this.mix('uArmR', -1.3, 0, -0.45, w); this.mix('fArmR', -0.6, 0, 0, w);
    } else if (kind === 'dash') {
      // a dash: flat out forward like a superhero, arms swept back
      this.mix('spine', 0.75, 0, 0, w); this.mix('chest', 0.2, 0, 0, w); this.mix('neck', -0.6, 0, 0, w);
      this.mix('uArmL', 1.0, 0, 0.35, w); this.mix('uArmR', 1.0, 0, -0.35, w);
      this.mix('fArmL', -0.1, 0, 0, w); this.mix('fArmR', -0.1, 0, 0, w);
      this.mix('thighL', 0.5, 0, 0, w); this.mix('thighR', 0.25, 0, 0, w);
      this.mix('shinL', 0.6, 0, 0, w); this.mix('shinR', 0.5, 0, 0, w);
    } else if (kind === 'kick') {
      // a football kick: the right leg swung through, arms out for balance
      this.mix('thighR', -1.35, 0, -0.05, w); this.mix('shinR', 0.15, 0, 0, w);
      this.mix('thighL', 0.15, 0, 0.05, w); this.mix('shinL', 0.35, 0, 0, w);
      this.mix('spine', -0.2, 0.25, 0, w);
      this.mix('uArmL', -0.4, 0, 1.0, w); this.mix('uArmR', 0.3, 0, -0.7, w);
    } else if (kind === 'flail') {
      // caught by a whirlwind or a beam: arms and legs going everywhere
      const a = Math.sin(t * 11), b = Math.cos(t * 9);
      this.mix('uArmL', -2.2 + a, 0, 0.9 + b * 0.4, w); this.mix('uArmR', -2.2 - a, 0, -0.9 + b * 0.4, w);
      this.mix('fArmL', -0.6, 0, 0, w); this.mix('fArmR', -0.6, 0, 0, w);
      this.mix('thighL', -0.6 + a * 0.5, 0, 0.2, w); this.mix('thighR', -0.6 - a * 0.5, 0, -0.2, w);
      this.mix('shinL', 0.8, 0, 0, w); this.mix('shinR', 0.8, 0, 0, w);
      this.mix('neck', 0.2 * b, 0.3 * a, 0, w);
    }
    return py;
  }

  dispose() {
    dropMats(this.mats); this.mats = null;
    if (this.skeleton) { this.skeleton.dispose(); this.skeleton = null; }
    if (this.root.parent) this.root.parent.remove(this.root);
  }
}

export function randomLook(rnd = Math.random) {
  const helmets = ['#ffc21a', '#f4f4f0', '#ff7a00', '#2f7fd0', '#d8262a', '#3aa655'];
  const vests = ['#ff7a00', '#d8ff1a', '#ffd21a', '#ff5a1f', '#b8f000'];
  const skins = ['#f1c7a0', '#d9a77c', '#c08a5e', '#9a6a45', '#7a4f33'];
  const shirts = ['#2f4a6d', '#3a3f47', '#5a6e3a', '#6d2f2f', '#2d5f73', '#4a4a6d', '#1f3550'];
  const pants = ['#2c3440', '#1f2a38', '#3c3a33', '#24303d', '#4a4436'];
  const hair = ['#1a120c', '#2a1d14', '#4a3020', '#6b4a2a', '#8a8a8a'];
  const female = rnd() < 0.25;
  const p = (a) => a[Math.floor(rnd() * a.length)];
  return { helmet: p(helmets), vest: p(vests), skin: p(skins), shirt: p(shirts), pants: p(pants), hair: p(hair), female, beard: !female && rnd() < 0.4, glasses: rnd() < 0.6, gloves: rnd() < 0.5 ? '#e6c15a' : '#3a3d42', boots: rnd() < 0.5 ? '#3b2a1f' : '#1d1d1f' };
}
