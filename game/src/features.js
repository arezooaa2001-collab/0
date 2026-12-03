// Set-piece features used by region generators (static geometry, animated parts, interactables, spawns)
import * as THREE from 'three';
import { G } from './ctx.js';
import { U } from './materials.js';
import { mat, boxUV, gableRoof, jitterColor, Batch } from './geo.js';
import { heightAt, normalAt } from './terrain.js';
import { addCollider } from './physics.js';
import { frame, lbox, hingedDoor, house, shopSign } from './buildings.js';
import { CHUNK, WL, roadH } from './world.js';
import { pick, range, mulberry32, smoothstep, clamp, lerp } from './noise.js';
import { signTex, radialGlowTex, makeCanvasTexture, FONT } from './textures.js';
import { rockGeo } from './nature.js';
import { bench } from './roads.js';

const inChunk = (ch, x, z) => x >= ch.ci * CHUNK && x < ch.ci * CHUNK + CHUNK && z >= ch.cj * CHUNK && z < ch.cj * CHUNK + CHUNK;
const near = (x, z, R) => { const c = G.camera.position; return (c.x - x) ** 2 + (c.z - z) ** 2 < R * R; };
function addMesh(ch, geo, material, x, y, z, ry = 0, parent) { const m = new THREE.Mesh(geo, material); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = true; m.receiveShadow = true; (parent || ch.group).add(m); return m; }
function sign(ctx, x, y, z, rot, text, bg = '#1a5a30', w = 3) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), new THREE.MeshStandardMaterial({ map: signTex(text, bg, '#fff', 512, 128), roughness: 0.6, side: THREE.DoubleSide }));
  m.position.set(x, y, z); m.rotation.y = rot; ctx.ch.group.add(m); ctx.ch.ownMats.push(m.material);
  ctx.bs.add('wood', boxUV(0.12, y - heightAt(x, z), 0.12), mat(x, (y + heightAt(x, z)) / 2 - 0.2, z), 0xffffff);
  return m;
}
const shared = {};
function sm(key, fn) { if (!shared[key]) { shared[key] = fn(); } return shared[key]; }
const waterMat = () => sm('pw', () => new THREE.MeshStandardMaterial({ color: 0x2a8ec8, roughness: 0.04, metalness: 0.2, transparent: true, opacity: 0.78 }));
const animWaterMat = () => sm('awm', () => {
  const m = new THREE.MeshStandardMaterial({ color: 0x3aa0d8, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.82 });
  m.onBeforeCompile = (sh) => { sh.uniforms.uTime = U.uTime; sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.z += sin(position.x*2.0+uTime*2.0)*0.03 + cos(position.y*2.3+uTime*1.7)*0.03;'); };
  return m;
});

// ---------------- city ----------------
const holoMat = () => sm('holo', () => {
  const m = new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime }, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uTime; varying vec2 vUv; void main(){ float b = sin(vUv.y*40.0 - uTime*3.0)*0.5+0.5; vec3 c = 0.5+0.5*cos(6.2831*(vUv.x*0.6+uTime*0.08+vec3(0.0,0.33,0.67)));
      float frame = step(0.03, vUv.x)*step(vUv.x,0.97)*step(0.04,vUv.y)*step(vUv.y,0.96); float wave = smoothstep(0.4,0.5,sin(vUv.x*12.0+uTime*2.0+sin(vUv.y*6.0))*0.5+0.5);
      gl_FragColor = vec4(c*(0.5+0.5*b)*(0.6+0.6*wave), (0.35+0.4*b)*frame + (1.0-frame)*0.9); }` });
  return m;
});
export function neonStrips(ctx, x, z, w, d, h, rot) {
  const r = ctx.r; const f = frame(x, ctx.y, z, rot);
  const cols = [0xff2bd6, 0x2bf0ff, 0x8a2bff, 0xff6a2b, 0x2bff7a];
  const c1 = pick(r, cols), c2 = pick(r, cols);
  for (const sx of [-1, 1]) lbox(ctx, f, 'emissive', sx * w / 2, h / 2 + 2, d / 2 + 0.06, 0.18, h - 4, 0.08, c1);
  for (let y = 8; y < h - 2; y += 10.5) lbox(ctx, f, 'emissive', 0, y, d / 2 + 0.07, w, 0.14, 0.06, c2);
  if (r() < 0.55) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.7, w * 0.4), holoMat());
    m.position.set(f.x(0, d / 2 + 0.5), ctx.y + h * 0.55, f.z(0, d / 2 + 0.5)); m.rotation.y = rot; ctx.ch.group.add(m);
  } else shopSign(ctx, f, 0, h * 0.4, d / 2 + 0.1, Math.min(10, w * 0.8), pick(r, ['گیم‌نت', 'سینما', 'نئون', 'کافه شب', 'موزیک', 'آرکید']), pick(r, ['#ff2bd6', '#2b9bff', '#8a2bff', '#ff6a2b']));
}

export function fountain(ctx, x, z, neon = false, s = 1) {
  const { ch } = ctx; const y = heightAt(x, z);
  const ring = new THREE.CylinderGeometry(4.2 * s, 4.4 * s, 0.7, 32, 1, true);
  ctx.bs.add('stone', ring, mat(x, y + 0.35, z), 0xc8c0b4);
  ctx.bs.add('stone', new THREE.CylinderGeometry(3.8 * s, 3.8 * s, 0.7, 32, 1, true), mat(x, y + 0.35, z), 0xb8b0a4);
  ctx.bs.add('stone', new THREE.TorusGeometry(4.0 * s, 0.25, 6, 32).rotateX(Math.PI / 2), mat(x, y + 0.7, z), 0xd8d0c4);
  ctx.bs.add('stone', new THREE.CylinderGeometry(0.5, 0.7, 2.4 * s, 12), mat(x, y + 1.2 * s, z), 0xd0c8bc);
  ctx.bs.add('stone', new THREE.CylinderGeometry(1.6 * s, 0.4, 0.4, 20), mat(x, y + 2.4 * s, z), 0xd0c8bc);
  const wg = new THREE.CircleGeometry(3.85 * s, 32); wg.rotateX(-Math.PI / 2);
  addMesh(ch, wg, animWaterMat(), x, y + 0.55, z).castShadow = false;
  addCollider({ k: 'cyl', x, z, r: 4.4 * s, y0: y, y1: y + 0.75, walk: true }, ch.key);
  if (neon) ctx.bs.add('emissive', new THREE.TorusGeometry(4.05 * s, 0.06, 4, 48).rotateX(Math.PI / 2), mat(x, y + 0.98, z), 0x2bf0ff);
  ch.anims.push({ update(dt) {
    if (!near(x, z, 70) || !G.particles) return;
    G.particles.emit('water', x, y + 2.7 * s, z, 0, 4.2, 0, 3, 1.5, { spreadY: 0.15 });
    G.particles.emit('water', x, y + 2.5 * s, z, 0, 1.0, 0, 2, 2.2, { spreadY: 0.1, size: 0.8 });
  } });
  ch.spawns.fixed.push({ kind: 'sound', sound: 'fountain', x, z });
}

export function fence(ctx, x0, z0, x1, z1, color) {
  const len = Math.hypot(x1 - x0, z1 - z0); const n = Math.max(1, Math.round(len / 2)); const a = Math.atan2(x1 - x0, z1 - z0);
  for (let i = 0; i <= n; i++) { const t = i / n; const x = lerp(x0, x1, t), z = lerp(z0, z1, t); if (!inChunk(ctx.ch, x, z)) continue; ctx.bs.add('paint', boxUV(0.1, 1.1, 0.1), mat(x, heightAt(x, z) + 0.55, z), color); }
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n; const x = lerp(x0, x1, t), z = lerp(z0, z1, t); if (!inChunk(ctx.ch, x, z)) continue; const y = heightAt(x, z);
    for (const hy of [0.45, 0.9]) ctx.bs.add('paint', boxUV(0.05, 0.09, len / n), mat(x, y + hy, z, a), color);
  }
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  addCollider({ k: 'obb', x: cx, z: cz, hx: 0.08, hz: len / 2, a, y0: heightAt(cx, cz) - 1, y1: heightAt(cx, cz) + 1.1, walk: false }, ctx.ch.key);
}

export function pool(ctx, x, z, w, d) {
  const { ch } = ctx; const y = heightAt(x, z); const f = frame(x, y, z, 0); const H = 1.65;
  for (const [lx, lz, ww, dd] of [[0, d / 2, w + 0.5, 0.25], [0, -d / 2, w + 0.5, 0.25], [w / 2, 0, 0.25, d], [-w / 2, 0, 0.25, d]]) lbox(ctx, f, 'paint', lx, H / 2, lz, ww, H, dd, 0xf0f0f0, { col: true });
  lbox(ctx, f, 'paint', 0, 0.05, 0, w, 0.1, d, 0x5ab0d8);
  const wg = new THREE.PlaneGeometry(w - 0.1, d - 0.1); wg.rotateX(-Math.PI / 2);
  addMesh(ch, wg, animWaterMat(), x, y + H - 0.12, z).castShadow = false;
  for (let k = 0; k < 3; k++) lbox(ctx, f, 'wood', w / 2 + 0.6 + k * 0.01, 0.28 + k * 0.5, -d / 2 + 0.9 + k * 0.35, 1.0, 0.12, 0.6, 0xffffff, { col: true });
  ch.waterVols.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, y: y + H - 0.12, bottom: y + 0.1 });
  G.waterVols.push(ch.waterVols[ch.waterVols.length - 1]); ch.waterVols[ch.waterVols.length - 1].chunk = ch.key;
  // loungers
  for (let k = 0; k < 2; k++) lbox(ctx, f, 'plastic', -w / 2 + 1 + k * 1.5, 0.35, d / 2 + 1.4, 0.7, 0.12, 1.9, 0xffffff, { col: true });
}

export function playground(ctx, x, z) {
  const { ch } = ctx; const y = heightAt(x, z); const f = frame(x, y, z, 0);
  // sand pit
  const sp = new THREE.PlaneGeometry(14, 10); sp.rotateX(-Math.PI / 2); ctx.bs.add('sand', sp, mat(x, y + 0.04, z), 0xffffff);
  // swings
  for (const sx of [-3, 0]) {
    for (const e of [-1.2, 1.2]) { const g = boxUV(0.1, 2.6, 0.1); ctx.bs.add('metal', g, mat(f.x(sx + e, -2), y + 1.3, f.z(sx + e, -2), 0, 1, 1, 1, 0, e > 0 ? -0.15 : 0.15), 0xd04040); }
  }
  ctx.bs.add('metal', new THREE.CylinderGeometry(0.06, 0.06, 6.4, 6).rotateZ(Math.PI / 2), mat(x - 1.5, y + 2.55, z - 2), 0xd04040);
  const swings = [];
  for (const sx of [-3.6, -2.4, -0.6, 0.6]) {
    const pivot = new THREE.Group(); pivot.position.set(x + sx, y + 2.5, z - 2);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.25), sm('swingseat', () => new THREE.MeshStandardMaterial({ color: 0x2a6ad0 }))); seat.position.y = -2.0;
    const rope = new THREE.Mesh(new THREE.BoxGeometry(0.02, 2.0, 0.02), sm('rope', () => new THREE.MeshStandardMaterial({ color: 0x777777 }))); rope.position.set(-0.22, -1.0, 0);
    const rope2 = rope.clone(); rope2.position.x = 0.22;
    pivot.add(seat, rope, rope2); ch.group.add(pivot); swings.push({ pivot, ph: Math.random() * 6, amp: 0.2 + Math.random() * 0.5 });
  }
  // slide
  lbox(ctx, f, 'metal', 3.5, 1.1, -1, 1.0, 0.08, 0.08, 0x3070d0);
  for (let k = 0; k < 5; k++) lbox(ctx, f, 'metal', 3.5, 0.3 + k * 0.4, -1.4, 0.8, 0.05, 0.08, 0x777777);
  lbox(ctx, f, 'paint', 3.5, 2.0, -1.2, 1.0, 0.08, 1.0, 0xf0c020, { col: true });
  lbox(ctx, f, 'plastic', 3.5, 1.0, 0.6, 0.8, 0.06, 3.6, 0xf04040, { rx: 0.55 });
  // seesaw
  const see = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 3.4), sm('seesaw', () => new THREE.MeshStandardMaterial({ color: 0x40b050 })));
  see.position.set(x - 2, y + 0.5, z + 2.5); ch.group.add(see);
  ctx.bs.add('metal', boxUV(0.2, 0.5, 0.2), mat(x - 2, y + 0.25, z + 2.5), 0x555555);
  ch.anims.push({ update(dt, t) { if (!near(x, z, 60)) return; for (const s of swings) s.pivot.rotation.x = Math.sin(t * 1.9 + s.ph) * s.amp; see.rotation.x = Math.sin(t * 1.2) * 0.25; } });
  addCollider({ k: 'box', x0: x + 2.9, x1: x + 4.1, z0: z - 1.8, z1: z - 0.6, y0: y, y1: y + 2.05, walk: true }, ch.key);
}

// ---------------- persian bazaar ----------------
function persianTileTex() {
  return sm('ptile', () => {
    const { canvas, ctx, tex } = makeCanvasTexture(256, 256);
    ctx.fillStyle = '#0f6c8a'; ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const cx = x * 64 + 32, cy = y * 64 + 32;
      ctx.fillStyle = '#1ec0c8'; ctx.beginPath();
      for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; const r = k % 2 ? 14 : 28; ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } ctx.fill();
      ctx.fillStyle = '#f4e8c8'; ctx.beginPath(); ctx.arc(cx, cy, 8, 0, 7); ctx.fill();
      ctx.fillStyle = '#e8b030'; ctx.beginPath(); ctx.arc(cx, cy, 4, 0, 7); ctx.fill();
      ctx.strokeStyle = '#f4e8c8'; ctx.lineWidth = 2; ctx.strokeRect(x * 64 + 2, y * 64 + 2, 60, 60);
    }
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
    return tex;
  });
}
const tileMat = () => sm('tilemat', () => new THREE.MeshStandardMaterial({ map: persianTileTex(), roughness: 0.3, metalness: 0.1 }));
function archShape(w, h) {
  const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(-w / 2, h - w / 2); s.quadraticCurveTo(-w / 2, h + w * 0.15, 0, h + w * 0.25); s.quadraticCurveTo(w / 2, h + w * 0.15, w / 2, h - w / 2); s.lineTo(w / 2, 0); s.lineTo(-w / 2, 0); return s;
}
export function persianBuilding(ctx, x, z, w, d, rot) {
  const { ch, r } = ctx; const f = frame(x, ctx.y, z, rot); const H = 7.5;
  const col = jitterColor(pick(r, [0xd8b88a, 0xe0c49a, 0xcfa878]), r, 0.05);
  lbox(ctx, f, 'paint', 0, H / 2, -0.6, w, H, d - 1.2, col, { col: true });
  // arcade of arches on the front
  const n = Math.max(1, Math.floor(w / 3.2));
  for (let k = 0; k < n; k++) {
    const ax = -w / 2 + (k + 0.5) * (w / n);
    const g = new THREE.ExtrudeGeometry(archShape(2.2, 3.2), { depth: 0.1, bevelEnabled: false });
    ctx.bs.add('emissive', g, mat(f.x(ax, d / 2 - 1.15), ctx.y, f.z(ax, d / 2 - 1.15), rot), r() < 0.6 ? 0x3a2a1a : 0xffc070);
    lbox(ctx, f, 'paint', ax + w / n / 2, 2.0, d / 2 - 0.4, 0.5, 4.0, 0.5, new THREE.Color(col).multiplyScalar(0.92), { col: true });
    const g2 = new THREE.ExtrudeGeometry(archShape(1.0, 1.4), { depth: 0.1, bevelEnabled: false });
    ctx.bs.add('emissive', g2, mat(f.x(ax, d / 2 - 1.15), ctx.y + 4.6, f.z(ax, d / 2 - 1.15), rot), 0x203040);
  }
  lbox(ctx, f, 'paint', 0, 4.15, d / 2 - 0.6, w, 0.3, 1.2, new THREE.Color(col).multiplyScalar(0.85));
  // tile band
  const band = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.8), tileMat()); band.position.set(f.x(0, d / 2 - 1.14), ctx.y + 6.6, f.z(0, d / 2 - 1.14)); band.rotation.y = rot; band.matrixAutoUpdate = false; band.updateMatrix(); ch.group.add(band);
  if (r() < 0.45) { // small dome
    const dg = new THREE.SphereGeometry(Math.min(w, d) * 0.28, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2);
    const dm = new THREE.Mesh(dg, tileMat()); dm.position.set(f.x(0, -0.6), ctx.y + H, f.z(0, -0.6)); dm.scale.y = 1.15; dm.castShadow = true; ch.group.add(dm);
    ctx.bs.add('chrome', new THREE.ConeGeometry(0.15, 1.4, 8), mat(f.x(0, -0.6), ctx.y + H + Math.min(w, d) * 0.32 + 0.6, f.z(0, -0.6)), 0xe8c060);
  }
  // hanging lanterns + goods outside
  for (let k = 0; k < n; k++) { const ax = -w / 2 + (k + 0.5) * (w / n); lbox(ctx, f, 'lamp', ax, 3.3, d / 2 - 0.2, 0.25, 0.35, 0.25, pick(r, [0xffb040, 0xff6040, 0x60c0ff])); }
  for (let k = 0; k < 3; k++) { const ax = (r() - 0.5) * (w - 2); lbox(ctx, f, 'fabric', ax, 0.3, d / 2 + 0.4, 0.8, 0.6, 0.6, new THREE.Color().setHSL(r(), 0.7, 0.5), { col: true }); }
  ch.buildings.push({ ...f.box(-w / 2, w / 2, -d / 2, d / 2), h: H });
}
export function grandDome(ctx, x, z) {
  const { ch } = ctx; const y = heightAt(x, z); const f = frame(x, y, z, 0);
  lbox(ctx, f, 'paint', 0, 7, -6, 36, 14, 30, 0xd8bc90, { col: true });
  const dm = new THREE.Mesh(new THREE.SphereGeometry(13, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), tileMat()); dm.position.set(x, y + 18, z - 6); dm.scale.y = 1.25; dm.castShadow = true; ch.group.add(dm);
  ctx.bs.add('paint', new THREE.CylinderGeometry(13.2, 13.2, 4, 32), mat(x, y + 16, z - 6), 0xe0c8a0);
  ctx.bs.add('chrome', new THREE.ConeGeometry(0.4, 3, 8), mat(x, y + 35.5, z - 6), 0xe8c060);
  ctx.bs.add('chrome', new THREE.SphereGeometry(0.6, 12, 8), mat(x, y + 34, z - 6), 0xe8c060);
  // portal (iwan)
  lbox(ctx, f, 'paint', 0, 11, 9.5, 18, 22, 3, 0xd0b080, { col: true });
  const portal = new THREE.Mesh(new THREE.ExtrudeGeometry(archShape(9, 12), { depth: 0.2, bevelEnabled: false }), tileMat());
  portal.position.set(x, y, z + 11.05); ch.group.add(portal);
  const inner = new THREE.Mesh(new THREE.ExtrudeGeometry(archShape(6, 9), { depth: 0.2, bevelEnabled: false }), sm('portalIn', () => new THREE.MeshStandardMaterial({ color: 0x3a2a1a, emissive: 0x281a08 })));
  inner.position.set(x, y, z + 11.1); ch.group.add(inner);
  for (const sx of [-1, 1]) { // minarets
    const mx = x + sx * 12, mz = z + 9.5;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.3, 34, 16), tileMat()); m.position.set(mx, y + 17, mz); m.castShadow = true; ch.group.add(m);
    ctx.bs.add('paint', new THREE.CylinderGeometry(1.8, 1.4, 1.2, 16), mat(mx, y + 28, mz), 0xd8bc90);
    ctx.bs.add('paint', new THREE.CylinderGeometry(0.9, 0.9, 3, 12), mat(mx, y + 35.5, mz), 0xd8bc90);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(1.0, 12, 8, 0, 6.29, 0, Math.PI / 2), tileMat()); cap.position.set(mx, y + 37, mz); ch.group.add(cap);
    addCollider({ k: 'cyl', x: mx, z: mz, r: 1.3, y0: y, y1: y + 37 }, ch.key);
  }
  persianPool(ctx, x, z + 26);
  ch.buildings.push({ x0: x - 18, x1: x + 18, z0: z - 21, z1: z + 11, h: 30 });
}
export function persianPool(ctx, x, z) {
  const { ch } = ctx; const y = heightAt(x, z); const f = frame(x, y, z, 0);
  for (const [lx, lz, w, d] of [[0, 4.2, 22.8, 0.4], [0, -4.2, 22.8, 0.4], [11.2, 0, 0.4, 8], [-11.2, 0, 0.4, 8]]) lbox(ctx, f, 'stone', lx, 0.25, lz, w, 0.5, d, 0xe0d8c8, { col: true });
  const b = new THREE.Mesh(new THREE.PlaneGeometry(22, 8).rotateX(-Math.PI / 2), tileMat()); b.position.set(x, y + 0.05, z); ch.group.add(b);
  addMesh(ch, new THREE.PlaneGeometry(22, 8).rotateX(-Math.PI / 2), animWaterMat(), x, y + 0.38, z).castShadow = false;
  ch.anims.push({ update() { if (!near(x, z, 60) || !G.particles) return; for (let k = -4; k <= 4; k += 2) G.particles.emit('water', x + k * 2.2, y + 0.4, z, 0, 3.2, 0, 1, 0.25, { spreadY: 0.1 }); } });
  for (let k = -5; k <= 5; k++) { const gp = new THREE.PlaneGeometry(1.8, 1.2).rotateX(-Math.PI / 2); for (const s of [-1, 1]) ctx.bs.add('grassPatch', gp, mat(x + k * 2, y + 0.06, z + s * 5.3), new THREE.Color().setHSL(0.9 + Math.random() * 0.2, 0.7, 0.55)); }
}
export function stall(ctx, x, z, rot) {
  const { r } = ctx; const y = heightAt(x, z); const f = frame(x, y, z, 0);
  const c = Math.cos(rot), s = Math.sin(rot);
  ctx.bs.add('wood', boxUV(2.4, 0.9, 1.2), mat(x, y + 0.45, z, rot), 0xffffff);
  for (const [ex, ez] of [[-1.15, -0.55], [1.15, -0.55], [-1.15, 0.55], [1.15, 0.55]]) ctx.bs.add('wood', boxUV(0.08, 2.4, 0.08), mat(x + ex * c + ez * s, y + 1.2, z - ex * s + ez * c, rot), 0xffffff);
  ctx.bs.add('fabric', boxUV(2.7, 0.06, 1.6), mat(x, y + 2.45, z, rot, 1, 1, 1, 0.12), pick(r, [0xd03030, 0x3050c0, 0xe0a020, 0x309050, 0xc040a0]));
  for (let k = 0; k < 6; k++) ctx.bs.add('plastic', new THREE.SphereGeometry(0.12, 6, 4), mat(x + (k - 2.5) * 0.35 * c, y + 0.98, z - (k - 2.5) * 0.35 * s, 0), pick(r, [0xff4020, 0xffa020, 0x60c020, 0xe0e030, 0x8020a0]));
  addCollider({ k: 'obb', x, z, hx: 1.25, hz: 0.65, a: rot, y0: y, y1: y + 0.9 }, ctx.ch.key);
  ctx.ch.spawns.fixed.push({ kind: 'npc', x: x - 1.0 * s, z: z - 1.0 * c, rot: rot + Math.PI, pose: 'stand', outfit: 'vendor' });
}

// ---------------- nature props ----------------
export function log(ctx, x, z, rot) {
  if (!inChunk(ctx.ch, x, z)) return; const y = heightAt(x, z); const L = 3 + ctx.r() * 3;
  ctx.bs.add('wood', new THREE.CylinderGeometry(0.35, 0.4, L, 10).rotateZ(Math.PI / 2), mat(x, y + 0.3, z, rot), 0x8a6a4a);
  addCollider({ k: 'obb', x, z, hx: L / 2, hz: 0.4, a: rot, y0: y, y1: y + 0.65 }, ctx.ch.key);
}
export function mushroom(ctx, x, z) {
  if (!inChunk(ctx.ch, x, z)) return; const y = heightAt(x, z); const s = 0.6 + ctx.r() * 0.8;
  ctx.bsIn.add('paint', new THREE.CylinderGeometry(0.03 * s, 0.04 * s, 0.14 * s, 6), mat(x, y + 0.07 * s, z), 0xf0e8d8);
  ctx.bsIn.add('paint', new THREE.SphereGeometry(0.09 * s, 8, 5, 0, 6.29, 0, Math.PI / 2), mat(x, y + 0.13 * s, z), ctx.r() < 0.5 ? 0xd02a20 : 0xb08050);
}
export function trailRibbon(ctx, sx, sz, R) {
  const { ch } = ctx; const P = [], N = [], UV = [], C = [], I = [];
  const steps = 360; let prevIn = false, base = -1;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2; const cx = sx + Math.cos(a) * R, cz = sz + Math.sin(a) * R;
    const inside = inChunk(ch, cx, cz) || inChunk(ch, sx + Math.cos(a - 0.0175) * R, sz + Math.sin(a - 0.0175) * R);
    if (inside) {
      const v = P.length / 3;
      for (const off of [-3, 3]) { const x = sx + Math.cos(a) * (R + off), z = sz + Math.sin(a) * (R + off); P.push(x, heightAt(x, z) + 0.06, z); N.push(0, 1, 0); UV.push(off > 0 ? 1 : 0, i * 0.4); const v = 0.85 + 0.3 * Math.sin(i * 1.7 + off) * Math.sin(i * 0.37); C.push(0.3 * v, 0.2 * v, 0.11 * v); }
      if (prevIn) I.push(v - 2, v, v - 1, v - 1, v, v + 1);
    }
    prevIn = inside;
  }
  if (!I.length) return;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
  ctx.bs.add('dirt', fixUp(g), null, 0xffffff);
}
export function pathRibbon(ctx, x0, z0, x1, z1, w) {
  const { ch } = ctx; const len = Math.hypot(x1 - x0, z1 - z0); const n = Math.ceil(len / 3); const dx = (x1 - x0) / len, dz = (z1 - z0) / len;
  const P = [], N = [], UV = [], I = []; let prev = false;
  for (let i = 0; i <= n; i++) {
    const t = i / n; const cx = lerp(x0, x1, t), cz = lerp(z0, z1, t); const inside = inChunk(ch, cx, cz) || inChunk(ch, cx - dx * 3, cz - dz * 3);
    if (inside) { const v = P.length / 3; for (const s of [-1, 1]) { const x = cx - dz * s * w / 2, z = cz + dx * s * w / 2; P.push(x, heightAt(x, z) + 0.05, z); N.push(0, 1, 0); UV.push(s * w / 4, t * len / 2); } if (prev) I.push(v - 2, v - 1, v, v - 1, v + 1, v); }
    prev = inside;
  }
  if (!I.length) return;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setIndex(I);
  // fix winding by computing normals check
  ctx.bs.add('walk', fixUp(g), null, 0xe8dcc0);
}
function fixUp(g) { // ensure up-facing triangles
  const p = g.attributes.position, idx = g.index.array;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < idx.length; i += 3) { a.fromBufferAttribute(p, idx[i]); b.fromBufferAttribute(p, idx[i + 1]); c.fromBufferAttribute(p, idx[i + 2]); const ny = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z); if (ny < 0) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } }
  return g;
}
export function pathRing(ctx, sx, sz, R, w) {
  const { ch } = ctx; const P = [], N = [], UV = [], I = []; let prev = false;
  for (let i = 0; i <= 240; i++) {
    const a = i / 240 * Math.PI * 2; const inside = inChunk(ch, sx + Math.cos(a) * R, sz + Math.sin(a) * R) || inChunk(ch, sx + Math.cos(a - 0.03) * R, sz + Math.sin(a - 0.03) * R);
    if (inside) { const v = P.length / 3; for (const o of [-w / 2, w / 2]) { const x = sx + Math.cos(a) * (R + o), z = sz + Math.sin(a) * (R + o); P.push(x, heightAt(x, z) + 0.05, z); N.push(0, 1, 0); UV.push(o, i); } if (prev) I.push(v - 2, v, v - 1, v - 1, v, v + 1); }
    prev = inside;
  }
  if (!I.length) return;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setIndex(I);
  ctx.bs.add('walk', fixUp(g), null, 0xe8dcc0);
}

export function campfire(ctx, x, z, big = false) {
  const { ch } = ctx; const y = heightAt(x, z);
  for (let k = 0; k < 10; k++) { const a = k / 10 * 6.28; ctx.bs.add('stone', rockGeo(k), mat(x + Math.cos(a) * 0.8, y + 0.08, z + Math.sin(a) * 0.8, a, 0.22, 0.2, 0.22), 0x6a6460); }
  for (let k = 0; k < 4; k++) ctx.bs.add('wood', new THREE.CylinderGeometry(0.07, 0.08, 1.1, 6).rotateZ(1.2), mat(x, y + 0.25, z, k * 0.8), 0x4a3020);
  ctx.bs.add('emissive', new THREE.CircleGeometry(0.45, 12).rotateX(-Math.PI / 2), mat(x, y + 0.06, z), 0xff6010);
  for (let k = 0; k < 4; k++) { const a = k / 4 * 6.28 + 0.4; ctx.bs.add('wood', new THREE.CylinderGeometry(0.22, 0.24, 1.8, 8).rotateZ(Math.PI / 2), mat(x + Math.cos(a) * 2.6, y + 0.22, z + Math.sin(a) * 2.6, -a + Math.PI / 2), 0x7a5a3a); ch.seats.push({ x: x + Math.cos(a) * 2.6, y: y + 0.42, z: z + Math.sin(a) * 2.6, rot: Math.atan2(-Math.cos(a), -Math.sin(a)) }); }
  const light = new THREE.PointLight(0xff8030, 0, 18, 1.6); light.position.set(x, y + 1.0, z); ch.group.add(light);
  addCollider({ k: 'cyl', x, z, r: 0.95, y0: y, y1: y + 0.4 }, ch.key);
  ch.anims.push({ update(dt, t) {
    const n = near(x, z, 90); light.intensity = n ? (6 + Math.sin(t * 13) * 1.5 + Math.sin(t * 7.3) * 1.2) * (0.35 + G.night) : 0;
    if (!n || !G.particles) return;
    G.particles.emit('fire', x, y + 0.25, z, 0, 0.6, 0, big ? 3 : 2, 0.25, { area: 0.5 });
    if (Math.random() < 0.3) G.particles.emit('ember', x, y + 0.5, z, 0, 1.5, 0, 1, 0.6);
    if (Math.random() < 0.15) G.particles.emit('smoke', x, y + 1.4, z, 0, 0.8, 0, 1, 0.2, { size: 0.6 });
  } });
  ch.spawns.fixed.push({ kind: 'sound', sound: 'fire', x, z });
  for (let k = 0; k < (big ? 4 : 2); k++) { const s = ch.seats[ch.seats.length - 1 - k]; ch.spawns.fixed.push({ kind: 'npc', x: s.x, y: s.y, z: s.z, rot: s.rot, pose: k === 0 && big ? 'guitar' : 'sit', outfit: 'hiker' }); }
}

// ---------------- mountain ----------------
export function summit(ctx, sx, sz) {
  const { ch } = ctx;
  let best = { h: -1e9, x: sx, z: sz };
  for (let dz = -40; dz <= 40; dz += 4) for (let dx = -40; dx <= 40; dx += 4) { const h = heightAt(sx + dx, sz + dz); if (h > best.h) best = { h, x: sx + dx, z: sz + dz }; }
  const { x, z, h } = best;
  ctx.bs.add('metal', new THREE.CylinderGeometry(0.06, 0.06, 5, 8), mat(x, h + 2.5, z), 0xcccccc);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.1, 8, 1), sm('flag', () => {
    const { ctx: c, tex } = makeCanvasTexture(128, 80);
    c.fillStyle = '#239f40'; c.fillRect(0, 0, 128, 27); c.fillStyle = '#fff'; c.fillRect(0, 27, 128, 26); c.fillStyle = '#da0000'; c.fillRect(0, 53, 128, 27);
    tex.needsUpdate = true; tex.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.8 });
  }));
  flag.position.set(x + 0.9, h + 4.4, z); ch.group.add(flag);
  const base = flag.geometry.attributes.position.array.slice();
  for (let k = 0; k < 8; k++) { const a = k / 8 * 6.28; ctx.bs.add('stone', rockGeo(k), mat(x + Math.cos(a) * 0.7, h + 0.2, z + Math.sin(a) * 0.7, a, 0.35, 0.3, 0.35), 0x8a847c); }
  sign(ctx, x - 2, h + 1.4, z + 1, 0.4, 'قله کوه 🏔️', '#5a3a1a', 2.2);
  G.summits.push({ x, z, h, chunk: ch.key });
  ch.anims.push({ update(dt, t) { if (!near(x, z, 120)) return; const p = flag.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const bx = base[i * 3] + 0.9; p.setZ(i, Math.sin(t * 6 + bx * 4) * 0.12 * bx); } p.needsUpdate = true; } });
}
export function gearHut(ctx, x, z) {
  const { ch } = ctx; const y = heightAt(x, z); const f = frame(x, y, z, Math.PI);
  lbox(ctx, f, 'wood', 0, 1.4, 0, 5, 2.8, 4, 0xffffff, { col: true });
  ctx.bs.add('rough', gableRoof(5, 4, 1.5, 0.4), mat(x, y + 2.8, z, Math.PI), 0x6a3a2a);
  lbox(ctx, f, 'wood', 0, 0.5, 2.6, 3, 1.0, 0.8, 0xffffff, { col: true });
  for (let k = 0; k < 4; k++) { ctx.bs.add('paint', new THREE.TorusGeometry(0.22, 0.05, 6, 14), mat(f.x(-1.2 + k * 0.8, 2.6), y + 1.2, f.z(-1.2 + k * 0.8, 2.6), 0, 1, 1, 1, Math.PI / 2), pick(ctx.r, [0xd03030, 0x3060d0, 0xf0b020])); }
  ctx.bs.add('paint', new THREE.SphereGeometry(0.18, 10, 6, 0, 6.29, 0, Math.PI / 2), mat(f.x(1.2, 2.6), y + 1.05, f.z(1.2, 2.6)), 0xf0d020);
  sign(ctx, f.x(0, 3.4), y + 2.2, f.z(0, 3.4), Math.PI, 'تجهیزات کوهنوردی', '#8a3a10', 3.4);
  ch.spawns.fixed.push({ kind: 'npc', x: f.x(0, 3.4), z: f.z(0, 3.4) + 0.0, rot: Math.PI, pose: 'stand', outfit: 'hiker' });
  ch.interact.push({ x: f.x(0, 3.2), y, z: f.z(0, 3.2), r: 3.5, label: 'دریافت تجهیزات کوهنوردی', icon: '🧗', action: () => G.player && G.player.giveGear(), cond: () => G.player && !G.player.gear });
}
export function cableCar(ctx, x0, z0, x1, z1) {
  const { ch } = ctx;
  const y0 = heightAt(x0, z0), y1 = heightAt(x1, z1);
  const st = (x, z, y, rot) => { const f = frame(x, y, z, rot); lbox(ctx, f, 'stone', 0, 0.6, 0, 7, 1.2, 6, 0x9a9590, { col: true }); for (const [a, b] of [[-3, -2.6], [3, -2.6], [-3, 2.6], [3, 2.6]]) lbox(ctx, f, 'metal', a, 4.2, b, 0.3, 6, 0.3, 0x506070); lbox(ctx, f, 'metal', 0, 7.3, 0, 7.6, 0.3, 6.4, 0xc04020); return y + 7; };
  const ht0 = st(x0, z0, y0, 0) + 0.5, ht1 = st(x1, z1, y1, 0) + 0.5;
  const pts = [new THREE.Vector3(x0, ht0, z0)];
  const L = Math.hypot(x1 - x0, z1 - z0); const n = Math.ceil(L / 34);
  for (let i = 1; i < n; i++) {
    const t = i / n; const x = lerp(x0, x1, t), z = lerp(z0, z1, t); const lineY = lerp(ht0, ht1, t); const g = heightAt(x, z);
    const ty = Math.max(lineY, g + 14);
    ctx.bs.add('metal', new THREE.CylinderGeometry(0.35, 0.6, ty - g + 2, 8), mat(x, (ty + g) / 2 - 1, z), 0x7a8288);
    ctx.bs.add('metal', boxUV(4, 0.4, 0.4), mat(x, ty + 0.5, z, Math.atan2(x1 - x0, z1 - z0) + Math.PI / 2), 0x7a8288);
    addCollider({ k: 'cyl', x, z, r: 0.6, y0: g - 1, y1: ty }, ch.key);
    pts.push(new THREE.Vector3(x, ty + 0.4, z));
  }
  pts.push(new THREE.Vector3(x1, ht1, z1));
  for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1]; const len = a.distanceTo(b); const g = new THREE.CylinderGeometry(0.04, 0.04, len, 4); const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); const m = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)); ctx.bs.add('metal', g, m, 0x333333); }
  const path = new THREE.CurvePath(); for (let i = 0; i < pts.length - 1; i++) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
  const gondola = new THREE.Group();
  const cabM = new THREE.MeshStandardMaterial({ color: 0xd03020, roughness: 0.4, metalness: 0.3 }); ch.ownMats.push(cabM);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.0, 2.2), cabM); cab.position.y = -2.4; cab.castShadow = true;
  const win = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.9, 2.25), sm('gwin', () => new THREE.MeshStandardMaterial({ color: 0x8ab8d8, transparent: true, opacity: 0.5, roughness: 0.05 }))); win.position.y = -2.1;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.6, 0.12), sm('garm', () => new THREE.MeshStandardMaterial({ color: 0x333333, metalness: 0.8 }))); arm.position.y = -0.8;
  gondola.add(cab, win, arm); ch.group.add(gondola);
  const ride = { name: 'تله‌کابین', path, t: 0, dir: 1, gondola, speed: 6 / path.getLength(), seatOffset: new THREE.Vector3(0, -3.2, 0), riding: false };
  ch.anims.push({ update(dt) {
    ride.t += ride.dir * ride.speed * dt * (ride.riding ? 1 : 1);
    if (ride.t > 1) { ride.t = 1; ride.dir = -1; if (ride.riding && G.rides) G.rides.arrive(ride); } if (ride.t < 0) { ride.t = 0; ride.dir = 1; if (ride.riding && G.rides) G.rides.arrive(ride); }
    const p = path.getPointAt(clamp(ride.t, 0, 1)); gondola.position.copy(p); gondola.rotation.y = Math.atan2(x1 - x0, z1 - z0);
  } });
  for (const [x, z, y, label, end] of [[x0, z0, y0, 'سوار تله‌کابین شو (به قله)', 0], [x1, z1, y1, 'سوار تله‌کابین شو (پایین)', 1]]) {
    ch.interact.push({ x, y: y + 1.2, z, r: 5, label, icon: '🚡', action: () => G.rides && G.rides.cable(ride, end) });
  }
  sign(ctx, x0 + 4.5, y0 + 2.6, z0 + 3, 0, 'تله‌کابین قله', '#a02010', 3);
}

// ---------------- beach / water ----------------
export function umbrella(ctx, x, z, r) {
  const { ch } = ctx; const y = heightAt(x, z);
  ctx.bs.add('metal', new THREE.CylinderGeometry(0.03, 0.03, 2.5, 6), mat(x, y + 1.25, z, 0, 1, 1, 1, 0.08), 0xdddddd);
  const cone = new THREE.ConeGeometry(1.4, 0.5, 12, 1, true); const cc = new Float32Array(cone.attributes.position.count * 3); const c1 = new THREE.Color(pick(r, [0xe03030, 0x2060d0, 0xf0b020, 0x20a060, 0xe050a0])), c2 = new THREE.Color(0xffffff);
  for (let i = 0; i < cone.attributes.position.count; i++) { const a = Math.atan2(cone.attributes.position.getZ(i), cone.attributes.position.getX(i)); const c = Math.floor((a + Math.PI) / (Math.PI * 2) * 12) % 2 ? c1 : c2; cc[i * 3] = c.r; cc[i * 3 + 1] = c.g; cc[i * 3 + 2] = c.b; }
  cone.setAttribute('color', new THREE.BufferAttribute(cc, 3));
  ctx.bs.add('fabric', cone, mat(x + 0.1, y + 2.6, z), 0xffffff);
  const rot = r() * 6.28; const c = Math.cos(rot), s = Math.sin(rot);
  const towel = new THREE.PlaneGeometry(0.9, 1.9); towel.rotateX(-Math.PI / 2);
  ctx.bs.add('fabric', towel, mat(x + s * 0.9, y + 0.03, z + c * 0.9, rot), pick(r, [0xff6060, 0x60a0ff, 0xffd040, 0x80e080, 0xff90c0]));
  if (r() < 0.6) ch.spawns.fixed.push({ kind: 'npc', x: x + s * 0.9, y: y + 0.05, z: z + c * 0.9, rot, pose: 'lie', outfit: 'swim' });
  else { ctx.bs.add('plastic', boxUV(0.6, 0.1, 1.6), mat(x - s * 0.9, y + 0.32, z - c * 0.9, rot), 0xffffff); ctx.bs.add('plastic', boxUV(0.6, 0.7, 0.08), mat(x - s * 0.9 - s * 0.75, y + 0.55, z - c * 0.9 - c * 0.75, rot, 1, 1, 1, -0.5), 0xffffff); }
}
export function pier(ctx, x, z, len, rot = 0) {
  const { ch } = ctx; const c = Math.cos(rot), s = Math.sin(rot);
  // pier goes from (x,z) along local -z
  const deck = Math.max(1.5, heightAt(x, z) + 0.15);
  const n = Math.ceil(len / 2);
  for (let i = 0; i < n; i++) {
    const lz = -i * 2 - 1; const px = x + lz * s, pz = z + lz * c;
    ctx.bs.add('wood', boxUV(3, 0.12, 2.0), mat(px, deck, pz, rot), 0xffffff);
    if (i % 2 === 0) for (const e of [-1.45, 1.45]) { const qx = px + e * c, qz = pz - e * s; const g = heightAt(qx, qz); ctx.bs.add('wood', new THREE.CylinderGeometry(0.12, 0.14, deck - g + 0.8, 6), mat(qx, (deck + g) / 2 - 0.2, qz), 0x6a4a30); ctx.bs.add('wood', boxUV(0.08, 0.9, 0.08), mat(qx, deck + 0.5, qz), 0x8a6a4a); }
  }
  for (const e of [-1.45, 1.45]) ctx.bs.add('wood', boxUV(0.06, 0.06, len), mat(x - (len / 2) * s + e * c, deck + 0.95, z - (len / 2) * c - e * s, rot), 0x8a6a4a);
  const ex = x - (len / 2) * s, ez = z - (len / 2) * c;
  addCollider({ k: 'obb', x: ex, z: ez, hx: 1.5, hz: len / 2, a: rot, y0: deck - 0.3, y1: deck + 0.06, walk: true }, ch.key);
  for (const e of [-1.55, 1.55]) addCollider({ k: 'obb', x: ex + e * c, z: ez - e * s, hx: 0.05, hz: len / 2, a: rot, y0: deck, y1: deck + 1, walk: false }, ch.key);
  ch.spawns.fixed.push({ kind: 'npc', x: x - (len - 2) * s + 0.8 * c, y: deck + 0.06, z: z - (len - 2) * c - 0.8 * s, rot: rot + Math.PI, pose: 'fish', outfit: 'casual' });
}
export function lifeguard(ctx, x, z) {
  const { ch } = ctx; const y = heightAt(x, z); const f = frame(x, y, z, Math.PI);
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) lbox(ctx, f, 'wood', a, 1.25, b, 0.15, 2.5, 0.15, 0xffffff);
  lbox(ctx, f, 'paint', 0, 2.6, 0, 2.4, 0.15, 2.4, 0xf0f0f0, { col: true });
  lbox(ctx, f, 'paint', 0, 3.4, -1.1, 2.4, 1.5, 0.1, 0xd03030);
  lbox(ctx, f, 'paint', 0, 4.2, 0, 2.8, 0.1, 2.8, 0xd03030);
  for (let k = 0; k < 6; k++) lbox(ctx, f, 'wood', 0, 0.3 + k * 0.4, 1.6 + k * 0.05, 0.8, 0.06, 0.2, 0xffffff);
  ctx.bs.add('metal', new THREE.CylinderGeometry(0.03, 0.03, 2, 6), mat(x + 1.2, y + 5, z), 0xcccccc);
  ctx.bs.add('fabric', boxUV(0.8, 0.5, 0.02), mat(x + 1.6, y + 5.7, z), 0xff2020);
  ch.spawns.fixed.push({ kind: 'npc', x, y: y + 2.7, z, rot: Math.PI, pose: 'stand', outfit: 'lifeguard' });
}
export function volleyball(ctx, x, z) {
  const { ch } = ctx; const y = heightAt(x, z);
  for (const e of [-4.5, 4.5]) ctx.bs.add('metal', new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6), mat(x + e, y + 1.3, z), 0xdddddd);
  ctx.bs.add('fabric', boxUV(9, 0.9, 0.02), mat(x, y + 2.05, z), 0xf0f0f0);
  const ball = addMesh(ch, new THREE.SphereGeometry(0.11, 12, 8), sm('vball', () => new THREE.MeshStandardMaterial({ color: 0xf8f0d0 })), x, y + 2, z);
  ch.spawns.fixed.push({ kind: 'npc', x, y, z: z - 3.5, rot: 0, pose: 'play', outfit: 'swim' });
  ch.spawns.fixed.push({ kind: 'npc', x: x + 1, y, z: z + 3.5, rot: Math.PI, pose: 'play', outfit: 'swim' });
  ch.anims.push({ update(dt, t) { if (!near(x, z, 80)) return; const p = (t * 0.45) % 2; const k = p < 1 ? p : 2 - p; ball.position.set(x + Math.sin(t * 0.7) * 0.8, y + 1.9 + Math.sin(k * Math.PI) * 3.2, z - 3.2 + k * 6.4); } });
}
export function kiosk(ctx, x, z, text) {
  const { ch } = ctx; const y = heightAt(x, z); const f = frame(x, y, z, 0);
  lbox(ctx, f, 'paint', 0, 1.2, 0, 3, 2.4, 2.2, 0xf4f0e8, { col: true });
  lbox(ctx, f, 'paint', 0, 2.55, 0.4, 3.6, 0.1, 3.0, 0xe04060);
  lbox(ctx, f, 'emissive', 0, 1.4, 1.11, 2.4, 0.9, 0.02, 0x302010);
  shopSign(ctx, f, 0, 2.95, 1.2, 2.8, text, '#c03060');
  ch.spawns.fixed.push({ kind: 'npc', x, y, z: z + 0.4, rot: 0, pose: 'stand', outfit: 'vendor' });
}
export function boatDock(ctx, x, z) { ctx.ch.spawns.fixed.push({ kind: 'boat', x, z }); }
export function sandcastle(ctx, x, z, s) {
  const { ch } = ctx; const y = heightAt(x, z); const c = 0xd8bc84;
  for (const [a, b] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) { ctx.bs.add('sand', new THREE.CylinderGeometry(0.22 * s, 0.26 * s, 0.7 * s, 10), mat(x + a * s, y + 0.35 * s, z + b * s), c); ctx.bs.add('sand', new THREE.ConeGeometry(0.26 * s, 0.35 * s, 10), mat(x + a * s, y + 0.87 * s, z + b * s), c); }
  ctx.bs.add('sand', boxUV(1.2 * s, 0.45 * s, 1.2 * s), mat(x, y + 0.22 * s, z), c);
  ctx.bs.add('sand', new THREE.CylinderGeometry(0.32 * s, 0.38 * s, 1.0 * s, 12), mat(x, y + 0.5 * s, z), c);
  ctx.bs.add('sand', new THREE.ConeGeometry(0.38 * s, 0.5 * s, 12), mat(x, y + 1.25 * s, z), c);
  ctx.bs.add('sand', new THREE.TorusGeometry(1.25 * s, 0.12 * s, 4, 24).rotateX(Math.PI / 2), mat(x, y - 0.05, z), 0xa89060);
  ch.spawns.fixed.push({ kind: 'npc', x: x + 1.3 * s, y, z: z + 0.6, rot: -Math.PI / 2, pose: 'dig', outfit: 'kid' });
}
export function gazebo(ctx, x, z) {
  const { ch } = ctx; const y = heightAt(x, z);
  ctx.bs.add('wood', new THREE.CylinderGeometry(4, 4, 0.4, 8), mat(x, y + 0.2, z), 0xffffff);
  for (let k = 0; k < 8; k++) { const a = k / 8 * 6.28; ctx.bs.add('paint', new THREE.CylinderGeometry(0.1, 0.1, 2.8, 8), mat(x + Math.cos(a) * 3.7, y + 1.8, z + Math.sin(a) * 3.7), 0xf4f4f4); }
  ctx.bs.add('rough', new THREE.ConeGeometry(4.6, 2, 8), mat(x, y + 4.2, z), 0x5a6a7a);
  addCollider({ k: 'cyl', x, z, r: 4, y0: y - 1, y1: y + 0.4, walk: true }, ch.key);
  ch.seats.push({ x: x + 3, y: y + 0.45, z, rot: -Math.PI / 2 });
}
export function picnicTable(ctx, x, z) {
  const y = heightAt(x, z);
  ctx.bs.add('wood', boxUV(1.8, 0.06, 0.8), mat(x, y + 0.75, z), 0xffffff);
  for (const e of [-0.65, 0.65]) ctx.bs.add('wood', boxUV(1.8, 0.05, 0.3), mat(x, y + 0.45, z + e), 0xffffff);
  for (const e of [-0.7, 0.7]) ctx.bs.add('wood', boxUV(0.08, 0.75, 1.5), mat(x + e, y + 0.37, z), 0xffffff);
  addCollider({ k: 'box', x0: x - 0.9, x1: x + 0.9, z0: z - 0.8, z1: z + 0.8, y0: y, y1: y + 0.78 }, ctx.ch.key);
  ctx.ch.seats.push({ x, y: y + 0.47, z: z + 0.65, rot: Math.PI });
}

// ---------------- desert / snow ----------------
export function mesa(ctx, x, z, r) {
  if (!inChunk(ctx.ch, x, z)) return; const y = heightAt(x, z); const H = 10 + r() * 14;
  for (let k = 0; k < 4; k++) ctx.bs.add('stone', rockGeo(k), mat(x + (r() - 0.5) * 4, y + k * H / 4, z + (r() - 0.5) * 4, r() * 6, 7 - k, H / 3, 7 - k), 0xb0603a);
  addCollider({ k: 'cyl', x, z, r: 6, y0: y, y1: y + H }, ctx.ch.key);
}
export function pyramid(ctx, x, z, size) {
  const { ch } = ctx; const y = heightAt(x, z); const steps = 14; const sh = size * 0.62 / steps;
  for (let k = 0; k < steps; k++) {
    const w = size * (1 - k / steps);
    ctx.bs.add('stone', boxUV(w, sh, w, 0.5, 0.5), mat(x, y + sh * (k + 0.5), z), 0xd8b880);
    addCollider({ k: 'box', x0: x - w / 2, x1: x + w / 2, z0: z - w / 2, z1: z + w / 2, y0: y + sh * k - 0.01, y1: y + sh * (k + 1), walk: true }, ch.key);
  }
  ch.buildings.push({ x0: x - size / 2, x1: x + size / 2, z0: z - size / 2, z1: z + size / 2, h: size * 0.62 });
}
export function bedouinTent(ctx, x, z) {
  const { ch, r } = ctx; const y = heightAt(x, z);
  const g = new THREE.ConeGeometry(4, 3, 4, 1, true); g.rotateY(Math.PI / 4);
  ctx.bs.add('fabric', g, mat(x, y + 1.5, z), pick(r, [0x8a4a2a, 0x6a3a1a, 0xa0602a]));
  ctx.bs.add('fabric', new THREE.PlaneGeometry(4, 3).rotateX(-Math.PI / 2), mat(x, y + 0.03, z), 0xb03040);
  addCollider({ k: 'cyl', x, z, r: 2.4, y0: y, y1: y + 3 }, ch.key);
}
export function snowman(ctx, x, z) {
  if (!inChunk(ctx.ch, x, z)) return; const y = heightAt(x, z);
  ctx.bs.add('paint', new THREE.SphereGeometry(0.55, 14, 10), mat(x, y + 0.45, z), 0xf8f8ff);
  ctx.bs.add('paint', new THREE.SphereGeometry(0.4, 14, 10), mat(x, y + 1.15, z), 0xf8f8ff);
  ctx.bs.add('paint', new THREE.SphereGeometry(0.28, 14, 10), mat(x, y + 1.7, z), 0xf8f8ff);
  ctx.bs.add('paint', new THREE.ConeGeometry(0.05, 0.3, 8).rotateX(Math.PI / 2), mat(x, y + 1.7, z + 0.38), 0xff7010);
  for (const e of [-0.1, 0.1]) ctx.bs.add('paint', new THREE.SphereGeometry(0.03, 6, 4), mat(x + e, y + 1.8, z + 0.25), 0x111111);
  ctx.bs.add('paint', new THREE.CylinderGeometry(0.2, 0.2, 0.3, 12), mat(x, y + 2.05, z), 0x222222);
  ctx.bs.add('paint', new THREE.CylinderGeometry(0.3, 0.3, 0.03, 12), mat(x, y + 1.9, z), 0x222222);
  for (const e of [-1, 1]) ctx.bs.add('wood', new THREE.CylinderGeometry(0.02, 0.025, 0.8, 4).rotateZ(e * 1.0), mat(x + e * 0.6, y + 1.3, z), 0x5a3a1a);
  addCollider({ k: 'cyl', x, z, r: 0.5, y0: y, y1: y + 2 }, ctx.ch.key);
}
export function iceLake(ctx, x, z, R) {
  const { ch } = ctx;
  const g = new THREE.CircleGeometry(R, 48); g.rotateX(-Math.PI / 2);
  const m = addMesh(ch, g, sm('ice', () => new THREE.MeshStandardMaterial({ color: 0xcfe8f4, roughness: 0.08, metalness: 0.15, transparent: true, opacity: 0.92 })), x, 0.14, z);
  m.castShadow = false;
  addCollider({ k: 'cyl', x, z, r: R - 2, y0: -10, y1: 0.14, walk: true, noCam: true, ice: true }, ch.key);
  for (let k = 0; k < 4; k++) { const a = k * 1.6; ch.spawns.fixed.push({ kind: 'npc', x: x + Math.cos(a) * 15, y: 0.15, z: z + Math.sin(a) * 15, rot: a, pose: 'skate', outfit: 'winter', cx: x, cz: z }); }
}
export function logCabin(ctx, x, z) {
  ctx.y = heightAt(x, z); const f = house(ctx, x, z, 9, 8, 0);
  const cx = f.x(3, -1.6), cz = f.z(3, -1.6), cy = ctx.y + 5.5;
  ctx.ch.anims.push({ update() { if (near(x, z, 120) && G.particles && Math.random() < 0.2) G.particles.emit('smoke', cx, cy, cz, 0.3, 0.9, 0, 1, 0.15, { size: 0.7 }); } });
}
export function statue(ctx, x, z) {
  const y = heightAt(x, z); const f = frame(x, y, z, 0);
  lbox(ctx, f, 'stone', 0, 0.9, 0, 2.2, 1.8, 2.2, 0xd0c8b8, { col: true });
  const bronze = 0x8a6a3a;
  ctx.bs.add('chrome', new THREE.CapsuleGeometry(0.35, 1.0, 4, 10), mat(x, y + 2.8, z), bronze);
  ctx.bs.add('chrome', new THREE.SphereGeometry(0.28, 12, 10), mat(x, y + 3.75, z), bronze);
  ctx.bs.add('chrome', new THREE.CapsuleGeometry(0.1, 0.9, 4, 8).rotateZ(-2.4), mat(x + 0.6, y + 3.6, z), bronze);
  ctx.bs.add('chrome', new THREE.CapsuleGeometry(0.12, 1.0, 4, 8), mat(x - 0.15, y + 2.0, z), bronze);
  ctx.bs.add('chrome', new THREE.CapsuleGeometry(0.12, 1.0, 4, 8), mat(x + 0.15, y + 2.0, z), bronze);
}
export function flowerBed(ctx, x, z, R) {
  const r = ctx.r; const y = heightAt(x, z);
  ctx.bs.add('stone', new THREE.TorusGeometry(R, 0.18, 6, 32).rotateX(Math.PI / 2), mat(x, y + 0.1, z), 0xc0b8a8);
  ctx.bs.add('grassPatch', new THREE.CircleGeometry(R, 24).rotateX(-Math.PI / 2), mat(x, y + 0.06, z), 0x3a6a24);
  for (let k = 0; k < 120; k++) { const a = r() * 6.28, d = Math.sqrt(r()) * (R - 0.4); ctx.bsIn.add('plastic', new THREE.SphereGeometry(0.1, 5, 3), mat(x + Math.cos(a) * d, y + 0.3 + r() * 0.15, z + Math.sin(a) * d), new THREE.Color().setHSL(r(), 0.85, 0.6)); }
}

// ---------------- port ----------------
export function containerStack(ctx, x, z, r) {
  const { ch } = ctx; if (!inChunk(ch, x, z)) return; const y = heightAt(x, z);
  const rot = r() < 0.5 ? 0 : Math.PI / 2;
  for (let i = 0; i < 3; i++) {
    const h = 1 + Math.floor(r() * 3);
    for (let k = 0; k < h; k++) {
      const ox = rot ? 0 : i * 2.6, oz = rot ? i * 2.6 : 0;
      const g = boxUV(rot ? 12 : 2.45, 2.6, rot ? 2.45 : 12, 2, 1);
      const pos = g.attributes.position; const cc = new Float32Array(pos.count * 3); const base = new THREE.Color(pick(r, [0xc03020, 0x2060a0, 0x30a050, 0xe0a020, 0x8a8a8a, 0xd06020, 0x205050]));
      for (let v = 0; v < pos.count; v++) { const s = 0.85 + 0.15 * Math.sign(Math.sin((rot ? pos.getX(v) : pos.getZ(v)) * 6)); cc[v * 3] = base.r * s; cc[v * 3 + 1] = base.g * s; cc[v * 3 + 2] = base.b * s; }
      g.setAttribute('color', new THREE.BufferAttribute(cc, 3));
      ctx.bs.add('metal', g, mat(x + ox, y + 1.3 + k * 2.6, z + oz), 0xffffff);
      const hx = rot ? 6 : 1.22, hz = rot ? 1.22 : 6;
      addCollider({ k: 'box', x0: x + ox - hx, x1: x + ox + hx, z0: z + oz - hz, z1: z + oz + hz, y0: y + k * 2.6, y1: y + 2.6 + k * 2.6 }, ch.key);
    }
  }
  ch.buildings.push({ x0: x - 7, x1: x + 9, z0: z - 7, z1: z + 9, h: 8 });
}
export function warehouse(ctx, x, z, r) {
  const { ch } = ctx; if (!inChunk(ch, x, z)) return; const y = heightAt(x, z); const w = 22, d = 30, h = 8;
  const f = frame(x, y, z, 0); const col = pick(r, [0x8a9aa8, 0xa89a8a, 0x7a8a7a]);
  lbox(ctx, f, 'metal', 0, h / 2, 0, w, h, d, col, { col: true });
  const roof = new THREE.CylinderGeometry(w / 2, w / 2, d, 18, 1, false, 0, Math.PI); roof.rotateX(Math.PI / 2); roof.rotateY(Math.PI / 2); roof.rotateZ(0); roof.scale(1, 0.35, 1);
  ctx.bs.add('metal', roof, mat(x, y + h, z, Math.PI / 2, 1, 1, 1, 0, Math.PI / 2), new THREE.Color(col).multiplyScalar(0.8));
  for (let k = -1; k <= 1; k++) lbox(ctx, f, 'metal', k * 6, 2.5, d / 2 + 0.05, 4.5, 5, 0.08, 0x505860);
  shopSign(ctx, f, 0, h - 1.2, d / 2 + 0.1, 8, 'انبار ' + (1 + Math.floor(r() * 9)), '#204060');
  ch.buildings.push({ ...f.box(-w / 2, w / 2, -d / 2, d / 2), h: h + 4 });
}
export function crane(ctx, x, z) {
  const { ch } = ctx; const y = heightAt(x, z);
  const H = 28, W = 16;
  for (const [a, b] of [[-W / 2, -5], [W / 2, -5], [-W / 2, 5], [W / 2, 5]]) { ctx.bs.add('metal', boxUV(0.8, H, 0.8), mat(x + a, y + H / 2, z + b), 0xe0a020); addCollider({ k: 'box', x0: x + a - 0.4, x1: x + a + 0.4, z0: z + b - 0.4, z1: z + b + 0.4, y0: y, y1: y + H }, ch.key); }
  ctx.bs.add('metal', boxUV(W + 1, 1.4, 1.4), mat(x, y + H, z - 5), 0xe0a020); ctx.bs.add('metal', boxUV(W + 1, 1.4, 1.4), mat(x, y + H, z + 5), 0xe0a020);
  ctx.bs.add('metal', boxUV(1.4, 1.4, 40), mat(x, y + H + 1.4, z - 14), 0xe0a020);
  const trolley = new THREE.Group(); ch.group.add(trolley);
  const tm = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.2, 2.5), sm('trolley', () => new THREE.MeshStandardMaterial({ color: 0x404040, metalness: 0.7 }))); trolley.add(tm);
  const cable = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1, 0.06), sm('cable', () => new THREE.MeshStandardMaterial({ color: 0x222222 }))); trolley.add(cable);
  const box = new THREE.Mesh(new THREE.BoxGeometry(2.45, 2.6, 12), sm('cbox', () => new THREE.MeshStandardMaterial({ color: 0x2a70b0, metalness: 0.5, roughness: 0.5 }))); box.rotation.y = Math.PI / 2; box.castShadow = true; trolley.add(box);
  ch.anims.push({ update(dt, t) {
    if (!near(x, z, 200)) return;
    const p = (Math.sin(t * 0.12) * 0.5 + 0.5); const drop = 8 + Math.max(0, Math.sin(t * 0.24 + 1)) * 16;
    trolley.position.set(x, y + H + 0.7, z - 30 + p * 34);
    cable.scale.y = drop; cable.position.y = -drop / 2; box.position.y = -drop - 1.3;
  } });
}
export function ship(ctx, x, z) {
  const { ch } = ctx;
  const L = 90, B = 16;
  const s = new THREE.Shape(); s.moveTo(-L / 2, 0); s.lineTo(L / 2 - 12, 0); s.quadraticCurveTo(L / 2, 0, L / 2 + 2, 6); s.lineTo(L / 2 + 3, 9); s.lineTo(-L / 2, 9); s.lineTo(-L / 2, 0);
  const hull = new THREE.ExtrudeGeometry(s, { depth: B, bevelEnabled: true, bevelSize: 1.5, bevelThickness: 1.5, bevelSegments: 3, steps: 1 });
  hull.translate(0, 0, -B / 2); hull.rotateY(Math.PI / 2);
  const grp = new THREE.Group(); grp.position.set(x, -5.5, z); ch.group.add(grp);
  const hullM = new THREE.MeshStandardMaterial({ color: 0x1a2a4a, roughness: 0.6, metalness: 0.3 }); ch.ownMats.push(hullM);
  const hm = new THREE.Mesh(hull, hullM); hm.rotation.y = Math.PI / 2; hm.castShadow = true; hm.receiveShadow = true; grp.add(hm);
  const deckM = new THREE.MeshStandardMaterial({ color: 0x8a3a2a, roughness: 0.8 }); ch.ownMats.push(deckM);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(L, 0.3, B), deckM); deck.position.set(0, 9.1, 0); grp.add(deck);
  const sup = new THREE.Mesh(new THREE.BoxGeometry(12, 10, B - 2), sm('shipsup', () => new THREE.MeshStandardMaterial({ color: 0xf0f0f0, roughness: 0.5 }))); sup.position.set(-L / 2 + 8, 14, 0); sup.castShadow = true; grp.add(sup);
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(12.2, 1.4, B - 1.5), sm('shipwin', () => new THREE.MeshStandardMaterial({ color: 0x203040, roughness: 0.1, metalness: 0.5 }))); bridge.position.set(-L / 2 + 8, 17.5, 0); grp.add(bridge);
  const fun = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2, 6, 12), sm('funnel', () => new THREE.MeshStandardMaterial({ color: 0xd03020 }))); fun.position.set(-L / 2 + 4, 22, 0); grp.add(fun);
  const r = mulberry32(8);
  const cg = new THREE.BoxGeometry(12, 2.6, 2.45);
  for (let i = 0; i < 5; i++) for (let j = -2; j <= 2; j++) for (let k = 0; k < 1 + Math.floor(r() * 3); k++) {
    const m = new THREE.Mesh(cg, sm('cont' + (i * 7 + j) % 6, () => new THREE.MeshStandardMaterial({ color: [0xc03020, 0x2060a0, 0x30a050, 0xe0a020, 0x8a8a8a, 0xd06020][(i * 7 + j + 12) % 6], metalness: 0.5, roughness: 0.5 })));
    m.position.set(-L / 2 + 22 + i * 13, 10.6 + k * 2.6, j * 2.6); m.castShadow = true; grp.add(m);
  }
  ch.anims.push({ update(dt, t) { if (!near(x, z, 300)) return; grp.position.y = -5.5 + Math.sin(t * 0.5) * 0.15; grp.rotation.z = Math.sin(t * 0.37) * 0.008; } });
  addCollider({ k: 'box', x0: x - B / 2, x1: x + B / 2, z0: z - L / 2, z1: z + L / 2, y0: -12, y1: 3.75, walk: true }, ch.key);
}
export function lighthouse(ctx, x, z) {
  const { ch } = ctx; const y = heightAt(x, z);
  for (let k = 0; k < 6; k++) ctx.bs.add('paint', new THREE.CylinderGeometry(2.2 - (k + 1) * 0.15, 2.2 - k * 0.15, 4, 16), mat(x, y + 2 + k * 4, z), k % 2 ? 0xd02020 : 0xf8f8f8);
  ctx.bs.add('glass', new THREE.CylinderGeometry(1.4, 1.4, 2.2, 12), mat(x, y + 25.1, z), 0xffffff);
  ctx.bs.add('paint', new THREE.ConeGeometry(1.8, 1.6, 12), mat(x, y + 27, z), 0x202020);
  ctx.bs.add('metal', new THREE.CylinderGeometry(2.0, 2.0, 0.25, 16), mat(x, y + 24, z), 0x202020);
  addCollider({ k: 'cyl', x, z, r: 2.2, y0: y, y1: y + 27 }, ch.key);
  const beam = new THREE.Mesh(new THREE.ConeGeometry(4, 60, 16, 1, true), sm('beam', () => new THREE.MeshBasicMaterial({ color: 0xfff4c0, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })));
  beam.geometry.translate(0, -30, 0); beam.geometry.rotateX(-Math.PI / 2);
  const pivot = new THREE.Group(); pivot.position.set(x, y + 25.1, z); pivot.add(beam); ch.group.add(pivot);
  const bulb = addMesh(ch, new THREE.SphereGeometry(0.6, 12, 8), new THREE.MeshBasicMaterial({ color: 0xfff4c0 }), x, y + 25.1, z); ch.ownMats.push(bulb.material);
  ch.anims.push({ update(dt, t) { pivot.rotation.y = t * 0.8; beam.visible = G.night > 0.3; } });
}

// ---------------- airport ----------------
function airliner(ch, color = 0xf4f4f4) {
  const g = new THREE.Group();
  const bodyM = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.3 }); ch.ownMats.push(bodyM);
  const darkM = sm('pdark', () => new THREE.MeshStandardMaterial({ color: 0x23324a, roughness: 0.3, metalness: 0.4 }));
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(2.0, 26, 6, 16), bodyM); body.rotation.x = Math.PI / 2; body.castShadow = true; g.add(body);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(2.0, 16, 10), bodyM); nose.scale.set(1, 0.95, 1.6); nose.position.z = 14; g.add(nose);
  const cock = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.5, 1.2), darkM); cock.position.set(0, 1.0, 15.2); cock.rotation.x = -0.4; g.add(cock);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(34, 0.4, 5), bodyM); wing.position.set(0, -0.6, 1); wing.castShadow = true; g.add(wing);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.4, 6, 4), darkM); tail.position.set(0, 3.6, -13); tail.rotation.x = -0.3; g.add(tail);
  const stab = new THREE.Mesh(new THREE.BoxGeometry(11, 0.3, 2.8), bodyM); stab.position.set(0, 0.5, -13.5); g.add(stab);
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 0.9, 3.4, 14), sm('eng', () => new THREE.MeshStandardMaterial({ color: 0x9aa4ae, metalness: 0.8, roughness: 0.3 }))); e.rotation.x = Math.PI / 2; e.position.set(s * 6.5, -1.5, 2.5); g.add(e); }
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(4.05, 0.35, 26), darkM); stripe.position.y = 0.4; g.add(stripe);
  for (const [a, b] of [[0, 10], [-3, 0], [3, 0]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.4, 10), sm('pwheel', () => new THREE.MeshStandardMaterial({ color: 0x111111 }))); w.rotation.z = Math.PI / 2; w.position.set(a, -2.9, b); g.add(w); const leg = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.2, 0.2), darkM); leg.position.set(a, -2.3, b); g.add(leg); }
  return g;
}
export function airport(ctx, sx, sz) {
  const { ch } = ctx; const y = heightAt(sx, sz);
  // runway along x
  const rw = new THREE.PlaneGeometry(300, 34); rw.rotateX(-Math.PI / 2); const uv = rw.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 50, uv.getY(i) * 6);
  ctx.bs.add('asphalt', rw, mat(sx, y + 0.06, sz - 60), 0x9a9a9a);
  for (let x = -140; x <= 140; x += 12) ctx.bs.add('marking', new THREE.PlaneGeometry(6, 0.6).rotateX(-Math.PI / 2), mat(sx + x, y + 0.08, sz - 60), 0xffffff);
  for (let k = -6; k <= 6; k++) for (const e of [-142, 142]) ctx.bs.add('marking', new THREE.PlaneGeometry(4, 1.2).rotateX(-Math.PI / 2), mat(sx + e, y + 0.08, sz - 60 + k * 2.4), 0xffffff);
  for (let x = -150; x <= 150; x += 10) for (const e of [-17.5, 17.5]) { ctx.bs.add('emissive', new THREE.SphereGeometry(0.2, 6, 4), mat(sx + x, y + 0.2, sz - 60 + e), 0xfff0c0); }
  const tw = new THREE.PlaneGeometry(220, 16); tw.rotateX(-Math.PI / 2); const uv2 = tw.attributes.uv; for (let i = 0; i < uv2.count; i++) uv2.setXY(i, uv2.getX(i) * 40, uv2.getY(i) * 3);
  ctx.bs.add('asphalt', tw, mat(sx, y + 0.05, sz - 20), 0xa8a8a8);
  const apron = new THREE.PlaneGeometry(200, 50); apron.rotateX(-Math.PI / 2); const uv3 = apron.attributes.uv; for (let i = 0; i < uv3.count; i++) uv3.setXY(i, uv3.getX(i) * 40, uv3.getY(i) * 10);
  ctx.bs.add('asphalt', apron, mat(sx, y + 0.05, sz + 20), 0xb0b0b0);
  for (let x = -90; x <= 90; x += 30) ctx.bs.add('marking', new THREE.PlaneGeometry(0.3, 40).rotateX(-Math.PI / 2), mat(sx + x, y + 0.07, sz + 20), 0xf0d020);
  // terminal
  const tctx = ctx; tctx.y = y;
  const f = frame(sx, y, sz + 70, Math.PI);
  lbox(ctx, f, 'facade0', 0, 7, 0, 140, 14, 26, 0xd0dce6, { su: 1 / 24, sv: 1 / 28, col: true });
  lbox(ctx, f, 'metal', 0, 14.6, 0, 144, 1.2, 30, 0xe8e8e8);
  shopSign(ctx, f, 0, 11, 13.1, 26, 'فرودگاه بین‌المللی', '#1a3a6a');
  ch.buildings.push({ ...f.box(-70, 70, -13, 13), h: 15 });
  // jet bridges
  for (let k = -2; k <= 2; k++) ctx.bs.add('metal', boxUV(3, 3, 18), mat(sx + k * 30, y + 5, sz + 49), 0xd0d4d8);
  // control tower
  const cx = sx + 110, cz = sz + 40;
  ctx.bs.add('paint', new THREE.CylinderGeometry(2.6, 3.4, 30, 16), mat(cx, y + 15, cz), 0xe8e8e8);
  ctx.bs.add('glass', new THREE.CylinderGeometry(5.5, 4.5, 4, 12), mat(cx, y + 32, cz), 0xffffff);
  ctx.bs.add('paint', new THREE.CylinderGeometry(6, 6, 0.6, 12), mat(cx, y + 34.3, cz), 0x606870);
  ctx.bs.add('paint', new THREE.CylinderGeometry(5, 5, 0.6, 12), mat(cx, y + 29.8, cz), 0x606870);
  addCollider({ k: 'cyl', x: cx, z: cz, r: 3.4, y0: y, y1: y + 35 }, ch.key);
  const radar = addMesh(ch, new THREE.BoxGeometry(5, 1, 0.3), sm('radar', () => new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 0.5 })), cx, y + 36.5, cz);
  // hangars
  for (const hx of [-110, -70]) {
    const hg = new THREE.CylinderGeometry(14, 14, 30, 20, 1, true, -Math.PI / 2, Math.PI); hg.rotateX(Math.PI / 2);
    ctx.bs.add('metal', hg, mat(sx + hx, y, sz + 25, 0, 1, 0.8, 1), 0x9aa4ae);
    ctx.bs.add('metal', boxUV(28, 11, 0.3), mat(sx + hx, y + 5.5, sz + 10.2), 0x6a747e);
    addCollider({ k: 'box', x0: sx + hx - 14, x1: sx + hx + 14, z0: sz + 10, z1: sz + 40, y0: y, y1: y + 11 }, ch.key);
  }
  // windsock
  ctx.bs.add('metal', new THREE.CylinderGeometry(0.06, 0.06, 6, 6), mat(sx + 150, y + 3, sz - 85), 0xcccccc);
  const sock = addMesh(ch, new THREE.ConeGeometry(0.5, 3, 10, 1, true).rotateZ(Math.PI / 2), sm('sock', () => new THREE.MeshStandardMaterial({ color: 0xff5010, side: THREE.DoubleSide })), sx + 151.5, y + 5.8, sz - 85);
  // parked planes
  const parkedPlanes = [-60, 0, 60].map((px, i) => { const p = airliner(ch, [0xf4f4f4, 0xe8eef8, 0xf8f0e8][i]); p.position.set(sx + px, y + 3.4, sz + 22); p.rotation.y = Math.PI; ch.group.add(p); return p; });
  for (const p of parkedPlanes) addCollider({ k: 'box', x0: p.position.x - 2.2, x1: p.position.x + 2.2, z0: p.position.z - 15, z1: p.position.z + 15, y0: y + 1, y1: y + 6 }, ch.key);
  // departing plane loop
  const flyer = airliner(ch, 0xffffff); ch.group.add(flyer);
  ch.anims.push({ update(dt, t) {
    radar.rotation.y = t * 1.4; sock.rotation.y = Math.atan2(U.uWind.value.x, U.uWind.value.y) - Math.PI / 2;
    if (!near(sx, sz, 700)) return;
    const T = (t % 70) / 70; // 0..1 cycle
    let px, py, pz, pitch = 0;
    if (T < 0.15) { px = sx - 150; py = y + 3.4; pz = sz - 60; }
    else if (T < 0.5) { const k = (T - 0.15) / 0.35; const e = k * k; px = sx - 150 + e * 260; py = y + 3.4 + Math.max(0, (e - 0.6) / 0.4) ** 2 * 14; pitch = Math.max(0, (e - 0.6)) * 0.4; pz = sz - 60; }
    else { const k = (T - 0.5) / 0.5; px = sx + 110 + k * 900; py = y + 17.4 + k * 260; pitch = 0.22; pz = sz - 60 - k * 80; }
    flyer.position.set(px, py, pz); flyer.rotation.set(0, Math.PI / 2, 0); flyer.rotateX(-pitch);
    flyer.visible = T < 0.98;
  } });
  ch.spawns.fixed.push({ kind: 'sound', sound: 'jet', x: sx, z: sz - 60 });
}

// ---------------- funpark ----------------
export function funpark(ctx, sx, sz) {
  const { ch } = ctx; const y = heightAt(sx, sz);
  // entrance arch
  const f = frame(sx, y, sz + 150, 0);
  for (const e of [-7, 7]) lbox(ctx, f, 'paint', e, 4, 0, 1.2, 8, 1.2, 0xff4080, { col: true });
  lbox(ctx, f, 'paint', 0, 8.6, 0, 16, 1.4, 1.4, 0x4060ff);
  shopSign(ctx, f, 0, 10.4, 0.2, 12, 'شهربازی رنگین‌کمان', '#ff2080');
  // ferris wheel
  ferris(ctx, sx - 55, sz - 35, y);
  carousel(ctx, sx + 45, sz + 40, y);
  coaster(ctx, sx + 40, sz - 60, y);
  dropTower(ctx, sx - 60, sz + 65, y);
  for (let k = 0; k < 8; k++) stall(ctx, sx - 30 + k * 9, sz + 110, 0);
  // lights strings
  for (let k = 0; k < 40; k++) { const a = k / 40 * 6.28; ctx.bs.add('lamp', new THREE.SphereGeometry(0.15, 6, 4), mat(sx + Math.cos(a) * 30, y + 5 + Math.sin(k) * 0.3, sz + Math.sin(a) * 30), new THREE.Color().setHSL(k / 40, 1, 0.6)); }
  for (let k = 0; k < 12; k++) { const a = k / 12 * 6.28; ctx.bs.add('metal', new THREE.CylinderGeometry(0.08, 0.1, 5.2, 6), mat(sx + Math.cos(a) * 30, y + 2.6, sz + Math.sin(a) * 30), 0x777777); }
}
function ferris(ctx, x, z, y) {
  const { ch } = ctx; const R = 22, H = R + 4;
  for (const s of [-1, 1]) for (const e of [-1, 1]) { const g = new THREE.CylinderGeometry(0.4, 0.6, H * 1.08, 8); ctx.bs.add('metal', g, mat(x + e * 7, y + H / 2, z + s * 2.2, 0, 1, 1, 1, 0, -e * 0.27), 0xe8e8f0); }
  addCollider({ k: 'box', x0: x - 9, x1: x + 9, z0: z - 3, z1: z + 3, y0: y, y1: y + 2 }, ch.key);
  const wheel = new THREE.Group(); wheel.position.set(x, y + H, z); ch.group.add(wheel);
  const rimM = sm('frim', () => new THREE.MeshStandardMaterial({ color: 0xf0f0ff, metalness: 0.6, roughness: 0.3, emissive: 0x302040 }));
  for (const s of [-1.6, 1.6]) { const rim = new THREE.Mesh(new THREE.TorusGeometry(R, 0.25, 6, 64), rimM); rim.position.z = s; wheel.add(rim); }
  for (let k = 0; k < 16; k++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.15, R * 2, 0.15), rimM); sp.rotation.z = k / 16 * Math.PI; wheel.add(sp); }
  const lights = new THREE.Mesh(new THREE.TorusGeometry(R + 0.3, 0.12, 4, 96), sm('flights', () => new THREE.MeshBasicMaterial({ color: 0xff60c0 }))); wheel.add(lights);
  const gondolas = [];
  for (let k = 0; k < 16; k++) {
    const gp = new THREE.Group(); ch.group.add(gp);
    const cab = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 1.8, 10), sm('fcab' + (k % 4), () => new THREE.MeshStandardMaterial({ color: [0xff4060, 0x40a0ff, 0xffd040, 0x60e080][k % 4], roughness: 0.4 })));
    cab.position.y = -1.8; cab.castShadow = true; gp.add(cab);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.4, 0.6, 10), rimM); roof.position.y = -0.7; gp.add(roof);
    gondolas.push(gp);
  }
  const ride = { name: 'چرخ و فلک', gondola: gondolas[0], seatOffset: new THREE.Vector3(0, -2.2, 0), riding: false, t: 0, duration: 75 };
  ch.anims.push({ update(dt, t) {
    const a = t * 0.08; wheel.rotation.z = a;
    lights.material.color.setHSL((t * 0.05) % 1, 1, 0.6);
    for (let k = 0; k < 16; k++) { const aa = a + k / 16 * Math.PI * 2; gondolas[k].position.set(x + Math.cos(aa) * R, y + H + Math.sin(aa) * R, z); gondolas[k].rotation.z = Math.sin(t * 1.2 + k) * 0.04; }
  } });
  ch.interact.push({ x, y, z: z + 4, r: 6, label: 'سوار چرخ و فلک شو', icon: '🎡', action: () => G.rides && G.rides.attachRide(ride, 75) });
}
function carousel(ctx, x, z, y) {
  const { ch } = ctx;
  ctx.bs.add('paint', new THREE.CylinderGeometry(9, 9, 0.6, 24), mat(x, y + 0.3, z), 0xf0e0c0);
  addCollider({ k: 'cyl', x, z, r: 9, y0: y, y1: y + 0.6, walk: true }, ch.key);
  const top = new THREE.Group(); top.position.set(x, y + 0.6, z); ch.group.add(top);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(10, 3.5, 24), sm('croof', () => new THREE.MeshStandardMaterial({ color: 0xe03060, roughness: 0.5 }))); roof.position.y = 6.6; top.add(roof);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 5, 12), sm('cpole', () => new THREE.MeshStandardMaterial({ color: 0xf0c040, metalness: 0.7, roughness: 0.3 }))); pole.position.y = 2.5; top.add(pole);
  const horses = [];
  for (let k = 0; k < 10; k++) {
    const a = k / 10 * Math.PI * 2; const hg = new THREE.Group(); hg.position.set(Math.cos(a) * 6.5, 0, Math.sin(a) * 6.5); hg.rotation.y = -a; top.add(hg);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 4.8, 6), pole.material); rod.position.y = 2.6; hg.add(rod);
    const horse = new THREE.Group();
    const hm = sm('horse' + (k % 3), () => new THREE.MeshStandardMaterial({ color: [0xffffff, 0x2a2a2a, 0xa06a3a][k % 3], roughness: 0.4 }));
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 1.0, 4, 10), hm); body.rotation.x = Math.PI / 2; horse.add(body);
    const neck = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.5, 4, 8), hm); neck.position.set(0, 0.45, 0.6); neck.rotation.x = -0.6; horse.add(neck);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.3, 0.55), hm); head.position.set(0, 0.75, 0.85); horse.add(head);
    for (const [lx, lz] of [[-0.2, 0.4], [0.2, 0.4], [-0.2, -0.4], [0.2, -0.4]]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.7, 6), hm); leg.position.set(lx, -0.45, lz); leg.rotation.x = lz > 0 ? 0.5 : -0.5; horse.add(leg); }
    horse.position.y = 1.5; hg.add(horse); horses.push({ horse, ph: k * 0.9 });
  }
  ch.anims.push({ update(dt, t) { if (!near(x, z, 120)) return; top.rotation.y = t * 0.5; for (const h of horses) h.horse.position.y = 1.4 + Math.sin(t * 2.5 + h.ph) * 0.35; } });
}
function coaster(ctx, x, z, y) {
  const { ch } = ctx;
  const pts = [];
  for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2; const rr = 45 + Math.sin(a * 3) * 10; pts.push(new THREE.Vector3(x + Math.cos(a) * rr * 1.2, y + 4 + Math.max(0, Math.sin(a * 2 + 0.5)) * 22 + (k === 3 ? 10 : 0), z + Math.sin(a) * rr * 0.7)); }
  const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);
  const tube = new THREE.TubeGeometry(curve, 400, 0.35, 6, true);
  ctx.bs.add('metal', tube, null, 0xd03030);
  const tube2 = new THREE.TubeGeometry(curve, 400, 0.12, 4, true); const off = new THREE.Matrix4().makeTranslation(0, -0.7, 0); ctx.bs.add('metal', tube2, off, 0x888888);
  for (let k = 0; k < 60; k++) { const p = curve.getPointAt(k / 60); const g = heightAt(p.x, p.z); if (p.y - g < 1.5) continue; ctx.bs.add('metal', new THREE.CylinderGeometry(0.18, 0.25, p.y - g, 6), mat(p.x, (p.y + g) / 2, p.z), 0xe8e8e8); addCollider({ k: 'cyl', x: p.x, z: p.z, r: 0.3, y0: g, y1: p.y }, ch.key); }
  const train = new THREE.Group(); ch.group.add(train);
  const cars = [];
  for (let k = 0; k < 4; k++) { const c = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.8, 2.2), sm('coaster' + (k % 2), () => new THREE.MeshStandardMaterial({ color: k % 2 ? 0x2050e0 : 0xf0c020, roughness: 0.4, metalness: 0.3 }))); c.castShadow = true; ch.group.add(c); cars.push(c); }
  const L = curve.getLength(); let s = 0, v = 8;
  const up = new THREE.Vector3(0, 1, 0), tmp = new THREE.Vector3(), tan = new THREE.Vector3();
  const ride = { name: 'ترن هوایی', gondola: cars[0], seatOffset: new THREE.Vector3(0, 0.5, 0), riding: false, followRot: true };
  ch.anims.push({ update(dt) {
    const p = curve.getPointAt((s / L) % 1); curve.getTangentAt((s / L) % 1, tan);
    v = Math.max(9, Math.sqrt(Math.max(1, v * v - 2 * 9.8 * tan.y * v * dt * 1.0))); v = Math.min(v, 30);
    s += v * dt;
    for (let k = 0; k < 4; k++) {
      const u = ((s - k * 2.4) / L % 1 + 1) % 1; curve.getPointAt(u, tmp); cars[k].position.copy(tmp).add(new THREE.Vector3(0, 0.6, 0));
      curve.getTangentAt(u, tan); cars[k].lookAt(tmp.add(tan));
    }
  } });
  ch.interact.push({ x: pts[0].x, y, z: pts[0].z, r: 8, label: 'سوار ترن هوایی شو', icon: '🎢', action: () => G.rides && G.rides.attachRide(ride, 50) });
  ch.spawns.fixed.push({ kind: 'sound', sound: 'coaster', x, z });
}
function dropTower(ctx, x, z, y) {
  const { ch } = ctx;
  ctx.bs.add('metal', new THREE.CylinderGeometry(1.2, 1.6, 50, 12), mat(x, y + 25, z), 0x6070d0);
  addCollider({ k: 'cyl', x, z, r: 1.6, y0: y, y1: y + 50 }, ch.key);
  const ringM = sm('dropring', () => new THREE.MeshStandardMaterial({ color: 0xffa020, metalness: 0.5, roughness: 0.4 }));
  const ring = addMesh(ch, new THREE.CylinderGeometry(3.2, 3.2, 1.4, 16, 1, true), ringM, x, y + 3, z); ring.material.side = THREE.DoubleSide;
  ch.anims.push({ update(dt, t) { const c = (t % 18) / 18; let h; if (c < 0.6) h = 3 + c / 0.6 * 42; else if (c < 0.7) h = 45; else if (c < 0.78) { const k = (c - 0.7) / 0.08; h = 45 - k * k * 42; } else h = 3; ring.position.y = y + h; } });
}

// ---------------- stadium ----------------
function fieldTex() {
  return sm('field', () => {
    const { ctx: c, tex } = makeCanvasTexture(512, 340);
    for (let i = 0; i < 12; i++) { c.fillStyle = i % 2 ? '#3d8a3a' : '#469a40'; c.fillRect(i * 512 / 12, 0, 512 / 12 + 1, 340); }
    c.strokeStyle = '#f4f4f4'; c.lineWidth = 3; c.strokeRect(12, 12, 488, 316); c.beginPath(); c.moveTo(256, 12); c.lineTo(256, 328); c.stroke();
    c.beginPath(); c.arc(256, 170, 46, 0, 7); c.stroke(); c.strokeRect(12, 90, 70, 160); c.strokeRect(430, 90, 70, 160); c.strokeRect(12, 130, 26, 80); c.strokeRect(474, 130, 26, 80);
    tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true; return tex;
  });
}
export function stadium(ctx, sx, sz) {
  const { ch } = ctx; const y = heightAt(sx, sz);
  const fw = 100, fd = 66;
  const field = new THREE.Mesh(new THREE.PlaneGeometry(fw, fd).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: fieldTex(), roughness: 0.9 }));
  field.position.set(sx, y + 0.05, sz); field.receiveShadow = true; ch.group.add(field); ch.ownMats.push(field.material);
  // stands: stepped oval
  const rows = 14;
  for (let k = 0; k < rows; k++) {
    const rx = 62 + k * 1.6, rz = 44 + k * 1.6;
    const shape = new THREE.Shape(); shape.absellipse(0, 0, rx + 1.6, rz + 1.6, 0, Math.PI * 2);
    const hole = new THREE.Path(); hole.absellipse(0, 0, rx, rz, 0, Math.PI * 2, true); shape.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.9 + k * 0.9, bevelEnabled: false, curveSegments: 48 }); g.rotateX(-Math.PI / 2);
    ctx.bs.add('paint', g, mat(sx, y, sz), k % 3 === 0 ? 0xe8e8e8 : [0xd03030, 0x3050c0, 0xf0c020][Math.floor(k / 3) % 3]);
  }
  // outer wall
  const ow = new THREE.Shape(); ow.absellipse(0, 0, 62 + rows * 1.6 + 3, 44 + rows * 1.6 + 3, 0, Math.PI * 2); const oh = new THREE.Path(); oh.absellipse(0, 0, 62 + rows * 1.6 + 1.6, 44 + rows * 1.6 + 1.6, 0, Math.PI * 2, true); ow.holes.push(oh);
  const og = new THREE.ExtrudeGeometry(ow, { depth: rows * 0.9 + 4, bevelEnabled: false, curveSegments: 48 }); og.rotateX(-Math.PI / 2);
  ctx.bs.add('paint', og, mat(sx, y, sz), 0xb8c0c8);
  // stand colliders (ring of boxes approximated by obb segments)
  for (let k = 0; k < 36; k++) { const a = k / 36 * Math.PI * 2; const rx = 62 + rows * 0.8, rz = 44 + rows * 0.8; addCollider({ k: 'obb', x: sx + Math.cos(a) * rx, z: sz + Math.sin(a) * rz, hx: 12, hz: rows * 0.8 + 1, a: -a + Math.PI / 2, y0: y, y1: y + rows * 0.9, walk: false }, ch.key); }
  // goals
  for (const s of [-1, 1]) {
    const gx = sx + s * (fw / 2 - 0.5);
    for (const e of [-3.66, 3.66]) ctx.bs.add('paint', new THREE.CylinderGeometry(0.06, 0.06, 2.44, 8), mat(gx, y + 1.22, sz + e), 0xffffff);
    ctx.bs.add('paint', new THREE.CylinderGeometry(0.06, 0.06, 7.32, 8).rotateX(Math.PI / 2), mat(gx, y + 2.44, sz), 0xffffff);
    ctx.bs.add('glass', boxUV(2, 2.44, 7.32), mat(gx + s * 1, y + 1.22, sz), 0xffffff);
    addCollider({ k: 'box', x0: gx + (s > 0 ? 0 : -2), x1: gx + (s > 0 ? 2 : 0), z0: sz - 3.7, z1: sz - 3.6, y0: y, y1: y + 2.44 }, ch.key);
    addCollider({ k: 'box', x0: gx + (s > 0 ? 0 : -2), x1: gx + (s > 0 ? 2 : 0), z0: sz + 3.6, z1: sz + 3.7, y0: y, y1: y + 2.44 }, ch.key);
  }
  // floodlights
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const fx = sx + a * 80, fz = sz + b * 58; ctx.bs.add('metal', new THREE.CylinderGeometry(0.5, 0.8, 40, 8), mat(fx, y + 20, fz), 0x8a9098); ctx.bs.add('lamp', boxUV(6, 3, 0.6), mat(fx, y + 41, fz, Math.atan2(sx - fx, sz - fz)), 0xffffff); addCollider({ k: 'cyl', x: fx, z: fz, r: 0.8, y0: y, y1: y + 40 }, ch.key); }
  // crowd (instanced people bobbing)
  const n = 1800; const geo = new THREE.CapsuleGeometry(0.22, 0.5, 2, 6); geo.translate(0, 0.5, 0);
  const cm = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  cm.onBeforeCompile = (sh) => { sh.uniforms.uTime = U.uTime; sh.uniforms.uCheer = G.stadiumCheer; sh.vertexShader = 'uniform float uTime; uniform float uCheer;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat ph = instanceMatrix[3].x*1.3 + instanceMatrix[3].z*0.7; transformed.y += max(0.0, sin(uTime*(3.0+uCheer*5.0) + ph)) * (0.08 + uCheer * 0.4);'); };
  ch.ownMats.push(cm);
  const crowd = new THREE.InstancedMesh(geo, cm, n); const r = mulberry32(3); const m4 = new THREE.Matrix4(); let c = 0;
  for (let i = 0; i < n * 2 && c < n; i++) { const k = Math.floor(r() * rows); const a = r() * Math.PI * 2; const rx = 62 + k * 1.6 + 0.8, rz = 44 + k * 1.6 + 0.8; m4.makeTranslation(sx + Math.cos(a) * rx, y + 0.9 + k * 0.9, sz + Math.sin(a) * rz); crowd.setMatrixAt(c, m4); crowd.setColorAt(c, new THREE.Color().setHSL(r(), 0.6, 0.45 + r() * 0.2)); c++; }
  crowd.count = c; crowd.frustumCulled = false; ch.group.add(crowd);
  // scoreboard
  const sbt = makeCanvasTexture(512, 128); const sbm = new THREE.Mesh(new THREE.PlaneGeometry(16, 4), new THREE.MeshBasicMaterial({ map: sbt.tex })); ch.ownMats.push(sbm.material);
  sbm.position.set(sx, y + 20, sz - 44 - rows * 1.6 - 2); ch.group.add(sbm);
  const drawSB = () => { const c2 = sbt.ctx; c2.fillStyle = '#05070a'; c2.fillRect(0, 0, 512, 128); c2.fillStyle = '#ffd040'; c2.font = `bold 60px ${FONT}`; c2.textAlign = 'center'; c2.textBaseline = 'middle'; c2.fillText(`${G.stats.goals}  :  ${Math.floor(G.stats.goals / 2)}`, 256, 64); sbt.tex.needsUpdate = true; };
  drawSB();
  ch.spawns.fixed.push({ kind: 'ball', x: sx, y: y + 0.5, z: sz, goals: [{ x: sx - fw / 2, z: sz }, { x: sx + fw / 2, z: sz }], onGoal: drawSB });
  ch.spawns.fixed.push({ kind: 'sound', sound: 'crowd', x: sx, z: sz });
  ch.buildings.push({ x0: sx - 90, x1: sx + 90, z0: sz - 70, z1: sz + 70, h: 18, noGrass: true });
}

// ---------------- farm ----------------
export function barn(ctx, x, z) {
  const { ch } = ctx; const y = heightAt(x, z); const f = frame(x, y, z, 0);
  lbox(ctx, f, 'paint', 0, 3.5, 0, 12, 7, 16, 0xa02a20, { col: true });
  ctx.bs.add('rough', gableRoof(16, 12, 4, 0.6), mat(x, y + 7, z, Math.PI / 2), 0x4a4a4a);
  for (const s of [-1, 1]) lbox(ctx, f, 'paint', s * 1.8, 2.6, 8.05, 3.4, 5.2, 0.1, 0xf4f4f4);
  lbox(ctx, f, 'paint', 0, 2.6, 8.1, 7.2, 0.25, 0.12, 0xf4f4f4, { rx: 0 });
  ch.buildings.push({ ...f.box(-6, 6, -8, 8), h: 11 });
}
export function silo(ctx, x, z) {
  const y = heightAt(x, z);
  ctx.bs.add('metal', new THREE.CylinderGeometry(3, 3, 16, 20), mat(x, y + 8, z), 0xc8ccd0);
  ctx.bs.add('metal', new THREE.SphereGeometry(3, 20, 10, 0, 6.29, 0, Math.PI / 2), mat(x, y + 16, z), 0xb0b4b8);
  addCollider({ k: 'cyl', x, z, r: 3, y0: y, y1: y + 18 }, ctx.ch.key);
}
export function windmill(ctx, x, z) {
  const { ch } = ctx; const y = heightAt(x, z);
  ctx.bs.add('paint', new THREE.CylinderGeometry(2.2, 3.4, 12, 8), mat(x, y + 6, z), 0xe8dcc8);
  ctx.bs.add('rough', new THREE.ConeGeometry(2.8, 3, 8), mat(x, y + 13.5, z), 0x6a3a2a);
  addCollider({ k: 'cyl', x, z, r: 3.2, y0: y, y1: y + 12 }, ch.key);
  const hub = new THREE.Group(); hub.position.set(x, y + 11.5, z + 2.9); ch.group.add(hub);
  const bm = sm('wmblade', () => new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.8, side: THREE.DoubleSide }));
  for (let k = 0; k < 4; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(1.6, 9, 0.08), bm); b.geometry.translate(0, 4.8, 0); b.rotation.z = k * Math.PI / 2; b.castShadow = true; hub.add(b); }
  ch.anims.push({ update(dt, t) { hub.rotation.z = t * 0.9; } });
}
export function scarecrow(ctx, x, z) {
  const y = heightAt(x, z);
  ctx.bs.add('wood', boxUV(0.1, 2.2, 0.1), mat(x, y + 1.1, z), 0xffffff);
  ctx.bs.add('wood', boxUV(1.6, 0.08, 0.08), mat(x, y + 1.6, z), 0xffffff);
  ctx.bs.add('fabric', boxUV(0.6, 0.7, 0.3), mat(x, y + 1.45, z), 0x3a5a8a);
  ctx.bs.add('fabric', new THREE.SphereGeometry(0.22, 10, 8), mat(x, y + 2.05, z), 0xe0c890);
  ctx.bs.add('fabric', new THREE.ConeGeometry(0.4, 0.4, 12), mat(x, y + 2.35, z), 0xb08a40);
}
export function hayBale(ctx, x, z, rot) {
  if (!inChunk(ctx.ch, x, z)) return; const y = heightAt(x, z);
  ctx.bs.add('rough', new THREE.CylinderGeometry(0.75, 0.75, 1.3, 14).rotateZ(Math.PI / 2), mat(x, y + 0.75, z, rot), 0xd8b860);
  addCollider({ k: 'obb', x, z, hx: 0.65, hz: 0.75, a: rot, y0: y, y1: y + 1.5 }, ctx.ch.key);
}
export function greenhouse(ctx, x, z) {
  const y = heightAt(x, z);
  ctx.bs.add('glass', boxUV(10, 3, 6), mat(x, y + 1.5, z), 0xffffff);
  ctx.bs.add('glass', gableRoof(10, 6, 1.5, 0), mat(x, y + 3, z), 0xffffff);
  for (let k = -5; k <= 5; k += 2.5) ctx.bs.add('metal', boxUV(0.06, 3, 6.05), mat(x + k, y + 1.5, z), 0xffffff);
  for (let k = 0; k < 18; k++) ctx.bs.add('paint', new THREE.IcosahedronGeometry(0.35, 0), mat(x - 4 + (k % 9), y + 0.4, z - 1.5 + Math.floor(k / 9) * 3), 0x40a040);
  addCollider({ k: 'box', x0: x - 5, x1: x + 5, z0: z - 3, z1: z + 3, y0: y, y1: y + 4.5 }, ctx.ch.key);
}
export function beehive(ctx, x, z) {
  const y = heightAt(x, z);
  ctx.bs.add('wood', boxUV(0.5, 0.6, 0.5), mat(x, y + 0.3, z), 0xf0d080);
  ctx.bs.add('wood', boxUV(0.6, 0.08, 0.6), mat(x, y + 0.64, z), 0xffffff);
}

// ---------------- volcano ----------------
export function lava(ctx, sx, sz) {
  const { ch } = ctx;
  let low = 1e9; for (let a = 0; a < 12; a++) for (const d of [0, 6, 12]) low = Math.min(low, heightAt(sx + Math.cos(a) * d, sz + Math.sin(a) * d));
  const ly = low + 1.5;
  const lm = new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime },
    vertexShader: 'varying vec2 vP; uniform float uTime; void main(){ vP = position.xy; vec3 p = position; p.z += sin(p.x*0.3+uTime)*0.15+cos(p.y*0.4+uTime*0.8)*0.15; gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.0); }',
    fragmentShader: `varying vec2 vP; uniform float uTime; float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
    void main(){ vec2 p = vP*0.15; float v = n(p+uTime*0.05)*0.5 + n(p*2.3-uTime*0.08)*0.3 + n(p*5.0+uTime*0.1)*0.2; float crust = smoothstep(0.55,0.7,v); vec3 hot = mix(vec3(1.0,0.85,0.3), vec3(1.0,0.3,0.05), v); gl_FragColor = vec4(mix(hot*2.2, vec3(0.08,0.05,0.04), crust), 1.0); }` });
  ch.ownMats.push(lm);
  const lp = new THREE.Mesh(new THREE.CircleGeometry(30, 40), lm); lp.rotation.x = -Math.PI / 2; lp.position.set(sx, ly, sz); ch.group.add(lp);
  const light = new THREE.PointLight(0xff5010, 40, 140, 1.2); light.position.set(sx, ly + 10, sz); ch.group.add(light);
  ch.anims.push({ update(dt, t) {
    light.intensity = 30 + Math.sin(t * 3) * 8;
    if (!near(sx, sz, 600) || !G.particles) return;
    if (Math.random() < 0.6) G.particles.emit('smoke', sx + (Math.random() - 0.5) * 30, ly + 3, sz + (Math.random() - 0.5) * 30, 0, 5, 0, 1, 1.2, { size: 5, life: 2.5, col: [0.25, 0.22, 0.2, 0.5] });
    if (Math.random() < 0.04) G.particles.emit('lavaB', sx, ly + 2, sz, 0, 22, 0, 6, 9);
    if (Math.random() < 0.3) G.particles.emit('ember', sx + (Math.random() - 0.5) * 20, ly + 1, sz + (Math.random() - 0.5) * 20, 0, 4, 0, 2, 1.5);
  } });
  ch.spawns.fixed.push({ kind: 'sound', sound: 'lava', x: sx, z: sz });
  G.lavaPools.push({ x: sx, z: sz, r: 30, y: ly, chunk: ch.key });
}
export function observatory(ctx, x, z) {
  const y = heightAt(x, z); const f = frame(x, y, z, 0);
  lbox(ctx, f, 'paint', 0, 2, 0, 8, 4, 8, 0xe8e8e8, { col: true });
  ctx.bs.add('metal', new THREE.SphereGeometry(4.2, 20, 10, 0, 6.29, 0, Math.PI / 2), mat(x, y + 4, z), 0xd0d4d8);
  ctx.bs.add('paint', boxUV(1.2, 3.4, 0.2), mat(x, y + 5.5, z + 3.6, 0, 1, 1, 1, -0.4), 0x303438);
}
export function lavaRock(ctx, x, z, r) {
  if (!inChunk(ctx.ch, x, z)) return; const y = heightAt(x, z); const s = 0.6 + r() * 1.2;
  ctx.bs.add('stone', rockGeo(Math.floor(r() * 4)), mat(x, y + s * 0.2, z, r() * 6, s, s, s), 0x1a1614);
  ctx.bs.add('emissive', rockGeo(Math.floor(r() * 4)), mat(x, y + s * 0.15, z, r() * 6, s * 0.92, s * 0.5, s * 0.92), 0xff4010);
}

// ---------------- jungle ----------------
export function vine(ctx, x, z, r) {
  if (!inChunk(ctx.ch, x, z)) return; const y = heightAt(x, z); const h = 7 + r() * 6;
  ctx.bsIn.add('paint', new THREE.CylinderGeometry(0.03, 0.04, h, 4), mat(x, y + h / 2 + 0.5, z, 0, 1, 1, 1, (r() - 0.5) * 0.2), 0x2a5a1a);
  for (let k = 0; k < 6; k++) ctx.bsIn.add('paint', new THREE.IcosahedronGeometry(0.18, 0), mat(x, y + 1 + k * h / 6, z), 0x3a7a2a);
}
export function temple(ctx, x, z) {
  const { ch } = ctx; const y = heightAt(x, z);
  for (let k = 0; k < 6; k++) {
    const w = 24 - k * 3.6;
    ctx.bs.add('stone', boxUV(w, 2.4, w, 0.4, 0.4), mat(x, y + 1.2 + k * 2.4, z), 0x8a9078);
    addCollider({ k: 'box', x0: x - w / 2, x1: x + w / 2, z0: z - w / 2, z1: z + w / 2, y0: y + k * 2.4 - 0.01, y1: y + (k + 1) * 2.4, walk: true }, ch.key);
  }
  // stairs
  for (let s = 0; s < 36; s++) { const sy = s * 0.4; ctx.bs.add('stone', boxUV(4, 0.4, 0.5), mat(x, y + sy + 0.2, z + 12 - s * 0.5 * (12 / 18) - 0.25), 0x7a8068); }
  addCollider({ k: 'obb', x, z: z + 6.2, hx: 2, hz: 6.2, a: 0, y0: y, y1: y + 14.4, walk: true, ramp: (px, pz) => y + clamp((z + 12.4 - pz) / 12.4, 0, 1) * 14.4 }, ch.key);
  const f = frame(x, y + 14.4, z, 0);
  lbox(ctx, f, 'stone', 0, 2, 0, 6, 4, 6, 0x6a7058, { col: true });
  lbox(ctx, f, 'emissive', 0, 1.4, 3.02, 1.6, 2.6, 0.05, 0x101008);
  ch.buildings.push({ x0: x - 12, x1: x + 12, z0: z - 12, z1: z + 12, h: 20 });
}

// ---------------- canyon ----------------
export function waterfall(ctx, x, z) {
  const { ch } = ctx;
  const topY = heightAt(x - 3, z) + 1.0;
  const wm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: U.uTime },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `varying vec2 vUv; uniform float uTime; float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
    void main(){ vec2 p = vec2(vUv.x*14.0, vUv.y*30.0 + uTime*9.0); float v = n(p)*0.6 + n(p*2.7)*0.4; float a = smoothstep(0.25,0.75,v); vec3 c = mix(vec3(0.55,0.75,0.85), vec3(1.0), a); float edge = smoothstep(0.0,0.08,vUv.x)*smoothstep(1.0,0.92,vUv.x); gl_FragColor = vec4(c, (0.55 + a*0.4) * edge); }` });
  ch.ownMats.push(wm);
  const H = topY - 0;
  const g = new THREE.PlaneGeometry(9, H, 1, 20); const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) { const t = (pos.getY(i) + H / 2) / H; pos.setZ(i, (1 - t) * (1 - t) * 4); }
  const sheet = new THREE.Mesh(g, wm); sheet.rotation.y = Math.PI / 2; sheet.position.set(x + 1.5, H / 2, z); ch.group.add(sheet);
  // upper stream ribbon
  const sg = new THREE.PlaneGeometry(70, 6, 20, 1); sg.rotateX(-Math.PI / 2);
  const sp = sg.attributes.position; for (let i = 0; i < sp.count; i++) { const px = x - 35 + sp.getX(i) - 1, pz = z + sp.getZ(i); sp.setY(i, heightAt(px, pz) + 1.1); sp.setX(i, px); sp.setZ(i, pz); }
  const stream = new THREE.Mesh(sg, animWaterMat()); ch.group.add(stream);
  ch.anims.push({ update() {
    if (!near(x, z, 220) || !G.particles) return;
    G.particles.emit('mist', x + 6, 1, z + (Math.random() - 0.5) * 8, 2, 2, 0, 1, 1.5, { size: 2 });
    G.particles.emit('splash', x + 5, 0.3, z + (Math.random() - 0.5) * 8, 1, 4, 0, 3, 2);
  } });
  ch.spawns.fixed.push({ kind: 'sound', sound: 'waterfall', x: x + 5, z });
}
export function ropeBridge(ctx, x0, z0, x1, z1) {
  const { ch } = ctx; const y0 = heightAt(x0, z0), y1 = heightAt(x1, z1);
  const L = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(L / 0.8); const a = Math.atan2(x1 - x0, z1 - z0);
  for (let i = 0; i <= n; i++) {
    const t = i / n; const x = lerp(x0, x1, t), z = lerp(z0, z1, t); const y = lerp(y0, y1, t) - Math.sin(t * Math.PI) * 3.0;
    ctx.bs.add('wood', boxUV(2.2, 0.08, 0.6), mat(x, y, z, a), 0xffffff);
    if (i % 3 === 0) for (const e of [-1.1, 1.1]) ctx.bs.add('wood', boxUV(0.05, 1.0, 0.05), mat(x + Math.cos(a) * e, y + 0.5, z - Math.sin(a) * e, a), 0x6a4a2a);
    addCollider({ k: 'obb', x, z, hx: 1.1, hz: L / n / 2 + 0.05, a, y0: y - 0.3, y1: y + 0.04, walk: true, noCam: true }, ch.key);
  }
  for (const e of [-1.1, 1.1]) { addCollider({ k: 'obb', x: (x0 + x1) / 2 + Math.cos(a) * e, z: (z0 + z1) / 2 - Math.sin(a) * e, hx: 0.05, hz: L / 2, a, y0: Math.min(y0, y1) - 3.5, y1: Math.max(y0, y1) + 1, walk: false, noCam: true }, ch.key); }
}
export function rockArch(ctx, x, z) {
  const y = heightAt(x, z);
  const g = new THREE.TorusGeometry(14, 3.2, 8, 20, Math.PI); ctx.bs.add('stone', g, mat(x, y - 1, z), 0xa86a44);
  addCollider({ k: 'cyl', x: x - 14, z, r: 3.2, y0: y - 1, y1: y + 6 }, ctx.ch.key); addCollider({ k: 'cyl', x: x + 14, z, r: 3.2, y0: y - 1, y1: y + 6 }, ctx.ch.key);
}

// ---------------- race track ----------------
export function raceTrack(ctx, sx, sz) {
  const { ch } = ctx; const y = heightAt(sx, sz);
  const pts = []; const SL = 100, RR = 62;
  for (let i = 0; i < 64; i++) { const t = i / 64; let px, pz; if (t < 0.25) { px = -SL + t / 0.25 * 2 * SL; pz = -RR; } else if (t < 0.5) { const a = -Math.PI / 2 + (t - 0.25) / 0.25 * Math.PI; px = SL + Math.cos(a) * RR; pz = Math.sin(a) * RR; } else if (t < 0.75) { px = SL - (t - 0.5) / 0.25 * 2 * SL; pz = RR; } else { const a = Math.PI / 2 + (t - 0.75) / 0.25 * Math.PI; px = -SL + Math.cos(a) * RR; pz = Math.sin(a) * RR; } pts.push(new THREE.Vector3(sx + px, 0, sz + pz)); }
  const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
  const N = 400; const P = [], NN = [], UV = [], I = [], CP = [], CC = [], CI = [];
  for (let i = 0; i <= N; i++) {
    const u = (i % N) / N; const p = curve.getPointAt(u), tg = curve.getTangentAt(u); const nx = -tg.z, nz = tg.x;
    const base = P.length / 3;
    for (const s of [-1, 1]) { const x = p.x + nx * s * 8, z = p.z + nz * s * 8; P.push(x, heightAt(x, z) + 0.07, z); NN.push(0, 1, 0); UV.push(s > 0 ? 1 : 0, i * 0.35); }
    if (i < N) I.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    const cb = CP.length / 3; const red = Math.floor(i / 3) % 2;
    for (const s of [-1, 1]) for (const o of [8, 9.4]) { const x = p.x + nx * s * o, z = p.z + nz * s * o; CP.push(x, heightAt(x, z) + 0.1, z); CC.push(red ? 0.78 : 0.9, red ? 0.01 : 0.9, red ? 0.01 : 0.9); }
    if (i < N) for (const k of [0, 2]) CI.push(cb + k, cb + k + 4, cb + k + 1, cb + k + 1, cb + k + 4, cb + k + 5);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(NN, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setIndex(I);
  ctx.bs.add('asphalt', fixUp(g), null, 0x8a8a8a);
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(CP, 3)); cg.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(CP.length).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); cg.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(CP.length / 3 * 2).fill(0), 2)); cg.setAttribute('color', new THREE.Float32BufferAttribute(CC, 3)); cg.setIndex(CI);
  ctx.bs.add('paint', fixUp(cg), null, 0xffffff);
  // tire barriers on outside
  for (let i = 0; i < 160; i++) { const u = i / 160; const p = curve.getPointAt(u), tg = curve.getTangentAt(u); const nx = -tg.z, nz = tg.x; for (const s of [-1, 1]) { const x = p.x + nx * s * 13, z = p.z + nz * s * 13; if (s < 0 && Math.abs(x - sx) < SL - 4 && Math.abs(z - sz) < RR - 20) continue; ctx.bs.add('rough', new THREE.TorusGeometry(0.4, 0.18, 6, 10).rotateX(Math.PI / 2), mat(x, heightAt(x, z) + 0.2, z), i % 2 ? 0x1a1a1a : 0xd02020); ctx.bs.add('rough', new THREE.TorusGeometry(0.4, 0.18, 6, 10).rotateX(Math.PI / 2), mat(x, heightAt(x, z) + 0.55, z), 0x1a1a1a); addCollider({ k: 'cyl', x, z, r: 0.6, y0: heightAt(x, z), y1: heightAt(x, z) + 0.8 }, ch.key); } }
  // start gantry
  const s0 = curve.getPointAt(0.1), t0 = curve.getTangentAt(0.1); const ga = Math.atan2(t0.x, t0.z);
  const fg = frame(s0.x, heightAt(s0.x, s0.z), s0.z, 0);
  for (const e of [-9, 9]) ctx.bs.add('metal', boxUV(0.5, 7, 0.5), mat(s0.x + Math.cos(ga) * e, fg.cy + 3.5, s0.z - Math.sin(ga) * e), 0x303438);
  ctx.bs.add('metal', boxUV(18.5, 1.4, 0.6), mat(s0.x, fg.cy + 7, s0.z, ga + Math.PI / 2 - Math.PI / 2), 0x303438);
  const chk = new THREE.PlaneGeometry(14, 1.2).rotateX(-Math.PI / 2); const ct = makeCanvasTexture(128, 16); for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { ct.ctx.fillStyle = (i + j) % 2 ? '#111' : '#fff'; ct.ctx.fillRect(i * 8, j * 8, 8, 8); } ct.tex.needsUpdate = true;
  const cm = new THREE.Mesh(chk, new THREE.MeshStandardMaterial({ map: ct.tex, polygonOffset: true, polygonOffsetFactor: -4 })); cm.position.set(s0.x, fg.cy + 0.09, s0.z); cm.rotation.y = ga; ch.group.add(cm); ch.ownMats.push(cm.material);
  // grandstand
  const gs = frame(sx, y, sz - RR - 26, 0);
  for (let k = 0; k < 8; k++) lbox(ctx, gs, 'paint', 0, 0.4 + k * 0.8, -k * 1.0, 120, 0.8, 1.0, k % 2 ? 0x3050c0 : 0xe0e0e0, { col: true });
  lbox(ctx, gs, 'metal', 0, 9.5, -4, 124, 0.3, 10, 0xd0d4d8);
  shopSign(ctx, gs, 0, 11, 1.2, 24, 'پیست مسابقه بزرگ', '#c01818');
  ch.buildings.push({ ...gs.box(-62, 62, -9, 1), h: 10 });
  ch.spawns.fixed.push({ kind: 'race', curve, start: 0.1 });
  ch.interact.push({ x: s0.x, y: fg.cy, z: s0.z, r: 12, label: 'شروع مسابقه زمانی', icon: '🏁', action: () => G.rides && G.rides.startRace(curve), cond: () => G.player && G.player.vehicle });
  parkedRaceCars(ch, curve);
}
function parkedRaceCars(ch, curve) { for (let k = 0; k < 2; k++) { const p = curve.getPointAt(0.05 + k * 0.012), t = curve.getTangentAt(0.05 + k * 0.012); ch.spawns.parked.push({ x: p.x - t.z * 4, z: p.z + t.x * 4, rot: Math.atan2(t.x, t.z), type: 'sport' }); } }

// ---------------- wind / camp / ruins / stunt / swamp ----------------
export function turbine(ctx, x, z, r) {
  const { ch } = ctx; const y = heightAt(x, z); const H = 55 + r() * 15;
  ctx.bs.add('paint', new THREE.CylinderGeometry(1.0, 2.0, H, 14), mat(x, y + H / 2, z), 0xf4f4f4);
  addCollider({ k: 'cyl', x, z, r: 2, y0: y, y1: y + H }, ch.key);
  const yaw = 0.4;
  ctx.bs.add('paint', boxUV(2.4, 2.6, 7), mat(x, y + H + 1, z, yaw), 0xf0f0f0);
  const hub = new THREE.Group(); hub.position.set(x + Math.sin(yaw) * 3.8, y + H + 1, z + Math.cos(yaw) * 3.8); hub.rotation.y = yaw; ch.group.add(hub);
  const bm = sm('tblade', () => new THREE.MeshStandardMaterial({ color: 0xf8f8f8, roughness: 0.4 }));
  const nose = new THREE.Mesh(new THREE.SphereGeometry(1.2, 12, 8), bm); hub.add(nose);
  const rot = new THREE.Group(); hub.add(rot);
  for (let k = 0; k < 3; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(1.6, 26, 0.3), bm); b.geometry.translate(0, 13.5, 0); b.scale.set(1, 1, 1); b.rotation.z = k * Math.PI * 2 / 3; b.castShadow = true; rot.add(b); }
  const sp = 0.6 + r() * 0.4;
  ch.anims.push({ update(dt, t) { rot.rotation.z = -t * sp; } });
  ctx.ch.beacons.push({ x, y: y + H + 2.5, z });
}
export function tent(ctx, x, z, rot, r) {
  const y = heightAt(x, z);
  ctx.bs.add('fabric', gableRoof(2.2, 3.2, 1.6, 0), mat(x, y, z, rot + Math.PI / 2), pick(r, [0xe04020, 0x2060c0, 0x30a050, 0xf0b020, 0x8040a0]));
  addCollider({ k: 'obb', x, z, hx: 1.1, hz: 1.6, a: rot, y0: y, y1: y + 1.6 }, ctx.ch.key);
}
export function caravan(ctx, x, z) {
  const y = heightAt(x, z); const f = frame(x, y, z, 0.0);
  lbox(ctx, f, 'paint', 0, 1.6, 0, 2.4, 2.4, 6.5, 0xf4f0e8, { col: true });
  lbox(ctx, f, 'paint', 0, 1.2, 0, 2.42, 0.3, 6.52, 0x2a8ac0);
  for (const e of [-1.6, 1.6]) ctx.bs.add('rough', new THREE.CylinderGeometry(0.4, 0.4, 0.3, 12).rotateZ(Math.PI / 2), mat(x + 1.25, y + 0.4, z + e), 0x1a1a1a);
  lbox(ctx, f, 'glass', 1.22, 2.0, 0, 0.04, 0.8, 3, 0xffffff);
}
export function ruins(ctx, sx, sz) {
  const { ch } = ctx; const r = mulberry32(17);
  const top = heightAt(sx, sz);
  const f = frame(sx, top, sz, 0);
  lbox(ctx, f, 'stone', 0, 0.3, 0, 40, 0.6, 30, 0xd8c8a8, { col: true });
  for (let i = 0; i < 8; i++) for (const zz of [-12, 12]) {
    const x = -17.5 + i * 5; const broken = r() < 0.35; const h = broken ? 2 + r() * 4 : 9;
    ctx.bs.add('stone', new THREE.CylinderGeometry(0.75, 0.85, h, 14), mat(sx + x, top + 0.6 + h / 2, sz + zz), 0xe0d4b8);
    ctx.bs.add('stone', boxUV(2.0, 0.5, 2.0), mat(sx + x, top + 0.85, sz + zz), 0xd8c8a8);
    if (!broken) ctx.bs.add('stone', boxUV(2.0, 0.7, 2.0), mat(sx + x, top + 0.6 + h + 0.35, sz + zz), 0xd8c8a8);
    else ctx.bs.add('stone', new THREE.CylinderGeometry(0.75, 0.75, 2.2, 14).rotateZ(Math.PI / 2), mat(sx + x + 2, top + 1.3, sz + zz + (r() - 0.5) * 3, r() * 3), 0xe0d4b8);
    addCollider({ k: 'cyl', x: sx + x, z: sz + zz, r: 0.9, y0: top, y1: top + 0.6 + h }, ch.key);
  }
  lbox(ctx, f, 'stone', 0, 10.2, -12, 40, 1.2, 2.4, 0xd8c8a8);
  // grand gate with lamassu-like blocks
  for (const e of [-4, 4]) lbox(ctx, f, 'stone', e, 4, 18, 3, 8, 4, 0xcbb894, { col: true });
  lbox(ctx, f, 'stone', 0, 8.6, 18, 11, 1.2, 4, 0xcbb894);
  for (let k = 0; k < 14; k++) ctx.bs.add('stone', boxUV(1 + r() * 2, 0.6 + r(), 1 + r() * 2), mat(sx + (r() - 0.5) * 60, heightAt(sx, sz) + 0.4, sz + (r() - 0.5) * 50, r() * 3, 1, 1, 1, (r() - 0.5) * 0.4), 0xd0c0a0);
  sign(ctx, sx + 8, top + 2, sz + 24, 0, 'شهر باستانی', '#6a4a20', 2.8);
}
export function ramp(ctx, x, z, rot, H, L = 10) {
  const { ch } = ctx; if (!inChunk(ch, x, z)) return; const y = heightAt(x, z); const W = 6;
  const s = new THREE.Shape(); s.moveTo(-L / 2, 0); s.lineTo(L / 2, 0); s.lineTo(L / 2, H); s.lineTo(-L / 2, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: W, bevelEnabled: false }); g.translate(0, 0, -W / 2); g.rotateY(-Math.PI / 2);
  ctx.bs.add('paint', g, mat(x, y, z, rot), 0xf0a020);
  const c = Math.cos(rot), sn = Math.sin(rot);
  addCollider({ k: 'obb', x, z, hx: W / 2, hz: L / 2, a: rot, y0: y - 1, y1: y + H, walk: true, ramp: (px, pz) => { const lz = (px - x) * sn + (pz - z) * c; return y + clamp((lz + L / 2) / L, 0, 1) * H; } }, ch.key);
  for (let k = 0; k < 3; k++) ctx.bs.add('marking', new THREE.PlaneGeometry(W * 0.9, 0.4).rotateX(-Math.PI / 2), mat(x + sn * (-L / 4 + k * L / 4), y + H * (0.25 + k * 0.25) + 0.05, z + c * (-L / 4 + k * L / 4), rot, 1, 1, 1, -Math.atan2(H, L)), 0x202020);
}
export function loopRing(ctx, x, z) {
  const y = heightAt(x, z);
  ctx.bs.add('emissive', new THREE.TorusGeometry(8, 0.5, 8, 40), mat(x, y + 12, z, Math.PI / 2), 0xff6020);
  ctx.bs.add('metal', new THREE.CylinderGeometry(0.4, 0.5, 4.5, 8), mat(x, y + 2.25, z), 0x555555);
}
export function lilyPad(ctx, x, z, r) {
  if (!inChunk(ctx.ch, x, z)) return;
  ctx.bsIn.add('paint', new THREE.CircleGeometry(0.4 + r() * 0.3, 10, 0.3, 5.8).rotateX(-Math.PI / 2), mat(x, 0.04, z, r() * 6), 0x3a7a2a);
  if (r() < 0.3) ctx.bsIn.add('paint', new THREE.SphereGeometry(0.08, 6, 4), mat(x, 0.1, z), 0xffa0c8);
}
export function boardwalk(ctx, b, r) {
  const { ch } = ctx;
  for (let k = 0; k < 2; k++) {
    const horiz = r() < 0.5; const c = horiz ? range(r, b.z0 + 10, b.z1 - 10) : range(r, b.x0 + 10, b.x1 - 10);
    const a0 = horiz ? b.x0 : b.z0, a1 = horiz ? b.x1 : b.z1;
    for (let s = a0; s < a1; s += 2) {
      const x = horiz ? s + 1 : c, z = horiz ? c : s + 1; const dy = Math.max(heightAt(x, z), 0.35) + 0.35;
      ctx.bs.add('wood', boxUV(horiz ? 2 : 2.2, 0.1, horiz ? 2.2 : 2), mat(x, dy, z), 0xffffff);
      if (Math.floor(s) % 4 === 0) for (const e of [-1, 1]) ctx.bs.add('wood', new THREE.CylinderGeometry(0.08, 0.08, 1.5, 5), mat(x + (horiz ? 0 : e), dy - 0.6, z + (horiz ? e : 0)), 0x5a4030);
      addCollider({ k: 'box', x0: x - (horiz ? 1 : 1.1), x1: x + (horiz ? 1 : 1.1), z0: z - (horiz ? 1.1 : 1), z1: z + (horiz ? 1.1 : 1), y0: dy - 0.4, y1: dy + 0.05, walk: true, noCam: true }, ch.key);
    }
  }
}

// ---------------- misc ----------------
const blinkMat = new THREE.MeshBasicMaterial({ color: 0xff2010 });
G.blinkMat = blinkMat;
export function beacons(ctx, list) { for (const b of list) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), blinkMat); m.position.set(b.x, b.y, b.z); ctx.ch.group.add(m); } }
const glowMat = new THREE.PointsMaterial({ size: 3.2, map: radialGlowTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffcf8a, opacity: 0, sizeAttenuation: true });
const poolMat = new THREE.MeshBasicMaterial({ color: 0xffb060, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, map: radialGlowTex(), polygonOffset: true, polygonOffsetFactor: -6 });
G.glowMats = [glowMat, poolMat];
export function lightGlows(ctx, lights) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(lights.flatMap((l) => [l.x, l.y, l.z]), 3));
  const pts = new THREE.Points(g, glowMat); ctx.ch.group.add(pts);
  const b = new Batch();
  for (const l of lights) { const q = new THREE.PlaneGeometry(9, 9); q.rotateX(-Math.PI / 2); b.add(q, new THREE.Matrix4().makeTranslation(l.x, heightAt(l.x, l.z) + 0.2, l.z)); }
  const pm = new THREE.Mesh(b.build(), poolMat); pm.renderOrder = 2; ctx.ch.group.add(pm);
}
export function tourStation(ctx, x, z, region) {
  const { ch } = ctx; const y = heightAt(x, z);
  sign(ctx, x - 5, y + 2.4, z - 5, 0, region === 'forest' ? 'تور جنگل 🦁' : 'تور کوهستان 🏔️', '#1a5a20', 3);
  const f = frame(x - 5, y, z - 8, 0);
  for (const [a, b] of [[-2, -1.5], [2, -1.5], [-2, 1.5], [2, 1.5]]) lbox(ctx, f, 'wood', a, 1.3, b, 0.15, 2.6, 0.15, 0xffffff);
  lbox(ctx, f, 'rough', 0, 2.7, 0, 4.8, 0.15, 3.8, 0x2a5a2a);
  bench(ctx.bs, x - 5, y, z - 8, 0, ch);
  ch.spawns.fixed.push({ kind: 'tour', x, y, z, region });
}
