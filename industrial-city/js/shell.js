// Shaped sheet metal for the vehicles: a car body lofted along its length with real wheel arches,
// a curved bonnet, roof and screens; tyres with a tread and rims with spokes. All shapes are made
// once and shared by every car.
import { THREE, PI, clamp, lerp } from './core.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const memo = new Map();
const keep = (k, fn) => { let g = memo.get(k); if (!g) { g = fn(); g.userData.shared = true; memo.set(k, g); } return g; };
const sst = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// a box with softened edges in its true size (stretching one unit box would stretch the edges too)
export const rbox = (w, h, d, r) => { const m = Math.min(w, h, d); r = Math.min(r ?? 0.04, m * 0.45); return keep(['b', w.toFixed(3), h.toFixed(3), d.toFixed(3), r.toFixed(3)].join(), () => new RoundedBoxGeometry(w, h, d, m < 0.13 ? 1 : 2, r)); };

// rows of points into a surface; flip turns it inside out
function grid(rows, flip = false) {
  const p = [], uv = [], ix = [], n = rows[0].length;
  rows.forEach((r, j) => r.forEach((q, i) => { p.push(q[0], q[1], q[2]); uv.push(q[2] * 0.5, q[1] * 0.5 + q[0] * 0.3); }));
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; if (flip) ix.push(a, b, c, b, d, c); else ix.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
const mirror = (rows) => rows.map((r) => r.map(([x, y, z]) => [-x, y, z]));
// a patch and its mirror image, facing away from the point c (or towards it with s = -1)
const face = (rows, c, s = 1) => { const n = rows[0].length, A = rows[0][0], v = [0, 0, 0]; let d = 0; for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n - 1; i++) { const a = rows[j][i], b = rows[j + 1][i], e = rows[j][i + 1], f = rows[j + 1][i + 1], ux = f[0] - a[0], uy = f[1] - a[1], uz = f[2] - a[2], wx = e[0] - b[0], wy = e[1] - b[1], wz = e[2] - b[2]; v[0] = uy * wz - uz * wy; v[1] = uz * wx - ux * wz; v[2] = ux * wy - uy * wx; d += v[0] * ((a[0] + f[0]) / 2 - c[0]) + v[1] * ((a[1] + f[1]) / 2 - c[1]) + v[2] * ((a[2] + f[2]) / 2 - c[2]); } return grid(rows, d * s < 0); };
const both = (rows, c, s = 1) => [face(rows, c, s), face(mirror(rows), [-c[0], c[1], c[2]], s)];
const join = (L) => mergeGeometries(L.map((g) => { const q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') q.deleteAttribute(k); return q; }));

export const CAR = { W: 0.93, zF: 2.2, zW: 0.8, belt: 0.86, roofY: 1.6, bot: 0.22, axle: 1.38, arch: 0.42, wy: 0.34 };
// the painted lower body: sides with arches, bonnet, boot, nose and tail
export function carShell(van) {
  return keep('shell' + (van ? 'V' : ''), () => {
    const { W, zF, zW, belt, bot, axle, arch, wy } = CAR, zB = van ? -2.45 : -2.2, zR = van ? -0.36 : -1.2, tall = van ? 2.12 : 0;
    // stations along the car, close together where the arches and the ends are
    const Z = new Set([zB, zF, zW, zR]); for (let i = 0; i <= 10; i++) { const t = Math.sin((i / 10 - 0.5) * PI) * arch; Z.add(+(axle + t).toFixed(4)); Z.add(+(-axle + t).toFixed(4)); }
    for (const e of [0.02, 0.05, 0.1, 0.17, 0.26]) { Z.add(zF - e); Z.add(zB + e); } for (const z of [0.6, 0.2, -0.2, -0.6, 0.98, 0.9, 1.6, 1.9]) Z.add(z);
    const zs = [...Z].filter((z) => z >= zB && z <= zF).sort((a, b) => a - b);
    const wide = (z) => { const f = sst(zF - 0.62, zF, z), b = sst(zB + 0.42, zB, z); return W * (1 - 0.13 * f * f - (van ? 0.03 : 0.075) * b * b); };
    const high = (z) => (z >= zW ? lerp(0.845, 0.735, Math.pow((z - zW) / (zF - zW), 1.5)) - 0.12 * Math.pow(sst(zF - 0.26, zF, z), 2) : z <= zR ? (van ? tall - 0.05 * Math.pow(sst(zB + 0.12, zB, z), 2) : lerp(belt + 0.008, belt - 0.025, (zR - z) / (zR - zB)) - 0.05 * Math.pow(sst(zB + 0.16, zB, z), 2)) : belt);
    const low = (z) => { let y = bot + 0.05 * sst(zF - 0.3, zF, z) + 0.07 * sst(zB + 0.4, zB, z); for (const c of [axle, -axle]) { const d = Math.abs(z - c); if (d < arch) y = Math.max(y, wy + Math.sqrt(arch * arch - d * d)); } return y; };
    const flare = (z) => { let f = 0; for (const c of [axle, -axle]) f = Math.max(f, 1 - sst(arch * 0.9, arch * 1.45, Math.abs(z - c))); return f; };
    const sect = (z, open) => {
      const w = wide(z), h = high(z), y0 = Math.min(low(z), h - 0.05), fl = flare(z), P = [], side = Math.min(h, van && z <= zR ? h : 0.92);
      const X = (y) => { const t = (y - 0.22) / 0.64; const barrel = 1 - 0.055 * Math.pow(Math.abs(t - 0.55) * 1.55, 2.4), crease = 0.012 * Math.exp(-Math.pow((y - 0.735) / 0.03, 2)), scoop = 0.012 * Math.exp(-Math.pow((y - 0.43) / 0.09, 2)) * (1 - fl); return w * (van && y > 0.86 ? 0.972 - (y - 0.86) * 0.02 : barrel) + crease - scoop + 0.018 * fl * (1 - sst(0.72, 0.86, y)); };
      P.push([X(y0) - 0.05, y0 + 0.004, z]); P.push([X(y0) - 0.006, y0, z]);
      for (const k of [0.1, 0.25, 0.42, 0.58, 0.7, 0.79, 0.86, 0.92]) { const y = lerp(y0, side - 0.045, k); P.push([X(y), y, z]); }
      const e = van && z <= zR ? 0.09 : 0.05, xt = X(side - 0.045); // the shoulder rolls over into the bonnet
      for (const a of [0.2, 0.5, 0.8, 1]) { const q = a * PI / 2; P.push([xt - e * (1 - Math.cos(q)), side - 0.045 + 0.045 * Math.sin(q), z]); }
      if (open) return P;
      const xs = P[P.length - 1][0], crown = van && z <= zR ? 0.03 : z >= zW ? 0.055 * (1 - sst(zF - 0.35, zF, z)) + 0.012 : 0.02;
      for (const k of [0.82, 0.68, 0.62, 0.4, 0.2, 0]) { const ridge = z >= zW && !(van && z <= zR) ? 0.013 * Math.exp(-Math.pow((k - 0.65) / 0.06, 2)) * (1 - sst(zF - 0.4, zF, z)) : 0; P.push([xs * k, side + crown * (1 - k * k) + ridge, z]); }
      return P;
    };
    const L = [], run = (from, to, open) => { const r = zs.filter((z) => z >= from - 1e-6 && z <= to + 1e-6).map((z) => sect(z, open)); L.push(...both(r, [0, 0.4, (from + to) / 2])); return r; };
    const back = run(zB, zR, false); run(zR, zW, true); const front = run(zW, zF, false);
    // nose and tail are closed by pulling the last outline in on itself
    const cap = (ring0, dz, cy) => { const ring = [[0, ring0[0][1], ring0[0][2]], ...ring0], R = [1, 0.97, 0.9, 0.6, 0].map((k, i) => ring.map(([x, y, z]) => [x * k, lerp(cy, y, k), z + dz * [0, 0.55, 0.9, 1, 1][i]])); return R; };
    L.push(...both(cap(front[front.length - 1], 0.045, 0.5), [0, 0.4, 0])); L.push(...both(cap(back[0], van ? -0.02 : -0.035, van ? 1.2 : 0.55), [0, 0.6, 0]));
    // the wall under the screens
    for (const r of [front[0], back[back.length - 1]]) L.push(...both([r, r.map(([x, y, z]) => [x * 0.9, Math.min(y, bot + 0.04), z])], [0, 0.5, (zW + zR) / 2], -1));
    return toCreasedNormals(join(L), 0.62);
  });
}
// dark insides of the wheel arches and the flat floor
export function carUnder(van) {
  return keep('under' + (van ? 'V' : ''), () => {
    const { W, axle, arch, wy, zF } = CAR, L = [], zB = van ? -2.45 : -2.2;
    for (const c of [axle, -axle]) { const r = []; for (let i = 0; i <= 14; i++) { const a = (i / 14) * PI; r.push([[0.52, wy + Math.sin(a) * (arch + 0.004), c - Math.cos(a) * (arch + 0.004)], [W - 0.035, wy + Math.sin(a) * (arch + 0.004), c - Math.cos(a) * (arch + 0.004)]]); } L.push(...both(r, [0.7, wy - 0.1, c], -1)); const w = []; for (let i = 0; i <= 14; i++) { const a = (i / 14) * PI; w.push([[0.52, 0.2, c - Math.cos(a) * arch], [0.52, wy + Math.sin(a) * arch, c - Math.cos(a) * arch]]); } L.push(...both(w, [0, wy, c])); }
    const f = new THREE.BoxGeometry(1.04, 0.05, zF - zB - 0.24); f.translate(0, 0.215, (zF + zB) / 2); L.push(f);
    const m = new THREE.BoxGeometry(1.76, 0.05, 2 * (axle - arch) - 0.02); m.translate(0, 0.215, 0); L.push(m);
    return join(L);
  });
}
// roof skin with rounded cant rails; z0 rear, z1 front
export function carRoof(z0, z1, van) {
  return keep(['roof', z0, z1, van].join(), () => {
    const rows = [], L = z1 - z0, y0 = CAR.roofY; for (let j = 0; j <= 10; j++) { const v = j / 10, z = lerp(z0 - 0.02, z1 + 0.05, v), arc = 0.045 * (1 - Math.pow(Math.abs(v - 0.45) * 1.9, 2.4)), r = [[0.772, y0 - 0.035, z], [0.812, y0 - 0.028, z], [0.822, y0 - 0.004, z]]; for (const k of [0.98, 0.93, 0.8, 0.6, 0.35, 0]) r.push([0.815 * k, y0 + 0.02 + (arc + 0.012) * (1 - k * k * k), z + (v > 0.5 ? 0.05 : -0.04) * (1 - k * k) * Math.pow(Math.abs(v - 0.5) * 2, 2)]); rows.push(r); }
    const C = [0, y0 - 0.3, (z0 + z1) / 2], top = both(rows, C), under = both(rows.map((r) => [r[0], [0, r[0][1] + 0.01, r[8][2]]]), [0, y0 + 1, (z0 + z1) / 2]), e = []; for (const r of [rows[0], rows[10]]) e.push(...both([r, r.map(([x, , z]) => [x, y0 - 0.034, z])], C));
    return toCreasedNormals(join([...top, ...under, ...e]), 0.7);
  });
}
// a curved screen between the scuttle (z0) and the roof (z1), bulging by b
export function carScreen(z0, z1, b) {
  return keep(['scr', z0, z1, b].join(), () => { const rows = []; for (let j = 0; j <= 5; j++) { const v = j / 5, y = lerp(CAR.belt - 0.005, CAR.roofY - 0.012, v), r = []; for (let i = 0; i <= 10; i++) { const u = i / 5 - 1; r.push([u * lerp(0.835, 0.775, v), y, lerp(z0, z1, v) + b * (1 - u * u) + b * 0.35 * Math.sin(v * PI)]); } rows.push(r); } return grid(rows, z1 > z0 ? true : false); });
}

// ---------------------------------------------------------------- wheels: unit radius, axle along x, w = width / radius
export function tyreGeo(w) {
  const k = w.toFixed(2); return keep('tyre' + k, () => {
    const h = w / 2, P = [[0.6, -h * 0.86], [0.78, -h * 1.04], [0.95, -h * 0.94], [1, -h * 0.62], [1, -h * 0.3], [0.97, -h * 0.26], [1, -h * 0.22], [1, h * 0.22], [0.97, h * 0.26], [1, h * 0.3], [1, h * 0.62], [0.95, h * 0.94], [0.78, h * 1.04], [0.6, h * 0.86]].map(([r, y]) => new THREE.Vector2(r, y));
    return toCreasedNormals(new THREE.LatheGeometry(P, 22).rotateZ(-PI / 2), 0.7);
  });
}
export function rimGeo(w, big) {
  const k = w.toFixed(2) + (big ? 'b' : ''); return keep('rim' + k, () => {
    const h = w / 2, L = [], lip = (r) => new THREE.LatheGeometry(r.map(([a, b]) => new THREE.Vector2(a, b)), 20).rotateZ(-PI / 2);
    for (const s of [1, -1]) { // both faces: whichever side is outside looks right
      const q = [[0.62, h * 0.86 * s], [0.6, h * 0.94 * s], [0.56, h * 0.9 * s], [0.53, h * 0.35 * s], [0.3, h * 0.2 * s]]; L.push(lip(s > 0 ? q.slice().reverse() : q));
      if (big) { // a truck's dished wheel with a ring of nuts
        const d = [[0.52, h * 0.3 * s], [0.4, h * 0.62 * s], [0.26, h * 0.66 * s], [0.24, h * 0.95 * s], [0.12, h * 1.04 * s], [0, h * 1.04 * s]]; L.push(lip(s > 0 ? d.slice().reverse() : d));
        for (let i = 0; i < 8; i++) { const a = (i / 8) * 2 * PI, c = new THREE.CylinderGeometry(0.028, 0.028, h * 0.16, 6).rotateZ(PI / 2); c.translate(h * 0.7 * s, Math.cos(a) * 0.33, Math.sin(a) * 0.33); L.push(c); }
      } else {
        for (let i = 0; i < 5; i++) for (const o of [-0.13, 0.13]) { const a = (i / 5) * 2 * PI + o, b = new THREE.CylinderGeometry(0.052, 0.036, 0.44, 6).scale(h * 2.4, 1, 1); b.rotateZ(s * 0.12); b.translate(h * 0.66 * s, 0.33, 0); b.rotateX(a); L.push(b); }
        const c = new THREE.CylinderGeometry(0.12, 0.15, h * 0.34, 12).rotateZ(-s * PI / 2); c.translate(h * 0.74 * s, 0, 0); L.push(c);
      }
    }
    return toCreasedNormals(join(L), 0.6);
  });
}
// the wheels of a truck that stays where it is: fewer facets, and a rim only on the side that shows (s = 1 or -1)
export function truckTyreGeo(w, low) {
  return keep('ttyre' + w.toFixed(2) + (low ? 'l' : ''), () => {
    const h = w / 2, P = (low ? [[0.6, -h * 0.9], [0.96, -h], [1, -h * 0.5], [1, h * 0.5], [0.96, h], [0.6, h * 0.9]] : [[0.6, -h * 0.86], [0.78, -h * 1.04], [0.95, -h * 0.94], [1, -h * 0.6], [1, h * 0.6], [0.95, h * 0.94], [0.78, h * 1.04], [0.6, h * 0.86]]).map(([r, y]) => new THREE.Vector2(r, y));
    return toCreasedNormals(new THREE.LatheGeometry(P, low ? 14 : 18).rotateZ(-PI / 2), 0.7);
  });
}
export function truckRimGeo(w, s, low) {
  return keep('trim' + w.toFixed(2) + s + (low ? 'l' : ''), () => {
    const h = w / 2, L = [], P = [[0.62, 0.86], [0.55, 0.9], [0.52, 0.34], [0.4, 0.62], [0.26, 0.66], [0.23, 0.98], [0, 1.02]].map(([r, y]) => new THREE.Vector2(r, y * h * s)); if (s > 0) P.reverse();
    L.push(new THREE.LatheGeometry(P, low ? 12 : 16).rotateZ(-PI / 2));
    if (!low) for (let i = 0; i < 8; i++) { const a = (i / 8) * 2 * PI, c = new THREE.CylinderGeometry(0.03, 0.03, h * 0.16, 5).rotateZ(PI / 2); c.translate(h * 0.7 * s, Math.cos(a) * 0.33, Math.sin(a) * 0.33); L.push(c); }
    return toCreasedNormals(join(L), 0.6);
  });
}
// brake disc and the dark back of the wheel
export function discGeo(w) { return keep('disc' + w.toFixed(2), () => { const L = [new THREE.CylinderGeometry(0.44, 0.44, w * 0.12, 14).rotateZ(PI / 2)]; return join(L); }); }
// a flat side panel standing in the y-z plane, z0..z1 by y0..y1, with a round wheel arch of radius R cut round the origin
export function archPanel(z0, z1, y0, y1, R, d) {
  return keep('arch' + [z0, z1, y0, y1, R, d].map((v) => v.toFixed(2)).join('_'), () => {
    const S = new THREE.Shape(), b = Math.abs(y0) < R ? Math.asin(y0 / R) : 0, hx = Math.cos(b) * R;
    S.moveTo(z0, y1); S.lineTo(z0, y0);
    if (-hx > z0) S.lineTo(-hx, y0);
    S.absarc(0, 0, R, PI - b, b, true);
    S.lineTo(z1, y0); S.lineTo(z1, y1); S.closePath();
    const g = new THREE.ExtrudeGeometry(S, { depth: d, bevelEnabled: false, curveSegments: 14 }); g.translate(0, 0, -d / 2); g.rotateY(-PI / 2); return g;
  });
}
