// Bodies that exist only as code: the flying saucer, the sandworm and the animals of gfx/critter.js.
import * as THREE from '../vendor/three.js';
import { glslHead, shared } from '../gfx/globals.js';
import { Pack } from '../gfx/critter.js';
import { clamp, damp, lerp, smooth, TAU } from '../core/util.js';

const V = THREE.Vector3, rnd = Math.random;
class Rig {
  constructor() { this.root = new THREE.Group(); this.root.rotation.order = 'YXZ'; this.piv = new THREE.Group(); this.root.add(this.piv); this.meshes = []; this.t = 0; }
  put(geo, mat, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; this.piv.add(m); this.meshes.push(m); return m; }
  one() { return false; }
  glow(c, k) { for (const m of this.meshes) { const q = m.material; if (!q.emissive) continue; q.e0 ??= [q.emissive.clone(), q.emissiveIntensity]; if (k > .002) { q.emissive.set(c); q.emissiveIntensity = k; } else { q.emissive.copy(q.e0[0]); q.emissiveIntensity = q.e0[1]; } } }
  tint(c) { for (const m of this.meshes) m.material.color?.lerp(new THREE.Color(c), .7); }
  fade(a) { for (const m of this.meshes) { m.material.transparent = a < .99; m.material.opacity = a; } }
  update() {} dispose() { for (const m of this.meshes) { m.geometry.dispose(); m.material.dispose(); } this.root.removeFromParent(); }
}

class Ufo extends Rig {
  constructor() {
    super(); const L = (p, n = 64) => new THREE.LatheGeometry(p.map(q => new THREE.Vector2(...q)), n), hull = new THREE.MeshStandardMaterial({ color: 0x9aa3a8, metalness: .95, roughness: .24, side: THREE.DoubleSide }), dark = new THREE.MeshStandardMaterial({ color: 0x23282b, metalness: .8, roughness: .45 });
    this.put(L([[.01, -.62], [1.2, -.62], [1.35, -.5], [2.6, -.34], [4.2, -.02], [4.34, .06], [4.2, .16], [2.9, .46], [1.75, .74], [1.6, .84]]), hull); this.put(L([[1.62, .82], [1.66, .92], [1.5, 1.02], [1.42, .98]]), dark); this.put(L([[.01, 1.92], [.5, 1.86], [1.0, 1.62], [1.34, 1.2], [1.44, .92]], 40), new THREE.MeshPhysicalMaterial({ color: 0x9fdce0, roughness: .06, metalness: 0, transparent: true, opacity: .42, emissive: 0x2fd0b8, emissiveIntensity: .5 })); this.put(L([[2.55, -.36], [2.72, -.44], [2.95, -.42], [3.05, -.27]]), dark);
    const pn = new THREE.InstancedMesh(new THREE.BoxGeometry(.03, .02, 1.5), dark, 28), M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(); for (let i = 0; i < 28; i++) { const a = i / 28 * TAU; e.set(.235, a, 0, 'YXZ'); pn.setMatrixAt(i, M.compose(new V(Math.sin(a) * 3.45, .32, Math.cos(a) * 3.45), q.setFromEuler(e), new V(1, 1, 1))); } this.piv.add(pn); this.pn = pn;
    this.lm = new THREE.InstancedMesh(new THREE.SphereGeometry(.13, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), 18); for (let i = 0; i < 18; i++) { const a = i / 18 * TAU; this.lm.setMatrixAt(i, M.makeTranslation(Math.sin(a) * 4.26, .06, Math.cos(a) * 4.26)); this.lm.setColorAt(i, new THREE.Color(1, 1, 1)); } this.piv.add(this.lm);
    // the pilot under the glass
    const skin = new THREE.MeshStandardMaterial({ color: 0x7e9a78, roughness: .5 }), eye = new THREE.MeshStandardMaterial({ color: 0x050607, roughness: .08 }); const hd = this.put(new THREE.SphereGeometry(.3, 18, 14), skin, 0, 1.38, 0); hd.scale.set(1, 1.18, .95); this.put(new THREE.CapsuleGeometry(.12, .3, 4, 8), skin, 0, .98, 0); for (const s of [-1, 1]) { const m = this.put(new THREE.SphereGeometry(.11, 12, 10), eye, s * .13, 1.36, .23); m.scale.set(.8, 1.25, .5); m.rotation.z = s * .5; }
    const g = new THREE.CylinderGeometry(1, 1, 1, 40, 1, true).translate(0, -.5, 0); this.bu = { ...shared, uK: { value: new THREE.Vector4(1, 3.6, 0, 0) } }; this.beam = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.bu, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'uniform vec4 uK; varying vec2 vU; varying vec3 vW, vN; void main(){ float k = -position.y; vec2 d = normalize(position.xz); vec3 p = vec3(d.x * mix(uK.x, uK.y, k), -k * uK.z, d.y * mix(uK.x, uK.y, k)); vU = vec2(atan(d.y, d.x), k); vec4 w = modelMatrix * vec4(p, 1.); vW = w.xyz; vN = normalize((modelMatrix * vec4(d.x, .1, d.y, 0.)).xyz); gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: glslHead() + 'uniform vec4 uK; varying vec2 vU; varying vec3 vW, vN; void main(){ vec3 V = normalize(cameraPosition - vW); float f = pow(abs(dot(normalize(vN), V)), 1.4); float r = .5 + .5 * sin(vU.y * uK.z * 2.2 + uTime * 9.); float s = .75 + .25 * sin(vU.x * 14. + uTime * 2.); float a = f * (.32 + .3 * r * r) * s * mix(1., .55, vU.y) * uK.w; gl_FragColor = vec4(vec3(.35, 1.7, 1.25) * a, 1.); }' })); this.beam.frustumCulled = false; this.beam.layers.set(2); this.beam.renderOrder = 12; this.root.add(this.beam); this.col = new THREE.Color();
  }
  update(c, dt) { this.t += dt; this.piv.rotation.y += dt * 1.1; for (let i = 0; i < 18; i++) { const k = Math.max(0, Math.sin(this.t * 6 - i / 18 * TAU * 3)); this.lm.setColorAt(i, this.col.setRGB(.6 + 7 * k, .3 + 2.6 * k * (i & 1), .25 + (i & 1 ? 0 : 5) * k)); } this.lm.instanceColor.needsUpdate = true; const b = this.bu.uK.value, h = Math.max(2, (c.beamH ?? 14) / c.size); b.z = h; b.w = damp(b.w, c.alive && c.beamOn ? 1 : 0, 5, dt); b.y = 3.4 / c.size * 1.0; this.beam.visible = b.w > .02; }
  dispose() { super.dispose(); this.beam.geometry.dispose(); this.beam.material.dispose(); this.pn.geometry.dispose(); this.lm.geometry.dispose(); this.lm.material.dispose(); }
}
// one animal that hunts, guards somebody or is somebody: walking, running, flying or swimming by its speed
class Beast extends Rig {
  constructor(d) { super(); this.q = new Pack(d.zoo, 1, { shadow: true }); this.piv.add(this.q.mesh); this.meshes.push(this.q.mesh); this.k = d.zs ?? 1; this.ph = rnd() * TAU; this.am = 0; this.hd = 0; this.fold = d.type === 'g' ? 1 : 0; this.c = [...(d.zc ?? [1, 1, 1])]; this.wag = rnd() * 9; }
  tint(c) { const q = new THREE.Color(c), m = this.q.mean; this.c = [q.r / m[0], q.g / m[1], q.b / m[2]].map(v => clamp(v, .03, 14)); }
  update(c, dt) {
    this.t += dt; const d = c.d, q = this.q, s = c.spd / (c.size || 1), dead = c.st === 'die', bird = q.bird, bite = c.at !== null; let hop = 0, roll = 0;
    if (d.type !== 'g') { const v = d.beat ?? 3; this.ph += dt * (bird || d.flit ? TAU * v * (dead ? .1 : 1) * (c.v.y > 1 ? 1.3 : 1) : 3 + s * 1.6 / Math.max(.4, this.k)); const gl = bird && !dead && c.v.y < .4 && Math.sin(this.t * 1.1 + this.wag) < (d.glide ?? 0) * 2 - 1; this.am = damp(this.am, gl ? .06 : bird ? .8 : d.flit ? 1 : clamp(.45 + s * .05, .45, .9), 7, dt); this.hd = 0; this.fo = bird ? damp(this.fo ?? 0, c.rest ? 1 : 0, 4, dt) : 0; if (this.fo > .3) this.am *= 1 - this.fo; }
    else { const run = d.sp, H = (q.H || .3) * this.k, A = dead ? 0 : s < .12 ? 0 : clamp(lerp(.30, .64, s / run), .26, .66), jig = c.act === 'dance'; this.am = damp(this.am, jig ? .3 : A, 8, dt); this.ph += jig ? dt * 9 : A ? Math.min(34, Math.PI * s / (2 * A * H)) * dt : 0; if (A > .5) hop = Math.abs(Math.sin(this.ph)) * clamp(s / run) * (d.hop ?? .08) * this.k; if (d.wad && s > .1) roll = d.wad * Math.sin(this.ph); const idle = !c.tg && s < .2 && !dead; this.hd = damp(this.hd, bite ? .5 : idle ? (Math.sin(this.t * .23 + this.wag) > .2 ? .85 + .06 * Math.sin(this.t * 5) : .05) : s > run * .6 ? .05 : .18, bite ? 12 : 2.5, dt); }
    if (this.ph > 600) this.ph -= TAU * 90; q.begin(); q.add(0, hop, 0, 0, 0, roll, this.k, this.ph, this.am, this.hd, d.type === 'g' && bird ? (s > d.sp * .6 ? .78 : 1) : this.fo ?? 0, this.c); q.end();
  }
  dispose() { this.q.dispose(); this.root.removeFromParent(); }
}
export const RIGS = { ufo: () => new Ufo(), beast: d => new Beast(d) };

// a worm as thick as a truck that breaks out of the ground, bends over and dives back in
let wormMat = null;
export class Worm {
  constructor(w, p, a, o = {}) {
    this.w = w; this.t = 0; this.p = p.clone(); this.a = a; this.S = 40; this.N = 20; const S = this.S, N = this.N, g = this.g = new THREE.BufferGeometry(), nv = (S + 1) * (N + 1), X = []; g.setAttribute('position', this.P = new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage)); const C = new Float32Array(nv * 3), U = new Float32Array(nv * 2), base = new THREE.Color(o.c ?? 0x8a6a4c), d = new THREE.Color();
    for (let i = 0; i <= S; i++) for (let j = 0; j <= N; j++) { const k = i * (N + 1) + j, t = i / S, rg = .5 + .5 * Math.sin(t * 62), up = Math.cos(j / N * TAU); d.copy(base).multiplyScalar(.45 + .55 * rg + .12 * up); if (t > .965) d.setRGB(.25, .03, .03); C.set([d.r, d.g, d.b], k * 3); U.set([j / N * 4, t * 14], k * 2); if (i < S && j < N) { const b = k + N + 1; X.push(k, k + 1, b, k + 1, b + 1, b); } }
    g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setIndex(X); wormMat ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .72, side: THREE.DoubleSide }); wormMat.defines = { ...wormMat.defines, NO_SURF: 1 }; this.m = new THREE.Mesh(g, wormMat); this.m.castShadow = this.m.receiveShadow = true; this.m.frustumCulled = false; w.group.add(this.m);
    this.teeth = new THREE.InstancedMesh(new THREE.ConeGeometry(.13, .95, 6), new THREE.MeshStandardMaterial({ color: 0xe4d8bd, roughness: .4 }), 36); this.teeth.frustumCulled = false; this.teeth.castShadow = true; w.group.add(this.teeth); this.R = o.r ?? 1.9; this.L = 19; this.H = 15; this.D = 21; this.dur = 3.3; this.M = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.r1 = new V(); this.pts = Array.from({ length: S + 1 }, () => new V());
  }
  // where the head is after u (0 out of the ground … 1 back in it)
  at(u, out) { const x = Math.sin(this.a), z = Math.cos(this.a), s = (u - .5) * this.D * .5, h = u < 0 || u > 1 ? -Math.max(-u, u - 1) * 30 : 0; return out.set(this.p.x + x * (s + this.D * .25), this.p.y + Math.sin(clamp(u) * Math.PI) * this.H + h - 1.5, this.p.z + z * (s + this.D * .25)); }
  update(dt) {
    this.t += dt; const S = this.S, N = this.N, P = this.P.array, hd = -.08 + this.t / this.dur * 1.75, T = new V(), A = new V(), B = new V(), side = new V(Math.cos(this.a), 0, -Math.sin(this.a)), ln = this.L / (this.D + this.H * 1.5); const Q = this.pts; for (let i = 0; i <= S; i++) this.at(hd - (1 - i / S) * ln, Q[i]);
    for (let i = 0; i <= S; i++) { const t = i / S; T.subVectors(Q[Math.min(S, i + 1)], Q[Math.max(0, i - 1)]).normalize(); A.copy(side); B.crossVectors(T, A).normalize(); const ring = 1 + .055 * Math.sin(t * 62), op = this.t % 1 < 2 ? 1 : 1, r = this.R * ring * (t < .5 ? lerp(.25, 1, Math.sqrt(t * 2)) : 1) * (t > .9 ? 1 + .35 * smooth(.9, .985, t) - (t > .985 ? .55 : 0) : 1) * op; for (let j = 0; j <= N; j++) { const a = j / N * TAU, c = Math.cos(a) * r, s = Math.sin(a) * r, k = (i * (N + 1) + j) * 3; P[k] = Q[i].x + A.x * s + B.x * c; P[k + 1] = Q[i].y + A.y * s + B.y * c; P[k + 2] = Q[i].z + A.z * s + B.z * c; } }
    this.P.needsUpdate = true; this.g.computeVertexNormals(); T.subVectors(Q[S], Q[S - 1]).normalize(); A.copy(side); B.crossVectors(T, A).normalize(); const sc = new V(1, 1, 1), up = new V(0, 1, 0), dir = new V(), bite = .5 + .5 * Math.sin(this.t * 9); for (let i = 0; i < 36; i++) { const row = i % 3, a = (Math.floor(i / 3) + row * .33) / 12 * TAU, r = this.R * (1.12 - row * .26); dir.set(0, 0, 0).addScaledVector(T, .75).addScaledVector(A, -Math.sin(a) * (.35 + .5 * bite)).addScaledVector(B, -Math.cos(a) * (.35 + .5 * bite)).normalize(); this.q.setFromUnitVectors(up, dir); const o = this.r1.copy(Q[S]).addScaledVector(A, Math.sin(a) * r).addScaledVector(B, Math.cos(a) * r).addScaledVector(T, -.1 - row * .5).addScaledVector(dir, .35); sc.setScalar(1.2 - row * .2); this.teeth.setMatrixAt(i, this.M.compose(o, this.q, sc)); } this.teeth.instanceMatrix.needsUpdate = true;
    const fx = this.w.fx; for (const u of [0, 1]) if (hd > u && hd - ln < u + .1 && rnd() < dt * 14) { this.at(u, A); A.y = this.w.height(A.x, A.z); fx.dust(A, 4.5, this.w.stepCol, 7, .45); } return this.t < this.dur + 1.2;
  }
  dispose() { this.m.removeFromParent(); this.teeth.removeFromParent(); this.g.dispose(); this.teeth.geometry.dispose(); this.teeth.material.dispose(); }
}
