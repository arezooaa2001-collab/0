import { THREE, G, rand, randi, pick, clamp, PI, faNum, shuffle, seeded, smooth } from './core.js';
import { M, paint, flat } from './materials.js';
import { T, tex, signTexture } from './textures.js';
import { Kit } from './kit.js';
import { colBox, pipe, GEO } from './build.js';
import { ownMat, facadeMat } from './zonekit.js';
import { addEmitter, emit } from './particles.js';
import { Audio } from './audio.js';

// ---------------------------------------------------------------------------------------------
// The living city: 12 x 12 m buildings you can walk into. Each has an automatic sliding door, a
// stair core (two flights per storey, to every floor and up to the roof), furnished flats on the
// upper floors and a lobby, shop or workshop on the ground floor. Everything you can bump into
// has a collider that matches what you see.
//
// Building frame: lx along x, lz towards the street door (+lz). door = +1 means the door faces +z,
// -1 that it faces -z (the building is turned half a turn).
// ---------------------------------------------------------------------------------------------
export const FH = 3.4;                     // storey height
const HW = 6, WT = 0.3, SL = 0.22;         // half width, wall and slab thickness
const X0 = -HW + WT, X1 = HW - WT;         // inside faces (same in z: Z0 back, Z1 front)
const DW = 1.8, DH = 2.5;                  // door opening
const XA = X1 - 2.6, LANE = 1.2, SP = 0.2; // stair core: lane a, spine, lane b
const RIS = 9, TREAD = 0.3, RISE = FH / 2 / RIS;
const V_MID = 1.2, V_FL = V_MID + (RIS - 1) * TREAD, V_LAND = V_FL + 1.2; // 1.2, 3.6, 4.8
const ZB = X0;                             // back inside face
const LA = [XA + 0.6, ZB + 4.2], LB = [X1 - 0.6, ZB + 4.2], MA = [XA + 0.6, ZB + 0.6], MB = [X1 - 0.6, ZB + 0.6];
const HALLPT = [0.0, -0.6];                // corridor point on every floor

// ------------------------------------------------------------------ shared materials
let MAT = null;
function cv(w, h, f) { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c; }
function std(o, tile) { const m = new THREE.MeshStandardMaterial(o); if (tile) m.userData.tile = tile; return m; }
function mats() {
  if (MAT) return MAT;
  const rnd = seeded(7);
  const tiles = (base, line) => tex(cv(128, 128, (x, w, h) => {
    x.fillStyle = base; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(0,0,0,${rnd() * 0.05})`; x.fillRect(rnd() * w, rnd() * h, 3 + rnd() * 8, 3 + rnd() * 8); }
    x.fillStyle = line; for (let k = 0; k <= 2; k++) { x.fillRect(k * 64 - 1, 0, 2, h); x.fillRect(0, k * 64 - 1, w, 2); }
  }));
  const parquet = tex(cv(256, 128, (x, w, h) => {
    for (let r = 0; r < 8; r++) for (let c = -1; c < 4; c++) {
      const l = 150 + rnd() * 45, off = (r % 2) * 40;
      x.fillStyle = `rgb(${l | 0},${(l * 0.66) | 0},${(l * 0.4) | 0})`; x.fillRect(c * 80 + off, r * 16, 80, 16);
      x.fillStyle = 'rgba(60,30,10,.35)'; x.fillRect(c * 80 + off, r * 16, 1.5, 16);
      for (let g = 0; g < 3; g++) { x.fillStyle = `rgba(70,40,15,${0.08 + rnd() * 0.1})`; x.fillRect(c * 80 + off, r * 16 + 3 + g * 4 + rnd() * 2, 80, 1); }
    }
    x.fillStyle = 'rgba(40,20,5,.4)'; for (let r = 0; r <= 8; r++) x.fillRect(0, r * 16, w, 1);
  }));
  // what the outside windows look like from inside: plaster with bright panes, same layout as the facade
  const inWin = (style) => {
    const map = cv(256, 256, (x, w, h) => {
      x.fillStyle = '#ece6da'; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
        const cw = w / 2, rh = h / 2, wx = i * cw + cw * 0.18, wy = j * rh + rh * (style ? 0.12 : 0.22), ww = cw * 0.64, wh = rh * (style ? 0.7 : 0.5);
        x.fillStyle = '#f7f4ee'; x.fillRect(wx - 5, wy - 5, ww + 10, wh + 12);
        const g = x.createLinearGradient(0, wy, 0, wy + wh); g.addColorStop(0, '#bfe0ff'); g.addColorStop(0.7, '#e6f3ff'); g.addColorStop(1, '#cfd9c0');
        x.fillStyle = g; x.fillRect(wx, wy, ww, wh);
        x.fillStyle = '#d9d4cb'; x.fillRect(wx + ww / 2 - 2, wy, 4, wh); x.fillRect(wx, wy + wh * 0.32, ww, 3);
        x.fillStyle = '#cfc8bc'; x.fillRect(wx - 7, wy + wh + 4, ww + 14, 6);
      }
    });
    const em = cv(256, 256, (x, w, h) => {
      x.fillStyle = '#000'; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const cw = w / 2, rh = h / 2; x.fillStyle = '#fff'; x.fillRect(i * cw + cw * 0.18, j * rh + rh * (style ? 0.12 : 0.22), cw * 0.64, rh * (style ? 0.7 : 0.5)); }
    });
    return std({ map: tex(map), emissiveMap: tex(em), emissive: 0xbfe0ff, emissiveIntensity: 0.6, roughness: 0.9 });
  };
  const goods = (kind) => tex(cv(256, 256, (x, w, h) => {
    x.fillStyle = '#e8e4dc'; x.fillRect(0, 0, w, h);
    for (let r = 0; r < 4; r++) {
      const y0 = r * 64;
      x.fillStyle = '#9aa0a6'; x.fillRect(0, y0 + 58, w, 6);
      for (let i = 0; i < 12; i++) {
        const px = i * 21 + 2, hue = (rnd() * 360) | 0;
        if (kind === 'bread') { x.fillStyle = `hsl(${28 + rnd() * 14},${55 + rnd() * 20}%,${40 + rnd() * 18}%)`; x.beginPath(); x.ellipse(px + 10, y0 + 46, 10, 9 + rnd() * 3, 0, 0, 7); x.fill(); x.fillStyle = 'rgba(255,240,200,.35)'; x.fillRect(px + 4, y0 + 40, 10, 2); }
        else if (kind === 'fruit') { for (let k = 0; k < 3; k++) { x.fillStyle = pick(['#d8262a', '#f2b705', '#3aa655', '#ff7a00', '#8e2c88']); x.beginPath(); x.arc(px + 5 + k * 6, y0 + 50 - (k % 2) * 7, 6, 0, 7); x.fill(); } }
        else if (kind === 'med') { x.fillStyle = '#fff'; x.fillRect(px, y0 + 26, 18, 32); x.fillStyle = pick(['#2f7fd0', '#3aa655', '#d8262a']); x.fillRect(px, y0 + 34, 18, 6); }
        else { const tall = rnd() < 0.4; x.fillStyle = `hsl(${hue},${50 + rnd() * 35}%,${38 + rnd() * 22}%)`; if (tall) { x.fillRect(px + 4, y0 + 18, 12, 40); x.fillRect(px + 7, y0 + 10, 6, 9); } else x.fillRect(px, y0 + 24 + rnd() * 10, 19, 34); x.fillStyle = 'rgba(255,255,255,.55)'; x.fillRect(px + 3, y0 + 36, 13, 5); }
      }
    }
  }));
  MAT = {
    plaster: std({ color: 0xebe5d9, roughness: 0.95 }),
    plasterWarm: std({ color: 0xe9dcc8, roughness: 0.95 }),
    ceiling: std({ color: 0xf4f1ea, roughness: 0.95 }),
    tile: std({ map: tiles('#d8d3ca', '#aaa397'), roughness: 0.4 }, [1.2, 1.2]),
    tileDark: std({ map: tiles('#9c958b', '#7a736a'), roughness: 0.5 }, [1.2, 1.2]),
    parquet: std({ map: parquet, roughness: 0.55 }, [3.2, 1.6]),
    stair: std({ color: 0xd3ccbf, roughness: 0.6 }),
    nose: flat(0x5d554d, 0.5),
    clad: [0x8d8478, 0x6f6a66, 0xa39380].map((c) => std({ map: T.concrete, normalMap: T.concreteN, color: c, roughness: 0.85 }, [2.5, 2.5])),
    trim: flat(0x6b6660, 0.7),
    cab: flat(0xf3f1ec, 0.45), cabWood: flat(0x9a6a42, 0.6), top: flat(0x3b3f45, 0.35, 0.1),
    sofa: [0x4a6b8a, 0x8a4a4a, 0x5a7a4f, 0x6b5f7a, 0x8a7a5a].map((c) => std({ normalMap: T.fabricN, color: c, roughness: 0.95 }, [0.6, 0.6])),
    sheet: flat(0xf2f0ea, 0.9), blanket: [0x3f6fa8, 0xa84a4a, 0x4f8a5a, 0xc9a24a].map((c) => std({ normalMap: T.fabricN, color: c, roughness: 0.95 }, [0.6, 0.6])),
    rug: [0x8a3a2a, 0x2a4a6a, 0x6a5a3a].map((c) => std({ normalMap: T.fabricN, color: c, roughness: 1 }, [0.5, 0.5])),
    lampPanel: std({ color: 0xfffbea, emissive: 0xfff0c8, emissiveIntensity: 1.3 }),
    plant: flat(0x3f7a35, 0.9), pot: flat(0xb5643a, 0.8),
    inWin: [inWin(0), inWin(1)],
    goods: { mixed: goods('mixed'), bread: goods('bread'), fruit: goods('fruit'), med: goods('med') },
    goodsMat: {},
    doorGlass: new THREE.MeshStandardMaterial({ color: 0x9fc4d8, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide }),
    shopGlass: new THREE.MeshStandardMaterial({ color: 0x9fc4d8, roughness: 0.04, metalness: 0.25, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
    mail: flat(0x8a9298, 0.4, 0.6), steelWhite: flat(0xe9ecee, 0.3, 0.4),
  };
  for (const k in MAT.goods) MAT.goodsMat[k] = std({ map: MAT.goods[k], roughness: 0.7 });
  // indoors only the sky lights things, which turns floors blue: give interior surfaces a little
  // warm light of their own (lamps, light bouncing off the walls) and weaker sky reflections
  const warm = (m, k, col) => { m.emissive = new THREE.Color(col || 0xffffff); if (m.map && !col) m.emissiveMap = m.map; m.emissiveIntensity = k; m.envMapIntensity = 0.45; };
  warm(MAT.parquet, 0.3); warm(MAT.tile, 0.16); warm(MAT.tileDark, 0.16); warm(MAT.stair, 0.12, 0xd3ccbf);
  warm(MAT.plaster, 0.07, 0xffe8c8); warm(MAT.plasterWarm, 0.07, 0xffe8c8); warm(MAT.ceiling, 0.1, 0xfff4e0);
  for (const m of [...MAT.sofa, ...MAT.blanket, ...MAT.rug]) warm(m, 0.12, m.color.getHex());
  return MAT;
}

// ------------------------------------------------------------------ geometry helpers
// quads with their own UVs (facade and inside windows) in world space
class Quads {
  constructor() { this.P = []; this.N = []; this.U = []; this.I = []; }
  // wall face centred at (x,z) facing (nx,nz); u from the world position along the face (8 m per tile)
  face(x, z, nx, nz, half, y0, y1, uOrg) {
    const rx = nz, rz = -nx, i = this.P.length / 3;
    const ax = x - rx * half, az = z - rz * half, bx = x + rx * half, bz = z + rz * half;
    const u = (px, pz) => (px * uOrg[2] + pz * uOrg[3] - uOrg[0]) / 8;
    this.P.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az);
    for (let k = 0; k < 4; k++) this.N.push(nx, 0, nz);
    const ua = u(ax, az), ub = u(bx, bz);
    this.U.push(ua, y0 / 6.8, ub, y0 / 6.8, ub, y1 / 6.8, ua, y1 / 6.8);
    this.I.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  geo() {
    if (!this.I.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.U, 2));
    g.setIndex(this.I); g.computeBoundingSphere();
    return g;
  }
}

// ------------------------------------------------------------------ one building
// o: { x, z, door: 1|-1, floors, seed, wall, style, kind: 'home'|'shop'|'shop2'|'work', shop: {...}, clad }
export function cityBuilding(K, o) {
  const MT = mats(), B = K.B, f = o.door, n = o.floors, H = n * FH, TOP = H + 1.0;
  const cx = o.x, cz = o.z, ry = f > 0 ? 0 : PI;
  const W = (lx, lz) => [cx + f * lx, cz + f * lz];
  const kit = new Kit();
  // box from local min/max corners (y up)
  const bx = (mat, x0, y0, z0, x1, y1, z1, cast) => kit.box(mat, x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, 0, 0, 0, cast);
  const cyl = (mat, r, y0, y1, x, z, seg = 14) => kit.cyl(mat, r, y1 - y0, x, (y0 + y1) / 2, z, 0, 0, 0, seg);
  const cols = [];
  const C = (x0, z0, x1, z1, y0, y1) => { const [a, b] = W((x0 + x1) / 2, (z0 + z1) / 2); const c = colBox(a, b, Math.abs(x1 - x0) / 2, Math.abs(z1 - z0) / 2, y0, y1); cols.push(c); return c; };
  const both = (mat, x0, y0, z0, x1, y1, z1) => { bx(mat, x0, y0, z0, x1, y1, z1); C(x0, z0, x1, z1, y0, y1); };
  const bld = { x: cx, z: cz, door: f, floors: n, W, kind: o.kind, flats: [], uses: [], name: o.name, ry,
    rect: [cx - HW, cz - HW, cx + HW, cz + HW] };
  bld.local = (x, z) => [(x - cx) * f, (z - cz) * f];
  bld.inside = (P, m = 0) => Math.abs(P.x - cx) < HW - WT + m && Math.abs(P.z - cz) < HW - WT + m;
  bld.yaw = (lyaw) => lyaw + ry;

  // ---------------- shell: walls (plaster boxes) with the facade outside and windows inside
  const wallM = MT.plaster;
  both(wallM, -HW, 0, -HW, HW, TOP, -HW + WT);          // back
  both(wallM, -HW, 0, -HW + WT, -HW + WT, TOP, HW - WT); // left
  both(wallM, HW - WT, 0, -HW + WT, HW, TOP, HW - WT);   // right
  // front: around the door; shops get a glass storefront on the ground floor
  C(-HW, HW - WT, -DW / 2, HW, 0, TOP); C(DW / 2, HW - WT, HW, HW, 0, TOP); C(-DW / 2, HW - WT, DW / 2, HW, DH, TOP);
  bx(wallM, -HW, FH, HW - WT, HW, TOP, HW);
  const shopFront = o.kind === 'shop' || o.kind === 'shop2';
  if (shopFront) {
    for (const s of [-1, 1]) {
      bx(MT.trim, s < 0 ? -HW : HW - 0.5, 0, HW - WT, s < 0 ? -HW + 0.5 : HW, FH, HW);                    // corner pillars
      bx(MT.trim, s < 0 ? -DW / 2 - 0.15 : DW / 2, 0, HW - WT, s < 0 ? -DW / 2 : DW / 2 + 0.15, FH, HW); // door jambs
      const g0 = s < 0 ? -HW + 0.5 : DW / 2 + 0.15, g1 = s < 0 ? -DW / 2 - 0.15 : HW - 0.5;
      bx(MT.trim, g0, 0, HW - WT, g1, 0.4, HW);                       // bulkhead
      bx(M.glass, g0, 0.4, HW - 0.17, g1, FH - 0.45, HW - 0.13, false); // shop window
      bx(M.darkSteel, g0, FH - 0.47, HW - 0.2, g1, FH - 0.43, HW - 0.1);
      for (let k = 1; k < 3; k++) bx(M.darkSteel, g0 + ((g1 - g0) * k) / 3 - 0.03, 0.4, HW - 0.2, g0 + ((g1 - g0) * k) / 3 + 0.03, FH - 0.45, HW - 0.1);
    }
    bx(MT.trim, -DW / 2, DH, HW - WT, DW / 2, FH, HW);
  } else {
    bx(wallM, -HW, 0, HW - WT, -DW / 2, FH, HW); bx(wallM, DW / 2, 0, HW - WT, HW, FH, HW); bx(wallM, -DW / 2, DH, HW - WT, DW / 2, FH, HW);
  }
  // facade on the upper floors, cladding and real glass windows on the ground floor
  const facade = facadeMat(o.seed, o.wall, 2, 2, o.glass, o.style || 0);
  const Q = new Quads(), QI = new Quads();
  const sides = [[0, 1], [0, -1], [1, 0], [-1, 0]]; // local normals: front, back, right, left
  for (const [lnx, lnz] of sides) {
    const nx = lnx * f, nz = lnz * f;
    const [wx, wz] = W(lnx * (HW + 0.02), lnz * (HW + 0.02));
    // u counted from the corner on the left of the face, seen from outside
    const rx = nz, rz = -nx, [ax, az] = [wx - rx * HW, wz - rz * HW];
    const uo = [ax * rx + az * rz, 0, rx, rz];
    Q.face(wx, wz, nx, nz, HW, FH, H, uo);
    // inside windows on every upper floor
    const [ix, iz] = W(lnx * (HW - WT - 0.012), lnz * (HW - WT - 0.012));
    for (let s = 1; s < n; s++) QI.face(ix, iz, -nx, -nz, HW - WT, s * FH, (s + 1) * FH - SL, uo);
  }
  K.mesh(Q.geo(), facade, 0, 0, 0);
  const qi = QI.geo(); if (qi) { B.addGeo(qi, MT.inWin[o.style || 0]); }
  const clad = MT.clad[o.seed % 3];
  if (!shopFront) {
    bx(clad, -HW - 0.04, 0, HW - 0.02, -DW / 2 - 0.12, FH - 0.12, HW + 0.04); bx(clad, DW / 2 + 0.12, 0, HW - 0.02, HW + 0.04, FH - 0.12, HW + 0.04);
    bx(clad, -DW / 2 - 0.12, DH + 0.12, HW - 0.02, DW / 2 + 0.12, FH - 0.12, HW + 0.04);
    // two ground floor windows beside the door
    for (const s of [-1, 1]) { const c0 = s * 3.6; bx(M.glassDark, c0 - 1.0, 0.95, HW + 0.03, c0 + 1.0, 2.45, HW + 0.06); bx(MT.trim, c0 - 1.12, 0.85, HW + 0.03, c0 + 1.12, 0.95, HW + 0.16); }
  }
  bx(clad, -HW - 0.04, 0, -HW - 0.04, HW + 0.04, FH - 0.12, -HW + 0.02);
  bx(clad, -HW - 0.04, 0, -HW + 0.02, -HW + 0.02, FH - 0.12, HW - 0.02);
  bx(clad, HW - 0.02, 0, -HW + 0.02, HW + 0.04, FH - 0.12, HW - 0.02);
  // cornices, coping, plinth
  // (bands are rings round the walls: a solid box here would cover the floors and lid the roof)
  const ring = (m, o, i, y0, y1) => {
    bx(m, -o, y0, -o, o, y1, -i); bx(m, -o, y0, i, o, y1, o);
    bx(m, -o, y0, -i, -i, y1, i); bx(m, i, y0, -i, o, y1, i);
  };
  ring(MT.trim, HW + 0.14, HW - 0.02, FH - 0.14, FH + 0.08);
  ring(MT.trim, HW + 0.12, HW - 0.02, H - 0.06, H + 0.12);
  ring(M.concreteDark, HW + 0.06, HW - WT - 0.04, TOP - 0.02, TOP + 0.1);
  // door frame
  bx(M.darkSteel, -DW / 2 - 0.08, 0, HW - WT - 0.02, -DW / 2, DH, HW + 0.05); bx(M.darkSteel, DW / 2, 0, HW - WT - 0.02, DW / 2 + 0.08, DH, HW + 0.05);
  bx(M.darkSteel, -DW / 2 - 0.08, DH, HW - WT - 0.02, DW / 2 + 0.08, DH + 0.1, HW + 0.05);
  bx(MT.tileDark, -DW / 2, 0, HW - WT, DW / 2, 0.025, HW + 0.6, false); // threshold / mat
  bld.doorAt = W(0, HW); bld.doorOut = W(0, HW + 1.3); bld.doorIn = W(0, HW - WT - 1.0);

  // ---------------- floors, ceilings, roof
  const ZF = HW - WT;
  bx(MT.tile, X0, 0, ZB, X1, 0.02, ZF, false);
  for (let s = 1; s <= n; s++) {
    const y = s * FH, finish = s === n ? M.concreteDark : MT.parquet;
    for (const [a, b, c, d] of [[X0, ZB, XA - SP, ZF], [XA - SP, ZB + V_FL, X1, ZF]]) {
      bx(MT.ceiling, a, y - SL, b, c, y - 0.03, d);
      bx(finish, a, y - 0.03, b, c, y, d, false);
      C(a, b, c, d, y - SL, y);
    }
  }
  // roof: stair hut over the core, railing at the open flight, solar water heaters and AC units
  {
    const y = H, hut = y + 2.7;
    both(MT.plaster, XA - SP, y, ZB, XA, hut, ZB + V_LAND);          // hut side wall (core wall goes on up)
    both(MT.plaster, XA - SP, TOP, -HW, HW, hut, -HW + WT);          // back and right walls go on up
    both(MT.plaster, HW - WT, TOP, -HW + WT, HW, hut, ZB + V_LAND);
    both(M.concreteDark, XA - SP - 0.1, hut, -HW - 0.05, HW + 0.05, hut + 0.2, ZB + V_LAND + 0.15);
    both(M.steel, XA, y, ZB + V_FL - 0.03, XA + LANE, y + 1.05, ZB + V_FL + 0.03);
    for (let i = 0; i < 2; i++) { bx(M.sheetGrey, -4.5 + i * 2.6, y, -4.8, -2.9 + i * 2.6, y + 1.0, -3.6); C(-4.5 + i * 2.6, -4.8, -2.9 + i * 2.6, -3.6, y, y + 1.0); }
    kit.cyl(M.white, 0.32, 1.6, -3.0, y + 1.15, 3.2, 0, 0, PI / 2, 16); bx(M.darkSteel, -3.9, y, 2.6, -2.1, y + 0.85, 3.8);
    bx(M.solar, -4.0, y + 0.9, 3.85, -2.0, y + 0.95, 5.0); C(-3.9, 2.6, -2.1, 3.8, y, y + 1.5);
  }

  // ---------------- stair core
  const top = H;
  both(MT.plaster, XA - SP, 0, ZB, XA, top, ZB + V_FL);                       // core wall
  both(MT.plasterWarm, XA + LANE, 0, ZB + V_MID, XA + LANE + SP, top + 1.05, ZB + V_FL); // spine
  for (let s = 0; s < n; s++) {
    const y0 = s * FH, solid = s === 0;
    // flight A: lane a, from the landing towards the back
    for (let k = 1; k < RIS; k++) {
      const z0 = ZB + V_FL - k * TREAD, z1 = z0 + TREAD, t = y0 + k * RISE, b = solid ? 0 : t - 0.35;
      both(MT.stair, XA, b, z0, XA + LANE, t, z1);
      bx(MT.nose, XA, t - 0.02, z1 - 0.05, XA + LANE, t + 0.005, z1, false);
    }
    // mid landing
    const ym = y0 + FH / 2;
    both(MT.stair, XA, solid ? 0 : ym - 0.3, ZB, X1, ym, ZB + V_MID);
    // flight B: lane b, from the mid landing to the next floor
    for (let k = 1; k < RIS; k++) {
      const z0 = ZB + V_MID + (k - 1) * TREAD, z1 = z0 + TREAD, t = ym + k * RISE, b = solid ? 0 : t - 0.35;
      both(MT.stair, XA + LANE + SP, b, z0, X1, t, z1);
      bx(MT.nose, XA + LANE + SP, t - 0.02, z0, X1, t + 0.005, z0 + 0.05, false);
    }
    // handrails on the walls
    const rail = (lx, za, ya, zb, yb) => { const [ax, az] = W(lx, za), [bx2, bz] = W(lx, zb); pipe(B, M.steel, ax, ya + 0.92, az, bx2, yb + 0.92, bz, 0.03, 8); };
    rail(XA + 0.06, ZB + V_FL, y0, ZB + V_MID, ym);
    rail(X1 - 0.06, ZB + V_MID, ym, ZB + V_FL, y0 + FH);
    // a ceiling light over each landing
    cyl(MT.lampPanel, 0.22, y0 + FH - SL - 0.04, y0 + FH - SL - 0.005, (XA + X1) / 2, ZB + V_FL + 0.6, 16);
  }
  // the ground floor and the flats above
  const tmp = [];
  groundFloor(K, o, bld, kit, bx, both, C, tmp);
  for (let s = 1; s < n; s++) furnishFlat(K, o, bld, kit, bx, both, C, cyl, s);
  kit.toBatch(B, cx, 0, cz, ry);
  for (const g of tmp) g.dispose();
  // the sliding door
  K.doors.push({ b: bld, x: bld.doorAt[0], z: bld.doorAt[1], f, open: 0 });
  (K.noSpots || (K.noSpots = [])).push([cx - HW - 1.5, cz - HW - 1.5, cx + HW + 1.5, cz + HW + 1.5]);
  K.buildings.push(bld);
  bld.cols = cols;
  return bld;
}

// ------------------------------------------------------------------ ground floor
function groundFloor(K, o, bld, kit, bx, both, C, tmp) {
  const MT = mats(), B = K.B;
  if (o.kind === 'home') {
    // lobby: mailboxes, a bench, plants, notice board
    both(MT.mail, X0, 0, 0.4, X0 + 0.25, 1.7, 2.6);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) bx(M.darkSteel, X0 + 0.25, 0.5 + r * 0.3, 0.55 + c * 0.52, X0 + 0.27, 0.72 + r * 0.3, 0.95 + c * 0.52, false);
    both(M.wood, X0, 0, -3.6, X0 + 0.45, 0.45, -1.8);
    for (const [x, z] of [[X0 + 0.45, 4.9], [-2.4, 4.9]]) plantPot(bx, both, x, 0, z);
    bx(M.cardboard, X0 + 0.01, 1.4, -1.2, X0 + 0.04, 2.1, -0.2, false);
    bld.flats.push(null);
  } else if (o.kind === 'work') {
    // workshop: bench, tool wall, shelves, toolboxes
    both(M.wood, X0, 0, -3.8, X0 + 0.8, 0.9, 1.2);
    bx(M.darkSteel, X0, 0.9, -3.8, X0 + 0.8, 0.95, 1.2);
    bx(M.plate, X0 + 0.01, 1.2, -3.6, X0 + 0.04, 2.4, 1.0, false);
    for (let i = 0; i < 9; i++) bx(pick([M.steel, M.black, paint(0xd2261f, 0.4, 0.3)]), X0 + 0.04, 1.4 + (i % 3) * 0.3, -3.4 + i * 0.48, X0 + 0.1, 1.6 + (i % 3) * 0.3, -3.25 + i * 0.48, false);
    for (let i = 0; i < 3; i++) both(paint(0xd2261f, 0.4, 0.3), -4.4 + i * 1.3, 0, -5.6, -3.6 + i * 1.3, 1.0, -5.0);
    both(M.steel, -0.6, 0, -5.7, 2.4, 2.2, -5.1);
    for (let k = 0; k < 4; k++) bx(M.cardboard, -0.4 + (k % 2) * 1.4, 0.6 + Math.floor(k / 2) * 0.8, -5.6, 0.6 + (k % 2) * 1.4, 1.1 + Math.floor(k / 2) * 0.8, -5.2, false);
    bld.flats.push(null);
  } else {
    // shop: shelves with goods, a counter with the till, a drinks fridge
    const S = o.shop, gm = MT.goodsMat[S.goods || 'mixed'];
    // goods drawn on the shelf faces, about 25 cm per item
    const face = (L) => { const g = new THREE.PlaneGeometry(L, 1.7), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * L / 3); tmp.push(g); return g; };
    const shelf = (x0, x1, z0, z1, two) => {
      both(MT.steelWhite, x0, 0, z0, x1, 1.8, z1);
      const L = z1 - z0;
      kit.put(face(L - 0.1), gm, x1 + 0.005, 0.92, (z0 + z1) / 2, 0, PI / 2, 0, 1, 1, 1);
      if (two) kit.put(face(L - 0.1), gm, x0 - 0.005, 0.92, (z0 + z1) / 2, 0, -PI / 2, 0, 1, 1, 1);
    };
    if (S.cafe) {
      // café: round tables with chairs, a menu board
      for (const [tx, tz] of [[-3.6, 2.6], [-3.6, -1.2], [-1.2, -3.4], [-4.4, -4.2]]) {
        kit.cyl(MT.top, 0.42, 0.04, tx, 0.74, tz, 0, 0, 0, 20); kit.cyl(M.darkSteel, 0.05, 0.72, tx, 0.36, tz, 0, 0, 0, 8); kit.cyl(M.darkSteel, 0.24, 0.03, tx, 0.015, tz, 0, 0, 0, 14);
        C(tx - 0.42, tz - 0.42, tx + 0.42, tz + 0.42, 0, 0.76);
        for (const a of [0, PI]) { const chx = tx + Math.cos(a) * 0.78, chz = tz + Math.sin(a) * 0.78; bx(MT.cabWood, chx - 0.2, 0.44, chz - 0.2, chx + 0.2, 0.48, chz + 0.2); for (const [qx, qz] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) bx(M.darkSteel, chx + qx - 0.015, 0, chz + qz - 0.015, chx + qx + 0.015, 0.44, chz + qz + 0.015); const bk = a === 0 ? 0.2 : -0.2; bx(MT.cabWood, chx + bk - 0.02, 0.48, chz - 0.2, chx + bk + 0.02, 0.95, chz + 0.2); }
        kit.cyl(M.white, 0.05, 0.09, tx + 0.1, 0.81, tz, 0, 0, 0, 10);
      }
      bx(M.black, X0 + 0.01, 1.4, -3.0, X0 + 0.04, 2.5, 0.2, false);
      bx(M.steel, 1.5, 1.05, 2.05, 2.1, 1.5, 2.45); bx(M.black, 1.6, 1.15, 2.42, 2.0, 1.4, 2.47, false);
    } else {
      shelf(X0, X0 + 0.5, -4.6, 3.6, false);
      shelf(-3.5, -2.9, -4.0, 2.6, true);
      shelf(-1.6, -1.1, -4.0, 2.6, true);
    }
    // drinks fridge on the back wall
    both(MT.steelWhite, -5.2, 0, ZB, -1.2, 2.0, ZB + 0.7);
    kit.put(face(3.8), MT.goodsMat.mixed, -3.2, 1.05, ZB + 0.705, 0, 0, 0, 1, 1, 1);
    bx(MT.shopGlass, -5.15, 0.15, ZB + 0.71, -1.25, 1.95, ZB + 0.74, false);
    // counter + till
    both(MT.cabWood, 1.2, 0, 1.9, 3.4, 1.0, 2.6);
    bx(MT.top, 1.15, 1.0, 1.85, 3.45, 1.05, 2.65);
    bx(M.black, 2.5, 1.05, 2.0, 2.95, 1.25, 2.4); kit.box(M.screen, 0.36, 0.22, 0.02, 2.72, 1.42, 2.12, -0.4, 0, 0);
    bx(M.darkSteel, 2.62, 1.05, 2.18, 2.82, 1.3, 2.22);
    bx(M.cardboard, 1.4, 1.05, 2.0, 1.9, 1.15, 2.45, false);
    plantPot(bx, both, X1 - 0.45, 0, Z1v() - 0.5);
    bld.flats.push(null);
    // where people stand: by a shelf, at the counter (customer) and behind it (cashier)
    // [x, z, yaw, aisle entry x] (aisles are entered from the front of the shop)
    bld.shelfPts = S.cafe ? [] : [[-2.25, -2.0, -PI / 2, -2.25], [-2.25, 1.0, PI / 2, -2.25], [-4.35, -1.0, -PI / 2, -4.35], [-0.6, -3.0, -PI / 2, -0.6]];
    bld.custPt = [2.3, 3.25, PI]; bld.cashPt = [2.3, 1.25, 0];
    bld.shop = S;
    // the minimap marks shops
    const [a, b2] = bld.W(-HW, -HW), [c, d] = bld.W(HW, HW);
    K.mapPaint.push({ t: 'shop', x0: Math.min(a, c), z0: Math.min(b2, d), x1: Math.max(a, c), z1: Math.max(b2, d) });
  }
  // lights on the ground floor ceiling
  for (const [x, z] of [[-3, -2.5], [-3, 2.5], [1.2, 3.8], [1.2, -0.8]]) kit.cyl(MT.lampPanel, 0.3, 0.04, x, FH - SL - 0.03, z, 0, 0, 0, 16);
}
function Z1v() { return HW - WT; }
function plantPot(bx, both, x, y, z) {
  const MT = mats();
  both(MT.pot, x - 0.22, y, z - 0.22, x + 0.22, y + 0.45, z + 0.22);
  bx(MT.plant, x - 0.35, y + 0.45, z - 0.35, x + 0.35, y + 1.15, z + 0.35);
  bx(MT.plant, x - 0.22, y + 1.1, z - 0.22, x + 0.22, y + 1.45, z + 0.22);
}

// ------------------------------------------------------------------ a flat on an upper floor
function furnishFlat(K, o, bld, kit, bx, both, C, cyl, s) {
  const MT = mats(), y = s * FH, sd = (o.seed * 7 + s * 3) | 0;
  const sofaM = MT.sofa[sd % MT.sofa.length], blanket = MT.blanket[sd % MT.blanket.length], rug = MT.rug[sd % MT.rug.length];
  // kitchen along the back wall: cabinets, sink, gas stove with hood, fridge
  both(MT.cab, -5.6, y, ZB, 0.2, y + 0.88, ZB + 0.6);
  bx(MT.top, -5.62, y + 0.88, ZB, 0.22, y + 0.92, ZB + 0.64);
  C(-5.6, ZB, 0.2, ZB + 0.64, y + 0.88, y + 0.92);
  bx(M.darkSteel, -4.0, y + 0.86, ZB + 0.12, -3.2, y + 0.925, ZB + 0.48, false);
  kit.rod(M.chrome, -3.6, y + 0.92, ZB + 0.08, -3.6, y + 1.22, ZB + 0.08, 0.02, 8);
  kit.rod(M.chrome, -3.6, y + 1.22, ZB + 0.08, -3.6, y + 1.2, ZB + 0.3, 0.018, 8);
  bx(M.black, -2.25, y + 0.92, ZB + 0.08, -1.35, y + 0.94, ZB + 0.56);
  for (const [dx, dz] of [[-0.22, 0.18], [0.22, 0.18], [-0.22, 0.38], [0.22, 0.38]]) kit.cyl(M.darkSteel, 0.08, 0.02, -1.8 + dx, y + 0.95, ZB + dz, 0, 0, 0, 12);
  bx(M.black, -2.2, y + 0.15, ZB + 0.6, -1.4, y + 0.75, ZB + 0.62, false);
  bx(MT.cab, -5.6, y + 1.5, ZB, -2.5, y + 2.2, ZB + 0.35);
  bx(M.steel, -2.25, y + 1.6, ZB, -1.35, y + 1.75, ZB + 0.48); bx(M.steel, -1.95, y + 1.75, ZB, -1.65, y + FH - SL, ZB + 0.25);
  both(MT.steelWhite, 0.4, y, ZB, 1.3, y + 1.9, ZB + 0.7);
  bx(M.darkSteel, 0.42, y + 1.25, ZB + 0.7, 1.28, y + 1.27, ZB + 0.71, false); bx(M.chrome, 1.15, y + 0.6, ZB + 0.71, 1.18, y + 1.15, ZB + 0.75, false);
  // dining table
  both(M.wood, -5.5, y + 0.72, -3.6, -4.6, y + 0.77, -2.2);
  for (const [lx, lz] of [[-5.45, -3.55], [-4.65, -3.55], [-5.45, -2.25], [-4.65, -2.25]]) bx(M.wood, lx - 0.03, y, lz - 0.03, lx + 0.03, y + 0.72, lz + 0.03);
  C(-5.5, -3.6, -4.6, -2.2, y, y + 0.77);
  for (const lz of [-3.25, -2.55]) { both(MT.cabWood, -4.35, y, lz - 0.22, -3.9, y + 0.47, lz + 0.22); bx(MT.cabWood, -3.95, y + 0.47, lz - 0.22, -3.9, y + 0.95, lz + 0.22); }
  // living room: rug, sofa, coffee table, TV on a stand
  bx(rug, -5.0, y, 1.4, -2.8, y + 0.012, 3.8, false);
  both(sofaM, -2.6, y, 1.5, -1.75, y + 0.42, 3.7);
  both(sofaM, -1.95, y + 0.42, 1.5, -1.75, y + 0.92, 3.7);
  both(sofaM, -2.6, y + 0.42, 1.5, -1.95, y + 0.62, 1.7); both(sofaM, -2.6, y + 0.42, 3.5, -1.95, y + 0.62, 3.7);
  both(M.wood, -4.4, y + 0.38, 2.2, -3.6, y + 0.42, 3.0); bx(M.wood, -4.35, y, 2.25, -3.65, y + 0.38, 2.95);
  both(MT.cabWood, X0, y, 1.7, X0 + 0.45, y + 0.5, 3.5);
  bx(M.black, X0 + 0.08, y + 0.72, 1.85, X0 + 0.13, y + 1.55, 3.35);
  bx(M.darkSteel, X0 + 0.12, y + 0.5, 2.55, X0 + 0.2, y + 0.75, 2.65);
  // bedroom behind a partition: bed, nightstand, wardrobe
  both(MT.plasterWarm, 0.2, y, 1.2, 0.35, y + FH - SL, Z1v());
  both(M.wood, 1.0, y, 3.5, 2.9, y + 0.45, 5.7);
  bx(MT.sheet, 1.05, y + 0.45, 3.55, 2.85, y + 0.62, 5.65); bx(blanket, 1.02, y + 0.6, 3.5, 2.88, y + 0.66, 4.9);
  bx(MT.sheet, 1.25, y + 0.62, 5.05, 1.85, y + 0.74, 5.55); bx(MT.sheet, 2.05, y + 0.62, 5.05, 2.65, y + 0.74, 5.55);
  bx(M.wood, 0.98, y, 5.6, 2.92, y + 1.1, 5.7);
  C(1.0, 3.5, 2.9, 5.7, y, y + 0.62);
  both(MT.cabWood, 3.05, y, 5.15, 3.55, y + 0.55, 5.65); kit.cyl(MT.lampPanel, 0.1, 0.25, 3.3, y + 0.68, 5.4, 0, 0, 0, 10);
  both(MT.cabWood, 5.05, y, 1.0, X1, y + 2.1, 2.9); bx(M.chrome, 5.0, y + 1.0, 1.9, 5.05, y + 1.3, 2.0, false);
  plantPot(bx, both, X0 + 0.4, y, Z1v() - 0.45);
  // ceiling lights
  for (const [x, z] of [[-2.8, -3.0], [-3.2, 2.6], [1.9, 4.0], [1.0, -0.8]]) cyl(MT.lampPanel, 0.3, y + FH - SL - 0.04, y + FH - SL - 0.005, x, z, 16);
  const yaw = (ly) => ly + bld.ry;
  const P = (lx, lz) => { const [x, z] = bld.W(lx, lz); return [x, z]; };
  const F = {
    b: bld, s, y,
    sink: { at: P(-3.6, ZB + 1.05), look: P(-3.6, ZB + 0.2), yaw: yaw(PI), tap: [...P(-3.6, ZB + 0.3), y + 1.1] },
    stove: { at: P(-1.8, ZB + 1.05), look: P(-1.8, ZB + 0.3), yaw: yaw(PI), burners: [[-2.02, ZB + 0.18], [-1.58, ZB + 0.18], [-2.02, ZB + 0.38], [-1.58, ZB + 0.38]].map(([a, c]) => [...P(a, c), y + 0.97]) },
    fridge: { at: P(0.85, ZB + 1.15), look: P(0.85, ZB + 0.3), yaw: yaw(PI) },
    sofa: { at: P(-2.95, 2.6), sit: P(-2.62, 2.6), yaw: yaw(-PI / 2) },
    tv: { at: P(-3.2, 2.6), look: P(X0, 2.6), yaw: yaw(-PI / 2) },
    bed: { at: P(1.95, 3.05), look: P(1.95, 4.5), yaw: yaw(0) },
    hall: P(HALLPT[0], HALLPT[1]),
    sofaWay: P(-3.0, 0.8), bedWay: P(0.8, 0.9),
  };
  bld.flats[s] = F;
}

// ------------------------------------------------------------------ paths through a building
// world points for walking inside: door -> stair landing, one storey up / down, landing -> flat
export function pathIn(b) { return [b.doorOut, b.doorIn, b.W(0.6, 0.2), b.W(LA[0], LA[1])]; }
export function pathOut(b) { return [b.W(LA[0], LA[1]), b.W(0.6, 0.2), b.doorIn, b.doorOut]; }
export function pathUp(b, from, to) {
  const out = [];
  for (let s = from; s < to; s++) out.push(b.W(LA[0], LA[1]), b.W(MA[0], MA[1]), b.W(MB[0], MB[1]), b.W(LB[0], LB[1]));
  return out;
}
export function pathDown(b, from, to) {
  const out = [];
  for (let s = from; s > to; s--) out.push(b.W(LB[0], LB[1]), b.W(MB[0], MB[1]), b.W(MA[0], MA[1]), b.W(LA[0], LA[1]));
  return out;
}
// which storey a height is on
export const storeyOf = (y) => Math.max(0, Math.round(y / FH));

// ------------------------------------------------------------------ sliding doors
export function doorSystem(K) {
  const MT = mats();
  const n = K.doors.length; if (!n) return;
  const pane = new THREE.BoxGeometry(0.92, DH - 0.05, 0.04);
  const glass = new THREE.InstancedMesh(pane, MT.doorGlass, n * 2), frame = new THREE.InstancedMesh(edgeFrame(0.95, DH - 0.02, 0.06, 0.05), M.darkSteel, n * 2);
  glass.frustumCulled = frame.frustumCulled = false; frame.castShadow = true;
  K.group.add(glass); K.group.add(frame);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
  const place = (d, i) => {
    q.setFromAxisAngle(up, d.f > 0 ? 0 : PI);
    for (const s of [-1, 1]) {
      const lx = s * (0.46 + d.open * 0.9), lz = HW - WT / 2;
      p.set(d.b.x + d.f * lx, (DH - 0.05) / 2 + 0.02, d.b.z + d.f * lz);
      m.compose(p, q, sc);
      const k = i * 2 + (s < 0 ? 0 : 1);
      glass.setMatrixAt(k, m); frame.setMatrixAt(k, m);
    }
  };
  K.doors.forEach(place); glass.instanceMatrix.needsUpdate = frame.instanceMatrix.needsUpdate = true;
  K.anim.push((dt) => {
    let dirty = false;
    const P = G.player;
    K.doors.forEach((d, i) => {
      let near = false;
      if (P && Math.hypot(P.pos.x - d.x, P.pos.z - d.z) < 2.6 && P.pos.y < 2) near = true;
      if (!near) for (const w of G.npcs) if (Math.abs(w.pos.x - d.x) < 2.4 && Math.abs(w.pos.z - d.z) < 2.4 && w.pos.y < 2) { near = true; break; }
      const want = near ? 1 : 0;
      if (want && !d.was && P) Audio.near('hiss', d.x, d.z, 14);
      d.was = want;
      if (d.open !== want) { d.open = want > d.open ? Math.min(1, d.open + dt * 2.6) : Math.max(0, d.open - dt * 1.6); place(d, i); dirty = true; }
    });
    if (dirty) glass.instanceMatrix.needsUpdate = frame.instanceMatrix.needsUpdate = true;
  });
}
function edgeFrame(w, h, d, t) {
  const parts = [[w, t, d, 0, h / 2 - t / 2], [w, t, d, 0, -h / 2 + t / 2], [t, h, d, -w / 2 + t / 2, 0], [t, h, d, w / 2 - t / 2, 0], [w, 0.05, d, 0, -0.05]];
  const geos = parts.map(([a, b, c, x, y]) => { const g = new THREE.BoxGeometry(a, b, c); g.translate(x, y, 0); return g; });
  const P = [], N = [], I = []; let off = 0;
  for (const g of geos) {
    const pp = g.attributes.position.array, nn = g.attributes.normal.array, ii = g.index.array;
    for (let i = 0; i < pp.length; i++) { P.push(pp[i]); N.push(nn[i]); }
    for (let i = 0; i < ii.length; i++) I.push(ii[i] + off);
    off += pp.length / 3; g.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I);
  return g;
}

// ------------------------------------------------------------------ shop signs
export function shopSign(K, b, text, bg) {
  const t = signTexture([text], { bg, fg: '#fff', w: 512, h: 128 });
  const mat = ownMat(new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.25, roughness: 0.5 }), true);
  const [x, z] = b.W(0, HW + 0.08);
  K.mesh(new THREE.PlaneGeometry(5.0, 0.62), mat, x, FH - 0.45, z, 0, b.ry, 0, false);
  // awning over the door
  const aw = paint(new THREE.Color(bg).getHex(), 0.75, 0);
  const [ax, az] = b.W(0, HW + 0.75);
  K.B.add(GEO.box, aw, ax, DH + 0.0, az, b.door > 0 ? 0.28 : -0.28, 0, 0, 5.2, 0.06, 1.5);
}

// ------------------------------------------------------------------ city life
// citizens: a home on an upper floor, errands to the shops, cooking with gas, washing up, TV.
const CITY_LINES = ['سلام همسایه!', 'نان تازه گرفتی؟', 'امروز هوا خوبه!', 'سوپرمارکت تخفیف داره!', 'شب بیا چای بخوریم.', 'گاز خونه‌مون درست شد، دستت درد نکنه!', 'آب امروز قطع نشد خدا رو شکر.', 'خسته نباشی!', 'میوه‌فروشی هندونه آورده!', 'مواظب ماشین‌ها باش!'];
const SHOP_LINES = ['بفرمایید، چی لازم دارید؟', 'قابلی نداره!', 'خوش اومدید!', 'نوش جان!', 'تازه رسیده!'];
export { CITY_LINES, SHOP_LINES };

export function cityLife(K, opt = {}) {
  const homes = [], shops = K.buildings.filter((b) => b.shop);
  for (const b of K.buildings) for (let s = 1; s < b.floors; s++) if (b.flats[s] && b.flats[s] !== K.playerFlat) homes.push(b.flats[s]);
  shuffle(homes);
  const N = opt.n || 14;
  const park = opt.park || [];
  const stations = K.stations || (K.stations = []);
  // flats in use get a gas flame and a running tap when someone cooks or washes
  const flame = (F, on) => {
    if (!F.flame) F.flame = F.stove.burners.slice(0, 2).map(([x, z, y]) => addEmitter((ex, ey, ez) => { emit.trail(ex + rand(-0.05, 0.05), ey, ez + rand(-0.05, 0.05), 0.25, 0.45, 1); }, 26, x, y, z, { on: false, range: 30 }));
    for (const e of F.flame) e.on = on;
  };
  const tap = (F, on) => {
    if (!F.tap) F.tap = addEmitter((x, y, z) => emit.water(x, y, z, 0, 0, 0.04), 30, F.sink.tap[0], F.sink.tap[2], F.sink.tap[1], { on: false, range: 30 });
    F.tap.on = on;
  };
  K.cityFx = { flame, tap };
  for (let i = 0; i < Math.min(N, homes.length); i++) {
    const F = homes[i], b = F.b;
    const c = { F, b, at: 'home', left: randi(1, 3), bag: false, i };
    const st = { x: F.hall[0], z: F.hall[1], y: F.y, yaw: rand(-PI, PI), civil: true, props: { lines: CITY_LINES, citizen: c }, color: '#ff5fa2', title: 'شهروند' };
    st.plan = { title: 'در خانه', next: (w) => citizenNext(w, c, shops, park) };
    stations.push(st);
  }
  // shopkeepers behind the counters
  for (const b of shops) {
    const [x, z] = b.W(b.cashPt[0], b.cashPt[1]), yaw = b.yaw(b.cashPt[2]);
    const cust = b.W(b.custPt[0], b.custPt[1]);
    stations.push({ x, z, yaw, civil: true, props: { shopOf: b, lines: SHOP_LINES }, color: '#ff5fa2', title: b.shop.keeper, apron: b.shop.apron,
      plan: { title: b.shop.keeper, next: (w) => {
        const busy = [G.player, ...G.npcs].some((q) => q && q !== w && Math.hypot(q.pos.x - cust[0], q.pos.z - cust[1]) < 1.2 && q.pos.y < 1);
        return busy ? [{ face: yaw }, { anim: 'type', dur: 2.2 }] : [{ walk: [[x + rand(-0.4, 0.4), z]], face: yaw }, { dur: rand(2, 5) }];
      } } });
  }
}

// teleport a citizen back on course if a walk failed (only when the player is not watching)
function ensure(w, pt, y) {
  const P = G.player;
  if (Math.hypot(w.pos.x - pt[0], w.pos.z - pt[1]) < 1.6 && Math.abs(w.pos.y - y) < 1.2) return;
  const far = !P || Math.hypot(P.pos.x - w.pos.x, P.pos.z - w.pos.z) > 14 || Math.abs(P.pos.y - w.pos.y) > 2.5;
  if (far) { w.pos.set(pt[0], y + 0.05, pt[1]); w.vel.set(0, 0, 0); w.visY = w.pos.y; G.cityFixes = (G.cityFixes || 0) + 1; }
}

function citizenNext(w, c, shops, park) {
  const F = c.F, b = c.b, A = [];
  const night = G.night > 0.6;
  if (c.at === 'home') {
    A.push({ fn: (q) => ensure(q, F.hall, F.y) });
    if (c.bag) { // back with shopping: into the fridge, then cook
      c.bag = false;
      A.push({ task: 'گذاشتن خرید در یخچال', walk: [F.hall, F.fridge.at], face: F.fridge.yaw }, { anim: 'inspect', dur: 2.2 }, { carry: null }, { walk: [F.hall] });
      A.push(...cook(F));
      return A;
    }
    if (c.left > 0 || night) {
      c.left--;
      const r = Math.random();
      if (r < 0.32) A.push(...cook(F));
      else if (r < 0.58) A.push({ task: 'شستن ظرف‌ها با آب', walk: [F.hall, F.sink.at], face: F.sink.yaw }, { fn: () => G.zone.cityFx.tap(F, true) }, { anim: 'clean', dur: rand(5, 8) }, { fn: () => G.zone.cityFx.tap(F, false) }, { walk: [F.hall] });
      else if (r < 0.86) A.push({ task: 'تماشای تلویزیون', walk: [F.hall, F.sofaWay, F.sofa.at], face: F.sofa.yaw }, { sit: rand(10, 18), at: F.sofa.sit }, { walk: [F.sofaWay, F.hall] });
      else A.push({ task: 'استراحت', walk: [F.hall, F.bedWay, F.bed.at], face: F.bed.yaw }, { dur: rand(4, 7) }, { walk: [F.bedWay, F.hall] });
      return A;
    }
    // go out: an errand to a shop, or a walk in the park
    c.left = randi(1, 3);
    c.at = 'out';
    const shop = shops.length && Math.random() < 0.75 ? pick(shops) : null;
    c.errand = shop;
    A.push({ task: shop ? 'رفتن به ' + shop.shop.name : 'قدم زدن در پارک', walk: [F.hall, ...pathDown(b, F.s, 0), ...pathOut(b)] });
    return A;
  }
  // outside
  A.push({ fn: (q) => ensure(q, b.doorOut, 0) });
  if (c.errand) {
    const s = c.errand; c.errand = null;
    const entry = s.W(-0.4, 3.3), cust = s.W(s.custPt[0], s.custPt[1]);
    A.push({ go: s.doorOut });
    A.push({ fn: (q) => ensure(q, s.doorOut, 0) });
    if (s.shelfPts.length) {
      const sp = pick(s.shelfPts), shelf = s.W(sp[0], sp[1]), aisle = s.W(sp[3], 3.3);
      A.push({ task: 'خرید از ' + s.shop.name, walk: [s.doorIn, entry, aisle, shelf], face: s.yaw(sp[2]) }, { anim: 'inspect', dur: rand(2.5, 4.5) }, { carry: 'bag' });
      A.push({ walk: [aisle, entry, cust], face: s.yaw(s.custPt[2]) }, { say: 'حساب کنید لطفاً.' });
      c.bag = true;
    } else A.push({ task: s.shop.name, walk: [s.doorIn, entry, cust], face: s.yaw(s.custPt[2]) }, { say: s.shop.order || 'یکی لطفاً!' });
    A.push({ dur: 2.4 }, { fn: () => { const k = G.npcs.find((q) => q.shopOf === s); if (k) k.say(pick(SHOP_LINES)); } }, { anim: s.shelfPts.length ? null : 'inspect', dur: s.shelfPts.length ? 0.8 : rand(3, 6) });
    A.push({ walk: [entry, s.doorIn, s.doorOut] });
  } else if (park.length) {
    const p = pick(park);
    A.push({ go: [p[0] + rand(-1, 1), p[1] + rand(-1, 1)] }, { task: 'قدم زدن در پارک', dur: rand(6, 14) });
  }
  // home again
  A.push({ task: c.bag ? 'برگشت به خانه با خرید' : 'برگشت به خانه', go: b.doorOut });
  A.push({ fn: (q) => ensure(q, b.doorOut, 0) });
  A.push({ walk: [...pathIn(b).slice(1), ...pathUp(b, 0, F.s), F.hall] });
  c.at = 'home';
  return A;
}
function cook(F) {
  return [
    { task: 'آشپزی با اجاق گاز', walk: [F.hall, F.stove.at], face: F.stove.yaw },
    { fn: () => G.zone.cityFx.flame(F, true) }, { anim: 'panel', dur: rand(7, 11) }, { fn: () => G.zone.cityFx.flame(F, false) },
    { walk: [F.hall] },
  ];
}

// ------------------------------------------------------------------ what the player can do in the city
// returns an action {label, go} or null; p is the player
export function cityAction(K, p, ui) {
  const P = p.pos, loaded = p.carry.n > 0 && p.carry.kind !== 'bag';
  for (const u of K.uses) {
    if (loaded && !u.carryOk) continue;
    if (Math.hypot(P.x - u.x, P.z - u.z) > (u.r || 1.1) || Math.abs(P.y - u.y) > 1.2) continue;
    const lab = u.label(p); if (!lab) continue;
    return { label: lab, go: () => u.go(p, ui) };
  }
  return null;
}

// ------------------------------------------------------------------ the player's own life in the city
// shelves and tills in the shops, and a flat of your own: fridge, gas stove, tap, bed and TV
const MEALS = 'وعده غذا';
export function playerCity(K) {
  const U = K.uses;
  const ui = () => G.ui;
  const tgt = (pt, look, y, extra) => Object.assign({ pos: new THREE.Vector3(pt[0], y, pt[1]), look: new THREE.Vector3(look[0], y + 1.0, look[1]) }, extra);
  const energy = (v, why) => { const e0 = G.save.energy ?? 100; G.save.energy = clamp(e0 + v, 0, 100); ui().energy && ui().energy(G.save.energy, true); if (why) ui().toast(why + '  (+' + faNum(v) + ' انرژی)', 'good', null, 3200); };
  // ---- shops
  for (const b of K.buildings) {
    if (!b.shop) continue;
    const S = b.shop;
    if (S.items) b.shelfPts.forEach((sp, i) => {
      const it = S.items[i % S.items.length], [x, z] = b.W(sp[0], sp[1]);
      const look = b.W(sp[0] + Math.sin(sp[2]) * 0.8, sp[1] + Math.cos(sp[2]) * 0.8);
      U.push({ x, z, y: 0, r: 1.15, label: (p) => {
        if (p.carry.n && !(p.basket && p.basket.shop === b && !p.basket.paid)) return null;
        if (p.basket && p.basket.items.length >= 5) return null;
        return 'برداشتن ' + it.name + ' (' + faNum(it.price) + ' سکه)';
      }, go: (p) => p.startWork(tgt([x, z], look, 0, { onDone: () => {
        if (!p.basket || p.basket.shop !== b || p.basket.paid) p.basket = { shop: b, items: [], paid: false };
        p.basket.items.push(it);
        p.carry.kind = 'bag'; p.carry.n = 1; p.carry.free = true; p.carry.from = { giveBack: () => { p.basket = null; } };
        p.hum.setCarry('bag', 1); Audio.play('pickup');
        const tot = p.basket.items.reduce((a, q) => a + q.price, 0);
        ui().toast(it.name + ' در سبد. جمع: ' + faNum(tot) + ' سکه؛ سر صندوق پول بده.', 'good', S.name, 2600);
      } }), 0.9, 'inspect') });
    });
    const [cx, cz] = b.W(b.custPt[0], b.custPt[1]), [kx, kz] = b.W(b.cashPt[0], b.cashPt[1]);
    U.push({ x: cx, z: cz, y: 0, r: 1.25, label: (p) => {
      if (p.basket && p.basket.shop === b && !p.basket.paid) return 'پرداخت ' + faNum(p.basket.items.reduce((a, q) => a + q.price, 0)) + ' سکه سر صندوق';
      if (S.instant && !p.carry.n) return 'خرید ' + S.instant.name + ' و خوردن (' + faNum(S.instant.price) + ' سکه)';
      return null;
    }, go: (p) => p.startWork(tgt([cx, cz], [kx, kz], 0, { onDone: () => {
      const keeper = G.npcs.find((q) => q.shopOf === b);
      if (p.basket && p.basket.shop === b && !p.basket.paid) {
        const tot = p.basket.items.reduce((a, q) => a + q.price, 0);
        if (G.save.money < tot) { Audio.play('deny'); ui().toast('پولت کافی نیست! (' + faNum(tot) + ' سکه لازم است)', '', null, 2600); return; }
        ui().addMoney(-tot); p.basket.paid = true; Audio.play('buy');
        G.save.stats.shopping = (G.save.stats.shopping || 0) + 1;
        ui().toast('خرید شد. ببرش خانه و در یخچال بگذار؛ بعد با اجاق گاز غذا بپز.', 'good', S.name, 4200);
        if (keeper) keeper.say(pick(SHOP_LINES));
        return;
      }
      const I = S.instant;
      if (G.save.money < I.price) { Audio.play('deny'); ui().toast('پولت کافی نیست!', '', null, 2200); return; }
      ui().addMoney(-I.price); Audio.play('buy'); if (keeper) keeper.say('نوش جان!');
      energy(I.energy, I.name + ' خوردی. نوش جان!');
    } }), 1.1, 'panel') });
  }
  // ---- home
  const F = K.playerFlat; if (!F) return;
  const home = () => G.save.home || (G.save.home = { food: 1 });
  const y = F.y;
  const near = (pt) => ({ x: pt[0], z: pt[1], y });
  U.push({ ...near(F.fridge.at), r: 1.1, label: (p) => {
    if (p.basket && p.basket.paid) return 'گذاشتن خرید در یخچال';
    return 'یخچال: ' + faNum(home().food) + ' ' + MEALS;
  }, go: (p) => {
    if (!(p.basket && p.basket.paid)) { ui().toast(home().food ? 'در یخچال ' + faNum(home().food) + ' ' + MEALS + ' داری. کنار اجاق گاز غذا بپز.' : 'یخچال خالی است. از سوپرمارکت، نانوایی یا میوه‌فروشی خرید کن.', '', null, 3000); return; }
    p.startWork(tgt(F.fridge.at, F.fridge.look, y, { onDone: () => {
      const n = p.basket.items.reduce((a, q) => a + (q.food || 1), 0);
      home().food += n; p.basket = null;
      p.carry.n = 0; p.carry.kind = null; p.carry.free = false; p.carry.from = null; p.hum.setCarry(null, 0);
      Audio.play('drop'); ui().toast('خرید در یخچال رفت: ' + faNum(home().food) + ' ' + MEALS + ' داری.', 'good', null, 3000);
    } }), 1.2, 'inspect');
  } });
  U.push({ ...near(F.stove.at), r: 1.1, label: (p) => (p.carry.n ? null : home().food > 0 ? 'پختن غذا با اجاق گاز (+۴۵ انرژی)' : 'اجاق گاز (یخچال خالی است)'), go: (p) => {
    if (home().food <= 0) { Audio.play('deny'); ui().toast('برای آشپزی مواد غذایی لازم داری. از فروشگاه‌های شهر خرید کن و در یخچال بگذار.', '', null, 3600); return; }
    K.cityFx.flame(F, true); Audio.play('hiss');
    p.startWork(tgt(F.stove.at, F.stove.look, y, { cityUse: 'stove', onDone: () => {
      K.cityFx.flame(F, false); home().food--;
      for (let i = 0; i < 6; i++) emit.steam(F.stove.burners[0][0], y + 1.2, F.stove.burners[0][1], 0.12);
      energy(45, 'غذای گرم آماده شد!');
    } }), 4.5, 'panel');
  } });
  U.push({ ...near(F.sink.at), r: 1.1, label: (p) => (p.carry.n ? null : 'نوشیدن آب از شیر و شستن دست (+۶ انرژی)'), go: (p) => {
    K.cityFx.tap(F, true); Audio.play('splash');
    p.startWork(tgt(F.sink.at, F.sink.look, y, { cityUse: 'sink', onDone: () => { K.cityFx.tap(F, false); energy(6, 'آب خنک نوشیدی.'); } }), 2.6, 'clean');
  } });
  U.push({ ...near(F.bed.at), r: 1.2, label: (p) => (p.carry.n ? null : 'خوابیدن تا صبح (انرژی کامل)'), go: (p) => {
    G.game.fade(true, () => {
      if (G.save.settings.daynight) G.save.hours = 7;
      G.save.energy = 100; ui().energy && ui().energy(100, true);
      G.save.stats.sleeps = (G.save.stats.sleeps || 0) + 1;
      G.game.fade(false);
      ui().toast('صبح بخیر! خوب خوابیدی و انرژی‌ات کامل شد.', 'good', 'خانه', 4200);
    });
  } });
  // the TV in your flat can be switched on
  const [tx, tz] = F.b.W(X0 + 0.135, 2.6);
  const scr = K.mesh(new THREE.PlaneGeometry(1.42, 0.76), ownMat(new THREE.MeshStandardMaterial({ color: 0x0a1018, emissive: 0x6fb6ff, emissiveIntensity: 1.1, roughness: 0.3 })), tx, y + 1.135, tz, 0, F.b.yaw(PI / 2), 0, false);
  scr.visible = false;
  K.anim.push((dt, t) => { if (scr.visible) scr.material.emissiveIntensity = 0.8 + 0.35 * Math.sin(t * 3.1) * Math.sin(t * 1.7); });
  U.push({ ...near(F.tv.at), r: 1.1, label: () => (scr.visible ? 'خاموش کردن تلویزیون' : 'روشن کردن تلویزیون'), go: () => { scr.visible = !scr.visible; Audio.play('click'); if (scr.visible) ui().toast('اخبار: «کارخانه صنعت‌شهر رکورد تولید را شکست!»', '', 'تلویزیون', 3200); } });
}

// per frame: unpaid goods stay in the shop, the stove and tap turn off when you walk away
export function cityTick(K, dt, p) {
  const B = p.basket;
  if (B && !B.paid && !B.shop.inside(p.pos, -0.2)) {
    p.basket = null;
    if (p.carry.kind === 'bag') { p.carry.n = 0; p.carry.kind = null; p.carry.free = false; p.carry.from = null; p.hum.setCarry(null, 0); }
    Audio.play('alarm'); G.ui.toast('دزدگیر فروشگاه به صدا درآمد! اول سر صندوق پول بده. اجناس به قفسه برگشت.', 'warn', B.shop.shop.name, 4200);
    const k = G.npcs.find((q) => q.shopOf === B.shop); if (k) k.say('آهای! حساب نکردی!');
  }
  const F = K.playerFlat;
  if (F && K.cityFx) {
    const use = p.work && p.work.target && p.work.target.cityUse;
    if (F.flame && F.flame[0].on && use !== 'stove') K.cityFx.flame(F, false);
    if (F.tap && F.tap.on && use !== 'sink') K.cityFx.tap(F, false);
  }
}
