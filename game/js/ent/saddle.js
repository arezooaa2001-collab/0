// The shape of a living back. The body is cut into slices across; on them a flat place for the rider is
// found, and a small rug is laid over it that hangs down on both sides. Measured once for each kind.
import * as THREE from '../vendor/three.js';
import { tex } from '../gfx/textures.js';

const V = THREE.Vector3, M4 = THREE.Matrix4, BACK = new Map();
// where the rider sits, in lengths in front of the middle
const AT = { elephant: .30, giraffe: .42, longneck: .36, trike: .10, shark: .52, orca: .16, dolphin: .1, whale: .22, trex: -.10, spino: .42, dragon: 1.15, drake: .5, peacock: .2, snake: -.1, croc: .1 };
// no rug on wet, tiny or metal bodies
const BARE = /^(ufo|mech|drone|robot|puff|grazer|spider|scorpion|mantis|crab|snake|frog|jelly|skeleton|zombie|knight|yeti|bee|butterfly|glowfly|dragonfly)$/;
// these walk upright: the rider hangs on their back
const UPRIGHT = /^(zombie|skeleton|knight|yeti)$/;

// the moving part a seat hangs on: a bone, the one drawn animal of a pack, or the whole body
function carrier(rig, B, out) {
  if (B.part === 'pack') { const m = rig.q.mesh; m.getMatrixAt(0, out); m.updateWorldMatrix(true, false); return out.premultiply(m.matrixWorld); }
  if (B.part) { const b = (rig.byName ??= new Map()).get(B.part) ?? rig.inst.bones.find(q => q.name === B.part); rig.byName.set(B.part, b); if (b) { b.updateWorldMatrix(true, false); return out.copy(b.matrixWorld); } }
  rig.root.updateWorldMatrix(true, false); return out.copy(rig.root.matrixWorld);
}
// where that part is now, seen from the vehicle (root), against where it was when measured
const _i = new M4(), _s = new M4();
export function sway(rig, B, root, out) { root.updateWorldMatrix(true, false); return out.copy(_i.copy(root.matrixWorld).invert()).multiply(carrier(rig, B, _s)).multiply(B.inv); }

export function backOf(rig, c, d, type, L) {
  const old = BACK.get(d.beast); if (old) return old; const R = rig.root, P = R.position.clone(), E = R.rotation.clone(), S = R.scale.x, keep = { spd: c.spd, st: c.st, at: c.at, ground: c.ground }, p = new V(), m4 = new M4(), T = [];
  // a quiet moment of its own movement
  Object.assign(c, { spd: 0, st: 'hunt', at: null, ground: type !== 's' }); for (const k in rig.an) rig.an[k].time = 0; for (let i = 0; i < 12; i++) rig.update(c, .1, 0); R.position.set(0, 0, 0); R.rotation.set(0, 0, 0); R.scale.setScalar(d.mz); rig.piv.position.set(0, 0, 0); rig.piv.rotation.set(0, 0, 0); R.updateMatrixWorld(true); let lo = 1e9, hi = -1e9;
  for (const m of rig.meshes) { const G = m.geometry, A = G?.attributes.position; if (!A || m.material?.opacity < .5) continue; m.skeleton?.update(); const n = A.count, I = G.index?.array ?? Uint32Array.from({ length: n }, (_, i) => i), q = new Float32Array(n * 3); m4.copy(m.matrixWorld); if (m.isInstancedMesh) { m.getMatrixAt(0, m4); m4.premultiply(m.matrixWorld); } for (let i = 0; i < n; i++) { if (m.isInstancedMesh) p.fromBufferAttribute(A, i); else m.getVertexPosition(i, p); p.applyMatrix4(m4); q[i * 3] = p.x; q[i * 3 + 1] = p.y; q[i * 3 + 2] = p.z; lo = Math.min(lo, p.y); hi = Math.max(hi, p.y); }
    T.push({ q, I, m }); }
  // the lines where the plane z meets the body: x0 y0 x1 y1, outward x y, mesh, corner
  let turned = 1; const cuts = new Map(), cut = z => { const key = Math.round(z * 500); let out = cuts.get(key); if (out) return out; cuts.set(key, out = []); for (const t of T) { const { q, I } = t; for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, e = I[i + 2] * 3, za = q[a + 2] - z, zb = q[b + 2] - z, ze = q[e + 2] - z; if (za > 0 === zb > 0 && zb > 0 === ze > 0) continue; const X = []; for (const [u, v, zu, zv] of [[a, b, za, zb], [b, e, zb, ze], [e, a, ze, za]]) if (zu > 0 !== zv > 0) { const k = zu / (zu - zv); X.push(q[u] + (q[v] - q[u]) * k, q[u + 1] + (q[v + 1] - q[u + 1]) * k); } const ux = q[b] - q[a], uy = q[b + 1] - q[a + 1], uz = q[b + 2] - q[a + 2], vx = q[e] - q[a], vy = q[e + 1] - q[a + 1], vz = q[e + 2] - q[a + 2]; out.push([...X, (uy * vz - uz * vy) * turned, (uz * vx - ux * vz) * turned]); } } return out; };
  // which way is out: what lies on top must face up, otherwise the model is wound the other way round
  { let n = 0; for (let i = -6; i <= 6; i++) for (const x of [-.06, .01, .08]) { let y = -1e9, f = 0; for (const s of cut(i * .09 * L)) if ((s[0] - x) * (s[2] - x) <= 0 && s[0] !== s[2]) { const h = s[1] + (s[3] - s[1]) * (x - s[0]) / (s[2] - s[0]); if (h > y) { y = h; f = s[5]; } } n += Math.sign(f); } if (n < 0) for (const L of cuts.values()) for (const s of L) { s[4] *= -1; s[5] *= -1; } if (n < 0) turned = -1; }
  // the thickest solid stretch straight above and below x: its top, bottom and corner; a wing held over the back is thin
  const col = (z, x) => { const H = []; for (const s of cut(z)) if ((s[0] - x) * (s[2] - x) <= 0 && s[0] !== s[2]) H.push([s[1] + (s[3] - s[1]) * (x - s[0]) / (s[2] - s[0]), s[5] > 0, s]); H.sort((a, b) => b[0] - a[0]); let best = null; for (let i = 0; i < H.length - 1; i++) if (H[i][1] && !H[i + 1][1] && (!best || H[i][0] - H[i + 1][0] > best.y - best.b)) best = { y: H[i][0], b: H[i + 1][0], s: H[i][2] }; return best ?? (H.length ? { y: H[0][0], b: H.at(-1)[0], s: H[0][2] } : null); };
  // from a point inside straight out to the skin
  const out = (z, x, y, dx, dy) => { let b = 1e9; for (const s of cut(z)) { if (s[4] * dx + s[5] * dy <= 0) continue; const ex = s[2] - s[0], ey = s[3] - s[1], D = dx * ey - dy * ex; if (Math.abs(D) < 1e-9) continue; const fx = s[0] - x, fy = s[1] - y, t = (fx * ey - fy * ex) / D, u = (fx * dy - fy * dx) / D; if (t > .004 && u >= -.001 && u <= 1.001 && t < b) b = t; } return b < 1e8 ? b : undefined; };
  const z0 = (AT[d.beast] ?? .06) * L, e = Math.min(.16, L * .06); let best = null;
  if (d.beast === 'ufo') best = { y: .98, z: 0, s: 0 }; else for (let i = -7; i <= 7; i++) { const z = z0 + i * .028 * L, q = [-e, .003, e].map(x => col(z, x)); if (q.includes(null)) continue; const a = col(z + .22, .003), b = col(z - .22, .003), s = Math.abs(i) * .05 + Math.abs(q[1].y - (q[0].y + q[2].y) / 2) * 3 + (!a || !b ? .6 : Math.abs(a.y - b.y) * .7) + (q[1].y - q[1].b < .12 ? .8 : 0); if (!best || s < best.s) best = { y: Math.max(q[1].y, (q[0].y + q[2].y) / 2), z, s, c: q[1] }; }
  if (UPRIGHT.test(d.beast)) { const y = hi * .62; let z = 0; for (let i = 0; i < 40; i++, z -= .03) { let n = 0; for (const s of cut(z)) if (s[0] * s[2] <= 0 && s[0] !== s[2] && s[1] - (s[3] - s[1]) * s[0] / (s[2] - s[0]) > y) n++; if (!(n & 1)) break; } best = { y, z, s: 9, up: 1 }; }
  best ??= { y: hi * .7, z: z0, s: 9 }; const w = Math.max(.1, ...[.22, .45].map(h => best.c && best.y - h > best.c.b ? out(best.z, 0, best.y - h, 1, 0) ?? .1 : .1)), low = () => { let l = 1e9; for (const { q } of T) for (let i = 0; i < q.length; i += 3) if (Math.abs(q[i]) < w * 1.3 + .3 && Math.abs(q[i + 2] - best.z) < L * .8) l = Math.min(l, q[i + 1]); return l; },
    // what flies or swims lies on its belly when it is down; legs that hang in flight are half drawn in
    off = type === 'g' ? 0 : rig.q || !best.c ? -lo : type === 'f' ? -best.c.b + Math.min(1.1, (best.c.b - low()) * .45) : -best.c.b, B = { off, y: best.y + off, z: best.z, w, s: best.s, up: best.up, inv: new M4(), part: null };
  // the bone that moves the skin there
  if (d.beast !== 'ufo') { if (rig.q) B.part = 'pack'; else { let bd = 1e9, bt = null, bi = 0; for (const t of T) if (t.m.isSkinnedMesh) for (let i = 0; i < t.q.length; i += 3) { const e = t.q[i] ** 2 + (t.q[i + 1] - best.y) ** 2 + (t.q[i + 2] - best.z) ** 2; if (e < bd) { bd = e; bt = t; bi = i / 3; } } if (bt) { const si = bt.m.geometry.attributes.skinIndex, sw = bt.m.geometry.attributes.skinWeight; let j = 0, bw = -1; for (let i = 0; i < 4; i++) if (sw.getComponent(bi, i) > bw) { bw = sw.getComponent(bi, i); j = si.getComponent(bi, i); } B.part = bt.m.skeleton.bones[j]?.name || null; } } }
  carrier(rig, B, B.inv).invert().multiply(m4.makeTranslation(0, -off, 0));
  if (best.c && best.s < 1.6 && type !== 's' && !BARE.test(d.beast)) { try { B.rug = drape(best, out, off); } catch { /* it rides without */ } }
  R.position.copy(P); R.rotation.copy(E); R.scale.setScalar(S); Object.assign(c, keep); BACK.set(d.beast, B); return B;
}
// the rug: rows along the back, each following the skin from the ridge down both flanks
function drape(best, out, off) {
  const nz = 8, nu = 14, half = .60, len = .39, rows = []; for (let j = 0; j <= nz; j++) { const z = best.z - .04 + (j / nz * 2 - 1) * len, cy = best.y - Math.min(.32, (best.y - best.c.b) * .5), side = s => { const L = []; for (let a = 0; a <= 150; a += 6) { const r = a * Math.PI / 180, dx = Math.sin(r) * s, dy = Math.cos(r), t = out(z, 0, cy, dx, dy); if (t === undefined) break; L.push([dx * (t + .022), cy + dy * (t + .022)]); } return L; }, A = side(1), Z = side(-1); if (A.length < 4 || Z.length < 4) return null;
    const walk = (L, d) => { for (let i = 1; i < L.length; i++) { const l = Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]); if (d <= l) { const k = d / (l || 1); return [L[i - 1][0] + (L[i][0] - L[i - 1][0]) * k, L[i - 1][1] + (L[i][1] - L[i - 1][1]) * k]; } d -= l; } const q = L.at(-1); return [q[0], q[1] - d]; }; rows.push(Array.from({ length: nu + 1 }, (_, i) => { const u = i / nu * 2 - 1, q = walk(u < 0 ? Z : A, Math.abs(u) * half); return [q[0], q[1], z]; })); }
  // cloth does not follow every bump, and it never bends back under the belly
  for (const r of rows) { for (let i = nu / 2 + 1; i <= nu; i++) { r[i][0] = Math.max(r[i][0], r[i - 1][0] - .004); r[i][1] = Math.min(r[i][1], r[i - 1][1]); } for (let i = nu / 2 - 1; i >= 0; i--) { r[i][0] = Math.min(r[i][0], r[i + 1][0] + .004); r[i][1] = Math.min(r[i][1], r[i + 1][1]); } }
  for (let n = 0; n < 2; n++) { const old = rows.map(r => r.map(q => q.slice())); rows.forEach((r, j) => r.forEach((q, i) => { const a = old[Math.max(0, j - 1)][i], b = old[Math.min(nz, j + 1)][i], c = old[j][Math.max(0, i - 1)], e = old[j][Math.min(nu, i + 1)]; for (const k of [0, 1]) { const m = (a[k] + b[k] + c[k] + e[k]) / 4; if (i && i < nu || k) q[k] = k === 1 ? Math.max(q[k], q[k] * .5 + m * .5) : q[k] * .6 + m * .4; } })); }
  const p = [], uv = [], ix = []; rows.forEach((r, j) => r.forEach((q, i) => { p.push(q[0], q[1] + off, q[2]); uv.push(j / nz, i / nu); if (j < nz && i < nu) { const a = j * (nu + 1) + i, b = a + nu + 1; ix.push(a, b, a + 1, b, b + 1, a + 1); } })); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}
let mat = null;
export async function rugOf(B, base) { if (!B.rug) return null; mat ??= (async () => { const map = await tex(base + 't/carpet.webp', { srgb: true, aniso: 8 }), m = new THREE.MeshStandardMaterial({ map, roughness: .95, metalness: 0, side: THREE.DoubleSide }); m.defines = { ...m.defines, NO_SURF: 1 }; return m; })(); const m = new THREE.Mesh(B.rug, await mat); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; return m; }
