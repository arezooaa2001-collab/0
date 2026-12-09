import { THREE, G, rand, PI, clamp, damp, smooth, seeded } from './core.js';
import { M, paint } from './materials.js';
import { box, pipe, colBox, addGlow } from './build.js';
import { removeColliders } from './cars.js';
import { addEmitter, emit } from './particles.js';
import { Audio } from './audio.js';

// ---------------------------------------------------------------------------------------------
// Halls you can go into: walls with real openings, a floor at dock height, a roof, lights, and
// roller shutters that roll up into their drum when you press the button beside them (outside or
// inside). Inside: pallet racking with goods, or a cold room with frost and mist.
// ---------------------------------------------------------------------------------------------
let slatImg = null;
function slatTexture() {
  if (!slatImg) {
    const c = document.createElement('canvas'); c.width = 64; c.height = 64;
    const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 64);
    gr.addColorStop(0, '#9aa0a6'); gr.addColorStop(0.15, '#e6e9ec'); gr.addColorStop(0.55, '#c3c8cd'); gr.addColorStop(0.85, '#8b9197'); gr.addColorStop(1, '#5d6268');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 62, 64, 2);
    slatImg = c;
  }
  const t = new THREE.CanvasTexture(slatImg);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = G.maxAniso || 4;
  return t;
}

// o: { x, z, w, d, h, wall, band, bandH, roof, floorY, front (+1: doors in the +z face, -1: in the -z face),
//      doors: [{ dx, w, h }], kind: 'store' | 'cold' | 'rail', name, seed, skip: [[x0, z0, x1, z1]] (keep clear inside) }
export function hall(K, o) {
  const B = K.B, { x, z, w, d, h } = o, T = 0.3, fy = o.floorY || 0, f = o.front || 1;
  const zf = z + (f * d) / 2, zb = z - (f * d) / 2, zfc = zf - (f * T) / 2;
  const wall = o.wall, band = o.band, bandH = o.bandH || 1.2;
  const piece = (w2, d2, cx, cz) => {
    box(B, wall, w2, h, d2, cx, 0, cz, 0, { col: true });
    if (band) box(B, band, w2 + 0.06, bandH, d2 + 0.06, cx, 0, cz);
  };
  // back and side walls
  piece(w, T, x, zb + (f * T) / 2);
  for (const e of [-1, 1]) piece(T, d, x + e * (w / 2 - T / 2), z);
  // the front, in pieces round the door openings, with lintels over them
  const ops = o.doors.map((q) => ({ a: x + q.dx - q.w / 2, b: x + q.dx + q.w / 2, q })).sort((p, q) => p.a - q.a);
  let cur = x - w / 2;
  for (const op of ops) {
    if (op.a - cur > 0.02) piece(op.a - cur, T, (cur + op.a) / 2, zfc);
    const top = fy + op.q.h;
    box(B, wall, op.b - op.a, h - top, T, (op.a + op.b) / 2, top, zfc, 0, { col: true });
    cur = op.b;
  }
  if (x + w / 2 - cur > 0.02) piece(x + w / 2 - cur, T, (cur + x + w / 2) / 2, zfc);
  // floor at dock height (it runs out under the doorways to the outer face), roof
  const iz0 = Math.min(zb + f * T, zf), iz1 = Math.max(zb + f * T, zf);
  if (fy > 0.01) box(B, o.floor || M.concrete, w - 2 * T, fy, iz1 - iz0, x, 0, (iz0 + iz1) / 2, 0, { col: true, cast: false });
  else box(B, o.floor || M.concrete, w - 2 * T, 0.03, iz1 - iz0, x, 0, (iz0 + iz1) / 2, 0, { cast: false });
  box(B, o.roof || M.sheetGrey, w + 0.8, 0.4, d + 0.8, x, h, z);
  colBox(x, z, w / 2 + 0.4, d / 2 + 0.4, h, h + 0.4);
  // roof trusses and lights inside
  const truss = paint(0x5d646c, 0.5, 0.6);
  for (let tx = x - w / 2 + 4; tx < x + w / 2 - 2; tx += 6) { box(B, truss, 0.25, 0.5, d - 2 * T, tx, h - 0.55, z, 0, { cast: false }); box(B, truss, 0.12, 0.12, d - 2 * T, tx, h - 1.1, z, 0, { cast: false }); }
  const lampMat = o.kind === 'cold' ? (G._coldLamp || (G._coldLamp = new THREE.MeshStandardMaterial({ color: 0xe8f4ff, emissive: 0xbfe2ff, emissiveIntensity: 1.2 }))) : (G._hallLamp || (G._hallLamp = new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xffe6b0, emissiveIntensity: 1.1 })));
  const nl = Math.max(1, Math.round(w / 9)), nr = Math.max(1, Math.round(d / 8));
  for (let i = 0; i < nl; i++) for (let j = 0; j < nr; j++) {
    const lx = x - w / 2 + (w * (i + 0.5)) / nl, lz = z - d / 2 + (d * (j + 0.5)) / nr;
    box(B, lampMat, 1.6, 0.08, 0.26, lx, h - 1.3, lz, 0, { cast: false });
    pipe(B, M.darkSteel, lx, h - 0.3, lz, lx, h - 1.22, lz, 0.015, 4, { cast: false });
    if ((i + j) % 2 === 0) addGlow(K.group, lx, h - 1.45, lz, 1.8, o.kind === 'cold' ? 0xcfe8ff : 0xffe2b0);
  }
  // the inside, kept clear of the doorways
  const inner = { x0: x - w / 2 + T, x1: x + w / 2 - T, z0: Math.min(zb, zf) + T, z1: Math.max(zb, zf) - T, fy, h, kind: o.kind, name: o.name, front: f, zf };
  (K.halls || (K.halls = [])).push(inner);
  if (o.kind) fillHall(K, inner, o);
  // the roller shutters
  const doors = o.doors.map((q) => shutter(K, x + q.dx, zf, zfc, q.w, q.h, fy, f, o));
  if (!K.hallTick) {
    K.hallTick = true;
    K.anim.push((dt, t) => hallsTick(K, dt, t));
  }
  return { inner, doors };
}

function shutter(K, cx, zf, zfc, w, hgt, fy, f, o) {
  const B = K.B, top = fy + hgt;
  // drum housing over the opening, guide rails each side
  box(B, M.darkSteel, w + 0.5, 0.55, 0.55, cx, top + 0.02, zf + f * 0.3);
  for (const e of [-1, 1]) box(B, M.darkSteel, 0.14, hgt, 0.2, cx + e * (w / 2 + 0.07), fy, zf + f * 0.1);
  const tex = slatTexture();
  const mat = new THREE.MeshStandardMaterial({ map: tex, color: o.shutterColor || 0xd8dde2, roughness: 0.45, metalness: 0.55 });
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat); m.castShadow = true; m.receiveShadow = true;
  K.group.add(m); K.disposables && K.disposables.push(m.geometry, mat, tex);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), M.hazard); bar.castShadow = true; K.group.add(bar);
  K.disposables && K.disposables.push(bar.geometry);
  // a push-button box beside the door, outside and inside
  const side = cx + w / 2 + 0.45;
  for (const s of [1, -1]) {
    const bz = zf + f * s * 0.24;
    box(B, paint(0xf2b705, 0.5, 0.2), 0.26, 0.4, 0.12, side, fy + 1.15, bz, 0, { cast: false });
    box(B, M.greenLight, 0.07, 0.07, 0.04, side, fy + 1.4, bz + f * s * 0.07, 0, { cast: false });
    box(B, M.redLight, 0.07, 0.07, 0.04, side, fy + 1.22, bz + f * s * 0.07, 0, { cast: false });
  }
  const D = { cx, zf, zfc, w, hgt, fy, f, top, m, bar, mat, tex, k: 0, want: 0, col: null, kind: o.kind };
  const setCol = (on) => {
    if (on && !D.col) { D.col = colBox(cx, zfc, w / 2, 0.22, fy, top); D.col.tag = 'door'; }
    else if (!on && D.col) removeColliders([D.col]);
  };
  D.setCol = setCol;
  setCol(true);
  D.toggle = () => {
    D.want = D.want > 0.5 ? 0 : 1; D.hold = 0;
    Audio.near('hydraulic', cx, zf, 30); Audio.near('door', cx, zf, 30);
    if (D.want) setCol(false);
  };
  const label = () => (D.want > 0.5 ? 'بستن در کرکره‌ای' : 'باز کردن در کرکره‌ای');
  K.uses = K.uses || [];
  K.uses.push({ x: side + 0.35, z: zf + f * 1.0, y: fy, r: 1.6, label, go: D.toggle, carryOk: true });
  K.uses.push({ x: side + 0.35, z: zf - f * 1.1, y: fy, r: 1.6, label, go: D.toggle, carryOk: true });
  (K.shutters || (K.shutters = [])).push(D);
  place(D);
  return D;
}
function place(D) {
  const open = smooth(D.k), hv = Math.max(0.06, D.hgt * (1 - open) + 0.06);
  D.m.scale.set(D.w + 0.06, hv, 0.07);
  D.m.position.set(D.cx, D.top - hv / 2, D.zfc + D.f * 0.12);
  D.tex.repeat.set(1, hv / 0.24); D.tex.offset.y = -hv / 0.24;
  D.bar.scale.set(D.w + 0.04, 0.09, 0.11); D.bar.position.set(D.cx, D.top - hv - 0.03, D.zfc + D.f * 0.12);
  D.m.visible = hv > 0.1;
}
// someone or something standing in a doorway: the shutter waits for them
function inDoorway(D) {
  const pts = [G.player && G.player.pos, ...G.npcs.map((w) => w.pos)];
  for (const q of pts) if (q && Math.abs(q.x - D.cx) < D.w / 2 + 0.3 && Math.abs(q.z - D.zfc) < 0.7 && q.y < D.top) return true;
  for (const v of (G.zone && G.zone.drivables) || []) { const p = v.g.position; if (Math.abs(p.x - D.cx) < D.w / 2 + 1.2 && Math.abs(p.z - D.zfc) < 2.2) return true; }
  return false;
}
const _breathT = { t: 0 };
function hallsTick(K, dt, t) {
  for (const D of K.shutters || []) {
    const k0 = D.k;
    if (D.want < D.k && inDoorway(D)) { if (!D.warned && G.ui) { D.warned = true; } }
    else if (D.want !== D.k) D.k = D.want > D.k ? Math.min(D.want, D.k + dt / 3.2) : Math.max(D.want, D.k - dt / 3.6);
    if (D.k !== k0) place(D);
    if (D.want === 0 && D.k < 0.02) D.setCol(true);
  }
  // cold: your breath steams in the cold room
  const p = G.player; if (!p) return;
  const H = (K.halls || []).find((q) => q.kind === 'cold' && p.pos.x > q.x0 && p.pos.x < q.x1 && p.pos.z > q.z0 && p.pos.z < q.z1 && p.pos.y < q.h);
  if (H) {
    if ((_breathT.t -= dt) <= 0) { _breathT.t = rand(1.2, 2.0); const a = p.facing; emit.steam(p.pos.x + Math.sin(a) * 0.3, p.pos.y + 1.62, p.pos.z + Math.cos(a) * 0.3, 0.06); }
    if (!K._inCold) { K._inCold = true; G.ui && G.ui.toast('داخل سردخانه: دمای هوا ۱۸- درجه! نفست بخار می‌کند.', 'radio', 'سردخانه', 3600); }
  } else K._inCold = false;
}

// ---------------------------------------------------------------------------------------------
// what is inside
function fillHall(K, I, o) {
  const B = K.B, r = seeded(o.seed || 7), fy = I.fy;
  const clear = (x0, z0, x1, z1) => (o.skip || []).some((s) => x1 > s[0] && x0 < s[2] && z1 > s[1] && z0 < s[3]);
  const up = paint(o.kind === 'cold' ? 0x9aa6b2 : 0x1f4f9a, 0.55, 0.55), beam = paint(0xf07a10, 0.5, 0.4);
  const loads = o.kind === 'cold'
    ? [paint(0xf2f4f6, 0.6, 0.02), paint(0xd7e6f2, 0.55, 0.02), paint(0x9cc4e4, 0.6, 0.05), M.cardboard]
    : [M.cardboard, paint(0xd9d2c3, 0.75, 0.02), paint(0x2f6fc0, 0.6, 0.05), paint(0xc8322e, 0.6, 0.05), paint(0x5a7a3a, 0.7, 0.05)];
  const levels = Math.max(2, Math.min(4, Math.floor((I.h - fy - 1.6) / 1.7)));
  // racks run along x in rows; the strip just inside the doors stays open for walking and forklifts
  const depth = 1.1, aisle = 3.2, len = I.x1 - I.x0 - 2.4;
  const back = I.front > 0 ? I.z0 : I.z1, dirIn = I.front > 0 ? 1 : -1;   // from the back wall towards the doors
  const stopAt = I.front > 0 ? I.z1 - 4.2 : I.z0 + 4.2;
  const rows = [];
  let zr = back + dirIn * (depth / 2 + 0.25);
  rows.push(zr);
  zr += dirIn * (depth / 2 + aisle + depth / 2);
  while ((dirIn > 0 ? zr + depth * 1.5 < stopAt : zr - depth * 1.5 > stopAt)) { rows.push(zr, zr + dirIn * depth); zr += dirIn * (depth * 2 + aisle); }
  const xa = I.x0 + 1.2, xb = I.x0 + 1.2 + len;
  for (const rz of rows) {
    if (clear(xa, rz - depth, xb, rz + depth)) continue;
    const bays = Math.max(1, Math.round(len / 2.7)), bw = len / bays;
    for (let i = 0; i <= bays; i++) for (const e of [-1, 1]) box(B, up, 0.09, levels * 1.6 + 0.25, 0.09, xa + i * bw, fy, rz + (e * depth) / 2, 0);
    for (let i = 0; i <= bays; i += 2) for (let l = 0; l < levels; l++) box(B, up, 0.04, 0.04, depth, xa + i * bw, fy + 0.8 + l * 1.6, rz, 0, { cast: false });
    for (let l = 0; l < levels; l++) {
      const y = fy + 0.12 + l * 1.6;
      if (l > 0) for (const e of [-1, 1]) box(B, beam, len, 0.12, 0.06, (xa + xb) / 2, y, rz + (e * depth) / 2, 0);
      for (let i = 0; i < bays; i++) for (const k of [-0.25, 0.25]) {
        if (r() < (l === 0 ? 0.25 : 0.15)) continue;
        const px = xa + (i + 0.5) * bw + k * bw, py = y + (l > 0 ? 0.12 : -0.1);
        box(B, M.wood, bw * 0.44, 0.14, depth - 0.12, px, py, rz, 0, { cast: false });
        const lh = 0.45 + r() * 0.75, mat = loads[Math.floor(r() * loads.length)];
        box(B, mat, bw * 0.42, lh, depth - 0.18, px, py + 0.14, rz);
        if (r() < 0.4) box(B, mat, bw * 0.3, 0.3 + r() * 0.3, depth - 0.3, px + (r() - 0.5) * 0.2, py + 0.14 + lh, rz);
      }
    }
    colBox((xa + xb) / 2, rz, len / 2 + 0.06, depth / 2 + 0.06, fy, fy + levels * 1.6 + 0.25);
  }
  // floor lines along the aisles and a walkway by the doors
  const yl = M.lineYellow;
  for (let i = 0; i < rows.length; i++) {
    const rz = rows[i];
    for (const e of [-1, 1]) box(B, yl, len, 0.012, 0.08, (xa + xb) / 2, fy + 0.01, rz + e * (depth / 2 + 0.35), 0, { cast: false });
  }
  box(B, yl, I.x1 - I.x0 - 1, 0.012, 0.1, (I.x0 + I.x1) / 2, fy + 0.01, I.front > 0 ? I.z1 - 3.6 : I.z0 + 3.6, 0, { cast: false });
  // a pallet truck and a few loads waiting by the doors
  const sz = I.front > 0 ? I.z1 - 2.2 : I.z0 + 2.2;
  for (let i = 0; i < 3; i++) {
    const px = I.x0 + 3 + r() * (I.x1 - I.x0 - 6);
    if (o.doors.some((q) => Math.abs(o.x + q.dx - px) < q.w / 2 + 1)) continue;
    box(B, M.wood, 1.2, 0.14, 1.0, px, fy, sz, 0);
    box(B, loads[i % loads.length], 1.1, 0.9, 0.9, px, fy + 0.14, sz, 0);
    colBox(px, sz, 0.6, 0.5, fy, fy + 1.04);
  }
  {
    const jx = I.x0 + 1.6, jz = sz;
    box(B, paint(0xc8322e, 0.5, 0.3), 0.6, 0.12, 1.15, jx, fy + 0.05, jz, 0);
    box(B, paint(0xc8322e, 0.5, 0.3), 0.5, 0.35, 0.3, jx, fy, jz - 0.7, 0);
    pipe(B, M.darkSteel, jx, fy + 0.35, jz - 0.8, jx, fy + 1.2, jz - 1.05, 0.025, 6);
    colBox(jx, jz - 0.2, 0.32, 0.8, fy, fy + 0.45);
  }
  if (o.kind === 'cold') {
    // frost on the walls, a temperature board and cold mist rolling over the floor
    const frost = G._frost || (G._frost = new THREE.MeshStandardMaterial({ color: 0xf4fbff, roughness: 0.3, metalness: 0, emissive: 0x8fb8d8, emissiveIntensity: 0.12, transparent: true, opacity: 0.55 }));
    box(B, frost, I.x1 - I.x0 - 0.1, 2.2, 0.04, (I.x0 + I.x1) / 2, fy, back + dirIn * 0.03, 0, { cast: false });
    for (const xs of [I.x0 + 0.03, I.x1 - 0.03]) box(B, frost, 0.04, 2.0, I.z1 - I.z0 - 0.2, xs, fy, (I.z0 + I.z1) / 2, 0, { cast: false });
    for (let i = 0; i < 4; i++) {
      const ex = I.x0 + 2 + ((I.x1 - I.x0 - 4) * (i + 0.5)) / 4, ez = (I.z0 + I.z1) / 2;
      addEmitter(() => emit.steam(ex + rand(-2, 2), fy + 0.15, ez + rand(-3, 3), 0.22), 1.4, ex, fy + 0.2, ez, { range: 40 });
    }
    // evaporator units on the back wall
    for (let i = 0; i < 3; i++) {
      const ux = I.x0 + ((I.x1 - I.x0) * (i + 0.5)) / 3, uz = back + dirIn * 0.5;
      box(B, M.white, 2.4, 0.9, 0.8, ux, I.h - 2.4, uz, 0);
      for (let k = 0; k < 3; k++) box(B, M.black, 0.6, 0.6, 0.03, ux - 0.75 + k * 0.75, I.h - 2.25, uz + dirIn * 0.41, 0, { cast: false });
    }
  }
}
