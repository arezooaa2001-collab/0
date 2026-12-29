// Turns a list of soft blobs (capsules, ellipsoids, boxes, rings) into one smooth mesh with colours
// and bone weights. Used for things nobody modelled beforehand: whatever a wish asks for, plus
// tentacles, worms, statues and odd rocks.
import * as THREE from '../vendor/three.js';
import { extend } from './globals.js';
import { clamp, makeNoise } from '../core/util.js';

const noise = makeNoise(77), E = new THREE.Euler(), QT = new THREE.Quaternion(), V = new THREE.Vector3();
const n3 = (x, y, z) => noise.n2(x + y * .71, z - y * .53) + noise.n2(y * 1.3 + 9, x * .8 - z * .6 + 4) * .6;

function prep(p) {
  const o = { ...p }; o.k = p.k ?? .12; o.c = Array.isArray(p.c) ? new THREE.Color().setRGB(...p.c) : new THREE.Color(p.c ?? 0x888888); o.sub = p.op === 'sub'; o.gi = p.gi ?? 0; o.em = p.em ?? 0;
  if (o.s === 'cap') { const [ax, ay, az] = p.a, [bx, by, bz] = p.b; o.bax = bx - ax; o.bay = by - ay; o.baz = bz - az; o.l2 = o.bax ** 2 + o.bay ** 2 + o.baz ** 2 || 1e-6; const m = Math.max(p.ra, p.rb ?? p.ra); o.lo = [Math.min(ax, bx) - m, Math.min(ay, by) - m, Math.min(az, bz) - m]; o.hi = [Math.max(ax, bx) + m, Math.max(ay, by) + m, Math.max(az, bz) + m]; o.rb = p.rb ?? p.ra; }
  else { const r = p.s === 'tor' ? [p.R + p.r, p.R + p.r, p.R + p.r] : p.r, m = Math.hypot(...r) * (p.rot ? 1 : 0); o.lo = p.p.map((v, i) => v - Math.max(m, r[i])); o.hi = p.p.map((v, i) => v + Math.max(m, r[i])); if (p.rot) o.inv = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromEuler(E.set(...p.rot))).transpose().elements.slice(); }
  return o;
}
function dist(o, x, y, z) {
  if (o.s === 'cap') { const px = x - o.a[0], py = y - o.a[1], pz = z - o.a[2], t = clamp((px * o.bax + py * o.bay + pz * o.baz) / o.l2); return Math.hypot(px - o.bax * t, py - o.bay * t, pz - o.baz * t) - (o.ra + (o.rb - o.ra) * t); }
  let a = x - o.p[0], b = y - o.p[1], c = z - o.p[2]; if (o.inv) { const m = o.inv, q = m[0] * a + m[3] * b + m[6] * c, w = m[1] * a + m[4] * b + m[7] * c; c = m[2] * a + m[5] * b + m[8] * c; a = q; b = w; }
  if (o.s === 'ell') { const [rx, ry, rz] = o.r, k0 = Math.hypot(a / rx, b / ry, c / rz), k1 = Math.hypot(a / (rx * rx), b / (ry * ry), c / (rz * rz)); return k1 < 1e-6 ? -Math.min(rx, ry, rz) : k0 * (k0 - 1) / k1; }
  if (o.s === 'box') { const rd = o.rd ?? .05, qx = Math.abs(a) - o.r[0] + rd, qy = Math.abs(b) - o.r[1] + rd, qz = Math.abs(c) - o.r[2] + rd; return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - rd; }
  const q = Math.hypot(a, c) - o.R; return Math.hypot(q, b) - o.r;
}

export function meshSDF(list, o = {}) {
  const P = list.map(prep), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], nz = o.noise ?? 0, nf = o.nf ?? 1; for (const p of P) if (!p.sub) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p.lo[i]); hi[i] = Math.max(hi[i], p.hi[i]); }
  const sp = hi.map((h, i) => h - lo[i]), res = o.res ?? 44, st = Math.max(...sp) / res, pad = st * 2 + nz; for (let i = 0; i < 3; i++) { lo[i] -= pad; hi[i] += pad; } const N = lo.map((l, i) => Math.max(4, Math.ceil((hi[i] - l) / st) + 1)); const [nx, ny, nzz] = N;
  const field = (x, y, z) => { let d = 1e3; for (const p of P) { if (p.sub) continue; const e = dist(p, x, y, z), h = clamp(.5 + .5 * (d - e) / p.k); d = d + (e - d) * h - p.k * h * (1 - h); } for (const p of P) if (p.sub) { const e = -dist(p, x, y, z), h = clamp(.5 - .5 * (d - e) / p.k); d = d + (e - d) * h + p.k * h * (1 - h); } if (nz && d < nz * 3) d += n3(x * nf, y * nf, z * nf) * nz; return d; };
  // coarse skip: only parts whose box is close matter, so evaluate the grid straight away
  const F = new Float32Array(nx * ny * nzz); for (let k = 0; k < nzz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) F[(k * ny + j) * nx + i] = field(lo[0] + i * st, lo[1] + j * st, lo[2] + k * st);
  const id = new Int32Array(F.length).fill(-1), pos = []; const cr = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]], g = new Float32Array(8);
  for (let k = 0; k < nzz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { let m = 0; for (let c = 0; c < 8; c++) { const v = F[((k + (c >> 2)) * ny + j + ((c >> 1) & 1)) * nx + i + (c & 1)]; g[c] = v; if (v < 0) m |= 1 << c; } if (m === 0 || m === 255) continue; let x = 0, y = 0, z = 0, n = 0; for (const [a, b] of cr) { if ((g[a] < 0) === (g[b] < 0)) continue; const t = g[a] / (g[a] - g[b]); x += (a & 1) + ((b & 1) - (a & 1)) * t; y += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; z += (a >> 2) + ((b >> 2) - (a >> 2)) * t; n++; } id[(k * ny + j) * nx + i] = pos.length / 3; pos.push(lo[0] + (i + x / n) * st, lo[1] + (j + y / n) * st, lo[2] + (k + z / n) * st); }
  const X = [], at = (i, j, k) => id[(k * ny + j) * nx + i], quad = (a, b, c, d, f) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (f) X.push(a, b, c, a, c, d); else X.push(a, c, b, a, d, c); };
  for (let k = 1; k < nzz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const v = F[(k * ny + j) * nx + i] < 0; if (v !== (F[(k * ny + j) * nx + i + 1] < 0)) quad(at(i, j - 1, k - 1), at(i, j, k - 1), at(i, j, k), at(i, j - 1, k), v); if (v !== (F[(k * ny + j + 1) * nx + i] < 0)) quad(at(i - 1, j, k - 1), at(i - 1, j, k), at(i, j, k), at(i, j, k - 1), v); if (v !== (F[((k + 1) * ny + j) * nx + i] < 0)) quad(at(i - 1, j - 1, k), at(i, j - 1, k), at(i, j, k), at(i - 1, j, k), v); }
  const n = pos.length / 3, Nn = new Float32Array(n * 3), C = new Float32Array(n * 3), EM = new Float32Array(n), SI = new Uint16Array(n * 4), SW = new Float32Array(n * 4), e = st * .5, soft = o.soft ?? st * 2.2; const W = [];
  for (let v = 0; v < n; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2]; let a = field(x + e, y, z) - field(x - e, y, z), b = field(x, y + e, z) - field(x, y - e, z), c = field(x, y, z + e) - field(x, y, z - e); const l = Math.hypot(a, b, c) || 1; Nn[v * 3] = a / l; Nn[v * 3 + 1] = b / l; Nn[v * 3 + 2] = c / l;
    let ws = 0, r = 0, gg = 0, bb = 0, em = 0; W.length = 0; for (const p of P) { if (p.sub) continue; const d = Math.max(0, dist(p, x, y, z)), w = Math.exp(-d / (st * .55)) + 1e-9, w2 = Math.exp(-d / soft) + 1e-9; ws += w; r += p.c.r * w; gg += p.c.g * w; bb += p.c.b * w; em += p.em * w; const q = W.find(k => k[0] === p.gi); if (q) q[1] = Math.max(q[1], w2); else W.push([p.gi, w2]); } C[v * 3] = r / ws; C[v * 3 + 1] = gg / ws; C[v * 3 + 2] = bb / ws; EM[v] = em / ws; W.sort((p, q) => q[1] - p[1]); let t = 0; for (let i = 0; i < 4 && i < W.length; i++) t += W[i][1]; for (let i = 0; i < 4 && i < W.length; i++) { SI[v * 4 + i] = W[i][0]; SW[v * 4 + i] = W[i][1] / t; }
  }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('normal', new THREE.BufferAttribute(Nn, 3)); G.setAttribute('color', new THREE.BufferAttribute(C, 3)); G.setAttribute('aEm', new THREE.BufferAttribute(EM, 1)); if (o.skin) { G.setAttribute('skinIndex', new THREE.BufferAttribute(SI, 4)); G.setAttribute('skinWeight', new THREE.BufferAttribute(SW, 4)); } G.setIndex(X); G.computeBoundingSphere(); G.computeBoundingBox(); return G;
}

// surface looks: rock, skin, fur, metal, stone, gel, wood, plain
export function sdfMaterial(kind = 'skin', o = {}) {
  const P = { rock: [.92, 0, 1.1, .5], stone: [.85, 0, .6, .8], skin: [.52, 0, .5, 2.6], fur: [.95, 0, .9, 7], metal: [.26, .95, .12, .6], chrome: [.05, 1, 0, 1], gold: [.22, 1, .1, .7], gel: [.06, 0, .05, 1], wood: [.8, 0, .6, 1.4], plain: [.5, 0, 0, 1], cloth: [.95, 0, .25, 9], slime: [.12, 0, .25, 1.2], ice: [.06, 0, .3, .7], lava: [.9, 0, 1, .7] }[kind] ?? [.6, 0, .4, 2];
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: o.rough ?? P[0], metalness: o.metal ?? P[1], transparent: o.a != null && o.a < 1, opacity: o.a ?? 1 }); if (o.nosurf) m.defines = { ...(m.defines ?? {}), NO_SURF: 1 }; const fine = kind === 'stone' || kind === 'rock'; if (fine) m.defines = { ...(m.defines ?? {}), FINE: 1 };
  return extend(m, 'sdf' + kind + (o.nosurf ? 'n' : '') + (o.moss ? 'm' : ''), sh => { sh.uniforms.uMs = { value: o.moss ?? 0 };
    sh.uniforms.uDt = { value: new THREE.Vector4(P[2], P[3] * (o.dscale ?? 1), kind === 'lava' ? 1 : 0, kind === 'fur' ? 1 : 0) }; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aEm; varying float vEm; varying vec3 vOp, vOn;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vEm = aEm; vOp = position; vOn = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uDt; uniform float uMs; varying float vEm; varying vec3 vOp, vOn;').replace('#include <color_fragment>', `#include <color_fragment>
      vec3 dw = pow(abs(normalize(vOn)), vec3(4.)); dw /= dw.x + dw.y + dw.z; vec3 dq = vOp * uDt.y; vec4 dn = texture2D(tCl, dq.zy * .21) * dw.x + texture2D(tCl, dq.xz * .21) * dw.y + texture2D(tCl, dq.xy * .21) * dw.z; vec4 dn2 = texture2D(tCl, dq.zy * .83 + .3) * dw.x + texture2D(tCl, dq.xz * .83 + .3) * dw.y + texture2D(tCl, dq.xy * .83 + .3) * dw.z; float dh = dn.r * .5 + dn2.b * .5; diffuseColor.rgb *= mix(1., .55 + .9 * dh, min(1., uDt.x * .75)); float cav = smoothstep(.05, .35, dn.a); diffuseColor.rgb *= mix(1., .72 + .28 * cav, uDt.x * .5);
      float gn = .5;
      #ifdef FINE
      vec3 d3 = dq * 3.7 + .41; vec4 dn3 = texture2D(tCl, d3.zy) * dw.x + texture2D(tCl, d3.xz) * dw.y + texture2D(tCl, d3.xy) * dw.z; gn = dn3.b * .6 + dn3.r * .4; diffuseColor.rgb *= .30 + 1.4 * gn * gn + .35 * gn; float ms = uMs * smoothstep(.49, .62, dn.r * .55 + dn3.r * .3 + vOn.y * .16 + (1. - cav) * .08); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.045, .07, .018), vec3(.13, .15, .05), gn), ms * .8);
      #endif`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 sx = dFdx(vViewPosition), sy = dFdy(vViewPosition); vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float dt = dot(sx, r1); float bh = (dn.r * .7 + dn2.b * .3 + gn * .22) * uDt.x * .06 / max(.3, sqrt(uDt.y)); vec3 gr = sign(dt) * (dFdx(bh) * r1 + dFdy(bh) * r2); normal = normalize(abs(dt) * normal + gr); }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vColor * vEm * 5. * (uDt.z > .5 ? smoothstep(.35, .7, dh) * 2. : 1.);');
  });
}
export function sdfMesh(list, kind, o = {}) { const m = new THREE.Mesh(meshSDF(list, o), sdfMaterial(kind, o)); m.castShadow = m.receiveShadow = true; return m; }
