// Instanced crowd: hundreds of animated NPCs in ~9 draw calls, with behaviour state machines
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { G } from '../core/ctx.js';
import { Events } from '../core/events.js';
import { Audio } from '../core/audio.js';
import { rand, pick, clamp, damp, angDiff, fa, hash2 } from '../core/util.js';
import { B, fmt } from '../core/bignum.js';
import { NAMES, HANDLES, CHATTER, SURPRISED, FILMING, CHEER, THANKS, REQUESTS, THOUGHTS, FEED, ZERO_LINES, HORROR_LINES, EVENT_TEXT } from '../data/dialogs.js';

const MAX = 320;
const ARCH = {
  citizen: { skins: [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac], hair: [0x2b1b10, 0x5a3825, 0x111111, 0xb5651d, 0xdddddd, 0xf0c060], voice: { pitch: 260, wave: 'triangle', speed: 0.07 } },
  robot: { skins: [0xb0bec5, 0x90a4ae, 0xcfd8dc, 0x78909c], hair: [0x546e7a, 0x37474f], shirts: [0x607d8b, 0x9fa8da, 0x80deea], voice: { pitch: 180, wave: 'square', speed: 0.06, lp: 1500 } },
  alien: { skins: [0x7cdd5a, 0x5cd6a8, 0x9be15d], hair: [], shirts: [0x8e24aa, 0x3949ab, 0x00acc1, 0xd81b60], voice: { pitch: 520, wave: 'sine', speed: 0.05, vib: 9 } },
  martian: { skins: [0xd84315, 0xe64a19, 0xbf360c], hair: [], shirts: [0xffb300, 0x6d4c41, 0xffffff], voice: { pitch: 140, wave: 'sawtooth', speed: 0.08, lp: 900 } },
  zero: { skins: [0x80deea, 0xf48fb1, 0xce93d8, 0xfff59d], hair: [0xff00ff, 0x00ffff, 0xffff00], voice: { pitch: 330, wave: 'sine', speed: 0.09, vib: 3 } },
  horror: { skins: [0xb39ddb, 0x9fa8da, 0xc5e1a5], hair: [0x311b92, 0x1b5e20], voice: { pitch: 200, wave: 'triangle', speed: 0.1, vib: 6 } },
};

function headGeo() {
  const h = new THREE.SphereGeometry(0.17, 12, 9).translate(0, 0.17, 0); const n = h.attributes.position.count; h.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  const eyes = []; for (const s of [-1, 1]) { const e = new THREE.SphereGeometry(0.035, 6, 5).translate(s * 0.065, 0.2, 0.15); e.setAttribute('color', new THREE.BufferAttribute(new Float32Array(e.attributes.position.count * 3).fill(0.02), 3)); eyes.push(e); }
  const nose = new THREE.SphereGeometry(0.03, 6, 5).translate(0, 0.15, 0.17); nose.setAttribute('color', new THREE.BufferAttribute(new Float32Array(nose.attributes.position.count * 3).fill(0.85), 3));
  return mergeGeometries([h, ...eyes, nose].map(g => g.toNonIndexed()));
}
export class Crowd {
  constructor() {
    this.npcs = []; this.root = new THREE.Group(); this.m4 = new THREE.Matrix4(); this.base = new THREE.Matrix4(); this.loc = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3(); this.zero = new THREE.Matrix4().makeScale(0, 0, 0);
    const lam = new THREE.MeshLambertMaterial({ color: 0xffffff }); const lamV = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
    const P = this.parts = {
      torso: [new THREE.BoxGeometry(0.44, 0.62, 0.26).translate(0, 0.31, 0), lam], head: [headGeo(), lamV], hair: [new THREE.SphereGeometry(0.18, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5).translate(0, 0.18, -0.01), lam],
      hat: [new THREE.ConeGeometry(0.2, 0.45, 8).translate(0, 0.55, 0), lam], armL: [new THREE.CapsuleGeometry(0.06, 0.44, 3, 6).translate(0, -0.28, 0), lam], armR: [new THREE.CapsuleGeometry(0.06, 0.44, 3, 6).translate(0, -0.28, 0), lam],
      legL: [new THREE.CapsuleGeometry(0.085, 0.74, 3, 6).translate(0, -0.46, 0), lam], legR: [new THREE.CapsuleGeometry(0.085, 0.74, 3, 6).translate(0, -0.46, 0), lam], phone: [new THREE.BoxGeometry(0.08, 0.14, 0.02).translate(0, -0.58, 0.06), new THREE.MeshLambertMaterial({ color: 0x222222, emissive: 0x3399ff, emissiveIntensity: 0.3 })],
    };
    this.meshes = {};
    for (const k in P) { const m = new THREE.InstancedMesh(P[k][0], P[k][1], MAX); m.frustumCulled = false; m.count = 0; m.castShadow = true; m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3).fill(1), 3); this.meshes[k] = m; this.root.add(m); }
    for (let i = 0; i < MAX; i++) this.npcs.push({ i, active: false });
    this.reqTimer = 20; this.bubbles = []; this.bubbleEl = document.getElementById('bubbles'); for (let i = 0; i < 7; i++) { const d = document.createElement('div'); d.className = 'bubble'; this.bubbleEl.appendChild(d); this.bubbles.push(d); }
    Events.on('magicFx', e => this.react(e)); this.applyQuality();
  }
  applyQuality() { this.cap = Math.min(MAX, Math.round(G.Q.npc * (G.S.sim.npcDensity ?? 1))); for (const k in this.meshes) this.meshes[k].castShadow = G.Q.level >= 5; }
  attach() { G.dim.root.add(this.root); this.npcs.forEach(n => n.active = false); this.active = 0; }
  // ----- spawning
  spawnOne(n, near, o = {}) {
    const dim = G.dim; const zone = o.zone;
    let p;
    if (zone) { p = { x: rand(zone.min[0] + 1, zone.max[0] - 1), y: zone.min[1] + (zone.water ? 0 : 0.15), z: rand(zone.min[2] + 1, zone.max[2] - 1) }; }
    else if (o.at) p = o.at; else p = dim.randomSpawn(near, o.r || 90);
    if (!p) return false;
    const arche = o.arche || this.archeAt(p);
    const A = ARCH[arche] || ARCH.citizen;
    Object.assign(n, { active: true, x: p.x, y: p.y ?? dim.heightAt(p.x, p.z), z: p.z, yaw: rand(0, 6.28), state: 'walk', t: rand(2, 8), speed: rand(1.1, 1.7), phase: rand(0, 6), arche, zone: zone?.id || null, block: p.block || null, sidewalk: !!p.sidewalk, target: null, bubble: null, bubbleT: 0, film: 0, req: null, magic: o.magic || Math.random() < this.wizardRatio(), name: pick(NAMES), scale: (o.scale || rand(0.92, 1.08)) * (G.S.world.peopleScale || 1), annoying: Math.random() < 0.04 && arche === 'citizen', pose: 0, pitch: 0, sit: false, venue: null, frozen: false, dance: Math.floor(rand(0, 4)) });
    n.colors = { skin: pick(A.skins), shirt: A.shirts ? pick(A.shirts) : new THREE.Color().setHSL(Math.random(), rand(0.4, 0.8), rand(0.35, 0.6)).getHex(), pants: pick([0x1a237e, 0x263238, 0x3e2723, 0x212121, 0x4e342e, 0x37474f, 0x5d4037, 0x0d47a1]), hair: A.hair.length ? pick(A.hair) : -1, hat: n.magic ? pick([0x6a1b9a, 0x1a237e, 0x004d40, 0xad1457]) : -1 };
    if (zone?.dance || (G.S.world.partyMode && Math.random() < 0.4)) n.state = 'dance';
    if (zone?.cheer) n.state = 'cheer';
    if (zone?.water) n.state = 'swim';
    if (dim.id === 'zero' && Math.random() < 0.5) n.backwards = true; else n.backwards = false;
    if (!zone && dim.venues) { const v = dim.venues.find(v => Math.hypot(v.x - n.x, v.z - n.z) < 180 && (!v.cond || v.cond())); if (v && Math.random() < 0.3) { n.venue = v; n.target = { x: v.x + rand(-3, 3), z: v.z }; n.state = 'venue'; } }
    this.paint(n); return true;
  }
  archeAt(p) { const d = G.dim; if (d.crowdType !== 'auto') return d.crowdType; const r = d.regionAt(p).id; return r === 'robots' ? (Math.random() < 0.8 ? 'robot' : 'citizen') : (G.S.flags.aliensArrived && Math.random() < 0.08 ? 'alien' : 'citizen'); }
  wizardRatio() { const w = B(G.S.stats.wizards || 0), pop = B(G.S.stats.population || 1); if (w <= 0n) return 0; return clamp(Number(w * 1000n / (pop > 0n ? pop : 1n)) / 1000, 0.02, 0.9); }
  paint(n) {
    const c = new THREE.Color(), M = this.meshes, i = n.i, C = n.colors;
    M.torso.setColorAt(i, c.set(C.shirt)); M.armL.setColorAt(i, c); M.armR.setColorAt(i, c); M.head.setColorAt(i, c.set(C.skin)); M.legL.setColorAt(i, c.set(C.pants)); M.legR.setColorAt(i, c);
    M.hair.setColorAt(i, c.set(C.hair < 0 ? 0 : C.hair)); M.hat.setColorAt(i, c.set(C.hat < 0 ? 0 : C.hat));
    for (const k in M) M[k].instanceColor.needsUpdate = true;
  }
  // ----- reactions
  react(e) {
    if (!G.player) return; const r = e.radius || 45;
    for (const n of this.npcs) {
      if (!n.active || n.state === 'request' || n.frozen) continue; const d = Math.hypot(n.x - e.pos.x, n.z - e.pos.z); if (d > r) continue;
      const roll = Math.random(); n.yaw = Math.atan2(e.pos.x - n.x, e.pos.z - n.z);
      if (roll < 0.38) { n.state = 'surprised'; n.t = rand(1.5, 3); if (Math.random() < 0.35) this.say(n, pick(SURPRISED)); }
      else if (roll < 0.7) { n.state = 'film'; n.t = rand(3, 6); if (Math.random() < 0.3) this.say(n, pick(FILMING)); if (Math.random() < 0.25) this.post(n, e.kind); }
      else { n.state = 'cheer'; n.t = rand(1.5, 3.5); if (Math.random() < 0.25) this.say(n, pick(CHEER)); }
    }
  }
  post(n, kind) {
    const txt = pick(FEED).replace('{e}', EVENT_TEXT[kind] || EVENT_TEXT.magic);
    G.phone?.post({ author: n.name, handle: pick(HANDLES), text: txt, likes: Math.floor(rand(10, 5000)) * (1 + (G.S.stats.feedCount || 0)) });
  }
  say(n, text, t = 3.5) { n.bubble = text; n.bubbleT = t; if (Math.random() < 0.5 && G.player && Math.hypot(n.x - G.player.pos.x, n.z - G.player.pos.z) < 25) Audio.voice((ARCH[n.arche] || ARCH.citizen).voice, Math.min(10, text.length / 3)); }
  nearest(p, r) { let best = null, bd = r; for (const n of this.npcs) { if (!n.active) continue; const d = Math.hypot(n.x - p.x, n.z - p.z) + Math.abs(n.y - p.y) * 0.5; if (d < bd) { bd = d; best = n; } } return best; }
  inRadius(p, r) { return this.npcs.filter(n => n.active && Math.hypot(n.x - p.x, n.z - p.z) < r); }
  thought(n) { const pool = THOUGHTS[n.magic ? 'wizard' : n.arche] || THOUGHTS.citizen; return pick(pool); }
  line(n) { if (n.arche === 'zero') return pick(ZERO_LINES); if (n.arche === 'horror') return pick(HORROR_LINES); return pick(CHATTER); }
  poof(n, kind = 'cube') { G.particles.cubesBurst(new THREE.Vector3(n.x, n.y + 1, n.z), 16, { colors: [n.colors.shirt, n.colors.skin, 0xffffff], scale: n.scale }); n.active = false; Audio.sfx('poof'); }
  // ----- request system
  fulfill(n) {
    const r = n.req; if (!r) return; const P = G.player.pos, at = new THREE.Vector3(n.x, n.y, n.z);
    const M = G.magic;
    switch (r.k) {
      case 'car': M.cast('car', true, { at: at.clone().add(new THREE.Vector3(3, 0, 0)) }); break;
      case 'food': M.cast('kebab', true); break; case 'house': M.cast('house', true, { at: at.clone().add(new THREE.Vector3(8, 0, 8)) }); break;
      case 'magic': n.magic = true; n.colors.hat = 0x6a1b9a; this.paint(n); G.S.stats.wizards = (B(G.S.stats.wizards || 0) + 1n).toString(); Events.emit('giveMagic', 1); G.magic.fx(at.clone().setY(n.y + 1), 0xb388ff); break;
      case 'grow': n.scale = Math.min(6, n.scale * 2.5); G.magic.fx(at, 0x8cff66); break; case 'shrink': n.scale = Math.max(0.15, n.scale * 0.35); G.magic.fx(at, 0x8cff66); break;
      case 'snow': M.cast('snow', true); break; case 'money': G.econ.add(G.econ.scaled(5)); break; case 'party': M.cast('danceAll', true); break;
      case 'icecream': M.cast('iceCream', true); break; case 'phone': M.cast('phoneCar', true); break; case 'gold': M.cast('goldBuildings', true); break;
      case 'rain': M.cast('rain', true); break; case 'fireworks': M.cast('fireworks', true); break; case 'watermelon': M.cast('watermelon', true); break;
    }
    n.req = null; n.state = 'cheer'; n.t = 3; this.say(n, pick(THANKS)); this.post(n, 'magic'); Audio.sfx('success');
    G.econ.add(G.econ.scaled(0.5)); G.S.stats.requests = (G.S.stats.requests || 0) + 1; Events.emit('requestDone', r.k);
  }
  // ----- update
  update(dt) {
    const P = G.player; if (!P) return; const pp = P.pos, dim = G.dim; const freeze = G.S.world.freeze;
    const zone = dim.zoneAt ? dim.zoneAt(pp) : null; const zoneOk = zone && (!zone.cond || zone.cond()) && zone.density;
    const cap = Math.min(this.cap, dim.crowdCap ?? 999); let want = Math.round(cap * (dim.crowdMul ?? 1));
    if (dim.id === 'earth' && !dim.isCity(pp.x, pp.z) && !zoneOk) want = Math.round(want * 0.15);
    if (P.scale > 30) want = Math.round(want * 0.4);
    let active = 0; for (const n of this.npcs) if (n.active) active++;
    // despawn far
    const R = 140 * Math.max(1, Math.sqrt(P.scale));
    for (const n of this.npcs) if (n.active) { const d = Math.hypot(n.x - pp.x, n.z - pp.z); if (d > R || (n.zone && (!zone || zone.id !== n.zone) && d > 40) || n.i >= this.cap) { n.active = false; active--; } }
    let spawnBudget = 6;
    for (const n of this.npcs) { if (active >= want || spawnBudget <= 0 || n.i >= this.cap) break; if (n.active) continue; const ok = this.spawnOne(n, pp, zoneOk && Math.random() < 0.85 ? { zone } : { r: 110 }); spawnBudget--; if (ok) active++; }
    // magic requests
    this.reqTimer -= dt;
    if (this.reqTimer < 0 && !P.invisible && !P.car && dim.id === 'earth') { this.reqTimer = rand(35, 70); const n = this.nearest(pp, 40); if (n && n.state !== 'swim') { n.req = pick(REQUESTS); n.state = 'request'; n.t = 45; } }
    // simulate
    const M = this.meshes; let maxI = 0; const sim = G.S.sim; const nspeed = sim.npcSpeed ?? 1;
    for (const n of this.npcs) {
      const i = n.i; if (i >= this.cap) continue;
      if (!n.active) { for (const k in M) M[k].setMatrixAt(i, this.zero); continue; }
      maxI = i + 1; if (!freeze) this.think(n, dt * nspeed, pp, P);
      this.compose(n, freeze ? 0 : dt * nspeed);
    }
    for (const k in M) { M[k].count = maxI; M[k].instanceMatrix.needsUpdate = true; }
    this.updateBubbles(dt, pp);
  }
  think(n, dt, pp, P) {
    n.t -= dt; n.bubbleT -= dt; if (n.bubbleT <= 0) n.bubble = null;
    const dP = Math.hypot(n.x - pp.x, n.z - pp.z);
    // look at player occasionally if near & visible
    switch (n.state) {
      case 'walk': case 'venue': {
        if (!n.target || Math.hypot(n.target.x - n.x, n.target.z - n.z) < 1.2) {
          if (n.state === 'venue' && n.target) { n.active = false; G.econ.visit(n.venue.type); return; }
          this.pickTarget(n);
        }
        const a = Math.atan2(n.target.x - n.x, n.target.z - n.z); n.yaw += angDiff(n.yaw, a) * Math.min(1, dt * 5);
        let sp = n.speed * n.scale * (n.annoying && dP < 25 && !P.invisible ? 1.8 : 1); const dir = n.backwards ? -1 : 1;
        const nx = n.x + Math.sin(n.yaw) * sp * dt, nz = n.z + Math.cos(n.yaw) * sp * dt;
        if (this.blocked(nx, n.y, nz)) { n.target = null; n.yaw += Math.PI * 0.5; break; }
        n.x = nx; n.z = nz; n.y = this.groundY(n); n.pose = n.backwards ? 'walk' : 'walk';
        if (n.annoying && dP < 25 && !P.invisible) { n.target = { x: pp.x, z: pp.z }; if (Math.random() < dt * 0.3) this.say(n, pick(['قابلمه قلابی! 😝', 'هی! جادوگر بدلی!', 'منم بلدم! نگاه کن!', 'بوق بوق! 📢'])); }
        if (n.t < 0 && n.state === 'walk') { const r = Math.random(); if (r < 0.25) { n.state = 'talk'; n.t = rand(3, 7); if (dP < 30) this.say(n, this.line(n), 4); } else if (r < 0.32 && !n.zone) { n.state = 'idle'; n.t = rand(2, 5); } else if (r < 0.4 && n.magic) { n.state = 'wizard'; n.t = 2.5; } else n.t = rand(4, 10); }
        break; }
      case 'idle': case 'talk': if (n.t < 0) { n.state = n.zone ? (G.dim.zones.find(z => z.id === n.zone)?.dance ? 'dance' : 'walk') : 'walk'; n.t = rand(4, 10); } if (dP < 6 && !P.invisible) n.yaw += angDiff(n.yaw, Math.atan2(pp.x - n.x, pp.z - n.z)) * Math.min(1, dt * 3); break;
      case 'dance': if (n.zone && Math.random() < dt * 0.02) { n.target = null; } if (n.t < -30 && !n.zone && !G.S.world.partyMode) { n.state = 'walk'; n.t = 5; } if (n.zone) { n.yaw += dt * 0.3; } break;
      case 'surprised': case 'cheer': case 'film': if (n.t < 0) n.state = n.zone ? (n.zone === 'rap' ? 'cheer' : 'dance') : 'walk'; if (n.state === 'film' || n.state === 'surprised') n.yaw += angDiff(n.yaw, Math.atan2(pp.x - n.x, pp.z - n.z)) * Math.min(1, dt * 4); if (n.zone === 'rap') n.t = Math.max(n.t, 0.5); break;
      case 'request': {
        if (n.t < 0 || P.invisible) { n.req = null; n.state = 'walk'; break; }
        const a = Math.atan2(pp.x - n.x, pp.z - n.z); n.yaw += angDiff(n.yaw, a) * Math.min(1, dt * 6);
        if (dP > 2.6) { const sp = 3.2 * n.scale; const nx = n.x + Math.sin(n.yaw) * sp * dt, nz = n.z + Math.cos(n.yaw) * sp * dt; if (!this.blocked(nx, n.y, nz)) { n.x = nx; n.z = nz; n.y = this.groundY(n); } }
        if (!n.bubble && dP < 14) this.say(n, n.req.t, 5);
        break; }
      case 'wizard': if (n.t < 0) { n.state = 'walk'; const p = new THREE.Vector3(n.x + Math.sin(n.yaw) * 2, n.y, n.z + Math.cos(n.yaw) * 2); G.particles.emit(p.setY(n.y + 1), 25, { colors: [0xff80ab, 0xb388ff, 0x80d8ff], speed: 3, life: 1.2 }); if (G.S.world.wizardHouses && Math.random() < 0.15) G.magic.cast('house', true, { at: p, quiet: true }); else if (dP < 30 && Math.random() < 0.4) this.say(n, pick(['آبراکادابرا! ✨', 'جادوی کوچولوی من!', 'ببین قابلمه، منم بلدم!', 'گل ظاهر شو! 🌸'])); } break;
      case 'swim': n.x += Math.sin(n.yaw) * 0.8 * dt; n.z += Math.cos(n.yaw) * 0.8 * dt; n.yaw += dt * 0.3; { const z = G.dim.zones.find(z => z.id === n.zone); if (z) { n.x = clamp(n.x, z.min[0] + 1, z.max[0] - 1); n.z = clamp(n.z, z.min[2] + 1, z.max[2] - 1); n.y = z.water - 1.1; } } break;
    }
    if (n.zone && n.state === 'walk' && !n.target) this.pickTarget(n);
  }
  pickTarget(n) {
    if (n.zone) { const z = G.dim.zones.find(z => z.id === n.zone); if (z) { n.target = { x: rand(z.min[0] + 1, z.max[0] - 1), z: rand(z.min[2] + 1, z.max[2] - 1) }; return; } }
    if (n.sidewalk && G.dim.isCity?.(n.x, n.z)) {
      // walk along sidewalk ring of current block, sometimes cross to the next block
      const bx = Math.floor(n.x / 100) * 100, bz = Math.floor(n.z / 100) * 100; const corners = [[bx + 10, bz + 10], [bx + 90, bz + 10], [bx + 90, bz + 90], [bx + 10, bz + 90]];
      let ci = 0, bd = 1e9; corners.forEach((c, k) => { const d = Math.hypot(c[0] - n.x, c[1] - n.z); if (d < bd) { bd = d; ci = k; } });
      if (bd < 2 && Math.random() < 0.25) { const c = corners[ci]; const across = [[-20, 0], [0, -20], [20, 0], [0, 20]][Math.floor(Math.random() * 4)]; const tx = c[0] + across[0], tz = c[1] + across[1]; if (G.dim.isCity(tx, tz)) { n.target = { x: tx, z: tz }; return; } }
      const dir = n.i % 2 ? 1 : 3; const c = corners[(ci + (bd < 2 ? dir : 0)) % 4]; n.target = { x: c[0], z: c[1] }; return;
    }
    const a = rand(0, 6.28), d = rand(6, 25); n.target = { x: n.x + Math.cos(a) * d, z: n.z + Math.sin(a) * d };
  }
  blocked(x, y, z) { const out = this._b ||= []; G.dim.queryBoxes(x - 0.25, y + 0.3, z - 0.25, x + 0.25, y + 1.6, z + 0.25, out); return out.some(b => !b.trigger && b.max[1] > y + 0.6); }
  groundY(n) { let g = G.dim.heightAt(n.x, n.z); if (n.zone) { const z = G.dim.zones.find(z => z.id === n.zone); if (z) g = Math.max(g, z.min[1] + 0.15); } else { const out = this._b2 ||= []; G.dim.queryBoxes(n.x - 0.1, n.y - 1, n.z - 0.1, n.x + 0.1, n.y + 0.6, n.z + 0.1, out); for (const b of out) if (b.max[1] <= n.y + 0.6 && b.max[1] > g) g = b.max[1]; } return g; }
  compose(n, dt) {
    const M = this.meshes, i = n.i, s = n.scale; n.phase += dt * (n.state === 'walk' || n.state === 'venue' || n.state === 'request' ? 7 * (n.speed / 1.4) : 1);
    const T = G.time + i * 0.37, ph = n.phase, sin = Math.sin;
    let legL = 0, legR = 0, armLx = 0, armRx = 0, armLz = 0.08, armRz = -0.08, bob = 0, pitch = 0, spin = 0, hip = 0.95, headY = 0, phone = false, legSpread = 0;
    switch (n.state) {
      case 'walk': case 'venue': case 'request': legL = -sin(ph) * 0.55; legR = sin(ph) * 0.55; armLx = sin(ph) * 0.45; armRx = -sin(ph) * 0.45; bob = Math.abs(Math.cos(ph)) * 0.04; if (n.backwards) { legL = -legL; legR = -legR; } break;
      case 'talk': armRx = -0.6 + sin(T * 3) * 0.3; armLx = -0.3 + sin(T * 2.2) * 0.2; headY = sin(T) * 0.2; break;
      case 'dance': { const b = T * 7.5; const st = n.dance % 4; bob = Math.abs(sin(b)) * 0.1; if (st === 0) { armLx = -2.3 - sin(b) * 0.7; armRx = -2.3 + sin(b) * 0.7; } else if (st === 1) { armLz = 1.4 + sin(b) * 0.5; armRz = -1.4 + sin(b) * 0.5; spin = sin(b / 2) * 0.4; } else if (st === 2) { armRx = sin(b / 2) > 0 ? -2.8 : -0.2; armLz = 0.5; legL = sin(b) * 0.3; } else { spin = (T * 3) % 6.28; armLz = 1.5; armRz = -1.5; } break; }
      case 'surprised': armLx = armRx = -2.7; armLz = 0.5; armRz = -0.5; bob = Math.abs(sin(T * 9)) * 0.05; break;
      case 'cheer': armLz = 2.6 + sin(T * 12) * 0.3; armRz = -2.6 - sin(T * 12) * 0.3; bob = Math.abs(sin(T * 7)) * 0.12; break;
      case 'film': armRx = -1.5; phone = true; break;
      case 'wizard': armLx = armRx = -1.7 + sin(T * 20) * 0.08; break;
      case 'swim': pitch = 1.3; armLx = sin(T * 4) * 2.4 - 1.3; armRx = -sin(T * 4) * 2.4 - 1.3; legL = sin(T * 8) * 0.3; legR = -legL; break;
      default: armLz = 0.08 + sin(T * 1.8) * 0.02; armRz = -armLz;
    }
    if (n.req) { armRz = -2.5 + sin(T * 10) * 0.3; }
    this.e.set(pitch, n.yaw + spin, 0, 'YXZ'); this.q.setFromEuler(this.e); this.v.set(n.x, n.y + bob * s, n.z); this.s.set(s, s, s); this.base.compose(this.v, this.q, this.s);
    const put = (mesh, x, y, z, rx, rz, ry = 0) => { this.e.set(rx, ry, rz, 'XYZ'); this.loc.makeRotationFromEuler(this.e); this.loc.setPosition(x, y, z); this.m4.multiplyMatrices(this.base, this.loc); mesh.setMatrixAt(i, this.m4); };
    put(M.torso, 0, hip, 0, 0, 0); put(M.head, 0, hip + 0.64, 0, 0, 0, headY); put(M.hair, 0, hip + 0.64, 0, 0, 0, headY);
    if (n.colors.hair < 0) M.hair.setMatrixAt(i, this.zero);
    if (n.colors.hat >= 0) put(M.hat, 0, hip + 0.64, 0, 0, -0.1, headY); else M.hat.setMatrixAt(i, this.zero);
    put(M.armL, 0.29, hip + 0.56, 0, armLx, armLz); put(M.armR, -0.29, hip + 0.56, 0, armRx, armRz);
    if (phone) put(M.phone, -0.29, hip + 0.56, 0, armRx, armRz); else M.phone.setMatrixAt(i, this.zero);
    put(M.legL, 0.11, hip, 0, legL, 0); put(M.legR, -0.11, hip, 0, legR, 0);
    if (n.magic && Math.random() < 0.02) G.particles.emit(this.v.clone().setY(n.y + 2 * s), 1, { color: 0xd1a3ff, speed: 0.5, life: 1, size: 0.3 });
  }
  updateBubbles(dt, pp) {
    const cam = G.camera, list = [];
    for (const n of this.npcs) if (n.active && n.bubble) { const d = Math.hypot(n.x - pp.x, n.z - pp.z); if (d < 45) list.push([d, n.x, n.y + 2.3 * n.scale, n.z, n.bubble, n.req]); }
    if (G.chars) G.chars.bubbleList(list, pp);
    list.sort((a, b) => a[0] - b[0]);
    const v = this.v;
    this.bubbles.forEach((el, k) => {
      const b = list[k]; if (!b) { el.style.display = 'none'; return; }
      v.set(b[1], b[2], b[3]).project(cam); if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) { el.style.display = 'none'; return; }
      el.style.display = 'block'; if (el._t !== b[4]) { el.textContent = b[4]; el._t = b[4]; } el.classList.toggle('req', !!b[5]);
      el.style.transform = `translate(-50%,-100%) translate(${(v.x * 0.5 + 0.5) * innerWidth}px,${(-v.y * 0.5 + 0.5) * innerHeight}px)`;
    });
  }
}
