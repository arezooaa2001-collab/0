// Road meshes, sidewalks, crosswalks, street lights, traffic signals, signposts
import * as THREE from 'three';
import { CHUNK, ROAD_HALF, CORRIDOR, WALK_W, vSeg, hSeg, vWalk, hWalk, nodeExits, nodeUrban, roadH, isHighway, sbType, REGION_INFO, SB, SBS } from './world.js';
import { addCollider } from './physics.js';
import { hash01, rngFor } from './noise.js';
import { mat, boxUV, Batch, MULTI } from './geo.js';
import { signTex } from './textures.js';
import { G } from './ctx.js';

const Y_ROAD = 0.06, Y_WALK = 0.17;

// ribbon along a straight line between lateral offsets a..b ; dir axis 'z' or 'x'
function ribbon(axis, c, s0, s1, a, b, y, uFn, vScale, segLen = 4) {
  const len = s1 - s0; const n = Math.max(1, Math.ceil(len / segLen));
  const P = [], N = [], UV = [], I = [];
  for (let k = 0; k <= n; k++) {
    const s = s0 + (len * k) / n;
    for (let side = 0; side < 2; side++) {
      const lat = side ? b : a;
      const x = axis === 'z' ? c + lat : s, z = axis === 'z' ? s : c + lat;
      P.push(x, roadH(x, z) + y, z); N.push(0, 1, 0);
      UV.push(uFn(lat), (s - s0) * vScale);
    }
    if (k < n) { const o = k * 2; if (axis === 'z') I.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); else I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  g.setIndex(I);
  return g;
}
// vertical curb face along line
function curb(axis, c, s0, s1, lat, y0, y1, facing) {
  const len = s1 - s0; const n = Math.max(1, Math.ceil(len / 4));
  const P = [], N = [], UV = [], I = [];
  for (let k = 0; k <= n; k++) {
    const s = s0 + (len * k) / n;
    const x = axis === 'z' ? c + lat : s, z = axis === 'z' ? s : c + lat;
    const h = roadH(x, z);
    P.push(x, h + y0, z, x, h + y1, z);
    const nx = axis === 'z' ? facing : 0, nz = axis === 'z' ? 0 : facing;
    N.push(nx, 0, nz, nx, 0, nz); UV.push(s * 0.5, 0, s * 0.5, 0.1);
    if (k < n) { const o = k * 2; const flip = (axis === 'z') !== (facing > 0); if (flip) I.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); else I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  g.setIndex(I);
  return g;
}

export function nodeKind(i, j) {
  const e = nodeExits(i, j); const c = (e.n ? 1 : 0) + (e.s ? 1 : 0) + (e.e ? 1 : 0) + (e.w ? 1 : 0);
  if (c === 0) return { kind: 'none', e, c };
  if (c === 2 && e.n && e.s) return { kind: 'ns', e, c };
  if (c === 2 && e.e && e.w) return { kind: 'ew', e, c };
  return { kind: 'cross', e, c };
}
export function nodeHasSignal(i, j) { const k = nodeKind(i, j); return k.c >= 3 && nodeUrban(i, j); }
// returns 'g' | 'y' | 'r' for axis 'ns' or 'ew'
export function signalState(i, j, axis, t = G.time) {
  const off = hash01(i, j, 3) * 26;
  const p = (t + off) % 26;
  const ns = p < 10 ? 'g' : p < 13 ? 'y' : 'r';
  const ew = p >= 13 && p < 23 ? 'g' : p >= 23 && p < 26 ? 'y' : 'r';
  return axis === 'ns' ? (p >= 13 ? 'r' : ns) : (p < 13 ? 'r' : ew);
}

const lampGeo = new THREE.SphereGeometry(0.14, 10, 8); lampGeo.userData.shared = true;

export function buildRoads(ch, bs) {
  const { ci, cj } = ch;
  const r = rngFor(ci, cj, 21);
  const x0 = ci * CHUNK, z0 = cj * CHUNK;
  const asphaltU = (lat) => (lat + ROAD_HALF) / (ROAD_HALF * 2);
  const walkU = (lat) => lat * 0.5;
  const nodeA = nodeKind(ci, cj);
  // --- vertical segment on west edge (x = x0)
  const doSeg = (axis) => {
    const exists = axis === 'z' ? vSeg(ci, cj) : hSeg(ci, cj);
    if (!exists) return;
    const walk = axis === 'z' ? vWalk(ci, cj) : hWalk(ci, cj);
    const c = axis === 'z' ? x0 : z0;
    const s0n = axis === 'z' ? z0 : x0;
    const startNode = nodeA, endNode = axis === 'z' ? nodeKind(ci, cj + 1) : nodeKind(ci + 1, cj);
    const straightKind = axis === 'z' ? 'ns' : 'ew';
    const sA = s0n + (startNode.kind === straightKind ? 0 : ROAD_HALF);
    const sB = s0n + CHUNK - (endNode.kind === straightKind ? 0 : ROAD_HALF);
    const g = ribbon(axis, c, sA, sB, -ROAD_HALF, ROAD_HALF, Y_ROAD, asphaltU, 1 / 12);
    bs.add('road', g, null, 0xffffff);
    const urbanSeg = walk;
    if (walk) {
      const wA = s0n + (startNode.kind === straightKind ? 0 : CORRIDOR), wB = s0n + CHUNK - (endNode.kind === straightKind ? 0 : CORRIDOR);
      for (const side of [-1, 1]) {
        const a = side > 0 ? ROAD_HALF : -CORRIDOR, b = side > 0 ? CORRIDOR : -ROAD_HALF;
        bs.add('walk', ribbon(axis, c, wA, wB, a, b, Y_WALK, walkU, 0.5), null, 0xffffff);
        bs.add('rough', curb(axis, c, wA, wB, side * ROAD_HALF, Y_ROAD - 0.05, Y_WALK, -side), null, 0x9a9590);
        // walkable sidewalk collider (ramp follows road height)
        const ax0 = axis === 'z' ? c + Math.min(a, b) : wA, ax1 = axis === 'z' ? c + Math.max(a, b) : wB;
        const az0 = axis === 'z' ? wA : c + Math.min(a, b), az1 = axis === 'z' ? wB : c + Math.max(a, b);
        addCollider({ k: 'box', x0: ax0, x1: ax1, z0: az0, z1: az1, y0: -50, y1: roadH((ax0 + ax1) / 2, (az0 + az1) / 2) + Y_WALK, walk: true, low: true, ramp: (x, z) => roadH(x, z) + Y_WALK, noCam: true }, ch.key);
      }
    }
    // crosswalks near urban nodes
    for (const end of [0, 1]) {
      const nk = end ? endNode : startNode;
      const ni = axis === 'z' ? ci : (end ? ci + 1 : ci), nj = axis === 'z' ? (end ? cj + 1 : cj) : cj;
      if (nk.kind !== 'cross' || !nodeUrban(ni, nj)) continue;
      const sBase = end ? s0n + CHUNK - ROAD_HALF - 3.6 : s0n + ROAD_HALF + 0.4;
      for (let k = -6; k <= 6; k += 1.0) {
        const g2 = new THREE.PlaneGeometry(0.5, 3.2); g2.rotateX(-Math.PI / 2);
        const x = axis === 'z' ? c + k : sBase + 1.6, z = axis === 'z' ? sBase + 1.6 : c + k;
        bs.add('marking', g2, mat(x, roadH(x, z) + Y_ROAD + 0.012, z, axis === 'z' ? 0 : Math.PI / 2), 0xffffff);
      }
      // stop line
      const sl = new THREE.PlaneGeometry(ROAD_HALF, 0.4); sl.rotateX(-Math.PI / 2);
      const sOff = end ? sBase - 1.2 : sBase + 4.4;
      const lat = end ? ROAD_HALF / 2 : -ROAD_HALF / 2;
      const xs = axis === 'z' ? c + (end ? -lat : lat) : sOff, zs = axis === 'z' ? sOff : c + (end ? lat : -lat);
      bs.add('marking', sl, mat(xs, roadH(xs, zs) + Y_ROAD + 0.012, zs, axis === 'z' ? 0 : Math.PI / 2), 0xffffff);
    }
    // street lights
    const hw = axis === 'z' ? isHighway(ci) : isHighway(cj);
    for (let s = 18; s < CHUNK - 10; s += 34) {
      const side = (Math.floor(s / 34) % 2 ? 1 : -1);
      const lat = side * (walk ? CORRIDOR - 0.7 : ROAD_HALF + 1.3);
      const x = axis === 'z' ? c + lat : s0n + s, z = axis === 'z' ? s0n + s : c + lat;
      streetLight(bs, x, z, axis === 'z' ? (side > 0 ? Math.PI : 0) : (side > 0 ? Math.PI / 2 : -Math.PI / 2), ch);
      if (!walk && hw && r() < 0.6) { // reflector posts opposite side
        const x2 = axis === 'z' ? c - lat : s0n + s + 8, z2 = axis === 'z' ? s0n + s + 8 : c - lat;
        bs.add('paint', boxUV(0.12, 0.9, 0.12), mat(x2, roadH(x2, z2) + 0.45, z2), 0xf4f4f4);
        bs.add('emissive', boxUV(0.13, 0.12, 0.13), mat(x2, roadH(x2, z2) + 0.8, z2), 0xff3020);
      }
    }
    // urban street furniture
    if (urbanSeg) {
      for (let s = 10; s < CHUNK - 12; s += 9 + r() * 10) {
        const side = r() < 0.5 ? 1 : -1;
        const lat = side * (CORRIDOR - 0.9);
        const x = axis === 'z' ? c + lat : s0n + s, z = axis === 'z' ? s0n + s : c + lat;
        const y = roadH(x, z) + Y_WALK;
        const rot = axis === 'z' ? (side > 0 ? Math.PI / 2 : -Math.PI / 2) : (side > 0 ? 0 : Math.PI);
        const k = r();
        if (k < 0.22) bench(bs, x, y, z, rot, ch);
        else if (k < 0.36) { bs.add('metal', new THREE.CylinderGeometry(0.28, 0.24, 0.9, 12), mat(x, y + 0.45, z), 0x3d5a3d); addCollider({ k: 'cyl', x, z, r: 0.3, y0: y, y1: y + 0.9 }, ch.key); }
        else if (k < 0.44) { bs.add('paint', new THREE.CylinderGeometry(0.13, 0.16, 0.6, 10), mat(x, y + 0.3, z), 0xc0281c); bs.add('paint', new THREE.SphereGeometry(0.14, 10, 6), mat(x, y + 0.62, z), 0xc0281c); addCollider({ k: 'cyl', x, z, r: 0.18, y0: y, y1: y + 0.7 }, ch.key); }
        else if (k < 0.78) ch.cityTrees.push({ x: x - (axis === 'z' ? side * 0.3 : 0), z: z - (axis === 'z' ? 0 : side * 0.3), y });
        else if (k < 0.84) busStop(bs, x, y, z, rot, ch);
      }
    }
  };
  doSeg('z'); doSeg('x');

  // intersection square
  if (nodeA.kind === 'cross') {
    const g = new THREE.PlaneGeometry(ROAD_HALF * 2, ROAD_HALF * 2, 4, 4); g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position; const uv = g.attributes.uv;
    for (let k = 0; k < pos.count; k++) { const x = pos.getX(k) + x0, z = pos.getZ(k) + z0; pos.setY(k, roadH(x, z) + Y_ROAD); uv.setXY(k, x / 6, z / 6); }
    bs.add('asphalt', g, mat(x0, 0, z0), 0xffffff);
    const urban = nodeUrban(ci, cj);
    if (urban) {
      // sidewalk corners
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const cx = x0 + sx * (ROAD_HALF + WALK_W / 2), cz = z0 + sz * (ROAD_HALF + WALK_W / 2);
        const cg = new THREE.PlaneGeometry(WALK_W, WALK_W); cg.rotateX(-Math.PI / 2);
        bs.add('walk', cg, mat(cx, roadH(cx, cz) + Y_WALK, cz), 0xffffff);
        addCollider({ k: 'box', x0: cx - 1.5, x1: cx + 1.5, z0: cz - 1.5, z1: cz + 1.5, y0: -50, y1: roadH(cx, cz) + Y_WALK, walk: true, low: true, ramp: (x, z) => roadH(x, z) + Y_WALK, noCam: true }, ch.key);
      }
    }
    if (nodeHasSignal(ci, cj)) trafficSignals(ch, x0, z0, nodeA.e);
    // signposts at highway superblock corners
    if (isHighway(ci) && isHighway(cj)) signposts(ch, x0, z0, nodeA.e);
  } else if (nodeA.kind === 'ns' || nodeA.kind === 'ew') {
    // straight through: segment already spans node (no gap) -> nothing
  }
}

function streetLight(bs, x, z, rot, ch) {
  const y = roadH(x, z);
  bs.add('metal', new THREE.CylinderGeometry(0.07, 0.12, 7.2, 8), mat(x, y + 3.6, z), 0x5a6068);
  const arm = new THREE.CylinderGeometry(0.05, 0.05, 2.2, 6); arm.rotateZ(Math.PI / 2);
  const ax = Math.cos(rot), az = -Math.sin(rot);
  bs.add('metal', arm, mat(x + ax * 1.0, y + 7.05, z + az * 1.0, rot), 0x5a6068);
  bs.add('metal', boxUV(0.7, 0.14, 0.32), mat(x + ax * 2.05, y + 7.0, z + az * 2.05, rot), 0x3a3f45);
  bs.add('lamp', boxUV(0.55, 0.04, 0.24), mat(x + ax * 2.05, y + 6.92, z + az * 2.05, rot), 0xffd9a0);
  addCollider({ k: 'cyl', x, z, r: 0.14, y0: y, y1: y + 7 }, ch.key);
  ch.lights.push({ x: x + ax * 2.05, y: y + 6.85, z: z + az * 2.05 });
}

export function bench(bs, x, y, z, rot, ch) {
  const c = Math.cos(rot), s = Math.sin(rot);
  for (let k = 0; k < 3; k++) bs.add('wood', boxUV(1.7, 0.05, 0.12), mat(x - s * (k * 0.14 - 0.14), y + 0.45, z - c * (k * 0.14 - 0.14), rot), 0xb07a48);
  for (let k = 0; k < 2; k++) bs.add('wood', boxUV(1.7, 0.12, 0.04), mat(x + s * 0.24, y + 0.65 + k * 0.17, z + c * 0.24, rot, 1, 1, 1, -0.15), 0xb07a48);
  for (const e of [-0.75, 0.75]) bs.add('metal', boxUV(0.06, 0.45, 0.5), mat(x + c * e, y + 0.22, z - s * e, rot), 0x2b2b2e);
  addCollider({ k: 'obb', x, z, hx: 0.85, hz: 0.3, a: rot, y0: y, y1: y + 0.5, walk: true }, ch.key);
  ch.seats.push({ x: x - s * 0.02, y: y + 0.47, z: z - c * 0.02, rot: rot + Math.PI });
}

function busStop(bs, x, y, z, rot, ch) {
  const c = Math.cos(rot), s = Math.sin(rot);
  bs.add('metal', boxUV(3.2, 0.08, 1.4), mat(x + s * 0.3, y + 2.5, z + c * 0.3, rot), 0x3a4048);
  bs.add('glass', boxUV(3.0, 2.2, 0.04), mat(x + s * 0.9, y + 1.25, z + c * 0.9, rot), 0xffffff);
  for (const e of [-1.5, 1.5]) bs.add('metal', boxUV(0.08, 2.5, 0.08), mat(x + c * e + s * 0.9, y + 1.25, z - s * e + c * 0.9, rot), 0x3a4048);
  bs.add('wood', boxUV(2.6, 0.06, 0.4), mat(x + s * 0.65, y + 0.45, z + c * 0.65, rot), 0x8a6040);
  bs.add('lamp', boxUV(1.0, 1.4, 0.06), mat(x + c * 1.0 + s * 0.88, y + 1.4, z - s * 1.0 + c * 0.88, rot), 0x7fb8ff);
  addCollider({ k: 'obb', x: x + s * 0.9, z: z + c * 0.9, hx: 1.5, hz: 0.1, a: rot, y0: y, y1: y + 2.5 }, ch.key);
  ch.seats.push({ x: x + s * 0.6, y: y + 0.48, z: z + c * 0.6, rot: rot + Math.PI });
}

const SIG_COL = { r: 0xff2a1a, y: 0xffb020, g: 0x20ff6a };
let sigLampMat = null;
function trafficSignals(ch, x0, z0, e) {
  // poles + housings: one static mesh; the 12 lamps: one instanced mesh whose colours switch with the phase
  const b = new Batch(); const lamps = [];
  const corners = [[1, 1, 'ns', Math.PI], [-1, -1, 'ns', 0], [1, -1, 'ew', -Math.PI / 2], [-1, 1, 'ew', Math.PI / 2]];
  const poleG = new THREE.CylinderGeometry(0.08, 0.1, 4.6, 8), boxG = new THREE.BoxGeometry(0.4, 1.15, 0.3), visorG = new THREE.BoxGeometry(0.3, 0.04, 0.16);
  for (const [sx, sz, axis, rot] of corners) {
    const px = x0 + sx * (ROAD_HALF + 1.2), pz = z0 + sz * (ROAD_HALF + 1.2), y = roadH(px, pz) + Y_WALK;
    b.add(poleG, mat(px, y + 2.3, pz), 0x2c3036, MULTI.metal);
    b.add(boxG, mat(px, y + 4.0, pz, rot), 0x2c3036, MULTI.metal);
    const fx = Math.sin(rot), fz = Math.cos(rot);
    ['r', 'y', 'g'].forEach((col, k) => {
      b.add(visorG, mat(px + fx * 0.2, y + 4.52 - k * 0.36, pz + fz * 0.2, rot), 0x1a1d22, MULTI.plastic);
      lamps.push({ x: px + fx * 0.14, y: y + 4.35 - k * 0.36, z: pz + fz * 0.14, rot, axis, col });
    });
    addCollider({ k: 'cyl', x: px, z: pz, r: 0.12, y0: y, y1: y + 4.6 }, ch.key);
  }
  poleG.dispose(); boxG.dispose(); visorG.dispose();
  const poles = new THREE.Mesh(b.build(), G.mats.multi); poles.castShadow = true; poles.receiveShadow = true;
  poles.matrixAutoUpdate = false; ch.group.add(poles);
  if (!sigLampMat) sigLampMat = new THREE.MeshBasicMaterial({ toneMapped: false });
  const im = new THREE.InstancedMesh(lampGeo, sigLampMat, lamps.length); const m4 = new THREE.Matrix4(); const c = new THREE.Color();
  lamps.forEach((l, i) => { m4.compose(new THREE.Vector3(l.x, l.y, l.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), l.rot), new THREE.Vector3(1, 1, 0.5)); im.setMatrixAt(i, m4); im.setColorAt(i, c.setHex(0x111111)); });
  im.computeBoundingSphere(); ch.group.add(im); ch.disposables.push(im);
  let last = '';
  ch.anims.push({
    update: () => {
      const a = signalState(ch.ci, ch.cj, 'ns'), bb = signalState(ch.ci, ch.cj, 'ew');
      const k = a + bb; if (k === last) return; last = k;
      lamps.forEach((l, i) => { const on = (l.axis === 'ns' ? a : bb) === l.col; c.setHex(SIG_COL[l.col]); if (!on) c.multiplyScalar(0.1); im.setColorAt(i, c); });
      im.instanceColor.needsUpdate = true;
    },
  });
}

function signposts(ch, x0, z0, e) {
  const I = Math.round(x0 / SBS), J = Math.round(z0 / SBS);
  // node at superblock corner (I,J): superblocks around: (I-1..I, J-1..J)
  const dirs = [
    ['n', 0, 1, [I, J], [I - 1, J]], ['s', 0, -1, [I - 1, J - 1], [I, J - 1]], ['e', 1, 0, [I, J - 1], [I, J]], ['w', -1, 0, [I - 1, J], [I - 1, J - 1]],
  ];
  for (const [d, dx, dz, right, left] of dirs) {
    if (!e[d]) continue;
    // sign stands before the node for traffic coming from opposite direction (facing them), right side
    const px = x0 - dx * 16 + (dz !== 0 ? -dz * (ROAD_HALF + 2.2) : 0), pz = z0 - dz * 16 + (dx !== 0 ? dx * (ROAD_HALF + 2.2) : 0);
    const y = roadH(px, pz);
    const tR = REGION_INFO[sbType(right[0], right[1])].name, tL = REGION_INFO[sbType(left[0], left[1])].name;
    const tex = signTex('← ' + tL + '   |   ' + tR + ' →', '#0f6b3a', '#ffffff', 1024, 128);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 0.8), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, side: THREE.DoubleSide }));
    const rot = Math.atan2(-dx, -dz);
    m.position.set(px, y + 3.4, pz); m.rotation.y = rot;
    m.updateMatrix(); m.matrixAutoUpdate = false;
    ch.group.add(m); ch.ownMats.push(m.material);
    const pg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.4, 6), new THREE.MeshStandardMaterial({ color: 0x777777, metalness: 0.6, roughness: 0.4 }));
    pg.position.set(px, y + 1.7, pz); pg.updateMatrix(); pg.matrixAutoUpdate = false; ch.group.add(pg); ch.ownMats.push(pg.material);
  }
}
