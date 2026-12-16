// Procedural cartoon creatures: vertex-coloured merged primitives (few draw calls), child groups for moving parts,
// big glossy eyes with highlights and simple per-class procedural animation. Same chunky style as character.js.
// Every class exposes `group` (THREE.Group) and `update(dt)`; the game positions/rotates `group` unless stated.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, smoothstep, rng, TAU } from '../core/util.js';
import { mat, shaderTime } from '../core/materials.js';
import { makeCanvas } from '../core/textures.js';
import { charMaterial } from './character.js';

// ---------------------------------------------------------------- shared helpers
const _c1 = new THREE.Color(), _c2 = new THREE.Color(), _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _s3 = new THREE.Vector3();
const ZAXIS = new THREE.Vector3(0, 0, 1);
const ease = (t) => t * t * (3 - 2 * t);
const tri = (x) => 1 - Math.abs(((x % 2) + 2) % 2 - 1) * 2; // -1..1 triangle wave (period 2)
const pulse = (t, a, b) => smoothstep(a, a + 0.12, t) * (1 - smoothstep(b - 0.12, b, t));

// Materials (cached + shared): body = character material, gloss = shiny vertex colours (eyes, beaks, shells)
const M = {
  body: () => charMaterial(),
  gloss: () => mat('anim:gloss', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0 })),
  shell: () => mat('anim:shell', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0 })),
  dbl: () => mat('anim:dbl', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, side: THREE.DoubleSide })),
  glow: (color, k = 1.6) => mat(`anim:glow:${color}:${k}`, () => new THREE.MeshStandardMaterial({ vertexColors: true, color: 0xffffff, emissive: color, emissiveIntensity: k, roughness: 0.35 })),
  gold: () => mat('anim:gold', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.85, emissive: 0xffa31a, emissiveIntensity: 0.55 })),
};

// Seg: collects coloured primitives and merges them into one indexed geometry.
// opts: p (pos), r (euler), q (quaternion), s (scale), m (extra parent matrix),
//       paint(x,y,z)->hex|Color and shade(x,y,z)->mult in the primitive's LOCAL coords, wshade in part coords.
// Identical creature parts (every crab of one colour, every penguin...) share one geometry instead of each animal
// keeping its own copy in memory. Nothing edits creature geometry after it is built, so sharing is safe.
const _geoCache = new Map();
function shareGeo(g) {
  const A = ['position', 'normal', 'color', 'uv'].map((n) => g.attributes[n]?.array).filter(Boolean);
  const p = A[0]; if (!p) return g; let h = p.length; for (let i = 0; i < p.length; i += 97) h = (h * 31 + Math.round(p[i] * 1e4)) | 0;
  const c = g.attributes.color?.array; if (c) for (let i = 0; i < c.length; i += 89) h = (h * 31 + Math.round(c[i] * 1e3)) | 0;
  const key = h + ':' + (g.index ? g.index.count : 0); const list = _geoCache.get(key) || [];
  for (const o of list) {
    const B = ['position', 'normal', 'color', 'uv'].map((n) => o.attributes[n]?.array).filter(Boolean);
    if (B.length !== A.length || (!!o.index !== !!g.index)) continue;
    let same = true; for (let k = 0; same && k < A.length; k++) { const a = A[k], b = B[k]; if (a.length !== b.length) { same = false; break; } for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { same = false; break; } }
    if (same && g.index) { const a = g.index.array, b = o.index.array; if (a.length !== b.length) same = false; else for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { same = false; break; } }
    if (same) { g.dispose(); return o; }
  }
  list.push(g); _geoCache.set(key, list); return g;
}
class Seg {
  constructor() { this.list = []; }
  add(geo, color, o = {}) {
    const g = geo.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (!g.index) { const n = g.attributes.position.count; const idx = new Uint32Array(n); for (let i = 0; i < n; i++) idx[i] = i; g.setIndex(new THREE.BufferAttribute(idx, 1)); }
    if (!g.attributes.normal) g.computeVertexNormals();
    const pos = g.attributes.position, n = pos.count, arr = new Float32Array(n * 3);
    const base = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      let c = base;
      if (o.paint) { const v = o.paint(x, y, z); c = v && v.isColor ? v : _c2.set(v); }
      const k = o.shade ? o.shade(x, y, z) : 1;
      arr[i * 3] = c.r * k; arr[i * 3 + 1] = c.g * k; arr[i * 3 + 2] = c.b * k;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    const s = o.s ?? 1; const sv = Array.isArray(s) ? s : [s, s, s];
    const q = o.q ? o.q : _q.setFromEuler(_e.set(...(o.r || [0, 0, 0]), o.order || 'XYZ'));
    _m4.compose(_v1.set(...(o.p || [0, 0, 0])), q, _s3.set(sv[0], sv[1], sv[2]));
    if (o.m) _m4.premultiply(o.m);
    g.applyMatrix4(_m4);
    if (o.wshade) { const cc = g.attributes.color; for (let i = 0; i < n; i++) { const k = o.wshade(pos.getX(i), pos.getY(i), pos.getZ(i)); cc.setXYZ(i, cc.getX(i) * k, cc.getY(i) * k, cc.getZ(i) * k); } }
    this.list.push(g); return this;
  }
  geometry() { const g = mergeGeometries(this.list, false); g.computeBoundingSphere(); this.list.forEach((x) => x.dispose()); this.list = []; return shareGeo(g); }
  mesh(material = M.body(), shadow = true) {
    if (!this.list.length) return new THREE.Group();
    const m = new THREE.Mesh(this.geometry(), material); m.castShadow = shadow; m.receiveShadow = false; return m;
  }
}
const SPH = (r, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h);
const HEMI = (r, w = 14, h = 6) => new THREE.SphereGeometry(r, w, h, 0, TAU, 0, Math.PI / 2);
const CAP = (r, l, cs = 4, rs = 10) => new THREE.CapsuleGeometry(r, l, cs, rs);
const CYL = (a, b, h, s = 10, open = false) => new THREE.CylinderGeometry(a, b, h, s, 1, open);
const CONE = (r, h, s = 8) => new THREE.ConeGeometry(r, h, s);
const TOR = (r, t, rs = 6, ts = 16, arc = TAU) => new THREE.TorusGeometry(r, t, rs, ts, arc);
const BOX = (x, y, z) => new THREE.BoxGeometry(x, y, z);
// warp vertex positions of a (cloned) geometry: fn(v: Vector3) mutates v
function warp(geo, fn) {
  const g = geo.clone(); const p = g.attributes.position; const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); fn(v); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); return g;
}
// lathe along +Z from a profile [[z, r], ...]; ellipse scale sx/sy for cross-section
function latheZ(profile, seg = 14, sx = 1, sy = 1, n = 0) {
  if (n > 0) { const z0 = profile[0][0], z1 = profile[profile.length - 1][0]; const pr = profile; profile = []; for (let i = 0; i <= n; i++) { const z = z0 + (z1 - z0) * i / n; profile.push([z, profR(pr, z)]); } }
  const pts = profile.map(([z, r]) => new THREE.Vector2(Math.max(r, 0.0001), z));
  const g = new THREE.LatheGeometry(pts, seg); // around Y: (r*sin, z, r*cos)
  g.rotateX(Math.PI / 2); // y -> z
  g.scale(sx, sy, 1);
  // LatheGeometry rotated: profile height now along +Z; flip winding if needed is not required (rotation keeps it)
  g.computeVertexNormals();
  return g;
}
// radius of a [[z, r], ...] profile at z (linear)
function profR(pr, z) { if (z <= pr[0][0]) return pr[0][1]; for (let i = 1; i < pr.length; i++) if (z <= pr[i][0]) { const [z0, r0] = pr[i - 1], [z1, r1] = pr[i]; return r0 + (r1 - r0) * (z - z0) / (z1 - z0); } return pr[pr.length - 1][1]; }
// flat fin from a 2D outline in the (z, y) plane, given thickness (centred on x=0)
function finGeo(pts, thick = 0.04, bevel = 0.012) {
  const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) { const p = pts[i]; if (p.length === 4) sh.quadraticCurveTo(p[0], p[1], p[2], p[3]); else sh.lineTo(p[0], p[1]); }
  const g = new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 8 });
  g.translate(0, 0, -thick / 2); g.rotateY(-Math.PI / 2); g.deleteAttribute('uv'); return g;
}
// tube along points
const tube = (pts, r, seg = 24, rs = 5) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, r, rs, false);
const hexMix = (a, b, t) => _c1.set(a).lerp(_c2.set(b), clamp(t, 0, 1)).getHex();
const shadeHex = (c, k) => new THREE.Color(c).multiplyScalar(k).getHex();
function qFromDir(dir) { return new THREE.Quaternion().setFromUnitVectors(ZAXIS, _v3.set(dir[0], dir[1], dir[2]).normalize()); }
function frame(pos, dir) { return new THREE.Matrix4().compose(new THREE.Vector3(...pos), qFromDir(dir), new THREE.Vector3(1, 1, 1)); }

// Big cartoon eye facing `dir` at `pos` (radius r). Adds to `seg`. Returns nothing.
function eye(seg, pos, dir, r, { iris = 0x3b2414, irisK = 0.74, pupilK = 0.5, flat = 0.72, white = 0xffffff, pupil = 0x120c08, hl = true, sy = 1.1, fseg = null } = {}) {
  const m = frame(pos, dir); const f = r * flat; const F = fseg || seg;
  seg.add(SPH(r, 14, 12), white, { m, s: [1, sy, flat] });
  if (irisK > 0) F.add(SPH(r * irisK, 14, 10), iris, { m, p: [0, 0, f + r * 0.05 - r * irisK * 0.5], s: [1, sy, 0.5], shade: (x, y) => 1.15 - 0.35 * clamp(y / (r * irisK), -1, 1) });
  F.add(SPH(r * pupilK, 12, 8), pupil, { m, p: [0, 0, f + r * 0.09 - r * pupilK * 0.5], s: [1, sy, 0.5] });
  if (hl) {
    F.add(SPH(r * 0.21, 8, 6), 0xffffff, { m, p: [r * 0.24, r * 0.3 * sy, f + r * 0.1], s: [1, 1, 0.5] });
    F.add(SPH(r * 0.1, 6, 5), 0xffffff, { m, p: [-r * 0.22, -r * 0.24 * sy, f + r * 0.08], s: [1, 1, 0.5] });
  }
}
// eyelid (skin-coloured shell around the eye); put into a lids Seg built around y=0 (mesh.position.y = eye height)
function lid(seg, pos, dir, r, color, { flat = 0.72, sy = 1.1, k = 1.12 } = {}) {
  seg.add(SPH(r * k, 12, 8), color, { m: frame(pos, dir), s: [1, sy, flat * 1.08] });
}
// smile: torus arc on a face (pos, facing dir), width w
function smile(seg, pos, dir, w, t, color = 0x3a1a12, arc = 2.2, { tilt = 0 } = {}) {
  seg.add(TOR(w, t, 5, 12, arc), color, { m: frame(pos, dir), r: [0, 0, -Math.PI / 2 - arc / 2 + tilt] });
}
class Blinker {
  constructor() { this.t = 0.5 + Math.random() * 3; this.v = 0; }
  update(dt, closed = 0) {
    this.t -= dt;
    if (this.t < 0) { this.v = 1; this.t = Math.random() < 0.18 ? 0.28 : 1.8 + Math.random() * 3.4; }
    this.v = Math.max(closed, this.v - dt * 6.5); return this.v;
  }
  apply(lids, dt, closed = 0) { const v = this.update(dt, closed); if (lids) { lids.visible = v > 0.04; lids.scale.y = Math.max(0.05, v); } return v; }
}
// critically damped approach of an object's rotation / position toward targets
const kOf = (rate, dt) => 1 - Math.exp(-rate * dt);
function rotTo(o, x, y, z, k) { o.rotation.x += (x - o.rotation.x) * k; o.rotation.y += (y - o.rotation.y) * k; o.rotation.z += (z - o.rotation.z) * k; }
function posTo(o, x, y, z, k) { o.position.x += (x - o.position.x) * k; o.position.y += (y - o.position.y) * k; o.position.z += (z - o.position.z) * k; }
function pivot(parent, x = 0, y = 0, z = 0, name = '') { const g = new THREE.Group(); g.position.set(x, y, z); g.name = name; parent.add(g); return g; }

class Creature {
  constructor(name) {
    this.group = new THREE.Group(); this.group.name = name;
    this.t = Math.random() * 100; this.state = 'idle'; this.stateT = 0; this.lod = false; this.details = []; this.blinker = new Blinker();
  }
  setState(s) { if (s !== this.state) { this.prevState = this.state; this.state = s; this.stateT = 0; } return this; }
  setLOD(far) { far = !!far; if (far === this.lod) return; this.lod = far; for (const d of this.details) d.visible = !far; }
  _tick(dt) { this.t += dt; this.stateT += dt; }
}

// ================================================================ 1. PARROT
// Origin at the feet (perched on y=0). ~0.35 m tall. States: perch | fly | glide | talk | dance. `talking=true` animates the beak.
export class Parrot extends Creature {
  constructor({ body = 0xe8352b, wing = 0x2f6fd6, tail = 0xf2c230 } = {}) {
    super('parrot'); this.state = 'perch'; this.colors = { body, wing, tail }; this.talking = false; this.speed = 0;
    this.flapPh = 0; this.nextLook = 0; this.look = { y: 0, z: 0, x: 0 }; this.nextAct = 5 + Math.random() * 5; this.act = null; this.actT = 0; this.fly = 0;
    this._build();
  }
  _build() {
    const { body, wing, tail } = this.colors; const G = this.group;
    const belly = hexMix(body, 0xff9a3a, 0.22);
    this.root = pivot(G, 0, 0.075, 0, 'root');
    // body: plump egg leaning forward + chest
    const b = new Seg();
    b.add(SPH(1, 16, 12), body, { p: [0, 0.075, 0], r: [0.32, 0, 0], s: [0.07, 0.105, 0.068], paint: (x, y, z) => hexMix(body, belly, z * 1.2 - y * 0.3) });
    b.add(SPH(0.056, 14, 10), body, { p: [0, 0.112, 0.028], paint: (x, y, z) => hexMix(body, belly, z / 0.056 * 0.8) });
    b.add(SPH(0.048, 12, 10), body, { p: [0, 0.155, 0.016] }); // neck
    b.add(SPH(0.04, 10, 8), shadeHex(body, 0.9), { p: [0, 0.03, -0.03], s: [1, 0.9, 1.1] }); // rump
    // little leg "trousers"
    for (const sd of [-1, 1]) b.add(SPH(0.022, 8, 6), body, { p: [sd * 0.03, 0.01, 0.012] });
    this.bodyMesh = b.mesh(); this.root.add(this.bodyMesh);
    // head (matte) + eyes & beak (glossy)
    this.neck = pivot(this.root, 0, 0.155, 0.02, 'neck');
    const h = new Seg(), e = new Seg(); const hy = 0.045;
    h.add(SPH(0.062, 18, 14), body, { p: [0, hy, 0.004], s: [0.98, 1, 1.02] });
    for (const sd of [-1, 1]) {
      // white face patch with fine black feather lines
      h.add(SPH(0.036, 12, 10), 0xfffbf4, { p: [sd * 0.027, hy - 0.006, 0.04], s: [0.62, 0.95, 1.05], r: [0, sd * 0.45, 0] });
      for (let i = 0; i < 3; i++) h.add(CAP(0.0016, 0.011, 2, 4), 0x2a2a2a, { p: [sd * (0.0505 - i * 0.003), hy - 0.02 - i * 0.0065, 0.05 + i * 0.004], r: [0.2, sd * 0.6, Math.PI / 2 + sd * 0.25] });
      eye(e, [sd * 0.038, hy + 0.01, 0.047], [sd * 0.62, 0.12, 0.78], 0.0195, { iris: 0xf2dc6a, irisK: 0.84, pupilK: 0.6, flat: 0.75 });
    }
    // crest tuft
    for (let i = 0; i < 3; i++) h.add(SPH(1, 8, 6), i === 1 ? body : shadeHex(body, 0.88), { p: [(i - 1) * 0.012, hy + 0.062, -0.014 - Math.abs(i - 1) * 0.004], r: [-0.7, 0, (i - 1) * 0.45], s: [0.008, 0.026, 0.005] });
    // upper beak: deep, strongly hooked, ivory with a dark cutting edge
    const ub = warp(SPH(1, 14, 12), (v) => {
      const t = clamp((v.z + 1) / 2, 0, 1); // 0 back .. 1 front
      v.x *= 0.028 * (1 - t * 0.62); v.y *= 0.038 * (1 - t * 0.55); v.z = t * 0.058;
      v.y -= t * t * t * 0.042 + t * 0.002; v.y += (1 - t) * 0.004;
    });
    e.add(ub, 0xf3e7cc, { p: [0, hy - 0.004, 0.04], paint: (x, y, z) => (y < -0.02 - z * 0.62 ? 0x3a3434 : hexMix(0xfaf1df, 0xbfae92, z / 0.058)) });
    this.headMesh = h.mesh(M.body()); this.neck.add(this.headMesh);
    this.neck.add(e.mesh(M.gloss()));
    const lids = new Seg(); for (const sd of [-1, 1]) lid(lids, [sd * 0.038, 0, 0.047], [sd * 0.62, 0.12, 0.78], 0.0195, 0xfffbf4, { flat: 0.75 });
    this.lids = lids.mesh(M.body(), false); this.lids.position.y = hy + 0.01; this.neck.add(this.lids); this.details.push(this.lids);
    // lower beak (black) on a jaw pivot
    this.jaw = pivot(this.neck, 0, hy - 0.022, 0.05, 'jaw');
    const j = new Seg(); j.add(SPH(0.02, 10, 8), 0x2b2b2e, { p: [0, -0.002, 0.012], s: [0.8, 0.55, 1.15] }); j.add(SPH(0.008, 6, 5), 0xd66a6a, { p: [0, 0.004, 0.012], s: [1, 0.5, 1.2] });
    this.jaw.add(j.mesh(M.gloss()));
    // wings: inner + outer, feathers layered red -> yellow -> blue. Folded pose = quaternion built from target axes.
    this.wings = [];
    for (const sd of [1, -1]) {
      const sh = pivot(this.root, sd * 0.07, 0.15, 0.0, 'wing');
      const wi = new Seg();
      wi.add(SPH(1, 10, 8), body, { p: [sd * 0.05, 0.003, -0.012], s: [0.062, 0.016, 0.042] });
      for (let i = 0; i < 4; i++) wi.add(SPH(1, 8, 6), tail, { p: [sd * (0.022 + i * 0.026), 0, -0.044], r: [0, sd * 0.15, 0], s: [0.017, 0.006, 0.03] });
      for (let i = 0; i < 5; i++) wi.add(SPH(1, 8, 6), wing, { p: [sd * (0.016 + i * 0.024), -0.002, -0.072], r: [0, sd * (0.1 + i * 0.04), 0], s: [0.015, 0.005, 0.048], paint: (x, y, z) => hexMix(wing, 0x1d3f8a, -z) });
      sh.add(wi.mesh());
      const wr = pivot(sh, sd * 0.112, 0, 0, 'wrist'); wr.rotation.order = 'YXZ';
      const wo = new Seg();
      wo.add(SPH(1, 10, 8), tail, { p: [sd * 0.025, 0.002, -0.014], s: [0.034, 0.013, 0.03] });
      wo.add(SPH(1, 10, 8), wing, { p: [sd * 0.03, 0.0, -0.03], s: [0.03, 0.01, 0.026] });
      for (let i = 0; i < 6; i++) {
        const a = sd * (0.2 + i * 0.22); const L = 0.1 - Math.abs(i - 2) * 0.008;
        wo.add(SPH(1, 8, 6), wing, { p: [sd * 0.02 + Math.sin(a) * L * 0.5 + sd * i * 0.004, -0.001 - i * 0.0008, -0.03 - Math.cos(a) * L * 0.5], r: [0, a, 0], s: [0.013, 0.0045, L * 0.5], paint: (x, y, z) => hexMix(wing, 0x173a7e, -z * 0.8) });
      }
      wr.add(wo.mesh());
      // folded: span runs back-down along the body, trailing feathers hang down, top surface faces out
      const span = new THREE.Vector3(sd * 0.1, -0.62, -0.78).normalize();
      const trail = new THREE.Vector3(sd * 0.06, -0.8, 0.1).normalize();
      trail.addScaledVector(span, -trail.dot(span)).normalize();
      const X = span.clone().multiplyScalar(sd), Z = trail.clone().negate(), Y = Z.clone().cross(X);
      const foldQ = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
      this.wings.push({ sd, sh, wr, foldQ, q: new THREE.Quaternion() });
    }
    // tail: long central feathers
    this.tail = pivot(this.root, 0, 0.03, -0.045, 'tail');
    const t = new Seg();
    const feathers = [[0, 0.2, body], [-0.012, 0.18, body], [0.012, 0.18, body], [-0.024, 0.14, tail], [0.024, 0.14, tail], [-0.034, 0.1, wing], [0.034, 0.1, wing]];
    for (const [x, L, c] of feathers) t.add(SPH(1, 8, 6), c, { p: [x, -0.002 * Math.abs(x) * 50, -L * 0.5], r: [0, -x * 4, 0], s: [0.012, 0.004, L * 0.5], paint: (px, py, pz) => (pz < -0.55 ? wing : c) });
    this.tail.add(t.mesh());
    // legs + zygodactyl feet gripping the perch
    this.legs = [];
    for (const sd of [-1, 1]) {
      const lg = pivot(this.root, sd * 0.03, 0.0, 0.01, 'leg');
      const l = new Seg(); const grey = 0x8d8a96;
      l.add(CYL(0.008, 0.009, 0.06, 6), grey, { p: [0, -0.04, 0] });
      // toes wrap a perch of radius ~1.3 cm whose top is at y=0 (two forward, two back)
      for (const dx of [-0.007, 0.007]) {
        l.add(TOR(0.0135, 0.0042, 5, 10, Math.PI * 1.25), grey, { p: [dx, -0.0885, 0], r: [-Math.PI * 0.125, Math.PI / 2, 0], order: 'YXZ' });
        for (const dz of [-1, 1]) l.add(CONE(0.0032, 0.008, 5), 0x2a2a2a, { p: [dx, -0.097, dz * 0.0125], r: [dz > 0 ? 2.4 : -2.4, 0, 0] });
      }
      const lm = l.mesh(); lg.add(lm); this.legs.push(lg);
    }
    this.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  }
  setState(s) { return super.setState(s); }
  update(dt, speed = 0) {
    this._tick(dt); const t = this.t, st = this.state; this.speed = speed;
    const flying = st === 'fly' || st === 'glide';
    this.fly += ((flying ? 1 : 0) - this.fly) * kOf(6, dt); const F = this.fly;
    const k = kOf(12, dt);
    // ---- perched behaviours
    let headX = 0, headY = 0, headZ = 0, rootZ = 0, rootY = 0.075, rootX = 0.0, tailX = -1.15, tailY = Math.sin(t * 1.3) * 0.1, jaw = 0, bob = 0, sway = 0;
    let wingPose = 0; // 0 folded, 1 spread
    // keeping its balance on a moving perch (set by the owner: 0..1 wing flutter, leanX body pitch)
    if (!flying && this.balance > 0.02) { wingPose = this.balance * 0.6; rootX = this.leanX || 0; tailX -= this.balance * 0.35; }
    else if (!flying && this.leanX) rootX = this.leanX;
    if (!flying) {
      this.nextLook -= dt;
      if (this.nextLook < 0) { this.nextLook = 0.6 + Math.random() * 2.2; this.look.y = (Math.random() - 0.5) * 1.6; this.look.z = Math.random() < 0.35 ? (Math.random() - 0.5) * 0.9 : 0; this.look.x = (Math.random() - 0.5) * 0.3; }
      headY = this.look.y; headZ = this.look.z; headX = this.look.x + Math.sin(t * 2.1) * 0.03;
      this.nextAct -= dt;
      if (this.nextAct < 0 && !this.act && st === 'perch') { this.act = Math.random() < 0.5 ? 'stretch' : 'ruffle'; this.actT = 0; this.actSide = Math.random() < 0.5 ? 0 : 1; this.nextAct = 6 + Math.random() * 8; }
    }
    if (this.act) { this.actT += dt; if (this.actT > (this.act === 'stretch' ? 1.6 : 0.8) || flying) this.act = null; }
    if (st === 'talk' || this.talking) { jaw = 0.12 + Math.abs(Math.sin(t * 13)) * 0.45; headX += Math.sin(t * 7) * 0.12; headY *= 0.4; }
    if (st === 'dance') {
      const p = t * 6.5; sway = Math.sin(p); rootZ = sway * 0.28; bob = Math.abs(Math.sin(p)) * 0.012;
      headZ = -sway * 0.35; headX = Math.sin(p * 2) * 0.18; headY = Math.sin(p * 0.5) * 0.4; tailY = -sway * 0.35; wingPose = 0.22 + Math.max(0, Math.sin(p * 2)) * 0.1;
    }
    // ---- flight
    if (flying) {
      const glide = st === 'glide';
      const freq = glide ? 0 : 5.5 + Math.min(speed, 15) * 0.18;
      this.flapPh += dt * freq * TAU;
      rootX = lerp(1.05, 1.2, glide ? 1 : 0); headX = -0.95; headY = 0; headZ = 0; tailX = -1.5 + Math.sin(this.flapPh) * 0.06;
      rootY = 0.11 - (glide ? 0 : Math.sin(this.flapPh) * 0.012);
    }
    this.root.position.y += (rootY + bob - this.root.position.y) * k;
    this.root.position.x += (sway * 0.012 - this.root.position.x) * k;
    rotTo(this.root, flying ? rootX * F : rootX, 0, rootZ, k);
    // ruffle shake
    let sc = 1 + Math.sin(t * 2.2) * 0.012;
    if (this.act === 'ruffle') { const a = this.actT / 0.8; sc += Math.sin(a * Math.PI) * 0.09; this.root.rotation.z += Math.sin(this.actT * 55) * 0.12 * Math.sin(a * Math.PI); headX += 0.2 * Math.sin(a * Math.PI); }
    this.bodyMesh.scale.set(sc, 1 + (sc - 1) * 0.5, sc);
    rotTo(this.neck, headX, headY, headZ, kOf(st === 'dance' ? 20 : 16, dt));
    this.jaw.rotation.x += (jaw - this.jaw.rotation.x) * kOf(25, dt);
    rotTo(this.tail, tailX, tailY, 0, k);
    // wings
    for (const w of this.wings) {
      const { sd, sh, wr } = w;
      const stretch = this.act === 'stretch' && (w.sd > 0) === (this.actSide === 1) ? Math.sin(clamp(this.actT / 1.6, 0, 1) * Math.PI) : 0;
      const spread = Math.max(F, wingPose, stretch);
      let fry = sd * 0.15, frx = 0.1, frz = 0, foz = 0, foy = 0;
      if (flying) {
        if (st === 'glide') { frz = sd * (0.14 + Math.sin(t * 2) * 0.04); foz = sd * 0.06; }
        else { const s1 = Math.sin(this.flapPh); frz = sd * (s1 * 0.95 + 0.15); foz = sd * Math.sin(this.flapPh - 0.9) * 0.6; foy = -sd * Math.max(0, -Math.cos(this.flapPh)) * 0.25; }
      } else if (stretch > 0) { fry = sd * 0.9; frx = 0.2; frz = -sd * 0.55; foz = -sd * 0.1; }
      else { frz = sd * (0.25 + Math.sin(t * 13) * 0.25); fry = sd * 0.5; }
      w.q.setFromEuler(_e.set(frx, fry, frz, 'YXZ'));
      sh.quaternion.slerpQuaternions(w.foldQ, w.q, spread);
      wr.rotation.set(0, foy * spread, foz * spread - sd * 0.12 * (1 - spread));
    }
    // legs: tuck in flight
    for (const lg of this.legs) { lg.rotation.x += ((F > 0.5 ? -0.35 : 0) - lg.rotation.x) * k; lg.scale.setScalar(1 - F * 0.3); }
    this.blinker.apply(this.lids, dt);
  }
}

// ================================================================ 2. GULL FLOCK
// All gulls are drawn with 5 InstancedMeshes (body, inner/outer wing per side). Circles around the group origin.
function gullGeometries() {
  return mat('anim:gullGeos', () => {
    const grey = 0xc3ccd6, white = 0xf7f9fb;
    const b = new Seg();
    b.add(SPH(1, 12, 9), white, { s: [0.1, 0.095, 0.24], paint: (x, y) => (y > 0.45 ? grey : white) });
    b.add(SPH(0.075, 12, 9), white, { p: [0, 0.07, 0.2] });
    b.add(CONE(0.026, 0.1, 8), 0xf5c22a, { p: [0, 0.058, 0.31], r: [Math.PI / 2 + 0.12, 0, 0] });
    b.add(SPH(0.009, 5, 4), 0xe0362a, { p: [0, 0.046, 0.33] });
    for (const sd of [-1, 1]) eye(b, [sd * 0.05, 0.09, 0.245], [sd * 0.7, 0.2, 0.68], 0.017, { irisK: 0, pupilK: 0.8, flat: 0.8 });
    b.add(SPH(1, 8, 6), white, { p: [0, 0.01, -0.26], s: [0.08, 0.02, 0.1], paint: (x, y, z) => (z < -0.5 ? 0x2a2a2a : white) });
    for (const sd of [-1, 1]) { b.add(CYL(0.008, 0.008, 0.08, 5), 0xf08a2a, { p: [sd * 0.03, -0.07, -0.16], r: [1.2, 0, 0] }); b.add(SPH(1, 6, 4), 0xf08a2a, { p: [sd * 0.03, -0.09, -0.22], s: [0.025, 0.006, 0.035] }); }
    const body = b.geometry();
    const wing = (sd, outer) => {
      const w = new Seg();
      if (!outer) {
        w.add(SPH(1, 10, 6), grey, { p: [sd * 0.17, 0, -0.01], s: [0.19, 0.022, 0.11], paint: (x, y, z) => (z < -0.55 ? white : grey) });
      } else {
        w.add(SPH(1, 10, 6), grey, { p: [sd * 0.17, 0, -0.03], r: [0, sd * 0.25, 0], s: [0.2, 0.018, 0.085], paint: (x) => (x * sd > 0.35 ? 0x23262b : grey) });
        w.add(SPH(0.014, 5, 4), white, { p: [sd * 0.3, 0.012, -0.06] });
      }
      return w.geometry();
    };
    return { body, li: wing(1, false), lo: wing(1, true), ri: wing(-1, false), ro: wing(-1, true) };
  });
}
export class GullFlock {
  constructor(count = 8) {
    count = clamp(count | 0, 1, 12);
    this.group = new THREE.Group(); this.group.name = 'gulls'; this.count = count; this.t = 0;
    const G = gullGeometries(); const m = M.body();
    const mk = (geo) => { const im = new THREE.InstancedMesh(geo, m, count); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.castShadow = false; this.group.add(im); return im; };
    this.mBody = mk(G.body); this.mLI = mk(G.li); this.mLO = mk(G.lo); this.mRI = mk(G.ri); this.mRO = mk(G.ro);
    const r = rng(1234 + count);
    this.gulls = [];
    for (let i = 0; i < count; i++) {
      const rad = r.range(15, 40), dir = r() < 0.75 ? 1 : -1, v = r.range(5.5, 8.5);
      this.gulls.push({ rad, dir, w: (v / rad) * dir, a0: r() * TAU, h: r.range(15, 35), cx: r.range(-7, 7), cz: r.range(-7, 7), bobPh: r() * TAU, flap: r() < 0.5 ? 1 : 0, flapT: r.range(0.5, 3), ph: r() * TAU, yaw: 0, prev: new THREE.Vector3(), init: false, flee: null, pos: new THREE.Vector3(), scale: r.range(0.9, 1.1) });
    }
    this._m = new THREE.Matrix4(); this._m2 = new THREE.Matrix4(); this._mw = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(); this._p = new THREE.Vector3();
  }
  circlePos(g, t, out) { const a = g.a0 + g.w * t; return out.set(g.cx + Math.cos(a) * g.rad, g.h + Math.sin(t * 0.35 + g.bobPh) * 2.0, g.cz + Math.sin(a) * g.rad); }
  // make every gull flap away (outward + up); they drift back after ~14 s
  scatter() { for (const g of this.gulls) { const d = g.pos.clone().setY(0).normalize(); if (!isFinite(d.x) || d.lengthSq() < 0.1) d.set(1, 0, 0); g.flee = { t: 0, p0: g.pos.clone(), d: d.applyAxisAngle(new THREE.Vector3(0, 1, 0), (Math.random() - 0.5) * 0.8).setY(0.35 + Math.random() * 0.2) }; } }
  update(dt) {
    this.t += dt; const t = this.t; const P = this._p;
    for (let i = 0; i < this.count; i++) {
      const g = this.gulls[i];
      if (g.flee) {
        const f = g.flee; f.t += dt; const out = Math.min(f.t, 8);
        const fleeP = _v2.copy(f.p0).addScaledVector(f.d, out * 13);
        if (f.t > 8) { const b = ease(clamp((f.t - 8) / 8, 0, 1)); this.circlePos(g, t, _v1); P.copy(fleeP).lerp(_v1, b); if (b >= 1) g.flee = null; } else P.copy(fleeP);
      } else this.circlePos(g, t, P);
      if (!g.init) { this.circlePos(g, t - 0.05, g.prev); g.init = true; }
      const vx = P.x - g.prev.x, vy = P.y - g.prev.y, vz = P.z - g.prev.z; const hl = Math.hypot(vx, vz);
      const yaw = Math.atan2(vx, vz); let dy = yaw - g.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      const rate = dt > 0 ? dy / dt : 0; g.yaw += dy;
      g.bank = lerp(g.bank || 0, clamp(-rate * 0.9, -0.7, 0.7), kOf(3, dt));
      const pitch = -Math.atan2(vy, Math.max(hl, 1e-4)) * 0.8;
      g.prev.copy(P); g.pos.copy(P);
      // flap / glide bursts
      g.flapT -= dt; if (g.flapT < 0) { g.flap = g.flap ? 0 : 1; g.flapT = g.flap ? 1 + Math.random() * 1.6 : 2 + Math.random() * 3.5; }
      const fl = g.flee && g.flee.t < 8 ? 1 : g.flap;
      g.fk = lerp(g.fk ?? 0, fl, kOf(4, dt)); g.ph += dt * (g.flee ? 15 : 10.5) * g.fk;
      const flapIn = lerp(0.1 + Math.sin(t * 1.3 + i) * 0.03, Math.sin(g.ph) * 0.6 + 0.1, g.fk);
      const flapOut = lerp(-0.12, Math.sin(g.ph - 0.8) * 0.45, g.fk);
      this._q.setFromEuler(_e.set(pitch, g.yaw, g.bank, 'YXZ'));
      this._mw.compose(P, this._q, this._s.setScalar(g.scale));
      this.mBody.setMatrixAt(i, this._mw);
      for (const sd of SIDES) {
        const mi = this._m.makeRotationZ(sd * flapIn); mi.setPosition(sd * 0.07, 0.04, 0.02); mi.premultiply(this._mw);
        (sd > 0 ? this.mLI : this.mRI).setMatrixAt(i, mi);
        const mo = this._m2.makeRotationZ(sd * flapOut); mo.setPosition(sd * 0.34, 0, 0); mo.premultiply(mi);
        (sd > 0 ? this.mLO : this.mRO).setMatrixAt(i, mo);
      }
    }
    this.mBody.instanceMatrix.needsUpdate = true; this.mLI.instanceMatrix.needsUpdate = true; this.mLO.instanceMatrix.needsUpdate = true; this.mRI.instanceMatrix.needsUpdate = true; this.mRO.instanceMatrix.needsUpdate = true;
  }
  setLOD() {}
}
const SIDES = [1, -1];

// ================================================================ 3. DOLPHIN
// Origin at the water surface. Swims along local +Z under water, periodically leaps (sometimes spinning).
// onSplash(worldPos, big) is called when it leaves (big=false) and re-enters (big=true) the water.
export class Dolphin extends Creature {
  constructor(color = 0x6aa8d8) {
    super('dolphin'); this.color = color; this.state = 'swim';
    this.y = -0.8; this.vy = 0; this.z = 0; this.pitch = 0; this.roll = 0; this.spin = false; this.next = 1.5 + Math.random() * 3; this.u = 6; this.above = false; this.onSplash = null;
    this._build();
  }
  _build() {
    const c = this.color, belly = 0xe8f3fa, back = shadeHex(c, 0.78);
    const paint = (x, y) => hexMix(hexMix(c, back, smoothstep(0.12, 0.26, y)), belly, smoothstep(0.02, -0.12, y));
    this.body = pivot(this.group, 0, 0, 0, 'body');
    const b = new Seg();
    const prof = [[-0.42, 0.19], [-0.2, 0.245], [0.1, 0.28], [0.35, 0.28], [0.55, 0.255], [0.68, 0.22], [0.78, 0.165], [0.85, 0.11], [0.92, 0.078], [1.05, 0.064], [1.14, 0.042], [1.18, 0.0]];
    const rost = (z) => -smoothstep(0.78, 1.0, z) * 0.06;
    const fr = warp(latheZ(prof, 22, 0.86, 1), (v) => { if (v.y > 0) v.y *= 1 + 0.32 * Math.exp(-(((v.z - 0.7) / 0.12) ** 2)); v.y += rost(v.z); });
    b.add(fr, c, { paint });
    // sickle dorsal fin, pectoral fins
    b.add(finGeo([[0.16, 0], [0.08, 0.2, -0.16, 0.3], [-0.06, 0.12, -0.16, -0.02]], 0.035, 0.012), back, { p: [0, 0.2, -0.05] });
    for (const sd of [-1, 1]) b.add(SPH(1, 10, 6), c, { p: [sd * 0.23, -0.13, 0.36], r: [0.5, sd * 0.6, sd * 0.7], s: [0.05, 0.016, 0.15], paint: (x, y) => (y < 0 ? belly : c) });
    // face: big eyes, a smile running round the beak, blush
    const e = new Seg();
    const mouth = []; for (let i = 0; i <= 20; i++) { const u = i / 10 - 1, au = Math.abs(u); const z = 1.16 - au ** 1.25 * 0.36; const r = profR(prof, z) * 0.9; mouth.push(new THREE.Vector3(Math.sign(u) * r * 0.86 * Math.sin(Math.min(au * 1.6, 1) * Math.PI / 2), rost(z) - 0.012 - (1 - au) * 0.006 + smoothstep(0.75, 1, au) * 0.035, z)); }
    b.add(tube(mouth, 0.009, 30, 4), 0x24303c);
    for (const sd of [-1, 1]) {
      eye(e, [sd * 0.165, 0.075, 0.69], [sd * 0.8, 0.22, 0.55], 0.062, { iris: 0x2a4256, irisK: 0.8, pupilK: 0.56, flat: 0.68 });
      b.add(SPH(0.036, 8, 6), 0xff9fb0, { p: [sd * 0.15, -0.035, 0.79], r: [0, sd * 0.5, 0], s: [0.4, 0.6, 1] });
    }
    b.add(SPH(0.014, 6, 5), shadeHex(c, 0.55), { p: [0, 0.268, 0.48], s: [1.5, 0.5, 1] }); // blowhole
    this.front = b.mesh(); this.body.add(this.front); this.body.add(e.mesh(M.gloss()));
    const lids = new Seg(); for (const sd of [-1, 1]) lid(lids, [sd * 0.165, 0, 0.69], [sd * 0.8, 0.22, 0.55], 0.062, c, { flat: 0.68 });
    this.lids = lids.mesh(M.body(), false); this.lids.position.y = 0.075; this.body.add(this.lids); this.details.push(this.lids);
    // tail (peduncle + flukes) on two pivots
    this.tail = pivot(this.body, 0, 0.0, -0.36, 'tail');
    const t = new Seg(); t.add(latheZ([[-0.62, 0.05], [-0.45, 0.085], [-0.2, 0.145], [0.02, 0.2], [0.1, 0.215]], 16, 0.8, 1), c, { paint });
    this.tail.add(t.mesh());
    this.fluke = pivot(this.tail, 0, 0, -0.58, 'fluke');
    const f = new Seg();
    for (const sd of [-1, 1]) f.add(SPH(1, 10, 6), back, { p: [sd * 0.13, 0, -0.07], r: [0, sd * 0.55, 0], s: [0.15, 0.022, 0.07] });
    f.add(SPH(0.05, 8, 6), c, { s: [1, 0.8, 1.3] });
    this.fluke.add(f.mesh());
    this.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  }
  _splash(big) { if (!this.onSplash) return; const p = this.group.localToWorld(new THREE.Vector3(0, 0, this.z)); p.y = this.group.getWorldPosition(_v1).y; this.onSplash(p, big); }
  update(dt) {
    this._tick(dt); const t = this.t; const g = 9.8;
    let beat = 6.5, amp = 0.3;
    if (this.state === 'swim') {
      this.next -= dt;
      this.vy += ((-0.75 + Math.sin(t * 0.9) * 0.12) - this.y) * 2.5 * dt - this.vy * 1.5 * dt;
      this.z += (-2.2 - this.z) * 0.25 * dt;
      if (this.next < 0) { this.state = 'leap'; this.vy = 6.2 + Math.random() * 1.2; this.spin = Math.random() < 0.3; this.spinT = 0; }
    } else {
      // ballistic leap; tail beats hard while still under water
      this.vy -= g * dt; this.z += 2.6 * dt; beat = this.y < 0 ? 10 : 2; amp = this.y < 0 ? 0.45 : 0.08;
      if (this.spin && this.y > 0) this.roll = Math.min(TAU, this.roll + dt * TAU / 1.0);
      if (this.y < -0.6 && this.vy < 0) { this.state = 'swim'; this.next = 2.5 + Math.random() * 4; this.vy *= 0.3; this.roll = 0; }
    }
    this.y += this.vy * dt;
    const above = this.y > 0.05;
    if (above !== this.above) { this.above = above; this._splash(!above); }
    const targetPitch = Math.atan2(this.vy, this.u);
    this.pitch += (targetPitch - this.pitch) * kOf(this.state === 'leap' ? 8 : 3, dt);
    this.body.position.set(0, this.y, this.z);
    this.body.rotation.set(-this.pitch, 0, this.roll, 'YXZ');
    if (this.state !== 'leap' || this.roll === 0 || this.roll >= TAU) this.roll = this.state === 'leap' ? this.roll : 0;
    this.tail.rotation.x = Math.sin(t * beat) * amp; this.fluke.rotation.x = Math.sin(t * beat - 1.0) * amp * 0.8;
    this.blinker.apply(this.lids, dt);
  }
}

// ================================================================ 4. WHALE
// ~16 m friendly whale; origin at the water surface. Cycle: cruise (blows, onSpout) -> arch & dive (fluke up)
// -> ~20 s under water (visibleAbove=false) -> resurface & blow. Game positions the group.
export class Whale extends Creature {
  constructor() {
    super('whale'); this.phase = 'cruise'; this.phaseT = 0; this.visibleAbove = true; this.onSpout = null; this.blows = 0;
    this.cruiseLen = 14 + Math.random() * 6; this.hiddenLen = 20;
    this._build();
  }
  _build() {
    const c = 0x3f72b8, back = 0x2f5a98, belly = 0xcfe2f2, groove = 0x9db9d6;
    const sy = 0.82;
    const paint = (x, y, z) => {
      const a = Math.atan2(x, -y / sy); // 0 = straight down
      let col = hexMix(c, back, smoothstep(0.6, 1.6, y));
      if (Math.abs(a) < 1.05 && z > -1.5) { const gr = Math.round(a * 7.5) % 2 === 0; col = hexMix(col, gr ? belly : groove, smoothstep(1.05, 0.85, Math.abs(a)) * smoothstep(-1.5, -0.5, z)); }
      return col;
    };
    this.body = pivot(this.group, 0, -1.2, 0, 'body');
    const b = new Seg();
    const prof = [[-2.3, 1.85], [-1, 2.2], [1, 2.5], [3, 2.62], [5, 2.55], [6.4, 2.25], [7.3, 1.7], [7.85, 1.0], [8.05, 0.4], [8.08, 0.0]];
    b.add(latheZ(prof, 30, 1, sy), c, { paint });
    const onSkin = (a, z, out = 0.03) => { const r = profR(prof, z) + out; return new THREE.Vector3(Math.sin(a) * r, -Math.cos(a) * r * sy, z); };
    // smile: a tube from cheek to cheek under the chin, curling up at the ends
    const pts = []; for (let i = 0; i <= 28; i++) { const u = i / 14 - 1, au = Math.abs(u); pts.push(onSkin(Math.sign(u) * (au * 1.2 + smoothstep(0.75, 1, au) * 0.32), 7.62 - au ** 1.4 * 2.05, 0.02)); }
    b.add(tube(pts, 0.085, 48, 5), 0x1d2d48);
    for (const sd of [-1, 1]) {
      const ep = onSkin(sd * 1.72, 5.25, -0.12);
      eye(b, ep.toArray(), [sd * 0.95, 0.12, 0.3], 0.36, { iris: 0x1d2b3a, irisK: 0.82, pupilK: 0.62, flat: 0.62 });
      const bp = onSkin(sd * 1.3, 6.35, -0.1);
      b.add(SPH(0.42, 10, 8), 0xff9fb8, { p: bp.toArray(), r: [0, sd * 0.45, 0], s: [0.25, 0.6, 1] }); // blush
    }
    this._eyeP = onSkin(1.72, 5.25, -0.12);
    // blowhole + freckles + dorsal hump
    b.add(SPH(0.28, 10, 6), 0x1f3557, { p: [0, 2.08, 4.8], s: [1.3, 0.35, 0.7] });
    b.add(TOR(0.32, 0.08, 5, 12), back, { p: [0, 2.06, 4.8], r: [Math.PI / 2, 0, 0], s: [1.25, 0.7, 1] });
    for (const [x, y, z] of [[0.7, 1.75, 6.2], [-0.5, 1.85, 6.0], [0.2, 2.0, 5.6], [-0.9, 1.5, 6.6], [1.1, 1.4, 6.6]]) b.add(SPH(0.13, 6, 4), 0x9fc3e8, { p: [x, y, z], s: [1, 0.4, 1] });
    b.add(warp(CONE(0.7, 0.8, 10), (v) => { v.z -= (v.y + 0.4) * 0.6; v.x *= 0.6; }), back, { p: [0, 1.95, -1.6] });
    this.front = b.mesh(); this.body.add(this.front);
    const lids = new Seg(); for (const sd of [-1, 1]) lid(lids, [sd * this._eyeP.x, 0, this._eyeP.z], [sd * 0.95, 0.12, 0.3], 0.36, c, { flat: 0.62 });
    this.lids = lids.mesh(M.body(), false); this.lids.position.y = this._eyeP.y; this.body.add(this.lids); this.details.push(this.lids);
    this.blowhole = pivot(this.body, 0, 2.2, 4.8, 'blowhole');
    // flippers
    this.fins = [];
    for (const sd of [-1, 1]) {
      const fp = pivot(this.body, sd * 1.9, -1.1, 3.6, 'fin');
      const f = new Seg(); f.add(SPH(1, 12, 8), c, { p: [sd * 1.5, -0.2, -0.4], r: [0, sd * 0.45, sd * -0.35], s: [1.7, 0.18, 0.55], paint: (x, y) => (y < 0 ? belly : c) });
      for (let i = 0; i < 3; i++) f.add(SPH(0.14, 6, 4), belly, { p: [sd * (1.2 + i * 0.6), -0.04 - i * 0.2, -0.25 - i * 0.28], s: [1, 0.5, 1] });
      fp.add(f.mesh()); this.fins.push({ sd, fp });
    }
    // tail chain
    this.tail1 = pivot(this.body, 0, 0, -2.1, 'tail1');
    const t1 = new Seg(); t1.add(latheZ([[-3.6, 0.85], [-2, 1.3], [-0.6, 1.7], [0.3, 1.9]], 22, 1, sy), c, { paint });
    this.tail1.add(t1.mesh());
    this.tail2 = pivot(this.tail1, 0, 0, -3.5, 'tail2');
    const t2 = new Seg(); t2.add(latheZ([[-2.4, 0.32], [-1.4, 0.5], [0.15, 0.88]], 16, 0.8, sy), c, { paint });
    this.tail2.add(t2.mesh());
    this.flukes = pivot(this.tail2, 0, 0, -2.3, 'flukes');
    const fl = new Seg();
    for (const sd of [-1, 1]) {
      const lobe = warp(SPH(1, 16, 8), (v) => { v.z -= Math.abs(v.x) ** 2 * 0.45; });
      fl.add(lobe, back, { p: [sd * 1.25, 0, -0.55], r: [0, sd * 0.35, 0], s: [1.45, 0.16, 0.62], paint: (x, y) => (y < 0 ? belly : back) });
    }
    fl.add(SPH(0.4, 10, 8), c, { s: [1, 0.7, 1.2] });
    this.flukes.add(fl.mesh());
    this.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  }
  _spout() { if (this.onSpout) this.onSpout(this.blowhole.getWorldPosition(new THREE.Vector3())); }
  update(dt) {
    this._tick(dt); this.phaseT += dt; const t = this.t, T = this.phaseT;
    const B = this.body;
    let y = -1.2 + Math.sin(t * 0.5) * 0.12, z = 0, pitch = Math.sin(t * 0.37) * 0.02, t1 = Math.sin(t * 0.8) * 0.07, t2 = Math.sin(t * 0.8 - 0.8) * 0.1, fk = Math.sin(t * 0.8 - 1.5) * 0.1;
    let vis = true;
    if (this.phase === 'cruise') {
      if ((this.blows === 0 && T > 2.5) || (this.blows === 1 && T > 8)) { this.blows++; this._spout(); }
      if (T > 4 && T < 4.6) y += Math.sin((T - 4) / 0.6 * Math.PI) * 0.15;
      if (T > this.cruiseLen) { this.phase = 'dive'; this.phaseT = 0; }
    } else if (this.phase === 'dive') {
      const d = clamp(T / 8, 0, 1);
      pitch = 1.15 * ease(d); y = -1.2 - 11 * Math.pow(d, 1.6); z = 5 * d;
      const arch = Math.sin(Math.PI * Math.min(1, d * 1.15));
      t1 = 0.32 * arch; t2 = 0.3 * arch; fk = 0.35 * Math.sin(Math.PI * Math.min(1, d * 1.05));
      vis = d < 0.85;
      if (d >= 1) { this.phase = 'hidden'; this.phaseT = 0; }
    } else if (this.phase === 'hidden') {
      vis = false; y = -12; if (T > this.hiddenLen) { this.phase = 'rise'; this.phaseT = 0; }
    } else if (this.phase === 'rise') {
      const d = clamp(T / 6, 0, 1); const e2 = 1 - (1 - d) ** 2;
      y = lerp(-9, -1.2, e2); z = lerp(-8, 0, e2); pitch = lerp(-0.45, 0, ease(d)); t1 = -0.15 * (1 - d) + Math.sin(t * 1.6) * 0.12; t2 = Math.sin(t * 1.6 - 0.8) * 0.15;
      vis = d > 0.55;
      if (!this._rose && d > 0.75) { this._rose = true; this._spout(); }
      if (d >= 1) { this.phase = 'cruise'; this.phaseT = 0; this.blows = 1; this._rose = false; this.cruiseLen = 14 + Math.random() * 6; }
    }
    B.visible = this.phase !== 'hidden';
    B.position.set(0, y, z); B.rotation.x = pitch;
    this.tail1.rotation.x = t1; this.tail2.rotation.x = t2; this.flukes.rotation.x = fk;
    for (const f of this.fins) { f.fp.rotation.z = f.sd * (Math.sin(t * 0.7) * 0.12 + 0.05); f.fp.rotation.x = Math.sin(t * 0.7 + 1) * 0.1; }
    this.visibleAbove = vis;
    this.blinker.apply(this.lids, dt);
  }
}

// capsule-ish limb between two points (cylinder + ball joints)
function bone(seg, a, b, r0, r1, color, o = {}) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b); const d = B.clone().sub(A); const L = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  seg.add(CYL(r1, r0, L, o.sides || 7), color, { p: A.clone().add(B).multiplyScalar(0.5).toArray(), q, ...o });
  if (o.joints !== false) { seg.add(SPH(r0, 7, 5), color, { p: a }); seg.add(SPH(r1, 7, 5), color, { p: b }); }
}

// ================================================================ 5. TURTLE
// Sea turtle (~0.85 m long). Origin on the ground. setMoving(bool) toggles the flipper walk. golden=true -> gold shell.
export class Turtle extends Creature {
  constructor({ golden = false } = {}) {
    super('turtle'); this.golden = golden; this.moving = false; this.mv = 0; this.ph = 0; this.look = 0; this.nextLook = 2; this._build();
  }
  setMoving(v) { this.moving = !!v; return this; }
  _build() {
    const g = this.golden;
    const domeC = g ? 0xc8901c : 0x48692b, plateC = g ? 0xffd54a : 0x78a23c, plateHi = g ? 0xfff1a8 : 0xb4d468, rimC = g ? 0xe0a826 : 0x5e8434;
    const skin = 0x9bcf6e, skinD = 0x6f9f4a;
    this.body = pivot(this.group, 0, 0, 0, 'body');
    // shell (own mesh so the golden variant gets a metal material)
    const sh = new Seg(); const A = 0.36, H = 0.2, C = 0.46, Y0 = 0.1;
    sh.add(HEMI(1, 24, 8), domeC, { p: [0, Y0, 0], s: [A, H, C] });
    sh.add(TOR(1, 0.04, 6, 32), rimC, { p: [0, Y0, 0], r: [Math.PI / 2, 0, 0], s: [A, C, 1], paint: (x, y) => (Math.floor((Math.atan2(y, x) / TAU + 1) * 22) % 2 ? rimC : shadeHex(rimC, 0.82)) });
    const scutes = [[0, -0.62, 0.25], [0, -0.31, 0.28], [0, 0, 0.29], [0, 0.31, 0.28], [0, 0.62, 0.25]];
    for (const sd of [-1, 1]) for (const v of [-0.46, -0.155, 0.155, 0.46]) scutes.push([sd * 0.56, v, 0.25]);
    for (const [u, v, r] of scutes) {
      const yy = Math.sqrt(Math.max(0.02, 1 - u * u - v * v)); const p = new THREE.Vector3(u * A, Y0 + yy * H, v * C);
      const n = new THREE.Vector3(u / A, yy / H, v / C).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
      sh.add(SPH(1, 6, 4), plateC, { p: p.addScaledVector(n, -0.004).toArray(), q, s: [r * A * 0.95, 0.03, r * A * 0.95], paint: (x, y, z) => hexMix(plateHi, plateC, Math.hypot(x, z) * 1.25) });
    }
    this.shell = sh.mesh(g ? M.gold() : M.shell()); this.body.add(this.shell);
    // belly plate, tail, skin
    const b = new Seg();
    b.add(SPH(1, 18, 8), 0xeadb9c, { p: [0, Y0 - 0.005, 0], s: [A * 0.92, 0.065, C * 0.92] });
    b.add(CONE(0.035, 0.12, 6), skin, { p: [0, Y0, -C - 0.03], r: [-Math.PI / 2 - 0.2, 0, 0] });
    this.body.add(b.mesh());
    // head on a neck pivot
    this.neck = pivot(this.body, 0, Y0 + 0.04, C - 0.04, 'neck');
    const h = new Seg(), e = new Seg();
    h.add(CAP(0.065, 0.1, 4, 10), skin, { p: [0, 0, 0.04], r: [Math.PI / 2 - 0.3, 0, 0] });
    const spots = (x, y, z) => (Math.sin(x * 90) * Math.sin(z * 80 + y * 40) > 0.6 ? skinD : skin);
    h.add(SPH(0.105, 16, 12), skin, { p: [0, 0.05, 0.14], s: [1, 0.88, 1.12], paint: spots });
    for (const sd of [-1, 1]) {
      eye(e, [sd * 0.06, 0.085, 0.2], [sd * 0.7, 0.25, 0.66], 0.038, { iris: 0x3a2a14, irisK: 0.8, pupilK: 0.6 });
      h.add(SPH(0.018, 6, 5), 0xff9a9a, { p: [sd * 0.07, 0.03, 0.22], s: [0.6, 0.6, 0.4] });
    }
    const sm = []; for (let i = 0; i <= 12; i++) { const u = i / 6 - 1; sm.push(new THREE.Vector3(u * 0.05, 0.025 + u * u * 0.018, 0.255 - u * u * 0.025)); }
    h.add(tube(sm, 0.0055, 16, 4), 0x2e3a1a);
    h.add(SPH(0.006, 5, 4), 0x2e3a1a, { p: [-0.012, 0.06, 0.258] }); h.add(SPH(0.006, 5, 4), 0x2e3a1a, { p: [0.012, 0.06, 0.258] });
    this.neck.add(h.mesh()); this.neck.add(e.mesh(M.gloss()));
    const lids = new Seg(); for (const sd of [-1, 1]) lid(lids, [sd * 0.06, 0, 0.2], [sd * 0.7, 0.25, 0.66], 0.038, skin);
    this.lids = lids.mesh(M.body(), false); this.lids.position.y = 0.085; this.neck.add(this.lids); this.details.push(this.lids);
    // flippers
    this.flips = [];
    for (const [sd, front] of [[1, 1], [-1, 1], [1, 0], [-1, 0]]) {
      const fp = pivot(this.body, sd * (front ? 0.27 : 0.22), Y0 + 0.01, front ? 0.26 : -0.32, 'flipper');
      const f = new Seg(); const L = front ? 0.22 : 0.11, W = front ? 0.085 : 0.06;
      f.add(SPH(1, 12, 6), skin, { p: [sd * L * 0.85, -0.02, front ? -0.04 : -0.03], r: [0, sd * (front ? -0.45 : 0.5), sd * -0.18], s: [L, 0.03, W], paint: (x, y, z) => (Math.abs(x) > 0.82 ? skinD : spots(x * 0.3, y, z * 0.4)) });
      fp.add(f.mesh()); this.flips.push({ sd, front, fp });
    }
    this.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  }
  update(dt) {
    this._tick(dt); const t = this.t; this.mv += ((this.moving ? 1 : 0) - this.mv) * kOf(5, dt);
    const m = this.mv; this.ph += dt * 4.2 * m; const p = this.ph;
    this.nextLook -= dt; if (this.nextLook < 0) { this.nextLook = 1.5 + Math.random() * 3; this.look = (Math.random() - 0.5) * 1.1; }
    const k = kOf(5, dt);
    rotTo(this.neck, -0.1 + Math.sin(t * 1.7) * 0.06 * (1 - m) + Math.sin(p * 2) * 0.08 * m, this.look * (1 - m), Math.sin(t * 0.9) * 0.05, k);
    this.neck.position.z = 0.42 + Math.sin(t * 1.1) * 0.01 + Math.max(0, Math.sin(p)) * 0.02 * m;
    this.body.position.y = Math.abs(Math.sin(p)) * 0.025 * m + 0.005 * Math.sin(t * 1.5);
    this.body.rotation.x = -Math.sin(p * 2) * 0.03 * m;
    for (const f of this.flips) {
      if (f.front) { f.fp.rotation.y = f.sd * (Math.sin(p) * 0.55 * m + 0.05); f.fp.rotation.z = f.sd * (-0.12 + Math.max(0, Math.cos(p)) * 0.4 * m + Math.sin(t * 1.3) * 0.03); }
      else { f.fp.rotation.y = f.sd * Math.sin(p + (f.sd > 0 ? 0 : Math.PI)) * 0.35 * m; f.fp.rotation.z = f.sd * -0.08; }
    }
    if (this.golden) this.shell.material.emissiveIntensity = 0.5 + Math.sin(t * 2.5) * 0.15;
    this.blinker.apply(this.lids, dt);
  }
}

// ================================================================ 6. CRAB
// Walks sideways (game moves it along local ±X), faces +Z. setMoving(bool). Claws snap, eye stalks wiggle.
export class Crab extends Creature {
  constructor(color = 0xe0452a) { super('crab'); this.color = color; this.moving = false; this.mv = 0; this.ph = 0; this.snapT = 1; this.snap = 0; this._build(); }
  setMoving(v) { this.moving = !!v; return this; }
  _build() {
    const c = this.color, belly = hexMix(c, 0xffe0b0, 0.6), dark = shadeHex(c, 0.72);
    this.body = pivot(this.group, 0, 0.13, 0, 'body');
    const b = new Seg();
    b.add(SPH(1, 18, 10), c, { s: [0.19, 0.095, 0.145], paint: (x, y, z) => (y < -0.25 ? belly : hexMix(c, dark, smoothstep(0.2, 0.9, -z) * 0.5)) });
    for (const [x, z] of [[0.08, 0.02], [-0.07, 0.04], [0.02, -0.06], [-0.1, -0.05], [0.12, -0.03], [-0.02, 0.07]]) { const y = 0.085 * Math.sqrt(Math.max(0, 1 - (x / 0.19) ** 2 - (z / 0.145) ** 2)); b.add(SPH(0.016, 6, 4), hexMix(c, 0xffd8a0, 0.45), { p: [x, y - 0.002, z], s: [1, 0.35, 1] }); }
    // smile + blush on the front edge
    const sm = []; for (let i = 0; i <= 10; i++) { const u = i / 5 - 1; sm.push(new THREE.Vector3(u * 0.04, -0.012 + u * u * 0.012, 0.14 - u * u * 0.01)); }
    b.add(tube(sm, 0.0045, 12, 4), 0x4a1208);
    for (const sd of [-1, 1]) { b.add(SPH(0.016, 6, 5), 0xff8a8a, { p: [sd * 0.07, -0.0, 0.125], s: [1, 0.6, 0.5] }); bone(b, [sd * 0.04, 0.06, 0.08], [sd * 0.05, 0.075, 0.1], 0.011, 0.01, c); }
    this.body.add(b.mesh());
    // eye stalks (each: stalk + eyeball, plus a lid)
    this.stalks = [];
    for (const sd of [-1, 1]) {
      const sp = pivot(this.body, sd * 0.05, 0.07, 0.1, 'stalk');
      const s = new Seg(), e = new Seg();
      s.add(CYL(0.01, 0.013, 0.08, 6), c, { p: [0, 0.04, 0] });
      eye(e, [0, 0.095, 0.005], [sd * 0.2, 0.1, 1], 0.034, { iris: 0x2a1a10, irisK: 0.75, pupilK: 0.55, flat: 0.85, sy: 1.15 });
      sp.add(s.mesh()); sp.add(e.mesh(M.gloss()));
      const l = new Seg(); lid(l, [0, 0, 0.005], [sd * 0.2, 0.1, 1], 0.034, c, { flat: 0.85, sy: 1.15 });
      const lm = l.mesh(M.body(), false); lm.position.y = 0.095; sp.add(lm); this.details.push(lm);
      this.stalks.push({ sd, sp, lm, ph: Math.random() * 10 });
    }
    // claws: arm + big palm with fixed finger + moving pincer, held up in front like boxing gloves
    this.claws = [];
    for (const sd of [-1, 1]) {
      const ap = pivot(this.body, sd * 0.14, 0.0, 0.08, 'arm');
      const a = new Seg();
      bone(a, [0, 0, 0], [sd * 0.08, 0.01, 0.05], 0.024, 0.022, c);
      bone(a, [sd * 0.08, 0.01, 0.05], [sd * 0.07, 0.045, 0.12], 0.022, 0.028, c);
      a.add(SPH(1, 14, 10), c, { p: [sd * 0.065, 0.06, 0.16], r: [0.25, sd * 0.2, 0], s: [0.058, 0.05, 0.07], paint: (x, y) => (y < -0.45 ? belly : c) });
      a.add(warp(CONE(0.03, 0.1, 10).rotateX(Math.PI / 2), (v) => { v.y += (v.z + 0.05) ** 2 * 3.2; v.x *= 0.8; }), c, { p: [sd * 0.065, 0.035, 0.245], paint: (x, y, z) => (z > 0.035 ? 0x5a1a0c : c) });
      ap.add(a.mesh());
      const pp = pivot(ap, sd * 0.065, 0.085, 0.2, 'pincer');
      const pc = new Seg(); pc.add(warp(CONE(0.024, 0.095, 10).rotateX(Math.PI / 2), (v) => { v.y -= (v.z + 0.047) ** 2 * 3.4; v.x *= 0.8; }), c, { p: [0, 0, 0.045], paint: (x, y, z) => (z > 0.032 ? 0x5a1a0c : c) });
      pp.add(pc.mesh()); this.claws.push({ sd, ap, pp });
    }
    // legs: per side two groups (alternating tripod), each leg = upper + lower bone
    this.legs = [];
    for (const sd of [-1, 1]) for (const grp of [0, 1]) {
      const lp = pivot(this.body, sd * 0.14, -0.01, 0, 'legs');
      const l = new Seg();
      for (let i = grp; i < 4; i += 2) {
        const z = 0.05 - i * 0.045, splay = (1.5 - i) * 0.05;
        const k = [sd * 0.09, 0.05, z + splay], f = [sd * 0.14, -0.115, z + splay * 2.2];
        bone(l, [0, 0, z], k, 0.02, 0.017, c);
        bone(l, k, f, 0.017, 0.007, c, { paint: (x, y) => (y < -0.3 ? dark : c) });
      }
      lp.add(l.mesh()); this.legs.push({ sd, grp, lp });
    }
    this.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  }
  update(dt) {
    this._tick(dt); const t = this.t; this.mv += ((this.moving ? 1 : 0) - this.mv) * kOf(6, dt); const m = this.mv;
    this.ph += dt * 15 * m; const p = this.ph;
    for (const L of this.legs) {
      const ph = p + (L.grp ? Math.PI : 0) + (L.sd > 0 ? 0 : Math.PI * 0.5);
      L.lp.rotation.z = L.sd * (Math.max(0, Math.sin(ph)) * 0.38 * m + Math.sin(t * 2 + L.grp) * 0.02);
      L.lp.rotation.y = Math.cos(ph) * 0.12 * m;
    }
    this.body.position.y = 0.13 + Math.abs(Math.sin(p)) * 0.012 * m + Math.sin(t * 2.1) * 0.003;
    this.body.rotation.z = Math.sin(p) * 0.05 * m;
    // snapping claws in bursts
    this.snapT -= dt; if (this.snapT < 0) { this.snap = 0.9; this.snapT = 1.2 + Math.random() * 2.5; }
    this.snap = Math.max(0, this.snap - dt);
    for (const C of this.claws) {
      const open = this.snap > 0 ? Math.max(0, Math.sin(this.snap * 28 + (C.sd > 0 ? 0 : 1))) * 0.5 : 0.08 + Math.sin(t * 1.5 + C.sd) * 0.05;
      C.pp.rotation.x = -open;
      C.ap.rotation.set(-0.15 + Math.sin(t * 1.7 + C.sd) * 0.06 - m * 0.2, C.sd * Math.sin(t * 1.1) * 0.08, C.sd * (0.1 + m * 0.15));
    }
    const bl = this.blinker.update(dt);
    for (const S of this.stalks) { S.sp.rotation.set(Math.sin(t * 2.3 + S.ph) * 0.18, 0, S.sd * (0.12 + Math.sin(t * 3.1 + S.ph) * 0.15)); S.lm.visible = bl > 0.04; S.lm.scale.y = Math.max(0.05, bl); }
  }
}

// held items (banana / coconut) shared by Monkey
function bananaMesh(peeled = false) {
  const s = new Seg();
  const g = warp(CAP(0.022, 0.13, 4, 8), (v) => { v.z += (v.y / 0.09) ** 2 * 0.03; });
  s.add(g, 0xffd93b, { paint: (x, y) => (y > 0.075 ? (peeled ? 0xfff3c8 : 0x6b4a1e) : y < -0.085 ? 0x4a3418 : 0xffd93b) });
  if (peeled) for (let i = 0; i < 3; i++) { const a = i / 3 * TAU; s.add(SPH(1, 6, 4), 0xffd93b, { p: [Math.cos(a) * 0.02, 0.02, Math.sin(a) * 0.02 + 0.01], r: [Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7], s: [0.012, 0.05, 0.006] }); }
  return s.mesh();
}
function coconutMesh() {
  const s = new Seg(); s.add(SPH(0.055, 10, 8), 0x7a4a24, { paint: (x, y, z) => (Math.sin(x * 160) * Math.sin(y * 150) * Math.sin(z * 170) > 0.15 ? 0x5a3418 : 0x8a5a30) });
  for (let i = 0; i < 3; i++) s.add(SPH(0.008, 5, 4), 0x2a1a0e, { p: [Math.cos(i * 2.1) * 0.015, 0.05, Math.sin(i * 2.1) * 0.015] });
  return s.mesh();
}

// ================================================================ 7. MONKEY
// Origin at the feet, ~0.75 m (king ~1 m with crown & cape). States: sit | walk | climb | throw | laugh | dance | eat.
// 'throw' repeats every 1.6 s while active and calls onThrow() at release (this.handR = release point Object3D).
export class Monkey extends Creature {
  constructor({ king = false } = {}) {
    super(king ? 'monkeyKing' : 'monkey'); this.king = king; this.state = 'sit'; this.onThrow = null; this.ph = 0; this.look = 0; this.nextLook = 1; this.scratch = 0; this.nextScratch = 4;
    this._build();
  }
  _build() {
    const fur = this.king ? 0x7a4b2a : 0x8a5a33, furD = shadeHex(fur, 0.8), tan = 0xf2cc98, tanD = 0xdcae78;
    const root = pivot(this.group, 0, 0, 0, 'scale'); root.scale.setScalar(this.king ? 1.35 : 1); this.root = root;
    const J = (name, parent, x, y, z) => (this[name] = pivot(parent, x, y, z, name));
    J('hips', root, 0, 0.2, 0);
    const pel = new Seg(); pel.add(SPH(0.095, 12, 10), fur, { p: [0, 0.01, 0], s: [1, 0.85, 0.9] }); this.hips.add(pel.mesh());
    J('spine', this.hips, 0, 0.04, 0);
    const tor = new Seg();
    tor.add(SPH(1, 16, 12), fur, { p: [0, 0.11, 0], s: [0.115, 0.145, 0.1], paint: (x, y, z) => (z > 0.55 && y < 0.6 ? tan : y > 0.7 ? furD : fur) });
    tor.add(SPH(1, 12, 10), tan, { p: [0, 0.09, 0.045], s: [0.08, 0.1, 0.06] });
    this.spine.add(tor.mesh());
    // head
    J('neck', this.spine, 0, 0.235, 0.01);
    const h = new Seg(), e = new Seg();
    h.add(SPH(0.13, 20, 16), fur, { p: [0, 0.12, 0], paint: (x, y, z) => (y > 0.3 && z < 0.2 ? furD : fur) });
    for (const sd of [-1, 1]) h.add(SPH(0.068, 14, 10), tan, { p: [sd * 0.043, 0.135, 0.078], s: [1, 1.08, 0.62] });
    h.add(SPH(0.078, 14, 10), tan, { p: [0, 0.07, 0.085], s: [1.2, 0.82, 0.78] });
    for (const sd of [-1, 1]) {
      h.add(SPH(0.058, 12, 8), fur, { p: [sd * 0.138, 0.13, -0.005], r: [0, sd * 0.5, 0], s: [1, 1, 0.42] });
      h.add(SPH(0.04, 10, 8), tanD, { p: [sd * 0.143, 0.13, 0.009], r: [0, sd * 0.5, 0], s: [1, 1, 0.3] });
      h.add(SPH(0.006, 5, 4), 0x3a2010, { p: [sd * 0.013, 0.095, 0.155] });
      h.add(SPH(0.022, 8, 6), 0xff9a8a, { p: [sd * 0.072, 0.075, 0.135], s: [1, 0.6, 0.4] });
      eye(e, [sd * 0.043, 0.14, 0.12], [sd * 0.22, 0.04, 1], 0.034, { iris: 0x5a3418, irisK: 0.78, pupilK: 0.56, flat: 0.62 });
    }
    for (let i = 0; i < 3; i++) h.add(CONE(0.022, 0.07, 6), fur, { p: [(i - 1) * 0.025, 0.25, 0.02 - Math.abs(i - 1) * 0.01], r: [-0.3, 0, (1 - i) * 0.4] });
    this.head = h.mesh(); this.neck.add(this.head); this.neck.add(e.mesh(M.gloss()));
    const lids = new Seg(); for (const sd of [-1, 1]) lid(lids, [sd * 0.043, 0, 0.12], [sd * 0.22, 0.04, 1], 0.034, tan, { flat: 0.62 });
    this.lids = lids.mesh(M.body(), false); this.lids.position.y = 0.14; this.neck.add(this.lids); this.details.push(this.lids);
    const mo = new Seg();
    mo.add(new THREE.SphereGeometry(0.04, 14, 8, 0, TAU, Math.PI / 2, Math.PI / 2), 0x5a1a14, { s: [1.1, 1, 0.5] });
    mo.add(SPH(0.022, 8, 6), 0xe86a6a, { p: [0, -0.024, 0.008], s: [1.3, 0.5, 0.6] });
    mo.add(BOX(0.05, 0.008, 0.01), 0xffffff, { p: [0, -0.003, 0.016] });
    this.mouth = mo.mesh(M.body(), false); this.mouth.position.set(0, 0.055, 0.14); this.neck.add(this.mouth); this.details.push(this.mouth);
    // arms
    for (const sd of [1, -1]) {
      const n = sd > 0 ? 'L' : 'R';
      const sh = J('sh' + n, this.spine, sd * 0.105, 0.2, 0);
      const ua = new Seg(); bone(ua, [0, 0, 0], [0, -0.14, 0], 0.034, 0.03, fur); sh.add(ua.mesh());
      const el = J('el' + n, sh, 0, -0.14, 0);
      const fa = new Seg(); bone(fa, [0, 0, 0], [0, -0.12, 0], 0.03, 0.027, fur);
      fa.add(SPH(0.04, 10, 8), tan, { p: [0, -0.155, 0.008], s: [0.85, 1.1, 0.75] }); fa.add(CAP(0.012, 0.03, 2, 6), tan, { p: [sd * -0.03, -0.14, 0.025], r: [0.4, 0, sd * 0.6] });
      el.add(fa.mesh());
      J('hand' + n, el, 0, -0.16, 0.03);
    }
    // legs
    for (const sd of [1, -1]) {
      const n = sd > 0 ? 'L' : 'R';
      const hp = J('hip' + n, this.hips, sd * 0.055, 0, 0);
      const th = new Seg(); bone(th, [0, 0, 0], [0, -0.1, 0], 0.04, 0.034, fur); hp.add(th.mesh());
      const kn = J('knee' + n, hp, 0, -0.1, 0);
      const sg = new Seg(); bone(sg, [0, 0, 0], [0, -0.08, 0], 0.032, 0.028, fur); sg.add(SPH(1, 10, 8), tan, { p: [0, -0.092, 0.035], s: [0.042, 0.024, 0.075] });
      for (let i = -1; i <= 1; i++) sg.add(SPH(0.012, 5, 4), tanD, { p: [i * 0.016, -0.096, 0.1] });
      kn.add(sg.mesh());
    }
    // curly tail
    this.tail = pivot(this.hips, 0, 0.0, -0.08, 'tail');
    const tp = []; for (let i = 0; i <= 26; i++) { const u = i / 26; if (u < 0.55) { const a = u / 0.55; tp.push(new THREE.Vector3(0, -0.03 + Math.sin(a * Math.PI * 0.9) * 0.02 + a * a * 0.2, -a * 0.2)); } else { const a = (u - 0.55) / 0.45; const rr = 0.06 * (1 - a * 0.6); const ang = a * Math.PI * 1.7; tp.push(new THREE.Vector3(0, 0.17 + Math.sin(ang) * rr, -0.2 - 0 + (1 - Math.cos(ang)) * rr * -1 + 0.0)); } }
    const tl = new Seg(); tl.add(tube(tp, 0.016, 40, 6), fur); this.tail.add(tl.mesh());
    // held items
    this.banana = bananaMesh(true); this.banana.rotation.set(-0.4, 0, 0); this.banana.position.set(0, 0.03, 0.02); this.handR.add(this.banana); this.banana.visible = false;
    this.coconut = coconutMesh(); this.coconut.position.set(0, 0, 0.03); this.handR.add(this.coconut); this.coconut.visible = false;
    if (this.king) {
      // crown + cape
      const cr = new Seg();
      cr.add(CYL(0.068, 0.06, 0.05, 12, true), 0xffc83a, { p: [0, 0, 0] });
      for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; cr.add(CONE(0.016, 0.05, 5), 0xffc83a, { p: [Math.sin(a) * 0.064, 0.045, Math.cos(a) * 0.064] }); cr.add(SPH(0.009, 6, 4), 0xfff2a0, { p: [Math.sin(a) * 0.064, 0.072, Math.cos(a) * 0.064] }); }
      cr.add(TOR(0.066, 0.008, 4, 16), 0xe0a020, { p: [0, -0.022, 0], r: [Math.PI / 2, 0, 0] });
      for (const [a, c] of [[0, 0xe0245e], [2.1, 0x2b6cd6], [-2.1, 0x2fbf71]]) cr.add(SPH(0.012, 8, 6), c, { p: [Math.sin(a) * 0.065, 0.0, Math.cos(a) * 0.065], s: [1, 1, 0.6] });
      const crown = cr.mesh(M.gloss()); crown.position.set(0.0, 0.25, -0.01); crown.rotation.set(-0.12, 0, 0.12); this.neck.add(crown); this.crown = crown;
      this.cape = pivot(this.spine, 0, 0.22, -0.02, 'cape');
      const cp = new Seg();
      cp.add(new THREE.CylinderGeometry(0.1, 0.17, 0.34, 14, 10, true, Math.PI * 0.55, Math.PI * 0.9), 0xc8202e, { p: [0, -0.16, 0.0], paint: (x, y) => (y < -0.14 ? 0xffc83a : y < -0.12 ? 0x8a1020 : 0xc8202e) });
      for (let i = 0; i < 9; i++) { const a = Math.PI * 0.62 + i / 8 * Math.PI * 0.76; cp.add(SPH(0.026, 6, 5), 0xfaf6ee, { p: [Math.sin(a) * 0.1, 0.0, Math.cos(a) * 0.1], paint: (x, y, z) => (Math.sin(x * 400 + z * 300) > 0.7 ? 0x222222 : 0xfaf6ee) }); }
      this.cape.add(cp.mesh(M.dbl()));
    }
    this.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  }
  update(dt) {
    this._tick(dt); const t = this.t, st = this.state, a = this.stateT;
    const T = { hipsY: 0.2, hipsZ: 0, hipsX: 0, spX: 0.05, spY: 0, spZ: 0, nX: 0, nY: 0, nZ: 0, shLX: 0.05, shLZ: 0.12, shRX: 0.05, shRZ: 0.12, elL: -0.2, elR: -0.2, hipLX: 0, hipRX: 0, hipLZ: 0.04, hipRZ: 0.04, knL: 0.05, knR: 0.05, tailX: 0, tailY: 0, tailZ: 0, mouth: 0.18 };
    let banana = false, coconut = false, k = kOf(10, dt);
    const sitPose = () => { T.hipsY = 0.075; T.hipLX = T.hipRX = -1.9; T.knL = T.knR = 2.25; T.hipLZ = T.hipRZ = 0.3; T.shLX = T.shRX = -0.55; T.elL = T.elR = -0.5; T.shLZ = T.shRZ = 0.25; T.spX = 0.08 + Math.sin(t * 1.6) * 0.02; T.tailX = 1.1; };
    this.nextLook -= dt; if (this.nextLook < 0) { this.nextLook = 1 + Math.random() * 2.5; this.look = (Math.random() - 0.5) * 1.2; }
    switch (st) {
      case 'sit': {
        sitPose(); T.nY = this.look; T.nZ = Math.sin(t * 0.7) * 0.1;
        this.nextScratch -= dt; if (this.nextScratch < 0) { this.scratch = 1.6; this.nextScratch = 5 + Math.random() * 6; }
        if (this.scratch > 0) { this.scratch -= dt; T.shRX = -2.7; T.shRZ = 0.7; T.elR = -1.5 + Math.sin(t * 22) * 0.25; T.nZ = -0.25; T.mouth = 0.35; }
        break;
      }
      case 'walk': {
        this.ph += dt * 8; const p = this.ph;
        T.hipLX = -Math.sin(p) * 0.6; T.hipRX = Math.sin(p) * 0.6; T.knL = Math.max(0, Math.sin(p + 1.4)) * 1.0 + 0.1; T.knR = Math.max(0, Math.sin(p + 1.4 + Math.PI)) * 1.0 + 0.1;
        T.hipsY = 0.195 + Math.abs(Math.sin(p)) * 0.02; T.hipsZ = Math.sin(p) * 0.06; T.spX = 0.22; T.spY = Math.sin(p) * 0.15;
        T.shLX = Math.sin(p) * 0.7 - 0.2; T.shRX = -Math.sin(p) * 0.7 - 0.2; T.elL = T.elR = -0.5; T.shLZ = T.shRZ = 0.18; T.nX = -0.15; T.tailX = -0.2; T.tailZ = Math.sin(p) * 0.25; T.mouth = 0.3;
        break;
      }
      case 'climb': {
        const p = t * 6;
        T.shLX = -2.7 + Math.sin(p) * 0.45; T.shRX = -2.7 - Math.sin(p) * 0.45; T.elL = -0.5 - Math.cos(p) * 0.35; T.elR = -0.5 + Math.cos(p) * 0.35; T.shLZ = T.shRZ = 0.3;
        T.hipLX = -1.1 + Math.sin(p) * 0.5; T.hipRX = -1.1 - Math.sin(p) * 0.5; T.knL = 1.4 - Math.sin(p) * 0.4; T.knR = 1.4 + Math.sin(p) * 0.4; T.hipLZ = T.hipRZ = 0.35;
        T.spX = -0.05; T.nX = -0.35; T.tailX = -0.6; T.tailZ = Math.sin(p * 0.5) * 0.4; k = kOf(16, dt); break;
      }
      case 'throw': {
        const tau = (a % 1.6) / 1.6;
        if (this._lastTau !== undefined && tau < this._lastTau) this._thrown = false;
        this._lastTau = tau;
        const wind = smoothstep(0, 0.4, tau), swing = smoothstep(0.42, 0.56, tau), rec = smoothstep(0.65, 1, tau);
        T.shRX = lerp(lerp(0, -2.9, wind), -0.7, swing); T.shRX = lerp(T.shRX, 0.05, rec); T.elR = lerp(lerp(-0.2, -1.4, wind), -0.15, swing);
        T.shRZ = 0.25; T.spY = lerp(lerp(0, -0.5, wind), 0.4, swing) * (1 - rec); T.spX = lerp(lerp(0.05, -0.15, wind), 0.3, swing) * (1 - rec) + 0.05;
        T.shLX = lerp(-0.2, -1.2, wind * (1 - swing)); T.shLZ = 0.4; T.hipLX = -0.4 * wind * (1 - rec); T.knL = 0.4 * wind * (1 - rec) + 0.05; T.mouth = 0.2 + swing * 0.6 * (1 - rec); T.tailZ = Math.sin(t * 3) * 0.2;
        coconut = tau < 0.53 && tau > 0.04;
        if (tau >= 0.53 && !this._thrown) { this._thrown = true; this.onThrow?.(); }
        k = kOf(25, dt); break;
      }
      case 'laugh': {
        const sh = Math.sin(t * 20);
        T.shLX = T.shRX = -0.45; T.shLZ = T.shRZ = 0.32; T.elL = T.elR = -1.75; T.spX = -0.12 + sh * 0.05; T.nX = -0.35 + sh * 0.06; T.hipsY = 0.2 + Math.abs(sh) * 0.006; T.mouth = 0.85 + sh * 0.15; T.tailZ = Math.sin(t * 9) * 0.4;
        T.hipLX = -0.1; T.knL = 0.15; k = kOf(18, dt); break;
      }
      case 'dance': {
        const p = t * 7; const hop = Math.max(0, Math.sin(p)) * 0.05;
        T.hipsY = 0.2 + hop; T.hipsZ = Math.sin(p * 0.5) * 0.15; T.shLZ = 2.5 + Math.sin(p) * 0.45; T.shRZ = 2.5 - Math.sin(p) * 0.45; T.elL = -0.4 + Math.sin(p) * 0.4; T.elR = -0.4 - Math.sin(p) * 0.4;
        T.hipLX = Math.sin(p) > 0 ? -0.7 : 0; T.knL = Math.sin(p) > 0 ? 1.2 : 0.05; T.hipRX = Math.sin(p) <= 0 ? -0.7 : 0; T.knR = Math.sin(p) <= 0 ? 1.2 : 0.05;
        T.spZ = Math.sin(p * 0.5) * 0.15; T.nZ = Math.sin(p * 0.5) * 0.25; T.nX = Math.sin(p * 2) * 0.1; T.mouth = 0.7; T.tailZ = Math.sin(p) * 0.5; k = kOf(16, dt); break;
      }
      case 'eat': {
        sitPose(); const bite = Math.max(0, Math.sin(t * 1.8)); banana = true;
        T.shRX = -1.0 - bite * 0.55; T.elR = -1.8 - bite * 0.3; T.shRZ = 0.1; T.nX = 0.05 - bite * 0.12;
        T.mouth = bite > 0.6 ? 0.3 + Math.abs(Math.sin(t * 9)) * 0.4 : 0.15 + Math.abs(Math.sin(t * 6)) * 0.15; break;
      }
      default: sitPose();
    }
    const P = this.pose || (this.pose = { ...T });
    for (const key in T) P[key] += (T[key] - P[key]) * k;
    this.hips.position.y = P.hipsY; this.hips.rotation.set(P.hipsX, 0, P.hipsZ);
    this.spine.rotation.set(P.spX, P.spY, P.spZ); this.neck.rotation.set(P.nX, P.nY, P.nZ);
    this.shL.rotation.set(P.shLX, 0, P.shLZ); this.shR.rotation.set(P.shRX, 0, -P.shRZ);
    this.elL.rotation.x = P.elL; this.elR.rotation.x = P.elR;
    this.hipL.rotation.set(P.hipLX, 0, P.hipLZ); this.hipR.rotation.set(P.hipRX, 0, -P.hipRZ);
    this.kneeL.rotation.x = P.knL; this.kneeR.rotation.x = P.knR;
    this.tail.rotation.set(P.tailX + Math.sin(t * 1.3) * 0.06, P.tailY + Math.sin(t * 0.9) * 0.15, P.tailZ);
    this.mouth.scale.set(1, clamp(P.mouth, 0.1, 1.2), 1);
    this.banana.visible = banana && !this.lod; this.coconut.visible = coconut;
    if (this.cape) { this.cape.rotation.x = 0.12 + Math.max(0, -P.spX) * 0.5 + (st === 'walk' || st === 'dance' ? 0.25 + Math.sin(t * 7) * 0.08 : Math.sin(t * 1.2) * 0.03) - P.spX * 0.8; }
    this.blinker.apply(this.lids, dt, st === 'laugh' ? 0.0 : 0);
  }
}

// ================================================================ 8. PENGUIN
// Origin at the feet (~0.68 m). States: idle | walk | slide | flap.
export class Penguin extends Creature {
  constructor() { super('penguin'); this.ph = 0; this.look = 0; this.nextLook = 1; this._build(); }
  _build() {
    const navy = 0x243248, white = 0xfdfdfb, orange = 0xf59a23;
    this.root = pivot(this.group, 0, 0, 0, 'root');
    this.body = pivot(this.root, 0, 0.04, 0, 'body');
    const b = new Seg();
    const bellyMask = (x, y, z) => smoothstep(0.18, 0.32, z - 0.35 * x * x - Math.max(0, y - 0.55) * 0.9);
    b.add(SPH(1, 20, 16), navy, { p: [0, 0.22, 0], s: [0.19, 0.25, 0.17], paint: (x, y, z) => hexMix(navy, white, bellyMask(x, y, z)) });
    b.add(SPH(1, 10, 6), navy, { p: [0, 0.05, -0.15], r: [-0.8, 0, 0], s: [0.055, 0.014, 0.05] });
    this.body.add(b.mesh());
    // head
    this.neck = pivot(this.body, 0, 0.4, 0, 'neck');
    const h = new Seg(), e = new Seg();
    h.add(SPH(0.145, 20, 16), navy, { p: [0, 0.09, 0.005] });
    for (const sd of [-1, 1]) {
      h.add(SPH(0.075, 14, 10), white, { p: [sd * 0.048, 0.09, 0.085], s: [1, 1.12, 0.7] });
      eye(e, [sd * 0.05, 0.1, 0.13], [sd * 0.3, 0.05, 1], 0.034, { iris: 0x2a2a3a, irisK: 0.8, pupilK: 0.6, flat: 0.62 });
      h.add(SPH(0.02, 8, 6), 0xff9fb0, { p: [sd * 0.085, 0.05, 0.12], s: [1, 0.6, 0.4] });
    }
    h.add(CONE(0.032, 0.06, 10), orange, { p: [0, 0.065, 0.165], r: [Math.PI / 2 + 0.15, 0, 0], s: [1.2, 1, 0.7] });
    this.neck.add(h.mesh()); this.neck.add(e.mesh(M.gloss()));
    this.jaw = pivot(this.neck, 0, 0.05, 0.14, 'jaw');
    const j = new Seg(); j.add(CONE(0.026, 0.05, 8), shadeHex(orange, 0.9), { p: [0, 0, 0.022], r: [Math.PI / 2 + 0.3, 0, 0], s: [1.2, 1, 0.5] }); this.jaw.add(j.mesh());
    const lids = new Seg(); for (const sd of [-1, 1]) lid(lids, [sd * 0.05, 0, 0.13], [sd * 0.3, 0.05, 1], 0.034, white, { flat: 0.62 });
    this.lids = lids.mesh(M.body(), false); this.lids.position.y = 0.1; this.neck.add(this.lids); this.details.push(this.lids);
    // flippers + feet
    this.flips = []; this.feet = [];
    for (const sd of [-1, 1]) {
      const fp = pivot(this.body, sd * 0.165, 0.33, 0.0, 'flipper');
      const f = new Seg(); f.add(SPH(1, 12, 8), navy, { p: [sd * 0.012, -0.11, 0], r: [0, 0, sd * 0.12], s: [0.028, 0.13, 0.065], paint: (x) => (x * sd < -0.3 ? white : navy) });
      fp.add(f.mesh()); this.flips.push({ sd, fp });
      const ft = pivot(this.root, sd * 0.07, 0.035, 0.03, 'foot');
      const fo = new Seg(); fo.add(SPH(1, 10, 6), orange, { p: [0, -0.02, 0.04], s: [0.05, 0.018, 0.075] });
      for (let i = -1; i <= 1; i++) fo.add(SPH(0.016, 6, 4), orange, { p: [i * 0.022, -0.022, 0.1], s: [1, 0.7, 1] });
      ft.add(fo.mesh()); this.feet.push({ sd, ft });
    }
    this.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  }
  update(dt) {
    this._tick(dt); const t = this.t, st = this.state; const k = kOf(10, dt);
    this.nextLook -= dt; if (this.nextLook < 0) { this.nextLook = 0.8 + Math.random() * 2.5; this.look = (Math.random() - 0.5) * 1.6; }
    let rx = 0, ry = 0.0, rz = 0, py = 0, pz = 0, nx = 0, ny = 0, nz = 0, jaw = 0, fl = [0, 0], flx = [0, 0], fx = [0, 0], fy = [0.035, 0.035], fz = [0.03, 0.03], bodyZ = 0;
    if (st === 'walk') {
      this.ph += dt * 9; const p = this.ph;
      rz = Math.sin(p) * 0.16; py = Math.abs(Math.cos(p)) * 0.015; nz = -rz * 0.5;
      fy = [0.035 + Math.max(0, -Math.sin(p)) * 0.03, 0.035 + Math.max(0, Math.sin(p)) * 0.03];
      fz = [0.03 + Math.cos(p) * 0.03, 0.03 - Math.cos(p) * 0.03];
      fl = [0.4 + Math.sin(p * 2) * 0.1, 0.4 - Math.sin(p * 2) * 0.1];
    } else if (st === 'slide') {
      rx = 1.42; py = 0.17; pz = -0.22; nx = -1.15; rz = Math.sin(t * 3) * 0.05; fl = [0.15, 0.15]; flx = [0.9, 0.9];
      fx = [1.4, 1.4]; fy = [0.08, 0.08]; fz = [-0.06, -0.06];
    } else if (st === 'flap') {
      const p = t * 16; fl = [0.9 + Math.sin(p) * 0.7, 0.9 + Math.sin(p) * 0.7]; py = Math.abs(Math.sin(t * 7)) * 0.05; jaw = 0.25 + Math.abs(Math.sin(t * 7)) * 0.3; nx = -0.2;
      bodyZ = Math.sin(t * 7) * 0.05;
    } else {
      ny = this.look; nz = Math.sin(t * 0.8) * 0.1; rz = Math.sin(t * 1.1) * 0.03; fl = [0.08 + Math.sin(t * 1.7) * 0.04, 0.08 + Math.sin(t * 1.7 + 1) * 0.04];
    }
    rotTo(this.root, rx, ry, rz, k); posTo(this.root, 0, py, pz, k);
    this.body.rotation.z += (bodyZ - this.body.rotation.z) * k;
    rotTo(this.neck, nx, ny, nz, kOf(st === 'idle' ? 14 : 10, dt));
    this.jaw.rotation.x += (jaw - this.jaw.rotation.x) * kOf(20, dt);
    this.flips.forEach((f, i) => { f.fp.rotation.z += (f.sd * fl[i] - f.fp.rotation.z) * kOf(st === 'flap' ? 30 : 10, dt); f.fp.rotation.x += (flx[i] - f.fp.rotation.x) * k; });
    this.feet.forEach((f, i) => { f.ft.rotation.x += (fx[i] - f.ft.rotation.x) * k; f.ft.position.y += (fy[i] - f.ft.position.y) * k; f.ft.position.z += (fz[i] - f.ft.position.z) * k; });
    this.blinker.apply(this.lids, dt);
  }
}

// ================================================================ 9. FISH SCHOOL
// One InstancedMesh; tails wiggle in the vertex shader (uses shaderTime). Origin = school centre (under water).
function schoolFishGeo() {
  return mat('anim:schoolFishGeo', () => {
    const s = new Seg();
    s.add(SPH(1, 12, 8), 0xffffff, { s: [0.032, 0.055, 0.1], paint: (x, y, z) => (y > 0.45 ? 0x9a9a9a : y < -0.3 ? 0xffffff : Math.abs(z + 0.1) < 0.18 ? 0x6a6a6a : 0xe8e8e8) });
    s.add(warp(SPH(1, 8, 4), (v) => { v.y *= 1 + Math.max(0, -v.z) * 0.8; }), 0xd0d0d0, { p: [0, 0, -0.12], s: [0.008, 0.045, 0.04] });
    s.add(SPH(1, 6, 4), 0xbbbbbb, { p: [0, 0.055, -0.01], r: [-0.4, 0, 0], s: [0.006, 0.025, 0.035] });
    for (const sd of [-1, 1]) { s.add(SPH(0.013, 8, 6), 0xffffff, { p: [sd * 0.022, 0.012, 0.06] }); s.add(SPH(0.008, 6, 5), 0x111111, { p: [sd * 0.031, 0.013, 0.064] }); }
    return s.geometry();
  });
}
function schoolMaterial() {
  return mat('anim:schoolMat', () => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.1 });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = shaderTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          float ip = 0.0;
          #ifdef USE_INSTANCING
            ip = instanceMatrix[3][0] * 1.3 + instanceMatrix[3][2] * 1.7 + instanceMatrix[3][1];
          #endif
          float w = smoothstep(0.03, -0.17, position.z);
          transformed.x += sin(uTime * 11.0 + ip - position.z * 16.0) * 0.03 * (w * w * 1.6 + 0.12);
        }`);
    };
    m.customProgramCacheKey = () => 'schoolWiggle';
    return m;
  });
}
export class FishSchool {
  constructor({ count = 14, colors = [0xffa64a, 0x4ac8ff, 0xff6fa8, 0x8fef6a, 0xffe14a, 0xb48cff], radius = 6 } = {}) {
    this.group = new THREE.Group(); this.group.name = 'fishSchool'; this.count = count; this.radius = radius; this.t = Math.random() * 50;
    this.mesh = new THREE.InstancedMesh(schoolFishGeo(), schoolMaterial(), count); this.mesh.frustumCulled = false; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const r = rng(77 + count); const c = new THREE.Color();
    this.fish = [];
    for (let i = 0; i < count; i++) {
      this.mesh.setColorAt(i, c.set(colors[i % colors.length]).offsetHSL((r() - 0.5) * 0.04, 0, (r() - 0.5) * 0.1));
      this.fish.push({ lag: r() * 1.4, off: new THREE.Vector3(r.range(-1.6, 1.6), r.range(-0.8, 0.8), r.range(-1.6, 1.6)), ph: r() * TAU, s: r.range(1.15, 1.7) });
    }
    this.group.add(this.mesh); this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(); this._a = new THREE.Vector3(); this._b = new THREE.Vector3();
    this.update(0);
  }
  _path(t, f, out) {
    const R = this.radius, w = 0.32 / Math.max(1, R / 6);
    const a = (t - f.lag) * w;
    return out.set(Math.cos(a) * R + Math.sin(a * 2.3 + f.ph) * 0.35, Math.sin(a * 1.6) * 0.7 + Math.sin(t * 0.8 + f.ph) * 0.15, Math.sin(a) * R * 0.75 + Math.cos(a * 1.7 + f.ph) * 0.35).add(f.off);
  }
  update(dt) {
    // the whole school surges now and then (a startle), otherwise cruises; every fish beats its tail (a body wiggle
    // that quickens in a surge) and banks into its turns
    this.burstT = (this.burstT ?? 2 + Math.random() * 6) - dt; if (this.burstT < 0) { this.burstT = 5 + Math.random() * 9; this.burst = 1; }
    this.burst = Math.max(0, (this.burst || 0) - dt * 0.7); const b = this.burst * this.burst * (3 - 2 * this.burst);
    this.t += dt * (1 + b * 2.4); const t = this.t; this.wt = (this.wt || 0) + dt * (9 + b * 12); const kb = kOf(5, dt);
    for (let i = 0; i < this.count; i++) {
      const f = this.fish[i]; this._path(t, f, this._a); this._path(t + 0.1, f, this._b);
      const d = this._b.sub(this._a); const yaw = Math.atan2(d.x, d.z), pitch = -Math.atan2(d.y, Math.hypot(d.x, d.z));
      const dy = f.yaw === undefined ? 0 : Math.atan2(Math.sin(yaw - f.yaw), Math.cos(yaw - f.yaw)); f.yaw = yaw;
      f.bank = (f.bank || 0) + (clamp(-dy / Math.max(dt, 1e-3) * 0.35, -0.7, 0.7) - (f.bank || 0)) * kb;
      this._q.setFromEuler(_e.set(pitch, yaw + Math.sin(this.wt + f.ph * 3) * (0.09 + b * 0.1), f.bank, 'YXZ'));
      this._m.compose(this._a, this._q, this._s.setScalar(f.s)); this.mesh.setMatrixAt(i, this._m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  setLOD() {}
}

// ================================================================ 10. FISH MODELS (catches)
// fishModel(kind) -> Group, origin at the fish centre, facing +Z, ~0.3-1.2 m. Geometry is cached per kind (shared: don't dispose).
// kinds: sardine mackerel snapper clownfish puffer squid tuna salmon lobster swordfish goldfish eel boot rainbowFish (+ generic fallback)
const FISH_SPECS = {
  sardine: { L: 0.3, h: 0.065, w: 0.038, top: 0x2f6f9a, bot: 0xe6eef4, tail: 'fork', spots: 0x1a2a3a },
  mackerel: { L: 0.42, h: 0.085, w: 0.05, top: 0x2a7f72, bot: 0xe2ecef, tail: 'fork', waves: 0x10222a, finlets: 0xc8d860 },
  snapper: { L: 0.5, h: 0.19, w: 0.07, top: 0xe2453c, bot: 0xffb7a4, tail: 'notch', spiny: 0xff7a5a, fin: 0xff6a50 },
  tuna: { L: 1.0, h: 0.26, w: 0.17, top: 0x1e3b78, bot: 0xd9e1ea, tail: 'crescent', finlets: 0xffd23a, fin: 0x2a4a8a, fin2: 0xffc83a },
  swordfish: { L: 1.0, h: 0.2, w: 0.13, top: 0x3a3f86, bot: 0xd4dbe8, tail: 'crescent', sword: 0.5, tallDorsal: 0x2e3472 },
  salmon: { L: 0.6, h: 0.13, w: 0.07, top: 0x4f7896, bot: 0xeef4f8, tail: 'notch', stripe: 0xf58aa0, spots: 0x223040 },
  goldfish: { L: 0.42, h: 0.2, w: 0.09, top: 0xffb21a, bot: 0xffe68a, tail: 'fan', gold: true, fin: 0xffd24a },
  clownfish: { L: 0.28, h: 0.12, w: 0.055, top: 0xff7a1a, bot: 0xff9a3a, tail: 'round', bands: true, fin: 0xff7a1a },
  rainbowFish: { L: 0.4, h: 0.13, w: 0.06, top: 0x6a6aff, bot: 0xffffff, tail: 'fork', rainbow: true },
  generic: { L: 0.4, h: 0.1, w: 0.05, top: 0x5a7a9a, bot: 0xe0e8ee, tail: 'fork' },
};
const _fishCache = new Map();
export function fishModel(kind = 'generic') {
  if (!_fishCache.has(kind)) _fishCache.set(kind, buildFishParts(kind));
  const parts = _fishCache.get(kind); const g = new THREE.Group(); g.name = 'fish:' + kind;
  for (const [geo, material] of parts) { const m = new THREE.Mesh(geo, material); m.castShadow = true; g.add(m); }
  return g;
}
function buildFishParts(kind) {
  const b = new Seg(), e = new Seg(); let bodyMat = M.gloss();
  if (kind === 'puffer') buildPuffer(b, e);
  else if (kind === 'eel') buildEel(b, e);
  else if (kind === 'squid') buildSquid(b, e);
  else if (kind === 'lobster') buildLobster(b, e);
  else if (kind === 'boot') buildBoot(b, e);
  else { const sp = FISH_SPECS[kind] || FISH_SPECS.generic; buildFish(b, e, sp); if (sp.gold) bodyMat = M.gold(); }
  const out = [[b.geometry(), bodyMat]]; if (e.list.length) out.push([e.geometry(), M.gloss()]);
  return out;
}
function buildFish(b, e, sp) {
  const { L, h, w } = sp; const hl = L / 2;
  const paint = (x, y, z) => {
    const v = y / (h / 2), u = z / hl; // -1..1
    let c = hexMix(sp.bot, sp.top, smoothstep(-0.25, 0.35, v));
    if (sp.rainbow) c = _c1.setHSL(((u + 1) * 0.42 + v * 0.05) % 1, 0.85, 0.6 + (v < -0.3 ? 0.2 : 0)).getHex();
    if (sp.stripe && Math.abs(v + 0.05) < 0.14) c = hexMix(c, sp.stripe, 0.75);
    if (sp.waves && v > 0.15 && Math.sin(u * 22 + Math.sin(v * 9) * 1.6) > 0.35) c = sp.waves;
    if (sp.spots && v > -0.1 && Math.sin(u * 40) * Math.sin(v * 26) > 0.82) c = sp.spots;
    if (sp.bands) { const bz = [0.45, 0.0, -0.5]; for (const zc of bz) { const d = Math.abs(u - zc); if (d < 0.11) c = 0xffffff; else if (d < 0.15) c = 0x1a1a1a; } }
    if (sp.gold && Math.sin(u * 30) * Math.sin(v * 20) > 0.7) c = 0xfff2b0;
    return c;
  };
  // body: lathe along z, deep cross-section
  const prof = [[-hl, 0.0], [-hl * 0.92, 0.12], [-hl * 0.6, 0.45], [-hl * 0.1, 0.9], [hl * 0.25, 1.0], [hl * 0.6, 0.85], [hl * 0.85, 0.55], [hl * 0.97, 0.25], [hl, 0.0]];
  const body = latheZ(prof.map(([z, r]) => [z, r * h / 2]), 18, w / h, 1, 30);
  b.add(body, sp.top, { paint });
  const fin = sp.fin || hexMix(sp.top, sp.bot, 0.3);
  // tail
  const tz = -hl * 0.95, th = h * (sp.tail === 'crescent' ? 0.75 : sp.tail === 'fan' ? 0.9 : 0.6);
  if (sp.tail === 'fan') {
    for (const sd of [-1, 1]) b.add(warp(SPH(1, 12, 8), (v) => { v.y += v.z * v.z * 0.3 * sd; }), sp.fin, { p: [0, sd * th * 0.35, tz - th * 0.55], r: [sd * 0.5, 0, 0], s: [0.008, th * 0.38, th * 0.7], paint: (x, y, z) => (Math.sin(z * 25) > 0.3 ? 0xfff0b0 : sp.fin) });
  } else if (sp.tail === 'round') {
    b.add(SPH(1, 10, 8), fin, { p: [0, 0, tz - th * 0.35], s: [0.008, th * 0.5, th * 0.42], paint: (x, y, z) => (z < -0.7 ? 0x1a1a1a : fin) });
  } else {
    const spread = sp.tail === 'crescent' ? 0.85 : sp.tail === 'notch' ? 0.45 : 0.6;
    for (const sd of [-1, 1]) b.add(SPH(1, 10, 6), fin, { p: [0, sd * th * 0.32, tz - th * 0.3], r: [sd * spread, 0, 0], s: [Math.max(0.006, w * 0.12), th * 0.14, th * 0.5] });
  }
  // dorsal / anal / pectoral fins
  if (sp.tallDorsal) b.add(finGeo([[0.12, 0], [0.05, 0.22, -0.1, 0.25], [-0.02, 0.1, -0.12, 0]], 0.012, 0.004), sp.tallDorsal, { p: [0, h * 0.42, hl * 0.25], s: L });
  else if (sp.spiny) { for (let i = 0; i < 7; i++) b.add(CONE(0.012, h * 0.35, 4), sp.spiny, { p: [0, h * 0.5, hl * (0.35 - i * 0.12)], r: [-0.3, 0, 0] }); b.add(SPH(1, 10, 6), sp.spiny, { p: [0, h * 0.48, hl * 0.0], s: [0.006, h * 0.15, hl * 0.42] }); }
  else b.add(SPH(1, 10, 6), fin, { p: [0, h * 0.47, hl * 0.05], r: [-0.25, 0, 0], s: [0.006, h * 0.18, hl * 0.28] });
  if (sp.fin2) b.add(SPH(1, 8, 6), sp.fin2, { p: [0, -h * 0.45, -hl * 0.15], r: [0.35, 0, 0], s: [0.006, h * 0.15, hl * 0.18] });
  if (sp.finlets) for (let i = 0; i < 5; i++) for (const sd of [-1, 1]) b.add(CONE(0.01 * L * 2, 0.025 * L * 2, 4), sp.finlets, { p: [0, sd * h * (0.22 - i * 0.03), -hl * (0.45 + i * 0.09)], r: [sd > 0 ? -0.6 : Math.PI + 0.6, 0, 0] });
  for (const sd of [-1, 1]) b.add(SPH(1, 8, 6), fin, { p: [sd * w * 0.5, -h * 0.12, hl * 0.42], r: [0.4, sd * 0.7, 0], s: [0.006, h * 0.12, hl * 0.18] });
  if (sp.sword) b.add(CONE(h * 0.14, sp.sword, 10), 0x4a5278, { p: [0, h * 0.0, hl + sp.sword / 2 - 0.1], r: [Math.PI / 2, 0, 0], s: [1, 0.55, 1] });
  // face: eyes + smile
  const er = Math.max(0.018, h * 0.16);
  for (const sd of [-1, 1]) {
    eye(e, [sd * w * 0.36, h * 0.12, hl * 0.62], [sd * 0.85, 0.1, 0.5], er, { iris: sp.gold ? 0x8a4a00 : 0x2a2a3a, irisK: 0.7, pupilK: 0.55, flat: 0.6 });
    b.add(SPH(er * 0.6, 6, 5), 0xff9aaa, { p: [sd * w * 0.38, -h * 0.08, hl * 0.72], s: [0.4, 0.7, 1] });
  }
  const sm = []; for (let i = 0; i <= 10; i++) { const u = i / 5 - 1; sm.push(new THREE.Vector3(u * w * 0.3, -h * 0.07 + u * u * h * 0.05, hl * 0.965 - u * u * hl * 0.04)); }
  b.add(tube(sm, Math.max(0.003, h * 0.018), 12, 4), 0x3a1a1a);
  if (sp.gold) { // little crown for the legendary fish
    const cy = h * 0.5, cz = hl * 0.38, cr = h * 0.2;
    b.add(CYL(cr, cr * 0.85, h * 0.14, 12, true), 0xffe066, { p: [0, cy, cz], r: [0.15, 0, 0] });
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; b.add(CONE(h * 0.045, h * 0.12, 5), 0xffe066, { p: [Math.sin(a) * cr, cy + h * 0.12, cz + Math.cos(a) * cr] }); b.add(SPH(h * 0.025, 6, 4), 0xfff6c0, { p: [Math.sin(a) * cr, cy + h * 0.19, cz + Math.cos(a) * cr] }); }
    b.add(SPH(h * 0.04, 8, 6), 0xff3060, { p: [0, cy, cz + cr], s: [1, 1, 0.6] });
  }
}
function buildPuffer(b, e) {
  const c = 0xf2d06b, d = 0x9a6a2a, belly = 0xfff4d0; const R = 0.15;
  b.add(SPH(R, 18, 14), c, { s: [1, 0.95, 1.05], paint: (x, y, z) => (y < -0.04 ? belly : Math.sin(x * 60) * Math.sin(z * 55 + y * 20) > 0.55 ? d : c) });
  const r = rng(9);
  for (let i = 0; i < 46; i++) { const v = new THREE.Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize(); if (v.z > 0.75) continue; b.add(CONE(0.012, 0.045, 4), 0xf8e8b0, { q: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v), p: v.clone().multiplyScalar(R * 1.02).toArray() }); }
  for (const sd of [-1, 1]) { b.add(SPH(1, 8, 6), 0xffb84a, { p: [sd * R * 0.95, -0.01, 0.02], r: [0, sd * 0.5, 0], s: [0.005, 0.035, 0.03] }); eye(e, [sd * 0.06, 0.05, 0.125], [sd * 0.45, 0.2, 0.86], 0.035, { iris: 0x2a4a2a, irisK: 0.75, pupilK: 0.55 }); b.add(SPH(0.02, 6, 5), 0xff9aaa, { p: [sd * 0.085, -0.02, 0.115], s: [1, 0.6, 0.4] }); }
  b.add(TOR(0.014, 0.006, 6, 12), 0x7a3a2a, { p: [0, -0.02, R * 1.03] });
  b.add(SPH(1, 10, 6), 0xffb84a, { p: [0, 0, -R - 0.03], s: [0.008, 0.05, 0.04] });
}
function buildEel(b, e) {
  const c = 0x5f8f3a, belly = 0xf0e07a, fin = 0x9cc860;
  const wave = (u) => new THREE.Vector3(Math.sin(u * TAU * 0.9) * 0.025 * u, Math.sin(u * TAU * 1.25 + 0.3) * 0.07 * Math.min(1, u * 2.5), 0.42 - u * 0.86);
  const pts = []; for (let i = 0; i <= 30; i++) pts.push(wave(i / 30));
  const g = warp(tube(pts, 0.05, 64, 10), (v) => { const u = clamp((0.42 - v.z) / 0.86, 0, 1); const k = 1 - u * 0.8; const cc = wave(u); v.x = cc.x + (v.x - cc.x) * k; v.y = cc.y + (v.y - cc.y) * k * 1.1; });
  b.add(g, c, { paint: (x, y, z) => { const cc = wave(clamp((0.42 - z) / 0.86, 0, 1)); return y < cc.y - 0.012 ? belly : Math.sin(z * 70) > 0.75 ? shadeHex(c, 0.8) : c; } });
  b.add(SPH(0.055, 14, 10), c, { p: [0, 0.0, 0.43], s: [0.9, 0.85, 1.25], paint: (x, y) => (y < -0.012 ? belly : c) });
  for (let i = 0; i < 26; i++) { const u = 0.12 + i / 26 * 0.86; const cc = wave(u); b.add(SPH(1, 5, 4), fin, { p: [cc.x, cc.y + 0.045 * (1 - u * 0.78), cc.z], s: [0.004, 0.02 * (1 - u * 0.5), 0.02] }); }
  for (const sd of [-1, 1]) { eye(e, [sd * 0.03, 0.028, 0.47], [sd * 0.6, 0.4, 0.7], 0.021, { iris: 0xd8b020, irisK: 0.8, pupilK: 0.5 }); b.add(SPH(0.012, 6, 5), 0xff9aaa, { p: [sd * 0.04, -0.01, 0.48], s: [0.5, 0.6, 1] }); }
  const sm = []; for (let i = 0; i <= 8; i++) { const u = i / 4 - 1; sm.push(new THREE.Vector3(u * 0.028, -0.018 + u * u * 0.012, 0.495 - u * u * 0.014)); }
  b.add(tube(sm, 0.0035, 10, 4), 0x2a3a1a);
}
function buildSquid(b, e) {
  const c = 0xe08ad6, d = 0xb05aa8, light = 0xfbd6f4;
  // mantle points backwards (-Z), arms forward (+Z)
  b.add(latheZ([[-0.34, 0], [-0.3, 0.04], [-0.15, 0.075], [0.0, 0.085], [0.06, 0.08]], 14), c, { paint: (x, y, z) => (Math.sin(z * 60) * Math.sin(x * 70 + y * 50) > 0.6 ? d : c) });
  for (const sd of [-1, 1]) b.add(SPH(1, 8, 6), c, { p: [sd * 0.06, 0, -0.28], r: [0, sd * 0.5, 0], s: [0.07, 0.006, 0.05] });
  b.add(SPH(0.07, 14, 10), c, { p: [0, 0, 0.1], s: [1, 0.95, 0.9] });
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; const pts = []; for (let j = 0; j <= 6; j++) { const u = j / 6; pts.push(new THREE.Vector3(Math.cos(a) * (0.04 + u * 0.03), Math.sin(a) * (0.04 + u * 0.03) + Math.sin(u * 3 + i) * 0.01, 0.15 + u * 0.13)); } b.add(tube(pts, 0.011, 8, 5), c, { paint: (x, y, z) => (z > 0.24 ? light : c) }); }
  for (const sd of [-1, 1]) { const pts = []; for (let j = 0; j <= 8; j++) { const u = j / 8; pts.push(new THREE.Vector3(sd * (0.03 + u * 0.05), -0.02 + Math.sin(u * 4) * 0.02, 0.15 + u * 0.24)); } b.add(tube(pts, 0.007, 12, 4), c); b.add(SPH(0.016, 6, 5), c, { p: [sd * 0.08, -0.02, 0.39], s: [1, 0.7, 1.6] }); }
  for (const sd of [-1, 1]) eye(e, [sd * 0.05, 0.02, 0.11], [sd * 0.9, 0.2, 0.35], 0.03, { iris: 0x3a2a5a, irisK: 0.8, pupilK: 0.6 });
}
function buildLobster(b, e) {
  const c = 0xd8322a, d = 0xa8221c, light = 0xff8a6a;
  b.add(SPH(1, 14, 10), c, { p: [0, 0, 0.06], s: [0.06, 0.055, 0.11], paint: (x, y) => (y < -0.4 ? light : c) });
  for (let i = 0; i < 6; i++) b.add(SPH(1, 14, 8), i % 2 ? d : c, { p: [0, 0.004 - i * 0.006, -0.045 - i * 0.032], r: [-0.25, 0, 0], s: [0.056 - i * 0.004, 0.034 - i * 0.002, 0.036], paint: (x, y) => (y < -0.3 ? light : i % 2 ? d : c) });
  for (const sd of [-1, 1]) b.add(SPH(1, 8, 6), c, { p: [sd * 0.032, -0.03, -0.25], r: [0, sd * 0.5, 0], s: [0.035, 0.008, 0.045] });
  b.add(SPH(1, 8, 6), c, { p: [0, -0.03, -0.26], s: [0.032, 0.008, 0.045] });
  for (const sd of [-1, 1]) {
    bone(b, [sd * 0.04, -0.01, 0.12], [sd * 0.09, -0.01, 0.2], 0.014, 0.014, c);
    b.add(SPH(1, 10, 8), c, { p: [sd * 0.1, -0.01, 0.27], r: [0, sd * -0.2, 0], s: [0.04, 0.03, 0.07] });
    for (const k of [-1, 1]) b.add(CONE(0.018, 0.08, 6), d, { p: [sd * 0.1 + k * 0.014, -0.01, 0.36], r: [Math.PI / 2, 0, -k * 0.2] });
    for (let i = 0; i < 3; i++) bone(b, [sd * 0.04, -0.03, 0.06 - i * 0.04], [sd * 0.1, -0.08, 0.05 - i * 0.05], 0.007, 0.005, d);
    const ant = []; for (let j = 0; j <= 6; j++) { const u = j / 6; ant.push(new THREE.Vector3(sd * (0.02 + u * 0.12), 0.03 + Math.sin(u * 2) * 0.06, 0.15 + u * 0.2 - u * u * 0.1)); } b.add(tube(ant, 0.0035, 10, 4), d);
    bone(b, [sd * 0.02, 0.04, 0.14], [sd * 0.03, 0.07, 0.15], 0.008, 0.007, c);
    eye(e, [sd * 0.03, 0.08, 0.155], [sd * 0.3, 0.2, 1], 0.017, { iris: 0x1a1a1a, irisK: 0, pupilK: 0.65 });
  }
}
function buildBoot(b) {
  const leather = 0x6a4428, sole = 0x2e2018;
  b.add(CYL(0.07, 0.075, 0.24, 12), leather, { p: [0, 0.06, -0.05], paint: (x, y) => (y > 0.1 ? 0x7a5030 : leather) });
  b.add(CAP(0.07, 0.14, 4, 10), leather, { p: [0, -0.08, 0.05], r: [Math.PI / 2, 0, 0], s: [1, 0.85, 1] });
  b.add(BOX(0.15, 0.03, 0.32), sole, { p: [0, -0.14, 0.03] });
  b.add(TOR(0.072, 0.012, 5, 14), 0x4a2e18, { p: [0, 0.18, -0.05], r: [Math.PI / 2, 0, 0] });
  for (let i = 0; i < 4; i++) b.add(BOX(0.09, 0.006, 0.01), 0xe8dcc0, { p: [0, 0.1 - i * 0.045, 0.02 + i * 0.012], r: [0.3, 0, (i % 2 ? 0.4 : -0.4)] });
  b.add(SPH(0.012, 6, 5), 0x1a120a, { p: [0.06, -0.06, 0.16] });
  const sw = []; for (let j = 0; j <= 8; j++) { const u = j / 8; sw.push(new THREE.Vector3(0.05 - u * 0.12, 0.19 - u * 0.25 + Math.sin(u * 9) * 0.02, -0.02 + Math.sin(u * 5) * 0.05)); } b.add(tube(sw, 0.012, 14, 5), 0x3f9a4a, { s: [1, 1, 1] });
  const sw2 = []; for (let j = 0; j <= 6; j++) { const u = j / 6; sw2.push(new THREE.Vector3(-0.04 + u * 0.03, 0.19 + u * 0.08, -0.08 + Math.sin(u * 7) * 0.03)); } b.add(tube(sw2, 0.01, 10, 5), 0x5ab85a);
}

// small canvas textures (cached): sleepy "Z" and dizzy spiral
function zTexture() {
  return mat('anim:zTex', () => {
    const { canvas, ctx } = makeCanvas(64); ctx.font = 'bold 54px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 8; ctx.strokeStyle = '#3a4a8a'; ctx.strokeText('Z', 32, 34); ctx.fillStyle = '#ffffff'; ctx.fillText('Z', 32, 34);
    const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; return t;
  });
}
function spiralTexture() {
  return mat('anim:spiralTex', () => {
    const { canvas, ctx } = makeCanvas(128); ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(64, 64, 63, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#3a1a5a'; ctx.lineWidth = 9; ctx.lineCap = 'round'; ctx.beginPath();
    for (let a = 0; a < TAU * 3.2; a += 0.08) { const r = 3 + a * 3.0; const x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r; a === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
    ctx.stroke();
    const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.center.set(0.5, 0.5); return t;
  });
}

// ================================================================ 11. CAT (ship pet)
// Orange tabby, origin at the feet, ~0.45 m long. States: idle | walk | sit | sleep | wash. Tail always moves.
export class Cat extends Creature {
  constructor() { super('cat'); this.ph = 0; this.look = 0; this.nextLook = 1; this._build(); }
  _build() {
    const o = 0xf39a3c, st = 0xc4611c, w = 0xfdf8f0, pink = 0xff9aa8;
    const tabby = (k) => (x, y, z) => (y < -0.5 ? w : Math.sin(z * k) > 0.4 && y > -0.35 ? st : o);
    this.root = pivot(this.group, 0, 0, 0, 'root');
    this.body = pivot(this.root, 0, 0.19, 0, 'body');
    const b = new Seg();
    b.add(SPH(1, 18, 14), o, { s: [0.11, 0.1, 0.2], paint: (x, y, z) => ((z > 0.6 && y < 0.1) || y < -0.55 ? w : Math.sin(z * 15) > 0.35 && y > -0.3 ? st : o) });
    b.add(SPH(0.075, 12, 10), w, { p: [0, -0.01, 0.14] });
    b.add(SPH(0.1, 14, 10), o, { p: [0, 0.005, -0.12], paint: (x, y, z) => (y < -0.06 ? w : Math.sin(z * 120) > 0.4 && y > -0.03 ? st : o) });
    this.body.add(b.mesh());
    // head
    this.neck = pivot(this.body, 0, 0.07, 0.17, 'neck');
    const h = new Seg(), e = new Seg();
    h.add(SPH(0.1, 18, 14), o, { p: [0, 0.07, 0.04], s: [1.15, 0.95, 0.95], paint: (x, y, z) => (y > 0.45 && z > -0.2 && Math.cos(x * 18) > 0.55 ? st : o) });
    for (const sd of [-1, 1]) {
      h.add(SPH(0.04, 12, 8), w, { p: [sd * 0.03, 0.035, 0.115], s: [1.1, 0.85, 0.9] });
      h.add(CONE(0.045, 0.085, 8), o, { p: [sd * 0.068, 0.15, 0.025], r: [-0.15, 0, -sd * 0.38], s: [1, 1, 0.55] });
      h.add(CONE(0.03, 0.06, 8), pink, { p: [sd * 0.066, 0.143, 0.04], r: [-0.15, 0, -sd * 0.38], s: [1, 1, 0.3] });
      for (let i = 0; i < 3; i++) h.add(CYL(0.0016, 0.0012, 0.1, 3), w, { p: [sd * 0.095, 0.04 + (i - 1) * 0.012, 0.115], r: [0, 0, sd * (Math.PI / 2 - (i - 1) * 0.18)] });
      eye(e, [sd * 0.045, 0.085, 0.112], [sd * 0.32, 0.05, 1], 0.033, { iris: 0x86c43a, irisK: 0.82, pupilK: 0.55, flat: 0.62, sy: 1.15 });
      h.add(SPH(0.016, 6, 5), 0xff8a9a, { p: [sd * 0.07, 0.045, 0.1], s: [1, 0.6, 0.4] });
      smile(h, [sd * 0.011, 0.038, 0.152], [0, -0.1, 1], 0.011, 0.0022, 0x5a2a1a, 2.4);
    }
    h.add(SPH(0.03, 8, 6), w, { p: [0, 0.015, 0.11], s: [1, 0.7, 1] });
    h.add(SPH(0.013, 8, 6), pink, { p: [0, 0.055, 0.155], s: [1.3, 0.8, 0.8] });
    this.neck.add(h.mesh()); this.neck.add(e.mesh(M.gloss()));
    const lids = new Seg(); for (const sd of [-1, 1]) lid(lids, [sd * 0.045, 0, 0.112], [sd * 0.32, 0.05, 1], 0.033, o, { flat: 0.62, sy: 1.15 });
    this.lids = lids.mesh(M.body(), false); this.lids.position.y = 0.085; this.neck.add(this.lids); this.details.push(this.lids);
    const tg = new Seg(); tg.add(SPH(0.014, 8, 6), 0xff6f8a, { s: [1, 0.4, 1.3] }); this.tongue = tg.mesh(M.body(), false); this.tongue.position.set(0, 0.026, 0.145); this.neck.add(this.tongue); this.tongue.visible = false;
    // legs
    this.legs = [];
    for (const [sd, fr] of [[1, 1], [-1, 1], [1, 0], [-1, 0]]) {
      const lp = pivot(this.body, sd * (fr ? 0.055 : 0.06), -0.04, fr ? 0.12 : -0.13, 'leg');
      const l = new Seg();
      if (!fr) l.add(SPH(0.055, 10, 8), o, { p: [0, 0.015, 0], s: [0.8, 1, 1.1], paint: (x, y, z) => (Math.sin(y * 150) > 0.3 ? st : o) });
      bone(l, [0, 0, 0], [0, -0.125, 0], fr ? 0.028 : 0.03, 0.025, o, { paint: (x, y) => (Math.sin(y * 70) > 0.5 ? st : o) });
      l.add(SPH(0.03, 10, 8), w, { p: [0, -0.13, 0.012], s: [1, 0.68, 1.3] });
      for (let i = -1; i <= 1; i++) l.add(SPH(0.006, 5, 4), 0xffb0b8, { p: [i * 0.012, -0.148, 0.036] });
      lp.add(l.mesh()); this.legs.push({ sd, fr, lp });
    }
    // tail chain
    this.tail = []; let parent = this.body; let pos = [0, 0.03, -0.2];
    for (let i = 0; i < 5; i++) {
      const tp = pivot(parent, ...pos, 'tail' + i); const L = 0.065;
      const tl = new Seg(); bone(tl, [0, 0, 0], [0, 0, -L], 0.024 - i * 0.002, 0.022 - i * 0.002, i === 4 ? st : o, { joints: true, paint: (x, y, z) => (i === 4 && z < -0.03 ? 0x8a3a10 : Math.sin(z * 90) > 0.3 ? st : o) });
      tp.add(tl.mesh()); this.tail.push(tp); parent = tp; pos = [0, 0, -L];
    }
    // sleepy Zs
    this.zs = [];
    for (let i = 0; i < 2; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: zTexture(), transparent: true, depthWrite: false })); sp.scale.setScalar(0.08); sp.visible = false; this.group.add(sp); this.zs.push(sp); }
    this.group.traverse((x) => { if (x.isMesh) x.castShadow = true; });
  }
  update(dt) {
    this._tick(dt); const t = this.t, st = this.state; let k = kOf(8, dt);
    this.nextLook -= dt; if (this.nextLook < 0) { this.nextLook = 1 + Math.random() * 3; this.look = (Math.random() - 0.5) * 1.3; }
    let bodyY = 0.19, bodyX = 0, nX = 0, nY = 0, nZ = 0, legs = [0, 0, 0, 0], legS = [1, 1, 1, 1], tail = { x0: 0.9, x: 0.22, y: 0.25, sp: 2, bx: 0 }, closed = 0, breathe = 0, tongue = false;
    const sitPose = () => { bodyY = 0.13; bodyX = -0.62; legs = [0.62, 0.62, -1.0, -1.0]; legS = [1.25, 1.25, 1, 1]; tail = { x0: -0.6, x: 0.05, y: 0.42, sp: 1.2, bx: 0 }; nX = 0.4; };
    if (st === 'walk') {
      this.ph += dt * 7.5; const p = this.ph;
      legs = [Math.sin(p) * 0.5, Math.sin(p + Math.PI) * 0.5, Math.sin(p + Math.PI) * 0.5, Math.sin(p) * 0.5];
      bodyY = 0.19 + Math.abs(Math.cos(p)) * 0.008; nX = Math.sin(p * 2) * 0.04; tail = { x0: 1.1, x: 0.12, y: 0.2, sp: 3, bx: 0 };
    } else if (st === 'sit') { sitPose(); nY = this.look; nZ = Math.sin(t * 0.7) * 0.12; }
    else if (st === 'wash') {
      sitPose(); const lick = Math.sin(t * 7); legs[0] = -1.75 + lick * 0.12; legS[0] = 1; nX = 0.55 + lick * 0.05; nY = -0.25; nZ = 0.25; closed = 0.6; tongue = lick > 0;
    } else if (st === 'sleep') {
      bodyY = 0.1; legs = [-1.45, -1.45, -1.5, -1.5]; legS = [0.9, 0.9, 0.8, 0.8]; nX = 0.55; nY = 0.55; nZ = 0.35; closed = 1; breathe = Math.sin(t * 2.2);
      tail = { x0: -0.3, x: -0.02, y: 0.48, sp: 0.6, bx: 0 }; k = kOf(4, dt);
    } else { nY = this.look; nX = Math.sin(t * 0.9) * 0.05; }
    this.body.position.y += (bodyY - this.body.position.y) * k;
    this.body.rotation.x += (bodyX - this.body.rotation.x) * k;
    this.body.scale.set(1 + breathe * 0.03, 1 + breathe * 0.04, 1);
    rotTo(this.neck, nX - bodyX * 0.8, nY, nZ, kOf(st === 'idle' ? 10 : 7, dt));
    this.legs.forEach((L, i) => { L.lp.rotation.x += (legs[i] - L.lp.rotation.x) * k; L.lp.scale.y += (legS[i] - L.lp.scale.y) * k; });
    this.tail.forEach((tp, i) => {
      const wv = Math.sin(t * tail.sp - i * 0.7);
      const tx = (i === 0 ? tail.x0 : tail.x) + (st === 'sleep' ? 0 : wv * 0.06);
      const ty = tail.y * (st === 'sleep' || st === 'sit' || st === 'wash' ? 1 : wv) + (st === 'sleep' ? 0 : Math.sin(t * tail.sp * 0.5 - i) * 0.08);
      tp.rotation.x += (tx - tp.rotation.x) * k; tp.rotation.y += (ty - tp.rotation.y) * k;
    });
    this.tongue.visible = tongue && !this.lod;
    this.blinker.apply(this.lids, dt, closed);
    // floating Zs while sleeping
    this.zs.forEach((z, i) => {
      z.visible = st === 'sleep' && !this.lod; if (!z.visible) return;
      const u = (t * 0.45 + i * 0.5) % 1; this.neck.getWorldPosition(_v1); this.group.worldToLocal(_v1);
      z.position.set(_v1.x + 0.05 + u * 0.08, _v1.y + 0.1 + u * 0.22, _v1.z + Math.sin(u * 6) * 0.02);
      z.scale.setScalar(0.04 + u * 0.06); z.material.opacity = Math.min(1, (1 - u) * 2.5) * smoothstep(0, 0.15, u);
    });
  }
}

// ================================================================ 12. OCTOPUS BOSS
// Giant cute octopus. Origin at the water surface. States: hidden | rise | idle | attack | hit | defeated.
// attack(targetWorldPos) slams 1-2 tentacles (onSlam(worldPos) at impact). tentacleTips() -> Vector3[] (world).
// `radius` (head) + headCenter(out) for cannon hits. onDone() when the defeated octopus has sunk.
const OCTO = { N: 8, SEG: 8, baseR: 2.2 };
function tentacleGeo() {
  return mat('anim:tentGeo', () => {
    const s = new Seg(); const c = 0xb05ac8, under = 0xf3b6e6;
    s.add(CYL(0.84, 1, 1, 14, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), c, { paint: (x, y) => hexMix(c, under, smoothstep(0.1, -0.6, y)) });
    s.add(SPH(1, 12, 6), c, { s: [1, 1, 0.35], paint: (x, y) => hexMix(c, under, smoothstep(0.1, -0.6, y)) });
    for (const z of [0.28, 0.72]) for (const sd of [-1, 1]) { s.add(SPH(0.3, 8, 4), 0xffd0ee, { p: [sd * 0.34, -0.86, z], r: [-0.25, 0, sd * 0.4], s: [1, 0.35, 0.8] }); s.add(TOR(0.17, 0.06, 3, 8), 0xe08ad0, { p: [sd * 0.35, -0.96, z], r: [Math.PI / 2 - 0.25, 0, sd * 0.4], s: [1, 1, 0.7] }); }
    return s.geometry();
  });
}
export class OctopusBoss extends Creature {
  constructor() {
    super('octopusBoss'); this.state = 'hidden'; this.radius = 3.2; this.attacks = []; this.onSlam = null; this.onDone = null; this.onSplash = null; this.lookTarget = null; this.done = false;
    this.lens = []; this.wids = []; for (let j = 0; j < OCTO.SEG; j++) { this.lens.push(1.08 * (1 - j / OCTO.SEG * 0.3)); this.wids.push(0.8 * (1 - j / OCTO.SEG * 0.74)); }
    this.restLen = this.lens.reduce((a, b) => a + b, 0);
    this.tent = []; for (let i = 0; i < OCTO.N; i++) { const a = (i + 0.5) / OCTO.N * TAU; this.tent.push({ a, yaw: a, ph: i * 1.7, pitch: [], side: [], stretch: 1, tip: new THREE.Vector3(), mats: [] }); }
    this._build(); this._M = new THREE.Matrix4(); this._T = new THREE.Matrix4(); this._R = new THREE.Matrix4(); this._S = new THREE.Matrix4();
    this.setState('hidden'); this._apply(0);
  }
  _build() {
    const c = 0xb05ac8, spot = 0xd88ae6, light = 0xe9a6f0;
    this.body = pivot(this.group, 0, -12, 0, 'body');
    this.head = pivot(this.body, 0, 0, 0, 'head');
    const h = new Seg(), e = new Seg(), f = new Seg();
    const spots = (x, y, z) => (Math.sin(x * 3.1 + 1) * Math.sin(y * 2.7) * Math.sin(z * 3.3 + 2) > 0.22 ? spot : hexMix(c, light, smoothstep(0.2, -0.8, y) * 0.3));
    h.add(SPH(1, 32, 24), c, { p: [0, 3.25, -0.35], r: [-0.12, 0, 0], s: [2.55, 3.05, 2.45], paint: spots });
    h.add(SPH(1, 28, 18), c, { p: [0, 1.55, 0.2], s: [2.65, 1.75, 2.45], paint: (x, y, z) => spots(x * 2.6, y * 1.7 + 1.5, z * 2.4) });
    h.add(SPH(1, 28, 12), c, { p: [0, 0.35, 0], s: [2.7, 0.8, 2.7] });
    // face
    for (const sd of [-1, 1]) {
      eye(e, [sd * 1.0, 2.25, 2.12], [sd * 0.3, 0.06, 1], 0.92, { iris: 0x4a2a8a, irisK: 0.76, pupilK: 0.54, flat: 0.58, sy: 1.12, fseg: f });
      h.add(SPH(0.42, 12, 8), 0xff8ab8, { p: [sd * 1.78, 1.38, 1.95], r: [0, sd * 0.6, 0], s: [1, 0.6, 0.35] });
    }
    const sm = []; for (let i = 0; i <= 12; i++) { const u = i / 6 - 1; sm.push(new THREE.Vector3(u * 0.42, 1.2 + u * u * 0.2, 2.6 - u * u * 0.05)); }
    h.add(tube(sm, 0.065, 16, 5), 0x4a1a4a);
    // little sailor hat
    const hy = 6.05;
    const hatM = new THREE.Matrix4().compose(new THREE.Vector3(0.25, hy, -0.5), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.15, 0, -0.28)), new THREE.Vector3(1, 1, 1));
    h.add(CYL(1.05, 1.32, 1.0, 22), 0xffffff, { m: hatM, p: [0, 0.55, 0], paint: (x, y) => (y > 0.45 ? 0xf2f2f6 : 0xffffff) });
    h.add(SPH(1.05, 22, 8, 0, TAU, 0, Math.PI / 2), 0xffffff, { m: hatM, p: [0, 1.05, 0], s: [1, 0.25, 1] });
    h.add(CYL(1.34, 1.36, 0.26, 22), 0x23367a, { m: hatM, p: [0, 0.12, 0] });
    h.add(TOR(1.42, 0.3, 8, 26), 0xffffff, { m: hatM, p: [0, -0.06, 0], r: [Math.PI / 2, 0, 0] });
    h.add(SPH(0.2, 10, 8), 0xffd24a, { m: hatM, p: [0, 0.14, 1.38], s: [1, 1, 0.4] });
    for (const sd of [-1, 1]) h.add(BOX(0.22, 1.0, 0.05), 0x23367a, { m: hatM, p: [sd * 0.3, -0.45, -1.45], r: [0.35, 0, sd * 0.25] });
    this.headMesh = h.mesh(); this.head.add(this.headMesh);
    this.head.add(e.mesh(M.gloss()));
    this.pupils = f.mesh(M.gloss()); this.head.add(this.pupils);
    const lids = new Seg(); for (const sd of [-1, 1]) lid(lids, [sd * 1.0, 0, 2.12], [sd * 0.3, 0.06, 1], 0.92, c, { flat: 0.58, sy: 1.12 });
    this.lids = lids.mesh(M.body(), false); this.lids.position.y = 2.25; this.head.add(this.lids);
    // dizzy spirals
    const dz = new Seg(); const dzGeo = new THREE.CircleGeometry(0.72, 24);
    for (const sd of [-1, 1]) dz.add(dzGeo, 0xffffff, { m: frame([sd * 1.0, 2.25, 2.12], [sd * 0.3, 0.06, 1]), p: [0, 0, 0.92 * 0.58 + 0.04] });
    const dzGeom = dz.geometry(); const uv = new Float32Array(dzGeom.attributes.position.count * 2); const base = dzGeo.attributes.uv.array; for (let i = 0; i < uv.length; i++) uv[i] = base[i % base.length];
    dzGeom.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.dizzy = new THREE.Mesh(dzGeom, mat('anim:dizzyMat', () => new THREE.MeshStandardMaterial({ map: spiralTexture(), roughness: 0.3 }))); this.dizzy.visible = false; this.head.add(this.dizzy);
    // tentacles: one instanced mesh
    this.tmesh = new THREE.InstancedMesh(tentacleGeo(), M.body(), OCTO.N * OCTO.SEG); this.tmesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.tmesh.frustumCulled = false; this.tmesh.castShadow = true;
    this.body.add(this.tmesh);
    // little white flag (defeat)
    const fl = new Seg(); fl.add(CYL(0.06, 0.06, 2.6, 6), 0x8a5a2b, { p: [0, 1.3, 0] }); fl.add(SPH(0.1, 6, 5), 0xffd24a, { p: [0, 2.62, 0] });
    fl.add(warp(BOX(0.04, 1.0, 1.5, 1, 3, 8), (v) => { v.x += Math.sin(v.z * 4) * 0.1; }), 0xffffff, { p: [0, 2.05, -0.78] });
    this.flag = fl.mesh(M.dbl()); this.flag.matrixAutoUpdate = false; this.flag.visible = false; this.body.add(this.flag);
    this.group.traverse((x) => { if (x.isMesh) x.castShadow = true; });
  }
  setState(s) {
    super.setState(s);
    if (s === 'hidden') { this.body.visible = false; this.body.position.y = -12; this.done = false; }
    if (s === 'rise') { this.body.visible = true; this.done = false; this.onSplash?.(this.group.localToWorld(new THREE.Vector3(0, 0, 0)), true); }
    if (s === 'idle' || s === 'rise') { this.flag.visible = false; }
    return this;
  }
  headCenter(out = new THREE.Vector3()) { return this.head.localToWorld(out.set(0, 2.8, 0)); }
  // choose 1-2 tentacles nearest the target and slam them down on it
  attack(targetWorldPos) {
    if (this.state === 'hidden' || this.state === 'defeated' || this.state === 'rise') return false;
    this.body.updateWorldMatrix(true, false);
    const lp = this.body.worldToLocal(targetWorldPos.clone()); const ang = Math.atan2(lp.x, lp.z);
    const busy = new Set(this.attacks.map((a) => a.i));
    const order = this.tent.map((T, i) => ({ i, d: Math.abs(Math.atan2(Math.sin(T.a - ang), Math.cos(T.a - ang))) })).filter((o) => !busy.has(o.i)).sort((a, b) => a.d - b.d);
    if (!order.length) return false;
    const n = Math.random() < 0.5 && order.length > 1 ? 2 : 1;
    for (let k = 0; k < n; k++) { const off = k === 0 ? 0 : (Math.random() < 0.5 ? -1 : 1) * 1.8; const tgt = lp.clone(); if (k) { tgt.x += Math.cos(ang) * off; tgt.z -= Math.sin(ang) * off; } this.attacks.push({ i: order[k].i, t: -k * 0.35, target: tgt, slammed: false }); }
    this.setState('attack'); return true;
  }
  tentacleTips() { this.body.updateWorldMatrix(true, false); return this.tent.map((T) => T.tip.clone().applyMatrix4(this.body.matrixWorld)); }
  _slamPose(T, target, out) {
    // circular arc from the tentacle base to the target, starting upward and ending going down onto it
    const base = _v1.set(Math.sin(T.a) * OCTO.baseR, 0.45, Math.cos(T.a) * OCTO.baseR);
    const dx = target.x - base.x, dz = target.z - base.z, d = Math.max(0.5, Math.hypot(dx, dz)), dy = target.y - base.y;
    const beta = 0.42, chord = Math.hypot(d, dy), alpha = Math.atan2(dy, d);
    out.yaw = Math.atan2(dx, dz); out.stretch = clamp(chord * beta / Math.sin(beta) / this.restLen, 0.55, 2.8);
    out.pitch0 = alpha + beta; out.bend = -2 * beta / (OCTO.SEG - 1);
  }
  update(dt) {
    this._tick(dt); const t = this.t, st = this.state, a = this.stateT;
    let y = 0, sq = 0, dizzy = false, tentSpeed = 1, closed = 0;
    if (st === 'hidden') { this.body.visible = false; return; }
    if (st === 'rise') { const u = clamp(a / 3, 0, 1); y = lerp(-9, 0, 1 + 2.2 * Math.pow(u - 1, 3) + 1.2 * Math.pow(u - 1, 2)); tentSpeed = 2.2; if (u >= 1) this.setState('idle'); }
    else if (st === 'hit') { sq = Math.sin(a * 16) * 0.2 * Math.exp(-a * 2.5); dizzy = a < 1.4; if (a > 1.6) this.setState(this.attacks.length ? 'attack' : 'idle'); }
    else if (st === 'defeated') {
      dizzy = true; const sink = clamp((a - 4.5) / 4, 0, 1); y = -sink * sink * 11; sq = a < 0.8 ? Math.sin(a * 14) * 0.15 * (1 - a / 0.8) : 0;
      if (sink >= 1 && !this.done) { this.done = true; this.body.visible = false; this.onDone?.(); }
      if (this.done) return;
    }
    if (st !== 'rise') y += Math.sin(t * 0.8) * 0.22;
    this.body.position.y = y; this.body.visible = true;
    this.head.scale.set(1 - sq * 0.5, 1 + sq, 1 - sq * 0.5);
    this.head.rotation.z = Math.sin(t * 0.6) * 0.05 + (st === 'defeated' ? Math.sin(t * 2) * 0.08 : 0);
    this.head.rotation.x = st === 'hit' ? -Math.sin(Math.min(a, 0.5) / 0.5 * Math.PI) * 0.12 : 0;
    // eyes: pupils glance toward the look target, spirals when dizzy
    this.pupils.visible = !dizzy; this.dizzy.visible = dizzy;
    if (dizzy) this.dizzy.material.map.rotation = -t * 7;
    let lx = Math.sin(t * 0.5) * 0.12, ly = Math.sin(t * 0.7) * 0.06;
    if (this.lookTarget) { this.head.updateWorldMatrix(true, false); const lp = this.head.worldToLocal(_v2.copy(this.lookTarget)); lx = clamp(lp.x / 20, -0.2, 0.2); ly = clamp((lp.y - 2.2) / 30, -0.12, 0.12); }
    this.pupils.position.x += (lx - this.pupils.position.x) * kOf(5, dt); this.pupils.position.y += (ly - this.pupils.position.y) * kOf(5, dt);
    this.blinker.apply(this.lids, dt, dizzy ? 0 : closed);
    // attacks
    for (const A of this.attacks) A.t += dt;
    this.attacks = this.attacks.filter((A) => A.t < 2.9);
    if (st === 'attack' && !this.attacks.length) this.setState('idle');
    this._apply(dt, tentSpeed);
  }
  _apply(dt, speed = 1) {
    const t = this.t, S = OCTO.SEG, st = this.state; const M4 = this._M, TT = this._T, R = this._R, SS = this._S;
    let idx = 0;
    for (let i = 0; i < OCTO.N; i++) {
      const T = this.tent[i]; const front = Math.cos(T.a) > -0.35; const curl = i === 1 || i === 6 || i === 3 || i === 4; const ph = T.ph;
      // idle pose: front tentacles curl up out of the water, back ones float and ripple
      let yaw = T.a + Math.sin(t * 0.7 * speed + ph) * 0.12, stretch = 1;
      const pitch = [], side = [];
      const p0 = curl ? 0.12 + Math.sin(t * 0.9 * speed + ph) * 0.08 : -0.1 + Math.sin(t * 0.8 + ph) * 0.05;
      for (let j = 0; j < S; j++) {
        const w = Math.sin(t * 1.7 * speed - j * 0.75 + ph), u = j / S;
        pitch.push(j === 0 ? p0 : (curl ? 0.02 + 1.45 * u * u + w * 0.14 : 0.02 + w * 0.07 + u * u * 0.55 + (front ? 0.1 : 0)));
        side.push(Math.sin(t * 1.2 * speed - j * 0.6 + ph * 1.3) * (curl ? 0.08 : 0.14));
      }
      // attack overlay
      const A = this.attacks.find((x) => x.i === i);
      if (A && A.t > 0) {
        const sp = {}; this._slamPose(T, A.target, sp);
        const raise = smoothstep(0, 0.85, A.t), slam = A.t < 0.85 ? 0 : clamp((A.t - 0.85) / 0.38, 0, 1) ** 2, back = smoothstep(1.85, 2.85, A.t);
        const wR = raise * (1 - slam), wS = slam * (1 - back), wI = 1 - wR - wS;
        yaw = yaw * wI + lerp(T.a, sp.yaw, 0.7) * wR + sp.yaw * wS;
        stretch = wI + 0.85 * wR + sp.stretch * wS;
        for (let j = 0; j < S; j++) {
          const rp = j === 0 ? 1.25 : 0.1 + Math.sin(t * 9 + j) * 0.02, spp = j === 0 ? sp.pitch0 : sp.bend;
          pitch[j] = pitch[j] * wI + rp * wR + spp * wS; side[j] *= wI;
        }
        if (slam >= 1 && !A.slammed) { A.slammed = true; this._fk(T, yaw, pitch, side, stretch, null); this.body.updateWorldMatrix(true, false); this.onSlam?.(T.tip.clone().applyMatrix4(this.body.matrixWorld)); }
      }
      // defeated: one tentacle waves a little white flag
      if (st === 'defeated' && i === 1) { yaw = T.a + 0.3 + Math.sin(t * 3) * 0.25; pitch[0] = 1.05; for (let j = 1; j < S; j++) { pitch[j] = 0.05; side[j] = Math.sin(t * 5 - j * 0.5) * 0.06; } }
      idx = this._fk(T, yaw, pitch, side, stretch, idx);
      if (st === 'defeated' && i === 1) { this.flag.matrix.copy(T.tipM); this.flag.matrix.multiply(R.makeRotationX(Math.PI / 2)); this.flag.matrix.multiply(SS.makeScale(1.5, 1.5, 1.5)); this.flag.visible = true; this.flag.matrixWorldNeedsUpdate = true; }
    }
    if (st !== 'defeated') this.flag.visible = false;
    this.tmesh.instanceMatrix.needsUpdate = true;
  }
  // forward kinematics for one tentacle; writes instance matrices when idx !== null; stores tip (body space)
  _fk(T, yaw, pitch, side, stretch, idx) {
    const M4 = this._M, R = this._R, SS = this._S, S = OCTO.SEG;
    M4.makeTranslation(Math.sin(T.a) * OCTO.baseR, 0.45, Math.cos(T.a) * OCTO.baseR);
    M4.multiply(R.makeRotationY(yaw));
    for (let j = 0; j < S; j++) {
      M4.multiply(R.makeRotationX(-pitch[j])); M4.multiply(R.makeRotationY(side[j]));
      const L = this.lens[j] * stretch, W = this.wids[j];
      if (idx !== null) { _m4.copy(M4).multiply(SS.makeScale(W, W, L * 1.04)); this.tmesh.setMatrixAt(idx++, _m4); }
      M4.multiply(R.makeTranslation(0, 0, L));
    }
    T.tip.setFromMatrixPosition(M4); (T.tipM || (T.tipM = new THREE.Matrix4())).copy(M4);
    return idx;
  }
}

// ================================================================ 13. JELLYFISH
// Small glowing jellyfish (~0.5 m bell). Origin at the bell centre; it bobs gently around it. Pulsing bell, trailing tentacles.
function jellyMaterials(color) {
  const bell = mat(`anim:jellyBell:${color}`, () => new THREE.MeshStandardMaterial({ vertexColors: true, color: 0xffffff, emissive: color, emissiveIntensity: 0.7, transparent: true, opacity: 0.62, roughness: 0.25, depthWrite: false, side: THREE.DoubleSide }));
  const tent = mat(`anim:jellyTent:${color}`, () => {
    const m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.3, transparent: true, opacity: 0.7, roughness: 0.4, depthWrite: false });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = shaderTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>
        { float ph = modelMatrix[3][0] * 1.3 + modelMatrix[3][2] * 0.7; float d = max(0.0, -position.y);
          transformed.x += sin(uTime * 2.6 + ph - position.y * 5.0 + position.z * 9.0) * 0.06 * d;
          transformed.z += cos(uTime * 2.1 + ph - position.y * 4.0 + position.x * 9.0) * 0.05 * d; }`);
    };
    m.customProgramCacheKey = () => 'jellyTent';
    return m;
  });
  return { bell, tent };
}
export class Jellyfish extends Creature {
  constructor(color = 0x7fd8ff) {
    super('jellyfish'); this.color = color; const { bell, tent } = jellyMaterials(color);
    this.body = pivot(this.group, 0, 0, 0, 'body');
    const b = new Seg(); const light = hexMix(color, 0xffffff, 0.55);
    b.add(new THREE.SphereGeometry(0.25, 20, 10, 0, TAU, 0, Math.PI * 0.55), color, { s: [1, 0.85, 1], paint: (x, y, z) => (Math.sin(Math.atan2(z, x) * 8) > 0.6 ? light : color) });
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; b.add(SPH(0.035, 6, 4), light, { p: [Math.cos(a) * 0.235, -0.03, Math.sin(a) * 0.235], s: [1, 0.7, 1] }); }
    this.bell = b.mesh(bell, false); this.body.add(this.bell);
    // glowing core + cute face on the bell
    const f = new Seg(); f.add(SPH(0.11, 12, 8), 0xffffff, { p: [0, 0.03, 0], s: [1, 0.75, 1] });
    this.core = f.mesh(M.glow(hexMix(color, 0xffffff, 0.35), 1.6), false); this.body.add(this.core);
    const fc = new Seg();
    for (const sd of [-1, 1]) { fc.add(SPH(0.024, 8, 6), 0x14203a, { p: [sd * 0.065, 0.075, 0.222], s: [1, 1.25, 0.5] }); fc.add(SPH(0.009, 5, 4), 0xffffff, { p: [sd * 0.065 + 0.008, 0.087, 0.232] }); fc.add(SPH(0.018, 6, 5), 0xff7ab0, { p: [sd * 0.115, 0.04, 0.205], r: [0, sd * 0.5, 0], s: [1, 0.6, 0.4] }); }
    smile(fc, [0, 0.05, 0.232], [0, 0.2, 1], 0.026, 0.006, 0x14203a, 2.2);
    this.face = fc.mesh(M.gloss(), false); this.body.add(this.face); this.face.renderOrder = 2;
    // tentacles: oral arms (ruffled) + thin trailing threads, shader-waved
    const t = new Seg();
    for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + 0.4; const pts = []; for (let j = 0; j <= 8; j++) { const u = j / 8; pts.push(new THREE.Vector3(Math.cos(a) * 0.05 + Math.sin(u * 9 + i) * 0.03, -0.02 - u * 0.5, Math.sin(a) * 0.05 + Math.cos(u * 9 + i) * 0.03)); } t.add(tube(pts, 0.02, 16, 5), 0xffffff); }
    for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; const pts = []; for (let j = 0; j <= 6; j++) { const u = j / 6; pts.push(new THREE.Vector3(Math.cos(a) * 0.2 * (1 - u * 0.3), -0.05 - u * (0.6 + (i % 3) * 0.15), Math.sin(a) * 0.2 * (1 - u * 0.3))); } t.add(tube(pts, 0.006, 10, 3), 0xffffff); }
    this.tents = new THREE.Mesh(t.geometry(), tent); this.body.add(this.tents);
    this.ph = Math.random() * TAU;
  }
  update(dt) {
    this._tick(dt); const t = this.t + this.ph;
    const p = (t * 0.9) % 1; const squeeze = Math.sin(Math.min(p / 0.35, 1) * Math.PI); // quick contraction then slow relax
    this.bell.scale.set(1 - squeeze * 0.18, 1 + squeeze * 0.16, 1 - squeeze * 0.18);
    this.core.scale.copy(this.bell.scale); this.face.scale.copy(this.bell.scale);
    this.tents.scale.set(1 - squeeze * 0.12, 1 - squeeze * 0.05, 1 - squeeze * 0.12);
    this.body.position.y = Math.sin(t * 0.9 * TAU / 1 * 0.16) * 0.25 + squeeze * 0.04;
    this.body.rotation.z = Math.sin(t * 0.4) * 0.12; this.body.rotation.x = Math.cos(t * 0.33) * 0.1;
    this.bell.material.emissiveIntensity = 1.1 + squeeze * 0.5;
  }
}

// ================================================================ 14. BUTTERFLIES
// Fluttering butterflies around the origin (flower island). 2 InstancedMeshes (wings + bodies).
function butterflyWingTexture() {
  return mat('anim:bflyTex', () => {
    const { canvas, ctx } = makeCanvas(128); ctx.clearRect(0, 0, 128, 128);
    const lobe = (cx, cy, rx, ry, rot, fill) => { ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot); ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, TAU); ctx.fillStyle = fill; ctx.fill(); ctx.restore(); };
    // wing occupies x 0..128 (root at x=0), forewing top, hindwing bottom
    lobe(62, 46, 60, 40, -0.35, '#1a1a1a'); lobe(50, 92, 42, 32, 0.4, '#1a1a1a');
    lobe(60, 47, 52, 33, -0.35, '#ffffff'); lobe(49, 91, 35, 26, 0.4, '#f2f2f2');
    for (const [x, y, r] of [[100, 30, 6], [108, 46, 5], [88, 22, 4], [70, 100, 6]]) { ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(x, y, r + 3, 0, TAU); ctx.fill(); ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); }
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 2; for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(4, 64); ctx.lineTo(120, 10 + i * 14); ctx.stroke(); }
    const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; return t;
  });
}
export class Butterflies {
  constructor(count = 10, area = 8) {
    this.group = new THREE.Group(); this.group.name = 'butterflies'; this.count = count; this.area = area; this.t = Math.random() * 20;
    const wg = new THREE.PlaneGeometry(0.11, 0.11); wg.rotateX(Math.PI / 2); wg.translate(0.055, 0, 0); // root at x=0, lying flat, forewing toward +Z
    const wm = mat('anim:bflyWing', () => new THREE.MeshStandardMaterial({ map: butterflyWingTexture(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.6 }));
    this.wings = new THREE.InstancedMesh(wg, wm, count * 2); this.wings.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.wings.frustumCulled = false;
    const bs = new Seg(); bs.add(CAP(0.008, 0.05, 3, 6), 0x2a1a10, { r: [Math.PI / 2, 0, 0] }); bs.add(SPH(0.01, 6, 5), 0x2a1a10, { p: [0, 0.002, 0.035] });
    for (const sd of [-1, 1]) bs.add(CYL(0.0015, 0.0015, 0.04, 3), 0x2a1a10, { p: [sd * 0.008, 0.015, 0.05], r: [0.8, 0, sd * 0.4] });
    this.bodies = new THREE.InstancedMesh(bs.geometry(), M.body(), count); this.bodies.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.bodies.frustumCulled = false;
    this.group.add(this.wings, this.bodies);
    const pal = [0xff7ab8, 0xffb43a, 0x7ad0ff, 0xb48cff, 0xfff05a, 0x6aff9a, 0xff5a5a, 0xffffff];
    const r = rng(31 + count); const c = new THREE.Color();
    this.b = [];
    for (let i = 0; i < count; i++) {
      c.set(pal[i % pal.length]); this.wings.setColorAt(i * 2, c); this.wings.setColorAt(i * 2 + 1, c);
      this.b.push({ f: [r.range(0.15, 0.3), r.range(0.11, 0.25), r.range(0.2, 0.4)], p: [r() * TAU, r() * TAU, r() * TAU], rad: r.range(0.35, 1) * area, h: r.range(0.4, 1.8), fl: r.range(14, 20), glide: r() * TAU, s: r.range(0.85, 1.25), prev: new THREE.Vector3(), yaw: 0 });
    }
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(); this._p = new THREE.Vector3(); this._w = new THREE.Matrix4();
    this.update(0.016);
  }
  update(dt) {
    this.t += dt; const t = this.t;
    for (let i = 0; i < this.count; i++) {
      const B = this.b[i], P = this._p;
      P.set(Math.sin(t * B.f[0] + B.p[0]) * B.rad + Math.sin(t * B.f[2] * 2.3 + B.p[2]) * 0.6, B.h + Math.sin(t * B.f[1] * 3 + B.p[1]) * 0.35 + Math.sin(t * 7 + i) * 0.04, Math.cos(t * B.f[1] + B.p[1]) * B.rad * 0.8 + Math.cos(t * B.f[2] * 1.7 + B.p[0]) * 0.6);
      const dx = P.x - B.prev.x, dz = P.z - B.prev.z; if (dx * dx + dz * dz > 1e-8) B.yaw = Math.atan2(dx, dz); B.prev.copy(P);
      const glide = Math.sin(t * 0.7 + B.glide) > 0.7;
      const flap = glide ? 0.35 + Math.sin(t * 3) * 0.1 : 0.15 + (Math.sin(t * B.fl + i) * 0.5 + 0.5) * 1.25;
      this._q.setFromEuler(_e.set(-0.25, B.yaw, Math.sin(t * 2 + i) * 0.15, 'YXZ'));
      this._m.compose(P, this._q, this._s.setScalar(B.s)); this.bodies.setMatrixAt(i, this._m);
      for (const sd of [1, -1]) {
        // left wing = plane rotated up by flap around the body axis; right wing = same rotated by PI around z (mirror without flipping winding)
        this._w.makeRotationZ(sd > 0 ? flap : Math.PI - flap); this._w.premultiply(this._m);
        this.wings.setMatrixAt(i * 2 + (sd > 0 ? 0 : 1), this._w);
      }
    }
    this.wings.instanceMatrix.needsUpdate = true; this.bodies.instanceMatrix.needsUpdate = true;
  }
  setLOD() {}
}

// ================================================================ 15. FRIENDLY SKELETON
// Cute cartoon skeleton (~1.3 m) for "cute skeleton island": big round skull, glowing friendly eyes, wobbly jaw.
// Skeleton({ hat=false, eyes=0x6fffd8 }). States: idle | dance | laugh | wave. Origin at the feet.
export class Skeleton extends Creature {
  constructor({ hat = false, eyes = 0x6fffd8 } = {}) { super('skeleton'); this.hat = hat; this.eyeColor = eyes; this.chatter = 0; this.nextChat = 1; this._build(); }
  _build() {
    const bone = 0xf6eedb, boneD = 0xdccfb2, dark = 0x2c2236;
    const bn = (seg, a, b, r) => { // cartoon bone with knobby ends
      bonePiece(seg, a, b, r, bone);
    };
    const J = (name, parent, x, y, z) => (this[name] = pivot(parent, x, y, z, name));
    J('hips', this.group, 0, 0.56, 0);
    const pv = new Seg();
    pv.add(TOR(0.085, 0.035, 6, 16), bone, { p: [0, 0.0, 0], r: [Math.PI / 2 - 0.2, 0, 0], s: [1.2, 1, 1] });
    pv.add(SPH(0.05, 10, 8), boneD, { p: [0, -0.02, -0.03] });
    this.hips.add(pv.mesh());
    J('spine', this.hips, 0, 0.04, 0);
    const sp = new Seg();
    for (let i = 0; i < 5; i++) sp.add(SPH(0.028, 8, 6), i % 2 ? boneD : bone, { p: [0, 0.02 + i * 0.045, -0.02], s: [1.2, 0.8, 1] });
    for (let i = 0; i < 4; i++) { const r = 0.125 - Math.abs(i - 1.2) * 0.012; sp.add(TOR(r, 0.017, 5, 18, TAU * 0.8), bone, { p: [0, 0.18 + i * 0.05, 0.0], r: [Math.PI / 2, 0, Math.PI / 2 + TAU * 0.1], s: [1, 0.85, 1] }); }
    sp.add(CAP(0.02, 0.15, 3, 6), bone, { p: [0, 0.255, 0.105] });
    sp.add(CAP(0.022, 0.26, 3, 6), bone, { p: [0, 0.37, -0.01], r: [0, 0, Math.PI / 2] }); // collarbones
    // red bow tie
    sp.add(SPH(0.022, 8, 6), 0xd8323a, { p: [0, 0.395, 0.07] });
    for (const sd of [-1, 1]) sp.add(CONE(0.04, 0.07, 6), 0xd8323a, { p: [sd * 0.04, 0.395, 0.065], r: [0, 0, sd * Math.PI / 2], s: [1, 1, 0.6], paint: (x, y) => (Math.abs(y) > 0.02 ? 0xe84a50 : 0xb82a30) });
    this.spine.add(sp.mesh());
    // skull
    J('neck', this.spine, 0, 0.4, -0.01);
    const hd = new Seg(); const HY = 0.2;
    hd.add(SPH(0.02, 6, 5), boneD, { p: [0, 0.03, 0] }); hd.add(SPH(0.02, 6, 5), bone, { p: [0, 0.065, 0] });
    hd.add(SPH(0.2, 22, 18), bone, { p: [0, HY, 0], s: [1.06, 1, 0.98], paint: (x, y, z) => (y < -0.1 && z < 0 ? boneD : bone) });
    hd.add(SPH(0.13, 16, 10), bone, { p: [0, HY - 0.11, 0.05], s: [1.05, 0.7, 1] }); // cheek/upper jaw area
    for (const sd of [-1, 1]) {
      hd.add(SPH(0.068, 14, 10), dark, { p: [sd * 0.075, HY + 0.01, 0.155], s: [1, 1.15, 0.6] }); // eye sockets
      hd.add(SPH(0.03, 8, 6), 0xffa0b0, { p: [sd * 0.13, HY - 0.07, 0.13], s: [1, 0.6, 0.4] }); // blush
    }
    hd.add(CONE(0.026, 0.035, 3), dark, { p: [0, HY - 0.06, 0.19], r: [Math.PI / 2 + Math.PI, 0, 0], s: [1, 1, 0.5] });
    for (const sd of [-1, 1]) hd.add(SPH(0.012, 6, 5), dark, { p: [sd * 0.011, HY - 0.047, 0.19] });
    for (let i = -3; i <= 3; i++) hd.add(BOX(0.024, 0.03, 0.02), 0xffffff, { p: [i * 0.026, HY - 0.135, 0.152 - Math.abs(i) * 0.008], r: [0, i * 0.12, 0] });
    if (this.hat) {
      const hm = new THREE.Matrix4().compose(new THREE.Vector3(0.06, HY + 0.17, -0.01), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.15, 0, -0.35)), new THREE.Vector3(1, 1, 1));
      hd.add(CONE(0.09, 0.24, 16, 6), 0xff5aa0, { m: hm, p: [0, 0.12, 0], paint: (x, y) => (Math.floor((y + 0.12) / 0.05) % 2 ? 0xffe14a : 0xff5aa0) });
      hd.add(SPH(0.032, 8, 6), 0x5ad0ff, { m: hm, p: [0, 0.25, 0] });
      for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; hd.add(SPH(0.012, 5, 4), i % 2 ? 0x5ad0ff : 0x7aff7a, { m: hm, p: [Math.cos(a) * 0.088, 0.005, Math.sin(a) * 0.088] }); }
    }
    this.head = hd.mesh(); this.neck.add(this.head);
    // glowing friendly eyes (squash to blink)
    const ey = new Seg();
    for (const sd of [-1, 1]) { ey.add(SPH(0.036, 12, 10), this.eyeColor, { p: [sd * 0.075, 0, 0.18], s: [1, 1.2, 0.6] }); ey.add(SPH(0.011, 6, 5), 0xffffff, { p: [sd * 0.075 + 0.012, 0.018, 0.2] }); }
    this.eyes = ey.mesh(M.glow(this.eyeColor, 1).clone(), false); this.eyes.position.y = HY + 0.005; this.neck.add(this.eyes);
    // wobbly jaw
    this.jaw = pivot(this.neck, 0, HY - 0.12, 0.02, 'jaw');
    const jw = new Seg();
    jw.add(new THREE.SphereGeometry(0.12, 18, 8, 0, TAU, Math.PI * 0.5, Math.PI * 0.5), bone, { p: [0, 0.0, 0.03], s: [1.0, 0.55, 1.05] });
    for (let i = -3; i <= 3; i++) jw.add(BOX(0.022, 0.026, 0.02), 0xffffff, { p: [i * 0.025, 0.005, 0.145 - Math.abs(i) * 0.009], r: [0, i * 0.12, 0] });
    jw.add(SPH(0.045, 10, 6), 0xff8a9a, { p: [0, -0.02, 0.08], s: [1.2, 0.4, 1] });
    this.jaw.add(jw.mesh());
    // arms
    for (const sd of [1, -1]) {
      const n = sd > 0 ? 'L' : 'R';
      const sh = J('sh' + n, this.spine, sd * 0.15, 0.37, -0.01);
      const ua = new Seg(); bn(ua, [0, -0.01, 0], [0, -0.2, 0], 0.016); sh.add(ua.mesh());
      const el = J('el' + n, sh, 0, -0.21, 0);
      const fa = new Seg(); bn(fa, [0, -0.01, 0], [0, -0.18, 0], 0.014);
      fa.add(SPH(0.035, 10, 8), bone, { p: [0, -0.21, 0.005], s: [1, 0.8, 0.6] });
      for (let i = -1; i <= 1; i++) fa.add(CAP(0.009, 0.045, 2, 5), bone, { p: [i * 0.018, -0.255, 0.008], r: [0, 0, i * 0.2] });
      fa.add(CAP(0.009, 0.035, 2, 5), bone, { p: [-sd * 0.035, -0.215, 0.01], r: [0, 0, -sd * 0.9] });
      el.add(fa.mesh());
    }
    // legs
    for (const sd of [1, -1]) {
      const n = sd > 0 ? 'L' : 'R';
      const hp = J('hip' + n, this.hips, sd * 0.07, -0.02, 0);
      const th = new Seg(); bn(th, [0, -0.01, 0], [0, -0.24, 0], 0.02); hp.add(th.mesh());
      const kn = J('knee' + n, hp, 0, -0.255, 0);
      const sg = new Seg(); bn(sg, [0, -0.01, 0], [0, -0.23, 0], 0.017);
      sg.add(SPH(1, 10, 8), bone, { p: [0, -0.262, 0.04], s: [0.045, 0.025, 0.08] });
      for (let i = -1; i <= 1; i++) sg.add(SPH(0.012, 6, 5), bone, { p: [i * 0.02, -0.268, 0.115] });
      kn.add(sg.mesh());
    }
    this.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  }
  update(dt) {
    this._tick(dt); const t = this.t, st = this.state; const k = kOf(10, dt);
    const T = { hy: 0.56, hz: 0, spX: 0, spY: 0, spZ: 0, nX: 0, nY: 0, nZ: 0, shLX: 0.05, shLY: 0, shLZ: 0.15, shRX: 0.05, shRY: 0, shRZ: 0.15, elL: -0.2, elR: -0.2, hipLX: 0, hipRX: 0, knL: 0.03, knR: 0.03, jaw: 0.05 };
    if (st === 'dance') {
      const p = t * 7; const hop = Math.max(0, Math.sin(p)) * 0.05;
      T.hy = 0.56 + hop - 0.02; T.hz = Math.sin(p * 0.5) * 0.18; T.spZ = -Math.sin(p * 0.5) * 0.2; T.nZ = Math.sin(p * 0.5) * 0.3; T.nX = Math.sin(p) * 0.1;
      T.shLZ = 2.4 + Math.sin(p) * 0.4; T.shRZ = 2.4 - Math.sin(p) * 0.4; T.elL = -0.6 + Math.sin(p) * 0.5; T.elR = -0.6 - Math.sin(p) * 0.5;
      T.hipLX = Math.sin(p) > 0 ? -0.8 : 0; T.knL = Math.sin(p) > 0 ? 1.4 : 0.05; T.hipRX = Math.sin(p) <= 0 ? -0.8 : 0; T.knR = Math.sin(p) <= 0 ? 1.4 : 0.05;
      T.jaw = Math.abs(Math.sin(p)) * 0.35;
    } else if (st === 'laugh') {
      const sh = Math.sin(t * 24);
      T.nX = -0.4 + sh * 0.05; T.spX = -0.12 + sh * 0.04; T.shLX = T.shRX = -0.2; T.shLY = -0.9; T.shRY = 0.9; T.shLZ = T.shRZ = 0.3; T.elL = T.elR = -1.9 + sh * 0.1; T.jaw = 0.35 + Math.abs(Math.sin(t * 16)) * 0.35; T.hy = 0.56 + Math.abs(sh) * 0.006;
    } else if (st === 'wave') {
      T.shRZ = 2.6; T.shRX = -0.2; T.elR = -0.5 + Math.sin(t * 9) * 0.45; T.nZ = 0.2; T.nY = 0.1; T.jaw = 0.15 + Math.max(0, Math.sin(t * 3)) * 0.1; T.spZ = -0.05;
    } else {
      T.spX = Math.sin(t * 1.3) * 0.03; T.nZ = Math.sin(t * 0.7) * 0.15; T.nY = Math.sin(t * 0.37) * 0.3; T.hz = Math.sin(t * 1.3) * 0.03;
      this.nextChat -= dt; if (this.nextChat < 0) { this.chatter = 0.8; this.nextChat = 2 + Math.random() * 4; }
      if (this.chatter > 0) { this.chatter -= dt; T.jaw = 0.05 + Math.abs(Math.sin(t * 22)) * 0.18; }
    }
    const P = this.pose || (this.pose = { ...T });
    const kk = st === 'laugh' || st === 'dance' ? kOf(22, dt) : k;
    for (const key in T) P[key] += (T[key] - P[key]) * kk;
    this.hips.position.y = P.hy; this.hips.rotation.z = P.hz;
    this.spine.rotation.set(P.spX, P.spY, P.spZ); this.neck.rotation.set(P.nX, P.nY, P.nZ);
    this.shL.rotation.set(P.shLX, P.shLY, P.shLZ); this.shR.rotation.set(P.shRX, P.shRY, -P.shRZ); this.elL.rotation.x = P.elL; this.elR.rotation.x = P.elR;
    this.hipL.rotation.x = P.hipLX; this.hipR.rotation.x = P.hipRX; this.kneeL.rotation.x = P.knL; this.kneeR.rotation.x = P.knR;
    this.jaw.rotation.x = P.jaw;
    const bl = this.blinker.update(dt); this.eyes.scale.y = 1 - bl * 0.9;
    this.eyes.material.emissiveIntensity = 0.9 + Math.sin(t * 2.5) * 0.15;
  }
}
function bonePiece(seg, a, b, r, color) {
  bone(seg, a, b, r, r, color, { joints: false });
  for (const p of [a, b]) for (const sd of [-1, 1]) seg.add(SPH(r * 1.35, 8, 6), color, { p: [p[0] + sd * r * 0.9, p[1], p[2]] });
}

// ================================================================ CHICKEN (port town)
// ~0.42 m. States: idle (looks around, pecks now and then) | walk | peck.
export class Chicken extends Creature {
  constructor({ color = 0xfdf8ee } = {}) { super('chicken'); this.color = color; this.ph = 0; this.look = 0; this.nextLook = 1; this.peckT = 0; this.nextPeck = 2; this._build(); }
  _build() {
    const c = this.color, d = shadeHex(c, 0.86), red = 0xe8343a, yel = 0xf7b52a, org = 0xf08a2a;
    this.body = pivot(this.group, 0, 0.2, 0, 'body');
    const b = new Seg();
    b.add(SPH(1, 16, 12), c, { s: [0.11, 0.1, 0.14], r: [-0.15, 0, 0] });
    b.add(SPH(0.075, 12, 8), c, { p: [0, 0.03, 0.08] });
    for (let i = 0; i < 4; i++) b.add(SPH(1, 8, 6), i % 2 ? c : d, { p: [(i - 1.5) * 0.025, 0.08 + (i % 2) * 0.02, -0.12], r: [-0.9 + (i % 2) * 0.2, 0, (i - 1.5) * 0.3], s: [0.02, 0.07, 0.014] });
    this.body.add(b.mesh());
    this.wings = [];
    for (const sd of [-1, 1]) { const wp = pivot(this.body, sd * 0.1, 0.04, 0.01, 'wing'); const w = new Seg(); w.add(SPH(1, 10, 8), d, { p: [sd * 0.01, -0.02, -0.03], r: [0.2, 0, 0], s: [0.025, 0.06, 0.09] }); wp.add(w.mesh()); this.wings.push({ sd, wp }); }
    this.neck = pivot(this.body, 0, 0.07, 0.09, 'neck');
    const h = new Seg(), e = new Seg();
    h.add(SPH(0.058, 14, 10), c, { p: [0, 0.08, 0.02] });
    for (let i = 0; i < 3; i++) h.add(SPH(0.02, 8, 6), red, { p: [0, 0.135 + (i === 1 ? 0.01 : 0), -0.01 + i * 0.022] });
    h.add(CONE(0.018, 0.04, 8), yel, { p: [0, 0.075, 0.085], r: [Math.PI / 2, 0, 0] });
    h.add(SPH(1, 8, 6), red, { p: [0, 0.045, 0.07], s: [0.012, 0.022, 0.01] });
    for (const sd of [-1, 1]) { eye(e, [sd * 0.035, 0.095, 0.055], [sd * 0.55, 0.1, 0.8], 0.016, { iris: 0xd8902a, irisK: 0.75, pupilK: 0.55 }); h.add(SPH(0.01, 6, 5), 0xff9aa8, { p: [sd * 0.045, 0.07, 0.05], s: [1, 0.6, 0.5] }); }
    this.neck.add(h.mesh()); this.neck.add(e.mesh(M.gloss()));
    this.legs = [];
    for (const sd of [-1, 1]) {
      const lp = pivot(this.body, sd * 0.04, -0.07, 0.0, 'leg'); const l = new Seg();
      l.add(CYL(0.008, 0.008, 0.13, 5), org, { p: [0, -0.065, 0] });
      for (const a of [-0.5, 0, 0.5]) l.add(CAP(0.006, 0.035, 2, 4), org, { p: [Math.sin(a) * 0.02, -0.128, Math.cos(a) * 0.02], r: [Math.PI / 2, a, 0] });
      l.add(CAP(0.006, 0.02, 2, 4), org, { p: [0, -0.128, -0.015], r: [Math.PI / 2, 0, 0] });
      lp.add(l.mesh()); this.legs.push({ sd, lp });
    }
    this.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  }
  update(dt) {
    this._tick(dt); const t = this.t, st = this.state; const k = kOf(14, dt);
    this.nextLook -= dt; if (this.nextLook < 0) { this.nextLook = 0.4 + Math.random() * 1.5; this.look = (Math.random() - 0.5) * 1.4; }
    let nx = 0, ny = this.look, nz = 0, by = 0.2, bx = 0, legs = [0, 0], wing = 0, nzPos = 0.09;
    this.nextPeck -= dt; if ((st === 'idle' && this.nextPeck < 0) || st === 'peck') { if (this.peckT <= 0) { this.peckT = 0.6; this.nextPeck = 2 + Math.random() * 3; } }
    if (st === 'walk') { this.ph += dt * 9; const p = this.ph; legs = [Math.sin(p) * 0.6, -Math.sin(p) * 0.6]; by = 0.2 + Math.abs(Math.cos(p)) * 0.012; nzPos = 0.09 + Math.sin(p * 2) * 0.02; ny = 0; bx = 0.1; }
    if (this.peckT > 0) { this.peckT -= dt; const u = Math.min(1, 1 - this.peckT / 0.6); const dn = Math.sqrt(Math.max(0, Math.sin(u * Math.PI))); nx = 1.2 * dn + Math.sin(u * Math.PI * 6) * 0.2 * dn; bx = 0.45 * dn; ny = 0; }
    if (st === 'idle' && Math.sin(t * 0.7) > 0.97) wing = Math.abs(Math.sin(t * 25)) * 0.6;
    this.body.position.y += (by - this.body.position.y) * k; this.body.rotation.x += (bx - this.body.rotation.x) * k;
    rotTo(this.neck, nx, ny, nz, kOf(this.peckT > 0 ? 30 : 16, dt)); this.neck.position.z = nzPos;
    this.legs.forEach((L, i) => { L.lp.rotation.x += (legs[i] - bx - L.lp.rotation.x) * k; });
    this.wings.forEach((W) => { W.wp.rotation.z = W.sd * wing; });
  }
}

// ================================================================ GOAT (port town)
// ~0.75 m to the head. States: idle (chews, looks around) | walk | eat (head down, grazing and chewing). Red collar with bell.
export class Goat extends Creature {
  constructor({ color = 0xf1ece0, patch = 0xb07a48 } = {}) { super('goat'); this.color = color; this.patch = patch; this.ph = 0; this.look = 0; this.nextLook = 1; this._build(); }
  _build() {
    const c = this.color, p = this.patch, horn = 0x9a9488, hoof = 0x3a3028, pink = 0xffb0b0;
    this.body = pivot(this.group, 0, 0.4, 0, 'body');
    const b = new Seg();
    const spot = (X, Y, Z) => Math.hypot(X - 0.12, Y - 0.1, Z - 0.02) < 0.13 || Math.hypot(X + 0.13, Y - 0.06, Z + 0.17) < 0.12 || Math.hypot(X, Y - 0.2, Z + 0.1) < 0.09;
    b.add(CAP(0.19, 0.2, 8, 16), c, { r: [Math.PI / 2, 0, 0], paint: (x, y, z) => (spot(x, -z, y) ? p : c), shade: (x, y, z) => 0.9 + 0.1 * Math.min(1, Math.max(0, 0.5 - z * 4)) });
    b.add(SPH(1, 10, 8), c, { p: [0, 0.12, -0.27], r: [-0.8, 0, 0], s: [0.035, 0.07, 0.03] }); // perky tail
    b.add(SPH(0.06, 10, 6), 0xffd0c8, { p: [0, -0.15, -0.05], s: [1, 0.5, 1.3] }); // tummy
    this.body.add(b.mesh());
    this.neck = pivot(this.body, 0, 0.1, 0.25, 'neck');
    const h = new Seg(), e = new Seg();
    h.add(CAP(0.075, 0.1, 4, 10), c, { p: [0, 0.1, 0.04], r: [0.5, 0, 0] });
    h.add(TOR(0.08, 0.016, 6, 16), 0xd8323a, { p: [0, 0.07, 0.03], r: [Math.PI / 2 + 0.5, 0, 0] });
    h.add(SPH(0.026, 10, 8), 0xf2c230, { p: [0, 0.02, 0.1] }); h.add(SPH(0.008, 5, 4), 0x5a4020, { p: [0, 0.0, 0.11] });
    h.add(SPH(0.11, 18, 14), c, { p: [0, 0.22, 0.08], s: [0.9, 0.9, 1] });
    h.add(SPH(0.07, 12, 10), c, { p: [0, 0.18, 0.18], s: [0.85, 0.8, 1.1] });
    h.add(SPH(0.012, 6, 5), 0x4a3a3a, { p: [-0.02, 0.19, 0.255] }); h.add(SPH(0.012, 6, 5), 0x4a3a3a, { p: [0.02, 0.19, 0.255] });
    h.add(CONE(0.03, 0.09, 6), c, { p: [0, 0.08, 0.18], r: [Math.PI, 0, 0] }); // beard
    for (const sd of [-1, 1]) {
      const hp = []; for (let i = 0; i <= 8; i++) { const u = i / 8; hp.push(new THREE.Vector3(sd * (0.04 + u * 0.03), 0.3 + Math.sin(u * 2.2) * 0.08, 0.06 - u * 0.12)); }
      h.add(tube(hp, 0.017, 10, 6), horn, { paint: (x, y, z) => (Math.sin(z * 120) > 0.5 ? shadeHex(horn, 0.85) : horn) });
      h.add(SPH(1, 10, 6), c, { p: [sd * 0.11, 0.24, 0.04], r: [0, 0, sd * 1.1], s: [0.022, 0.065, 0.035], paint: (x, y, z) => (z > 0.2 ? pink : c) });
      eye(e, [sd * 0.062, 0.255, 0.142], [sd * 0.55, 0.1, 0.8], 0.031, { iris: 0xd8a03a, irisK: 0.8, pupilK: 0.5 });
      h.add(SPH(0.018, 6, 5), 0xffa0a8, { p: [sd * 0.065, 0.19, 0.16], s: [1, 0.6, 0.5] });
    }
    smile(h, [0, 0.16, 0.235], [0, -0.2, 1], 0.025, 0.004, 0x4a3030, 2.0);
    this.neck.add(h.mesh()); this.neck.add(e.mesh(M.gloss()));
    this.jaw = pivot(this.neck, 0, 0.15, 0.17, 'jaw'); const j = new Seg(); j.add(SPH(0.045, 10, 6), c, { p: [0, -0.005, 0.03], s: [0.9, 0.45, 1.1] }); this.jaw.add(j.mesh());
    this.legs = [];
    for (const [sd, fr] of [[1, 1], [-1, 1], [1, 0], [-1, 0]]) {
      const lp = pivot(this.body, sd * 0.1, -0.07, fr ? 0.16 : -0.16, 'leg'); const l = new Seg();
      bone(l, [0, 0, 0], [0, -0.28, 0], 0.05, 0.036, c);
      l.add(CYL(0.037, 0.042, 0.05, 10), hoof, { p: [0, -0.305, 0] });
      lp.add(l.mesh()); this.legs.push({ sd, fr, lp });
    }
    this.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  }
  update(dt) {
    this._tick(dt); const t = this.t, st = this.state; const k = kOf(8, dt);
    this.nextLook -= dt; if (this.nextLook < 0) { this.nextLook = 1 + Math.random() * 3; this.look = (Math.random() - 0.5) * 1.0; }
    let nx = 0, ny = this.look, legs = [0, 0, 0, 0], chew = Math.max(0, Math.sin(t * 7)) * 0.25, by = 0.4;
    if (st === 'walk') { this.ph += dt * 6.5; const p = this.ph; legs = [Math.sin(p) * 0.45, Math.sin(p + Math.PI) * 0.45, Math.sin(p + Math.PI) * 0.45, Math.sin(p) * 0.45]; ny = 0; nx = Math.sin(p * 2) * 0.05; by = 0.4 + Math.abs(Math.cos(p)) * 0.012; chew = 0; }
    else if (st === 'eat') { nx = 1.25 + Math.sin(t * 1.5) * 0.08; ny = Math.sin(t * 0.6) * 0.3; chew = Math.max(0, Math.sin(t * 9)) * 0.2; }
    rotTo(this.neck, nx, ny, Math.sin(t * 0.8) * 0.06, k);
    this.body.position.y = by;
    this.jaw.rotation.x = chew;
    this.legs.forEach((L, i) => { L.lp.rotation.x += (legs[i] - L.lp.rotation.x) * kOf(14, dt); });
  }
}
