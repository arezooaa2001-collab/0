// Vegetation and stones: scattering, level of detail, distant billboards baked from the real trees,
// wind, and the grass field that follows the camera.
import * as THREE from '../vendor/three.js';
import { G, S, shared, Q, extend } from './globals.js';
import { TERR_H } from './terrain.js';
import { tex, texMeta } from './textures.js';
import { makeTree, makePalm, makePine, makePlant, makeCactus, makeRock, SPECIES } from './trees.js';
import { RNG, TAU, lerp, clamp, makeNoise } from '../core/util.js';
import { LAYER } from './engine.js';
import { WIND_V } from './wind.js';
import { SMALL, SOLID, HARD, makeSmall, floraMat } from './flora.js';

const CELL = 24, PLANTS = new Set(['fern', 'broad', 'agave', 'shrub', 'reed', 'wheat', 'bush', 'bushAsh', 'bushPink', 'kelp', 'tuft']);
// leaves and trunks between the camera and the player dissolve, so nobody loses sight of themselves in a wood
const SEE = /* glsl */`
#ifdef USE_FOG
      { vec3 sb = vec3(uG[10].x, uG[10].y + .95, uG[10].z) - cameraPosition; float sl = length(sb); sb /= sl; vec3 sq = vFogW - cameraPosition; float st = dot(sq, sb); if (sl < 17. && st < sl - .8) { float sr = length(sq - sb * st); if (smoothstep(.34, .95, sr) < fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))))) discard; } }
#endif`;
const cardMat = (map, o = {}) => {
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: o.at ?? .42, side: THREE.DoubleSide, vertexColors: true, roughness: o.rough ?? .74, metalness: 0, alphaToCoverage: Q.level >= 2 }); m.defines = { ...(m.defines ?? {}), LEAF: (o.trans ?? 1).toFixed(2) }; if (o.nosurf) m.defines.NO_SURF = 1;
  return extend(m, 'card' + (o.leaf ?? 1) + (o.nosurf ? 'n' : ''), sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + WIND_V).replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      { vec3 wo = instanceMatrix[3].xyz; float s2 = dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz); transformed += windOff(wo, position.y, aE.x, aE.y, ${(o.leaf ?? 1).toFixed(1)}) * mat3(instanceMatrix) / s2; }
      #endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { vec2 ts = vec2(textureSize(map, 0)); vec2 a = dFdx(vMapUv * ts), b = dFdy(vMapUv * ts); float ld = .5 * log2(max(max(dot(a, a), dot(b, b)), 1.)); diffuseColor.a *= 1. + ld * .24; }` + SEE)
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  });
};
const barkMat = (map, nm, o = {}) => extend(new THREE.MeshStandardMaterial({ map, normalMap: nm, vertexColors: true, roughness: .92, ...o }), 'bark', sh => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + WIND_V).replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      { vec3 wo = instanceMatrix[3].xyz; float s2 = dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz); transformed += windOff(wo, position.y, aE.x, 0., 0.) * mat3(instanceMatrix) / s2; }
      #endif`); sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>' + SEE); });

const M4 = new THREE.Matrix4(), QQ = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), P = new THREE.Vector3(), SC = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), AX = new THREE.Vector3(), CC = new THREE.Color();

export class Veg {
  constructor(engine, terrain, base, seed) { this.e = engine; this.t = terrain; this.base = base; this.R = new RNG(seed); this.noise = makeNoise(seed + 5); this.kinds = []; this.group = new THREE.Group(); this.mats = new Map(); this.last = new THREE.Vector3(1e9, 0, 0); this.tm = 0; this.cols = new Map(); this.falling = []; }
  async card(name, o) { const k = name + JSON.stringify(o ?? {}); if (!this.mats.has(k)) this.mats.set(k, cardMat(await tex(`${this.base}t/${name}.webp`, { aniso: 4, size: Q.level === 0 ? 0 : 0 }), o)); return this.mats.get(k); }
  async bark(name) { if (!this.mats.has(name)) { const [a, n] = await Promise.all([tex(`${this.base}t/${name}_c.webp`, { repeat: true }), tex(`${this.base}t/${name}_n.webp`, { srgb: false, repeat: true })]); this.mats.set(name, barkMat(a, n)); } return this.mats.get(name); }
  im(geo, mat, cap, shadow, layer = 0) { const m = new THREE.InstancedMesh(geo, mat, cap); m.count = 0; m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = true; m.layers.set(layer); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(m); return m; }

  // rule: {k, v variants, sp spacing, p(x,z,h,slope,noise)→chance, s:[min,max], r radius, sink, tint, near, mid, far}
  async add(rule) {
    const { k } = rule, small = !!SMALL[k], nv = small ? Math.min(rule.v ?? 3, k === 'reef' ? 6 : Q.level < 2 ? 2 : 4) : rule.v ?? 3, plant = (small || PLANTS.has(k)) && !rule.at, rock = k === 'rock', R = this.R, T = this.t, list = []; const rad = rule.r ?? 440, sp = (rule.sp ?? 9) * [1.35, 1.12, 1, .92][Q.level]; const n = Math.ceil(rad / sp);
    if (!plant && rule.p) for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) { const x = (i + R.next() * .9 - .45) * sp, z = (j + R.next() * .9 - .45) * sp, q = R.next(), sR = R.next(), yw = R.next() * TAU, vv = R.int(0, nv - 1), d = Math.hypot(x, z); if (d > rad || d < (rule.r0 ?? 0)) continue; const h = T.heightAt(x, z), sl = T.slopeAt(x, z); if (q > rule.p(x, z, h, sl, this.noise)) continue; if (rule.avoid?.(x, z, rule)) continue; const s = lerp(rule.s?.[0] ?? .85, rule.s?.[1] ?? 1.2, sR ** 1.6); list.push({ x, y: h - (rule.sink ?? .05) * s, z, s, yaw: yw, v: vv, t: .86 + .28 * R.next(), a: 1 }); }
    // single plants at given places: [x, z, size, yaw, metres above the ground, which one]
    if (rule.at) for (const [x, z, s = 1, yaw = R.next() * TAU, dy = 0, v] of rule.at) list.push({ x, y: T.heightAt(x, z) + dy - (rule.sink ?? .05) * s, z, s, yaw, v: v ?? R.int(0, nv - 1), t: .9 + .2 * R.next(), a: 1, dy });
    if (!plant && !list.length) return null;
    const near = (rule.near ?? (plant ? 26 : 46)) * [.6, .8, 1, 1.25][Q.level], mid = (rule.mid ?? (plant ? 85 : 118)) * [.6, .8, 1, 1.25][Q.level]; const K = { rule, k, list, near, mid, far: rule.far ?? (plant || rock ? 0 : 950), sets: [], plant, rock, nv, rad, rows: [], cells: plant ? new Map() : null, n: Math.max(1, Math.round(CELL / sp)), sd: this.kinds.length + 1, float: !!rule.float, small };
    const cap0 = plant ? 420 : Math.min(list.length, 420), cap1 = plant ? 1400 : Math.min(list.length, 1400);
    for (let v = 0; v < nv; v++) {
      const sd = v + (rule.seed ?? 1) * 10, lods = [];
      for (const lod of [0, 1]) {
        const cast = rule.shadow ?? (small ? !lod && Q.level > (SOLID.has(k) ? 1 : 2) : lod === 0 || !plant), out = { ms: [] }; let g;
        if (small) { if (lod && v && k !== 'reef') { lods.push(K.sets[0][1]); continue; } g = makeSmall(k, sd - 10, lod, rule.o); K.trunk = 0; K.h = g.h; K.crad = g.rad; const hard = HARD.has(k), ever = rule.at ? 1e6 : mid, mk = 'flora' + ever.toFixed(0) + hard; if (!this.mats.has(mk)) this.mats.set(mk, floraMat(ever, 1, hard)); if (!lod) (K.solid ??= [])[v] = g.solid; out.ms.push(this.im(g.bark.build(), this.mats.get(mk), lod ? cap1 : cap0, cast, LAYER.DETAIL)); lods.push(out); continue; }
        if (rock) { const geo = makeRock(sd, this.noise, { d: lod ? 1 : (Q.level > 1 ? 3 : 2), cuts: rule.cuts }); const m = await this.rockMat(rule); out.ms.push(this.im(geo, m, lod ? cap1 : cap0, cast)); K.trunk = .82; K.h = .8; }
        else {
          const o = rule.o ?? {}; g = k === 'palm' ? makePalm(sd, lod, o) : k === 'pine' ? makePine(sd, lod, o) : k === 'cactus' ? makeCactus(sd) : PLANTS.has(k) ? makePlant(k, sd, lod) : makeTree(k, sd, lod); K.trunk = g.trunk; K.h = g.h; K.crad = g.rad;
          if (g.bark) out.ms.push(this.im(g.bark.build(), g.spec.bark ? await this.bark(rule.bark ?? g.spec.bark) : this.plain(), lod ? cap1 : cap0, cast));
          if (g.leaf && !rule.bare) out.ms.push(this.im(g.leaf.build(), await this.card(rule.leaf ?? g.spec.leaf, { trans: rule.trans ?? (g.spec.soft ? .6 : 1), nosurf: rule.nosurf }), lod ? cap1 : cap0, cast, plant && k !== 'kelp' && k !== 'broad' ? 1 : 0));
          if (g.moss) out.ms.push(this.im(g.moss.build(), await this.card(g.mossTex, { trans: .8 }), lod ? cap1 : cap0, false)); if (!lod) K.sets.g0 = g;
        } lods.push(out);
      } K.sets.push(lods);
    }
    if (rule.leafTint) for (const l of K.sets) for (const d of l) for (const m of d.ms.slice(1)) m.userData.tint = new THREE.Color(...rule.leafTint);
    if (rule.tint) for (const l of K.sets) for (const d of l) for (const m of d.ms) m.userData.tint = new THREE.Color(...rule.tint);
    if (K.far && !rock) await this.impostor(K); this.kinds.push(K); if (!plant) list.forEach(o => { if (!rock || o.s > .7) this.collide(o, K); }); return K;
  }
  // small plants are sown square by square when somebody comes near, always the same ones in the same square
  sow(K, i, j) {
    const key = (i + 64) * 128 + j + 64; let L = K.cells.get(key); if (L) return L; L = []; K.cells.set(key, L); const { rule, n, nv } = K, R = new RNG((i + 64) * 7919 + (j + 64) * 104729 + K.sd * 15485863), T = this.t, r2 = K.rad * K.rad;
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const x = (i + (a + .05 + R.next() * .9) / n) * CELL, z = (j + (b + .05 + R.next() * .9) / n) * CELL, q = R.next(), sR = R.next(), yr = R.next(), yaw = rule.yaw ? lerp(rule.yaw[0], rule.yaw[1], yr) : yr * TAU, v = R.int(0, nv - 1), t = .86 + .28 * R.next(); if (x * x + z * z > r2) continue; const h = T.heightAt(x, z), sl = T.slopeAt(x, z); if (q > rule.p(x, z, h, sl, this.noise) || rule.avoid?.(x, z, rule)) continue; const s = lerp(rule.s?.[0] ?? .85, rule.s?.[1] ?? 1.2, sR ** 1.6), o = { x, y: h - (rule.sink ?? .05) * s, z, s, yaw, v, t, a: 1 }; L.push(o); if (K.k === 'broad') this.collide(o, K); }
    return L;
  }
  // the squares around a place, nearest first; new ones only as long as there is time for them
  *around(K, x, z, r, t1 = Infinity) {
    const m = Math.ceil(r / CELL) + 1, O = (this.off ??= {})[m] ??= Array.from({ length: (2 * m + 1) ** 2 }, (_, q) => [q % (2 * m + 1) - m, Math.floor(q / (2 * m + 1)) - m]).sort((a, b) => Math.hypot(...a) - Math.hypot(...b)), I = Math.floor(x / CELL), J = Math.floor(z / CELL);
    for (const [a, b] of O) { const i = I + a, j = J + b, dx = Math.max(0, i * CELL - x, x - (i + 1) * CELL), dz = Math.max(0, j * CELL - z, z - (j + 1) * CELL); if (dx * dx + dz * dz > r * r || i < -64 || j < -64 || i > 62 || j > 62) continue; if (t1 < Infinity && !K.cells.has((i + 64) * 128 + j + 64) && performance.now() > t1) { this.more = true; continue; } yield this.sow(K, i, j); }
  }
  plain() { if (!this.mats.has('plain')) this.mats.set('plain', barkMat(null, null, { roughness: .8 })); return this.mats.get('plain'); }
  async rockMat(rule) { const n = 'rock:' + (rule.tex ?? 'pale') + (rule.col ?? ''); if (!this.mats.has(n)) { const t = rule.tex ?? 'pale', M = (await texMeta(this.base))[t], [a, b] = await Promise.all([tex(`${this.base}t/${t}_c.webp`, { repeat: true }), tex(`${this.base}t/${t}_n.webp`, { srgb: false, repeat: true })]); const c = rule.col ? new THREE.Color(rule.col) : new THREE.Color(...M.mean); const m = new THREE.MeshStandardMaterial({ map: a, normalMap: b, vertexColors: true, roughness: rule.rough ?? M.rough, metalness: rule.metal ?? 0, color: new THREE.Color(c.r / M.mean[0], c.g / M.mean[1], c.b / M.mean[2]), emissive: rule.emit ?? 0, emissiveIntensity: rule.emitK ?? 1 }); a.repeat.setScalar(rule.uv ?? .55); b.repeat.setScalar(rule.uv ?? .55); m.normalScale.setScalar(1.2); this.mats.set(n, m); } return this.mats.get(n); }
  // solid trunks go in a grid that movement code can ask about
  collide(o, K) { const r = (K.rock ? .82 : K.trunk) * o.s; if (r < .12) return; const key = (Math.floor(o.x / 16) + 200) * 1000 + Math.floor(o.z / 16) + 200; (this.cols.get(key) ?? this.cols.set(key, []).get(key)).push({ x: o.x, z: o.z, r, y0: o.y - 1, y1: o.y + (K.rock ? .55 * o.s : K.h * .75 * o.s), o, K }); }
  near(x, z, out = []) { out.length = 0; const a = Math.floor(x / 16) + 200, b = Math.floor(z / 16) + 200; for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) { const l = this.cols.get(i * 1000 + j); if (l) for (const c of l) if (c.o.a > 0) out.push(c); } return out; }

  async impostor(K) {
    const r = this.e.renderer, cell = Q.level < 1 ? 128 : 256; if (!this.atlas) { this.atlas = new THREE.WebGLRenderTarget(cell * 8, cell * 8, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4 }); this.row = 0; this.imp = []; r.setRenderTarget(this.atlas); const cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(); r.setClearColor(0, 0); r.clear(); r.setClearColor(cc, ca); }
    const sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(); const cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(), ac = r.autoClear;
    K.sets.forEach((lods, v) => {
      if (this.row >= 8) { K.rows[v] = K.rows[v % Math.max(1, K.rows.length)] ?? 0; return; } const row = this.row++; K.rows[v] = row; sc.clear(); let h = 0, w = 0; for (const m of lods[0].ms) { m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox; h = Math.max(h, b.max.y); w = Math.max(w, Math.abs(b.min.x), b.max.x, Math.abs(b.min.z), b.max.z); }
      const ex = Math.max(h / 2, w) * 1.02; for (const m of lods[0].ms) { const mm = new THREE.MeshBasicMaterial({ map: m.material.map, vertexColors: true, alphaTest: m.material.alphaTest ? .3 : 0, side: THREE.DoubleSide, fog: false }); mm.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.rgb = sqrt(max(gl_FragColor.rgb, 0.)); gl_FragColor.a = 1.;'); }; mm.userData.key = 'bake'; if (!m.material.map) mm.color.copy(m.material.color); const t = m.userData.tint; if (t) mm.color.multiply(t); sc.add(new THREE.Mesh(m.geometry, mm)); }
      cam.left = -ex; cam.right = ex; cam.bottom = -.02 * ex; cam.top = ex * 1.98; cam.near = .1; cam.far = ex * 8; cam.updateProjectionMatrix(); r.autoClear = false; r.setRenderTarget(this.atlas); this.atlas.scissorTest = true;
      for (let a = 0; a < 8; a++) { const an = a / 8 * TAU; cam.position.set(Math.sin(an) * ex * 4, 0, Math.cos(an) * ex * 4); cam.lookAt(0, 0, 0); this.atlas.viewport.set(a * cell, row * cell, cell, cell); this.atlas.scissor.set(a * cell, row * cell, cell, cell); r.setRenderTarget(this.atlas); r.render(sc, cam); }
      sc.traverse(o => o.material?.dispose()); this.imp[row] = ex * 2;
    }); this.atlas.scissorTest = false; this.atlas.viewport.set(0, 0, cell * 8, cell * 8); r.setRenderTarget(null); r.autoClear = ac; r.setClearColor(cc, ca);
    if (!this.bb) {
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, 0, 0, .5, 0, 0, -.5, 1, 0, .5, 1, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2)); g.setIndex([0, 1, 2, 1, 3, 2]); this.bbCap = 6000; this.bp = new THREE.InstancedBufferAttribute(new Float32Array(this.bbCap * 4), 4); this.br = new THREE.InstancedBufferAttribute(new Float32Array(this.bbCap * 4), 4); this.bp.setUsage(THREE.DynamicDrawUsage); this.br.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iP', this.bp); g.setAttribute('iR', this.br); g.instanceCount = 0;
      const m = new THREE.MeshStandardMaterial({ map: this.atlas.texture, alphaTest: .4, side: THREE.DoubleSide, roughness: .85, alphaToCoverage: Q.level >= 2 }); m.defines = { LEAF: '0.7' }; extend(m, 'imp', sh => {
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 iP, iR; varying float vTi;').replace('#include <beginnormal_vertex>', 'vec3 toC = cameraPosition - iP.xyz; toC.y = 0.; toC = normalize(toC + vec3(1e-4)); vec3 rt = vec3(toC.z, 0., -toC.x); vec3 objectNormal = normalize(toC * .55 + rt * position.x * 1.5 + vec3(0., .25 + position.y * .75, 0.));')
          .replace('#include <begin_vertex>', 'vec3 transformed = iP.xyz + rt * position.x * iP.w + vec3(0., position.y * iP.w, 0.); vTi = iR.z;').replace('#include <uv_vertex>', '#include <uv_vertex>\n { float an = atan(cameraPosition.x - iP.x, cameraPosition.z - iP.z) - iR.y; float f = floor(mod(an / 6.28319 * 8. + .5, 8.)); vMapUv = vec2((f + uv.x) / 8., (iR.x + uv.y) / 8.); }');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTi;').replace('#include <map_fragment>', 'vec4 tx = texture2D(map, vMapUv); tx.rgb /= max(tx.a, .02); diffuseColor = vec4(tx.rgb * tx.rgb * vTi, tx.a * 1.15);').replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
      }); this.bb = new THREE.Mesh(g, m); this.bb.frustumCulled = false; this.bb.receiveShadow = true; this.group.add(this.bb);
    }
  }
  update(dt, cam, force) {
    for (let i = this.falling.length - 1; i >= 0; i--) { const f = this.falling[i]; f.v += dt * 1.6 * (.12 + Math.sin(Math.min(1.5, f.a))); f.a = Math.min(f.lim, f.a + f.v * dt); f.o.fall = f; f.t += dt; if (f.t > 14) { f.o.a = Math.max(0, 1 - (f.t - 14) / 2); if (f.o.a <= 0) this.falling.splice(i, 1); } }
    this.sprout(dt); this.tm -= dt; const wl = this.level?.() ?? -999; if (Math.abs(wl - (this.wl ?? wl)) > .015) this.more = true, this.tm = Math.min(this.tm, .1); if (!force && !this.falling.length && (this.tm > 0 || !this.more && this.last.distanceToSquared(cam) < 6)) return; this.tm = this.more ? .1 : .35; this.more = false; this.wl = wl; this.last.copy(cam); let nb = 0; const t1 = force || !this.once ? Infinity : performance.now() + 3; this.once = true;
    for (const K of this.kinds) {
      for (const s of K.sets) for (const l of s) for (const m of l.ms) m.count = 0; const n2 = K.near ** 2, m2 = K.mid ** 2, f2 = K.far ** 2;
      for (const L of K.cells ? this.around(K, cam.x, cam.z, K.mid, t1) : [K.list]) for (const o of L) {
        if (o.a <= 0) continue; const d = (o.x - cam.x) ** 2 + (o.z - cam.z) ** 2, big = K.bed ? Math.max(1, o.s * o.s) : o.s > 2 && K.rock ? 4 : 1; const lod = d < n2 * big ? 0 : d < m2 * big ? 1 : 2;
        if (lod === 2 && !o.fall) { if (d < f2 && nb < this.bbCap) { const row = K.rows[o.v], w = this.imp[row] * o.s; this.bp.array.set([o.x, o.y, o.z, w], nb * 4); this.br.array.set([row, o.yaw, o.t, 0], nb * 4); nb++; } continue; }
        const ms = K.sets[o.v][Math.min(1, lod)].ms; if (ms[0].count >= ms[0].instanceMatrix.count) continue;
        QQ.setFromAxisAngle(UP, o.yaw); if (K.rock || o.tilt) { Q2.setFromAxisAngle(AX.set(Math.cos(o.yaw * 3), 0, Math.sin(o.yaw * 3)), (o.tilt ?? .35) * Math.sin(o.yaw * 7)); QQ.premultiply(Q2); } if (o.fall) { Q2.setFromAxisAngle(o.fall.ax, o.fall.a); QQ.premultiply(Q2); }
        P.set(o.x, K.float ? wl + .015 : o.y, o.z); SC.setScalar(o.s * (o.a < 1 ? o.a : 1)); M4.compose(P, QQ, SC); for (const m of ms) { m.setMatrixAt(m.count, M4); const t = m.userData.tint; CC.setRGB(o.t * (t?.r ?? 1), o.t * (t?.g ?? 1), o.t * (t?.b ?? 1)); m.setColorAt(m.count, CC); m.count++; }
      }
      for (const s of K.sets) for (const l of s) for (const m of l.ms) if (m.count) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    }
    if (this.bb) { this.bb.geometry.instanceCount = nb; this.bp.clearUpdateRanges(); this.br.clearUpdateRanges(); this.bp.addUpdateRange(0, nb * 4); this.br.addUpdateRange(0, nb * 4); this.bp.needsUpdate = this.br.needsUpdate = true; } this.nb = nb;
  }
  // what a wish lets grow: it rises out of the ground, wave after wave, and sinks back when its time is over
  async bed(rule) { const K = await this.add({ ...rule, far: 0 }); if (!K) return null; if (this.dead) { this.drop(K, true); return null; } K.bed = true; K.grow = 1; K.age = 0; for (const o of K.list) o.a = 1e-3; this.tm = 0; return K; }
  drop(K, now) {
    if (!now && K.grow >= 0) { K.grow = -1; K.age = 0; for (const o of K.list) o.a0 = o.a; return; } const i = this.kinds.indexOf(K); if (i < 0) return; this.kinds.splice(i, 1); for (const o of K.list) o.a = 0; for (const s of K.sets) for (const l of s) for (const m of l.ms) { this.group.remove(m); m.geometry.dispose(); m.dispose(); } for (const [k, l] of this.cols) if (l.some(c => c.K === K)) this.cols.set(k, l.filter(c => c.K !== K)); K.off?.(); this.last.x = 1e9; this.tm = 0;
  }
  sprout(dt) { for (const K of [...this.kinds]) if (K.grow) { K.age += dt; let on = false; for (const o of K.list) { if (o.a === 0) continue; const t = clamp((K.age - (o.g0 ?? 0) * (K.grow > 0 ? 1 : .3)) / (K.grow > 0 ? 1.6 : .9), 0, 1), e = 1 - (1 - t) ** 3; if (t < 1) on = true; o.a = K.grow > 0 ? Math.max(1e-3, e) : Math.max(1e-3, o.a0 * (1 - t * t)); } this.tm = 0; this.more = true; if (!on) { if (K.grow < 0) this.drop(K, true); else K.grow = 0; } } }
  // knock over or clear what stands in a disc
  hit(x, z, r, { fell = true, dir = null, chance = 1 } = {}) { let n = 0; for (const K of this.kinds) for (const L of K.cells ? this.around(K, x, z, r) : [K.list]) for (const o of L) { if (o.a <= 0 || o.fall || K.small && o.s > 4) continue; const dx = o.x - x, dz = o.z - z, d = Math.hypot(dx, dz); if (d > r || Math.random() > chance) continue; n++; if (fell && !K.plant && !K.rock && !K.small && d > r * .3) { const a = dir ? Math.atan2(dir.z, dir.x) : Math.atan2(dz, dx); const f = { o, a: 0, v: .1 + Math.random() * .3, t: 0, lim: 1.45, ax: new THREE.Vector3(Math.sin(a), 0, -Math.cos(a)) }; this.falling.push(f); o.fall = f; } else o.a = 0; } if (n) this.tm = 0, this.last.x = 1e9; return n; }
  restore() { this.falling.length = 0; for (const K of this.kinds) if (!(K.grow < 0)) for (const L of K.cells ? K.cells.values() : [K.list]) for (const o of L) { o.a = 1; o.fall = null; o.y = this.t.heightAt(o.x, o.z) + (o.dy ?? 0) - (K.rule.sink ?? .05) * o.s; } this.last.x = 1e9; this.tm = 0; }
  reground(x, z, r) { for (const K of this.kinds) for (const L of K.cells ? K.cells.values() : [K.list]) for (const o of L) if (Math.hypot(o.x - x, o.z - z) < r) if (!o.dy) o.y = this.t.heightAt(o.x, o.z) - (K.rule.sink ?? .05) * o.s; this.last.x = 1e9; this.tm = 0; }

  // instanced tufts on a grid wrapped around the camera; ground height and density are read on the GPU
  async grass(o) {
    if (Q.level === 0 && o.optional) return; const t = await tex(`${this.base}t/${o.card ?? 'leaf_grass'}.webp`, { aniso: 4 }); const c = new THREE.Color(o.col ?? 0x58682f), c2 = new THREE.Color(o.tip ?? 0x8c9150), gc = new THREE.Color(o.ground ?? this.t.o.layers[0].c ?? 0x55602c);
    const qk = [.55, .72, 1, 1.25][Q.level], rings = o.rings ? o.rings.map(([a, b, c]) => [a / Math.min(1, qk + .1), b * qk, c]) : [[.52, [13, 17, 24, 30][Q.level], 3], [1.35, [34, 48, 72, 95][Q.level], 2]]; this.gm = [];
    rings.forEach(([sp, rad, planes], ri) => {
      const g = new THREE.InstancedBufferGeometry(), pos = [], uv = [], idx = [], nn = []; for (let p = 0; p < planes; p++) { const a = p / planes * Math.PI, cx = Math.cos(a), cz = Math.sin(a), b = pos.length / 3; for (let r = 0; r < 3; r++) for (const s of [-1, 1]) { pos.push(cx * s * .5, r / 2, cz * s * .5); uv.push(s * .5 + .5, r / 2); nn.push(-cz, 0, cx); } for (let r = 0; r < 2; r++) { const q = b + r * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } }
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); g.setIndex(idx); const n = Math.floor(rad * 2 / sp), I = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i + .5 - n / 2) * sp, z = (j + .5 - n / 2) * sp; if (Math.hypot(x, z) < rad) I.push(i, j); } g.setAttribute('iC', new THREE.InstancedBufferAttribute(new Float32Array(I), 2)); g.instanceCount = I.length / 2;
      const m = new THREE.MeshStandardMaterial({ map: t, alphaTest: .38, side: THREE.DoubleSide, roughness: .8, alphaToCoverage: Q.level >= 2 }); m.defines = { LEAF: (o.trans ?? .55).toFixed(2), NO_SNOWTOP: 1 }; const u = { uGr: { value: new THREE.Vector4(sp, n, rad, ri ? rings[0][1] * .8 : 0) }, uGs: { value: new THREE.Vector4(o.h ?? .55, o.w ?? .8, o.vary ?? .5, o.lean ?? 0) }, uC0: { value: c }, uC1: { value: c2 }, uGc: { value: gc }, tM: { value: this.t.tM }, uTx: { value: o.raw ? 1 : 0 }, uCut: { value: new THREE.Vector2(o.min ?? -1e3, o.max ?? 1e4) }, uAt: { value: o.atlas ?? 1 } };
      extend(m, 'grass', sh => { Object.assign(sh.uniforms, u, { tH: { value: this.t.tH }, tF: { value: this.t.tF }, uR: this.t.uni.uR });
        sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${TERR_H}\nuniform vec4 uG[20], uGr, uGs; uniform vec2 uCut; uniform float uAt; uniform sampler2D tCl, tM; uniform highp sampler2D tI; attribute vec2 iC; varying vec3 vGc; varying float vGy, vGd; vec2 h22(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }`)
          .replace('#include <beginnormal_vertex>', `vec2 cc = floor(cameraPosition.xz / uGr.x); vec2 id = iC + cc - floor(uGr.y * .5); vec2 wid = mod(id, 512.); vec2 h1 = h22(wid), h2 = h22(wid + 71.); vec2 gp = (id + .5 + (h1 - .5) * .95) * uGr.x; vec2 guv = gp * uG[11].x + .5; vec4 gi = texture2D(tI, guv); float gd = texture2D(tM, guv).a; vec4 gn = texture2D(tCl, gp * .013); float d = distance(gp, cameraPosition.xz);
            float hy = terrH(gp); float k = step(h2.x, gd * 1.15 - .02) * smoothstep(uGr.z, uGr.z * .72, d) * step(uCut.x, hy) * step(hy, uCut.y); if (uGr.w > 0.) k *= smoothstep(uGr.w * .7, uGr.w, d); k *= step(max(abs(gp.x), abs(gp.y)), uR.y * .5 - 6.); k *= mix(1., smoothstep(.7, 3.2, d), smoothstep(2.2, .7, cameraPosition.y - hy));
            float hs = uGs.x * (1. - uGs.z * .5 + uGs.z * h2.y) * (.62 + .75 * gn.r) * (.4 + .6 * gd); vec3 objectNormal = normalize(vec3(gi.x, 1., gi.y) + vec3(h1.x - .5, 0., h1.y - .5) * .5);`)
          .replace('#include <begin_vertex>', `float an = h1.x * 6.2832, ca = cos(an), sa = sin(an); vec3 lp = position; lp.xz = mat2(ca, sa, -sa, ca) * lp.xz * uGs.y * (.75 + .5 * h2.x); float yy = lp.y; vec3 transformed = vec3(gp.x, hy - .03, gp.y) + vec3(lp.x, lp.y * hs, lp.z) * k; float t_ = uG[0].x; float g_ = texture2D(tCl, gp * .012 - uG[6].xy * t_ * .055).r; float st = uG[6].z * (.12 + 1.35 * smoothstep(.3, .8, g_)); float be = yy * yy * hs; transformed.xz += (uG[6].xy * st * .55 + vec2(sin(t_ * 3.1 + gp.x * 1.7), cos(t_ * 2.7 + gp.y * 1.9)) * .06 * (.4 + st)) * be * k; transformed.y -= be * st * st * .10 * k;
            vec3 pd = transformed - uG[10].xyz; float pl = length(pd.xz); float pu = smoothstep(uG[10].w, .15, pl) * step(abs(pd.y), 2.4); transformed.xz += normalize(pd.xz + 1e-3) * pu * .5 * yy; transformed.y -= pu * .42 * yy * hs; if (k < .02) transformed = vec3(0., -999., 0.);
            vGc = vec3(gn.r, gn.b, h2.y); vGy = yy; vGd = d / uGr.z; if (uAt > 1.) vMapUv.x = (floor(h1.y * uAt) + uv.x) / uAt; else if (h1.y > .5) vMapUv.x = 1. - vMapUv.x;`);
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uC0, uC1, uGc; uniform float uTx; varying vec3 vGc; varying float vGy, vGd;').replace('#include <map_fragment>', `vec4 tx = texture2D(map, vMapUv); vec3 gc = mix(uC0, uC1, clamp(vGc.x * 1.7 - .55 + (vGc.z - .5) * .8, 0., 1.)); gc = mix(gc, gc * vec3(1.16, 1.0, .74), step(.86, vGc.z) * .7); float lm = dot(tx.rgb, vec3(.3,.59,.11)); vec3 full = mix(gc * vec3(.74, .84, .70) * (.25 + lm * 4.6), tx.rgb, uTx) * (.36 + .66 * vGy) * (.86 + .28 * vGc.z); diffuseColor.rgb = mix(full, mix(uGc, full, .35), smoothstep(.35, 1., vGd) * .85); { vec2 ts = vec2(textureSize(map, 0)); vec2 a = dFdx(vMapUv * ts), b = dFdy(vMapUv * ts); float ld = .5 * log2(max(max(dot(a, a), dot(b, b)), 1.)); diffuseColor.a = tx.a * (1. + ld * .32); }`).replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
      });
      const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.receiveShadow = true; me.layers.set(1); this.group.add(me); this.gm.push(me);
    });
  }
  dispose() { this.dead = true; this.group.traverse(o => { o.geometry?.dispose(); o.dispose?.(); }); for (const m of this.mats.values()) { m.map?.dispose(); m.normalMap?.dispose(); m.dispose(); } this.gm?.forEach(m => m.material.dispose()); this.bb?.material.dispose(); this.atlas?.dispose(); }
}
