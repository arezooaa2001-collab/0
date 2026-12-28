// People: a skinned body, a motion library shared by everybody, blending between motions by speed
// and state, and two-bone reaching so hands hold handlebars, weapons and ladder rungs.
import * as THREE from '../vendor/three.js';
import { loadPack, loadHumanClips } from '../core/pack.js';
import { clamp, damp, lerp, smooth, sat } from '../core/util.js';

const V = THREE.Vector3, Q = THREE.Quaternion;
// f: moves with the lighter set of idle and dance clips
export const PEOPLE = [{ id: 'h1' }, { id: 'h2', f: 1 }, { id: 'h3' }, { id: 'h4', f: 1 }, { id: 'h5' }, { id: 'h6', f: 1 }, { id: 'h7' }, { id: 'h8', f: 1 }, { id: 'h9' }, { id: 'h10' }, { id: 'h11' }, { id: 'h12' }];
const libs = new Map();
export async function loadPerson(id, base) { if (!libs.has(id)) libs.set(id, (async () => { const pack = await loadPack(id, base, THREE), j = pack.d.joints.find(q => q.n === 'pelvis'); return { pack, clips: await loadHumanClips(THREE, base, j.t[1]), hip: j.t[1] }; })().catch(e => { libs.delete(id); throw e; })); return libs.get(id); }

const _a = new V(), _b = new V(), _c = new V(), _u = new V(), _v = new V(), _x = new V(), _q = new Q(), _p = new Q(), _i = new Q();
const spin = (bone, q) => { bone.parent.getWorldQuaternion(_p); _i.copy(_p).invert(); bone.quaternion.premultiply(_i.multiply(q).multiply(_p)); bone.updateMatrixWorld(true); };
// turn upper bone A and lower bone B so that C ends at t; pole: world direction the joint bends towards
export function reach(A, B, C, t, pole, w = 1) {
  if (w <= .001) return; if (w > .995) w = 1; const a0 = w < 1 ? A.quaternion.clone() : null, b0 = w < 1 ? B.quaternion.clone() : null;
  A.getWorldPosition(_a); B.getWorldPosition(_b); C.getWorldPosition(_c); const la = _a.distanceTo(_b), lb = _b.distanceTo(_c), d = clamp(_a.distanceTo(t), Math.abs(la - lb) + .01, (la + lb) * .998);
  _u.subVectors(_a, _b).normalize(); _v.subVectors(_c, _b).normalize(); const cur = Math.acos(clamp(_u.dot(_v), -1, 1)), want = Math.acos(clamp((la * la + lb * lb - d * d) / (2 * la * lb), -1, 1)); _x.crossVectors(_u, _v); if (_x.lengthSq() < 1e-6) _x.crossVectors(_u, pole); _x.normalize(); spin(B, _q.setFromAxisAngle(_x, want - cur));
  C.getWorldPosition(_c); _u.subVectors(_c, _a).normalize(); _v.subVectors(t, _a).normalize(); spin(A, _q.setFromUnitVectors(_u, _v));
  // swing the joint towards the pole around the shoulder–target line
  B.getWorldPosition(_b); _u.subVectors(_b, _a); _u.addScaledVector(_v, -_u.dot(_v)); _x.copy(pole).addScaledVector(_v, -pole.dot(_v)); if (_u.lengthSq() > 1e-6 && _x.lengthSq() > 1e-6) { _u.normalize(); _x.normalize(); spin(A, _q.setFromUnitVectors(_u, _x)); }
  if (a0) { A.quaternion.copy(a0.slerp(A.quaternion, w)); B.quaternion.copy(b0.slerp(B.quaternion, w)); A.updateMatrixWorld(true); }
}

// a small energy pistol, one geometry for everybody
let gunGeo = null, gunMat = null, gunGlow = null;
function gun() {
  if (!gunGeo) { const S = (pts, w) => { const s = new THREE.Shape(pts.map(p => new THREE.Vector2(...p))); const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: true, bevelSize: .006, bevelThickness: .006, bevelSegments: 2, steps: 1 }); g.translate(0, 0, -w / 2); g.rotateY(-Math.PI / 2); return g; }; gunGeo = [S([[-.05, .02], [.24, .03], [.27, .055], [.27, .085], [.20, .10], [.02, .105], [-.07, .085]], .036), S([[-.05, .03], [-.075, -.09], [-.025, -.105], [.015, .02]], .03), S([[.06, .012], [.22, .018], [.21, .036], [.06, .034]], .044)]; gunMat = new THREE.MeshStandardMaterial({ color: 0x32383c, roughness: .38, metalness: .85 }); gunGlow = new THREE.MeshStandardMaterial({ color: 0x0a2a2a, emissive: 0x30e8d8, emissiveIntensity: 2.4, roughness: .4 }); }
  const g = new THREE.Group(); g.scale.setScalar(.8); gunGeo.forEach((q, i) => { const m = new THREE.Mesh(q, i === 2 ? gunGlow : gunMat); m.castShadow = i < 2; g.add(m); }); return g;
}

const LOOP = { idle: 1, idleF: 1, walk: 1, run: 1, sprint: 1, back: 1, strafeL: 1, strafeR: 1, crouchWalk: 1, crouch: 1, climb: 1, swim: 1, tread: 1, cheer: 1, dance: 1, danceF: 1, laugh: 1, sit: 1 };
export const EMOTES = ['wave', 'dance', 'cheer', 'laugh', 'look'];
export class Avatar {
  static async make(id, base, o = {}) { const l = await loadPerson(id, base); return new Avatar(l, { female: PEOPLE.find(p => p.id === id)?.f, id, ...o }); }
  constructor(lib, o = {}) {
    this.o = o; this.id = o.id; const I = this.inst = lib.pack.instantiate({ cloneMaterials: true }); this.root = new THREE.Group(); this.tilt = new THREE.Group(); this.root.add(this.tilt); this.tilt.add(I.root); this.b = I.bone; this.hip = lib.hip; this.root.rotation.order = 'YXZ';
    for (const m of I.meshes) { m.material.defines = { ...m.material.defines, NO_SURF: 1 }; m.material.userData.key = 'human'; if (m.material.roughness > .8) m.material.roughness = .8; }
    this.mx = new THREE.AnimationMixer(I.root); this.act = {}; for (const k in lib.clips) { const a = this.act[k] = this.mx.clipAction(lib.clips[k]); a.setLoop(LOOP[k] ? THREE.LoopRepeat : THREE.LoopOnce, Infinity); a.clampWhenFinished = true; a.enabled = false; a.setEffectiveWeight(0); a.w = 0; }
    this.state = 'move'; this.sp = 0; this.vx = 0; this.vz = 0; this.up = 0; this.aim = null; this.aw = 0; this.phase = Math.random(); this.scale = 1; this.idle = o.female ? 'idleF' : 'idle'; this.lt = 0; this.acc = Math.random() * .1; this.ik = {}; this.skip = 0; const k = this.act[this.idle]; k.time = Math.random() * 7; this.want = {}; this.play(this.idle, 1, 1); this.lod = 0;
  }
  // ask for weight w of clip k this frame; s: time scale
  play(k, w = 1, s = 1) { const a = this.act[k]; if (!a) return; this.want[k] = w; a.ts = s; }
  once(k) { const a = this.act[k]; if (a) { a.reset().play(); a.w = Math.max(a.w, .02); } }
  emote(k) { if (this.o.female && k === 'dance') k = 'danceF'; if (!this.act[k]) return; this.em = k; this.emT = { wave: 2.6, look: 4.4, cheer: 4.2, laugh: 4.2, dance: 8, danceF: 8 }[k] ?? 3; this.once(k); }
  hold(on) { if (on && !this.gun) { this.gun = gun(); this.gun.position.set(.02, -.03, 0); this.b.handR.add(this.gun); } if (this.gun) this.gun.visible = !!on; }
  // aim: world direction or null
  tint(c, a = 1) { for (const m of this.inst.meshes) { const q = m.material; q.c0 ??= q.color.clone(); if (c == null) q.color.copy(q.c0); else q.color.copy(q.c0).lerp(_col.set(c), a); } }
  glow(c, k = 0) { for (const m of this.inst.meshes) { const q = m.material; q.emissive.set(c ?? 0); q.emissiveIntensity = k; } }
  fade(a) { for (const m of this.inst.meshes) { const q = m.material, t = a < .99; if (q.transparent !== t) { q.transparent = t; q.needsUpdate = true; } q.opacity = a; m.castShadow = a > .4; } if (this.gun) this.gun.visible = a > .4 && !!this.aw; }
  // st: move | air | climb | swim | sit | stand | crouch | down | fly
  update(dt, st, s = {}) {
    this.want = {}; const sp = this.sp = damp(this.sp, s.speed ?? 0, 12, dt), prev = this.state; this.state = st;
    if (this.em && ((this.emT -= dt) <= 0 || sp > .8 || st !== 'move')) this.em = null;
    if (st === 'move') {
      const vz = this.vz = damp(this.vz, s.vz ?? sp, 12, dt), vx = this.vx = damp(this.vx, s.vx ?? 0, 12, dt), mv = smooth(.12, .7, sp);
      if (this.em) this.play(this.em, 1); else {
        this.play(this.idle, 1 - mv); if (mv > .001) { const side = clamp(Math.abs(vx) / Math.max(sp, .1)), back = vz < -.3 ? 1 : 0, f = mv * (1 - side * .8) * (1 - back), wk = 1 - smooth(1.3, 2.6, sp), sr = smooth(5.6, 7.4, sp), ph = (k, cs) => clamp(sp / this.scale / cs, .4, 2.3); this.play('walk', f * wk, ph('walk', .95)); this.play('run', f * (1 - wk) * (1 - sr), ph('run', 3.45)); this.play('sprint', f * sr, ph('sprint', 4.17)); if (back) this.play('back', mv * (1 - side * .8), ph('back', .85)); if (side > .01) this.play(vx > 0 ? 'strafeL' : 'strafeR', mv * side * .8, ph('s', .7)); }
      }
      if (this.lt > 0) { this.lt -= dt; this.play('land', .75 * (1 - mv * .7), 1.3); }
    } else if (st === 'air') { if (prev !== 'air') this.once(s.up > 0 ? 'jump' : 'fall'); const f = smooth(2, -2, s.up ?? 0); this.play('jump', 1 - f, 1.2); this.play('fall', f, 1); }
    else if (st === 'climb') { const v = s.up ?? 0; this.play('climb', 1, clamp(v / .9, -2.6, 2.6)); }
    else if (st === 'swim') { const m = smooth(.3, 1.6, sp); this.play('swim', m, clamp(sp / 2.2, .6, 1.7)); this.play('tread', 1 - m); }
    else if (st === 'sit') this.play('sit', 1); else if (st === 'crouch') { const m = smooth(.1, .5, sp); this.play('crouch', 1 - m); this.play('crouchWalk', m, clamp(sp / .8, .5, 2)); }
    else if (st === 'stand') { this.play('crouch', .45); this.play(this.idle, .55); } else if (st === 'fly') { this.play('fall', .5); this.play(this.idle, .5); }
    else if (st === 'down') { if (prev !== 'down') this.once('down'); this.play('down', 1, 1); }
    // far away people move in larger steps
    this.acc += dt; const step = [0, .033, .066, .12][this.lod]; if (this.acc < step) return false; const q = this.acc; this.acc = 0; let sum = 0; for (const k in this.act) { const a = this.act[k], w = this.want[k] ?? 0; a.w = Math.abs(a.w - w) < .004 ? w : damp(a.w, w, k === 'down' || k === 'sit' ? 16 : 11, q); sum += a.w; }
    // walking, running and sprinting keep their feet in the same phase
    const lead = this.act.sprint.w > .3 ? this.act.sprint : this.act.run.w > .3 ? this.act.run : this.act.walk; for (const k in this.act) { const a = this.act[k], on = a.w > .002; if (on !== a.enabled || (on && !a.isRunning() && LOOP[k])) { a.enabled = on; if (on) { a.paused = false; if (LOOP[k]) a.play(); else if (!a.isRunning() && a.time === 0) a.play(); if ((k === 'walk' || k === 'run' || k === 'sprint') && lead !== a && lead.enabled) a.time = lead.time / lead.getClip().duration * a.getClip().duration; } } if (on) { a.setEffectiveWeight(a.w / sum); a.setEffectiveTimeScale(a.ts ?? 1); } } this.mx.update(q);
    return true;
  }
  // after the root is placed: aiming, looking and holding
  post(dt, o = {}) {
    if (this.lod > 1) return; const b = this.b; this.aw = damp(this.aw, o.aim ? 1 : 0, 14, dt); const ik = o.grip || o.feet; if (this.aw < .01 && !ik && !o.look) return; this.root.updateMatrixWorld(true);
    if (o.aim) (this.ad ??= new V()).copy(o.aim); if (this.aw > .01 && this.ad) { const d = this.ad, p = Math.asin(clamp(d.y, -1, 1)); _x.set(d.z, 0, -d.x).normalize(); for (const k of ['spine1', 'spine2']) spin(b[k], _q.setFromAxisAngle(_x, -p * .32 * this.aw)); b.armR.getWorldPosition(_t1); _t1.addScaledVector(d, .50 * this.scale).addScaledVector(_x, .06 * this.scale); _t1.y -= .03; if (o.kick) _t1.addScaledVector(d, -.07 * o.kick); const rt = (this.rt ??= new V()).copy(_x); _t2.set(0, -1, 0).addScaledVector(rt, -.5); reach(b.armR, b.foreR, b.handR, _t1, _t2, this.aw); if (!o.one) { _t1.addScaledVector(rt, .04).addScaledVector(d, .03); _t1.y -= .05; _t2.set(0, -1, 0).addScaledVector(rt, .6); reach(b.armL, b.foreL, b.handL, _t1, _t2, this.aw * .9); }
      if (this.gun) { this.gun.getWorldPosition(_t1); this.gun.parent.getWorldQuaternion(_p); _m.lookAt(_o, _t2.copy(d).negate(), _up); this.gun.quaternion.copy(_i.copy(_p).invert()).multiply(_q.setFromRotationMatrix(_m)); this.gun.updateMatrixWorld(true); } }
    if (o.look) { b.head.getWorldQuaternion(_p); }
    if (o.grip) { const [l, r] = o.grip, k = o.gw ?? 1; _t2.copy(o.right).multiplyScalar(-.8); _t2.y -= .7; if (l) reach(b.armL, b.foreL, b.handL, l, _t2.set(o.right.x * -.8, -.7, o.right.z * -.8), k); if (r) reach(b.armR, b.foreR, b.handR, r, _t2.set(o.right.x * .8, -.7, o.right.z * .8), k); }
    if (o.feet) { const [l, r] = o.feet; const f = o.fwd; if (l) reach(b.thighL, b.calfL, b.footL, l, _t2.set(f.x - o.right.x * .35, .6, f.z - o.right.z * .35), 1); if (r) reach(b.thighR, b.calfR, b.footR, r, _t2.set(f.x + o.right.x * .35, .6, f.z + o.right.z * .35), 1); }
  }
  muzzle(out) { if (this.gun) { this.gun.updateWorldMatrix(true, false); return out.set(0, .07, .28).applyMatrix4(this.gun.matrixWorld); } return this.b.handR.getWorldPosition(out); }
  headPos(out) { return out.copy(this.root.position).setY(this.root.position.y + (this.hip * 2.02) * this.scale); }
  setScale(s) { this.scale = s; this.root.scale.setScalar(s); }
  dispose() { this.mx.stopAllAction(); for (const m of this.inst.meshes) m.material.dispose(); this.inst.skeleton.dispose(); this.root.removeFromParent(); }
}
const _t1 = new V(), _t2 = new V(), _o = new V(), _up = new V(0, 1, 0), _m = new THREE.Matrix4(), _col = new THREE.Color();
