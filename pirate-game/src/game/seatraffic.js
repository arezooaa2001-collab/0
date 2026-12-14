// Friendly sea traffic: merchant ships on trade routes and fishing boats with nets and gulls (world/seatraffic-data.js).
// All ships, crews, nets and flocks are built on the loading screen (pooled). Movement is kinematic (no physics):
// they steer to the next waypoint with land feelers, keep clear of the player's ship (only they get pushed), and
// are throttled by distance — every frame < 110 m, every 2nd < 220 m, every 4th < 600 m, every 8th beyond (hidden,
// position only). Traffic never casts shadows and adds no lights.
// Hail a merchant from your ship (📯) to trade from its hold. Dots on the map / minimap (kinds merchant / fisher).
//
// API (for region modules / the lead):
//   game.sys.seatraffic.addRoute(['port', 'myIsland', 'port2'], { type: 'brigantine', hull: 'teal', sail: 'white', flag: 'star', captain: 'capJamshid' })
//   game.sys.seatraffic.addGrounds('myIsland', [dirX, dirZ])  → the next fishing boat without enough grounds also visits it
// Both work before init (queued) or after (a new ship is built then: avoid mid-game, it compiles nothing new but builds geometry).
import * as THREE from 'three';
import { Ship } from './ship.js';
import { NPCS, ITEMS } from '../world/data.js';
import { CAPTAINS, MERCHANTS, FISHERS, SEA_TEXT } from '../world/seatraffic-data.js';
import { makeChar, wardrobe, makeProp, setShown, warmCompile } from './crowdkit.js';
import { clamp, wrapAngle, fa } from '../core/util.js';

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const rnd = (a, b) => a + Math.random() * (b - a);
const _v = new THREE.Vector3();
const CLOSE = 110, NEAR = 220, MID = 600, CREW_D = 95, SPOT_D = 900;

for (const [id, c] of Object.entries(CAPTAINS)) if (!NPCS[id]) NPCS[id] = { name: c.name, role: c.role, look: c.look };

export class SeaTraffic {
  constructor(game) { this.name = 'seatraffic'; this.game = game; this.ships = []; this.extraRoutes = []; this.extraGrounds = []; this.frame = 0; this.ready = false; this.hailed = null; this.hornCD = 0; }

  // ---------- API ----------
  addRoute(route, o = {}) { const d = { type: 'brigantine', hull: 'teal', sail: 'white', flag: 'star', captain: 'capJamshid', speed: 7.5, ...o, route }; if (this.ready) this.buildMerchant(d, this.ships.length); else this.extraRoutes.push(d); }
  addGrounds(island, dir) { this.extraGrounds.push([island, dir]); if (this.ready) { const f = this.ships.filter((s) => s.kind === 'fisher').sort((a, b) => a.grounds.length - b.grounds.length)[0]; const p = f && this.groundPoint(island, dir); if (p) f.grounds.push(p); } }

  // ---------- build (loading screen) ----------
  async init(step) {
    const g = this.game; if (!g.ocean || !g.terrain) return;
    const defs = [...MERCHANTS, ...this.extraRoutes]; this.extraRoutes = [];
    let i = 0;
    for (const d of defs) { try { this.buildMerchant(d, i++); } catch (e) { console.warn('seatraffic merchant', e); } }
    FISHERS.forEach((d, k) => { try { this.buildFisher(d, k); } catch (e) { console.warn('seatraffic fisher', e); } });
    for (const [isl, dir] of this.extraGrounds) { const f = this.ships.filter((s) => s.kind === 'fisher').sort((a, b) => a.grounds.length - b.grounds.length)[0]; const p = f && this.groundPoint(isl, dir); if (p) f.grounds.push(p); }
    await step?.(0.93, 'کشتی‌های تجاری بادبان می‌کشن...');
    warmCompile(this.game, this.ships.flatMap((v) => [v.ship.group, v.net, v.haul, v.gulls?.group, ...v.crew.map((c) => c.ch.group)]));
    this.ready = true;
  }
  deep(x, z, need = -7) { return this.game.terrain.heightAt(x, z) < need; }
  /** deep water just off island `id`, on the side facing (fx, fz) */
  offIsland(id, fx, fz, pad = 70) {
    const isl = this.game.world.islandById(id); if (!isl) return null;
    let dx = fx - isl.x, dz = fz - isl.z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
    for (let k = 0; k < 24; k++) { for (const turn of [0, 0.35, -0.35, 0.7, -0.7]) { const c = Math.cos(turn), s = Math.sin(turn); const ux = dx * c + dz * s, uz = -dx * s + dz * c; const r = isl.r + pad + k * 18; const x = isl.x + ux * r, z = isl.z + uz * r; if (this.deep(x, z, -8) && this.deep(x + ux * 25, z + uz * 25, -8)) return { x, z, id }; } }
    return null;
  }
  groundPoint(id, dir) { const isl = this.game.world.islandById(id); if (!isl) return null; const p = this.offIsland(id, isl.x + dir[0] * 1000, isl.z + dir[1] * 1000, 60); return p ? { ...p, r: 55 } : null; }
  makeVessel(type, custom, kind, x, z, heading) {
    const g = this.game; const ship = new Ship(g, type, { figure: 'none', ...custom }, { faction: 'trader', x, z, heading, sailLevel: 0.7 });
    ship.sailTarget = 0.7; g.scene.remove(ship.group); ship.wake.update(0, ship.pos, heading, 0, false);
    ship.model.group.traverse((o) => { if (o.isMesh && o.castShadow) o.castShadow = false; }); // traffic never casts (no shadow-map cost)
    const v = { kind, ship, x, z, heading, speed: 0, target: 0, steer: 0, desired: heading, avoidT: 0, shown: false, acc: 0, d: 1e9, crew: [], crewShown: false, waveCD: 0, bubbleCD: rnd(5, 15), hornCD: 0, stuckT: 0, best: 1e9, legT: 0 };
    ship.pos.set(x, 0, z); ship.heading = heading; ship.bob = 0; ship.pitch = 0; ship.roll = 0;
    return v;
  }
  addCrew(v, looks) {
    const M = v.ship.model; const spots = M.crewSpots || []; const used = new Set();
    looks.forEach(([look, act], i) => {
      let idx = spots.findIndex((s, k) => !used.has(k) && s.act === act); if (idx < 0) idx = spots.findIndex((s, k) => !used.has(k));
      const ch = makeChar(look, 'trafficCrew'); let pos, rot = 0;
      if (act === 'steer' && M.helmPos) { pos = M.helmPos.clone(); }
      else if (idx >= 0) { used.add(idx); pos = spots[idx].pos.clone(); rot = spots[idx].pos.x > 0 ? Math.PI / 2 : -Math.PI / 2; if (act === 'spyglass') rot = 0; }
      else return;
      if (act === 'spyglass') ch.setTool('spyglass');
      ch.group.position.copy(pos); ch.group.rotation.y = rot; ch.play(act === 'net' ? 'rope' : act);
      v.crew.push({ ch, act, base: rot, anim: act === 'net' ? 'rope' : act, ov: 0 });
    });
  }
  buildMerchant(d, i) {
    const g = this.game; const route = d.route.filter((id) => g.world.islandById(id)); if (route.length < 2) return;
    // waypoints: deep water off each island, on the side facing the previous stop
    const wps = []; for (let k = 0; k < route.length; k++) { const prev = g.world.islandById(route[(k - 1 + route.length) % route.length]); const p = this.offIsland(route[k], prev.x, prev.z, route[k].startsWith('port') ? 90 : 70); if (p) wps.push(p); }
    if (wps.length < 2) return;
    const start = (i * 2 + 1) % wps.length; const a = wps[start], b = wps[(start + 1) % wps.length]; const f = 0.25 + (i % 3) * 0.2;
    const x = a.x + (b.x - a.x) * f, z = a.z + (b.z - a.z) * f;
    const v = this.makeVessel(d.type, { hull: d.hull, sail: d.sail, flag: d.flag, flagColor: d.flagColor || '#1f6fb5' }, 'merchant', x, z, Math.atan2(b.x - a.x, b.z - a.z));
    v.wps = wps; v.wi = (start + 1) % wps.length; v.cruise = d.speed || 7.5; v.captain = d.captain; v.def = d;
    if (!this.deep(x, z, -4)) { v.x = a.x; v.z = a.z; }
    this.addCrew(v, [[CAPTAINS[d.captain]?.look || wardrobe('sailor', i), 'steer'], [wardrobe('sailor', i + 1), 'rope'], [wardrobe('sailor', i + 2), 'spyglass'], [wardrobe('man', i + 3), 'mop']]);
    const it = g.world.addInteract({ id: 'hail_' + i, x: v.x, y: 0, z: v.z, r: v.ship.halfLen + 24, dy: 10, label: `سلام به کشتی ${NPCS[d.captain]?.name || 'تاجر'} 📯`, icon: '📯', modes: ['ship'], enabled: () => v.shown && v.d < 200, use: () => this.hail(v) });
    v.it = it; this.ships.push(v);
  }
  buildFisher(d, i) {
    const g = this.game; const grounds = d.grounds.map(([id, dir]) => this.groundPoint(id, dir)).filter(Boolean); if (!grounds.length) return;
    const p = grounds[0]; const a = rnd(0, Math.PI * 2);
    const v = this.makeVessel(d.type, { hull: d.hull, sail: d.sail || 'white', flag: d.flag || 'wave', flagColor: d.flagColor || '#2a8fd0' }, 'fisher', p.x + Math.sin(a) * 30, p.z + Math.cos(a) * 30, a + Math.PI / 2);
    v.grounds = grounds; v.gi = 0; v.cruise = d.type === 'rowboat' ? 3.2 : 5.5; v.state = 'sail'; v.stateT = 0; v.spot = this.fishSpot(v); v.row = d.type === 'rowboat';
    if (v.row) this.addCrew(v, [[wardrobe('sailor', i + 4), 'row']]);
    else this.addCrew(v, [[wardrobe('sailor', i + 5), 'steer'], [wardrobe('man', i + 2), 'net'], [wardrobe('sailor', i + 7), 'rope']]);
    // the net: a ring of floats on the water while fishing, a full net hanging over the side when hauling
    v.net = new THREE.Group(); for (let k = 0; k < 10; k++) { const b = makeProp('bobber'); const t = (k / 10) * Math.PI * 2; b.position.set(Math.cos(t) * 3.4, 0.05, Math.sin(t) * 3.4); b.scale.setScalar(4); v.net.add(b); }
    const mid = makeProp('netBundle'); mid.scale.set(2.6, 0.25, 2.6); mid.position.y = -0.2; v.net.add(mid);
    v.haul = makeProp('netCatch'); v.haul.scale.setScalar(v.row ? 0.8 : 1.2);
    const A = g.opts.animals; if (A?.GullFlock) { v.gulls = new A.GullFlock(v.row ? 3 : 5); v.gulls.group.scale.setScalar(0.7); }
    this.ships.push(v);
  }
  fishSpot(v) { const G = v.grounds[v.gi % v.grounds.length]; for (let k = 0; k < 10; k++) { const a = rnd(0, Math.PI * 2), r = rnd(0, G.r); const x = G.x + Math.sin(a) * r, z = G.z + Math.cos(a) * r; if (this.deep(x, z, -6)) return { x, z }; } return { x: G.x, z: G.z }; }

  // ---------- per frame ----------
  update(dt) {
    const g = this.game; if (!this.ready || g.mode === 'title' || g.mode === 'loading') return;
    this.frame++; this.hornCD = Math.max(0, this.hornCD - dt);
    const cam = g.camera.position; const P = g.ship; const inside = !!g.inInterior;
    for (let i = 0; i < this.ships.length; i++) {
      const v = this.ships[i]; v.acc += dt;
      const d = Math.hypot(v.x - cam.x, v.z - cam.z); v.d = Math.hypot(v.x - P.pos.x, v.z - P.pos.z);
      const every = d < CLOSE ? 1 : d < NEAR ? 2 : d < MID ? 4 : 8; // far traffic thinks & animates less often
      if ((this.frame + i) % every !== 0) continue;
      const step = Math.min(v.acc, 1); v.acc = 0;
      this.think(v, step, d);
      this.move(v, step, d < NEAR);
      const show = !inside && d < MID + 40;
      if (show !== v.shown) { v.shown = show; if (show) g.scene.add(v.ship.group); else { g.scene.remove(v.ship.group); v.ship.wake.update(0, v.ship.pos, v.heading, 0, false); if (v.gulls) setShown(v.gulls.group, false); if (v.net) { setShown(v.net, false); setShown(v.haul, false); } } }
      if (!show) continue;
      this.sync(v, step, d);
      if (v.it) { v.it.x = v.x; v.it.z = v.z; }
    }
    if (this.hailed && (this.hailed.d > 160 || g.mode !== 'ship') && !g.ui.dialog?.isOpen) this.hailed = null;
  }
  think(v, dt, camD) {
    const g = this.game; const P = g.ship;
    v.legT += dt; v.hornCD = Math.max(0, v.hornCD - dt);
    let tx, tz;
    if (v.kind === 'merchant') {
      const w = v.wps[v.wi]; tx = w.x; tz = w.z; const dw = Math.hypot(tx - v.x, tz - v.z);
      if (dw < 55 || v.legT > 420) { v.wi = (v.wi + 1) % v.wps.length; v.legT = 0; v.best = 1e9; }
      v.target = this.hailed === v ? 0 : v.cruise;
    } else {
      v.stateT += dt;
      if (v.state === 'sail') {
        tx = v.spot.x; tz = v.spot.z; v.target = v.cruise; const dw = Math.hypot(tx - v.x, tz - v.z);
        if (dw < 12 || v.legT > 240) { v.state = 'fish'; v.stateT = 0; v.fishFor = rnd(22, 40); v.legT = 0; }
      } else if (v.state === 'fish') {
        v.target = 0; tx = v.x + Math.sin(v.heading) * 10; tz = v.z + Math.cos(v.heading) * 10;
        if (v.stateT > v.fishFor) { v.state = 'haul'; v.stateT = 0; }
      } else {
        v.target = 0; tx = v.x + Math.sin(v.heading) * 10; tz = v.z + Math.cos(v.heading) * 10;
        if (v.stateT > 5) { v.state = 'sail'; v.stateT = 0; if (Math.random() < 0.35) v.gi++; v.spot = this.fishSpot(v); v.best = 1e9; }
      }
    }
    let desired = Math.atan2(tx - v.x, tz - v.z);
    // stuck detection: no progress toward the target for a long while → skip ahead
    const dist = Math.hypot(tx - v.x, tz - v.z); if (v.target > 0) { if (dist < v.best - 5) { v.best = dist; v.stuckT = 0; } else v.stuckT += dt; if (v.stuckT > 70) { v.stuckT = 0; v.best = 1e9; if (v.kind === 'merchant') v.wi = (v.wi + 1) % v.wps.length; else v.spot = this.fishSpot(v); } }
    // keep clear of the player's ship: steer away + slow down when it is ahead
    const dx = P.pos.x - v.x, dz = P.pos.z - v.z; const dp = Math.hypot(dx, dz); const L = v.ship.halfLen + P.halfLen;
    if (dp < L + 45 && v.target > 0) { const rel = wrapAngle(Math.atan2(dx, dz) - v.heading); if (Math.abs(rel) < 1.2) { desired = v.heading - Math.sign(rel || 1) * 1.1; v.target *= clamp((dp - L) / 45, 0.15, 1); } }
    // other traffic
    for (const o of this.ships) { if (o === v) continue; const ox = o.x - v.x, oz = o.z - v.z; const od = Math.hypot(ox, oz); if (od < v.ship.halfLen + o.ship.halfLen + 14) { const rel = wrapAngle(Math.atan2(ox, oz) - v.heading); if (Math.abs(rel) < 1.3) desired = v.heading - Math.sign(rel || 1) * 0.9; } }
    // land feelers (sampled every ~0.5 s per ship)
    v.feelT = (v.feelT || 0) - dt;
    if (v.feelT <= 0 && v.speed > 0.3) {
      v.feelT = camD > MID ? 1.5 : 0.5; const T = g.terrain; const sc = Math.max(1, v.ship.halfLen / 8); const f1 = 22 * sc, f2 = 45 * sc;
      const h1 = T.heightAt(v.x + Math.sin(v.heading) * f1, v.z + Math.cos(v.heading) * f1), h2 = T.heightAt(v.x + Math.sin(v.heading) * f2, v.z + Math.cos(v.heading) * f2);
      if (h1 > -3 || h2 > -3) { const l = T.heightAt(v.x + Math.sin(v.heading + 0.7) * 40 * sc, v.z + Math.cos(v.heading + 0.7) * 40 * sc), r = T.heightAt(v.x + Math.sin(v.heading - 0.7) * 40 * sc, v.z + Math.cos(v.heading - 0.7) * 40 * sc); v.avoidDir = l < r ? 1 : -1; v.avoidT = h1 > -3 ? 3 : 2; if (h1 > -3) v.target *= 0.5; }
    }
    if (v.avoidT > 0) { v.avoidT -= dt; desired = v.heading + v.avoidDir * 1.2; }
    v.desired = desired;
    // a friendly horn when passing close to the player's ship
    if (v.kind === 'merchant' && g.mode === 'ship' && dp < 110 && v.hornCD <= 0 && this.hornCD <= 0) { v.hornCD = 90; this.hornCD = 25; this.sfx('shipHorn', v.x, 4, v.z, 0.8); }
  }
  move(v, dt, near) {
    const g = this.game; const S = v.ship; const P = g.ship;
    v.speed += clamp(v.target - v.speed, -dt * 0.8, dt * 0.6);
    const turn = (S.def?.turn || 0.8) * 0.3 * clamp(0.3 + v.speed / 6, 0.3, 1);
    const dh = clamp(wrapAngle(v.desired - v.heading), -turn * dt, turn * dt); v.heading = wrapAngle(v.heading + dh); v.steer += (clamp(dh / Math.max(1e-4, turn * dt), -1, 1) - v.steer) * Math.min(1, dt * 3);
    v.x += Math.sin(v.heading) * v.speed * dt; v.z += Math.cos(v.heading) * v.speed * dt;
    // never overlap the player's ship: only the traffic ship is pushed
    const dx = v.x - P.pos.x, dz = v.z - P.pos.z; const dd = Math.hypot(dx, dz); const minD = (v.ship.halfLen + P.halfLen) * 0.6 + 3;
    if (dd < minD && dd > 0.01) { v.x += (dx / dd) * (minD - dd); v.z += (dz / dd) * (minD - dd); v.speed *= 0.5; }
    // ran aground (e.g. squeezed by the player): drift back to deeper water
    if (near && g.terrain.heightAt(v.x, v.z) > -1.2) { const T = g.terrain; const gx = T.heightAt(v.x + 3, v.z) - T.heightAt(v.x - 3, v.z), gz = T.heightAt(v.x, v.z + 3) - T.heightAt(v.x, v.z - 3); const gl = Math.hypot(gx, gz) || 1; v.x -= (gx / gl) * dt * 4; v.z -= (gz / gl) * dt * 4; v.speed *= 0.9; }
    S.pos.set(v.x, 0, v.z); S.heading = v.heading; S.speed = v.speed; S.steer = v.steer;
    S.anchored = v.kind === 'fisher' ? v.state !== 'sail' : this.hailed === v && v.speed < 0.5;
    S.sailTarget = v.target > 0 ? 0.75 : 0; S.sailLevel += (S.sailTarget - S.sailLevel) * Math.min(1, dt * 1.2); S.windPower = 0.6;
  }
  sync(v, dt, camD) {
    const g = this.game; const S = v.ship; const oc = g.ocean; const near = camD < NEAR;
    if (near) {
      const fx = Math.sin(v.heading), fz = Math.cos(v.heading); const L = S.halfLen * 0.8, B = S.model.beam * 0.45;
      const hb = oc.heightAt(v.x + fx * L, v.z + fz * L), hs = oc.heightAt(v.x - fx * L, v.z - fz * L), hl = oc.heightAt(v.x + fz * B, v.z - fx * B), hr = oc.heightAt(v.x - fz * B, v.z + fx * B);
      const k = Math.min(1, dt * 3); S.bob += ((hb + hs + hl + hr) * 0.25 - S.bob) * k;
      const sd = clamp(12 / S.model.length, 0.35, 1.2); S.pitch += (Math.atan2(hs - hb, L * 2) * sd - S.pitch) * Math.min(1, dt * 2.5); S.roll += (clamp(Math.atan2(hl - hr, B * 2) * sd - v.steer * 0.04, -0.3, 0.3) - S.roll) * Math.min(1, dt * 2.2);
    } else { S.bob = oc.heightAt(v.x, v.z); S.pitch *= 0.9; S.roll *= 0.9; }
    S.sync(dt, g.weather.wind, g.sky.night);
    if (!near) S.wake.update(dt, S.pos, v.heading, v.speed, false);
    // crew: shown & animated only close to the camera; they wave at the player's ship
    const crewOn = camD < CREW_D;
    if (crewOn !== v.crewShown) { v.crewShown = crewOn; for (const c of v.crew) setShown(c.ch, crewOn, S.model.root); }
    if (crewOn) this.animCrew(v, dt);
    // fishing gear & gulls
    if (v.kind === 'fisher') {
      const netOn = v.state === 'fish' && camD < 300; setShown(v.net, netOn, g.scene);
      if (netOn) { const side = S.model.beam * 0.5 + 4.2; v.net.position.set(v.x + Math.cos(v.heading) * side, oc.heightAt(v.x, v.z) + 0.05, v.z - Math.sin(v.heading) * side); v.net.rotation.y = v.heading + v.legT * 0.05; }
      const haulOn = v.state === 'haul' && camD < 200; setShown(v.haul, haulOn, S.model.root);
      if (haulOn) { const k = clamp(v.stateT / 2.5, 0, 1); v.haul.position.set(S.model.beam * 0.5 + 0.8, S.model.dm.deck - 1.6 + k * 2.4, 0); if (v.stateT < 0.2 && camD < 120) { g.particles.splash?.(_v.set(v.x + Math.cos(v.heading) * 4, S.bob, v.z - Math.sin(v.heading) * 4), 0.6); this.sfx('splashSmall', v.x, 1, v.z, 0.7); } }
      if (v.gulls) { const gOn = camD < 320; setShown(v.gulls.group, gOn, g.scene); if (gOn) { v.gulls.group.position.set(v.x, S.bob - 7, v.z); v.gulls.update(dt); if (v.state !== 'sail' && Math.random() < dt * 0.15 && camD < 120) this.sfx('seagull', v.x, 12, v.z, 0.4); } }
    }
  }
  animCrew(v, dt) {
    const g = this.game; const P = g.ship; const S = v.ship; const near = v.d < 55 && g.mode === 'ship';
    v.waveCD = Math.max(0, v.waveCD - dt); v.bubbleCD -= dt;
    if (near && v.waveCD <= 0) { v.waveCD = 14; for (const c of v.crew) if (c.act !== 'steer' && c.act !== 'row') c.ov = rnd(2, 3.5); if (v.bubbleCD <= 0) { v.bubbleCD = rnd(10, 20); const c = v.crew.find((x) => x.act !== 'steer') || v.crew[0]; if (c?.ch.group.parent) this.game.sys.townlife?.bubbles?.show(c.ch.group, pick(v.kind === 'fisher' ? SEA_TEXT.fishers : SEA_TEXT.wave), 2.6); } }
    for (const c of v.crew) {
      let anim = c.anim;
      if (c.ov > 0) { c.ov -= dt; anim = 'wave'; const rel = wrapAngle(Math.atan2(P.pos.x - v.x, P.pos.z - v.z) - v.heading); c.ch.group.rotation.y += wrapAngle(rel - c.ch.group.rotation.y) * Math.min(1, dt * 6); }
      else { c.ch.group.rotation.y += wrapAngle(c.base - c.ch.group.rotation.y) * Math.min(1, dt * 3); if (v.kind === 'fisher' && c.act === 'net') anim = v.state === 'sail' ? 'idle' : v.state === 'haul' ? 'rope' : 'fish'; if (c.act === 'row') anim = v.speed > 0.3 ? 'row' : 'idle'; }
      c.ch.play(anim); c.ch.update(dt, 0);
    }
    void S;
  }
  sfx(name, x, y, z, vol = 1) {
    const g = this.game; const c = g.camera.position; const dx = x - c.x, dz = z - c.z; const d = Math.hypot(dx, dz, y - c.y); if (d > 160) return;
    _v.set(1, 0, 0).applyQuaternion(g.camera.quaternion); const pan = d > 0.5 ? clamp((dx * _v.x + dz * _v.z) / d, -1, 1) * 0.7 : 0;
    g.audio?.play?.(name, { distance: d, pan, volume: vol });
  }

  // ---------- trading with a hailed merchant ----------
  hail(v) {
    const g = this.game; const D = g.ui.dialog; if (!D) return;
    if (g.sys.combat?.inBattle?.()) { g.toast(SEA_TEXT.hailBusy, 'red'); return; }
    this.hailed = v; this.sfx('shipHorn', v.x, 4, v.z, 1); for (const c of v.crew) c.ov = 2.5;
    const C = CAPTAINS[v.captain]; const met = (g.state.story.flags.metTraders = g.state.story.flags.metTraders || {}); const first = !met[v.captain]; met[v.captain] = true;
    this.shop(v, first ? C.hello[0] : pick(C.hello));
  }
  price(id, f) { return Math.max(1, Math.round((ITEMS[id]?.value || 10) * f)); }
  sellList(v) { const C = CAPTAINS[v.captain]; const inv = this.game.state.inv; return Object.keys(inv).filter((k) => { const it = ITEMS[k]; if (!it || !inv[k] || it.museum) return false; return C.buys === 'gems' ? it.kind === 'gem' : it.kind === 'fish'; }); }
  shop(v, text) {
    const g = this.game; const D = g.ui.dialog; const C = CAPTAINS[v.captain]; const S = g.state; const who = v.captain;
    const ch = [];
    for (const [id, f] of C.sells) { const it = ITEMS[id]; if (!it) continue; const p = this.price(id, f); ch.push({ text: `${it.icon} ${it.name} — ${fa(p)} سکه`, onPick: () => this.buy(v, id, p) }); }
    const sell = this.sellList(v); if (sell.length) { const total = sell.reduce((a, k) => a + this.price(k, 0.9) * S.inv[k], 0); ch.push({ text: `${C.buys === 'gems' ? '💎 فروش جواهرها' : '🐟 فروش ماهی‌ها'} (+${fa(total)})`, onPick: () => this.sellAll(v, sell) }); }
    ch.push({ text: '📜 خبر تازه چی داری؟', onPick: () => this.news(v) });
    ch.push({ text: '👋 خداحافظ', onPick: () => { this.hailed = null; g.toast(`${NPCS[who].name}: ${pick(SEA_TEXT.bye)}`, 'green'); } });
    D.show([{ who, text }], { choices: ch });
  }
  buy(v, id, p) {
    const g = this.game; const S = g.state; const it = ITEMS[id];
    if (S.gold < p) { g.audio.play('error'); this.shop(v, 'ای وای! سکه‌هات کافی نیست. 🪙 یه چیز دیگه؟'); return; }
    const ammo = it.kind === 'ammo'; // cannon shot goes to the ammo racks and takes no cargo space (as at the market)
    if (!ammo && it.kind !== 'quest' && g.cargoUsed() + 1 > g.cargoMax()) { g.audio.play('error'); this.shop(v, 'انبار کشتیت پره! 📦 اول یه چیزی بفروش.'); return; }
    g.addGold(-p, false);
    if (ammo) { const a = id === 'chainShot' ? 'chain' : 'color'; S.ammo[a] = (S.ammo[a] || 0) + 1; g.toast(`${it.icon} ${it.name}`, 'green'); } else g.addItem(id, 1);
    g.audio.play('buy');
    this.shop(v, pick(['خرید خوبی بود! 😄 دیگه چی؟', 'نوش جون! / مبارکت باشه! 🎁', 'معامله با تو کیف داره! چیز دیگه‌ای؟']));
  }
  sellAll(v, list) {
    const g = this.game; const S = g.state; let total = 0;
    for (const k of list) { const n = S.inv[k] || 0; if (!n) continue; total += this.price(k, 0.9) * n; g.removeItem(k, n); }
    if (total) { g.addGold(total); g.stat('sold'); g.audio.play('sell'); }
    this.shop(v, total ? `عالیه! ${fa(total)} سکه مال تو. 🪙` : 'چیزی برای فروش نداری! 😅');
  }
  news(v) {
    const g = this.game; const C = CAPTAINS[v.captain]; const T = g.sys.treasure; let text = pick(C.news);
    const tips = (g.state.story.flags.traderTips = g.state.story.flags.traderTips || {}); const day = g.state.world?.day || 1;
    if (text.includes('❌') && tips[v.captain] === day) text = C.news.find((x) => !x.includes('❌')) || 'امروز دریا آرومه؛ خبری نیست! 🌊';
    if (text.includes('❌')) {
      // never on an island that is still a secret (the storm-crown island before the last chapter)
      tips[v.captain] = day; const hidden = T?.sites.filter((s) => { if (s.kind !== 'hidden' || T.isDone(s.id) || s.revealed) return false; const i = g.world.islandById(s.island); return !(i?.hidden && !i.revealed); }) || [];
      if (hidden.length) {
        const s = hidden[Math.floor(Math.random() * hidden.length)]; s.revealed = true; s.kind = 'map'; s.traderTip = true; T.refreshMarks();
        (g.state.story.flags.traderSites = g.state.story.flags.traderSites || {})[s.id] = 1; // kept in the save (see applyTips)
        const isl = g.world.islandById(s.island); text = `یه خبر داغ: زیر ماسه‌های «${isl?.name || ''}» یه گنج خوابیده! روی نقشه‌ت علامت زدم. ❌`;
      }
      else text = C.news.find((x) => !x.includes('❌')) || 'امروز دریا آرومه؛ خبری نیست! 🌊';
    }
    this.shop(v, text);
  }

  // ---------- map / hooks ----------
  // map / minimap dots: only ships within sight (SPOT_D) of the hero, so the map doesn't give away far seas
  mapShips() { const out = this._dots || (this._dots = []); out.length = 0; if (!this.ready) return out; const g = this.game; const f = g.mode === 'ship' ? g.ship.pos : g.player.pos; for (const v of this.ships) { if (Math.abs(v.x - f.x) > SPOT_D || Math.abs(v.z - f.z) > SPOT_D || g.inInterior) continue; const p = v.dot || (v.dot = { x: 0, z: 0, kind: v.kind }); p.x = v.x; p.z = v.z; out.push(p); } return out; }
  onStart() {
    this.hailed = null; this.applyTips();
    // saves from before cannon shot bought at sea went to the ammo racks: move it there from the hold
    const S = this.game.state; if (S?.inv && S.ammo) for (const [k, a] of [['chainShot', 'chain'], ['colorShot', 'color']]) if (S.inv[k] > 0) { S.ammo[a] = (S.ammo[a] || 0) + S.inv[k]; delete S.inv[k]; }
  }
  // treasure spots the merchants marked (news ❌) live in the save: mark them again after a load or a restart, and unmark
  // the ones from another game after a new game or a load
  applyTips() {
    const T = this.game.sys.treasure; if (!T?.sites) return; const keep = this.game.state?.story?.flags?.traderSites || {};
    for (const s of T.sites) {
      if (s.traderTip && !keep[s.id]) { s.traderTip = false; s.revealed = false; s.kind = 'hidden'; }
      else if (keep[s.id] && s.kind === 'hidden') { s.traderTip = true; s.revealed = true; s.kind = 'map'; }
    }
    T.refreshMarks();
  }
  reset() { this.hailed = null; }
  save() {}
  debugInfo() { return this.ships.map((v) => ({ kind: v.kind, x: Math.round(v.x), z: Math.round(v.z), speed: +v.speed.toFixed(1), shown: v.shown, d: Math.round(v.d), state: v.state || null, wi: v.wi ?? null, h: +this.game.terrain.heightAt(v.x, v.z).toFixed(1) })); }
}
