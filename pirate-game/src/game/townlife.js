// Town life: busy ports and lively beaches. Data-driven activities (world/townlife-data.js) acted out by pooled,
// geometry-sharing characters: strollers that shop, chat, gather at the tavern in the evening and go home at night,
// kids playing tag / ball / jump-rope, musicians (notes + little tunes), fishermen, porters, a painter, a juggler,
// a sweeper, elders feeding pigeons, a dog walker, vendors, beach-goers, swimmers and a night watchman with a lantern.
// People wave, kids tag along behind the hero for a bit, and the crowd cheers when the hero dances or brings treasure home.
//
// Cost control: everything is built during loading (no runtime model/material creation, no lights); towns sleep when
// the camera is far; activities tick every frame < 60 m, every 3rd frame < 120 m, every 6th < 220 m, not at all beyond;
// full models only within ~34 m (faces within 20 m; the radius shrinks to keep at most 14 × density full models, nearest
// first), instanced impostors to 140 m, a cap on animated skeletons per frame.
import * as THREE from 'three';
import { TOWNS, TL_TEXT } from '../world/townlife-data.js';
import { ISLANDS } from '../world/data.js';
import { REGION_TYPES } from '../world/regions/index.js';
import { makeChar, wardrobe, adultLook, Impostors, lodChar, lodBegin, setShown, makeProp, makeLantern, Dog, Pigeons, Bubbles } from './crowdkit.js';
import { charMaterial } from '../models/character.js';
import { clamp, wrapAngle } from '../core/util.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const rnd = (a, b) => a + Math.random() * (b - a);
const SCHED = { day: [7, 18.5], daylong: [6.5, 20.5], evening: [17.5, 23], night: [20.5, 6] };
export function inHours(when, h) { if (!when || when === 'always') return true; const w = Array.isArray(when) ? when : SCHED[when] || SCHED.daylong; return w[0] < w[1] ? h >= w[0] && h < w[1] : h >= w[0] || h < w[1]; }
const ANIM_CAP = 26; // full skeletons animated per frame (the rest catch up next frame with accumulated dt)
const NEAR = 60, MID = 120, FAR = 220;

// a thin rope/line between two points (unit cylinder along +y)
const _d = new THREE.Vector3();
function stretch(mesh, a, b) {
  _d.subVectors(b, a); const len = _d.length() || 0.001; mesh.position.copy(a); _q.setFromUnitVectors(_up, _d.multiplyScalar(1 / len)); mesh.quaternion.copy(_q); mesh.scale.set(1, len, 1);
}

// jump-rope: a thin tube whose 13 rings are rewritten in place (no allocation)
class Rope {
  constructor(color = 0xd1442f) {
    const N = 13, S = 4; this.N = N; this.S = S;
    const pos = new Float32Array(N * S * 3), col = new Float32Array(N * S * 3); const c = new THREE.Color(color);
    for (let i = 0; i < N * S; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    const idx = []; for (let i = 0; i < N - 1; i++) for (let s = 0; s < S; s++) { const a = i * S + s, b = i * S + ((s + 1) % S), c2 = a + S, d = b + S; idx.push(a, c2, b, b, c2, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx);
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N * S * 3), 3)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4);
    this.mesh = new THREE.Mesh(g, charMaterial()); this.mesh.castShadow = false; this.mesh.frustumCulled = false; this.pos = pos;
  }
  // endpoints in the mesh's local frame (x axis), rope swings round the x axis with phase ph
  set(half, y, ph, R = 0.92) {
    const { N, S, pos } = this; const n = this.mesh.geometry.attributes.normal.array; const w = 0.018;
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1); const x = -half + u * half * 2; const k = Math.sin(u * Math.PI); const cy = y + Math.cos(ph) * R * k, cz = Math.sin(ph) * R * k;
      for (let s = 0; s < S; s++) { const a = (s / S) * Math.PI * 2; const j = (i * S + s) * 3; const oy = Math.cos(a), oz = Math.sin(a); pos[j] = x; pos[j + 1] = cy + oy * w; pos[j + 2] = cz + oz * w; n[j] = 0; n[j + 1] = oy; n[j + 2] = oz; }
    }
    this.mesh.geometry.attributes.position.needsUpdate = true; this.mesh.geometry.attributes.normal.needsUpdate = true;
  }
}

export class TownLife {
  constructor(game) {
    this.name = 'townlife'; this.game = game; this.towns = []; this.actors = []; this.all = []; this.extra = []; this.folkReq = [];
    this.frame = 0; this.cheerT = 0; this.reactCD = 0; this.greetCD = 0; this.ready = false; this.awake = 0; this.animated = 0;
    this.stats = { persons: 0, full: 0, imp: 0, ticks: 0 };
  }

  // ---------- API ----------
  /** npcs.addTownsfolk() hands its strollers to town life (they become pooled, schedule-aware strollers) */
  adoptFolk(count, points, spots, seed) { this.folkReq.push({ count, points, spots, seed }); return true; }
  /** add a town at load time (see world/townlife-data.js for the format) */
  addTown(def) { if (this.ready) this.buildTown(def); else this.extra.push(def); }
  /** resolve a town-local position to world { x, z, rot } */
  resolve(townId, at = [0, 0], rot = 0) { const T = this.towns.find((t) => t.id === townId); return T ? this.toWorld(T, at, rot) : null; }
  bubble(group, text, dur) { this.bubbles?.show(group, text, dur); }
  /** fn(imp, cam, dt) runs every outdoor frame while the shared impostor batch is open (named NPCs use it for far LOD) */
  addFeed(fn) { (this.feeds = this.feeds || []).push(fn); }

  // ---------- build (loading screen) ----------
  async init(step) {
    const g = this.game; this.root = new THREE.Group(); this.root.name = 'townlife'; g.scene.add(this.root);
    this.imp = new Impostors(g.scene, 260); this.bubbles = new Bubbles(12);
    const defs = [...TOWNS];
    for (const isl of ISLANDS) { const R = REGION_TYPES[isl.type]; if (R?.townlife) defs.push({ id: isl.id + 'Life', island: isl.id, r: isl.r + 20, ...R.townlife }); }
    defs.push(...this.extra); this.extra = [];
    let i = 0;
    for (const def of defs) { try { this.buildTown(def); } catch (e) { console.warn('townlife', def.id, e); } if (++i % 4 === 0) await step?.(0.8 + 0.1 * (i / defs.length), 'جمع شدن مردم توی بندر...'); }
    this.ready = true;
    // prepare (and warm) the shared prop & character materials so nothing compiles mid-game
    this.warm();
  }
  warm() {
    // impostor + prop materials are compiled with the first rendered frame (all exist from the start, just empty)
    for (const im of this.imp.parts) im.visible = true;
  }
  island(id) { return this.game.world.islandById(id); }
  frameOf(T) {
    const g = this.game; const W = g.world; const isl = this.island(T.island); const A = T.anchor;
    if (!A) return { x: 0, z: 0, yaw: 0, abs: true };
    if (A.landmark) { const L = isl?.landmarks?.[A.landmark]; if (L) return { x: L.x, z: L.z, yaw: L.yaw || 0 }; }
    if (A.shore && isl) { const s = W.shorePoint(isl, isl.x + A.shore[0] * isl.r * 2, isl.z + A.shore[1] * isl.r * 2, 0.6); const k = A.inland ?? 6; return { x: s.x + s.dx * k, z: s.z + s.dz * k, yaw: Math.atan2(s.dx, s.dz) }; }
    return { x: isl?.x || 0, z: isl?.z || 0, yaw: 0 };
  }
  toWorld(T, at, rot = 0) {
    const F = T.frame; if (F.abs) return { x: at[0], z: at[1], rot };
    const c = Math.cos(F.yaw), s = Math.sin(F.yaw); // local +z = (sin yaw, cos yaw), local +x = (cos yaw, -sin yaw)
    return { x: F.x + at[0] * c + at[1] * s, z: F.z - at[0] * s + at[1] * c, rot: F.yaw + rot };
  }
  ground(x, z, y = null) {
    const g = this.game; const h = g.terrain.heightAt(x, z); const top = (y ?? Math.max(h, 0) + 3.6) + 0.6;
    return Math.max(h, g.world.colliders.groundAt(x, z, top, 0.2));
  }
  water(x, z) { return this.game.ocean?.heightAt?.(x, z) ?? 0; }

  buildTown(def) {
    const g = this.game; const isl = this.island(def.island); if (!isl) return;
    const T = { ...def, isl, actors: [], persons: [], props: [], homes: [], exits: [], gather: [], spots: [], awake: false, cx: isl.x, cz: isl.z, r: def.r || isl.r + 20 };
    T.frame = this.frameOf(T);
    if (!T.frame.abs) { T.cx = T.frame.x; T.cz = T.frame.z; T.r = Math.min(T.r, 90); }
    else if (def.id === 'port') { T.cx = -35; T.cz = 270; } else if (def.id === 'port2') { T.cx = 1280; T.cz = -1490; }
    const W = g.world; const wp = (p) => { const q = this.toWorld(T, p); return { x: q.x, z: q.z }; };
    T.homes = (def.homes || []).map(wp); T.exits = (def.exits || []).map(wp); T.gather = (def.gather || []).map(wp);
    for (const h of W.homes || []) if (h.town === def.id) T.homes.push({ x: h.x, z: h.z, rot: h.rot });
    if (def.id === 'port') { const tv = W.interactables.find((it) => it.id === 'door:tavern'); if (tv) T.homes.push({ x: tv.x, z: tv.z }); }
    this.towns.push(T);
    // strollers handed over by npcs.addTownsfolk (port towns): their street points and hang-out spots
    const req = this.folkReq.find((q) => !q.used && q.points[0] && Math.hypot(q.points[0].x - T.cx, q.points[0].z - T.cz) < T.r);
    if (req) { req.used = true; T.points = req.points; T.spots = req.spots.filter((s) => !s.busy); }
    for (const a of def.acts || []) { const K = KINDS[a.k]; if (!K) continue; try { this.addActor(T, a, K); } catch (e) { console.warn('townlife act', def.id, a.k, e); } }
    // reserve bench spots taken by elders
    for (const A of T.actors) if (A.def.bench) { let best = null, bd = 2.5; for (const s of T.spots) { const d = Math.hypot(s.x - A.x, s.z - A.z); if (d < bd) { bd = d; best = s; } } if (best) { best.busy = true; best.reserved = true; A.x = best.x; A.z = best.z; A.rot = best.rot ?? A.rot; A.y = best.y; } }
    if (req) { const n = def.strollers || (def.id === 'port' ? 26 : 9); for (let i = 0; i < n; i++) this.addActor(T, { k: 'stroll', i, seed: req.seed, kid: i % 4 === 3, rank: (i + 0.5) / n, owl: i % 4 === 1, when: i % 4 === 1 ? [6, 1.5] : [6, 22.5] }, KINDS.stroll); }
    for (const P of T.persons) this.all.push(P);
  }
  addActor(T, def, K) {
    const w = this.toWorld(T, def.at || def.path?.[0] || [0, 0], def.rot || 0);
    let rot = w.rot; if (def.face) { const f = this.toWorld(T, def.face); rot = Math.atan2(f.x - w.x, f.z - w.z); }
    const A = { town: T, def, K, kind: def.k, x: w.x, z: w.z, y: null, rot, rank: def.rank ?? 0.5, when: def.when || 'daylong', cond: def.cond || null, people: [], props: [], st: {}, presence: 'away', want: false, acc: 0, d2: 1e9, path: def.path ? def.path.map((p) => { const q = this.toWorld(T, p); return { x: q.x, z: q.z }; }) : null };
    A.y = this.ground(A.x, A.z);
    K.setup(A, this);
    for (const P of A.people) { P.A = A; T.persons.push(P); if (P.px === undefined) { P.px = P.x; P.pz = P.z; } }
    T.actors.push(A); this.actors.push(A);
    return A;
  }
  person(A, look, o = {}) {
    const ch = makeChar(look, 'townlife'); ch.group.name = 'tl:' + A.kind;
    const P = { ch, x: A.x, y: A.y, z: A.z, h: A.rot, anim: 'idle', spd: 0, yOff: 0, fade: 1, hidden: true, kid: !!look.kid, animAcc: 0, ov: null, imp: 0, seated: false, noReact: false, social: false, bubbleCD: rnd(4, 14), greetCD: 0, ...o };
    A.people.push(P); return P;
  }
  prop(A, name, x, y, z, rot = 0, o = {}) {
    const m = makeProp(name, o); m.position.set(x, y, z); m.rotation.y = rot; m.updateMatrix(); m.matrixAutoUpdate = !!o.dynamic; A.props.push(m); return m;
  }
  attach(P, name, joint, pos, rot = [0, 0, 0], scale = 1) {
    const m = makeProp(name); m.position.set(pos[0], pos[1], pos[2]); m.rotation.set(rot[0], rot[1], rot[2]); if (scale !== 1) m.scale.setScalar(scale); (joint === 'group' ? P.ch.group : P.ch[joint]).add(m); return m;
  }

  // ---------- helpers for kinds ----------
  walk(P, tx, tz, spd, dt, near) {
    if (P.ov) { P.spd = 0; return false; }
    const dx = tx - P.x, dz = tz - P.z; const d = Math.hypot(dx, dz);
    if (d < 0.3) { P.spd = 0; P.spdR = Math.min(P.spdR || 0, 0.45); return true; }
    const want = Math.atan2(dx, dz); const err = wrapAngle(want - P.h); P.h += clamp(err, -dt * 5, dt * 5);
    // set off gently (a few steps to reach pace) and ease into the last half metre instead of sliding to a stop
    const k = Math.max(0.15, Math.cos(err)); P.spdR = Math.min(spd, (P.spdR || 0) + dt * 3.2);
    const s = Math.min(spd * k, P.spdR, 0.35 + d * 1.6, d / Math.max(dt, 0.001));
    P.x += Math.sin(P.h) * s * dt; P.z += Math.cos(P.h) * s * dt; P.spd = s;
    if (near) {
      const g = this.game; const pl = g.player.pos; const pd = Math.hypot(P.x - pl.x, P.z - pl.z);
      if (pd < 1.1 && g.mode === 'foot') { P.x += (P.x - pl.x) / (pd || 1) * 0.06; P.z += (P.z - pl.z) / (pd || 1) * 0.06; }
      if (P.collide) { _v.set(P.x, P.y, P.z); if (g.world.colliders.push(_v, 0.32, 1.6, 0.45)) { P.bumped = (P.bumped || 0) + dt; } P.x = _v.x; P.z = _v.z; }
    }
    P.y = this.ground(P.x, P.z, P.y);
    return false;
  }
  face(P, x, z, dt, rate = 5) { const want = Math.atan2(x - P.x, z - P.z); P.h += clamp(wrapAngle(want - P.h), -dt * rate, dt * rate); }
  say(P, text, dur = 3) { if (P.ch.group.parent && P.ch._lod === 0) this.bubbles.show(P.ch.group, text, dur, P.seated ? 1.75 : P.kid ? 1.65 : 2.25); }
  chatter(P, list, chance) { P.bubbleCD -= 1; if (P.bubbleCD <= 0 && Math.random() < chance) { P.bubbleCD = rnd(10, 22); this.say(P, pick(list)); return true; } return false; }
  sfx(name, x, y, z, vol = 1) {
    const g = this.game; const c = g.camera.position; const dx = x - c.x, dz = z - c.z; const d = Math.hypot(dx, dz, y - c.y); if (d > 60) return;
    _v.set(1, 0, 0).applyQuaternion(g.camera.quaternion); const pan = d > 0.5 ? clamp((dx * _v.x + dz * _v.z) / d, -1, 1) * 0.7 : 0;
    g.audio?.play?.(name, { distance: d, pan, volume: vol });
  }
  playerNear(x, z, r) { const g = this.game; if (g.mode !== 'foot' || g.inInterior) return false; const p = g.player.pos; return Math.abs(p.x - x) < r && Math.abs(p.z - z) < r && Math.hypot(p.x - x, p.z - z) < r; }
  nearestHome(T, x, z) { const L = T.homes.length ? T.homes : T.exits; let best = null, bd = 1e9; for (const h of L) { const d = Math.hypot(h.x - x, h.z - z); if (d < bd) { bd = d; best = h; } } return best; }

  // ---------- reactions ----------
  react(x, z, r, anims, texts, dur = 3.5, maxBubbles = 3) {
    let n = 0;
    for (const P of this.all) {
      if (P.hidden || P.noReact || P.leave || P.arrive || P.ch._lod !== 0) continue; const d = Math.hypot(P.x - x, P.z - z); if (d > r) continue;
      P.ov = { anim: P.seated ? (P.seatedCheer || null) : pick(anims), t: dur * rnd(0.8, 1.2), fx: x, fz: z };
      if (texts && n < maxBubbles && Math.random() < 0.6) { n++; this.say(P, pick(texts), 2.6); }
    }
    return n;
  }
  onGameEvent(type) {
    const g = this.game; if (!this.ready || g.inInterior) return;
    if (type === 'dance' && this.reactCD <= 0) {
      const p = g.player.pos; const n = this.react(p.x, p.z, 16, ['cheer', 'clap', 'dance', 'clap'], TL_TEXT.cheer, 4);
      if (n || this.countNear(p.x, p.z, 16) > 1) { this.reactCD = 6; this.sfx('cheer', p.x, p.y, p.z, 0.45); }
    }
  }
  countNear(x, z, r) { let n = 0; for (const P of this.all) if (!P.hidden && !P.noReact && P.ch._lod === 0 && Math.hypot(P.x - x, P.z - z) < r) n++; return n; }
  checkTreasure() {
    const g = this.game; const S = g.state; const f = S.story.flags; const tr = S.stats.treasures || 0;
    if (f.tlTreasures === undefined) f.tlTreasures = tr;
    if (tr <= f.tlTreasures || g.mode !== 'foot' || g.inInterior) return;
    const loc = g.location(); if (!loc.port) return;
    const p = g.player.pos; if (this.countNear(p.x, p.z, 30) < 2) return;
    f.tlTreasures = tr;
    this.react(p.x, p.z, 30, ['cheer', 'clap', 'cheer'], TL_TEXT.treasure, 5, 4);
    g.particles.confetti?.(_v.set(p.x, p.y + 3, p.z), 0.8); this.sfx('cheer', p.x, p.y, p.z, 0.6); g.say?.('مردم بندر برات دست می‌زنن! 🎉', 3);
  }

  // ---------- schedule / presence ----------
  wanted(A, h, dens) {
    if (A.rank >= dens + 1e-6) return false; if (!inHours(A.when, h)) return false;
    if (A.cond) { const f = this.game.state?.story?.flags || {}; if (A.cond.startsWith('flag:') && !f[A.cond.slice(5)]) return false; }
    return true;
  }
  setPresence(A, want, animate) {
    const T = A.town;
    if (want) {
      A.presence = 'in'; A.K.reset?.(A, this);
      const home = animate ? this.nearestHome(T, A.x, A.z) : null;
      for (const P of A.people) {
        P.hidden = false; P.leave = null; P.ov = null; P.fade = 1; P.ch.group.scale.setScalar(1);
        if (home && !P.noWalk) { P.x = home.x + rnd(-0.5, 0.5); P.z = home.z + rnd(-0.5, 0.5); P.y = this.ground(P.x, P.z); P.arrive = { x: P.px, z: P.pz }; P.fade = 0.05; }
        else { P.arrive = null; if (!P.mobile) { P.x = P.px; P.z = P.pz; } P.y = P.py ?? this.ground(P.x, P.z); }
      }
      for (const m of A.props) setShown(m, T.awake, this.root);
    } else {
      const home = animate ? this.nearestHome(T, A.x, A.z) : null;
      if (home) { A.presence = 'leaving'; for (const P of A.people) { if (P.hidden) continue; P.arrive = null; P.ov = null; P.seated = false; const hx = home.x + rnd(-0.4, 0.4), hz = home.z + rnd(-0.4, 0.4); P.leave = { x: hx, z: hz }; } A.K.leave?.(A, this); }
      else { A.presence = 'away'; for (const P of A.people) this.hide(P); A.K.leave?.(A, this); }
    }
  }
  hide(P) { P.hidden = true; P.leave = null; P.arrive = null; setShown(P.ch, false); this.bubbles.hide(P.ch.group); P.ch._lod = 2; }

  // ---------- update ----------
  update(dt) {
    const g = this.game; if (!this.ready) return;
    const inside = !!g.inInterior; this.root.visible = !inside;
    if (inside) { if (this.imp.n) { this.imp.begin(); this.imp.end(); } return; }
    this.frame++; this.bubbles.update(dt); this.reactCD = Math.max(0, this.reactCD - dt);
    const cam = g.camera.position; const h = g.sky?.hour ?? 12; const dens = g.quality?.density ?? 1;
    if (this.frame % 30 === 0 && g.mode !== 'title') this.checkTreasure();
    this.imp.begin(); lodBegin(dens); this.animated = 0; let full = 0;
    for (const T of this.towns) {
      const dT = Math.hypot(cam.x - T.cx, cam.z - T.cz); const awake = dT < T.r + 170;
      if (awake !== T.awake) { T.awake = awake; for (const A of T.actors) for (const m of A.props) setShown(m, awake && A.presence !== 'gone', this.root); if (!awake) for (const P of T.persons) if (!P.hidden) { setShown(P.ch, false); P.ch._lod = 2; } }
      if (!awake) continue;
      for (const A of T.actors) {
        const want = this.wanted(A, h, dens);
        A.d2 = (A.x - cam.x) ** 2 + (A.z - cam.z) ** 2;
        // wanderers can roam far from their actor's anchor: tier by whichever is nearer (else a stroller near the
        // camera but far from its anchor would never tick and walk on the spot)
        const R0 = A.people[0]; if (R0 && R0.mobile && !R0.hidden) { const dp = (R0.x - cam.x) ** 2 + (R0.z - cam.z) ** 2; if (dp < A.d2) A.d2 = dp; }
        const d = Math.sqrt(A.d2);
        if (want !== A.want || (want && A.presence === 'away') || (!want && A.presence === 'in')) { A.want = want; if ((want && A.presence !== 'in') || (!want && A.presence === 'in')) this.setPresence(A, want, d < 70 && this.frame > 5); }
        if (A.presence === 'away') continue;
        // tiered activity ticks
        A.acc += dt; const every = d < NEAR ? 1 : d < MID ? 3 : d < FAR ? 6 : 0;
        if (every && (this.frame + A.rank * 977) % every < 1) { const step = Math.min(A.acc, 0.5); A.acc = 0; this.tickActor(A, step, d < NEAR); }
        else if (!every) A.acc = Math.min(A.acc, 2);
      }
      // place + level of detail for every person in this town
      for (const P of T.persons) {
        if (P.hidden) continue;
        const d2 = (P.x - cam.x) ** 2 + (P.z - cam.z) ** 2;
        const lod = lodChar(this.imp, P.ch, d2, P.x, P.y + P.yOff, P.z, P.h, this.root, P.spd > 0.2 ? Math.abs(Math.sin(this.frame * 0.25 + P.x)) * 0.05 : 0, P.imp);
        if (lod !== 0) { P.animAcc = 0; continue; }
        full++;
        const G = P.ch.group; G.position.set(P.x, P.y + P.yOff, P.z); G.rotation.y = P.h;
        if (P.fade < 1 || G.scale.x !== P.fade) G.scale.setScalar(Math.max(0.02, P.fade));
        P.animAcc += dt;
        if (this.animated < ANIM_CAP || P.animAcc > 0.25) { this.animated++; P.ch.play(P.ov?.anim || P.anim); P.ch.update(P.animAcc, P.spd); P.animAcc = 0; }
      }
    }
    if (this.feeds) for (const f of this.feeds) f(this.imp, cam, dt);
    this.imp.end(); this.stats.full = full; this.stats.imp = this.imp.n;
  }
  tickActor(A, dt, near) {
    const g = this.game; this.stats.ticks++;
    // overrides (waves / cheers) count down; arrivals & departures walk first
    let busy = false;
    for (const P of A.people) {
      if (P.hidden) continue;
      if (P.ov) { P.ov.t -= dt; this.face(P, P.ov.fx, P.ov.fz, dt, 6); P.spd = 0; if (P.ov.t <= 0) P.ov = null; }
      if (P.leave) {
        busy = true; P.seated = false; P.yOff = 0; P.imp = 0;
        if (this.walk(P, P.leave.x, P.leave.z, P.kid ? 1.8 : 1.3, dt, near)) { P.anim = 'idle'; P.fade -= dt * 2.2; if (P.fade <= 0) this.hide(P); } else P.anim = 'walk';
        continue;
      }
      if (P.arrive) {
        busy = true; P.fade = Math.min(1, P.fade + dt * 2.5);
        if (this.walk(P, P.arrive.x, P.arrive.z, P.kid ? 1.8 : 1.35, dt, near)) { P.arrive = null; P.fade = 1; } else P.anim = 'walk';
      }
      P.greetCD = Math.max(0, P.greetCD - dt);
    }
    if (A.presence === 'leaving') { if (A.people.every((P) => P.hidden)) A.presence = 'away'; return; }
    if (!busy || A.K.always) A.K.tick(A, dt, this, near);
    // greetings: social people wave at the hero walking by
    if (near) for (const P of A.people) {
      if (!P.social || P.hidden || P.ov || P.arrive || P.greetCD > 0 || P.ch._lod !== 0) continue;
      if (this.playerNear(P.x, P.z, 3.6)) { const pl = g.player.pos; P.greetCD = 25; P.ov = { anim: P.seated ? null : 'wave', t: 1.8, fx: pl.x, fz: pl.z }; if (Math.random() < 0.7) this.say(P, pick(g.sky.night > 0.5 ? TL_TEXT.helloNight : TL_TEXT.hello), 2.6); }
    }
  }

  // ---------- system hooks ----------
  onStart() { const S = this.game.state; if (S?.story?.flags && S.story.flags.tlTreasures === undefined) S.story.flags.tlTreasures = S.stats?.treasures || 0; this.resetAll(); }
  load() { this.onStart(); }
  reset() { this.resetAll(); }
  resetAll() { for (const A of this.actors) { A.want = false; if (A.presence !== 'away') { A.presence = 'away'; for (const P of A.people) this.hide(P); } } }
  save() {}
  markers() { return []; }
  debugInfo() { let shown = 0; for (const P of this.all) if (!P.hidden) shown++; return { towns: this.towns.length, actors: this.actors.length, persons: this.all.length, present: shown, full: this.stats.full, impostors: this.stats.imp, awake: this.towns.filter((t) => t.awake).map((t) => t.id) }; }
}

// ======================================================================= activity kinds
// setup(A, sys): build the people & props (load time). tick(A, dt, sys, near): act (tiered by distance).
// Each person's post (px, pz) is where it walks to after coming out of a door; `mobile` people keep their own position.
const KINDS = {};
const ring = (A, i, n, r, sys, face = true) => { const a = A.rot + (i / n) * Math.PI * 2; const x = A.x + Math.sin(a) * r, z = A.z + Math.cos(a) * r; return { x, z, h: face ? Math.atan2(A.x - x, A.z - z) : a }; };
const lookFor = (kind, i) => wardrobe(kind, i);

// ---- strollers: wander, shop, sit, chat; evening at the tavern / fountain; home at night; kids tag along
KINDS.stroll = {
  setup(A, sys) {
    const d = A.def; const T = A.town; const i = d.i;
    const look = d.kid ? lookFor('kid', i + (d.seed || 0)) : adultLook(i * 3 + (d.seed || 0));
    const P = sys.person(A, look, { social: true, mobile: true, collide: true, speed: d.kid ? 1.9 : rnd(1.2, 1.5) });
    const p = T.points[(i * 7) % T.points.length]; P.x = p.x + rnd(-1.5, 1.5); P.z = p.z + rnd(-1.5, 1.5); P.y = sys.ground(P.x, P.z); P.px = P.x; P.pz = P.z;
    A.st = { state: 'walk', t: 0, dur: 0, tx: P.x, tz: P.z, spot: null, partner: null, follow: 0, followCD: rnd(5, 20) };
    if (i % 5 === 1) sys.attach(P, i % 2 ? 'basket' : 'bag', 'handL', [0, 0, 0]);
    this.pick(A, sys);
  },
  reset(A) { A.st.state = 'walk'; A.st.t = 0; if (A.st.spot) { A.st.spot.busy = false; A.st.spot = null; } },
  leave(A) { this.reset(A); },
  pick(A, sys) {
    const s = A.st; const T = A.town; const P = A.people[0]; const h = sys.game.sky?.hour ?? 12;
    const evening = h >= 18 && h < 23.5 || h < 1.5;
    if (evening && T.gather.length && Math.random() < 0.75) { const q = pick(T.gather); s.tx = q.x + rnd(-1.8, 1.8); s.tz = q.z + rnd(-1.8, 1.8); s.gather = true; s.spot = null; return; }
    s.gather = false;
    if (Math.random() < 0.3 && T.spots.length) { const sp = pick(T.spots); if (!sp.busy) { s.tx = sp.x; s.tz = sp.z; s.spot = sp; sp.busy = true; return; } }
    let best = null, bd = 1e9; for (let k = 0; k < 6; k++) { const p = pick(T.points); const dd = Math.abs(Math.hypot(p.x - P.x, p.z - P.z) - 28); if (dd < bd) { bd = dd; best = p; } }
    s.tx = best.x + rnd(-2, 2); s.tz = best.z + rnd(-2, 2); s.spot = null;
  },
  tick(A, dt, sys, near) {
    const s = A.st; const P = A.people[0]; const g = sys.game; s.t += dt; P.seated = false; P.yOff = 0; P.imp = 0; s.followCD -= dt;
    // a kid spots the hero and tags along for a bit
    if (P.kid && s.state !== 'follow' && s.followCD <= 0 && near && sys.playerNear(P.x, P.z, 5.5)) { s.followCD = 45; if (Math.random() < 0.6) { this.release(A); s.state = 'follow'; s.t = 0; s.dur = rnd(7, 11); sys.say(P, pick(TL_TEXT.kidFollow)); } }
    if (s.state === 'follow') {
      const pl = g.player; const f = pl.heading ?? 0; const tx = pl.pos.x - Math.sin(f) * 2.2 + Math.cos(f) * 1.1, tz = pl.pos.z - Math.cos(f) * 2.2 - Math.sin(f) * 1.1;
      const dd = Math.hypot(tx - P.x, tz - P.z);
      if (g.mode !== 'foot' || s.t > s.dur || dd > 25) { s.state = 'idle'; s.t = 0; s.dur = 2; P.ov = { anim: 'wave', t: 1.6, fx: pl.pos.x, fz: pl.pos.z }; sys.say(P, pick(TL_TEXT.kidBye)); return; }
      if (dd > 0.8) { sys.walk(P, tx, tz, dd > 4 ? 4.2 : 2.4, dt, near); P.anim = P.spd > 2.6 ? 'run' : 'walk'; } else { P.spd = 0; P.anim = 'idle'; sys.face(P, pl.pos.x, pl.pos.z, dt); }
      return;
    }
    if (s.state === 'walk') {
      if (sys.walk(P, s.tx, s.tz, P.speed, dt, near)) {
        const sp = s.spot;
        if (sp) { s.state = sp.kind === 'bench' ? 'sit' : sp.kind === 'shop' ? 'shop' : 'look'; P.h = sp.rot ?? P.h; if (sp.y !== undefined) P.y = sp.y; s.dur = rnd(6, 14); }
        else if (s.gather) { s.state = 'gather'; s.dur = rnd(14, 30); }
        else { s.state = 'idle'; s.dur = rnd(1, 3.5); }
        s.t = 0;
      } else { P.anim = 'walk'; if (P.bumped > 1.2) { P.bumped = 0; this.release(A); this.pick(A, sys); } }
      // meet someone → chat
      if (near && Math.random() < dt * 0.12) for (const O of A.town.persons) { if (O === P || O.A.kind !== 'stroll' || O.A.st.state !== 'walk' || O.hidden) continue; if (Math.abs(O.x - P.x) < 2.4 && Math.abs(O.z - P.z) < 2.4) { this.chat(A, O.A, sys); break; } }
      return;
    }
    P.spd = 0; // standing still (chatting, shopping, looking...): no walking speed left over for the animation
    if (s.state === 'sit') { P.anim = 'sit'; P.seated = true; P.imp = 1; }
    else if (s.state === 'shop') P.anim = 'shop';
    else if (s.state === 'chat') { P.anim = Math.sin(s.t * 0.9 + P.x) > 0.6 ? 'laugh' : 'talk'; P.ch.talking = Math.sin(s.t * 1.3 + (s.flip ? 2 : 0)) > 0; if (s.partner) sys.face(P, s.partner.people[0].x, s.partner.people[0].z, dt); }
    else if (s.state === 'gather') {
      const music = sys.musicNear(P.x, P.z, 14); const ph = Math.sin(s.t * 0.4 + P.px);
      P.anim = music && ph > 0.1 ? 'dance' : ph > 0.6 ? 'laugh' : ph > -0.3 ? 'talk' : music ? 'clap' : 'idle'; P.ch.talking = P.anim === 'talk';
    } else P.anim = 'idle';
    if (s.t > s.dur) { P.ch.talking = false; this.release(A); s.state = 'walk'; this.pick(A, sys); }
  },
  release(A) { const s = A.st; if (s.spot && !s.spot.reserved) s.spot.busy = false; s.spot = null; if (s.partner) { s.partner.st.partner = null; if (s.partner.st.state === 'chat') s.partner.st.t = s.partner.st.dur; s.partner = null; } },
  chat(A, B, sys) {
    const a = A.st, b = B.st; a.state = b.state = 'chat'; a.t = b.t = 0; a.dur = b.dur = rnd(5, 11); a.partner = B; b.partner = A; a.flip = false; b.flip = true;
    const P = A.people[0], Q = B.people[0]; P.h = Math.atan2(Q.x - P.x, Q.z - P.z); Q.h = P.h + Math.PI;
    if (Math.random() < 0.5) sys.say(P, pick(['😄', '💬', '🎵', '😂', '👋', '❤️', '🐟', '⛵']), 2.4);
  },
};

// ---- musicians (tar / ney / daf / tombak) with a little audience, floating notes and tunes
const INST = {
  tar: { joint: 'spine', pos: [0.02, 0.33, 0.24], rot: [0, 0, -0.42], tune: 'tuneLute' },
  ney: { joint: 'handR', pos: [0.02, -0.05, 0.02], rot: [-0.35, 0.25, 0], tune: 'tuneFlute' },
  daf: { joint: 'handL', pos: [0.06, -0.08, 0.12], rot: [0.2, 0.8, 0], tune: 'drumBeat' },
  tombak: { joint: 'spine', pos: [0, -0.08, 0.36], rot: [0.5, 0, 0], tune: 'drumBeat' },
};
KINDS.musician = {
  setup(A, sys) {
    const d = A.def; const I = INST[d.inst] || INST.tar;
    const look = wardrobe(d.inst === 'tombak' ? 'man' : d.inst === 'daf' ? 'woman' : d.inst === 'ney' ? 'elder' : 'man', d.inst === 'tar' ? 5 : d.inst === 'tombak' ? 3 : d.inst === 'daf' ? 6 : 1);
    const P = sys.person(A, look, { anim: d.inst, social: false }); P.ch.seated = !!d.seated;
    if (d.seated || d.inst === 'tombak') { sys.prop(A, 'stool', A.x - Math.sin(A.rot) * 0.05, A.y, A.z - Math.cos(A.rot) * 0.05, A.rot); P.ch.seated = true; P.seated = true; P.imp = 1; P.yOff = 0.06; P.seatedCheer = null; }
    sys.attach(P, d.inst, I.joint, I.pos, I.rot);
    if (d.inst === 'tar' || d.inst === 'daf') sys.prop(A, 'basket', A.x + Math.sin(A.rot + 1.2) * 0.9, A.y + 0.2, A.z + Math.cos(A.rot + 1.2) * 0.9, 0);
    for (let i = 0; i < (d.audience || 0); i++) { const r = ring(A, i + 0.5, 6, 3.2, sys); const L = i % 2 ? wardrobe('kid', i + 2) : adultLook(i + 11); const Q = sys.person(A, L, { social: true }); Q.x = Q.px = r.x; Q.z = Q.pz = r.z; Q.h = r.h + rnd(-0.3, 0.3); Q.y = sys.ground(r.x, r.z); }
    A.st = { t: rnd(0, 20), noteT: 0, tuneT: rnd(0, 3) };
  },
  tick(A, dt, sys, near) {
    const s = A.st; s.t += dt; const P = A.people[0]; const d = A.def; const song = s.t % 34 < 28; // short breaks between songs
    P.anim = song ? d.inst : P.seated ? 'sit' : 'idle'; P.ch.seated = P.seated; P.h = A.rot; A.playing = song;
    for (let i = 1; i < A.people.length; i++) { const Q = A.people[i]; const k = Math.sin(s.t * 0.5 + i * 2); Q.anim = !song ? (k > 0 ? 'clap' : 'talk') : Q.kid && k > 0.2 ? 'dance' : k > 0.7 ? 'clap' : 'idle'; sys.face(Q, P.x, P.z, dt, 3); }
    if (!near || !song || P.ch._lod !== 0) return;
    s.noteT -= dt; if (s.noteT <= 0) { s.noteT = rnd(0.5, 0.9); sys.game.particles.notes?.(_v.set(P.x, P.y + (P.seated ? 1.6 : 2.0), P.z)); }
    s.tuneT -= dt; if (s.tuneT <= 0) { s.tuneT = rnd(2.4, 3.6); sys.sfx((INST[d.inst] || INST.tar).tune, P.x, P.y + 1.5, P.z, 0.55); }
  },
};
TownLife.prototype.musicNear = function (x, z, r) { for (const A of this.actors) if (A.kind === 'musician' && A.playing && A.presence === 'in' && Math.abs(A.x - x) < r && Math.abs(A.z - z) < r) return true; return false; };

// ---- juggler with a ring of spectators
KINDS.juggler = {
  setup(A, sys) {
    const P = sys.person(A, { skin: 0xeab38f, hair: 0xd9a441, hairStyle: 'messy', hat: 'beret', shirt: 0xffffff, stripes: 0xd1442f, pants: 0x2f80c8, scarf: 0xf2c14e }, { anim: 'juggle' });
    A.balls = [0, 1, 2].map((i) => { const m = makeProp('jball' + i); P.ch.group.add(m); return m; });
    for (let i = 0; i < (A.def.audience || 3); i++) { const r = ring(A, (i - 1) * 0.55, 6.28, 3.4, sys); const Q = sys.person(A, i === 1 ? wardrobe('kid', i + 4) : adultLook(i * 5 + 2), { social: true, seatedCheer: null }); Q.x = Q.px = r.x; Q.z = Q.pz = r.z; Q.h = r.h; Q.y = sys.ground(r.x, r.z); }
    A.st = { t: 0, trick: 0 };
  },
  tick(A, dt, sys, near) {
    const s = A.st; s.t += dt; const P = A.people[0]; const show = s.t % 22 < 17; P.anim = show ? 'juggle' : 'cheer'; P.h = A.rot;
    for (let i = 0; i < 3; i++) { const b = A.balls[i]; b.visible = show; if (!show || !near) continue; const u = (s.t * 1.25 + i / 3) % 1; const x = u < 0.5 ? 0.28 - u * 1.12 : -0.28 + (u - 0.5) * 1.12; const y = 1.12 + (u < 0.5 ? Math.sin(u * 2 * Math.PI) * 0.8 : Math.sin((u - 0.5) * 2 * Math.PI) * 0.18); b.position.set(x, y, 0.38); }
    for (let i = 1; i < A.people.length; i++) { const Q = A.people[i]; Q.anim = !show ? 'clap' : Math.sin(s.t * 0.7 + i) > 0.85 ? 'laugh' : 'idle'; }
    if (near) { if (!show && s.trick !== Math.floor(s.t / 22)) { s.trick = Math.floor(s.t / 22); sys.sfx('clap', P.x, P.y + 1, P.z, 0.5); } else if (show) sys.chatter(P, TL_TEXT.juggle, dt * 0.5); }
  },
};

// ---- painter at an easel
KINDS.painter = {
  setup(A, sys) {
    const P = sys.person(A, { skin: 0xf0c29a, hair: 0x1e1e1e, hairStyle: 'bun', hat: 'beret', shirt: 0xf3ead8, coat: 0x6a3d9a, pants: 0x3b3b3b, skirt: true, apron: 0xf3ead8, scarf: 0xd1442f, glasses: true }, { anim: 'paint', social: true });
    sys.prop(A, 'easel', A.x + Math.sin(A.rot) * 1.05, A.y, A.z + Math.cos(A.rot) * 1.05, A.rot + Math.PI);
    sys.attach(P, 'palette', 'handL', [0, -0.05, 0.02], [0, 0, 0]); sys.attach(P, 'brush', 'handR', [0, -0.04, 0], [0.3, 0, 0]);
    A.st = { t: rnd(0, 10) };
  },
  tick(A, dt, sys, near) { const s = A.st; s.t += dt; const P = A.people[0]; P.anim = s.t % 14 < 11 ? 'paint' : 'admire'; if (!P.ov) P.h = A.rot; if (near) sys.chatter(P, TL_TEXT.painter, dt * 0.3); },
};

// ---- sweeper along a path
KINDS.sweeper = {
  setup(A, sys) { const P = sys.person(A, wardrobe('man', 2), { mobile: true, social: true }); sys.attach(P, 'broom', 'handR', [0, -0.02, 0.02], [0.15, 0, 0]); P.x = A.path[0].x; P.z = A.path[0].z; A.st = { i: 1, dir: 1, pause: 0 }; },
  tick(A, dt, sys, near) {
    const s = A.st; const P = A.people[0]; const t = A.path[s.i];
    if (s.pause > 0) { s.pause -= dt; P.anim = 'idle'; P.spd = 0; return; }
    if (sys.walk(P, t.x, t.z, 0.65, dt, near)) { s.i += s.dir; if (s.i >= A.path.length || s.i < 0) { s.dir *= -1; s.i += s.dir * 2; s.pause = rnd(2, 5); if (near) sys.chatter(P, TL_TEXT.sweep, 0.6); } }
    P.anim = 'sweep'; P.spd = Math.max(P.spd, 0.3);
    if (near && P.ch._lod === 0 && Math.random() < dt * 1.5) sys.game.particles.dust?.(_v.set(P.x + Math.sin(P.h) * 0.9, P.y + 0.1, P.z + Math.cos(P.h) * 0.9), 0xd8c9a8, 3);
  },
};

// ---- elders on benches: feed the pigeons, knit, read
KINDS.elder = {
  setup(A, sys) {
    const d = A.def; const P = sys.person(A, wardrobe('elder', d.act === 'knit' ? 0 : d.act === 'feed' ? 1 : 2), { anim: d.act, seated: true, imp: 1, social: false, seatedCheer: null });
    P.ch.seated = true; if (d.stool) { sys.prop(A, 'stool', A.x, A.y, A.z, A.rot); P.yOff = 0.06; }
    if (d.act === 'knit') { sys.attach(P, 'knit', 'handR', [-0.05, -0.04, 0.05]); sys.prop(A, 'yarn', A.x + Math.sin(A.rot + 1.6) * 0.5, A.y + 0.09, A.z + Math.cos(A.rot + 1.6) * 0.5); }
    if (d.act === 'read') sys.attach(P, 'book', 'handL', [0.08, -0.06, 0.02], [0, 0, 0.3]);
    if (d.pigeons) { A.flock = new Pigeons(d.pigeons); A.props.push(A.flock.mesh); }
    A.st = { t: rnd(0, 5), feedT: 1 };
  },
  reset(A, sys) { const P = A.people[0]; P.y = A.y ?? P.y; P.px = A.x; P.pz = A.z; P.x = A.x; P.z = A.z; P.h = A.rot; if (A.flock) { const fx = A.x + Math.sin(A.rot) * 2.4, fz = A.z + Math.cos(A.rot) * 2.4; A.flock.place(fx, sys.ground(fx, fz), fz, 1.6, (x, z) => sys.ground(x, z)); } },
  tick(A, dt, sys, near) {
    const s = A.st; s.t += dt; const P = A.people[0]; if (P.arrive) return;
    P.seated = true; P.ch.seated = true; P.imp = 1; P.h = A.rot; P.x = A.x; P.z = A.z; if (A.y !== null) P.y = A.y;
    P.anim = A.def.act; if (A.def.act === 'read' && Math.sin(s.t * 0.2) > 0.7) P.anim = 'sit';
    if (A.flock) {
      if (!near) return; A.flock.update(dt);
      s.feedT -= dt; if (s.feedT <= 0) { s.feedT = 2.4; const fx = A.x + Math.sin(A.rot) * rnd(1.4, 2.6), fz = A.z + Math.cos(A.rot) * rnd(1.4, 2.6); A.flock.feed(fx, fz); if (Math.random() < 0.25) sys.sfx('coo', fx, P.y, fz, 0.4); }
      const g = sys.game; if (g.mode === 'foot' && (g.player.speed ?? 0) > 3.5 && sys.playerNear(A.flock.cx, A.flock.cz, 3)) A.flock.scatter();
      if (sys.chatter(P, TL_TEXT.elder, dt * 0.25)) { /* */ }
    }
  },
};

// ---- kids playing tag
KINDS.tag = {
  setup(A, sys) {
    const n = A.def.n || 3; const r = A.def.r || 6;
    for (let i = 0; i < n; i++) { const P = sys.person(A, wardrobe('kid', i + (A.town.id === 'iceVillage' ? 3 : 0)), { mobile: true, social: false }); const q = ring(A, i, n, r * 0.6, sys); P.x = P.px = q.x; P.z = P.pz = q.z; }
    A.st = { it: 0, wait: 1, tx: 0, tz: 0 };
  },
  tick(A, dt, sys, near) {
    const s = A.st; const r = A.def.r || 6; const it = A.people[s.it]; s.wait -= dt;
    let prey = null, pd = 1e9; for (const P of A.people) { if (P === it) continue; const d = Math.hypot(P.x - it.x, P.z - it.z); if (d < pd) { pd = d; prey = P; } }
    for (const P of A.people) {
      if (P === it) {
        if (s.wait > 0) { P.anim = 'idle'; P.spd = 0; continue; }
        sys.walk(P, prey.x, prey.z, 3.4, dt, false); P.anim = 'run';
        if (pd < 0.7) { s.it = A.people.indexOf(prey); s.wait = 1.6; if (near) sys.say(P, pick(TL_TEXT.tag), 1.6); }
      } else {
        // flee from "it", stay inside the play area
        let fx = P.x - it.x, fz = P.z - it.z; const fd = Math.hypot(fx, fz) || 1; fx /= fd; fz /= fd;
        const cx = A.x - P.x, cz = A.z - P.z; const cd = Math.hypot(cx, cz); const w = clamp((cd - r * 0.5) / (r * 0.5), 0, 1.5);
        const tx = P.x + (fx + (cx / (cd || 1)) * w * 1.5) * 3, tz = P.z + (fz + (cz / (cd || 1)) * w * 1.5) * 3;
        if (fd < 4.5 || cd > r) { sys.walk(P, tx, tz, fd < 2.5 ? 3.3 : 2.4, dt, false); P.anim = P.spd > 2.5 ? 'run' : 'walk'; } else { P.spd = 0; P.anim = Math.sin(sys.frame * 0.05 + P.px) > 0.3 ? 'laugh' : 'idle'; sys.face(P, it.x, it.z, dt); }
      }
    }
  },
};

// ---- kids passing (or kicking) a ball; beach version with a big beach ball
KINDS.ball = {
  setup(A, sys) {
    const n = A.def.n || 2; const r = A.def.r || 3; const beach = !!A.def.beach;
    for (let i = 0; i < n; i++) { const q = ring(A, i, n, r, sys); const P = sys.person(A, beach ? wardrobe('swim', i === 0 ? 2 : 0) : wardrobe('kid', i + 1), { social: false }); P.x = P.px = q.x; P.z = P.pz = q.z; P.h = q.h; }
    A.ball = sys.prop(A, beach ? 'beachBall' : 'ball', A.x, A.y + 0.12, A.z, 0, { dynamic: true });
    A.st = { from: 0, to: 1, u: -0.6, kick: !!A.def.kick && !beach };
  },
  tick(A, dt, sys, near) {
    const s = A.st; const n = A.people.length; const a = A.people[s.from], b = A.people[s.to]; s.u += dt / (s.kick ? 1.2 : 1.05);
    for (const P of A.people) { if (P !== a) sys.face(P, s.u < 0 ? a.x : A.ball.position.x, s.u < 0 ? a.z : A.ball.position.z, dt, 6); }
    a.anim = s.u < 0 ? (s.kick ? 'ready' : 'ready') : s.kick ? 'kick' : 'throw'; b.anim = 'ready'; for (const P of A.people) if (P !== a && P !== b) P.anim = 'idle';
    if (s.u < 0) { sys.face(a, b.x, b.z, dt, 8); A.ball.position.set(a.x + Math.sin(a.h) * 0.45, a.y + (s.kick ? 0.12 : 1.25) * (a.kid ? 0.75 : 1), a.z + Math.cos(a.h) * 0.45); }
    else {
      const u = Math.min(1, s.u); const sx = a.x + Math.sin(a.h) * 0.45, sz = a.z + Math.cos(a.h) * 0.45, ex = b.x + Math.sin(b.h) * 0.45, ez = b.z + Math.cos(b.h) * 0.45;
      const y0 = s.kick ? 0.12 : 1.0, arc = s.kick ? Math.abs(Math.sin(u * Math.PI * 2)) * 0.5 : Math.sin(u * Math.PI) * (A.def.beach ? 2.6 : 1.6);
      A.ball.position.set(sx + (ex - sx) * u, a.y + y0 + arc, sz + (ez - sz) * u); A.ball.rotation.x += dt * 8;
      if (s.u >= 1) { s.from = s.to; s.to = n > 2 ? (s.to + 1 + Math.floor(Math.random() * (n - 1))) % n : 1 - s.to; if (s.to === s.from) s.to = (s.from + 1) % n; s.u = -rnd(0.5, 1.2); if (near && Math.random() < 0.15) sys.say(b, pick(['گرفتم! 😄', 'شوت! ⚽', 'پاس بده!']), 1.6); }
    }
    A.ball.updateMatrix();
  },
};

// ---- jump-rope: two turners and a jumper
KINDS.jumprope = {
  setup(A, sys) {
    const c = Math.cos(A.rot), s = Math.sin(A.rot); // turners along the local x axis
    const pos = [[-1.55, 0], [1.55, 0], [0, 0]];
    pos.forEach(([lx], i) => { const P = sys.person(A, wardrobe('kid', [1, 3, 0][i]), { social: false }); P.x = P.px = A.x + lx * c; P.z = P.pz = A.z - lx * s; P.h = i === 2 ? A.rot : A.rot + (lx < 0 ? Math.PI / 2 : -Math.PI / 2); P.ch.ropeSide = lx < 0 ? 1 : -1; });
    A.rope = new Rope(0xd1442f); A.rope.mesh.position.set(A.x, A.y, A.z); A.rope.mesh.rotation.y = A.rot; A.props.push(A.rope.mesh);
    A.st = { ph: 0, jumps: 0 };
  },
  tick(A, dt, sys, near) {
    const s = A.st; s.ph += dt * 5.6; const [t1, t2, j] = A.people;
    t1.anim = t2.anim = 'turnRope'; j.anim = 'hop'; for (const P of A.people) P.ch.ropePh = s.ph; t1.h = A.rot + Math.PI / 2; t2.h = A.rot - Math.PI / 2; j.h = A.rot;
    if (near && t1.ch._lod === 0) A.rope.set(1.3, 0.95 * 0.72 + 0.12, s.ph, 0.82);
    if (near && Math.floor(s.ph / (Math.PI * 2)) !== s.jumps) { s.jumps = Math.floor(s.ph / (Math.PI * 2)); if (s.jumps % 9 === 0) sys.say(j, ['یک، دو، سه! 🎵', 'هورا! ده تا! 🎉', 'تندتر! تندتر!'][s.jumps % 3], 1.6); }
  },
};

// ---- fishermen (cast, wait, bite, reel, catch… or a boot)
KINDS.fisher = {
  setup(A, sys) {
    const d = A.def; const P = sys.person(A, d.kid ? wardrobe('kid', 2) : d.ice ? wardrobe('elder', 1) : wardrobe('sailor', A.town.id === 'port2' ? 2 : 1), { anim: 'fish', social: false });
    P.ch.setTool('rod');
    if (d.seated) { sys.prop(A, 'stool', A.x, A.y, A.z, A.rot); P.seated = true; P.ch.seated = true; P.imp = 1; P.yOff = 0.06; }
    if (d.ice) sys.prop(A, 'iceHole', A.x + Math.sin(A.rot) * 1.6, A.y + 0.02, A.z + Math.cos(A.rot) * 1.6);
    sys.prop(A, 'basket', A.x + Math.sin(A.rot - 1.4) * 0.8, A.y + 0.2, A.z + Math.cos(A.rot - 1.4) * 0.8);
    A.bob = sys.prop(A, 'bobber', 0, 0, 0, 0, { dynamic: true }); A.line = sys.prop(A, 'line', 0, 0, 0, 0, { dynamic: true }); A.fish = makeProp('fish'); P.ch.handL.add(A.fish); A.fish.visible = false;
    A.boot = makeProp('boot'); P.ch.handL.add(A.boot); A.boot.visible = false;
    A.st = { state: 'cast', t: rnd(0, 4), wait: 8 };
  },
  tip(A, out) { const P = A.people[0]; out.set(0, 0.46, 1.69); return P.ch.handR.localToWorld(out); },
  tick(A, dt, sys, near) {
    const s = A.st; const P = A.people[0]; s.t += dt; P.h = A.rot; const d = A.def; const g = sys.game;
    const bx = A.x + Math.sin(A.rot) * (d.ice ? 1.6 : 6.5), bz = A.z + Math.cos(A.rot) * (d.ice ? 1.6 : 6.5); const wy = d.ice ? A.y + 0.02 : sys.water(bx, bz);
    let by = wy, bobX = bx, bobZ = bz, show = true;
    if (s.state === 'cast') { P.anim = 'fish'; show = s.t > 0.7; if (s.t < 0.1) P.ch.play('fish', true); if (s.t > 1.2) { s.state = 'wait'; s.t = 0; s.wait = rnd(5, 13); } }
    else if (s.state === 'wait') { P.anim = 'fish'; by += Math.sin(s.t * 2.2) * 0.04; if (s.t > s.wait) { s.state = 'bite'; s.t = 0; if (near) { g.particles.splash?.(_v.set(bx, wy, bz), 0.35); sys.sfx('_pop', bx, wy, bz, 0.5); } } }
    else if (s.state === 'bite') { P.anim = 'reel'; by -= 0.12 + Math.abs(Math.sin(s.t * 14)) * 0.1; if (s.t > 1.4) { s.state = 'reel'; s.t = 0; } }
    else if (s.state === 'reel') { P.anim = 'reel'; const k = Math.min(1, s.t / 1.4); bobX = bx + (A.x - bx) * k * 0.85; bobZ = bz + (A.z - bz) * k * 0.85; by = wy + k * (P.y + 1.2 - wy); show = k < 0.95; if (s.t > 1.4) { s.state = 'catch'; s.t = 0; s.boot = Math.random() < 0.18; if (near) { sys.say(P, s.boot ? 'یه چکمه‌ی دیگه؟! 🥾' : pick(['آخ جون! گرفتم! 🐟', 'این یکی بزرگه!', 'شام امشب جور شد! 🐠']), 2.2); if (!s.boot) sys.sfx('_pop', P.x, P.y + 1, P.z, 0.4); } } }
    else if (s.state === 'catch') { P.anim = P.seated ? 'fish' : s.boot ? 'sad' : 'cheer'; show = false; if (s.t > 2.2) { s.state = 'cast'; s.t = 0; } }
    A.fish.visible = s.state === 'catch' && !s.boot; A.boot.visible = s.state === 'catch' && s.boot; if (A.fish.visible) A.fish.rotation.z = Math.sin(s.t * 20) * 0.5;
    A.bob.visible = show; A.line.visible = show && near && P.ch._lod === 0;
    if (show) { A.bob.position.set(bobX, by, bobZ); A.bob.updateMatrix(); }
    if (A.line.visible) { this.tip(A, _v2); stretch(A.line, _v2, A.bob.position); A.line.updateMatrix(); }
  },
};

// ---- porters carrying crates / sacks / barrels between a ship and a stack
KINDS.porter = {
  setup(A, sys) {
    const n = A.def.n || 1; const carry = A.def.carry || 'crate';
    for (let i = 0; i < n; i++) {
      const P = sys.person(A, wardrobe('sailor', i), { mobile: true, social: false, collide: false });
      const m = carry === 'sack' ? sys.attach(P, 'sack', 'group', [0.18, 1.72, -0.02], [0, 0, 0.3]) : sys.attach(P, carry, 'group', [0, 1.0, 0.42], [0, carry === 'barrel' ? Math.PI / 2 : 0, carry === 'barrel' ? Math.PI / 2 : 0], carry === 'barrel' ? 0.85 : 1);
      const k = (i / n) * (A.path.length - 1); const j = Math.floor(k); const p = A.path[j]; P.x = P.px = p.x; P.z = P.pz = p.z; P.load = m;
      P.st = { i: Math.min(A.path.length - 1, j + 1), dir: 1, wait: i * 3, full: true };
    }
    // a little stack at the drop end
    const e = A.path[A.path.length - 1]; for (let k = 0; k < 2; k++) sys.prop(A, carry === 'sack' ? 'sack' : 'crate', e.x + 1.2 + k * 0.6, sys.ground(e.x + 1.2, e.z) + 0.21, e.z + (k ? 0.5 : -0.3), k * 0.5);
  },
  tick(A, dt, sys, near) {
    const carry = A.def.carry || 'crate';
    for (const P of A.people) {
      const s = P.st; P.load.visible = s.full;
      if (s.wait > 0) { s.wait -= dt; P.anim = s.full ? (carry === 'sack' ? 'idle' : 'carryIdle') : 'bend'; P.spd = 0; continue; }
      const t = A.path[s.i];
      if (sys.walk(P, t.x, t.z, s.full ? 1.05 : 1.5, dt, near)) {
        s.i += s.dir;
        if (s.i >= A.path.length || s.i < 0) { s.dir *= -1; s.i += s.dir * 2; s.full = !s.full; s.wait = 1.3; if (near && Math.random() < 0.3) sys.say(P, pick(TL_TEXT.porter), 2); }
      }
      P.anim = s.full ? (carry === 'sack' ? 'shoulder' : 'carry') : 'walk';
    }
  },
};

// ---- dog walker (dog sniffs around, wags, barks at the hero)
KINDS.dogwalker = {
  setup(A, sys) {
    const P = sys.person(A, wardrobe('woman', 3), { mobile: true, social: true, collide: true }); P.x = P.px = A.path[0].x; P.z = P.pz = A.path[0].z;
    A.dog = new Dog({ coat: A.def.coat ?? 0xb07a45 }); A.props.push(A.dog.group); A.dog.group.matrixAutoUpdate = true;
    A.leash = sys.prop(A, 'line', 0, 0, 0, 0, { dynamic: true });
    A.st = { i: 1, sniff: 0, dx: P.x + 1, dz: P.z, dh: 0, barkCD: 0 };
  },
  reset(A) { const P = A.people[0]; A.st.dx = P.x + 1; A.st.dz = P.z; },
  tick(A, dt, sys, near) {
    const s = A.st; const P = A.people[0]; const D = A.dog; s.barkCD -= dt;
    if (s.sniff > 0) { s.sniff -= dt; P.anim = 'idle'; P.spd = 0; D.state = 'sniff'; sys.face(P, s.dx, s.dz, dt, 3); }
    else { const t = A.path[s.i]; if (sys.walk(P, t.x, t.z, 1.15, dt, near)) s.i = (s.i + 1) % A.path.length; P.anim = 'lanternWalk'; if (Math.random() < dt * 0.06) s.sniff = rnd(2, 4); }
    // dog trots ahead-left of the walker
    const tx = P.x + Math.sin(P.h) * 1.6 + Math.cos(P.h) * 0.7, tz = P.z + Math.cos(P.h) * 1.6 - Math.sin(P.h) * 0.7;
    const ddx = tx - s.dx, ddz = tz - s.dz; const dd = Math.hypot(ddx, ddz); let sp = 0;
    if (dd > 0.25 && s.sniff <= 0) { sp = Math.min(dd * 2.2, 3.2); s.dh = Math.atan2(ddx, ddz); s.dx += ddx / dd * sp * dt; s.dz += ddz / dd * sp * dt; }
    const g = sys.game; const happy = sys.playerNear(s.dx, s.dz, 4);
    if (happy) { D.state = 'happy'; const pl = g.player.pos; s.dh = Math.atan2(pl.x - s.dx, pl.z - s.dz); if (s.barkCD <= 0 && near) { s.barkCD = 12; sys.sfx('bark', s.dx, P.y, s.dz, 0.6); sys.say(P, pick(TL_TEXT.dog), 2); } }
    else if (s.sniff <= 0) D.state = 'walk';
    const dy = sys.ground(s.dx, s.dz, P.y); D.group.position.set(s.dx, dy, s.dz); D.group.rotation.y = s.dh; D.update(dt, sp, near);
    D.group.visible = P.ch._lod <= 1 && !P.hidden;
    A.leash.visible = near && P.ch._lod === 0 && !P.hidden;
    if (A.leash.visible) { _v2.set(P.x + Math.sin(P.h) * 0.45 + Math.cos(P.h) * 0.22, P.y + 0.95, P.z + Math.cos(P.h) * 0.45 - Math.sin(P.h) * 0.22); _v.set(s.dx + Math.sin(s.dh) * 0.32, dy + 0.58, s.dz + Math.cos(s.dh) * 0.32); stretch(A.leash, _v2, _v); A.leash.updateMatrix(); }
  },
  leave(A) { A.dog.group.visible = false; A.leash.visible = false; },
};

// ---- market vendors calling out
KINDS.vendor = {
  setup(A, sys) {
    const goods = A.def.goods || 'fish';
    const P = sys.person(A, goods === 'fruit' ? wardrobe('woman', 4) : goods === 'fish2' ? wardrobe('man', 6) : wardrobe('man', 0), { anim: 'call', social: true });
    const fx = A.x + Math.sin(A.rot) * 0.9, fz = A.z + Math.cos(A.rot) * 0.9;
    if (goods !== 'fish2') { sys.prop(A, 'crate', fx, sys.ground(fx, fz) + 0.21, fz, A.rot); for (let k = 0; k < 3; k++) sys.prop(A, goods === 'fruit' ? 'basket' : 'fish', fx + (k - 1) * 0.16, sys.ground(fx, fz) + (goods === 'fruit' ? 0.62 : 0.47), fz, A.rot + k); }
    A.town.spots.push({ x: A.x + Math.sin(A.rot) * 1.9, z: A.z + Math.cos(A.rot) * 1.9, rot: A.rot + Math.PI, kind: 'shop', y: undefined });
    A.st = { t: rnd(0, 6) };
  },
  tick(A, dt, sys, near) {
    const s = A.st; s.t += dt; const P = A.people[0]; const k = s.t % 12; if (!P.ov) P.h = A.rot;
    P.anim = k < 2.5 ? 'call' : k < 7 ? 'shop' : 'idle';
    const cyc = Math.floor(s.t / 12); if (cyc !== s.cyc) { s.cyc = cyc; if (near && P.ch._lod === 0 && cyc % 2 === 0) { sys.say(P, pick(TL_TEXT[A.def.goods] || TL_TEXT.fish), 2.4); sys.sfx('_chatter', P.x, P.y + 1.6, P.z, 0.35); } }
  },
};

// ---- night watchman with a lantern, lamp to lamp
KINDS.watchman = {
  setup(A, sys) {
    const P = sys.person(A, wardrobe('watch', 0), { mobile: true, social: true }); P.x = P.px = A.path[0].x; P.z = P.pz = A.path[0].z;
    const L = makeLantern(1.6); L.group.position.set(0, -0.32, 0.06); P.ch.handL.add(L.group); A.lantern = L;
    A.st = { i: 1, stop: 0 };
  },
  tick(A, dt, sys, near) {
    const s = A.st; const P = A.people[0]; const g = sys.game; A.lantern.glow.visible = g.sky.night > 0.25;
    if (s.stop > 0) { s.stop -= dt; P.anim = 'lanternUp'; P.spd = 0; return; }
    const t = A.path[s.i];
    if (sys.walk(P, t.x, t.z, 1.0, dt, near)) { s.i = (s.i + 1) % A.path.length; s.stop = rnd(2.5, 4); if (near && Math.random() < 0.45) { sys.say(P, pick(TL_TEXT.watch), 3); sys.sfx('handBell', P.x, P.y + 1.5, P.z, 0.5); } }
    P.anim = 'lanternWalk';
  },
};

// ---- beach: sunbathers, swimmers, sandcastles, picnics, kites
KINDS.sunbather = {
  setup(A, sys) {
    const P = sys.person(A, wardrobe('swim', A.def.umbrella ? 1 : 0), { anim: 'lie', yOff: 0.2, imp: 2, noReact: true, seated: true });
    sys.prop(A, 'towel', A.x - Math.sin(A.rot) * 0.75, A.y + 0.01, A.z - Math.cos(A.rot) * 0.75, A.rot);
    if (A.def.umbrella) { const U = sys.game.opts.props?.beachUmbrella?.(); if (U) { U.position.set(A.x + Math.cos(A.rot) * 1.3, A.y, A.z - Math.sin(A.rot) * 1.3); A.props.push(U); } }
    A.st = { t: rnd(0, 30) };
  },
  tick(A, dt, sys) { const s = A.st; s.t += dt; const P = A.people[0]; P.h = A.rot; const up = s.t % 40 > 34; P.anim = up ? 'sitGround' : 'lie'; P.yOff = up ? 0 : 0.2; P.imp = up ? 1 : 2; P.ch.talking = false; },
};
KINDS.swimmer = {
  setup(A, sys) {
    // find water for the swim area (move seaward until deep enough)
    const T = A.town; let x = A.x, z = A.z; const F = T.frame; const ox = -Math.sin(F.yaw || 0), oz = -Math.cos(F.yaw || 0);
    for (let k = 0; k < 30 && sys.game.terrain.heightAt(x, z) > -1.4; k++) { x += ox * 1.5; z += oz * 1.5; }
    A.x = x; A.z = z; A.y = 0;
    const P = sys.person(A, wardrobe('swim', A.def.float ? 1 : A.rank > 0.3 ? 2 : 0), { anim: A.def.float ? 'float' : 'swimLoop', imp: 3, noReact: true, mobile: true, noWalk: true });
    P.x = P.px = x; P.z = P.pz = z; A.st = { a: rnd(0, 6), t: 0 };
  },
  tick(A, dt, sys, near) {
    const s = A.st; const P = A.people[0]; const r = A.def.r || 5; const fl = !!A.def.float;
    s.a += dt * (fl ? 0.05 : 1.15 / r); s.t += dt;
    const x = A.x + Math.sin(s.a) * r, z = A.z + Math.cos(s.a) * r; P.h = s.a + Math.PI / 2; P.x = x; P.z = z;
    const wy = sys.water(x, z); P.y = wy; P.yOff = fl ? 0.05 : -0.98; P.anim = fl ? 'float' : 'swimLoop'; P.spd = 0;
    if (near && !fl && P.ch._lod === 0 && Math.random() < dt * 2.5) sys.game.particles.splash?.(_v.set(x - Math.sin(P.h) * 0.8, wy, z - Math.cos(P.h) * 0.8), 0.18);
  },
};
KINDS.sandcastle = {
  setup(A, sys) {
    const P = sys.person(A, wardrobe('kid', 3), { anim: 'sitGround', imp: 1, seated: true, social: true, seatedCheer: null });
    sys.prop(A, 'sandcastle', A.x + Math.sin(A.rot) * 1.0, A.y - 0.05, A.z + Math.cos(A.rot) * 1.0, A.rot, { shadow: true });
    A.st = { t: rnd(0, 8) };
  },
  tick(A, dt, sys, near) { const s = A.st; s.t += dt; const P = A.people[0]; P.h = A.rot; const k = s.t % 12; P.anim = k < 7 ? 'sitGround' : k < 10 ? 'bend' : 'cheer'; P.imp = k < 7 ? 1 : 0; if (near && k > 10 && k - dt <= 10) sys.say(P, pick(['قلعه‌ی من! 🏰', 'یه برج دیگه!', 'ببین ناخدا! 😄']), 2); },
};
KINDS.picnic = {
  setup(A, sys) {
    const n = A.def.n || 2; sys.prop(A, 'blanket', A.x, A.y + 0.01, A.z, A.rot);
    for (let i = 0; i < n; i++) { const q = ring(A, i, n, 0.95, sys); const P = sys.person(A, i === 2 ? wardrobe('kid', 5) : adultLook(i + 7), { anim: 'sitGround', imp: 1, seated: true, social: true, seatedCheer: null }); P.x = P.px = q.x; P.z = P.pz = q.z; P.h = q.h; }
    A.st = { t: 0 };
  },
  tick(A, dt, sys, near) { const s = A.st; s.t += dt; A.people.forEach((P, i) => { P.anim = 'sitGround'; P.seated = true; P.imp = 1; P.ch.talking = Math.sin(s.t * 0.8 + i * 2.2) > 0.3; }); if (near) sys.chatter(A.people[0], TL_TEXT.beach, dt * 0.15); },
};
KINDS.kite = {
  setup(A, sys) {
    const P = sys.person(A, wardrobe('kid', A.town.id === 'port' ? 3 : 4), { anim: 'kite', social: true });
    A.kite = sys.prop(A, 'kite', A.x, A.y + 12, A.z, 0, { dynamic: true, scale: 1.4 }); A.str = sys.prop(A, 'line', 0, 0, 0, 0, { dynamic: true });
    A.st = { t: rnd(0, 10) };
  },
  tick(A, dt, sys, near) {
    const s = A.st; s.t += dt; const P = A.people[0]; const g = sys.game; const w = g.weather?.wind || { x: 0.6, z: 0.4 };
    const wl = Math.hypot(w.x, w.z) || 1; const kx = A.x + (w.x / wl) * 9 + Math.sin(s.t * 0.7) * 2, kz = A.z + (w.z / wl) * 9 + Math.cos(s.t * 0.5) * 1.5, ky = A.y + 11 + Math.sin(s.t * 1.1) * 1.5;
    A.kite.position.set(kx, ky, kz); A.kite.rotation.set(0, Math.atan2(A.x - kx, A.z - kz), Math.sin(s.t * 1.7) * 0.35); A.kite.updateMatrix();
    P.anim = 'kite'; sys.face(P, kx, kz, dt, 2);
    A.str.visible = near; if (near) { _v2.set(P.x + Math.sin(P.h) * 0.15, P.y + 1.55 * (P.kid ? 0.72 : 1), P.z + Math.cos(P.h) * 0.15); stretch(A.str, _v2, A.kite.position); A.str.updateMatrix(); }
  },
};
KINDS.toys = {
  setup(A, sys) {
    const P = sys.person(A, wardrobe('kid', 0), { anim: 'sitGround', imp: 1, seated: true, social: true }); const Q = sys.person(A, wardrobe('kid', 5), { anim: 'sitGround', imp: 1, seated: true, social: true });
    P.x = P.px = A.x - 0.8; P.z = P.pz = A.z; P.h = Math.PI / 2; Q.x = Q.px = A.x + 0.8; Q.z = Q.pz = A.z; Q.h = -Math.PI / 2;
    A.top = sys.prop(A, 'top', A.x, A.y, A.z + 0.2, 0, { dynamic: true }); sys.prop(A, 'toyBoat', A.x + 0.1, A.y, A.z - 0.5, 0.6);
    A.st = { t: 0 };
  },
  tick(A, dt, sys) { const s = A.st; s.t += dt; A.top.rotation.y += dt * 20; A.top.rotation.z = Math.sin(s.t * 3) * 0.15; A.top.position.x = A.x + Math.sin(s.t * 0.9) * 0.3; A.top.updateMatrix(); A.people.forEach((P, i) => { P.anim = Math.sin(s.t * 0.6 + i * 3) > 0.75 ? 'clap' : 'sitGround'; P.imp = P.anim === 'clap' ? 0 : 1; P.ch.talking = Math.sin(s.t * 1.1 + i) > 0.4; }); },
};

// ---- snow, camp, nature
KINDS.snowman = {
  setup(A, sys) {
    sys.prop(A, 'snowman', A.x, A.y - 0.1, A.z, A.rot + Math.PI, { shadow: true });
    for (let i = 0; i < (A.def.n || 2); i++) { const q = ring(A, i - 0.5, 5, 1.45, sys); const P = sys.person(A, { ...wardrobe('kid', i * 2 + 1), scarf: [0xd1442f, 0x2f80c8][i], hat: 'beanie', beanie: [0x2f80c8, 0xd1442f][i] }, { social: true }); P.x = P.px = q.x; P.z = P.pz = q.z; P.h = q.h; }
    A.st = { t: 0 };
  },
  tick(A, dt, sys, near) { const s = A.st; s.t += dt; A.people.forEach((P, i) => { const k = (s.t + i * 3) % 10; P.anim = k < 5 ? 'pet' : k < 7 ? 'cheer' : 'idle'; }); if (near) sys.chatter(A.people[0], TL_TEXT.ice, dt * 0.2); },
};
KINDS.campfire = {
  setup(A, sys) {
    for (let i = 0; i < (A.def.n || 2); i++) { const q = ring(A, i + 0.6, 5, 2.0, sys); const P = sys.person(A, i ? wardrobe('woman', 2) : wardrobe('man', 5), { anim: 'sitGround', imp: 1, seated: true, social: true }); P.x = P.px = q.x; P.z = P.pz = q.z; P.h = q.h; }
    const Q = A.people[0]; A.tar = sys.attach(Q, 'tar', 'spine', INST.tar.pos, INST.tar.rot); A.st = { t: 0 };
  },
  tick(A, dt, sys, near) {
    const s = A.st; s.t += dt; const night = sys.game.sky.night > 0.5; A.tar.visible = night;
    A.people.forEach((P, i) => { P.seated = true; P.imp = 1; P.ch.seated = false; if (i === 0 && night) { P.anim = 'tar'; P.ch.seated = false; } else { P.anim = 'sitGround'; P.ch.talking = Math.sin(s.t * 0.7 + i * 2) > 0.2; } });
    if (night) A.playing = true; else A.playing = false;
    if (near && night && A.people[0].ch._lod === 0) { s.n = (s.n || 0) - dt; if (s.n <= 0) { s.n = 0.8; sys.game.particles.notes?.(_v.set(A.people[0].x, A.people[0].y + 1.4, A.people[0].z)); } s.tu = (s.tu || 0) - dt; if (s.tu <= 0) { s.tu = 3; sys.sfx('tuneLute', A.x, A.y + 1, A.z, 0.45); } }
    if (near) sys.chatter(A.people[1] || A.people[0], TL_TEXT.campfire, dt * 0.15);
  },
};
KINDS.watcher = {
  setup(A, sys) {
    const P = sys.person(A, adultLook(A.def.tool === 'camera' ? 9 : 4), { social: true });
    if (A.def.tool === 'camera') sys.attach(P, 'camera', 'handR', [-0.12, 0.02, 0.06]); else P.ch.setTool('spyglass');
    A.st = { t: rnd(0, 6) };
  },
  tick(A, dt, sys, near) { const s = A.st; s.t += dt; const P = A.people[0]; const k = s.t % 13; const cam = A.def.tool === 'camera'; P.anim = k < 6 ? (cam ? 'photo' : 'spyglass') : k < 8 ? 'point' : k < 9.5 ? 'clap' : 'idle'; if (!P.ov) P.h = A.rot; if (near && cam && k > 5.9 && k - dt <= 5.9) sys.sfx('photo', P.x, P.y + 1.5, P.z, 0.25); if (near) sys.chatter(P, TL_TEXT.watcher, dt * 0.2); },
};
KINDS.beachcomber = {
  setup(A, sys) { const P = sys.person(A, wardrobe('elder', 1), { mobile: true, social: true }); sys.attach(P, 'basket', 'handL', [0, 0, 0]); A.st = { tx: A.x, tz: A.z, wait: 0 }; },
  tick(A, dt, sys, near) {
    const s = A.st; const P = A.people[0]; const r = A.def.r || 8;
    if (s.wait > 0) { s.wait -= dt; P.anim = 'bend'; P.spd = 0; return; }
    if (sys.walk(P, s.tx, s.tz, 0.8, dt, near)) { s.wait = rnd(2, 4); const a = rnd(0, 6.28); const c = Math.cos(A.rot), sn = Math.sin(A.rot); const lx = Math.sin(a) * r, lz = Math.cos(a) * r * 0.35; s.tx = A.x + lx * c + lz * sn; s.tz = A.z - lx * sn + lz * c; if (sys.game.terrain.heightAt(s.tx, s.tz) < 0.3) { s.tx = A.x; s.tz = A.z; } if (near && Math.random() < 0.3) sys.say(P, pick(['یه صدف صورتی! 🐚', 'این یکی برق می‌زنه! ✨', 'ستاره‌ی دریایی! ⭐']), 2); }
    P.anim = 'walk';
  },
};
KINDS.forager = {
  setup(A, sys) {
    const P = sys.person(A, A.def.prop === 'butterflyNet' ? wardrobe('woman', 2) : wardrobe('man', 2), { mobile: true, social: true });
    if (A.def.prop === 'butterflyNet') sys.attach(P, 'butterflyNet', 'handR', [0, 0, 0]); else sys.attach(P, A.def.prop || 'basket', 'handL', [0, -0.05, 0.05]);
    A.st = { tx: A.x, tz: A.z, wait: 0 };
  },
  tick(A, dt, sys, near) {
    const s = A.st; const P = A.people[0]; const r = A.def.r || 8; const net = A.def.prop === 'butterflyNet';
    if (s.wait > 0) { s.wait -= dt; P.anim = net ? (s.wait > 1 ? 'throw' : 'peer') : 'bend'; P.spd = 0; return; }
    if (sys.walk(P, s.tx, s.tz, 0.9, dt, near)) { s.wait = rnd(2, 3.5); if (net) P.ch.play('throw', true); const a = rnd(0, 6.28); s.tx = A.x + Math.sin(a) * r * rnd(0.3, 1); s.tz = A.z + Math.cos(a) * r * rnd(0.3, 1); if (sys.game.terrain.heightAt(s.tx, s.tz) < 0.5) { s.tx = A.x; s.tz = A.z; } if (near && Math.random() < 0.3) sys.say(P, net ? pick(['پروانه‌ی آبی! 🦋', 'ای وای، پرید!', 'هیس... آروم...']) : pick(['قارچ خال‌خالی! 🍄', 'این یکی خوردنی نیست!', 'سبد پر شد!']), 2); }
    P.anim = 'walk';
  },
};
// ---- a little group standing together and chatting (sailors on the quay, neighbours at the fountain...)
KINDS.chat = {
  setup(A, sys) {
    const n = A.def.n || 2; const kind = A.def.who || 'adult';
    for (let i = 0; i < n; i++) { const q = ring(A, i, n, n > 2 ? 1.05 : 0.7, sys); const L = kind === 'sailor' ? wardrobe('sailor', i + (A.rank * 10 | 0)) : kind === 'kid' ? wardrobe('kid', i + 2) : kind === 'elder' ? wardrobe('elder', i) : adultLook(i * 7 + (A.rank * 40 | 0)); const P = sys.person(A, L, { social: true }); P.x = P.px = q.x; P.z = P.pz = q.z; P.h = q.h; if (A.def.props && i === 0) sys.attach(P, A.def.props, 'handL', [0, 0, 0]); }
    A.st = { t: rnd(0, 20) };
  },
  tick(A, dt, sys, near) {
    const s = A.st; s.t += dt; const n = A.people.length;
    A.people.forEach((P, i) => { const spk = Math.floor(s.t / 3.2) % n === i; const ph = Math.sin(s.t * 0.37 + i * 2.1); P.anim = spk ? (ph > 0.55 ? 'laugh' : 'talk') : ph > 0.8 ? 'laugh' : 'idle'; P.ch.talking = spk && P.anim === 'talk'; if (!P.ov) sys.face(P, A.x, A.z, dt, 2); });
    if (near && Math.random() < dt * 0.04) sys.say(pick(A.people), pick(['😂', '💬', 'نه بابا! 😮', 'راست می‌گی؟!', '🎵', '⛵', 'هاها! 😄']), 2.2);
  },
};
KINDS.stand = {
  setup(A, sys) { const P = sys.person(A, adultLook(A.rank * 20 | 0), { anim: A.def.anim || 'idle', social: true }); if (A.def.prop) sys.attach(P, A.def.prop, 'handL', [0.05, -0.05, 0.05]); A.st = { t: 0 }; },
  tick(A, dt, sys) { const P = A.people[0]; A.st.t += dt; if (!P.ov) P.h = A.rot; P.anim = A.def.anim === 'point' ? (A.st.t % 9 < 3 ? 'point' : A.st.t % 9 < 5 ? 'cheer' : 'idle') : A.def.anim || 'idle'; },
};

export { KINDS };
