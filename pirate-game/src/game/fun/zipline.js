// «زیپ‌لاین» — ziplines from high ground down to the beach on the Emerald Jungle, Monkey Island and the
// volcano. Step onto the wooden platform, grab the handle (✋) and whizz down; let go (jump) to drop off early
// (and pop the paraglider if you own one). Routes are searched at load so the cable clears the terrain, and
// trees are kept out of the cable corridor.
import * as THREE from 'three';
import { clamp, damp, lerp } from '../../core/util.js';
import { colorGeo, mtx, fa } from './util.js';

const ISLANDS = [
  { id: 'jungle', name: 'جنگل زمردین', from: (isl) => isl.landmarks.camp, minH: 40, maxTower: 0.5 },
  { id: 'monkey', name: 'جزیره‌ی میمون‌ها', from: null, minH: 14 },
  { id: 'volcano', name: 'آتشفشان', from: null, minH: 22, maxH: 60, maxL: 300 },
];
const HANG = 2.35; // cable -> feet
const _v = new THREE.Vector3(), _t = new THREE.Vector3();
const _a = new THREE.Vector3();
// cable direction at u without allocations (Curve.getTangentAt makes two new vectors per call)
function tangentAt(curve, u, out) { curve.getPointAt(clamp(u - 0.002, 0, 1), _a); return curve.getPointAt(clamp(u + 0.002, 0, 1), out).sub(_a).normalize(); }

export class Zipline {
  constructor(fun) { this.fun = fun; this.g = fun.game; this.mode = 'zip'; this.lines = []; this.ride = null; this.whirT = 0; }
  // before decoration: find good routes and keep trees out of the corridor. Round hills need a wooden tower at
  // the top (the cable must clear the slope all the way down); cliffs like the jungle camp need none.
  plan() {
    const g = this.g; const T = g.terrain; const H = (x, z) => T.heightAt(x, z); const N = 28;
    for (const def of ISLANDS) {
      const isl = g.islands.find((i) => i.id === def.id); if (!isl) continue;
      // start candidates
      const starts = [];
      if (def.from && def.from(isl)) { const c = def.from(isl); for (let a = 0; a < 6.28; a += 0.5) for (const d of [9, 13, 17]) starts.push([c.x + Math.sin(a) * d, c.z + Math.cos(a) * d]); }
      else for (let a = 0; a < 6.28; a += 0.35) for (let f = 0.05; f < 0.6; f += 0.07) { const x = isl.x + Math.sin(a) * isl.r * f, z = isl.z + Math.cos(a) * isl.r * f; const h = H(x, z); if (h >= def.minH && h <= (def.maxH || 999)) starts.push([x, z]); }
      let best = null;
      for (const [sx, sz] of starts) {
        const hs = H(sx, sz); if (hs < def.minH || (def.maxH && hs > def.maxH)) continue;
        if (T.normalAt(sx, sz).y < 0.8) continue;
        const ys0 = hs + 0.4 + HANG + 0.25;
        for (let a = 0; a < 6.28; a += 0.13) for (let L = 90; L <= (def.maxL || 240); L += 10) {
          const ex = sx + Math.sin(a) * L, ez = sz + Math.cos(a) * L; const he = H(ex, ez); if (he < 0.6 || he > 3) continue;
          const ye = he + HANG + 1.1; const sag = L * 0.035; const maxT = def.maxTower ?? 14;
          if ((ys0 + maxT - ye) / L < 0.11 || (ys0 - ye) / L > 0.42) continue;
          // lowest cable start that keeps the rider's feet clear of the ground (cable height is linear in ys)
          let ysMin = -1e9;
          for (let i = 1; i < N && ysMin - ys0 <= maxT; i++) {
            const t = i / N; const hh = H(lerp(sx, ex, t), lerp(sz, ez, t));
            const req = Math.min(2.2, 0.3 + t * L * 0.3, 0.3 + (1 - t) * L * 0.3) + Math.min(t, 1 - t) * 4;
            const need = (hh + HANG + req - ye * t + sag * 4 * t * (1 - t)) / (1 - t); if (need > ysMin) ysMin = need;
          }
          const ys = Math.max(ys0, ysMin + 0.05); const tower = ys - ys0; if (tower > maxT) continue;
          const slope = (ys - ye) / L; if (slope < 0.11 || slope > 0.42) continue;
          const score = L - Math.abs(slope - 0.22) * 200 - tower * 7; if (!best || score > best.score) best = { score, sx, sz, hs, ys, ex, ez, he, ye, L, sag, tower };
        }
      }
      if (!best) continue;
      isl.keep = isl.keep || []; isl.keep.push({ seg: [best.sx, best.sz, best.ex, best.ez], r: 7 }, { x: best.sx, z: best.sz, r: best.tower > 0.6 ? 7 : 5 }, { x: best.ex, z: best.ez, r: 4 });
      this.lines.push({ ...best, id: def.id, name: def.name, isl });
    }
  }
  init() {
    const g = this.g; const W = g.world;
    const wood = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }); const cableMat = new THREE.MeshStandardMaterial({ color: 0x3b3f45, roughness: 0.4, metalness: 0.6 });
    const handleGeo = colorGeo([
      { geo: new THREE.BoxGeometry(0.34, 0.26, 0.5), color: 0xd23a2a, m: mtx(0, -0.1, 0) }, { geo: new THREE.CylinderGeometry(0.11, 0.11, 0.08, 10), color: 0x9aa3ad, m: mtx(0, 0.05, 0.14, 0, 0, Math.PI / 2) },
      { geo: new THREE.CylinderGeometry(0.11, 0.11, 0.08, 10), color: 0x9aa3ad, m: mtx(0, 0.05, -0.14, 0, 0, Math.PI / 2) }, { geo: new THREE.CylinderGeometry(0.025, 0.025, 0.55, 5), color: 0x3a2a1c, m: mtx(0, -0.48, 0) },
      { geo: new THREE.CylinderGeometry(0.04, 0.04, 0.75, 6), color: 0xffc83a, m: mtx(0, -0.76, 0, 0, 0, Math.PI / 2) },
    ]);
    for (const L of this.lines) {
      const yaw = Math.atan2(L.ex - L.sx, L.ez - L.sz); L.yaw = yaw; const fx = Math.sin(yaw), fz = Math.cos(yaw); const rx = Math.cos(yaw), rz = -Math.sin(yaw);
      // start platform (walk-on deck + A-frame) and end post with a stopper
      const deckY = L.ys - HANG - 0.25; L.deckY = deckY; const legH = deckY - L.hs + 0.7; const parts = [];
      parts.push({ geo: new THREE.BoxGeometry(3.2, 0.25, 3.2), color: 0xa87448, m: mtx(L.sx, deckY - 0.12, L.sz, 0, yaw, 0) });
      for (const [a, b] of [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]]) parts.push({ geo: new THREE.CylinderGeometry(0.12, 0.15, legH, 6), color: 0x6b4426, m: mtx(L.sx + rx * a + fx * b, deckY - legH / 2, L.sz + rz * a + fz * b) });
      if (L.tower > 0.6) {
        // a lookout tower: rails around the deck, braces between the legs and a ladder at the back
        for (const [a, b, w, d] of [[0, 1.5, 3.2, 0.1], [-1.5, 0, 0.1, 3.2], [1.5, 0, 0.1, 3.2]]) parts.push({ geo: new THREE.BoxGeometry(w, 0.1, d), color: 0x7a4a28, m: mtx(L.sx + rx * a + fx * b, deckY + 0.9, L.sz + rz * a + fz * b, 0, yaw, 0) });
        for (const [a, b] of [[-1.5, 1.5], [1.5, 1.5], [-1.5, 0], [1.5, 0]]) parts.push({ geo: new THREE.CylinderGeometry(0.05, 0.05, 0.9, 5), color: 0x7a4a28, m: mtx(L.sx + rx * a + fx * b, deckY + 0.45, L.sz + rz * a + fz * b) });
        for (let y = L.hs + 1.6; y < deckY - 0.8; y += 3.2) for (const [a, b, ry] of [[0, -1.4, 0], [0, 1.4, 0], [-1.4, 0, Math.PI / 2], [1.4, 0, Math.PI / 2]]) parts.push({ geo: new THREE.BoxGeometry(2.9, 0.14, 0.14), color: 0x7a4a28, m: mtx(L.sx + rx * a + fx * b, y, L.sz + rz * a + fz * b, 0, yaw + ry, 0) });
        const lx = L.sx - fx * 1.75, lz = L.sz - fz * 1.75; const lh = deckY - L.hs + 1.1;
        for (const s of [-1, 1]) parts.push({ geo: new THREE.BoxGeometry(0.09, lh, 0.09), color: 0x8a5a32, m: mtx(lx + rx * s * 0.36, L.hs + lh / 2 - 0.1, lz + rz * s * 0.36, 0, yaw, 0) });
        for (let y = L.hs + 0.35; y < deckY + 0.9; y += 0.42) parts.push({ geo: new THREE.BoxGeometry(0.72, 0.06, 0.06), color: 0xa87448, m: mtx(lx, y, lz, 0, yaw, 0) });
      }
      const topY = L.ys + 0.35;
      for (const s of [-1, 1]) parts.push({ geo: new THREE.CylinderGeometry(0.1, 0.13, topY - deckY + 0.2, 6), color: 0x7a4a28, m: mtx(L.sx + rx * s * 1.2 - fx * 0.6, (topY + deckY) / 2, L.sz + rz * s * 1.2 - fz * 0.6, 0, yaw, -s * 0.2) });
      parts.push({ geo: new THREE.BoxGeometry(2.0, 0.22, 0.22), color: 0x7a4a28, m: mtx(L.sx - fx * 0.6, topY, L.sz - fz * 0.6, 0, yaw, 0) });
      parts.push({ geo: new THREE.BoxGeometry(1.4, 0.7, 0.08), color: 0xffd23f, m: mtx(L.sx + rx * 1.65 - fx * 0.6, deckY + 1.3, L.sz + rz * 1.65 - fz * 0.6, 0, yaw, 0) });
      const eTop = L.ye + 0.4; parts.push({ geo: new THREE.CylinderGeometry(0.16, 0.2, eTop - L.he + 0.8, 7), color: 0x6b4426, m: mtx(L.ex + fx * 0.5, (eTop + L.he - 0.8) / 2, L.ez + fz * 0.5) });
      parts.push({ geo: new THREE.BoxGeometry(0.5, 0.5, 0.7), color: 0x2f2f2f, m: mtx(L.ex - fx * 1.0, L.ye, L.ez - fz * 1.0, 0, yaw, 0) });
      const frame = new THREE.Mesh(colorGeo(parts), wood); frame.castShadow = true; frame.receiveShadow = true; g.scene.add(frame);
      // cable
      const pts = []; for (let i = 0; i <= 48; i++) { const t = i / 48; pts.push(new THREE.Vector3(lerp(L.sx - fx * 0.6, L.ex + fx * 0.5, t), this.cableY(L, t), lerp(L.sz - fz * 0.6, L.ez + fz * 0.5, t))); }
      L.curve = new THREE.CatmullRomCurve3(pts); const cable = new THREE.Mesh(new THREE.TubeGeometry(L.curve, 96, 0.045, 4), cableMat); g.scene.add(cable);
      L.handle = new THREE.Mesh(handleGeo, wood); L.handle.castShadow = true; g.scene.add(L.handle); this.placeHandle(L, 0.004);
      if (L.tower > 0.6) { // solid tower (climbed by its ladder), interact at the ladder foot
        W.colliders.add({ type: 'box', x: L.sx, y: (deckY + L.hs - 0.6) / 2, z: L.sz, w: 3.2, h: deckY - L.hs + 0.6, d: 3.2, rot: yaw }, 'zip');
        W.addInteract({ id: 'zip:' + L.id, x: L.sx - fx * 2.6, y: L.hs, z: L.sz - fz * 2.6, r: 2.6, dy: 3, label: 'بالا برو و زیپ‌لاین سوار شو', icon: '🚡', enabled: () => !this.ride, use: () => this.start(L) });
      } else {
        W.colliders.add({ type: 'box', x: L.sx, y: deckY - 0.3, z: L.sz, w: 3.2, h: 0.6, d: 3.2, rot: yaw }, 'zip');
        W.addInteract({ id: 'zip:' + L.id, x: L.sx, y: deckY, z: L.sz, r: 2.8, dy: 3, label: 'سواری با زیپ‌لاین', icon: '🚡', enabled: () => !this.ride, use: () => this.start(L) });
      }
    }
  }
  cableY(L, t) { return lerp(L.ys, L.ye, t) - L.sag * 4 * t * (1 - t); }
  placeHandle(L, t) { L.curve.getPointAt(clamp(t, 0, 1), _v); L.handle.position.copy(_v); L.handle.rotation.set(0, L.yaw, 0); return _v; }
  markers() { const S = this.g.state; return this.lines.filter((L) => S.found?.[L.id]).map((L) => ({ x: L.sx, z: L.sz, icon: '🚡', label: 'زیپ‌لاین' })); }
  reset() { this.end(true); }
  abort() { this.end(true); }

  start(L) {
    const g = this.g; const p = g.player; if (this.ride) return;
    const climb = L.tower > 0.6 ? 0.5 + (L.deckY - L.hs) * 0.13 : 0;
    this.ride = { L, u: 0.004, v: 1.5, t: 0, climb, c: 0 }; this.fun.enterMode(this, 'zip'); p.vel.set(0, 0); p.action = null; p.seq = null;
    if (climb) { g.audio.play('ladder'); g.cameraCtl.snapBehind(L.yaw, 0.12); g.touch.setEnabled('letgo', false); } else this.grab();
    const S = this.fun.S; S.zips[L.id] = (S.zips[L.id] || 0) + 1; this.fun.ach('zip1'); if (this.lines.every((q) => S.zips[q.id])) this.fun.ach('zipAll');
    this.fun.tip('zip', this.fun.touchy() ? 'ویـــــژ! 🚡 محکم بچسب! هر وقت خواستی با 🙌 «رها کن» بپر پایین.' : 'ویـــــژ! 🚡 محکم بچسب! هر وقت خواستی با Space بپر پایین.', 5);
  }
  grab() {
    const g = this.g; const L = this.ride.L; this.ride.climb = 0; g.touch.setEnabled('letgo', true);
    g.player.char.play('jump', true); g.audio.play('rope'); g.audio.play('funZip', { vol: 0.6 }); g.cameraCtl.zoom *= 1.3; this.zoomed = true; g.cameraCtl.snapBehind(L.yaw, 0.25);
  }
  // up the ladder at the back of the tower, then step to the handle
  updateClimb(dt) {
    const g = this.g; const p = g.player; const r = this.ride; const L = r.L; r.c += dt; const u = clamp(r.c / r.climb, 0, 1);
    const fx = Math.sin(L.yaw), fz = Math.cos(L.yaw); const lx = L.sx - fx * 2.15, lz = L.sz - fz * 2.15;
    if (u < 0.85) { const k = u / 0.85; p.pos.set(lx, lerp(L.hs, L.deckY, k), lz); p.char.play('climb'); p.char.update(dt, 1.4); }
    else { const k = (u - 0.85) / 0.15; p.pos.set(lerp(lx, L.sx - fx * 0.6, k), L.deckY, lerp(lz, L.sz - fz * 0.6, k)); p.char.play('walk'); p.char.update(dt, 1.2); }
    p.heading = L.yaw; p.state = 'air'; p.onGround = false; p.group.position.copy(p.pos); p.group.rotation.set(0, L.yaw, 0);
    if (u >= 1) this.grab();
  }
  end(force, letGo = false) {
    const g = this.g; const p = g.player; const r = this.ride; if (!r) return; this.ride = null;
    if (this.zoomed) { g.cameraCtl.zoom /= 1.3; this.zoomed = false; }
    this.placeHandle(r.L, 0.004); p.group.rotation.set(0, p.heading, 0); this.fun.setPill('zip', null); this.pillKey = -1;
    if (force) return;
    const fx = Math.sin(r.L.yaw), fz = Math.cos(r.L.yaw);
    if (letGo) { p.state = 'air'; p.onGround = false; p.vy = 1.5; p.vel.set(fx * r.v * 0.7, fz * r.v * 0.7); p.fallStart = p.pos.y; this.fun.exitMode('foot'); g.audio.play('jump'); return; }
    // reached the end: drop onto the beach just past the stopper
    const x = r.L.ex - fx * 1.8, z = r.L.ez - fz * 1.8; p.setPos(x, Math.max(g.terrain.heightAt(x, z), g.ocean.heightAt(x, z) - 1.1), z, r.L.yaw);
    this.fun.exitMode('foot'); p.doAction('cheer', 1.6); g.audio.play('land'); g.particles.dust?.(_v.set(x, p.pos.y + 0.1, z), 0xe6d3a3, 8);
    g.toast(`🚡 یوهوو! ${fa(Math.round(r.L.L))} متر زیپ‌لاین!`, 'green');
  }
  update(dt, blocked) {
    const g = this.g; const r = this.ride; if (!r || g.mode !== this.mode) return; const I = g.input; const p = g.player; const L = r.L;
    if (r.climb) { this.updateClimb(dt); return; }
    r.t += dt;
    // gravity along the cable minus drag; the stopper brakes near the end
    tangentAt(L.curve, r.u, _t); const slope = -_t.y; const brake = r.u > 0.93 ? (r.u - 0.93) * 140 : 0;
    r.v = clamp(r.v + (9.8 * slope - 0.012 * r.v * r.v - 0.15 - brake * r.v * 0.08) * dt, 1.2, 22);
    r.u += (r.v * dt) / L.curve.getLength();
    const hp = this.placeHandle(L, r.u);
    p.pos.set(hp.x, hp.y - HANG, hp.z); p.heading = L.yaw; p.speed = r.v; p.state = 'air'; p.onGround = false; p.vy = 0;
    p.char.play('jump'); p.char.update(dt, 0); const ch = p.char;
    ch.shL.rotation.x = -3.0; ch.shR.rotation.x = -3.0; ch.shL.rotation.z = 0.12; ch.shR.rotation.z = -0.12; ch.elL.rotation.x = -0.1; ch.elR.rotation.x = -0.1;
    ch.hipL.rotation.x = -0.6 + Math.sin(r.t * 5) * 0.25; ch.hipR.rotation.x = -0.6 - Math.sin(r.t * 5) * 0.25; ch.kneeL.rotation.x = 0.9; ch.kneeR.rotation.x = 0.9;
    const swing = Math.sin(r.t * 2.2) * 0.06 * Math.min(1, r.v / 10);
    p.group.position.copy(p.pos); p.group.rotation.set(swing - r.v * 0.006, L.yaw, Math.sin(r.t * 1.7) * 0.04, 'YXZ');
    this.whirT -= dt; if (this.whirT <= 0) { this.whirT = 0.9; g.audio.play('funZip', { vol: clamp(0.25 + r.v * 0.03, 0.2, 0.9), pitch: 0.8 + r.v * 0.03 }); }
    const kmh = Math.round(r.v * 3.6); if (kmh !== this.pillKey) { this.pillKey = kmh; this.fun.setPill('zip', `🚡 ${fa(kmh)} کیلومتر بر ساعت`); }
    if (r.v > 14 && Math.random() < dt * 2) g.cameraCtl.shake(0.05);
    if (!blocked && r.t > 0.3 && (I.pressed.has('letgo') || I.pressed.has('jump') || I.pressed.has('space'))) { this.end(false, true); return; }
    if (r.u >= 0.995) this.end(false);
  }
}
