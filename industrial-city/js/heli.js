import { THREE, G, PI, clamp, damp, rand, smooth } from './core.js';
import { M, paint } from './materials.js';
import { T, signTexture } from './textures.js';
import { Kit } from './kit.js';
import { box, cyl, GEO } from './build.js';
import { Drivable, NOCTL } from './drive.js';
import { placeColliders, syncColliders, removeColliders } from './cars.js';
import { groundHeight } from './physics.js';
import { terrainAt } from './terrain.js';
import { Audio } from './audio.js';
import { FX, emit } from './particles.js';
import { qLevel } from './gfx.js';
import { ownMat, signBoard } from './zonekit.js';

// ---------------------------------------------------------------------------------------------
// A rescue helicopter on a pad in every zone. Climb in and fly: the stick (or WASD) tilts it
// forward and back and turns it, up / down (Space / Shift, or the two buttons) climb and sink,
// and with nothing held it hovers where it is. It lands on the ground, on roofs and on hills,
// stirs up dust when it is low, lights the ground with a searchlight at night, and flying out
// past the mountains takes it to the next zone.
// ---------------------------------------------------------------------------------------------
const TILT_Y = 1.4, ROTOR_R = 5.1, CEIL = 210;
const SKID = [[1.05, 1.7], [-1.05, 1.7], [1.05, -1.5], [-1.05, -1.5], [0, 0.2]];
const TAILPT = [0, -6.1];
const _v = new THREE.Vector3();
let discTex = null, beamTex = null, sockTex = null;

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
// the blur of the spinning blades: faint near the hub, a darker band where the tips pass
function rotorDiscTex() {
  if (discTex) return discTex;
  const c = canvas(256, 256), x = c.getContext('2d'), g = x.createRadialGradient(128, 128, 8, 128, 128, 128);
  g.addColorStop(0, 'rgba(40,42,46,0)'); g.addColorStop(0.12, 'rgba(40,42,46,0.25)'); g.addColorStop(0.7, 'rgba(40,42,46,0.45)');
  g.addColorStop(0.9, 'rgba(30,32,36,0.75)'); g.addColorStop(0.94, 'rgba(230,200,60,0.7)'); g.addColorStop(1, 'rgba(40,42,46,0)');
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  x.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 90; i++) { const a = Math.random() * PI * 2; x.strokeStyle = 'rgba(0,0,0,' + (0.04 + Math.random() * 0.08) + ')'; x.lineWidth = 1 + Math.random() * 2; x.beginPath(); x.arc(128, 128, 20 + Math.random() * 100, a, a + 0.6 + Math.random()); x.stroke(); }
  discTex = new THREE.CanvasTexture(c); discTex.colorSpace = THREE.SRGBColorSpace;
  return discTex;
}
// the searchlight beam: bright at the lamp, fading out along the cone
function beamTexture() {
  if (beamTex) return beamTex;
  const c = canvas(8, 128), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.45)'); g.addColorStop(0.7, 'rgba(255,255,255,0.08)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 8, 128);
  beamTex = new THREE.CanvasTexture(c);
  return beamTex;
}
function sockTexture() {
  if (sockTex) return sockTex;
  const c = canvas(64, 128), x = c.getContext('2d');
  for (let i = 0; i < 5; i++) { x.fillStyle = i % 2 ? '#f4f4f0' : '#ff5a14'; x.fillRect(0, (i * 128) / 5, 64, 128 / 5 + 1); }
  sockTex = new THREE.CanvasTexture(c); sockTex.colorSpace = THREE.SRGBColorSpace;
  return sockTex;
}
function textPlane(lines, w, h, opts) {
  const t = signTexture(lines, Object.assign({ bg: 'rgba(0,0,0,0)', border: false, w: 512, h: Math.round((512 * h) / w) }, opts));
  const m = ownMat(new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.4, metalness: 0.2, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), true);
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
}
// a light on the airframe: a small lens and the glow around it
function navLight(parent, color, x, y, z, s = 0.09, glow = 1.1) {
  const mat = ownMat(new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0, roughness: 0.3 }));
  const m = new THREE.Mesh(GEO.sph, mat); m.scale.setScalar(s); m.position.set(x, y, z); parent.add(m);
  const sp = new THREE.Sprite(ownMat(new THREE.SpriteMaterial({ map: T.glow, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 })));
  sp.position.set(x, y, z); sp.scale.setScalar(glow); parent.add(sp);
  return { mat, sp, set(k, glowK = k) { mat.emissiveIntensity = k * 3; sp.material.opacity = glowK; } };
}

function buildModel(H) {
  const tilt = new THREE.Group(); tilt.position.y = TILT_Y; H.g.add(tilt);
  const base = new THREE.Group(); base.position.y = -TILT_Y; tilt.add(base);
  H.tilt = tilt; H.base = base;
  const k = new Kit();
  const red = paint(0xc81e28, 0.32, 0.45), white = paint(0xf0f0ea, 0.38, 0.3), dark = paint(0x24272c, 0.5, 0.5), skid = paint(0x8d939a, 0.3, 0.85), blade = paint(0x2a2d32, 0.45, 0.5);
  // ---- skids and cross tubes
  for (const sx of [1.05, -1.05]) {
    k.rod(skid, sx, 0.07, -1.7, sx, 0.07, 1.75, 0.05, 10);
    k.rod(skid, sx, 0.07, 1.75, sx, 0.3, 2.12, 0.05, 10);
    k.rod(skid, sx, 0.07, -1.7, sx, 0.15, -1.92, 0.05, 10);
    for (const z of [1.05, -0.95]) { k.rod(skid, sx, 0.07, z, sx * 0.9, 0.5, z, 0.045, 8); k.rod(skid, sx * 0.9, 0.5, z, sx * 0.42, 0.74, z, 0.045, 8); }
    k.box(M.rubberBlack, 0.08, 0.04, 0.3, sx, 0.03, 1.2); k.box(M.rubberBlack, 0.08, 0.04, 0.3, sx, 0.03, -1.2);
  }
  // ---- the cabin: an egg of painted panels with a glass bubble at the front
  const S = (ps, pl, ts, tl) => new THREE.SphereGeometry(1, 30, 18, ps, pl, ts, tl);
  const F0 = PI / 2 - 1.2, FL = 2.4, BX = 0.98, BY = 0.84, BZ = 2.05, CY = 1.42, CZ = 0.35;
  k.put(S(F0 + FL, PI * 2 - FL, 0, PI), red, 0, CY, CZ, 0, 0, 0, BX, BY, BZ);
  k.put(S(F0, FL, 1.72, PI - 1.72), red, 0, CY, CZ, 0, 0, 0, BX, BY, BZ);
  k.put(S(F0, FL, 0, 0.3), red, 0, CY, CZ, 0, 0, 0, BX, BY, BZ);
  k.put(S(F0, FL, 0.3, 1.42), M.carGlass, 0, CY, CZ, 0, 0, 0, BX, BY, BZ, false);
  // rear cabin windows and a white belly stripe
  for (const [ps, pl] of [[-0.42, 0.66], [PI - 0.24, 0.66]]) k.put(S(ps, pl, 0.62, 0.58), M.glassDark, 0, CY, CZ, 0, 0, 0, BX * 1.006, BY * 1.006, BZ * 1.006, false);
  k.put(S(F0 + FL, PI * 2 - FL, 1.7, 0.18), white, 0, CY, CZ, 0, 0, 0, BX * 1.004, BY * 1.004, BZ * 1.004, false);
  // door seams and handles
  for (const sx of [1, -1]) {
    k.box(dark, 0.02, 0.9, 0.02, sx * 0.97, 1.42, -0.55, 0, 0, sx * 0.08, false);
    k.box(M.chrome, 0.03, 0.04, 0.18, sx * 0.985, 1.3, -0.25, 0, 0, 0, false);
    k.box(dark, 0.04, 0.03, 1.6, sx * 0.86, 0.95, 0.1, 0, 0, 0, false); // step rail
  }
  // ---- engine deck, intakes, exhausts, mast
  k.put(S(0, PI * 2, 0, PI), white, 0, 2.16, -0.5, 0, 0, 0, 0.6, 0.4, 1.3);
  for (const sx of [1, -1]) {
    k.box(dark, 0.06, 0.2, 0.45, sx * 0.52, 2.28, -0.1, 0, 0, 0, false);
    k.rod(dark, sx * 0.3, 2.22, -1.55, sx * 0.38, 2.28, -1.95, 0.12, 10);
    k.cyl(M.black, 0.1, 0.02, sx * 0.38, 2.28, -1.96, PI / 2 + 0.15, 0, 0, 10, false);
  }
  k.cyl(M.darkSteel, 0.09, 0.6, 0, 2.72, -0.1);
  k.cyl(M.steel, 0.21, 0.07, 0, 2.6, -0.1, 0, 0, 0, 16);
  for (let i = 0; i < 3; i++) { const a = (i * PI * 2) / 3; k.rod(M.steel, Math.cos(a) * 0.18, 2.6, -0.1 + Math.sin(a) * 0.18, Math.cos(a) * 0.1, 2.86, -0.1 + Math.sin(a) * 0.1, 0.015, 6); }
  // ---- tail boom, fins, stabiliser
  const taper = new THREE.CylinderGeometry(0.42, 1, 1, 14);
  k.span(taper, red, 0, 1.62, -1.25, 0, 1.92, -6.2, 0.36, 0.36);
  k.rod(white, 0, 1.69, -2.5, 0, 1.72, -2.9, 0.315, 14);
  k.rod(white, 0, 1.83, -4.9, 0, 1.85, -5.05, 0.21, 14);
  k.box(red, 0.07, 1.3, 0.78, 0, 2.38, -6.05, -0.38, 0, 0);
  k.box(red, 0.06, 0.62, 0.5, 0, 1.5, -6.0, 0.42, 0, 0);
  k.box(white, 1.72, 0.05, 0.42, 0, 1.79, -5.25);
  for (const sx of [1, -1]) k.box(red, 0.04, 0.34, 0.4, sx * 0.86, 1.82, -5.25);
  k.rod(skid, 0, 1.25, -5.9, 0, 1.05, -6.3, 0.03, 6); // tail skid
  k.cyl(M.darkSteel, 0.07, 0.25, 0.11, 2.5, -6.2, 0, 0, PI / 2, 10);
  // ---- inside: floor, seats, panel, controls
  k.box(dark, 1.5, 0.05, 2.7, 0, 0.78, 0.5, 0, 0, 0, false);
  for (const sx of [-0.38, 0.38]) {
    k.box(M.seatDark, 0.48, 0.12, 0.48, sx, 1.0, 0.72, 0, 0, 0, false);
    k.box(M.seatDark, 0.48, 0.72, 0.1, sx, 1.4, 0.44, -0.12, 0, 0, false);
    k.box(M.seatDark, 0.3, 0.16, 0.08, sx, 1.84, 0.39, -0.12, 0, 0, false);
    k.box(M.darkSteel, 0.4, 0.2, 0.4, sx, 0.88, 0.72, 0, 0, 0, false);
  }
  k.box(M.seatTan, 1.2, 0.12, 0.5, 0, 1.0, -0.62, 0, 0, 0, false);
  k.box(M.seatTan, 1.1, 0.62, 0.1, 0, 1.36, -0.88, 0, 0, 0, false);
  k.box(dark, 1.3, 0.34, 0.24, 0, 1.4, 1.6, -0.55, 0, 0, false);
  k.box(dark, 0.32, 0.5, 0.3, 0, 1.05, 1.35, 0, 0, 0, false); // centre console
  for (const sx of [-0.32, 0.32]) k.box(M.screen, 0.34, 0.2, 0.02, sx, 1.47, 1.465, -0.55, 0, 0, false);
  k.box(M.screen, 0.18, 0.12, 0.02, 0, 1.29, 1.2, -0.2, 0, 0, false);
  k.rod(M.black, -0.38, 0.84, 1.08, -0.38, 1.22, 1.02, 0.018, 6); k.sph(M.black, 0.04, -0.38, 1.24, 1.02, false);
  k.rod(M.black, -0.66, 0.96, 0.78, -0.66, 1.08, 1.12, 0.018, 6);
  for (const sx of [-0.48, -0.28]) k.box(M.darkSteel, 0.09, 0.03, 0.16, sx, 0.84, 1.42, 0.5, 0, 0, false); // pedals
  // ---- searchlight under the nose
  k.cyl(dark, 0.14, 0.2, -0.38, 0.7, 1.88, 0.5, 0, 0, 12);
  k.rod(dark, -0.38, 0.82, 1.82, -0.38, 0.7, 1.86, 0.04, 6);
  k.toGroup(base);
  base.traverse((o) => { if (o.isMesh) { o.castShadow = o.material !== M.carGlass; o.receiveShadow = true; } });
  // lens of the searchlight (glows when it is on)
  H.lensMat = ownMat(new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xfff0d0, emissiveIntensity: 0, roughness: 0.1 }));
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.12, 16), H.lensMat);
  lens.position.set(-0.38, 0.62, 1.94); lens.rotation.x = PI / 2 + 0.5; base.add(lens);
  // ---- markings
  for (const sx of [1, -1]) {
    const t = textPlane(['امداد صنعت‌شهر'], 1.5, 0.34, { fg: '#ffffff', size: 74 });
    t.position.set(sx * 0.29, 1.78, -3.55); t.rotation.set(0, sx * PI / 2, -sx * 0.06); base.add(t);
    const r = textPlane(['EP-SSH'], 0.62, 0.22, { fg: '#ffffff', size: 70 });
    r.position.set(sx * 0.045, 2.35, -6.08); r.rotation.y = sx * PI / 2; base.add(r);
    const e = textPlane(['۱۱۲'], 0.5, 0.34, { fg: '#ffffff', size: 110 });
    e.position.set(sx * 0.99, 1.5, -0.62); e.rotation.y = sx * PI / 2; e.scale.x = 0.92; base.add(e);
  }
  // ---- main rotor: hub, four blades (they droop when they stop), and the blur disc
  const rot = new THREE.Group(); rot.position.set(0, 2.98, -0.1); base.add(rot); H.rot = rot;
  const hub = new THREE.Mesh(GEO.cyl(14), M.darkSteel); hub.scale.set(0.22, 0.16, 0.22); rot.add(hub);
  const cap = new THREE.Mesh(GEO.sph, M.darkSteel); cap.scale.set(0.16, 0.1, 0.16); cap.position.y = 0.1; rot.add(cap);
  H.blades = [];
  const tipMat = paint(0xf2c200, 0.4, 0.3);
  for (let i = 0; i < 4; i++) {
    const piv = new THREE.Group(); piv.rotation.y = (i * PI) / 2; rot.add(piv);
    const fold = new THREE.Group(); fold.position.x = 0.22; piv.add(fold);
    const b = new THREE.Mesh(GEO.box, blade); b.scale.set(4.75, 0.045, 0.27); b.position.x = 2.5; b.castShadow = true; fold.add(b);
    const tip = new THREE.Mesh(GEO.box, tipMat); tip.scale.set(0.34, 0.05, 0.28); tip.position.x = 4.72; fold.add(tip);
    const grip = new THREE.Mesh(GEO.box, M.darkSteel); grip.scale.set(0.34, 0.09, 0.14); grip.position.x = 0.08; fold.add(grip);
    H.blades.push(fold);
  }
  const disc = new THREE.Mesh(new THREE.CircleGeometry(ROTOR_R, 48), ownMat(new THREE.MeshStandardMaterial({ map: rotorDiscTex(), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, roughness: 0.6 })));
  disc.rotation.x = -PI / 2; disc.position.set(0, 2.99, -0.1); disc.renderOrder = 2; base.add(disc); H.disc = disc;
  // ---- tail rotor
  const tr = new THREE.Group(); tr.position.set(0.24, 2.5, -6.2); base.add(tr); H.tr = tr;
  for (const [w, h] of [[1.36, 0.13], [0.13, 1.36]]) { const b = new THREE.Mesh(GEO.box, blade); b.scale.set(0.03, w, h); tr.add(b); }
  const tdisc = new THREE.Mesh(new THREE.CircleGeometry(0.7, 24), disc.material); tdisc.rotation.y = PI / 2; tdisc.position.set(0.25, 2.5, -6.2); base.add(tdisc); H.tdisc = tdisc;
  // ---- lights: red on the left, green on the right, red beacons, a white tail strobe
  H.navL = navLight(base, 0xff2a1a, 0.88, 1.82, -5.25, 0.06, 0.9);
  H.navR = navLight(base, 0x29ff5a, -0.88, 1.82, -5.25, 0.06, 0.9);
  H.beacon = navLight(base, 0xff2a1a, 0, 2.56, -1.55, 0.08, 2.2);
  H.beacon2 = navLight(base, 0xff2a1a, 0, 0.6, 0.0, 0.07, 1.8);
  H.strobe = navLight(base, 0xffffff, 0, 3.02, -6.32, 0.06, 2.6);
  // ---- searchlight: one real spot light (kept in the scene, dark when off) and a soft beam
  const spot = new THREE.SpotLight(0xfff2dc, 0, 110, 0.4, 0.55, 1.15);
  spot.position.set(-0.38, 0.62, 1.95); spot.castShadow = false; base.add(spot);
  spot.target.position.set(-0.38, -12, 12); base.add(spot.target);
  H.spot = spot;
  const beamGeo = new THREE.CylinderGeometry(0.16, 6.5, 36, 28, 1, true); beamGeo.translate(0, -18, 0);
  const beam = new THREE.Mesh(beamGeo, ownMat(new THREE.MeshBasicMaterial({ map: beamTexture(), color: 0xfff0cc, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: true })));
  beam.position.copy(spot.position); beam.rotation.x = -Math.atan2(12.6, 12.6); beam.renderOrder = 5; beam.visible = false; base.add(beam); H.beam = beam;
  // exhaust outlet (for the smoke of a cold start)
  H.exhaust = new THREE.Object3D(); H.exhaust.position.set(0.38, 2.28, -2.0); base.add(H.exhaust);
}

// height-aware "nobody and nothing here": a place to step out (on the ground or on a roof)
function freeAt(x, y, z, r) {
  for (const c of G.colliders) {
    if (c.tag === 'heli' || c.y1 <= y + 0.2 || c.y0 >= y + 1.7) continue;
    const dx = x - c.x, dz = z - c.z;
    if (Math.abs(dx) > c.br + r || Math.abs(dz) > c.br + r) continue;
    if (c.t === 1) { if (dx * dx + dz * dz < (c.r + r) ** 2) return false; continue; }
    const lx = dx * c.c - dz * c.s, lz = dx * c.s + dz * c.c;
    if (Math.abs(lx) < c.hx + r && Math.abs(lz) < c.hz + r) return false;
  }
  return true;
}

export class PlayerHeli extends Drivable {
  constructor(K, x, z, yaw, y = 0) {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = yaw; g.name = 'heli';
    K.group.add(g);
    super(K, g, { kind: 'heli', name: 'هلیکوپتر', reach: 3.3, exitX: 1.9, back: 3, camDist: 12.5, camH: 2.3, tag: 'heli', seat: { x: -0.38, y: 0.7, z: 0.8 } });
    this.air = true; this.color = 0xc81e28;
    buildModel(this);
    this.cols = placeColliders([{ x: 0, z: 0.45, hx: 0.98, hz: 1.95, y0: 0, y1: 2.35 }, { x: 0, z: -3.9, hx: 0.3, hz: 2.35, y0: 1.2, y1: 2.6 }], x, z, yaw, true, 'heli');
    for (const c of this.cols) { this.own.add(c); c.b0 = c.y0; c.b1 = c.y1; c.y0 += y; c.y1 += y; }
    this.o.boxes = [
      { x: 0, z: 0.45, hx: 1.05, hz: 2.05, l0: 0.35, l1: 2.45, y0: 0, y1: 0 },
      { x: 0, z: -3.95, hx: 0.34, hz: 2.4, l0: 1.25, l1: 2.6, y0: 0, y1: 0 },
      { x: 0, z: -0.1, hx: 3.6, hz: 3.6, l0: 2.75, l1: 3.15, y0: 0, y1: 0, people: false },
    ];
    this.vx = 0; this.vz = 0; this.vy = 0; this.spin = 0; this.yawRate = 0; this.pitch = 0; this.roll = 0;
    this.light = null; this.lightK = 0; this.ph = rand(0, 6); this.landedT = 0; this.airT = 0; this.sndOn = false;
    this.gy = y; this.h = 0;
    // a soft shadow on the ground, so its height reads at a glance
    this.blob = new THREE.Mesh(new THREE.CircleGeometry(1, 32), ownMat(new THREE.MeshBasicMaterial({ map: T.soft, color: 0x000000, transparent: true, opacity: 0, depthWrite: false })));
    this.blob.rotation.x = -PI / 2; this.blob.renderOrder = 1; K.group.add(this.blob);
    K.anim.push((dt) => this.update(dt));
  }
  get airborne() { return this.h > 0.08; }
  near(p) { return !this.dead && Math.hypot(p.pos.x - this.g.position.x, p.pos.z - this.g.position.z) < this.o.reach && Math.abs(p.pos.y - this.g.position.y) < 1.6; }
  enter(p) {
    this.player = p; this.exitReq = false; this.autoLand = false;
    p.drive = this; p.cancelWork(); p.emote = null; p.action = null; p.vel.set(0, 0, 0);
    const s = this.o.seat;
    this.tilt.add(p.root); p.root.position.set(s.x, s.y - TILT_Y, s.z); p.root.rotation.set(0, 0, 0); p.root.scale.setScalar(1);
    Audio.play('door', 0.5);
    G.ui && G.ui.driveHud(true, 'heli');
    if (this.spin < 0.5) G.ui && G.ui.toast('موتور روشن شد؛ صبر کن پره‌ها به دور کامل برسند، بعد «بالا» را نگه دار.', 'radio', 'برج مراقبت', 4200);
    this.onEnter && this.onEnter(p);
  }
  requestExit() {
    if (this.airborne) {
      this.autoLand = !this.autoLand; Audio.play('click');
      G.ui && G.ui.toast(this.autoLand ? 'فرود خودکار... هلیکوپتر آرام پایین می‌رود.' : 'فرود خودکار لغو شد.', '', null, 2000);
      return;
    }
    this.finishExit();
  }
  finishExit(force = false) {
    const p = this.player; if (!p) return true;
    const g = this.g, c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y), y0 = g.position.y;
    let spot = null;
    for (const [lx, lz] of [[1.9, 0.6], [-1.9, 0.6], [1.9, -1.1], [-1.9, -1.1], [0, 3.4], [2.9, 2.4], [-2.9, 2.4], [0, -2.2]]) {
      const x = g.position.x + lx * c + lz * s, z = g.position.z - lx * s + lz * c;
      const gy = groundHeight(x, y0 + 0.6, z, 0.25);
      if (Math.abs(gy - y0) < 0.75 && freeAt(x, gy, z, 0.32)) { spot = [x, gy, z]; break; }
    }
    if (!spot && !force) { Audio.play('deny'); G.ui && G.ui.toast('اینجا جای پیاده شدن نیست؛ کمی جابه‌جا شو.', '', null, 2400); return false; }
    if (!spot) { const x = g.position.x + 1.9 * c, z = g.position.z - 1.9 * s; spot = [x, Math.max(0, groundHeight(x, y0 + 0.6, z, 0.25)), z]; }
    this.player = null; this.exitReq = false; this.autoLand = false; this.ctl = null;
    p.drive = null; p.root.scale.setScalar(1);
    p.place(spot[0], spot[1], spot[2], g.rotation.y);
    Audio.play('door', 0.5);
    G.ui && G.ui.driveHud(false);
    this.onExit && this.onExit(p);
    return true;
  }
  action() { return { label: this.airborne ? (this.autoLand ? 'لغو فرود خودکار' : 'فرود خودکار') : 'پیاده شدن', go: () => this.requestExit() }; }
  // the horn button switches the searchlight
  horn() {
    const on = !(this.lightK > 0.5);
    this.light = on; Audio.play('click');
    G.ui && G.ui.toast(on ? 'نورافکن روشن شد.' : 'نورافکن خاموش شد.', '', null, 1400);
  }
  setBoxes(y) { for (const b of this.o.boxes) { b.y0 = y + b.l0; b.y1 = y + b.l1; if (b.people !== false) b.people = y < 1.2; } }
  groundUnder(x, y, z, yaw) {
    const c = Math.cos(yaw), s = Math.sin(yaw); let g = 0;
    for (const [lx, lz] of SKID) { const h = groundHeight(x + lx * c + lz * s, y + 0.3, z - lx * s + lz * c, 0.2, G.colliders, 'heli'); if (h > g) g = h; }
    return g;
  }
  terrainTop(x, z, yaw, y) {
    const c = Math.cos(yaw), s = Math.sin(yaw); let t = -Infinity;
    for (const [lx, lz] of [...SKID, TAILPT]) { const h = terrainAt(x + lx * c + lz * s, z - lx * s + lz * c, y); if (h > t) t = h; }
    return t;
  }
  bumpInto(hit, sp) {
    this.vx *= -0.3; this.vz *= -0.3;
    if (sp > 2.5 && G.t > this.bumpT) {
      this.bumpT = G.t + 0.6;
      Audio.play('land', clamp(sp / 12, 0.3, 1)); Audio.play('clank');
      const g = this.g, f = Math.sign(this.vx * Math.sin(g.rotation.y) + this.vz * Math.cos(g.rotation.y)) || 1;
      emit.sparks(g.position.x + Math.sin(g.rotation.y) * 2 * -f, g.position.y + 2.6, g.position.z + Math.cos(g.rotation.y) * 2 * -f, 14);
      if (sp > 7) { G.ui && G.ui.toast('برخورد! آرام‌تر پرواز کن.', 'warn', null, 1800); if (G.game && G.game.shake) G.game.shake(0.5); }
    }
  }
  update(dt) {
    if (this.dead) return;
    const g = this.g, P = g.position, drv = !!this.player, c = drv ? this.ctl || NOCTL : NOCTL;
    // the turbine winds the rotor up with a pilot aboard and lets it run down without one
    const s0 = this.spin;
    this.spin = drv ? Math.min(1, this.spin + dt / 3.4) : Math.max(0, this.spin - dt / 10);
    if (drv && s0 < 0.6 && this.spin >= 0.6) Audio.play('whoosh', 0.4);
    const lift = smooth(clamp((this.spin - 0.55) / 0.45, 0, 1));
    let yaw = g.rotation.y;
    let gy = this.groundUnder(P.x, P.y, P.z, yaw);
    let h = P.y - gy;
    const air = h > 0.06;
    // ---- vertical: hold up or down to climb or sink; nothing held and it hovers
    let up = c.up ? 1 : 0, dn = c.down ? 1 : 0;
    if (this.autoLand) { up = 0; dn = h > 10 ? 1 : h > 3 ? 0.55 : 0.3; }
    let vyT = (up * 7.5 - dn * 5.5) * lift;
    if (P.y > CEIL - 12) vyT = Math.min(vyT, (CEIL - P.y) * 0.5);
    if (air && lift < 1) vyT -= (1 - lift) * 6.5;
    this.vy = damp(this.vy, vyT, air ? 2.3 : 8, dt);
    if (!air && this.vy < 0) this.vy = 0;
    // ---- horizontal: the stick tilts it; let go and it slows to a hover
    const fT = air ? c.y * (c.y > 0 ? 27 : 9) * lift : 0;
    const sy = Math.sin(yaw), cy = Math.cos(yaw);
    const kk = c.brake ? 2.6 : air ? 0.75 : 8;
    this.vx = damp(this.vx, sy * fT, kk, dt); this.vz = damp(this.vz, cy * fT, kk, dt);
    if (air) {
      const w = 0.3 + ((G.env && G.env.wet) || 0) * 1.1;
      this.vx += Math.sin(G.t * 0.7 + this.ph) * w * dt; this.vz += Math.cos(G.t * 0.53 + this.ph * 1.7) * w * dt;
    }
    let sp = Math.hypot(this.vx, this.vz);
    const yr = air ? -c.x * (1.45 - Math.min(0.55, sp / 45)) * Math.max(lift, 0.3) : 0;
    this.yawRate = damp(this.yawRate, yr, 3.2, dt);
    // ---- move, a short step at a time, stopping at walls, roofs and steep hillsides
    const n = Math.max(1, Math.ceil(((sp + Math.abs(this.vy)) * dt) / 0.3));
    const hd = dt / n;
    let esc = null;
    for (let i = 0; i < n; i++) {
      const nx = P.x + this.vx * hd, nz = P.z + this.vz * hd, ny = Math.max(0, P.y + this.vy * hd), nyaw = g.rotation.y + this.yawRate * hd;
      const tryMove = (x, y, z, r) => {
        this.setBoxes(y);
        let hit = this.blocked(x, z, r, esc);
        if (hit && !esc) {
          this.setBoxes(P.y);
          const set = this.overlapping();
          if (set.size) { esc = { set, x0: P.x, z0: P.z }; this.setBoxes(y); hit = this.blocked(x, z, r, esc); }
        }
        if (!hit) { const t = this.terrainTop(x, z, r, y); if (t > y + 1.3) hit = { terrain: true }; }
        return hit;
      };
      let hit = tryMove(nx, ny, nz, nyaw);
      if (!hit) { P.set(nx, ny, nz); g.rotation.y = nyaw; }
      else {
        // slide: keep climbing or sinking, or keep the horizontal part
        if (!tryMove(P.x, ny, P.z, g.rotation.y)) P.y = ny; else this.vy = Math.min(0, this.vy);
        this.bumpInto(hit, sp); this.yawRate *= 0.5;
        break;
      }
      if (esc) { esc.x0 = P.x; esc.z0 = P.z; }
    }
    yaw = g.rotation.y;
    // ---- ground contact: skids on the ground, a roof or a hillside
    gy = this.groundUnder(P.x, P.y, P.z, yaw);
    const t = this.terrainTop(P.x, P.z, yaw, P.y);
    if (t > gy && t <= P.y + 1.3) gy = t;
    if (P.y <= gy + 0.001) {
      if (this.vy < -5.5) {
        Audio.play('land', 1); emit.dust(P.x, gy, P.z, 18, 2.2);
        if (this.vy < -8.5) { G.ui && G.ui.toast('فرود سخت! آرام‌تر بنشین.', 'warn', null, 2000); if (G.game && G.game.shake) G.game.shake(0.7); }
      } else if (this.airT > 1.2) { Audio.play('land', 0.35); if (drv && G.game && G.game.achieve) G.game.achieve(gy > 2.5 && t < gy - 0.5 ? 'roof' : 'land'); }
      P.y = gy; if (this.vy < 0) this.vy = 0;
      if (this.autoLand && drv && this.airT > 0) { this.autoLand = false; this.airT = 0; G.ui && G.ui.toast('نشستی! حالا می‌توانی پیاده شوی.', 'good', null, 2200); }
      this.airT = 0;
    } else this.airT += dt;
    h = P.y - gy; this.h = h; this.gy = gy;
    if (drv && G.game && G.game.achieve && (this.achT = (this.achT || 0) + dt) > 0.5) {
      this.achT = 0; const A = G.game.achieve;
      if (h > 5) A('fly'); if (P.y > 150) A('high'); if (this.lightK > 0.8 && h > 10 && (G.night || 0) > 0.5) A('nightfly');
    }
    sp = Math.hypot(this.vx, this.vz);
    // ---- the airframe leans into the flight
    const fwd = this.vx * sy + this.vz * cy, side = this.vx * cy - this.vz * sy;
    const pitchT = h > 0.1 ? clamp((fwd / 27) * 0.2 + (fT - fwd) * 0.011, -0.24, 0.3) : 0;
    const rollT = h > 0.1 ? clamp(-this.yawRate * 0.2 * clamp(sp / 10, 0, 1.4) - side * 0.014, -0.36, 0.36) : 0;
    this.pitch = damp(this.pitch, pitchT, 2.6, dt); this.roll = damp(this.roll, rollT, 2.6, dt);
    const hov = h > 0.1 ? lift : 0, gust = 1 + ((G.env && G.env.wet) || 0) * 2;
    this.tilt.rotation.set(this.pitch + Math.sin(G.t * 1.7 + this.ph) * 0.012 * hov * gust, 0, this.roll + Math.sin(G.t * 1.21 + this.ph * 2) * 0.016 * hov * gust);
    this.tilt.position.y = TILT_Y + Math.sin(G.t * 1.3 + this.ph) * 0.07 * hov;
    // ---- rotors
    this.rot.rotation.y += this.spin * 31 * dt;
    this.tr.rotation.x += this.spin * 72 * dt;
    const droop = -(1 - this.spin) * 0.055 - 0.008;
    for (const b of this.blades) b.rotation.z = droop + (h > 0.1 ? lift * 0.03 : 0);
    const blur = smooth(clamp((this.spin - 0.3) / 0.7, 0, 1));
    this.disc.material.opacity = blur * 0.32; this.disc.visible = blur > 0.01; this.tdisc.visible = this.disc.visible;
    // ---- lights
    const night = G.night || 0, live = drv || this.spin > 0.05;
    const nl = live ? 0.55 + night * 0.4 : 0;
    this.navL.set(live ? 1 : 0, nl); this.navR.set(live ? 1 : 0, nl);
    const bk = live && (G.t * 1.25 + this.ph) % 1 < 0.13 ? 1 : 0;
    this.beacon.set(bk, bk * (0.7 + night * 0.3)); this.beacon2.set(bk, bk * (0.6 + night * 0.3));
    const st = (G.t + this.ph) % 1.4, sk = (this.spin > 0.5 || h > 0.5) && (st < 0.05 || (st > 0.16 && st < 0.21)) ? 1 : 0;
    this.strobe.set(sk, sk * 1.2);
    const want = drv && (this.light ?? night > 0.45);
    this.lightK = damp(this.lightK, want ? 1 : 0, 6, dt);
    this.spot.intensity = this.lightK * 240;
    this.lensMat.emissiveIntensity = this.lightK * 4;
    const haze = clamp(night * 1.25 + ((G.env && G.env.wet) || 0) * 0.5, 0, 1);
    this.beam.visible = this.lightK * haze > 0.02; this.beam.material.opacity = this.lightK * haze * 0.045;
    // ---- soft ground shadow and rotor wash
    const lowQ = G.quality === 'low';
    this.blob.visible = h > 0.6 && h < 60;
    if (this.blob.visible) { this.blob.position.set(P.x, gy + 0.04, P.z); this.blob.scale.setScalar(2.6 + h * 0.06); this.blob.material.opacity = (lowQ ? 0.5 : 0.3) * (1 - h / 60); }
    if (this.spin > 0.45 && h < 16) {
      const k = this.spin * this.spin * (1 - h / 16), q = qLevel().fx;
      this.dustAcc = (this.dustAcc || 0) + dt * 75 * k * q;
      const conc = gy > 0.5 || (G.zone && G.zone.def.id !== 'city' && Math.abs(P.x) < 160 && Math.abs(P.z) < 68);
      const dl = 0.3 + 0.7 * (1 - (G.night || 0)), col = conc ? [0.72 * dl, 0.71 * dl, 0.68 * dl] : [0.6 * dl, 0.57 * dl, 0.45 * dl];
      while (this.dustAcc >= 1) {
        this.dustAcc -= 1;
        const a = rand(0, PI * 2), r = rand(2.2, 6.5) * (0.7 + h / 22), vr = rand(3.5, 8.5) * (1.1 - h / 22);
        FX.smoke.spawn(P.x + Math.cos(a) * r, gy + 0.15, P.z + Math.sin(a) * r, Math.cos(a) * vr, rand(0.2, 1.3), Math.sin(a) * vr, rand(0.8, 1.6), 0.7, 3.2, col[0], col[1], col[2], 0.3 * (1 - h / 20), 1.5, -0.12);
      }
    }
    // a cold start puffs smoke from the exhaust
    if (drv && this.spin > 0.05 && this.spin < 0.65 && Math.random() < dt * 14) { this.exhaust.getWorldPosition(_v); emit.smoke(_v.x, _v.y, _v.z, 0.4); }
    // ---- sound: the thump of the blades and the whine of the turbine, quieter far away
    if (this.spin > 0.001 || this.sndOn) {
      const cam = G.camera, d = cam ? cam.position.distanceTo(P) : 0;
      Audio.rotor(this.spin, drv ? 1 : clamp(1 - d / 150, 0, 1) ** 1.6, sp / 27);
      this.sndOn = this.spin > 0.001;
    }
    // ---- colliders ride along
    syncColliders(this.cols, g);
    for (const k of this.cols) { k.y0 = P.y + k.b0; k.y1 = P.y + k.b1; }
    this.speed = sp; // the HUD and the camera read this
    this.carry(dt);
  }
  carry() {
    const p = this.player; if (!p) return;
    p.hum.update(G.dt || 0.016, { sit: 1, drive: true, grounded: true, lookYaw: clamp(-this.yawRate * 0.35, -0.5, 0.5) });
    p.root.getWorldPosition(p.pos);
    p.facing = this.g.rotation.y;
  }
  // takes it out of the zone (another helicopter flew in to take its place)
  destroy() {
    if (this.dead) return;
    this.dead = true;
    if (this.player) this.finishExit(true);
    removeColliders(this.cols);
    this.g.parent && this.g.parent.remove(this.g);
    this.blob.parent && this.blob.parent.remove(this.blob);
    const L = this.K.drivables, i = L ? L.indexOf(this) : -1; if (i >= 0) L.splice(i, 1);
  }
}

// the pad: a concrete disc with the H, a yellow ring, green edge lights and a windsock
export function helipad(K, x, z, yaw = 0) {
  const B = K.B, c = Math.cos(yaw), s = Math.sin(yaw);
  const pad = K.mesh(new THREE.CylinderGeometry(7.3, 7.5, 0.1, 48), M.concreteDark, x, 0.05, z, 0, 0, 0, false);
  pad.receiveShadow = true;
  const yel = ownMat(new THREE.MeshStandardMaterial({ color: 0xf2c200, roughness: 0.65 }));
  const wht = ownMat(new THREE.MeshStandardMaterial({ color: 0xf4f4ef, roughness: 0.7 }));
  for (const [r0, r1, m] of [[6.35, 6.85, yel], [4.5, 4.72, wht]]) { const ring = K.mesh(new THREE.RingGeometry(r0, r1, 64), m, x, 0.105, z, -PI / 2, 0, 0, false); ring.receiveShadow = true; }
  const put = (lx, lz, w, d) => box(B, wht, w, 0.012, d, x + lx * c + lz * s, 0.1, z - lx * s + lz * c, yaw, { cast: false });
  put(1.25, 0, 0.62, 4.2); put(-1.25, 0, 0.62, 4.2); put(0, 0, 1.9, 0.6);
  // edge lights: green, glowing at night
  const lightMat = ownMat(new THREE.MeshStandardMaterial({ color: 0x2bff6a, emissive: 0x2bff6a, emissiveIntensity: 0.6, roughness: 0.3 }));
  const glows = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * PI * 2, lx = x + Math.cos(a) * 7.75, lz = z + Math.sin(a) * 7.75;
    cyl(B, M.darkSteel, 0.09, 0.16, lx, 0, lz, 8);
    K.mesh(GEO.sph, lightMat, lx, 0.2, lz, 0, 0, 0, false).scale.setScalar(0.08);
    const sp = new THREE.Sprite(ownMat(new THREE.SpriteMaterial({ map: T.glow, color: 0x2bff6a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 })));
    sp.position.set(lx, 0.22, lz); sp.scale.setScalar(1.1); K.group.add(sp); glows.push(sp);
  }
  // windsock on a pole beside the pad; it turns with the wind and flutters
  const wx = x + 10.2 * c + 6.5 * s, wz = z - 10.2 * s + 6.5 * c;
  cyl(B, M.steel, 0.07, 5.2, wx, 0, wz, 10);
  cyl(B, M.concreteDark, 0.3, 0.25, wx, 0, wz, 12);
  const sockG = new THREE.Group(); sockG.position.set(wx, 5.0, wz); K.group.add(sockG);
  const ringM = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.025, 6, 16), M.steel); ringM.rotation.y = PI / 2; ringM.position.x = 0.08; sockG.add(ringM);
  const sockGeo = new THREE.CylinderGeometry(0.32, 0.12, 1.7, 14, 6, true); sockGeo.rotateZ(PI / 2); sockGeo.translate(0.95, 0, 0);
  const pos0 = sockGeo.attributes.position.array.slice();
  const sock = new THREE.Mesh(sockGeo, ownMat(new THREE.MeshStandardMaterial({ map: sockTexture(), side: THREE.DoubleSide, roughness: 0.9 }))); sock.castShadow = true; sockG.add(sock);
  signBoard(K, ['پد فرود هلیکوپتر', 'امداد هوایی صنعت‌شهر'], x - 9.8 * c + 5 * s, z + 9.8 * s + 5 * c, yaw + PI / 4, 3.6, 1.3, { bg: '#7a1a1a', y: 0.7 });
  let lit = -1;
  K.anim.push((dt, t) => {
    const n = G.night || 0, on = 0.35 + n * 0.65;
    if (Math.abs(on - lit) > 0.02) { lit = on; lightMat.emissiveIntensity = 0.5 + n * 2.5; for (const g of glows) g.material.opacity = n * 0.9; }
    // wind: a slow wander, stronger in a storm
    const wet = (G.env && G.env.wet) || 0, wind = 0.55 + Math.sin(t * 0.13) * 0.25 + wet * 0.4;
    sockG.rotation.y = 0.8 + Math.sin(t * 0.07) * 0.9 + Math.sin(t * 0.31) * 0.1;
    const P = sockGeo.attributes.position.array;
    for (let i = 0; i < P.length; i += 3) {
      const u = clamp((pos0[i] - 0.1) / 1.7, 0, 1);
      const sag = (1 - wind) * u * u * 0.9;
      P[i] = pos0[i] * (0.92 + wind * 0.08);
      P[i + 1] = pos0[i + 1] - sag + Math.sin(t * 9 + u * 5) * 0.05 * u * wind;
      P[i + 2] = pos0[i + 2] + Math.sin(t * 7.3 + u * 4) * 0.06 * u * wind;
    }
    sockGeo.attributes.position.needsUpdate = true;
  });
  (K.noSpots || (K.noSpots = [])).push([x - 9, z - 9, x + 9, z + 9]);
  (K.navBlocks || (K.navBlocks = [])).push([x - 4, z - 4, x + 4, z + 4]);
  K.helipadAt = { x, z, yaw };
  K.heli = new PlayerHeli(K, x, z, yaw);
  return K.heli;
}

// where each zone keeps its pad (open ground near the station)
export const HELIPADS = {
  industrial: [-64, -40, PI / 2],
  power: [-50, -42, PI / 2],
  gas: [19, -37, -PI / 2],
  water: [18, -36, -PI / 2],
  fuel: [26, -42, -PI / 2],
  city: [-20, -37, PI / 2],
};
