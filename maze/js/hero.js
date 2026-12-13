// hero.js — the explorer: jointed body, two-bone IK for arms and legs, gait, actions (read paper, pick up gun)
'use strict';

const DOWN = new V3(0, -1, 0);
const _a = new V3(), _b = new V3(), _c = new V3(), _d = new V3(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const seg = (t, a, b) => easeIO((t - a) / (b - a));

function buildGun() {
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: '#e9eef2', roughness: 0.35 }), dark = new THREE.MeshStandardMaterial({ color: '#2c3338', roughness: 0.4, metalness: 0.5 });
  const teal = new THREE.MeshStandardMaterial({ color: '#2fb5a8', roughness: 0.4 }), glow = new THREE.MeshStandardMaterial({ color: '#bffcff', emissive: '#4ff0ff', emissiveIntensity: 1.6 });
  const box = (w, h, d, m, x, y, z, rx) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); if (rx) o.rotation.x = rx; g.add(o); return o; };
  const cyl = (r, l, m, x, y, z) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 14), m); o.rotation.x = Math.PI / 2; o.position.set(x, y, z); g.add(o); return o; };
  box(0.09, 0.11, 0.34, white, 0, 0.075, 0.08); box(0.072, 0.04, 0.26, teal, 0, 0.145, 0.06);
  box(0.096, 0.035, 0.13, glow, 0, 0.05, 0.12); box(0.06, 0.14, 0.07, dark, 0, -0.04, -0.01, 0.28);
  box(0.07, 0.09, 0.13, white, 0, 0.065, -0.15); box(0.046, 0.08, 0.05, dark, 0, -0.005, 0.2, -0.15);
  cyl(0.03, 0.18, dark, 0, 0.08, 0.32); const m = cyl(0.044, 0.045, teal, 0, 0.08, 0.41); m.material = glow;
  cyl(0.026, 0.11, dark, 0, 0.19, 0.05); cyl(0.02, 0.005, glow, 0, 0.19, 0.106);
  g.userData = { muzzle: new V3(0, 0.08, 0.44), fore: new V3(0, -0.01, 0.2), mats: { white, dark, teal, glow } };
  return g;
}

class Hero {
  constructor() {
    const M = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.75 }, o || {}));
    const mat = this.mat = { skin: M('#e0ae88', { roughness: 0.6 }), hair: M('#2c1a10', { roughness: 0.85 }), jacket: M('#2b7470'), jacketD: M('#1d4f4c'), shirt: M('#e3d6bc'), pants: M('#3a3448'),
      boots: M('#3a271b', { roughness: 0.6 }), belt: M('#2a1c12'), gold: M('#e3b84a', { metalness: 0.8, roughness: 0.3 }), pack: M('#6a4226'), roll: M('#5b4a32'), glove: M('#3e2a1d'), eye: M('#1a1410', { roughness: 0.2 }) };
    const J = (p, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); p.add(g); return g; };
    const cap = (p, r, len, m, x, y, z, sx, sy, sz) => { const o = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 6, 14), m); o.position.set(x, y, z); if (sx) o.scale.set(sx, sy, sz); p.add(o); return o; };
    const sph = (p, r, m, x, y, z, sx, sy, sz, ws, hs) => { const o = new THREE.Mesh(new THREE.SphereGeometry(r, ws || 16, hs || 12), m); o.position.set(x, y, z); if (sx) o.scale.set(sx, sy, sz); p.add(o); return o; };
    const box = (p, w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); p.add(o); return o; };
    const root = this.root = new THREE.Group();
    const hips = J(root, 0, 0.92, 0);
    const pel = cap(hips, 0.13, 0.12, mat.pants, 0, 0, 0, 1, 1, 0.78); pel.rotation.z = Math.PI / 2;
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.168, 0.06, 18), mat.belt); belt.scale.z = 0.78; belt.position.y = 0.07; hips.add(belt);
    box(hips, 0.06, 0.045, 0.02, mat.gold, 0, 0.07, 0.132); box(hips, 0.09, 0.1, 0.06, mat.pack, 0.15, 0.0, 0.04);
    const spine = J(hips, 0, 0.09, 0); cap(spine, 0.14, 0.1, mat.shirt, 0, 0.05, 0, 1.05, 1, 0.78);
    const chest = J(spine, 0, 0.2, 0);
    cap(chest, 0.162, 0.16, mat.jacket, 0, 0.1, 0, 1.22, 1, 0.8);
    box(chest, 0.05, 0.3, 0.02, mat.shirt, 0, 0.08, 0.128);
    const col = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.03, 8, 18), mat.jacketD); col.rotation.x = Math.PI / 2; col.position.y = 0.24; chest.add(col);
    box(chest, 0.27, 0.33, 0.13, mat.pack, 0, 0.1, -0.19); box(chest, 0.2, 0.11, 0.04, mat.belt, 0, 0.02, -0.265);
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.32, 12), mat.roll); roll.rotation.z = Math.PI / 2; roll.position.set(0, 0.3, -0.18); chest.add(roll);
    for (const s of [-1, 1]) box(chest, 0.04, 0.3, 0.02, mat.belt, s * 0.1, 0.12, 0.13);
    const neck = J(chest, 0, 0.25, 0); const nk = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.055, 0.1, 12), mat.skin); nk.position.y = 0.03; neck.add(nk);
    const head = J(neck, 0, 0.08, 0);
    sph(head, 0.115, mat.skin, 0, 0.1, 0, 0.92, 1.06, 1);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.123, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), mat.hair); hair.position.set(0, 0.11, -0.008); hair.scale.set(0.95, 1.05, 1.03); head.add(hair);
    sph(head, 0.112, mat.hair, 0, 0.085, -0.03, 0.93, 0.95, 0.85);
    const eyes = []; for (const s of [-1, 1]) { eyes.push(sph(head, 0.014, mat.eye, s * 0.04, 0.108, 0.104)); box(head, 0.042, 0.009, 0.012, mat.hair, s * 0.041, 0.134, 0.106); sph(head, 0.026, mat.skin, s * 0.108, 0.1, 0, 0.5, 1, 0.8); }
    sph(head, 0.019, mat.skin, 0, 0.085, 0.116); box(head, 0.036, 0.007, 0.006, M('#a8644a'), 0, 0.052, 0.107);
    this.eyes = eyes;
    const arm = s => {
      const sh = J(chest, s * 0.19, 0.19, 0); sph(sh, 0.074, mat.jacket, 0, 0, 0);
      const up = J(sh, 0, 0, 0); cap(up, 0.058, 0.18, mat.jacket, 0, -0.145, 0);
      const el = J(up, 0, -0.29, 0); cap(el, 0.05, 0.17, mat.jacket, 0, -0.13, 0);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.052, 0.05, 12), mat.jacketD); cuff.position.y = -0.24; el.add(cuff);
      const hd = J(el, 0, -0.27, 0); sph(hd, 0.045, mat.glove, 0, -0.045, 0.005, 0.85, 1.2, 0.62);
      const th = cap(hd, 0.016, 0.04, mat.glove, -s * 0.03, -0.025, 0.025); th.rotation.z = s * 0.6;
      return { sh, up, el, hd };
    };
    const leg = s => {
      const hp = J(hips, s * 0.1, -0.05, 0); cap(hp, 0.078, 0.26, mat.pants, 0, -0.2, 0);
      const kn = J(hp, 0, -0.41, 0); cap(kn, 0.062, 0.28, mat.pants, 0, -0.18, 0);
      const bt = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.068, 0.17, 12), mat.boots); bt.position.y = -0.32; kn.add(bt);
      const an = J(kn, 0, -0.4, 0); box(an, 0.1, 0.075, 0.24, mat.boots, 0, -0.035, 0.05); sph(an, 0.052, mat.boots, 0, -0.03, 0.16, 1, 0.75, 1);
      return { hp, kn, an };
    };
    this.j = { hips, spine, chest, neck, head, armL: arm(1), armR: arm(-1), legL: leg(1), legR: leg(-1) };
    this.gunMount = J(chest, -0.07, 0.04, 0.27);
    this.paperMount = J(root, 0, 1.3, 0.34);
    root.traverse(o => { if (o.isMesh) o.castShadow = false; });
    this.pos = new V3(); this.vel = new V3(); this.yaw = 0; this.phase = 0; this.gait = 0; this.aimPitch = 0; this.aiming = 0; this.sprint = false;
    this.recoil = 0; this.flinch = 0; this.hasGun = false; this.act = null; this.gun = null; this.blinkT = 2; this.lastStepQ = [0, 0.5];
    this.onStep = null;
  }

  // two-bone IK in world space; writes quaternions into outU/outL
  ik(upper, lower, target, pole, l1, l2, outU, outL) {
    const S = upper.getWorldPosition(_a); const toT = _b.subVectors(target, S); let d = clamp(toT.length(), 0.05, l1 + l2 - 0.002); toT.normalize();
    const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
    const pv = _c.subVectors(pole, S); pv.addScaledVector(toT, -pv.dot(toT)).normalize();
    const E = _d.copy(S).addScaledVector(toT, l1 * cosA).addScaledVector(pv, l1 * sinA);
    const Tt = S.clone().addScaledVector(toT, d);
    upper.parent.getWorldQuaternion(_q1).invert();
    const ud = E.clone().sub(S).normalize().applyQuaternion(_q1); outU.setFromUnitVectors(DOWN, ud);
    _q2.copy(upper.parent.getWorldQuaternion(new THREE.Quaternion())).multiply(outU).invert();
    const ld = Tt.sub(E).normalize().applyQuaternion(_q2); outL.setFromUnitVectors(DOWN, ld);
  }
  local(x, y, z) { return this.root.localToWorld(new V3(x, y, z)); }
  toLocal(v) { return this.root.worldToLocal(v.clone()); }

  startAction(name, data) { this.act = Object.assign({ name, t: 0 }, data || {}); }

  animate(dt, time) {
    const j = this.j, r = this.root; const A = this.act;
    r.position.copy(this.pos); r.rotation.y = this.yaw;
    const spd = Math.hypot(this.vel.x, this.vel.z), run = spd > 5.2;
    this.gait = damp(this.gait, clamp(spd / 2.2, 0, 1), 9, dt);
    const stride = lerp(0.5, 1.0, clamp((spd - 3) / 4, 0, 1));
    if (spd > 0.05) this.phase = (this.phase + spd * dt / (2 * stride)) % 1;
    const g = this.gait, p = this.phase * Math.PI * 2;
    // local move direction
    const cy = Math.cos(-this.yaw), sy = Math.sin(-this.yaw); let lx = this.vel.x * cy + this.vel.z * sy, lz = -this.vel.x * sy + this.vel.z * cy; const ll = Math.hypot(lx, lz) || 1; lx /= ll; lz /= ll;
    // ---- base pose
    let crouch = 0, lean = 0, headX = 0, headY = 0;
    const bob = g * (run ? 0.06 : 0.032) * (0.5 + 0.5 * Math.cos(2 * p));
    const hipYaw = Math.sin(p) * 0.13 * g, hipRoll = Math.sin(p) * 0.035 * g;
    lean = g * (run ? 0.2 : 0.05) * Math.max(0, lz);
    this.flinch = damp(this.flinch, 0, 8, dt); this.recoil = damp(this.recoil, 0, 14, dt);
    // ---- action overrides
    let rT = null, rW = 0, lT = null, lW = 0, footFwd = 0;
    // in the air (jump or high jump): knees tucked, a little forward lean
    const air = this.airK = damp(this.airK || 0, this.pos.y > 0.04 && !this.onStairs ? 1 : 0, 14, dt);
    crouch -= 0.04 * air; lean += 0.12 * air; headX -= 0.1 * air;
    if (A) {
      A.t += dt; const t = A.t;
      if (A.name === 'read') {
        const s1 = seg(t, 0, 0.6), s2 = seg(t, 0.8, 1.45), s3 = seg(t, 1.3, 1.75);
        lean = 0.55 * s1 * (1 - s2) + 0.04 * s2; crouch = 0.08 * s1 * (1 - s2); headX = 0.15 + 0.35 * s1 * (1 - s2) + 0.2 * s2 + Math.sin(time * 0.9) * 0.03 * s3; headY = Math.sin(time * 1.3) * 0.06 * s3;
        const table = this.toLocal(A.paperHome).add(new V3(0, 0.06, -0.04)), readR = new V3(-0.1, 1.27, 0.34), readL = new V3(0.1, 1.27, 0.34);
        const rest = new V3(-0.22, 0.9, 0.05);
        const rl = t < 0.8 ? rest.clone().lerp(table, s1) : table.clone().lerp(readR, s2); rT = this.local(rl.x, rl.y, rl.z); rW = smooth(t / 0.35);
        lT = this.local(readL.x, readL.y + Math.sin(time * 1.4) * 0.004, readL.z); lW = s3;
        A.paperT = t < 0.78 ? 0 : t < 1.75 ? 1 : 2; A.paperS = s2; A.paperRL = rl;
        if (A.closing) { A.name = 'unread'; A.t = 0; }
      } else if (A.name === 'unread') {
        const s1 = seg(t, 0, 0.3), s2 = seg(t, 0.2, 0.85), s3 = seg(t, 0.95, 1.45);
        lean = 0.04 + 0.51 * s2 * (1 - s3); crouch = 0.08 * s2 * (1 - s3); headX = 0.35 + 0.15 * s2 - 0.5 * s3;
        const table = this.toLocal(A.paperHome).add(new V3(0, 0.06, -0.04)), readR = new V3(-0.1, 1.27, 0.34), rest = new V3(-0.22, 0.9, 0.05);
        const rl = t < 0.9 ? readR.clone().lerp(table, s2) : table.clone().lerp(rest, s3); rT = this.local(rl.x, rl.y, rl.z); rW = 1 - s3;
        lT = this.local(0.1, 1.27, 0.34); lW = 1 - s1;
        A.paperT = t < 0.88 ? 1 : 0; A.paperS = 1 - s2; A.paperRL = rl;
        if (t > 1.5) { this.act = null; A.done && A.done(); }
      } else if (A.name === 'gun') {
        const s1 = seg(t, 0, 0.6), s2 = seg(t, 0.8, 1.45), s3 = seg(t, 1.3, 1.7), s4 = seg(t, 1.65, 2.35);
        crouch = 0.27 * s1 * (1 - s2); lean = 0.68 * s1 * (1 - s2); headX = 0.1 + 0.45 * s1 * (1 - s2) - 0.1 * Math.sin(s4 * Math.PI);
        headY = 0.25 * Math.sin(s4 * Math.PI);
        const grab = this.toLocal(A.gunHome).add(new V3(0, 0.07, -0.05)); const rest = new V3(-0.22, 0.9, 0.05);
        this.updateWorld(crouch, lean, 0, 0, 0, 0, 0, time, true);
        const mountL = this.toLocal(this.gunMount.getWorldPosition(new V3()));
        const rl = t < 0.8 ? rest.clone().lerp(grab, s1) : grab.clone().lerp(mountL, s2); rT = this.local(rl.x, rl.y, rl.z); rW = smooth(t / 0.35);
        A.gunT = t < 0.78 ? 0 : 1; A.gunS = s2; A.roll = Math.sin(s4 * Math.PI) * 0.7; A.gunRL = rl;
        lW = s3;
        if (t > 2.4) { this.act = null; A.done && A.done(); }
      } else if (A.name === 'ko') {
        const s = seg(t, 0, 0.8); crouch = 0.5 * s; lean = -0.15 * s; headX = 0.3 * s; headY = Math.sin(time * 2) * 0.2 * s; footFwd = 0.32 * s;
      } else if (A.name === 'cheer') {
        const s = Math.sin(clamp(t / 1.6, 0, 1) * Math.PI); headX = -0.3 * s; lean = -0.12 * s;
        if (t > 1.6) this.act = null;
      }
    }
    // breathing, idle sway, flinch
    const breath = Math.sin(time * 1.7) * 0.018;
    this.updateWorld(crouch, lean, bob, hipYaw, hipRoll, headX, headY, time, false, breath);
    // ---- legs (foot placement IK)
    const legs = [[j.legL, 1, this.phase], [j.legR, -1, (this.phase + 0.5) % 1]];
    const rq = r.getWorldQuaternion(new THREE.Quaternion());
    legs.forEach(([L, s, q], idx) => {
      let off, lift = 0, pitch = 0;
      if (q < 0.5) { const u = q / 0.5; off = (0.5 - u) * stride; pitch = u > 0.7 ? (u - 0.7) / 0.3 * 0.45 : 0; }
      else { const u = (q - 0.5) / 0.5; off = (-0.5 + smooth(u)) * stride; lift = Math.sin(u * Math.PI) * (run ? 0.2 : 0.12); pitch = lerp(0.45, -0.25, smooth(u)); }
      off *= g * (1 - air); lift *= g * (1 - air); pitch *= g * (1 - air);
      lift += air * (s > 0 ? 0.36 : 0.24); pitch += air * 0.5;
      const fx = s * 0.1 + lx * off, fz = lz * off + footFwd + air * (s > 0 ? 0.12 : -0.08), fy = 0.075 + lift;
      const tgt = this.local(fx, fy, fz), pole = this.local(s * 0.12, 0.9, 1.2 + footFwd);
      this.ik(L.hp, L.kn, tgt, pole, 0.41, 0.4, L.hp.quaternion, L.kn.quaternion);
      L.hp.updateMatrixWorld(true);
      const kq = L.kn.getWorldQuaternion(new THREE.Quaternion()).invert();
      L.an.quaternion.copy(kq).multiply(rq).multiply(_q1.setFromAxisAngle(new V3(1, 0, 0), pitch));
      if (g > 0.5 && air < 0.3 && q < 0.5 && this.lastStepQ[idx] >= 0.5 && this.onStep) this.onStep(run);
      this.lastStepQ[idx] = q;
    });
    // ---- gun mount pose
    if (this.hasGun) {
      const aim = this.aiming, low = this.sprint && spd > 4 ? 1 : 0;
      this._low = damp(this._low || 0, low, 8, dt);
      const gm = this.gunMount; gm.position.set(-0.07 - 0.01 * aim, 0.04 + 0.1 * aim - 0.06 * this._low, 0.27 + 0.04 * aim - this.recoil * 0.07);
      gm.rotation.set(-this.aimPitch * 0.2 - this.recoil * 0.18 + 0.55 * this._low, -0.03 + 0.2 * this._low, 0);
      gm.updateMatrixWorld(true);
      if (!A || A.name !== 'gun') { rT = this.gun.localToWorld(new V3(0, 0.02, -0.06)); rW = 1; lT = this.gun.localToWorld(new V3(0.01, 0.02, 0.17)); lW = A && A.name === 'ko' ? 0 : 1; }
    }
    if (A && A.name === 'gun' && this.gun && lW > 0) lT = this.gun.localToWorld(new V3(0.01, 0.02, 0.17));
    // ---- arms: FK swing blended with IK
    const sw = Math.cos(p) * 0.38 * g * (run ? 1.4 : 1);
    this.arm(j.armL, 1, sw, run, lT, lW, time);
    this.arm(j.armR, -1, -sw, run, rT, rW, time);
    // blink
    this.blinkT -= dt; const bl = this.blinkT < 0.12 ? 0.15 : 1; if (this.blinkT < 0) this.blinkT = 2 + Math.random() * 3; this.eyes.forEach(e => e.scale.y = bl);
  }

  updateWorld(crouch, lean, bob, hipYaw, hipRoll, headX, headY, time, quick, breath) {
    const j = this.j, ap = this.hasGun ? this.aimPitch : 0;
    j.hips.position.set(Math.sin(time * 0.7) * 0.008 * (1 - this.gait), 0.92 - crouch - bob, 0);
    j.hips.rotation.set(0, hipYaw, hipRoll);
    j.spine.rotation.set(lean * 0.55 - ap * 0.35 + this.flinch * -0.4, -hipYaw * 0.5, -hipRoll * 0.6);
    j.chest.rotation.set(lean * 0.45 - ap * 0.45 + (breath || 0), -hipYaw * (this.hasGun ? 0.5 : 1.2), 0);
    j.neck.rotation.set(headX * 0.4 - ap * 0.1, headY * 0.4, 0);
    j.head.rotation.set(headX * 0.6 - ap * 0.15, headY * 0.6, -hipRoll * 0.5);
    this.root.updateMatrixWorld(true);
  }

  arm(a, s, swing, run, target, w, time) {
    const fu = new THREE.Quaternion().setFromEuler(new THREE.Euler(swing + 0.04 * Math.sin(time * 1.7), 0, s * (0.1 + (run ? 0.06 : 0)))), fl = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.22 - (run ? 0.9 : 0.12) - Math.max(0, -swing) * 0.4, 0, 0));
    if (target && w > 0.001) {
      const iu = new THREE.Quaternion(), il = new THREE.Quaternion();
      const pole = this.local(s * 0.55, 0.2, -0.35);
      this.ik(a.up, a.el, target, pole, 0.29, 0.27, iu, il);
      a.up.quaternion.copy(fu).slerp(iu, w); a.el.quaternion.copy(fl).slerp(il, w);
    } else { a.up.quaternion.copy(fu); a.el.quaternion.copy(fl); }
    a.hd.rotation.set(-0.1, 0, 0);
  }
}
