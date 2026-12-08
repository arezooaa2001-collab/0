import { THREE, G, PI, clamp, faNum, seeded, rand } from './core.js';
import { M, flat, paint } from './materials.js';
import { Kit, carKit, kitWheel } from './kit.js';
import { GEO, worldUV } from './build.js';
import { bmat, buildTex } from './buildparts.js';
import { Audio } from './audio.js';
import { emit, FX } from './particles.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// =============================================================================================
// Everything a player can put into what they build: furniture, kitchens and baths, offices,
// workshop and factory machines, street things, playgrounds, lights and drivable vehicles.
// Each one is modelled in its own space: centred on x/z, standing on y = 0, its front (where a
// person uses it) towards +z; wall things have their back at -z. Moving parts are made per placed
// copy (live), the rest is drawn instanced.
// =============================================================================================

const CATS = [
  ['home', 'خانه'], ['cool', 'خفن و جادویی'], ['kitchen', 'آشپزخانه و حمام'], ['office', 'اداری'], ['industry', 'صنعتی'],
  ['outdoor', 'فضای باز'], ['fun', 'تفریح و ورزش'], ['light', 'نور و تزئین'], ['vehicle', 'وسیله نقلیه'],
];
export const OBJ_CATS = CATS;

// ------------------------------------------------------------------ helpers
const bx = (k, m, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => k.box(m, w, h, d, x, y + h / 2, z, rx, ry, rz);
const cy = (k, m, r, h, x, y, z, seg = 16) => k.cyl(m, r, h, x, y + h / 2, z, 0, 0, 0, seg);
const cyx = (k, m, r, h, x, y, z, seg = 16) => k.cyl(m, r, h, x, y, z, 0, 0, PI / 2, seg);   // lying along x, centred
const cyz = (k, m, r, h, x, y, z, seg = 16) => k.cyl(m, r, h, x, y, z, PI / 2, 0, 0, seg);   // lying along z, centred
const C = (hex, r = 0.6, m = 0) => flat(hex, r, m);
const Pn = (hex, r = 0.5, m = 0.3) => paint(hex, r, m);
let X = null;   // shared materials, made on first use (after the game's own materials exist)
export function objMats() { return mats(); }
function mats() {
  if (X) return X;
  const T = buildTex();
  const own = (m) => m;
  const tvOn = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: screenTex('tv'), roughness: 0.25 });
  const pcOn = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: screenTex('pc'), roughness: 0.25 });
  const gameOn = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: screenTex('game'), roughness: 0.25 });
  const atmOn = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: screenTex('atm'), roughness: 0.25 });
  X = {
    wood: bmat('wood'), woodD: bmat('woodD'), oak: bmat('parquet'), walnut: bmat('parquetD'), marble: bmat('marble'), marbleB: bmat('marbleB'),
    tile: bmat('tile'), concrete: bmat('concrete'), brick: bmat('brick'),
    fabric: M.fabric, chrome: M.chrome, steel: M.steel, dark: M.darkSteel, black: M.black, white: M.white, rubber: M.rubberBlack,
    glass: M.glass, glassC: bmat('glass'), leaf: M.leaf, leaf2: M.leaf2, bark: M.bark, lamp: M.lamp, water: M.water, plate: M.plate,
    hazard: M.hazard, cardboard: M.cardboard, solar: M.solar, sheet: M.sheetGrey, rug: own(new THREE.MeshStandardMaterial({ map: T.rug, roughness: 1 })),
    seatBlue: new THREE.MeshStandardMaterial({ map: null, normalMap: M.fabric.normalMap, color: 0x3a5f8f, roughness: 0.95 }),
    sofa: new THREE.MeshStandardMaterial({ normalMap: M.fabric.normalMap, color: 0x8a6a4c, roughness: 0.95 }),
    sofaG: new THREE.MeshStandardMaterial({ normalMap: M.fabric.normalMap, color: 0x4f6b5a, roughness: 0.95 }),
    bedding: new THREE.MeshStandardMaterial({ normalMap: M.fabric.normalMap, color: 0xf2efe8, roughness: 0.95 }),
    blanket: new THREE.MeshStandardMaterial({ normalMap: M.fabric.normalMap, color: 0x2f5f8f, roughness: 0.95 }),
    curtain: new THREE.MeshStandardMaterial({ normalMap: M.fabric.normalMap, color: 0x9a2f3a, roughness: 0.95, side: THREE.DoubleSide }),
    tvOn, pcOn, gameOn, atmOn,
    off: new THREE.MeshStandardMaterial({ color: 0x0c0e12, roughness: 0.15, metalness: 0.4 }),
    mirror: new THREE.MeshStandardMaterial({ color: 0xdfe8ee, roughness: 0.02, metalness: 1 }),
    paint1: new THREE.MeshStandardMaterial({ map: paintingTex(1), roughness: 0.8 }),
    paint2: new THREE.MeshStandardMaterial({ map: paintingTex(2), roughness: 0.8 }),
    neonSign: neonSignMat(),
    flag: new THREE.MeshStandardMaterial({ map: flagTex(), roughness: 0.85, side: THREE.DoubleSide }),
    flame: new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }),
    flameB: new THREE.MeshBasicMaterial({ color: 0x4a8cff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
    ember: new THREE.MeshStandardMaterial({ color: 0x401008, emissive: 0xff5010, emissiveIntensity: 1.4, roughness: 0.9 }),
    redOn: new THREE.MeshStandardMaterial({ color: 0xff2a20, emissive: 0xff2010, emissiveIntensity: 2.2 }),
    yelOn: new THREE.MeshStandardMaterial({ color: 0xffc020, emissive: 0xffa010, emissiveIntensity: 2.2 }),
    grnOn: new THREE.MeshStandardMaterial({ color: 0x30ff70, emissive: 0x10ff50, emissiveIntensity: 2.2 }),
    lensOff: new THREE.MeshStandardMaterial({ color: 0x1a1c1e, roughness: 0.2, metalness: 0.3 }),
    fishO: C(0xff8a20, 0.4), fishB: C(0x2a9fe0, 0.4), fishY: C(0xffd21a, 0.4),
    aqWater: new THREE.MeshStandardMaterial({ color: 0x5fb8e0, roughness: 0.05, transparent: true, opacity: 0.35, depthWrite: false }),
  };
  return X;
}

// ------------------------------------------------------------------ canvas textures
const screens = {};
function screenTex(kind) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 80;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  screens[kind] = { c, x: c.getContext('2d'), t, last: -1 };
  drawScreen(kind, 0);
  return t;
}
function drawScreen(kind, time) {
  const S = screens[kind]; if (!S) return;
  const x = S.x, W = 128, H = 80;
  if (kind === 'tv') {
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#5fb6ff'); g.addColorStop(1, '#cfeaff'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.fillStyle = '#ffd84a'; x.beginPath(); x.arc(20 + (time * 6) % 110, 20, 9, 0, 7); x.fill();
    x.fillStyle = '#ffffff'; for (let i = 0; i < 3; i++) { const cx = ((time * (8 + i * 3) + i * 50) % 170) - 20; x.beginPath(); x.ellipse(cx, 14 + i * 7, 13, 5, 0, 0, 7); x.fill(); }
    x.fillStyle = '#4f9a3c'; x.beginPath(); x.moveTo(0, H); for (let i = 0; i <= 16; i++) x.lineTo(i * 8, 52 + Math.sin(i * 0.8 + time * 0.9) * 6); x.lineTo(W, H); x.fill();
    x.fillStyle = '#d2322a'; const cx = 30 + Math.sin(time * 1.2) * 30; x.fillRect(cx, 58, 22, 8); x.fillStyle = '#222'; x.beginPath(); x.arc(cx + 5, 67, 3, 0, 7); x.arc(cx + 17, 67, 3, 0, 7); x.fill();
    x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(0, H - 11, W, 11); x.fillStyle = '#fff'; x.font = 'bold 8px Tahoma,sans-serif'; x.textAlign = 'right'; x.fillText('اخبار صنعت شهر  •  هوا آفتابی', W - 4 - ((time * 20) % 60), H - 3);
  } else if (kind === 'pc') {
    x.fillStyle = '#10243a'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#1d3d60'; x.fillRect(0, 0, W, 9); x.fillStyle = '#9fd0ff'; x.font = '7px monospace'; x.fillText('SANAT-SHAHR  ERP', 4, 7);
    for (let i = 0; i < 7; i++) { x.fillStyle = i % 2 ? '#6fe09a' : '#9fd0ff'; x.fillRect(6, 14 + i * 8, 20 + ((i * 37 + Math.floor(time * 3)) % 50), 3); }
    x.strokeStyle = '#ffc21a'; x.lineWidth = 1.5; x.beginPath();
    for (let i = 0; i < 20; i++) x.lineTo(80 + i * 2.2, 60 - (Math.sin(i * 0.7 + time) * 10 + i));
    x.stroke(); x.strokeStyle = '#3f6f9e'; x.strokeRect(78, 18, 46, 46);
    if (Math.floor(time * 2) % 2) { x.fillStyle = '#fff'; x.fillRect(6, 72, 4, 6); }
  } else if (kind === 'game') {
    x.fillStyle = '#120a2a'; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 20; i++) { x.fillStyle = '#ffffff'; x.fillRect((i * 53 + time * 30) % W, (i * 31) % H, 1, 1); }
    const px = 64 + Math.sin(time * 2) * 40; x.fillStyle = '#30ff90'; x.beginPath(); x.moveTo(px, 62); x.lineTo(px - 7, 72); x.lineTo(px + 7, 72); x.fill();
    for (let i = 0; i < 6; i++) { x.fillStyle = ['#ff4060', '#ffc21a', '#4fa0ff'][i % 3]; x.fillRect(12 + i * 18 + Math.sin(time + i) * 4, 12 + ((time * 10) % 20), 10, 7); }
    x.fillStyle = '#ffd84a'; x.fillRect(px - 0.5, 56 - ((time * 90) % 50), 1, 5);
    x.fillStyle = '#fff'; x.font = 'bold 8px monospace'; x.fillText('SCORE ' + (1000 + Math.floor(time * 37) % 9000), 4, 8);
  } else if (kind === 'atm') {
    x.fillStyle = '#0d4a7a'; x.fillRect(0, 0, W, H); x.fillStyle = '#fff'; x.font = 'bold 11px Tahoma,sans-serif'; x.textAlign = 'center';
    x.fillText('بانک صنعت شهر', 64, 22); x.font = '9px Tahoma,sans-serif'; x.fillText('کارت خود را وارد کنید', 64, 44);
    x.fillStyle = Math.floor(time * 2) % 2 ? '#ffc21a' : '#ffe27a'; x.fillRect(44, 56, 40, 4);
  }
  S.t.needsUpdate = true;
}
// screens animate at a few frames a second while one is on
export function animateScreens(t) {
  for (const k in screens) { const S = screens[k]; if (!S.used) continue; S.used = false; const f = Math.floor(t * 8); if (f === S.last) continue; S.last = f; drawScreen(k, t); }
}
function paintingTex(v) {
  const c = document.createElement('canvas'); c.width = 192; c.height = 128; const x = c.getContext('2d');
  if (v === 1) {
    const g = x.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, '#f6b26b'); g.addColorStop(0.55, '#fbe3b0'); g.addColorStop(1, '#8fb26a'); x.fillStyle = g; x.fillRect(0, 0, 192, 128);
    x.fillStyle = '#ffef9a'; x.beginPath(); x.arc(130, 50, 16, 0, 7); x.fill();
    x.fillStyle = '#7d6a8f'; x.beginPath(); x.moveTo(0, 84); x.lineTo(40, 40); x.lineTo(80, 76); x.lineTo(110, 52); x.lineTo(150, 82); x.lineTo(192, 60); x.lineTo(192, 128); x.lineTo(0, 128); x.fill();
    x.fillStyle = '#e8eef4'; x.beginPath(); x.moveTo(30, 50); x.lineTo(40, 40); x.lineTo(50, 50); x.lineTo(44, 48); x.lineTo(40, 52); x.fill();
    x.fillStyle = '#4f7f3a'; x.fillRect(0, 100, 192, 28);
    for (let i = 0; i < 9; i++) { x.fillStyle = '#2f5f2a'; x.beginPath(); x.moveTo(10 + i * 21, 108); x.lineTo(16 + i * 21, 84 + (i % 3) * 4); x.lineTo(22 + i * 21, 108); x.fill(); }
    x.strokeStyle = 'rgba(255,255,255,.5)'; x.lineWidth = 2; x.beginPath(); x.moveTo(60, 128); x.quadraticCurveTo(90, 108, 120, 112); x.stroke();
  } else {
    x.fillStyle = '#1b2a4a'; x.fillRect(0, 0, 192, 128);
    x.strokeStyle = '#e8c98a'; x.lineWidth = 4; x.strokeRect(8, 8, 176, 112);
    const r = seeded(11);
    for (let i = 0; i < 14; i++) { const fx = 30 + r() * 132, fy = 26 + r() * 76, s = 6 + r() * 9; x.fillStyle = ['#e83a5a', '#ffd43a', '#f29cc0', '#ffffff'][i % 4]; for (let a = 0; a < 5; a++) { x.beginPath(); x.ellipse(fx + Math.cos(a * 1.257) * s * 0.6, fy + Math.sin(a * 1.257) * s * 0.6, s * 0.5, s * 0.3, a * 1.257, 0, 7); x.fill(); } x.fillStyle = '#ffd43a'; x.beginPath(); x.arc(fx, fy, s * 0.25, 0, 7); x.fill(); }
    x.strokeStyle = '#3f9a4e'; x.lineWidth = 2; for (let i = 0; i < 10; i++) { x.beginPath(); x.moveTo(20 + i * 16, 118); x.quadraticCurveTo(30 + i * 16, 90, 24 + i * 16, 70); x.stroke(); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function neonSignMat() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, 256, 64);
  x.font = 'bold 34px Tahoma,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.shadowColor = '#ff3fa0'; x.shadowBlur = 14; x.fillStyle = '#ff8ad0'; x.fillText('صنعت شهر', 128, 34); x.shadowBlur = 4; x.fillStyle = '#fff0fa'; x.fillText('صنعت شهر', 128, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 1.3, roughness: 0.3, transparent: true, opacity: 1 });
}
function flagTex() {
  const c = document.createElement('canvas'); c.width = 192; c.height = 128; const x = c.getContext('2d');
  x.fillStyle = '#f08a24'; x.fillRect(0, 0, 192, 128); x.fillStyle = '#1b2a4a'; x.fillRect(0, 0, 192, 20); x.fillRect(0, 108, 192, 20);
  // a gear
  x.fillStyle = '#fff'; x.save(); x.translate(96, 64);
  for (let i = 0; i < 10; i++) { x.rotate(PI / 5); x.fillRect(-6, -34, 12, 12); }
  x.beginPath(); x.arc(0, 0, 26, 0, 7); x.fill(); x.fillStyle = '#f08a24'; x.beginPath(); x.arc(0, 0, 11, 0, 7); x.fill(); x.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ------------------------------------------------------------------ catalog
const DEFS = {};
const LIST = [];
// O(id, name, category, price, [w, h, d], build(kit, X), options)
//   col: [[x, z, hx, hz, y0, y1]...] boxes (default: the whole size), false for none
//   cyl: [[x, z, r, y0, y1]...]
//   mount: 'floor' | 'wall' | 'ceil';  seats: [[x, seatTop, z]] sitting facing +z
//   use: (inst) -> {label, go} | null;  live(group, inst, X) -> update(dt, t, near)
function O(id, name, cat, price, size, build, o = {}) { const d = { id, name, cat, price, size, build, kind: 'obj', ...o }; DEFS[id] = d; LIST.push(d); }

// common uses -------------------------------------------------------
const ui = () => G.ui;
function energy(v, why) {
  G.save.energy = clamp((G.save.energy ?? 100) + v, 0, 100); ui().energy && ui().energy(G.save.energy, true);
  if (why) ui().toast(why + '  (+' + faNum(v) + ' انرژی)', 'good', null, 3000);
}
function pay(n) {
  if (G.save.money < n) { Audio.play('deny'); ui().toast('پولت کافی نیست! (' + faNum(n) + ' سکه لازم است)', '', null, 2400); return false; }
  ui().addMoney(-n); Audio.play('buy'); return true;
}
// a timed action at the thing, then fn
function doAt(I, p, dur, anim, fn, h = 1) {
  const c = I.center();
  p.startWork({ pos: new THREE.Vector3(c.x, p.pos.y, c.z), look: new THREE.Vector3(c.x, I.y + h, c.z), onDone: () => fn() }, dur, anim);
}
const useEnergy = (label, anim, dur, v, msg, cost = 0, fx) => (I) => ({
  label: label + (cost ? ' (' + faNum(cost) + ' سکه)' : '') + ' (+' + faNum(v) + ' انرژی)',
  go: (p) => { if (cost && G.save.money < cost) return pay(cost); fx && fx(I, true); doAt(I, p, dur, anim, () => { if (cost && !pay(cost)) return; fx && fx(I, false); energy(v, msg); }); },
});
const useWork = (label, anim, dur, coins) => (I) => ({
  label: label + ' (+' + faNum(coins) + ' سکه)',
  go: (p) => { I.st.on = true; doAt(I, p, dur, anim, () => { I.st.on = false; ui().addMoney(coins, p.pos); Audio.play('coin'); const c = I.center(); emit.coin(c.x, I.y + 1.2, c.z); G.save.stats.buildWork = (G.save.stats.buildWork || 0) + 1; }); },
});
const useToggle = (on, off, snd = 'click') => (I) => ({ label: I.st.on ? off : on, go: () => { I.st.on = !I.st.on; Audio.play(snd); } });
const useSleep = () => () => ({
  label: 'خوابیدن (انرژی کامل)', go: () => {
    G.game.fade(true, () => {
      if (G.save.settings.daynight) G.save.hours = 7;
      G.save.energy = 100; ui().energy && ui().energy(100, true);
      G.save.stats.sleeps = (G.save.stats.sleeps || 0) + 1;
      G.game.fade(false); ui().toast('صبح بخیر! خوب خوابیدی و انرژی‌ات کامل شد.', 'good', 'خانه', 3600);
    });
  },
});

// live helpers ------------------------------------------------------
// a cached merged mesh made from a little kit, for moving parts shared by every copy
const liveCache = new Map();
let curDef = '';
function liveParts(key, fn) {
  if (!liveCache.has(key)) { const k = new Kit(); fn(k, mats()); liveCache.set(key, mergeKit(k)); }
  return liveCache.get(key);
}
function liveGroup(key, fn) {
  const g = new THREE.Group();
  for (const p of liveParts(key, fn)) { const m = new THREE.Mesh(p.geo, p.mat); m.castShadow = true; m.receiveShadow = true; g.add(m); }
  return g;
}
export function mergeKit(k) {
  const by = new Map();
  for (const p of k.parts) {
    if (!p.mat || !p.geo) { console.warn('build: a part without material in', curDef); continue; }
    let g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
    g.applyMatrix4(p.m);
    for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal' && a !== 'uv') g.deleteAttribute(a);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (p.mat.userData.tile) worldUV(g, p.mat.userData.tile);
    (by.get(p.mat) || by.set(p.mat, []).get(p.mat)).push(g);
  }
  const out = [];
  for (const [mat, list] of by) { const g = mergeGeometries(list, false); for (const q of list) q.dispose(); g.userData.shared = true; g.computeBoundingSphere(); out.push({ geo: g, mat }); }
  return out;
}
// a flickering flame made of a few additive cones
function flames(g, X, pts, s = 1, blue = false) {
  const fl = [];
  for (const [x, y, z] of pts) {
    const m = new THREE.Mesh(GEO.cyl(8), blue ? X.flameB : X.flame); m.userData.base = [x, y, z]; m.scale.set(0.05 * s, 0.12 * s, 0.05 * s); m.position.set(x, y, z); g.add(m); fl.push(m);
  }
  return (t, on) => { for (let i = 0; i < fl.length; i++) { const m = fl[i]; m.visible = on; if (!on) continue; const f = 0.75 + 0.25 * Math.sin(t * 17 + i * 2.3) * Math.sin(t * 7.1 + i); m.scale.set(0.05 * s * (1.1 - f * 0.3), 0.16 * s * f, 0.05 * s * (1.1 - f * 0.3)); m.position.y = m.userData.base[1] + m.scale.y * 0.5; } };
}
function glow(g, x, y, z, s, color = 0xffd9a0) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: M.glowSprite.map, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
  sp.position.set(x, y, z); sp.scale.setScalar(s); sp.userData.ownMat = true; g.add(sp);
  return (k) => { sp.material.opacity = k; sp.visible = k > 0.01; };
}
function screen(g, X, kind, w, h, x, y, z, ry = 0, rx = 0) {
  const m = new THREE.Mesh(GEO.plane, X.off); m.scale.set(w, h, 1); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); g.add(m);
  const on = X[kind + 'On'];
  return (o) => { m.material = o ? on : X.off; if (o) screens[kind === 'tv' ? 'tv' : kind === 'pc' ? 'pc' : kind === 'game' ? 'game' : 'atm'].used = true; };
}

// ================================================================== HOME
O('chair', 'صندلی چوبی', 'home', 15, [0.5, 0.95, 0.5], (k, X) => {
  bx(k, X.wood, 0.46, 0.05, 0.46, 0, 0.42, 0);
  for (const [x, z] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) bx(k, X.wood, 0.04, 0.42, 0.04, x, 0, z);
  for (const x of [-0.2, 0.2]) bx(k, X.wood, 0.04, 0.5, 0.04, x, 0.45, -0.2);
  bx(k, X.wood, 0.44, 0.1, 0.03, 0, 0.82, -0.21); bx(k, X.wood, 0.44, 0.05, 0.03, 0, 0.64, -0.21);
  bx(k, X.sofa, 0.4, 0.03, 0.4, 0, 0.47, 0.01);
}, { seats: [[0, 0.49, 0.02]], col: [[0, 0, 0.23, 0.23, 0, 0.5]] });
O('armchair', 'مبل تک‌نفره', 'home', 60, [0.9, 0.9, 0.85], (k, X) => {
  bx(k, X.woodD, 0.8, 0.12, 0.74, 0, 0.06, 0.02); bx(k, X.sofa, 0.62, 0.18, 0.62, 0, 0.2, 0.06);
  bx(k, X.sofa, 0.84, 0.55, 0.18, 0, 0.2, -0.33, -0.12, 0, 0); for (const x of [-0.37, 0.37]) bx(k, X.sofa, 0.14, 0.38, 0.74, x, 0.2, 0.02);
  for (const [x, z] of [[-0.36, -0.32], [0.36, -0.32], [-0.36, 0.34], [0.36, 0.34]]) cy(k, X.woodD, 0.025, 0.08, x, 0, z, 8);
  bx(k, X.sofaG, 0.34, 0.3, 0.1, 0.15, 0.4, -0.18, -0.3, 0.2, 0);
}, { seats: [[0, 0.4, 0.08]], col: [[0, 0, 0.45, 0.42, 0, 0.42]] });
O('sofa', 'مبل سه‌نفره', 'home', 150, [2.1, 0.9, 0.9], (k, X) => {
  bx(k, X.woodD, 2.0, 0.12, 0.8, 0, 0.06, 0); for (let i = -1; i <= 1; i++) bx(k, X.sofa, 0.6, 0.2, 0.64, i * 0.62, 0.2, 0.06);
  bx(k, X.sofa, 2.06, 0.55, 0.2, 0, 0.2, -0.35, -0.1, 0, 0); for (const x of [-0.96, 0.96]) bx(k, X.sofa, 0.16, 0.4, 0.8, x, 0.18, 0);
  for (let i = -1; i <= 1; i++) bx(k, X.sofa, 0.58, 0.42, 0.12, i * 0.62, 0.38, -0.22, -0.2, 0, 0);
  bx(k, X.sofaG, 0.34, 0.3, 0.1, -0.72, 0.42, -0.12, -0.3, 0.3, 0); bx(k, X.sofaG, 0.34, 0.3, 0.1, 0.72, 0.42, -0.12, -0.3, -0.3, 0);
  for (const [x, z] of [[-0.94, -0.34], [0.94, -0.34], [-0.94, 0.34], [0.94, 0.34]]) cy(k, X.woodD, 0.025, 0.08, x, 0, z, 8);
}, { seats: [[-0.62, 0.4, 0.08], [0, 0.4, 0.08], [0.62, 0.4, 0.08]], col: [[0, 0, 1.03, 0.43, 0, 0.42], [0, -0.35, 1.03, 0.1, 0, 0.85]] });
O('table', 'میز ناهارخوری', 'home', 70, [1.6, 0.76, 0.9], (k, X) => {
  bx(k, X.oak, 1.6, 0.05, 0.9, 0, 0.71, 0); bx(k, X.woodD, 1.44, 0.08, 0.74, 0, 0.63, 0);
  for (const [x, z] of [[-0.72, -0.37], [0.72, -0.37], [-0.72, 0.37], [0.72, 0.37]]) bx(k, X.woodD, 0.07, 0.71, 0.07, x, 0, z);
  bx(k, X.white, 0.5, 0.01, 0.9, 0, 0.76, 0); cy(k, X.glassC, 0.06, 0.18, 0, 0.77, 0, 12); cy(k, X.leaf2, 0.05, 0.08, 0, 0.94, 0, 8);
  for (const x of [-0.5, 0.5]) { cy(k, X.white, 0.11, 0.015, x, 0.76, 0.22, 20); cy(k, X.white, 0.11, 0.015, x, 0.76, -0.22, 20); }
});
O('coffeeTable', 'میز جلو مبلی', 'home', 35, [1.1, 0.45, 0.6], (k, X) => {
  bx(k, X.glassC, 1.1, 0.02, 0.6, 0, 0.42, 0); bx(k, X.walnut, 1.0, 0.03, 0.5, 0, 0.12, 0);
  for (const [x, z] of [[-0.5, -0.25], [0.5, -0.25], [-0.5, 0.25], [0.5, 0.25]]) bx(k, X.chrome, 0.03, 0.42, 0.03, x, 0, z);
  cy(k, X.white, 0.09, 0.02, -0.2, 0.44, 0, 16); bx(k, C(0xc8322e), 0.22, 0.04, 0.3, 0.25, 0.15, 0.02);
});
function bedBuild(w) {
  return (k, X) => {
    bx(k, X.walnut, w, 0.3, 2.05, 0, 0, 0); bx(k, X.walnut, w + 0.06, 1.0, 0.08, 0, 0, -1.02); bx(k, X.walnut, w + 0.06, 0.5, 0.06, 0, 0, 1.0);
    bx(k, X.bedding, w - 0.08, 0.22, 1.95, 0, 0.3, 0); bx(k, X.blanket, w - 0.02, 0.08, 1.3, 0, 0.47, 0.3);
    bx(k, X.blanket, w - 0.02, 0.24, 0.04, 0, 0.27, 0.95);
    const n = w > 1.2 ? 2 : 1; for (let i = 0; i < n; i++) bx(k, X.white, n > 1 ? w / 2 - 0.16 : w - 0.3, 0.14, 0.4, n > 1 ? (i - 0.5) * (w / 2) : 0, 0.5, -0.72, 0.25, 0, 0);
  };
}
O('bed', 'تخت‌خواب دونفره', 'home', 180, [1.7, 1.0, 2.1], bedBuild(1.6), { use: useSleep(), col: [[0, 0, 0.85, 1.05, 0, 0.55], [0, -1.02, 0.85, 0.05, 0, 1]] });
O('bedSingle', 'تخت یک‌نفره', 'home', 110, [1.0, 1.0, 2.1], bedBuild(0.95), { use: useSleep(), col: [[0, 0, 0.5, 1.05, 0, 0.55], [0, -1.02, 0.5, 0.05, 0, 1]] });
O('wardrobe', 'کمد لباس', 'home', 120, [1.4, 2.1, 0.6], (k, X) => {
  bx(k, X.oak, 1.4, 2.05, 0.6, 0, 0.05, 0); bx(k, X.woodD, 1.36, 0.05, 0.56, 0, 0, 0);
  bx(k, X.walnut, 0.005, 1.9, 0.01, 0, 0.12, 0.3); for (const x of [-0.05, 0.05]) bx(k, X.chrome, 0.02, 0.3, 0.03, x, 1.0, 0.31);
  bx(k, X.mirror, 0.5, 1.5, 0.01, -0.36, 0.35, 0.305); bx(k, X.woodD, 1.42, 0.04, 0.62, 0, 2.1, 0);
});
O('bookshelf', 'کتابخانه', 'home', 90, [1.0, 2.0, 0.35], (k, X) => {
  bx(k, X.walnut, 0.04, 2.0, 0.35, -0.48, 0, 0); bx(k, X.walnut, 0.04, 2.0, 0.35, 0.48, 0, 0); bx(k, X.walnut, 1.0, 2.0, 0.02, 0, 0, -0.165);
  const r = seeded(7), cols = [0x8a2f2f, 0x2f4f8a, 0x3f7a4a, 0xc9a24a, 0x5a3f7a, 0xd8d2c4, 0x1f1f24, 0xb85a2f];
  for (let s = 0; s < 5; s++) {
    const y = s * 0.4; bx(k, X.walnut, 0.94, 0.03, 0.33, 0, y, 0);
    let x = -0.44; while (x < 0.4) { const w = 0.03 + r() * 0.04, h = 0.22 + r() * 0.1; if (r() < 0.12) { x += 0.06; continue; } bx(k, C(cols[Math.floor(r() * cols.length)], 0.8), w, h, 0.22, x + w / 2, y + 0.03, 0.02, 0, 0, r() < 0.08 ? 0.2 : 0); x += w + 0.004; }
  }
  bx(k, X.walnut, 1.0, 0.04, 0.35, 0, 1.96, 0);
});
O('tv', 'تلویزیون و میز', 'home', 160, [1.6, 1.35, 0.45], (k, X) => {
  bx(k, X.walnut, 1.6, 0.45, 0.45, 0, 0.05, 0); for (const x of [-0.75, 0.75]) bx(k, X.black, 0.05, 0.05, 0.4, x, 0, 0);
  bx(k, X.black, 0.76, 0.02, 0.4, -0.38, 0.26, 0.02); bx(k, X.glass, 0.7, 0.3, 0.01, -0.38, 0.1, 0.225);
  bx(k, X.dark, 0.3, 0.03, 0.2, 0, 0.5, -0.05); bx(k, X.dark, 0.06, 0.12, 0.04, 0, 0.53, -0.05);
  bx(k, X.black, 1.28, 0.74, 0.05, 0, 0.6, -0.05); bx(k, X.dark, 0.08, 0.06, 0.02, 0.56, 0.6, -0.022);
  bx(k, X.black, 0.12, 0.25, 0.12, -0.7, 0.5, 0); bx(k, X.black, 0.12, 0.25, 0.12, 0.7, 0.5, 0);
}, { use: useToggle('روشن کردن تلویزیون', 'خاموش کردن تلویزیون'), live: (g, I, X) => { const s = screen(g, X, 'tv', 1.22, 0.68, 0, 0.97, -0.022); return () => s(I.st.on); } });
O('rug', 'فرش ایرانی', 'home', 80, [2.0, 0.02, 3.0], (k, X) => { bx(k, X.rug, 2.0, 0.015, 3.0, 0, 0, 0); for (const z of [-1.5, 1.5]) for (let i = 0; i < 20; i++) bx(k, X.bedding, 0.012, 0.004, 0.06, -0.95 + i * 0.1, 0, z + Math.sign(z) * 0.03); }, { col: false, flat: true });
O('plantPot', 'گلدان بزرگ', 'home', 25, [0.5, 1.3, 0.5], (k, X) => {
  k.geo(potGeo(), C(0xb85a3a, 0.8), 0, 0, 0); cy(k, M.dirt, 0.19, 0.02, 0, 0.42, 0, 14);
  cy(k, X.bark, 0.025, 0.6, 0, 0.42, 0, 6); const r = seeded(2);
  for (let i = 0; i < 9; i++) { const a = i * 2.4, h = 0.75 + r() * 0.5; k.geo(leafGeo(), i % 2 ? X.leaf : X.leaf2, Math.cos(a) * 0.08, h, Math.sin(a) * 0.08, -0.6 - r() * 0.5, a, 0, 0.6 + r() * 0.3); }
}, { cyl: [[0, 0, 0.24, 0, 1.2]] });
O('dresser', 'دراور', 'home', 70, [1.0, 0.85, 0.5], (k, X) => {
  bx(k, X.oak, 1.0, 0.8, 0.5, 0, 0.05, 0); bx(k, X.walnut, 1.02, 0.03, 0.52, 0, 0.82, 0);
  for (let i = 0; i < 3; i++) { bx(k, X.walnut, 0.94, 0.22, 0.01, 0, 0.1 + i * 0.24, 0.25); bx(k, X.chrome, 0.16, 0.02, 0.03, 0, 0.2 + i * 0.24, 0.265); }
  for (const [x, z] of [[-0.45, -0.2], [0.45, -0.2], [-0.45, 0.2], [0.45, 0.2]]) bx(k, X.walnut, 0.05, 0.05, 0.05, x, 0, z);
  cy(k, X.white, 0.08, 0.18, 0.3, 0.85, 0, 12); bx(k, X.mirror, 0.5, 0.6, 0.02, -0.1, 0.85, -0.2, -0.1, 0, 0);
});
O('nightstand', 'پاتختی', 'home', 30, [0.45, 0.85, 0.4], (k, X) => {
  bx(k, X.oak, 0.45, 0.5, 0.4, 0, 0, 0); bx(k, X.walnut, 0.4, 0.18, 0.01, 0, 0.28, 0.2); bx(k, X.chrome, 0.1, 0.015, 0.02, 0, 0.37, 0.21);
  cy(k, X.chrome, 0.06, 0.02, 0, 0.5, 0, 14); cy(k, X.chrome, 0.01, 0.2, 0, 0.52, 0, 6); k.geo(shadeGeo(), C(0xf2e6c8, 0.9), 0, 0.68, 0, 0, 0, 0, 0.7);
}, { live: (g, I) => { const l = glow(g, 0, 0.72, 0, 0.8); return () => l(0.25 + G.night * 0.75); } });
O('fireplace', 'شومینه', 'home', 220, [1.6, 1.4, 0.6], (k, X) => {
  const st = bmat('stone'); bx(k, st, 1.6, 1.1, 0.6, 0, 0, 0); bx(k, X.marble, 1.76, 0.08, 0.7, 0, 1.1, 0.02);
  bx(k, X.black, 0.9, 0.6, 0.4, 0, 0.12, 0.12); bx(k, st, 1.76, 0.12, 0.7, 0, 0, 0.02);
  for (const x of [-0.2, 0.05, 0.25]) cyx(k, X.bark, 0.06, 0.5, x * 0.4, 0.2, 0.16 + x * 0.2, 8);
  bx(k, X.ember, 0.5, 0.04, 0.25, 0, 0.13, 0.18);
  cy(k, X.white, 0.06, 0.12, -0.6, 1.18, 0, 10); bx(k, X.paint1, 0.5, 0.33, 0.02, 0.4, 1.18, -0.2);
}, { use: (I) => ({ label: I.st.off ? 'روشن کردن آتش شومینه' : 'گرم شدن کنار آتش (+۸ انرژی)', go: (p) => { if (I.st.off) { I.st.off = false; Audio.play('hiss'); return; } doAt(I, p, 3, 'inspect', () => energy(8, 'کنار آتش گرم شدی.')); } }),
  live: (g, I, X) => { const f = flames(g, X, [[-0.18, 0.16, 0.18], [0, 0.16, 0.2], [0.18, 0.16, 0.16], [0.08, 0.16, 0.26], [-0.08, 0.16, 0.24]], 2.2); const l = glow(g, 0, 0.45, 0.4, 1.8, 0xff9040); return (dt, t, near) => { f(t, !I.st.off); l(I.st.off ? 0 : 0.5 + 0.15 * Math.sin(t * 9)); if (!I.st.off && near && Math.random() < dt * 2) { const c = I.world(0, 0.9, 0.05); emit.smoke(c.x, c.y, c.z, 0.3); } }; } });
O('samovar', 'سماور و استکان', 'home', 45, [0.5, 0.75, 0.5], (k, X) => {
  bx(k, X.walnut, 0.5, 0.3, 0.5, 0, 0, 0); cy(k, X.chrome, 0.12, 0.04, 0, 0.3, 0, 18);
  cy(k, X.chrome, 0.05, 0.08, 0, 0.34, 0, 12); k.geo(samovarGeo(), X.chrome, 0, 0.42, 0);
  cyz(k, X.chrome, 0.012, 0.12, 0, 0.5, 0.15, 8); bx(k, X.black, 0.04, 0.03, 0.02, 0, 0.47, 0.21);
  k.geo(teapotGeo(), C(0xf2f2ee, 0.25), 0, 0.73, 0, 0, 0, 0, 0.9);
  for (const [x, z] of [[0.16, 0.16], [-0.16, 0.16]]) { cy(k, X.glassC, 0.025, 0.07, x, 0.3, z, 10); cy(k, C(0x8a2f10, 0.2), 0.022, 0.05, x, 0.31, z, 10); cy(k, X.white, 0.045, 0.006, x, 0.3, z, 14); }
}, { use: useEnergy('نوشیدن چای', 'inspect', 2.5, 12, 'یک استکان چای داغ نوشیدی.'),
  live: (g, I) => (dt, t, near) => { if (near && Math.random() < dt * 1.5) { const c = I.world(0, 0.95, 0); emit.steam(c.x, c.y, c.z, 0.05); } } });
O('clock', 'ساعت دیواری', 'home', 30, [0.5, 0.5, 0.06], (k, X) => {
  k.geo(new THREE.TorusGeometry(0.22, 0.025, 8, 32), X.walnut, 0, 0.25, 0);
  cyz(k, X.white, 0.22, 0.03, 0, 0.25, -0.01, 32);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * PI * 2; bx(k, X.black, i % 3 ? 0.01 : 0.02, 0.035, 0.005, Math.sin(a) * 0.18, 0.25 + Math.cos(a) * 0.18 - 0.0175, 0.008, 0, 0, -a); }
}, { mount: 'wall', col: false, live: (g, I, X) => {
  const hand = (len, w, z) => { const p = new THREE.Group(); p.position.set(0, 0.25, z); const m = new THREE.Mesh(GEO.box, X.black); m.scale.set(w, len, 0.004); m.position.y = len * 0.4; p.add(m); g.add(p); return p; };
  const h = hand(0.11, 0.016, 0.012), mn = hand(0.16, 0.01, 0.016), sc = new THREE.Mesh(GEO.cyl(10), C(0xc8322e)); sc.scale.set(0.012, 0.01, 0.012); sc.rotation.x = PI / 2; sc.position.set(0, 0.25, 0.02); g.add(sc);
  return () => { const hr = G.save.hours || 0; h.rotation.z = -(hr / 12) * PI * 2; mn.rotation.z = -((hr % 1) * PI * 2); };
} });
O('painting', 'تابلو نقاشی منظره', 'home', 40, [0.9, 0.65, 0.05], (k, X) => { bx(k, X.woodD, 0.9, 0.65, 0.03, 0, 0, -0.01); bx(k, X.paint1, 0.8, 0.55, 0.01, 0, 0.05, 0.01); }, { mount: 'wall', col: false });
O('painting2', 'تابلو گل و مرغ', 'home', 40, [0.9, 0.65, 0.05], (k, X) => { bx(k, C(0xc9a24a, 0.3, 0.8), 0.9, 0.65, 0.03, 0, 0, -0.01); bx(k, X.paint2, 0.8, 0.55, 0.01, 0, 0.05, 0.01); }, { mount: 'wall', col: false });
O('mirror', 'آینه قدی', 'home', 45, [0.6, 1.6, 0.05], (k, X) => { bx(k, C(0xc9a24a, 0.3, 0.8), 0.6, 1.6, 0.03, 0, 0, -0.01); bx(k, X.mirror, 0.52, 1.52, 0.01, 0, 0.04, 0.01); }, { mount: 'wall', col: false });
O('curtain', 'پرده', 'home', 35, [1.4, 2.4, 0.12], (k, X) => {
  cyx(k, X.chrome, 0.015, 1.5, 0, 2.35, 0.02, 8); const g = curtainGeo(0.6, 2.25);
  k.geo(g, X.curtain, -0.42, 0.08, 0.02); k.geo(g, X.curtain, 0.42, 0.08, 0.02);
}, { mount: 'wall', col: false });
O('ceilingFan', 'پنکه سقفی', 'home', 60, [1.3, 0.5, 1.3], (k, X) => { cy(k, X.white, 0.08, 0.03, 0, 0.47, 0, 14); cy(k, X.white, 0.015, 0.25, 0, 0.22, 0, 8); }, { mount: 'ceil', col: false,
  use: useToggle('روشن کردن پنکه', 'خاموش کردن پنکه'),
  live: (g, I) => { const r = liveGroup('fanRotor', (k, X) => { cy(k, X.white, 0.1, 0.1, 0, -0.05, 0, 16); for (let i = 0; i < 4; i++) { const a = i * PI / 2; k.box(X.walnut, 0.55, 0.012, 0.13, Math.cos(a) * 0.36, 0, -Math.sin(a) * 0.36, 0, a, 0.08); } k.sph(X.lamp, 0.07, 0, -0.08, 0); }); r.position.y = 0.2; g.add(r); let w = 0; return (dt) => { w += ((I.st.on ? 9 : 0) - w) * Math.min(1, dt * 0.8); r.rotation.y += w * dt; }; } });
O('chandelier', 'لوستر', 'light', 140, [0.9, 0.8, 0.9], (k, X) => {
  const gold = C(0xd8b24a, 0.25, 1); cy(k, gold, 0.07, 0.03, 0, 0.77, 0, 12); cy(k, gold, 0.01, 0.35, 0, 0.42, 0, 6); k.sph(gold, 0.06, 0, 0.4, 0);
  for (let i = 0; i < 6; i++) { const a = i * PI / 3, x = Math.cos(a) * 0.34, z = Math.sin(a) * 0.34; k.rod(gold, 0, 0.4, 0, x, 0.3, z, 0.012); cy(k, gold, 0.04, 0.03, x, 0.3, z, 10); k.geo(candleGeo(), X.lamp, x, 0.33, z); for (let j = 0; j < 3; j++) k.sph(X.glassC, 0.018, x * (0.6 + j * 0.1), 0.25 - j * 0.04, z * (0.6 + j * 0.1)); }
  k.geo(new THREE.TorusGeometry(0.34, 0.01, 6, 36), gold, 0, 0.3, 0, PI / 2, 0, 0);
}, { mount: 'ceil', col: false, live: (g) => { const l = glow(g, 0, 0.35, 0, 2.6); return () => l(0.3 + G.night * 0.7); } });
O('ac', 'کولر گازی اسپلیت', 'home', 130, [1.0, 0.32, 0.25], (k, X) => {
  bx(k, X.white, 1.0, 0.3, 0.22, 0, 0.02, -0.01); bx(k, C(0xe8e8e4, 0.4), 0.96, 0.04, 0.02, 0, 0.04, 0.1);
  for (let i = 0; i < 12; i++) bx(k, C(0xd8d8d4), 0.01, 0.06, 0.005, -0.4 + i * 0.07, 0.25, 0.1);
  bx(k, X.black, 0.08, 0.02, 0.005, 0.4, 0.2, 0.1);
}, { mount: 'wall', col: false, use: useToggle('روشن کردن کولر', 'خاموش کردن کولر', 'beep'), live: (g, I, X) => {
  const f = new THREE.Mesh(GEO.box, X.white); f.scale.set(0.9, 0.06, 0.012); f.position.set(0, 0.05, 0.1); g.add(f);
  const led = new THREE.Mesh(GEO.box, X.grnOn); led.scale.set(0.015, 0.015, 0.005); led.position.set(0.32, 0.22, 0.1); g.add(led);
  return (dt) => { f.rotation.x += ((I.st.on ? 0.7 : 0) - f.rotation.x) * Math.min(1, dt * 2); led.visible = !!I.st.on; };
} });
O('radiator', 'شوفاژ', 'home', 40, [0.9, 0.6, 0.12], (k, X) => { for (let i = 0; i < 10; i++) bx(k, X.white, 0.07, 0.56, 0.09, -0.4 + i * 0.09, 0.04, 0); cyx(k, X.white, 0.02, 0.9, 0, 0.1, 0, 8); cyx(k, X.white, 0.02, 0.9, 0, 0.54, 0, 8); bx(k, X.chrome, 0.04, 0.04, 0.06, 0.47, 0.1, 0); }, { mount: 'wall', col: false });
O('piano', 'پیانو', 'home', 300, [1.5, 1.3, 0.65], (k, X) => {
  const lk = C(0x101014, 0.12, 0.2);
  bx(k, lk, 1.5, 1.25, 0.4, 0, 0, -0.12); bx(k, lk, 1.5, 0.08, 0.6, 0, 0.66, 0); bx(k, lk, 1.5, 0.04, 0.45, 0, 1.25, -0.1);
  bx(k, X.white, 1.32, 0.02, 0.15, 0, 0.74, 0.2); for (let i = 0; i < 36; i++) if (i % 7 !== 2 && i % 7 !== 6) bx(k, X.black, 0.016, 0.02, 0.09, -0.64 + i * 0.0367 + 0.018, 0.75, 0.17);
  for (let i = 0; i < 36; i++) bx(k, C(0xcfcfcb), 0.002, 0.021, 0.15, -0.66 + i * 0.0367, 0.74, 0.2);
  for (const x of [-0.7, 0.7]) bx(k, lk, 0.06, 0.66, 0.06, x, 0, 0.25); for (let i = 0; i < 2; i++) bx(k, C(0xc9a24a, 0.3, 1), 0.04, 0.02, 0.08, -0.05 + i * 0.1, 0.06, 0.1);
  bx(k, X.white, 0.3, 0.22, 0.01, 0, 0.86, 0.02, -0.25, 0, 0);
}, { use: (I) => ({ label: 'نواختن پیانو', go: (p) => { doAt(I, p, 4, 'type', () => { ui().toast('چه آهنگ قشنگی زدی!', 'good', null, 2400); Audio.play('complete'); }); } }) });
O('aquarium', 'آکواریوم', 'home', 120, [1.2, 1.3, 0.45], (k, X) => {
  bx(k, X.walnut, 1.2, 0.7, 0.45, 0, 0, 0); bx(k, X.black, 1.22, 0.04, 0.47, 0, 0.7, 0); bx(k, X.black, 1.22, 0.06, 0.47, 0, 1.24, 0);
  bx(k, X.aqWater, 1.16, 0.48, 0.41, 0, 0.74, 0); bx(k, X.glass, 1.18, 0.5, 0.43, 0, 0.74, 0); bx(k, C(0xd8c49a, 1), 1.14, 0.04, 0.39, 0, 0.74, 0);
  for (let i = 0; i < 6; i++) k.geo(leafGeo(), X.leaf2, -0.5 + i * 0.2, 0.78, -0.12 + (i % 2) * 0.1, 0, i, 0, 0.6);
  k.sph(bmat('stone'), 0.08, 0.3, 0.78, 0.05); k.sph(bmat('stone'), 0.05, -0.2, 0.78, 0.1);
}, { live: (g, I, X) => {
  const fish = []; for (let i = 0; i < 6; i++) { const f = new THREE.Mesh(fishGeo(), [X.fishO, X.fishB, X.fishY][i % 3]); f.scale.setScalar(0.7 + (i % 3) * 0.2); g.add(f); fish.push({ m: f, a: i * 1.3, sp: 0.4 + (i % 3) * 0.2, y: 0.85 + (i % 4) * 0.08, z: -0.1 + (i % 3) * 0.1 }); }
  return (dt, t, near) => { for (const f of fish) { const x = Math.sin(t * f.sp + f.a) * 0.45; f.m.position.set(x, f.y + Math.sin(t * 2 + f.a) * 0.02, f.z + Math.sin(t * 0.7 + f.a) * 0.06); f.m.rotation.y = Math.cos(t * f.sp + f.a) > 0 ? PI / 2 : -PI / 2; } if (near && Math.random() < dt * 3) { const c = I.world(0.4, 0.78, 0); emit.bubbles(c.x, c.y, c.z, 0.05); } };
} });

// ================================================================== KITCHEN & BATH
O('fridge', 'یخچال', 'kitchen', 160, [0.75, 1.85, 0.7], (k, X) => {
  const w = C(0xe8eaec, 0.25, 0.3); bx(k, w, 0.75, 1.8, 0.7, 0, 0.05, 0); bx(k, X.dark, 0.7, 0.05, 0.6, 0, 0, 0);
  bx(k, C(0xd8dadc, 0.3, 0.3), 0.73, 0.01, 0.02, 0, 1.18, 0.35); for (const y of [0.7, 1.4]) bx(k, X.chrome, 0.03, 0.32, 0.04, 0.3, y, 0.37);
  bx(k, X.black, 0.16, 0.2, 0.005, -0.2, 1.4, 0.353); bx(k, C(0xffc21a), 0.06, 0.08, 0.004, 0.05, 1.5, 0.355); bx(k, C(0x3f9a4e), 0.05, 0.05, 0.004, -0.1, 1.6, 0.355);
}, { use: useEnergy('خوردن خوراکی از یخچال', 'inspect', 2, 20, 'یک خوراکی خوشمزه خوردی.') });
O('stove', 'اجاق گاز', 'kitchen', 120, [0.6, 0.95, 0.6], (k, X) => {
  const w = C(0xeceef0, 0.25, 0.3); bx(k, w, 0.6, 0.85, 0.6, 0, 0, 0); bx(k, X.black, 0.6, 0.02, 0.6, 0, 0.85, 0);
  bx(k, X.glass, 0.5, 0.35, 0.01, 0, 0.18, 0.3); bx(k, X.chrome, 0.44, 0.02, 0.03, 0, 0.6, 0.32);
  for (let i = 0; i < 5; i++) cyz(k, X.black, 0.022, 0.03, -0.2 + i * 0.1, 0.74, 0.31, 10);
  for (const [x, z] of [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]]) { cy(k, X.dark, 0.06, 0.02, x, 0.87, z, 14); for (let j = 0; j < 4; j++) bx(k, X.dark, 0.2, 0.015, 0.015, x, 0.89, z, 0, j * PI / 4, 0); }
  k.geo(potGeo(), X.chrome, 0.14, 0.9, -0.14, 0, 0, 0, 0.45); bx(k, w, 0.6, 0.12, 0.04, 0, 0.85, -0.28);
}, { use: useEnergy('پختن غذا', 'panel', 4.5, 45, 'غذای گرم آماده شد!', 0, (I, on) => { I.st.on = on; if (on) Audio.play('hiss'); }),
  live: (g, I, X) => { const f = flames(g, X, [[-0.14, 0.89, 0.14], [0.14, 0.89, -0.14], [-0.14, 0.89, -0.14], [0.14, 0.89, 0.14]].flatMap(([x, y, z]) => [0, 1, 2, 3, 4, 5].map((j) => [x + Math.cos(j) * 0.05, y, z + Math.sin(j) * 0.05])), 0.5, true); return (dt, t, near) => { f(t, !!I.st.on); if (I.st.on && near && Math.random() < dt * 4) { const c = I.world(0.14, 1.1, -0.14); emit.steam(c.x, c.y, c.z, 0.06); } }; } });
O('sink', 'سینک ظرفشویی', 'kitchen', 90, [1.2, 1.15, 0.6], (k, X) => {
  bx(k, X.white, 1.2, 0.82, 0.58, 0, 0.08, 0); bx(k, X.dark, 1.16, 0.08, 0.5, 0, 0, -0.02);
  for (const x of [-0.3, 0.3]) { bx(k, C(0xf4f2ec, 0.4), 0.56, 0.72, 0.01, x, 0.12, 0.29); bx(k, X.chrome, 0.12, 0.015, 0.02, x, 0.78, 0.3); }
  bx(k, X.marbleB, 1.22, 0.04, 0.62, 0, 0.9, 0); bx(k, X.chrome, 0.5, 0.02, 0.38, -0.2, 0.93, 0.02); bx(k, X.dark, 0.44, 0.01, 0.32, -0.2, 0.93, 0.02);
  cy(k, X.chrome, 0.02, 0.3, -0.2, 0.94, -0.22, 10); cyz(k, X.chrome, 0.014, 0.2, -0.2, 1.24, -0.13, 8); bx(k, X.chrome, 0.08, 0.02, 0.02, -0.2, 1.1, -0.22);
  cy(k, C(0x3fa0e0, 0.2), 0.04, 0.12, 0.35, 0.94, -0.15, 10);
}, { use: useEnergy('نوشیدن آب و شستن دست', 'clean', 2.5, 6, 'آب خنک نوشیدی.', 0, (I, on) => { I.st.on = on; if (on) Audio.play('splash'); }),
  live: (g, I) => (dt, t, near) => { if (I.st.on && near) { const c = I.world(-0.2, 1.2, -0.04); emit.water(c.x, c.y, c.z, 0, 0, 0.05); } } });
O('kitchenCab', 'کابینت آشپزخانه', 'kitchen', 60, [1.0, 0.92, 0.6], (k, X) => {
  bx(k, X.oak, 1.0, 0.82, 0.58, 0, 0.08, 0); bx(k, X.dark, 0.96, 0.08, 0.5, 0, 0, -0.02); bx(k, X.marbleB, 1.02, 0.04, 0.62, 0, 0.9, 0);
  for (const x of [-0.25, 0.25]) { bx(k, X.walnut, 0.48, 0.5, 0.01, x, 0.12, 0.29); bx(k, X.chrome, 0.1, 0.015, 0.02, x, 0.56, 0.3); }
  bx(k, X.walnut, 0.97, 0.18, 0.01, 0, 0.66, 0.29); bx(k, X.chrome, 0.2, 0.015, 0.02, 0, 0.76, 0.3);
  cy(k, C(0xc8322e, 0.4), 0.07, 0.12, -0.3, 0.94, -0.1, 14); k.geo(teapotGeo(), X.chrome, 0.25, 0.94, -0.08, 0, 0, 0, 0.8);
});
O('wallCab', 'کابینت دیواری', 'kitchen', 50, [1.0, 0.7, 0.35], (k, X) => {
  bx(k, X.oak, 1.0, 0.7, 0.33, 0, 0, -0.01); for (const x of [-0.25, 0.25]) { bx(k, X.glassC, 0.44, 0.6, 0.01, x, 0.05, 0.16); bx(k, X.chrome, 0.015, 0.1, 0.02, x + (x < 0 ? 0.18 : -0.18), 0.1, 0.17); }
  for (let i = 0; i < 4; i++) cy(k, X.white, 0.05, 0.1, -0.35 + i * 0.1, 0.36, 0, 12);
}, { mount: 'wall', col: false });
O('microwave', 'مایکروویو', 'kitchen', 45, [0.5, 0.3, 0.38], (k, X) => {
  bx(k, X.white, 0.5, 0.3, 0.38, 0, 0, 0); bx(k, X.black, 0.32, 0.22, 0.01, -0.06, 0.04, 0.19); bx(k, X.dark, 0.1, 0.22, 0.01, 0.18, 0.04, 0.19); bx(k, C(0x30ff70, 0.3), 0.06, 0.02, 0.012, 0.18, 0.22, 0.19);
}, { use: useEnergy('گرم کردن غذا', 'panel', 3, 15, 'غذای گرم خوردی.', 0, (I, on) => { I.st.on = on; if (!on) Audio.play('beep'); }),
  live: (g, I) => { const l = glow(g, -0.06, 0.15, 0.22, 0.35, 0xffe090); return () => l(I.st.on ? 0.8 : 0); } });
O('washer', 'ماشین لباسشویی', 'kitchen', 140, [0.6, 0.85, 0.6], (k, X) => {
  bx(k, X.white, 0.6, 0.85, 0.6, 0, 0, 0); bx(k, C(0xd8dadc, 0.3), 0.58, 0.12, 0.01, 0, 0.71, 0.3);
  cyz(k, X.chrome, 0.2, 0.03, 0, 0.42, 0.3, 28); cyz(k, X.glass, 0.16, 0.02, 0, 0.42, 0.315, 24); cyz(k, X.dark, 0.035, 0.03, 0.2, 0.77, 0.3, 14); bx(k, X.black, 0.1, 0.04, 0.01, -0.12, 0.75, 0.305);
}, { use: useToggle('روشن کردن لباسشویی', 'خاموش کردن لباسشویی', 'beep'), live: (g, I, X) => {
  const d = liveGroup('washDrum', (k, X) => { cyz(k, X.steel, 0.15, 0.1, 0, 0, -0.05, 20); for (let i = 0; i < 3; i++) k.box(X.blanket, 0.08, 0.05, 0.08, Math.cos(i * 2.1) * 0.08, Math.sin(i * 2.1) * 0.08, 0.02); });
  d.position.set(0, 0.42, 0.28); g.add(d); return (dt, t) => { if (I.st.on) { d.rotation.z += dt * 9; g.position.x = I.x + Math.sin(t * 40) * 0.003; } };
} });
O('toilet', 'توالت فرنگی', 'kitchen', 60, [0.45, 0.8, 0.7], (k, X) => {
  const w = C(0xf8f8f6, 0.15, 0.05); bx(k, w, 0.42, 0.38, 0.2, 0, 0.42, -0.25); bx(k, w, 0.44, 0.04, 0.22, 0, 0.8, -0.25); cy(k, X.chrome, 0.02, 0.02, 0.12, 0.84, -0.25, 8);
  k.geo(bowlGeo(), w, 0, 0, 0.06); cy(k, w, 0.13, 0.12, 0, 0, 0.04, 16); cy(k, w, 0.19, 0.03, 0, 0.42, 0.08, 24);
}, { seats: [[0, 0.44, 0.06]], col: [[0, -0.05, 0.22, 0.32, 0, 0.42], [0, -0.25, 0.22, 0.1, 0, 0.8]] });
O('bathtub', 'وان حمام', 'kitchen', 200, [0.85, 0.6, 1.7], (k, X) => {
  const w = C(0xf8f8f6, 0.12, 0.05); bx(k, w, 0.85, 0.55, 0.08, 0, 0, -0.81); bx(k, w, 0.85, 0.55, 0.08, 0, 0, 0.81); bx(k, w, 0.08, 0.55, 1.54, -0.385, 0, 0); bx(k, w, 0.08, 0.55, 1.54, 0.385, 0, 0); bx(k, w, 0.7, 0.08, 1.54, 0, 0, 0);
  bx(k, X.water, 0.69, 0.02, 1.52, 0, 0.42, 0); cy(k, X.chrome, 0.02, 0.22, 0, 0.55, -0.8, 8); cyz(k, X.chrome, 0.015, 0.12, 0, 0.76, -0.74, 8);
  bx(k, X.blanket, 0.5, 0.02, 0.25, 0, 0.55, 0.85);
}, { use: useEnergy('حمام کردن در وان', 'clean', 4, 15, 'حمام خوبی بود! سرحال شدی.', 0, (I, on) => { if (on) Audio.play('splash'); }), col: [[0, -0.81, 0.43, 0.05, 0, 0.55], [0, 0.81, 0.43, 0.05, 0, 0.55], [-0.385, 0, 0.05, 0.85, 0, 0.55], [0.385, 0, 0.05, 0.85, 0, 0.55], [0, 0, 0.43, 0.85, 0, 0.1]] });
O('shower', 'دوش حمام', 'kitchen', 150, [1.0, 2.2, 1.0], (k, X) => {
  bx(k, X.tile, 1.0, 0.08, 1.0, 0, 0, 0); bx(k, X.dark, 0.1, 0.005, 0.1, 0, 0.08, 0);
  bx(k, X.glass, 0.02, 2.0, 1.0, -0.49, 0.08, 0); bx(k, X.glass, 1.0, 2.0, 0.02, 0, 0.08, -0.49); bx(k, X.glass, 0.02, 2.0, 0.55, 0.49, 0.08, -0.22);
  for (const [x, z] of [[-0.49, 0.49], [0.49, 0.49], [-0.49, -0.49], [0.49, -0.49], [0.49, 0.05]]) bx(k, X.chrome, 0.03, 2.0, 0.03, x, 0.08, z);
  cy(k, X.chrome, 0.012, 1.1, -0.42, 1.0, -0.42, 8); cyz(k, X.chrome, 0.01, 0.3, -0.42, 2.08, -0.28, 8); cy(k, X.chrome, 0.09, 0.02, -0.42, 2.04, -0.14, 18);
  cyz(k, X.chrome, 0.03, 0.04, -0.42, 1.1, -0.47, 12);
}, { col: [[-0.49, 0, 0.02, 0.5, 0, 2.1], [0, -0.49, 0.5, 0.02, 0, 2.1], [0.49, -0.22, 0.02, 0.28, 0, 2.1]],
  use: useEnergy('دوش گرفتن', 'clean', 4, 12, 'دوش آب گرم چسبید!', 0, (I, on) => { I.st.on = on; if (on) Audio.play('splash'); }),
  live: (g, I) => (dt, t, near) => { if (I.st.on && near) for (let i = 0; i < 2; i++) { const c = I.world(-0.42 + rand(-0.06, 0.06), 2.0, -0.14 + rand(-0.06, 0.06)); emit.water(c.x, c.y, c.z, 0, 0, -0.2); } } });
O('washbasin', 'روشویی و آینه', 'kitchen', 70, [0.6, 1.9, 0.45], (k, X) => {
  const w = C(0xf8f8f6, 0.15, 0.05); cy(k, w, 0.07, 0.8, 0, 0, -0.1, 14); k.geo(bowlGeo(), w, 0, 0.62, 0, 0, 0, 0, 1.3);
  cy(k, X.chrome, 0.015, 0.16, 0, 0.86, -0.18, 8); cyz(k, X.chrome, 0.01, 0.1, 0, 1.0, -0.13, 8);
  bx(k, X.mirror, 0.5, 0.7, 0.02, 0, 1.15, -0.21); bx(k, X.chrome, 0.56, 0.03, 0.03, 0, 1.12, -0.2); bx(k, X.chrome, 0.56, 0.03, 0.03, 0, 1.85, -0.2);
}, { col: [[0, -0.05, 0.3, 0.17, 0, 0.9]] });

// ================================================================== OFFICE
O('desk', 'میز کار اداری', 'office', 80, [1.4, 0.76, 0.7], (k, X) => {
  bx(k, X.oak, 1.4, 0.04, 0.7, 0, 0.72, 0); bx(k, X.dark, 0.04, 0.72, 0.64, -0.66, 0, 0); bx(k, X.walnut, 0.42, 0.62, 0.64, 0.47, 0.1, 0); bx(k, X.dark, 1.28, 0.3, 0.02, 0, 0.4, -0.3);
  for (let i = 0; i < 3; i++) { bx(k, X.oak, 0.4, 0.18, 0.01, 0.47, 0.13 + i * 0.2, 0.32); bx(k, X.chrome, 0.1, 0.015, 0.02, 0.47, 0.23 + i * 0.2, 0.33); }
  bx(k, X.white, 0.21, 0.01, 0.3, -0.3, 0.76, 0.1, 0, 0.2, 0); cy(k, C(0x2f62c0), 0.04, 0.1, 0.4, 0.76, -0.15, 10);
});
O('officeChair', 'صندلی چرخ‌دار', 'office', 50, [0.6, 1.1, 0.6], (k, X) => {
  for (let i = 0; i < 5; i++) { const a = i * PI * 2 / 5; k.box(X.black, 0.04, 0.03, 0.3, Math.sin(a) * 0.14, 0.08, Math.cos(a) * 0.14, 0, a, 0); k.sph(X.black, 0.03, Math.sin(a) * 0.28, 0.03, Math.cos(a) * 0.28); }
  cy(k, X.chrome, 0.025, 0.32, 0, 0.08, 0, 10); bx(k, X.seatBlue, 0.48, 0.08, 0.46, 0, 0.4, 0); bx(k, X.black, 0.5, 0.03, 0.48, 0, 0.38, 0);
  bx(k, X.seatBlue, 0.44, 0.55, 0.07, 0, 0.55, -0.24, -0.1, 0, 0); bx(k, X.black, 0.05, 0.25, 0.04, 0, 0.42, -0.24);
  for (const x of [-0.26, 0.26]) { bx(k, X.black, 0.04, 0.2, 0.04, x, 0.44, -0.05); bx(k, X.black, 0.06, 0.03, 0.28, x, 0.64, 0); }
}, { seats: [[0, 0.48, 0.02]], col: [[0, 0, 0.26, 0.26, 0, 0.5]] });
O('computer', 'کامپیوتر', 'office', 120, [0.7, 0.5, 0.45], (k, X) => {
  bx(k, X.dark, 0.2, 0.01, 0.16, 0, 0, -0.1); bx(k, X.dark, 0.04, 0.12, 0.03, 0, 0.01, -0.12); bx(k, X.black, 0.58, 0.36, 0.03, 0, 0.13, -0.12);
  bx(k, C(0x2a2c30, 0.6), 0.42, 0.015, 0.14, 0, 0, 0.12); for (let i = 0; i < 4; i++) for (let j = 0; j < 12; j++) bx(k, C(0x505258, 0.7), 0.026, 0.008, 0.026, -0.18 + j * 0.033, 0.015, 0.07 + i * 0.033);
  bx(k, X.dark, 0.06, 0.02, 0.1, 0.3, 0, 0.12); bx(k, X.black, 0.16, 0.38, 0.4, -0.45, 0, 0); cy(k, C(0x30a0ff, 0.3), 0.008, 0.004, -0.45, 0.3, 0.2, 8);
}, { col: [[0, -0.1, 0.32, 0.08, 0, 0.5]], use: (I) => I.st.on ? useWork('کار با کامپیوتر', 'type', 4, 8)(I) : { label: 'روشن کردن کامپیوتر', go: () => { I.st.on = true; Audio.play('beep'); } },
  live: (g, I, X) => { const s = screen(g, X, 'pc', 0.54, 0.32, 0, 0.31, -0.104); I.st.on = I.st.on ?? true; return () => s(I.st.on); } });
O('fileCab', 'فایل کابینت', 'office', 50, [0.5, 1.3, 0.6], (k, X) => {
  const g = C(0x7a8088, 0.45, 0.5); bx(k, g, 0.5, 1.3, 0.6, 0, 0, 0); for (let i = 0; i < 4; i++) { bx(k, C(0x8a9098, 0.4, 0.5), 0.46, 0.28, 0.01, 0, 0.05 + i * 0.31, 0.3); bx(k, X.chrome, 0.14, 0.02, 0.03, 0, 0.26 + i * 0.31, 0.31); bx(k, X.white, 0.08, 0.04, 0.005, 0, 0.29 + i * 0.31, 0.306); }
});
O('whiteboard', 'وایت‌برد', 'office', 40, [1.6, 1.0, 0.05], (k, X) => { bx(k, X.chrome, 1.6, 1.0, 0.03, 0, 0, -0.01); bx(k, X.white, 1.52, 0.92, 0.01, 0, 0.04, 0.01); bx(k, X.chrome, 1.4, 0.03, 0.06, 0, 0.02, 0.03); for (let i = 0; i < 3; i++) cyx(k, C([0xc8322e, 0x2f62c0, 0x101010][i]), 0.008, 0.12, -0.3 + i * 0.16, 0.06, 0.04, 8); for (let i = 0; i < 5; i++) bx(k, C(0x2f62c0), 0.4 + (i % 3) * 0.15, 0.012, 0.002, -0.3, 0.8 - i * 0.12, 0.016); }, { mount: 'wall', col: false });
O('printer', 'پرینتر', 'office', 50, [0.5, 0.35, 0.45], (k, X) => { bx(k, X.white, 0.5, 0.28, 0.45, 0, 0, 0); bx(k, X.dark, 0.44, 0.04, 0.3, 0, 0.28, -0.05); bx(k, X.white, 0.24, 0.005, 0.2, 0, 0.32, -0.02, 0.15, 0, 0); bx(k, X.black, 0.1, 0.04, 0.01, 0.15, 0.22, 0.226); cy(k, X.grnOn, 0.008, 0.003, 0.1, 0.24, 0.227, 8); });
O('waterCooler', 'آب‌سردکن', 'office', 60, [0.35, 1.35, 0.35], (k, X) => {
  bx(k, X.white, 0.32, 0.95, 0.32, 0, 0, 0); bx(k, X.dark, 0.2, 0.15, 0.02, 0, 0.6, 0.16); cyz(k, C(0x2f62c0), 0.015, 0.03, -0.04, 0.73, 0.17, 8); cyz(k, C(0xc8322e), 0.015, 0.03, 0.04, 0.73, 0.17, 8);
  cy(k, new THREE.MeshStandardMaterial({ color: 0x7fc8f0, roughness: 0.05, transparent: true, opacity: 0.55 }), 0.13, 0.36, 0, 0.98, 0, 20); cy(k, X.white, 0.04, 0.03, 0, 0.95, 0, 12);
}, { cyl: [[0, 0, 0.18, 0, 1.35]], use: useEnergy('نوشیدن آب خنک', 'inspect', 2, 8, 'آب خنک نوشیدی.') });
O('vending', 'دستگاه فروش خوراکی', 'office', 220, [0.95, 1.9, 0.8], (k, X) => {
  const red = Pn(0xc8322e, 0.35, 0.3); bx(k, red, 0.95, 1.9, 0.8, 0, 0, 0); bx(k, X.glass, 0.6, 1.3, 0.01, -0.12, 0.45, 0.4); bx(k, X.black, 0.6, 1.3, 0.02, -0.12, 0.45, 0.37);
  const cs = [0xffc21a, 0x2f62c0, 0x3f9a4e, 0xf08a24, 0xffffff, 0xc040ff];
  for (let r = 0; r < 5; r++) { bx(k, X.chrome, 0.58, 0.01, 0.3, -0.12, 0.5 + r * 0.25, 0.2); for (let c = 0; c < 5; c++) bx(k, C(cs[(r + c) % 6], 0.4), 0.08, 0.14, 0.06, -0.36 + c * 0.12, 0.51 + r * 0.25, 0.3); }
  bx(k, X.dark, 0.2, 0.5, 0.01, 0.33, 1.1, 0.4); for (let i = 0; i < 9; i++) bx(k, X.chrome, 0.04, 0.03, 0.01, 0.27 + (i % 3) * 0.06, 1.2 + Math.floor(i / 3) * 0.06, 0.405); bx(k, X.black, 0.5, 0.14, 0.02, -0.12, 0.18, 0.4);
}, { use: useEnergy('خرید خوراکی', 'panel', 2, 18, 'یک کیک و نوشابه خوردی.', 5), live: (g) => { const l = glow(g, -0.12, 1.1, 0.5, 1.4, 0xeaf4ff); return () => l(0.15 + G.night * 0.6); } });
O('coffeeMachine', 'قهوه‌ساز', 'office', 90, [0.4, 0.5, 0.42], (k, X) => {
  bx(k, X.dark, 0.4, 0.5, 0.42, 0, 0, 0); bx(k, X.chrome, 0.24, 0.12, 0.16, 0, 0.05, 0.14); bx(k, X.chrome, 0.3, 0.02, 0.18, 0, 0.02, 0.14); cy(k, X.white, 0.035, 0.07, 0, 0.04, 0.14, 12);
  bx(k, X.black, 0.12, 0.07, 0.005, 0, 0.36, 0.212); cy(k, X.chrome, 0.02, 0.005, 0.1, 0.36, 0.212, 10);
}, { use: useEnergy('خوردن قهوه', 'inspect', 2.5, 12, 'یک فنجان قهوه داغ نوشیدی.', 3) });
O('safe', 'گاوصندوق', 'office', 150, [0.6, 0.8, 0.6], (k, X) => { bx(k, C(0x3a3f46, 0.4, 0.6), 0.6, 0.8, 0.6, 0, 0, 0); bx(k, C(0x4a5058, 0.35, 0.7), 0.5, 0.7, 0.02, 0, 0.05, 0.3); cyz(k, X.chrome, 0.07, 0.03, 0, 0.45, 0.32, 24); cyz(k, X.chrome, 0.015, 0.12, 0.15, 0.3, 0.33, 8); for (const y of [0.15, 0.65]) bx(k, X.chrome, 0.03, 0.08, 0.03, -0.24, y, 0.31); });
O('atm', 'خودپرداز', 'office', 250, [0.8, 1.7, 0.6], (k, X) => {
  const b = Pn(0x1b4a7a, 0.4, 0.3); bx(k, b, 0.8, 1.7, 0.6, 0, 0, 0); bx(k, X.dark, 0.7, 0.5, 0.2, 0, 0.9, 0.34, -0.3, 0, 0); bx(k, X.chrome, 0.5, 0.25, 0.2, 0, 0.75, 0.38);
  for (let i = 0; i < 12; i++) bx(k, X.chrome, 0.05, 0.015, 0.04, -0.07 + (i % 3) * 0.07, 0.885, 0.4 + Math.floor(i / 3) * 0.045 - 0.05); bx(k, X.black, 0.12, 0.02, 0.02, 0.2, 0.92, 0.46);
  bx(k, X.white, 0.7, 0.18, 0.02, 0, 1.5, 0.3);
}, { use: (I) => ({ label: 'دیدن موجودی حساب', go: () => { Audio.play('beep'); ui().toast('موجودی حساب شما: ' + faNum(G.save.money) + ' سکه', 'good', 'خودپرداز', 3000); } }),
  live: (g, I, X) => { const s = screen(g, X, 'atm', 0.36, 0.24, 0, 1.2, 0.41, 0, -0.5); return () => s(true); } });

// ================================================================== INDUSTRY
O('barrel', 'بشکه آبی', 'industry', 20, [0.6, 0.9, 0.6], (k, X) => barrel(k, Pn(0x2f62c0, 0.4, 0.4)), { cyl: [[0, 0, 0.3, 0, 0.9]] });
O('barrelR', 'بشکه قرمز', 'industry', 20, [0.6, 0.9, 0.6], (k, X) => barrel(k, Pn(0xc8322e, 0.4, 0.4)), { cyl: [[0, 0, 0.3, 0, 0.9]] });
O('crate', 'جعبه چوبی', 'industry', 15, [0.8, 0.8, 0.8], (k, X) => { bx(k, X.wood, 0.76, 0.76, 0.76, 0, 0.02, 0); for (const s of [-1, 1]) { bx(k, X.woodD, 0.8, 0.08, 0.04, 0, 0.02, s * 0.39); bx(k, X.woodD, 0.8, 0.08, 0.04, 0, 0.7, s * 0.39); bx(k, X.woodD, 0.04, 0.08, 0.8, s * 0.39, 0.02, 0); bx(k, X.woodD, 0.04, 0.08, 0.8, s * 0.39, 0.7, 0); bx(k, X.woodD, 0.08, 0.76, 0.04, s * 0.36, 0.02, 0.39); bx(k, X.woodD, 0.08, 0.76, 0.04, s * 0.36, 0.02, -0.39); } k.box(X.woodD, 1.0, 0.08, 0.03, 0, 0.4, 0.395, 0, 0, 0.75); });
O('pallet', 'پالت چوبی', 'industry', 10, [1.2, 0.15, 1.0], (k, X) => { for (let i = 0; i < 7; i++) bx(k, X.wood, 1.2, 0.025, 0.1, 0, 0.125, -0.45 + i * 0.15); for (const z of [-0.45, 0, 0.45]) for (const x of [-0.5, 0, 0.5]) bx(k, X.woodD, 0.14, 0.1, 0.1, x, 0.025, z); for (const z of [-0.45, 0, 0.45]) bx(k, X.wood, 1.2, 0.025, 0.1, 0, 0, z); });
O('palletBoxes', 'پالت کارتن', 'industry', 30, [1.2, 1.25, 1.0], (k, X) => { for (let i = 0; i < 7; i++) bx(k, X.wood, 1.2, 0.025, 0.1, 0, 0.125, -0.45 + i * 0.15); for (const z of [-0.45, 0, 0.45]) for (const x of [-0.5, 0, 0.5]) bx(k, X.woodD, 0.14, 0.1, 0.1, x, 0.025, z); for (let l = 0; l < 3; l++) for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) bx(k, X.cardboard, 0.56, 0.35, 0.46, -0.29 + i * 0.58, 0.15 + l * 0.36, -0.24 + j * 0.48, 0, (l + i) % 2 ? 0 : 0.03, 0); bx(k, C(0xd8c49a, 0.5), 0.05, 0.36, 0.47, -0.29, 0.86, 0.24); }, { col: [[0, 0, 0.6, 0.5, 0, 1.25]] });
O('rack', 'قفسه انبار', 'industry', 90, [2.0, 2.4, 0.8], (k, X) => {
  const o = Pn(0xf08a24, 0.45, 0.3), b = Pn(0x2f62c0, 0.45, 0.3);
  for (const x of [-0.97, 0.97]) for (const z of [-0.37, 0.37]) bx(k, b, 0.06, 2.4, 0.06, x, 0, z);
  for (const x of [-0.97, 0.97]) for (let i = 0; i < 4; i++) k.beam(b, x, 0.1 + i * 0.6, -0.37, x, 0.6 + i * 0.6, 0.37, 0.025, 0.025);
  for (let l = 0; l < 3; l++) { const y = 0.15 + l * 0.8; for (const z of [-0.37, 0.37]) bx(k, o, 1.9, 0.08, 0.05, 0, y, z); bx(k, X.wood, 1.9, 0.02, 0.7, 0, y + 0.08, 0); for (let i = 0; i < 3; i++) if ((l + i) % 3) bx(k, X.cardboard, 0.5, 0.4, 0.5, -0.6 + i * 0.6, y + 0.1, 0); }
}, { col: [[0, 0, 1.0, 0.4, 0, 2.4]] });
O('toolbox', 'کمد ابزار', 'industry', 70, [0.8, 1.0, 0.5], (k, X) => {
  const r = Pn(0xc8322e, 0.35, 0.4); bx(k, r, 0.8, 0.9, 0.5, 0, 0.08, 0); for (const [x, z] of [[-0.35, -0.2], [0.35, -0.2], [-0.35, 0.2], [0.35, 0.2]]) { cy(k, X.black, 0.04, 0.02, x, 0.04, z, 10); k.sph(X.rubber, 0.04, x, 0.04, z); }
  for (let i = 0; i < 6; i++) { bx(k, C(0xb02a26, 0.4, 0.4), 0.74, 0.12, 0.01, 0, 0.12 + i * 0.135, 0.25); bx(k, X.chrome, 0.5, 0.015, 0.02, 0, 0.21 + i * 0.135, 0.26); }
  bx(k, X.dark, 0.3, 0.04, 0.04, 0.1, 0.98, 0); k.box(X.dark, 0.25, 0.025, 0.04, -0.2, 1.0, 0.05, 0, 0.6, 0);
});
O('workbench', 'میز کار کارگاهی', 'industry', 90, [1.8, 1.6, 0.8], (k, X) => {
  bx(k, X.woodD, 1.8, 0.06, 0.8, 0, 0.86, 0); for (const [x, z] of [[-0.85, -0.35], [0.85, -0.35], [-0.85, 0.35], [0.85, 0.35]]) bx(k, X.dark, 0.06, 0.86, 0.06, x, 0, z);
  bx(k, X.dark, 1.7, 0.03, 0.7, 0, 0.25, 0); bx(k, X.steel, 1.8, 0.7, 0.03, 0, 0.92, -0.38); for (let i = 0; i < 6; i++) { k.box(X.dark, 0.03, 0.22, 0.02, -0.7 + i * 0.25, 1.35, -0.355, 0, 0, i % 2 ? 0.2 : -0.1); k.box(X.chrome, 0.08, 0.04, 0.02, -0.7 + i * 0.25, 1.48, -0.355); }
  bx(k, X.dark, 0.25, 0.14, 0.2, 0.6, 0.92, 0.2); cyx(k, X.chrome, 0.02, 0.2, 0.6, 1.0, 0.32, 8); bx(k, X.cardboard, 0.3, 0.2, 0.25, -0.5, 0.92, 0.05); for (let i = 0; i < 4; i++) bx(k, Pn(0x2f62c0), 0.4, 0.15, 0.5, -0.4 + i * 0, 0.28, 0.05);
}, { col: [[0, 0, 0.9, 0.4, 0, 0.92], [0, -0.37, 0.9, 0.03, 0, 1.6]], use: useWork('ساختن قطعه با ابزار', 'hammer', 3.5, 8) });
O('lathe', 'دستگاه تراش', 'industry', 260, [2.2, 1.4, 0.9], (k, X) => {
  const g = Pn(0x3f7a5a, 0.4, 0.4); bx(k, g, 0.5, 0.8, 0.7, -0.8, 0, 0); bx(k, g, 0.5, 0.8, 0.7, 0.8, 0, 0); bx(k, X.dark, 2.2, 0.12, 0.5, 0, 0.8, 0); bx(k, X.chrome, 2.0, 0.04, 0.1, 0, 0.92, -0.1); bx(k, X.chrome, 2.0, 0.04, 0.1, 0, 0.92, 0.12);
  bx(k, g, 0.5, 0.45, 0.6, -0.8, 0.92, 0); bx(k, g, 0.25, 0.3, 0.3, 0.75, 0.96, 0); cyx(k, X.chrome, 0.03, 0.3, 0.55, 1.12, 0, 10);
  bx(k, X.dark, 0.3, 0.12, 0.35, 0.1, 0.96, 0.05); bx(k, X.dark, 0.06, 0.1, 0.1, 0.05, 1.08, 0.05); bx(k, M.amberLight, 0.08, 0.08, 0.08, -0.8, 1.4, 0.2);
  for (let i = 0; i < 3; i++) cyz(k, X.black, 0.03, 0.06, -0.95 + i * 0.12, 1.2, 0.31, 10);
}, { use: useWork('تراشکاری قطعه', 'wrench', 4, 12), live: (g, I, X) => {
  const ch = liveGroup('latheChuck', (k, X) => { cyx(k, X.steel, 0.13, 0.12, 0, 0, 0, 20); for (let i = 0; i < 3; i++) k.box(X.dark, 0.06, 0.06, 0.03, 0.08, Math.cos(i * 2.09) * 0.09, Math.sin(i * 2.09) * 0.09, i * 2.09, 0, 0); cyx(k, X.chrome, 0.04, 0.6, 0.38, 0, 0, 12); });
  ch.position.set(-0.48, 1.12, 0); g.add(ch); let w = 0;
  return (dt, t, near) => { w += ((I.st.on ? 30 : 0) - w) * Math.min(1, dt * 2); ch.rotation.x += w * dt; if (I.st.on && near && Math.random() < dt * 20) { const c = I.world(0.05, 1.12, 0.05); emit.sparks(c.x, c.y, c.z, 1); } };
} });
O('drillPress', 'دریل ستونی', 'industry', 140, [0.6, 1.8, 0.7], (k, X) => {
  const b = Pn(0x2f62c0, 0.4, 0.4); bx(k, X.dark, 0.5, 0.06, 0.6, 0, 0, 0); cy(k, X.chrome, 0.05, 1.65, 0, 0.06, -0.2, 14); bx(k, X.dark, 0.4, 0.04, 0.35, 0, 0.75, 0.05);
  bx(k, b, 0.3, 0.3, 0.55, 0, 1.4, -0.05); bx(k, b, 0.22, 0.2, 0.3, 0, 1.6, -0.25); cy(k, X.chrome, 0.04, 0.25, 0, 1.15, 0.1, 12);
  for (let i = 0; i < 3; i++) k.rod(X.chrome, 0.15, 1.45, 0.05, 0.15 + 0.2 * Math.cos(i * 2.09), 1.45 + 0.2 * Math.sin(i * 2.09), 0.05, 0.012);
}, { col: [[0, -0.05, 0.27, 0.33, 0, 1.8]], use: useWork('سوراخ‌کاری قطعه', 'drill', 3, 9), live: (g, I, X) => {
  const bit = liveGroup('drillBit', (k, X) => { k.cyl(X.dark, 0.04, 0.1, 0, 0, 0, 0, 0, 0, 10); k.cyl(X.chrome, 0.008, 0.18, 0, -0.13, 0, 0, 0, 0, 6); }); bit.position.set(0, 1.08, 0.1); g.add(bit);
  return (dt, t, near) => { if (I.st.on) { bit.rotation.y += dt * 40; bit.position.y = 1.08 - (Math.sin(t * 2) * 0.5 + 0.5) * 0.08; if (near && Math.random() < dt * 10) { const c = I.world(0, 0.8, 0.1); emit.sparks(c.x, c.y, c.z, 1); } } };
} });
O('welder', 'دستگاه جوش', 'industry', 110, [0.5, 0.9, 0.7], (k, X) => {
  const o = Pn(0xf08a24, 0.4, 0.3); bx(k, o, 0.4, 0.45, 0.6, 0, 0.12, 0); bx(k, X.dark, 0.45, 0.04, 0.65, 0, 0.1, 0); for (const z of [-0.25, 0.25]) cyx(k, X.rubber, 0.1, 0.06, -0.22, 0.1, z, 14);
  bx(k, X.black, 0.3, 0.15, 0.01, 0, 0.35, 0.3); cyz(k, X.dark, 0.03, 0.03, -0.08, 0.42, 0.31, 12); cyz(k, X.dark, 0.03, 0.03, 0.08, 0.42, 0.31, 12);
  cy(k, C(0x3f9a4e, 0.4, 0.3), 0.1, 0.75, 0, 0.12, -0.35, 14); cy(k, X.chrome, 0.04, 0.1, 0, 0.87, -0.35, 10);
  k.geo(new THREE.TorusGeometry(0.15, 0.015, 6, 20), X.black, 0.24, 0.3, 0.1, 0, PI / 2, 0);
}, { use: useWork('جوشکاری قطعه', 'weld', 4, 12) });
O('compressor', 'کمپرسور هوا', 'industry', 120, [1.2, 0.9, 0.5], (k, X) => {
  const r = Pn(0xc8322e, 0.35, 0.4); cyx(k, r, 0.22, 1.1, 0, 0.32, 0, 20); for (const x of [-0.4, 0.4]) bx(k, X.dark, 0.06, 0.12, 0.4, x, 0, 0);
  cyz(k, X.chrome, 0.06, 0.03, -0.3, 0.55, 0.2, 14); cy(k, X.chrome, 0.015, 0.1, -0.3, 0.52, 0.12, 8);
}, { live: (g, I, X) => {
  const m = liveGroup('compMotor', (k, X) => { k.box(X.dark, 0.35, 0.25, 0.3, 0, 0.12, 0); k.cyl(X.steel, 0.12, 0.05, 0.22, 0.12, 0, 0, 0, PI / 2, 18); for (let i = 0; i < 5; i++) k.box(X.chrome, 0.36, 0.01, 0.32, 0, 0.02 + i * 0.05, 0); });
  m.position.set(0.15, 0.54, 0); g.add(m);
  return (dt, t, near) => { if (!near) return; const on = (t % 14) < 6; m.position.x = 0.15 + (on ? Math.sin(t * 60) * 0.004 : 0); if (on && Math.random() < dt * 0.3) Audio.play('hiss', 0.3); };
} });
O('generator', 'ژنراتور برق', 'industry', 300, [2.4, 1.6, 1.1], (k, X) => {
  const y = Pn(0xf2c21a, 0.45, 0.3); bx(k, X.dark, 2.4, 0.15, 1.1, 0, 0, 0); bx(k, y, 2.2, 1.3, 1.0, 0, 0.15, 0);
  for (let i = 0; i < 10; i++) bx(k, X.dark, 0.6, 0.03, 0.01, -0.6, 0.4 + i * 0.08, 0.505); bx(k, X.black, 0.35, 0.3, 0.01, 0.6, 0.9, 0.505); bx(k, X.grnOn, 0.04, 0.04, 0.01, 0.5, 0.75, 0.51);
  cy(k, X.dark, 0.08, 0.35, 0.8, 1.45, -0.3, 12); bx(k, X.hazard, 2.2, 0.08, 0.01, 0, 0.17, 0.506); bx(k, X.white, 0.3, 0.12, 0.01, 0.6, 1.25, 0.506);
}, { live: (g, I, X) => (dt, t, near) => { if (near && Math.random() < dt * 4) { const c = I.world(0.8, 1.85, -0.3); emit.smoke(c.x, c.y, c.z, 0.4); } } });
O('gasBottles', 'کپسول‌های گاز', 'industry', 60, [1.0, 1.6, 0.4], (k, X) => {
  bx(k, X.dark, 1.0, 0.05, 0.4, 0, 0, 0); cyx(k, X.dark, 0.015, 1.0, 0, 1.1, -0.15, 6); for (const x of [-0.48, 0.48]) bx(k, X.dark, 0.03, 1.2, 0.03, x, 0, -0.17);
  const cs = [0x3f9a4e, 0x2f62c0, 0x7a8088, 0xc8322e]; for (let i = 0; i < 4; i++) { const x = -0.36 + i * 0.24; cy(k, Pn(cs[i], 0.4, 0.3), 0.11, 1.25, x, 0.05, 0, 16); k.sph(Pn(cs[i], 0.4, 0.3), 0.11, x, 1.3, 0); cy(k, X.chrome, 0.03, 0.1, x, 1.38, 0, 10); }
}, { col: [[0, 0, 0.5, 0.2, 0, 1.6]] });
O('robotArm', 'بازوی رباتیک', 'industry', 600, [1.4, 2.4, 1.4], (k, X) => {
  const o = Pn(0xf08a24, 0.35, 0.3); cy(k, X.dark, 0.5, 0.15, 0, 0, 0, 24); bx(k, X.hazard, 1.4, 0.02, 1.4, 0, 0, 0); cy(k, o, 0.35, 0.2, 0, 0.15, 0, 24);
  bx(k, X.dark, 0.6, 0.6, 0.02, 0.5, 0, 0.62); bx(k, X.black, 0.2, 0.15, 0.01, 0.5, 0.42, 0.632);
}, { cyl: [[0, 0, 0.55, 0, 2.2]], use: useWork('برنامه‌ریزی ربات', 'type', 3, 10), live: (g, I, X) => {
  const o = Pn(0xf08a24, 0.35, 0.3);
  const base = new THREE.Group(); base.position.y = 0.35; g.add(base);
  base.add(liveGroup('raBase', (k) => { k.cyl(o, 0.25, 0.3, 0, 0.15, 0, 0, 0, 0, 20); k.cyl(X.dark, 0.14, 0.34, 0, 0.32, 0, PI / 2, 0, 0, 16); }));
  const s = new THREE.Group(); s.position.y = 0.32; base.add(s);
  s.add(liveGroup('raUpper', (k) => { k.box(o, 0.2, 0.95, 0.24, 0, 0.47, 0); k.cyl(X.dark, 0.11, 0.3, 0, 0.92, 0, PI / 2, 0, 0, 16); }));
  const e = new THREE.Group(); e.position.y = 0.92; s.add(e);
  e.add(liveGroup('raFore', (k) => { k.box(o, 0.16, 0.16, 0.75, 0, 0, 0.36); k.cyl(X.dark, 0.08, 0.2, 0, 0, 0.75, 0, 0, PI / 2, 14); k.cyl(X.black, 0.03, 0.4, 0, 0.12, 0.3, PI / 2, 0, 0, 8); }));
  const w = new THREE.Group(); w.position.z = 0.75; e.add(w);
  w.add(liveGroup('raHand', (k) => { k.cyl(X.steel, 0.05, 0.16, 0, 0, 0.08, PI / 2, 0, 0, 12); k.box(X.dark, 0.03, 0.12, 0.1, -0.04, 0, 0.2); k.box(X.dark, 0.03, 0.12, 0.1, 0.04, 0, 0.2); k.cyl(X.chrome, 0.008, 0.12, 0, 0, 0.3, PI / 2, 0, 0, 6); }));
  return (dt, t, near) => {
    const sp = I.st.on ? 2.2 : 1; const T = t * sp;
    base.rotation.y = Math.sin(T * 0.5) * 1.2; s.rotation.x = 0.4 + Math.sin(T * 0.7) * 0.35; e.rotation.x = 0.6 + Math.sin(T * 0.9 + 1) * 0.4; w.rotation.z = T * 0.8;
    if (near && Math.sin(T * 0.9 + 1) > 0.6 && Math.random() < dt * 12) { w.updateWorldMatrix(true, false); _tv.set(0, 0, 0.36).applyMatrix4(w.matrixWorld); emit.weld(_tv.x, _tv.y, _tv.z); }
  };
} });
O('conveyor', 'نوار نقاله', 'industry', 180, [3.0, 1.0, 0.8], (k, X) => {
  const b = Pn(0x3a5f8f, 0.4, 0.4); for (const x of [-1.4, 1.4]) for (const z of [-0.35, 0.35]) bx(k, b, 0.06, 0.8, 0.06, x, 0, z); for (const z of [-0.37, 0.37]) bx(k, b, 3.0, 0.14, 0.04, 0, 0.72, z);
  bx(k, X.rubber, 2.9, 0.02, 0.68, 0, 0.84, 0); bx(k, X.rubber, 2.9, 0.02, 0.68, 0, 0.66, 0); cyz(k, X.steel, 0.09, 0.7, -1.45, 0.75, 0, 14); cyz(k, X.steel, 0.09, 0.7, 1.45, 0.75, 0, 14);
  bx(k, X.dark, 0.25, 0.25, 0.2, 1.3, 0.3, -0.25); bx(k, X.hazard, 0.06, 0.8, 0.02, -1.4, 0, 0.385);
}, { col: [[0, 0, 1.5, 0.4, 0, 0.86]], live: (g, I, X) => {
  const bs = []; for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(GEO.box, X.cardboard); m.scale.set(0.4, 0.3, 0.35); g.add(m); bs.push(m); }
  return (dt, t) => { for (let i = 0; i < bs.length; i++) { const u = ((t * 0.5 + i * 0.75) % 3) - 1.5; bs[i].position.set(u, 0.86 + 0.15, 0); bs[i].visible = Math.abs(u) < 1.35; } };
} });
O('hydraulicPress', 'پرس هیدرولیک', 'industry', 450, [1.6, 3.0, 1.2], (k, X) => {
  const b = Pn(0x2f4f6f, 0.4, 0.5); bx(k, b, 1.6, 0.7, 1.2, 0, 0, 0); for (const x of [-0.65, 0.65]) bx(k, b, 0.25, 2.3, 0.8, x, 0.7, 0); bx(k, b, 1.6, 0.4, 1.0, 0, 2.6, 0);
  cy(k, X.chrome, 0.16, 0.5, 0, 2.2, 0, 18); bx(k, X.dark, 1.0, 0.08, 0.8, 0, 0.7, 0); bx(k, X.hazard, 1.0, 0.02, 0.02, 0, 0.72, 0.41);
  bx(k, X.dark, 0.3, 0.4, 0.2, 0.95, 0.9, 0.3); cyz(k, X.redOn, 0.04, 0.03, 0.95, 1.15, 0.41, 12); cyz(k, X.grnOn, 0.04, 0.03, 0.95, 1.02, 0.41, 12);
}, { col: [[0, 0, 0.8, 0.6, 0, 0.78], [-0.65, 0, 0.13, 0.4, 0, 3], [0.65, 0, 0.13, 0.4, 0, 3], [0, 0, 0.8, 0.5, 2.6, 3]], use: useWork('پرس کردن ورق', 'panel', 3, 10),
  live: (g, I, X) => { const ram = liveGroup('pressRam', (k, X) => { k.cyl(X.chrome, 0.1, 0.8, 0, 0.4, 0, 0, 0, 0, 16); k.box(X.dark, 0.9, 0.25, 0.7, 0, -0.1, 0); }); ram.position.y = 1.5; g.add(ram); let last = 0;
    return (dt, t, near) => { const c = (t * (I.st.on ? 0.8 : 0.35)) % 1, y = c < 0.4 ? 1.5 - (c / 0.4) * 0.55 : c < 0.5 ? 0.95 : 0.95 + ((c - 0.5) / 0.5) * 0.55; ram.position.y = y; if (c >= 0.4 && last < 0.4 && near) { Audio.play('press', 0.5); const p = I.world(0, 0.8, 0.3); emit.dust(p.x, p.y, p.z, 4, 0.6); } last = c; }; } });
O('tank', 'مخزن آب', 'industry', 200, [2.0, 3.2, 2.0], (k, X) => {
  cy(k, X.sheet, 0.95, 2.6, 0, 0.5, 0, 28); k.geo(domeGeo(0.95), X.sheet, 0, 3.1, 0); for (let i = 0; i < 4; i++) { const a = i * PI / 2 + PI / 4; bx(k, X.dark, 0.1, 0.5, 0.1, Math.cos(a) * 0.75, 0, Math.sin(a) * 0.75); }
  for (const y of [1.0, 1.8, 2.6]) k.geo(new THREE.TorusGeometry(0.96, 0.02, 6, 32), X.dark, 0, y, 0, PI / 2, 0, 0);
  for (let i = 0; i < 10; i++) bx(k, X.dark, 0.3, 0.025, 0.04, 0, 0.6 + i * 0.25, 0.98); for (const x of [-0.15, 0.15]) bx(k, X.dark, 0.03, 2.6, 0.03, x, 0.5, 0.98);
}, { cyl: [[0, 0, 1.0, 0, 3.2]] });
O('container', 'کانتینر', 'industry', 400, [6.0, 2.6, 2.4], (k, X) => {
  const c = Pn([0x2f62c0, 0xc8322e, 0x3f9a4e][0], 0.5, 0.4); bx(k, c, 6.0, 2.6, 2.4, 0, 0, 0); for (let i = 0; i < 24; i++) bx(k, C(0x24508f, 0.5, 0.4), 0.08, 2.4, 0.03, -2.8 + i * 0.245, 0.1, 1.21);
  for (let i = 0; i < 24; i++) bx(k, C(0x24508f, 0.5, 0.4), 0.08, 2.4, 0.03, -2.8 + i * 0.245, 0.1, -1.21);
  for (const x of [-3.0, 3.0]) for (const z of [-1.2, 1.2]) bx(k, X.dark, 0.16, 2.6, 0.16, x, 0, z); for (let i = 0; i < 4; i++) bx(k, X.chrome, 0.04, 2.2, 0.04, 3.02, 0.2, -0.9 + i * 0.6);
  bx(k, X.white, 1.6, 0.3, 0.01, -1.5, 2.0, 1.235);
});
O('transformer', 'ترانس برق', 'industry', 350, [1.6, 2.2, 1.2], (k, X) => {
  const g = Pn(0x6f7a72, 0.5, 0.4); bx(k, X.concrete, 1.8, 0.2, 1.4, 0, 0, 0); bx(k, g, 1.2, 1.4, 0.8, 0, 0.2, 0); for (let i = 0; i < 9; i++) for (const z of [-0.48, 0.48]) bx(k, g, 0.04, 1.2, 0.16, -0.5 + i * 0.125, 0.3, z);
  for (let i = 0; i < 3; i++) { const x = -0.4 + i * 0.4; cy(k, C(0x8a4a2a, 0.3), 0.06, 0.55, x, 1.6, 0, 12); for (let j = 0; j < 5; j++) cy(k, C(0x8a4a2a, 0.3), 0.1, 0.03, x, 1.65 + j * 0.1, 0, 14); }
  bx(k, C(0xffc21a, 0.4), 0.3, 0.3, 0.01, 0, 0.9, 0.405);
});
O('extinguisher', 'کپسول آتش‌نشانی', 'industry', 25, [0.3, 0.75, 0.3], (k, X) => { const r = Pn(0xd21f1f, 0.3, 0.2); cy(k, r, 0.09, 0.55, 0, 0, 0, 16); k.sph(r, 0.09, 0, 0.55, 0); cy(k, X.black, 0.025, 0.1, 0, 0.62, 0, 8); bx(k, X.black, 0.16, 0.025, 0.04, 0.04, 0.7, 0); k.rod(X.black, 0.02, 0.68, 0.02, 0.1, 0.3, 0.1, 0.012); bx(k, X.white, 0.1, 0.12, 0.005, 0, 0.25, 0.09); }, { cyl: [[0, 0, 0.12, 0, 0.75]] });
O('cone', 'مخروط ترافیکی', 'industry', 5, [0.4, 0.7, 0.4], (k, X) => { bx(k, C(0xf04a1a, 0.6), 0.4, 0.04, 0.4, 0, 0, 0); k.geo(new THREE.ConeGeometry(0.15, 0.66, 18, 1, true), C(0xf04a1a, 0.6), 0, 0.37, 0); for (const y of [0.3, 0.48]) k.geo(new THREE.CylinderGeometry(0.15 * (1 - (y - 0.04) / 0.66) - 0.003, 0.15 * (1 - (y - 0.04 - 0.07) / 0.66), 0.07, 18, 1, true), X.white, 0, y, 0, 0, 0, 0, 1.03); }, { cyl: [[0, 0, 0.15, 0, 0.7]] });
O('barrier', 'مانع راه ایمنی', 'industry', 25, [1.6, 1.0, 0.5], (k, X) => { for (const x of [-0.7, 0.7]) { k.box(X.dark, 0.05, 1.0, 0.05, x, 0.48, 0.15, -0.3, 0, 0); k.box(X.dark, 0.05, 1.0, 0.05, x, 0.48, -0.15, 0.3, 0, 0); } for (const y of [0.85, 0.55]) bx(k, X.hazard, 1.6, 0.18, 0.03, 0, y - 0.09, 0); cy(k, M.amberLight, 0.05, 0.06, -0.7, 0.95, 0, 12); }, { col: [[0, 0, 0.8, 0.2, 0, 1.0]] });
O('ladder', 'نردبان', 'industry', 20, [0.55, 2.4, 0.9], (k, X) => { for (const x of [-0.24, 0.24]) { k.box(X.chrome, 0.04, 2.45, 0.06, x, 1.2, 0.2, -0.17, 0, 0); k.box(X.chrome, 0.04, 2.45, 0.05, x, 1.2, -0.2, 0.17, 0, 0); } for (let i = 0; i < 7; i++) { const y = 0.25 + i * 0.3; bx(k, X.chrome, 0.48, 0.03, 0.08, 0, y, 0.39 - y * 0.17); } bx(k, X.chrome, 0.5, 0.04, 0.3, 0, 2.35, 0); }, { col: [[0, 0, 0.27, 0.42, 0, 2.4]] });
O('scaffold', 'داربست', 'industry', 80, [2.0, 2.0, 1.0], (k, X) => {
  const y = Pn(0xf2c21a, 0.5, 0.4); for (const x of [-0.95, 0.95]) for (const z of [-0.45, 0.45]) cy(k, X.steel, 0.025, 2.0, x, 0, z, 8);
  for (const yy of [0.1, 1.0]) { for (const z of [-0.45, 0.45]) cyx(k, X.steel, 0.02, 1.95, 0, yy, z, 8); for (const x of [-0.95, 0.95]) cyz(k, X.steel, 0.02, 0.95, x, yy, 0, 8); }
  k.rod(X.steel, -0.95, 0.1, 0.45, 0.95, 1.0, 0.45, 0.015); k.rod(X.steel, -0.95, 0.1, -0.45, 0.95, 1.0, -0.45, 0.015);
  bx(k, y, 2.0, 0.05, 1.0, 0, 1.95, 0); for (let i = 0; i < 5; i++) bx(k, X.dark, 0.02, 0.01, 1.0, -0.8 + i * 0.4, 2.0, 0);
}, { col: [[-0.95, 0, 0.04, 0.5, 0, 1.95], [0.95, 0, 0.04, 0.5, 0, 1.95], [0, 0, 1.0, 0.5, 1.9, 2.0]] });
O('pipes', 'دسته لوله', 'industry', 40, [3.0, 0.75, 1.0], (k, X) => { for (const x of [-1, 1]) bx(k, X.wood, 0.12, 0.1, 1.0, x, 0, 0); let i = 0; for (let r = 0; r < 3; r++) for (let c = 0; c < 4 - r; c++) { cyx(k, i++ % 2 ? X.steel : X.sheet, 0.11, 3.0, 0, 0.21 + r * 0.19, -0.33 + c * 0.22 + r * 0.11, 14); } }, { col: [[0, 0, 1.5, 0.48, 0, 0.7]] });

// ================================================================== OUTDOOR
O('tree', 'درخت چنار', 'outdoor', 40, [3.0, 6.0, 3.0], (k, X) => {
  k.geo(trunkGeo(), X.bark, 0, 0, 0); const r = seeded(31), ico = new THREE.IcosahedronGeometry(1, 1);
  for (let i = 0; i < 8; i++) { const a = i * 0.8, rr = i ? 0.6 + r() * 0.6 : 0; k.geo(ico, i % 3 ? X.leaf : X.leaf2, Math.cos(a) * rr, 3.6 + r() * 1.6, Math.sin(a) * rr, r(), r(), 0, 0.9 + r() * 0.5); }
}, { cyl: [[0, 0, 0.25, 0, 3]] });
O('pine', 'درخت کاج', 'outdoor', 40, [2.4, 6.5, 2.4], (k, X) => { cy(k, X.bark, 0.14, 1.4, 0, 0, 0, 8); for (let i = 0; i < 5; i++) k.geo(new THREE.ConeGeometry(1.2 - i * 0.2, 1.6, 10), C(0x2f5f3a, 0.9), 0, 1.6 + i * 0.95, 0, 0, i * 0.4, 0); }, { cyl: [[0, 0, 0.2, 0, 3]] });
O('palm', 'درخت نخل', 'outdoor', 50, [3.0, 6.0, 3.0], (k, X) => {
  for (let i = 0; i < 12; i++) { const y = i * 0.42; k.cyl(X.bark, 0.17 - i * 0.004, 0.44, Math.sin(y * 0.25) * 0.25, y + 0.22, 0, 0, 0, Math.cos(y * 0.25) * 0.06, 9); k.geo(new THREE.TorusGeometry(0.16 - i * 0.004, 0.02, 4, 10), X.bark, Math.sin(y * 0.25) * 0.25, y + 0.4, 0, PI / 2, 0, 0); }
  const tx = Math.sin(5 * 0.25) * 0.25; for (let i = 0; i < 9; i++) { const a = (i / 9) * PI * 2; k.geo(frondGeo(), X.leaf2, tx, 5.1, 0, 0, a, 0); }
  for (let i = 0; i < 5; i++) k.sph(C(0x8a5a2a, 0.7), 0.08, tx + Math.cos(i * 1.3) * 0.15, 4.95, Math.sin(i * 1.3) * 0.15);
}, { cyl: [[0, 0, 0.22, 0, 3]] });
O('bush', 'بوته گل', 'outdoor', 15, [1.0, 0.8, 1.0], (k, X) => { const r = seeded(13), ico = new THREE.IcosahedronGeometry(1, 1); for (let i = 0; i < 6; i++) k.geo(ico, i % 2 ? X.leaf : X.leaf2, (r() - 0.5) * 0.5, 0.3 + r() * 0.2, (r() - 0.5) * 0.5, r(), r(), 0, 0.3 + r() * 0.12); for (let i = 0; i < 14; i++) { const a = r() * 6.3, b = r() * 1.2; k.sph(C([0xe83a5a, 0xffd43a, 0xf29cc0, 0xffffff][i % 4], 0.6), 0.05, Math.cos(a) * Math.sin(b) * 0.48, 0.35 + Math.cos(b) * 0.4, Math.sin(a) * Math.sin(b) * 0.48); } }, { col: [[0, 0, 0.4, 0.4, 0, 0.7]] });
O('bench', 'نیمکت پارک', 'outdoor', 40, [1.8, 0.85, 0.65], (k, X) => {
  const ir = C(0x2a2c30, 0.5, 0.6); for (const x of [-0.75, 0.75]) { bx(k, ir, 0.06, 0.42, 0.5, x, 0, 0.02); k.box(ir, 0.06, 0.45, 0.06, x, 0.62, -0.25, -0.2, 0, 0); bx(k, ir, 0.06, 0.05, 0.45, x, 0.6, 0.02); }
  for (let i = 0; i < 4; i++) bx(k, X.wood, 1.8, 0.04, 0.1, 0, 0.42, -0.17 + i * 0.12); for (let i = 0; i < 3; i++) k.box(X.wood, 1.8, 0.1, 0.03, 0, 0.58 + i * 0.12, -0.25 - i * 0.025, -0.2, 0, 0);
}, { seats: [[-0.45, 0.46, 0.02], [0.45, 0.46, 0.02]], col: [[0, 0, 0.9, 0.3, 0, 0.46], [0, -0.27, 0.9, 0.05, 0, 0.85]] });
O('streetLamp', 'چراغ خیابان', 'light', 70, [0.6, 5.0, 1.6], (k, X) => {
  const g = C(0x2a2c30, 0.45, 0.6); cy(k, g, 0.14, 0.5, 0, 0, 0, 14); cy(k, g, 0.07, 4.5, 0, 0.5, 0, 12); k.geo(new THREE.TorusGeometry(0.5, 0.05, 8, 18, PI / 2), g, 0, 4.6, 0.5, 0, PI / 2, 0);
  bx(k, g, 0.3, 0.12, 0.55, 0, 4.95, 0.95); bx(k, X.lamp, 0.24, 0.03, 0.45, 0, 4.92, 0.95);
}, { cyl: [[0, 0, 0.15, 0, 5]], live: (g) => { const l = glow(g, 0, 4.85, 0.95, 3.2); return () => l(G.night * 0.95); } });
O('trafficLight', 'چراغ راهنمایی', 'outdoor', 120, [0.5, 3.6, 0.5], (k, X) => {
  const g = C(0x2a2c30, 0.45, 0.6); cy(k, g, 0.08, 2.6, 0, 0, 0, 12); bx(k, X.black, 0.36, 0.95, 0.28, 0, 2.6, 0);
  for (let i = 0; i < 3; i++) k.geo(new THREE.CylinderGeometry(0.13, 0.13, 0.2, 14, 1, true, -PI / 2, PI), X.black, 0, 3.35 - i * 0.3, 0.16, PI / 2, 0, 0);
}, { cyl: [[0, 0, 0.12, 0, 3.6]], live: (g, I, X) => {
  const ls = [X.redOn, X.yelOn, X.grnOn].map((m, i) => { const q = new THREE.Mesh(GEO.cyl(18), X.lensOff); q.scale.set(0.11, 0.02, 0.11); q.rotation.x = PI / 2; q.position.set(0, 3.35 - i * 0.3, 0.145); g.add(q); return [q, m]; });
  return (dt, t) => { const c = (t + I.x * 0.37) % 14, on = c < 6 ? 2 : c < 8 ? 1 : 0; ls.forEach(([q, m], i) => { q.material = i === on ? m : X.lensOff; }); };
} });
O('trashBin', 'سطل زباله', 'outdoor', 15, [0.6, 1.0, 0.6], (k, X) => { const g = Pn(0x3f7a4a, 0.5, 0.3); cy(k, g, 0.27, 0.9, 0, 0, 0, 18); cy(k, X.dark, 0.29, 0.06, 0, 0.9, 0, 18); bx(k, X.dark, 0.25, 0.04, 0.06, 0, 0.96, 0); bx(k, X.white, 0.15, 0.15, 0.005, 0, 0.5, 0.27); }, { cyl: [[0, 0, 0.29, 0, 1]], use: (I) => ({ label: 'انداختن آشغال در سطل', go: (p) => doAt(I, p, 1, 'trash', () => { Audio.play('drop'); ui().toast('آفرین! شهر را تمیز نگه داشتی.', 'good', null, 2000); }) }) });
O('fountain', 'فواره', 'outdoor', 300, [3.0, 1.8, 3.0], (k, X) => {
  const st = bmat('marble'); k.geo(ringGeo(1.5, 1.3, 0.55), st, 0, 0, 0); cy(k, st, 1.32, 0.1, 0, 0, 0, 32); cy(k, X.water, 1.3, 0.02, 0, 0.4, 0, 32);
  cy(k, st, 0.18, 1.0, 0, 0.1, 0, 16); cy(k, st, 0.55, 0.1, 0, 1.1, 0, 24); cy(k, X.water, 0.5, 0.02, 0, 1.17, 0, 24); cy(k, st, 0.08, 0.4, 0, 1.2, 0, 12); k.sph(st, 0.1, 0, 1.62, 0);
}, { cyl: [[0, 0, 1.5, 0, 0.55], [0, 0, 0.55, 0.55, 1.6]], use: useEnergy('نوشیدن آب از فواره', 'clean', 2, 6, 'آب خنک نوشیدی.'),
  live: (g, I) => (dt, t, near) => { if (!near) return; for (let i = 0; i < 2; i++) { const c = I.world(0, 1.65, 0); emit.water(c.x, c.y, c.z, rand(-0.6, 0.6), rand(-0.6, 0.6), 0.5); } if (Math.random() < dt * 6) { const a = rand(0, 6.28), c = I.world(Math.cos(a) * 0.5, 1.15, Math.sin(a) * 0.5); emit.water(c.x, c.y, c.z, Math.cos(a) * 1.2, Math.sin(a) * 1.2, 0.15); } } });
O('flag', 'پرچم صنعت شهر', 'outdoor', 60, [1.8, 6.0, 0.3], (k, X) => { cy(k, X.chrome, 0.05, 6.0, -0.8, 0, 0, 12); k.sph(C(0xd8b24a, 0.3, 1), 0.08, -0.8, 6.05, 0); cy(k, X.concrete, 0.25, 0.2, -0.8, 0, 0, 14); }, { cyl: [[-0.8, 0, 0.25, 0, 6]], live: (g, I, X) => {
  const geo = new THREE.PlaneGeometry(1.5, 1.0, 12, 6); const m = new THREE.Mesh(geo, X.flag); m.position.set(-0.8 + 0.75, 5.35, 0); m.castShadow = true; g.add(m);
  const p = geo.attributes.position, base = p.array.slice();
  return (dt, t, near) => { if (!near) return; for (let i = 0; i < p.count; i++) { const x = base[i * 3] + 0.75; p.array[i * 3 + 2] = Math.sin(x * 4 - t * 6) * 0.12 * x + Math.sin(t * 2.3 + base[i * 3 + 1]) * 0.03 * x; p.array[i * 3] = base[i * 3] - x * x * 0.02; } p.needsUpdate = true; geo.computeVertexNormals(); };
} });
O('windTurbine', 'توربین بادی', 'outdoor', 900, [3.0, 12.0, 3.0], (k, X) => { k.cyl(X.white, 0.32, 10.5, 0, 5.25, 0, 0, 0, 0, 18); k.geo(new THREE.CylinderGeometry(0.2, 0.32, 1, 18), X.white, 0, 10.9, 0); bx(k, X.white, 0.5, 0.5, 1.2, 0, 11.2, -0.1); cy(k, X.concrete, 0.8, 0.2, 0, 0, 0, 20); }, { cyl: [[0, 0, 0.4, 0, 12]], live: (g, I, X) => {
  const r = liveGroup('turbRotor', (k, X) => { k.geo(domeGeo(0.3), X.white, 0, 0, 0.1, PI / 2, 0, 0); for (let i = 0; i < 3; i++) { const a = i * PI * 2 / 3; k.box(X.white, 0.26, 4.6, 0.06, Math.sin(a) * 2.4, Math.cos(a) * 2.4, 0, 0, 0.12, -a); } });
  r.position.set(0, 11.45, 0.6); g.add(r); return (dt) => { r.rotation.z -= dt * 0.9; };
} });
O('solar', 'پنل خورشیدی', 'outdoor', 120, [2.0, 1.4, 1.2], (k, X) => { for (const x of [-0.8, 0.8]) { bx(k, X.steel, 0.06, 0.5, 0.06, x, 0, -0.4); bx(k, X.steel, 0.06, 1.1, 0.06, x, 0, 0.4); } k.box(X.solar, 2.0, 0.05, 1.2, 0, 0.85, 0, -0.45, 0, 0); k.box(X.steel, 2.04, 0.03, 1.24, 0, 0.82, 0, -0.45, 0, 0); }, { col: [[0, 0, 1.0, 0.6, 0, 1.3]] });
O('busStop', 'ایستگاه اتوبوس', 'outdoor', 200, [3.0, 2.6, 1.4], (k, X) => {
  const g = C(0x2a2c30, 0.45, 0.6); for (const x of [-1.4, 1.4]) for (const z of [-0.6, 0.6]) bx(k, g, 0.06, 2.4, 0.06, x, 0, z);
  bx(k, X.glass, 2.8, 1.9, 0.02, 0, 0.4, -0.6); bx(k, X.glass, 0.02, 1.9, 1.1, -1.4, 0.4, 0); bx(k, C(0x2f62c0, 0.4, 0.3), 3.1, 0.12, 1.5, 0, 2.4, 0); bx(k, X.white, 1.0, 0.3, 0.02, 0.8, 2.05, 0.63);
  for (let i = 0; i < 3; i++) bx(k, X.wood, 2.2, 0.04, 0.1, 0, 0.45, -0.4 + i * 0.11); for (const x of [-0.9, 0.9]) bx(k, g, 0.05, 0.45, 0.3, x, 0, -0.29);
  bx(k, X.paint1, 0.9, 1.3, 0.01, 1.2 - 2.4, 0.6, -0.585);
}, { seats: [[-0.6, 0.49, -0.29], [0, 0.49, -0.29], [0.6, 0.49, -0.29]], col: [[0, -0.6, 1.45, 0.05, 0, 2.4], [-1.4, 0, 0.05, 0.6, 0, 2.4], [0, -0.29, 1.1, 0.18, 0, 0.49], [0, 0, 1.55, 0.75, 2.4, 2.6], [1.4, 0.6, 0.05, 0.05, 0, 2.4]] });
O('mailbox', 'صندوق پست', 'outdoor', 30, [0.5, 1.3, 0.45], (k, X) => { const o = Pn(0xf08a24, 0.4, 0.3); cy(k, X.dark, 0.05, 0.6, 0, 0, 0, 10); bx(k, o, 0.45, 0.55, 0.4, 0, 0.6, 0); k.geo(new THREE.CylinderGeometry(0.2, 0.2, 0.45, 16, 1, false, 0, PI), o, 0, 1.15, 0, 0, 0, PI / 2); bx(k, X.black, 0.25, 0.03, 0.01, 0, 1.0, 0.205); bx(k, X.white, 0.2, 0.1, 0.005, 0, 0.8, 0.205); }, { col: [[0, 0, 0.23, 0.2, 0, 1.3]] });
O('hydrant', 'شیر آتش‌نشانی', 'outdoor', 30, [0.45, 0.8, 0.45], (k, X) => { const r = Pn(0xd21f1f, 0.35, 0.3); cy(k, r, 0.12, 0.6, 0, 0, 0, 14); k.sph(r, 0.12, 0, 0.6, 0); cy(k, r, 0.04, 0.08, 0, 0.72, 0, 8); cyx(k, r, 0.05, 0.36, 0, 0.42, 0, 10); cyz(k, r, 0.06, 0.2, 0, 0.42, 0.1, 10); cy(k, r, 0.16, 0.05, 0, 0.05, 0, 14); }, { cyl: [[0, 0, 0.17, 0, 0.8]] });
O('bike', 'دوچرخه', 'outdoor', 40, [0.5, 1.0, 1.7], (k, X) => {
  const r = Pn(0x2f9a8a, 0.4, 0.4); for (const z of [-0.55, 0.55]) { k.geo(new THREE.TorusGeometry(0.33, 0.025, 8, 28), X.rubber, 0, 0.35, z, 0, PI / 2, 0); for (let i = 0; i < 6; i++) k.box(X.chrome, 0.005, 0.64, 0.005, 0, 0.35, z, i * PI / 6, 0, 0); }
  k.rod(r, 0, 0.35, -0.55, 0, 0.75, -0.1, 0.02); k.rod(r, 0, 0.35, -0.55, 0, 0.4, 0.05, 0.02); k.rod(r, 0, 0.4, 0.05, 0, 0.75, -0.1, 0.02); k.rod(r, 0, 0.4, 0.05, 0, 0.8, 0.45, 0.02); k.rod(r, 0, 0.75, -0.1, 0, 0.8, 0.45, 0.02); k.rod(X.chrome, 0, 0.8, 0.45, 0, 0.35, 0.55, 0.018);
  bx(k, X.black, 0.1, 0.05, 0.25, 0, 0.8, -0.12); k.rod(X.black, -0.25, 0.95, 0.42, 0.25, 0.95, 0.42, 0.015); k.rod(X.chrome, 0, 0.8, 0.45, 0, 0.95, 0.42, 0.015); cyx(k, X.dark, 0.07, 0.02, 0, 0.4, 0.05, 14);
}, { col: [[0, 0, 0.15, 0.85, 0, 1.0]] });
O('umbrella', 'میز و سایبان', 'outdoor', 90, [2.4, 2.5, 2.4], (k, X) => {
  cy(k, X.white, 0.45, 0.03, 0, 0.72, 0, 24); cy(k, X.white, 0.04, 0.72, 0, 0, 0, 10); cy(k, X.white, 0.3, 0.03, 0, 0, 0, 18); cy(k, X.chrome, 0.02, 1.7, 0, 0.75, 0, 8);
  const sh = new THREE.ConeGeometry(1.2, 0.5, 8, 1, true); k.geo(sh, new THREE.MeshStandardMaterial({ color: 0xc8322e, roughness: 0.8, side: THREE.DoubleSide }), 0, 2.25, 0);
  for (let i = 0; i < 4; i++) { const a = i * PI / 2, x = Math.cos(a) * 0.8, z = Math.sin(a) * 0.8; bx(k, X.white, 0.4, 0.04, 0.4, x, 0.44, z); for (const dx of [-0.17, 0.17]) for (const dz of [-0.17, 0.17]) bx(k, X.white, 0.03, 0.44, 0.03, x + dx, 0, z + dz); }
}, { seats: [[0.8, 0.48, 0], [-0.8, 0.48, 0], [0, 0.48, 0.8], [0, 0.48, -0.8]], col: [[0, 0, 0.45, 0.45, 0, 0.75]] });
O('bbq', 'باربیکیو', 'outdoor', 80, [0.9, 1.0, 0.6], (k, X) => {
  bx(k, X.black, 0.8, 0.3, 0.45, 0, 0.6, 0); for (const [x, z] of [[-0.35, -0.18], [0.35, -0.18], [-0.35, 0.18], [0.35, 0.18]]) bx(k, X.dark, 0.04, 0.6, 0.04, x, 0, z); bx(k, X.ember, 0.72, 0.04, 0.38, 0, 0.85, 0);
  for (let i = 0; i < 10; i++) bx(k, X.chrome, 0.72, 0.01, 0.01, 0, 0.92, -0.18 + i * 0.04); for (let i = 0; i < 4; i++) { cyx(k, X.chrome, 0.004, 0.9, 0, 0.95, -0.12 + i * 0.08, 6); for (let j = 0; j < 4; j++) bx(k, C(0x7a3a1a, 0.7), 0.06, 0.04, 0.04, -0.25 + j * 0.12, 0.94, -0.12 + i * 0.08); }
}, { use: useEnergy('کباب کردن و خوردن', 'panel', 4, 35, 'کباب خوشمزه‌ای خوردی!'), live: (g, I) => (dt, t, near) => { if (near && Math.random() < dt * 6) { const c = I.world(rand(-0.3, 0.3), 1.0, 0); emit.smoke(c.x, c.y, c.z, 0.25); } } });
O('dish', 'دیش ماهواره', 'outdoor', 50, [1.0, 1.4, 1.0], (k, X) => { cy(k, X.dark, 0.04, 0.9, 0, 0, 0, 8); bx(k, X.dark, 0.5, 0.04, 0.5, 0, 0, 0); k.geo(dishGeo(), X.white, 0, 1.05, 0.05, -0.6, 0, 0); k.rod(X.dark, 0, 0.9, 0.1, 0, 1.25, 0.45, 0.012); bx(k, X.dark, 0.06, 0.08, 0.08, 0, 1.22, 0.45); }, { cyl: [[0, 0, 0.3, 0, 1.4]] });

// ================================================================== FUN
O('swing', 'تاب', 'fun', 120, [2.2, 2.3, 1.4], (k, X) => {
  const r = Pn(0xc8322e, 0.4, 0.3); for (const x of [-1.05, 1.05]) { k.rod(r, x, 0, -0.6, x, 2.2, 0, 0.04); k.rod(r, x, 0, 0.6, x, 2.2, 0, 0.04); } cyx(k, r, 0.05, 2.2, 0, 2.2, 0, 12);
}, { col: [[-1.05, 0, 0.06, 0.65, 0, 2.2], [1.05, 0, 0.06, 0.65, 0, 2.2]], seats: [[-0.45, 0.5, 0.0], [0.45, 0.5, 0.0]], live: (g, I, X) => {
  const ps = [-0.45, 0.45].map((x, i) => { const p = liveGroup('swingSeat', (k, X) => { k.rod(X.chrome, -0.2, 0, 0, -0.2, -1.65, 0, 0.008); k.rod(X.chrome, 0.2, 0, 0, 0.2, -1.65, 0, 0.008); k.box(X.rubber, 0.5, 0.04, 0.22, 0, -1.67, 0); }); p.position.set(x, 2.15, 0); g.add(p); return p; });
  return (dt, t) => { ps.forEach((p, i) => { const s = I.st.sitters && I.st.sitters[i]; p.rotation.x = s ? Math.sin(t * 2.2) * 0.5 : Math.sin(t * 1.3 + i) * 0.04; }); };
} });
O('slide', 'سرسره', 'fun', 160, [0.9, 2.2, 3.6], (k, X) => {
  const y = Pn(0xf2c21a, 0.4, 0.3), b = Pn(0x2f62c0, 0.4, 0.3);
  for (const x of [-0.4, 0.4]) { k.rod(b, x, 0, -1.6, x, 2.1, -1.2, 0.03); for (let i = 0; i < 6; i++) bx(k, b, 0.76, 0.03, 0.05, 0, 0.3 + i * 0.3, -1.57 + i * 0.065); }
  bx(k, b, 0.9, 0.06, 0.6, 0, 1.6, -1.0); for (const x of [-0.42, 0.42]) { bx(k, b, 0.04, 1.6, 0.04, x, 0, -0.75); bx(k, y, 0.04, 0.5, 0.6, x, 1.66, -1.0); }
  const L = Math.hypot(1.6, 2.4), a = Math.atan2(1.6, 2.4); k.box(y, 0.7, 0.04, L, 0, 0.82, 0.45, a, 0, 0); for (const x of [-0.37, 0.37]) k.box(y, 0.04, 0.18, L, x, 0.9, 0.45, a, 0, 0);
}, { col: [[0, -1.3, 0.45, 0.4, 0, 1.66], [0, 0.45, 0.4, 1.2, 0, 0.5]] });
O('seesaw', 'الاکلنگ', 'fun', 70, [0.6, 1.0, 3.2], (k, X) => { const b = Pn(0x3f9a4e, 0.4, 0.3); k.geo(new THREE.CylinderGeometry(0.05, 0.25, 0.45, 4), b, 0, 0.22, 0, 0, PI / 4, 0); }, { col: [[0, 0, 0.2, 0.2, 0, 0.45]], live: (g, I, X) => {
  const p = liveGroup('seesawBeam', (k, X) => { const r = Pn(0xc8322e, 0.4, 0.3); k.box(X.wood, 0.3, 0.05, 3.0, 0, 0.03, 0); for (const z of [-1.3, 1.3]) { k.box(r, 0.34, 0.06, 0.3, 0, 0.06, z); k.rod(X.chrome, -0.12, 0.05, z - 0.2 * Math.sign(z), -0.12, 0.28, z - 0.2 * Math.sign(z), 0.012); k.rod(X.chrome, 0.12, 0.05, z - 0.2 * Math.sign(z), 0.12, 0.28, z - 0.2 * Math.sign(z), 0.012); k.rod(X.chrome, -0.12, 0.28, z - 0.2 * Math.sign(z), 0.12, 0.28, z - 0.2 * Math.sign(z), 0.012); } });
  p.position.y = 0.45; g.add(p); return (dt, t) => { p.rotation.x = Math.sin(t * 1.4) * 0.22; };
} });
O('hoop', 'حلقه بسکتبال', 'fun', 110, [1.2, 3.4, 1.4], (k, X) => {
  const g = C(0x2a2c30, 0.45, 0.6); cy(k, X.concrete, 0.3, 0.1, 0, 0, -0.5, 16); cy(k, g, 0.07, 3.0, 0, 0, -0.5, 12); k.rod(g, 0, 2.9, -0.5, 0, 3.0, -0.12, 0.05);
  bx(k, X.white, 1.2, 0.8, 0.04, 0, 2.7, -0.1); bx(k, C(0xc8322e), 0.45, 0.3, 0.005, 0, 2.82, -0.078); bx(k, X.white, 0.37, 0.24, 0.006, 0, 2.85, -0.076);
  k.geo(new THREE.TorusGeometry(0.23, 0.012, 6, 24), C(0xf04a1a, 0.4, 0.4), 0, 3.05, 0.17, PI / 2, 0, 0); k.geo(new THREE.CylinderGeometry(0.23, 0.15, 0.4, 12, 3, true), new THREE.MeshStandardMaterial({ color: 0xffffff, wireframe: true }), 0, 2.85, 0.17);
}, { col: [[0, -0.5, 0.12, 0.12, 0, 3], [0, -0.1, 0.6, 0.03, 2.7, 3.5]], use: (I) => ({ label: 'پرتاب توپ بسکتبال', go: (p) => { const c = I.world(0, 3.05, 0.17); p.startWork({ pos: p.pos.clone(), look: new THREE.Vector3(c.x, c.y, c.z), onDone: () => { const ok = Math.random() < 0.55; if (ok) { Audio.play('complete'); emit.confetti(c.x, c.y, c.z); ui().toast('گل! توپ رفت توی حلقه!', 'good', null, 2000); p.doEmote('cheer'); } else { Audio.play('deny'); ui().toast('ای بابا! نزدیک بود. دوباره امتحان کن.', '', null, 1800); } } }, 0.9, 'sack'); } }) });
O('goal', 'دروازه فوتبال', 'fun', 90, [3.0, 2.0, 1.2], (k, X) => {
  for (const x of [-1.5, 1.5]) { cy(k, X.white, 0.05, 2.0, x, 0, 0.5, 10); k.rod(X.white, x, 2.0, 0.5, x, 0, -0.6, 0.03); } cyx(k, X.white, 0.05, 3.1, 0, 2.0, 0.5, 10); cyx(k, X.white, 0.03, 3.0, 0, 0.02, -0.6, 8);
  const net = new THREE.MeshStandardMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.7 }); k.geo(netGeo(), net, 0, 0, 0); k.sph(C(0xf8f8f8, 0.5), 0.11, 0.5, 0.11, 1.4);
}, { col: [[-1.5, 0.5, 0.06, 0.06, 0, 2], [1.5, 0.5, 0.06, 0.06, 0, 2], [0, -0.6, 1.5, 0.05, 0, 0.3]] });
O('pingpong', 'میز پینگ‌پنگ', 'fun', 140, [2.8, 0.95, 1.6], (k, X) => {
  bx(k, C(0x1f5f8f, 0.4), 2.74, 0.04, 1.52, 0, 0.72, 0); bx(k, X.white, 2.74, 0.002, 0.03, 0, 0.761, 0); bx(k, X.white, 0.02, 0.002, 1.52, -1.36, 0.761, 0); bx(k, X.white, 0.02, 0.002, 1.52, 1.36, 0.761, 0);
  for (const z of [-0.75, 0.75]) { bx(k, X.white, 2.74, 0.002, 0.02, 0, 0.761, z); } bx(k, new THREE.MeshStandardMaterial({ color: 0x111111, wireframe: true }), 0.01, 0.15, 1.7, 0, 0.76, 0); cyz(k, X.black, 0.01, 1.7, 0, 0.91, 0, 6);
  for (const x of [-1.1, 1.1]) for (const z of [-0.6, 0.6]) bx(k, X.dark, 0.05, 0.72, 0.05, x, 0, z); k.sph(C(0xffffff, 0.3), 0.02, 0.5, 0.78, 0.3); cyz(k, C(0xc8322e), 0.08, 0.01, -0.8, 0.77, -0.4, 16);
}, { use: (I) => ({ label: 'بازی پینگ‌پنگ', go: (p) => doAt(I, p, 4, 'wrench', () => { Audio.play('complete'); ui().toast('بازی خوبی بود! ۱۱ به ۹ بردی.', 'good', null, 2400); energy(-3); }) }) });
O('arcade', 'دستگاه بازی', 'fun', 200, [0.75, 1.85, 0.8], (k, X) => {
  const p = Pn(0x5a2f9a, 0.4, 0.3); bx(k, p, 0.75, 1.0, 0.7, 0, 0, -0.05); bx(k, p, 0.75, 0.85, 0.5, 0, 1.0, -0.15); bx(k, X.black, 0.7, 0.1, 0.3, 0, 0.95, 0.2, 0.3, 0, 0);
  k.sph(C(0xc8322e, 0.3), 0.03, -0.15, 1.08, 0.22); cy(k, X.black, 0.01, 0.06, -0.15, 1.02, 0.22, 8); for (let i = 0; i < 4; i++) cy(k, C([0xffc21a, 0x30a0ff, 0x30ff70, 0xff4060][i], 0.3), 0.022, 0.015, 0.05 + (i % 2) * 0.08, 1.03, 0.18 + Math.floor(i / 2) * 0.07, 12);
  bx(k, X.neonSign, 0.7, 0.16, 0.02, 0, 1.7, 0.11); bx(k, X.dark, 0.2, 0.1, 0.01, 0, 0.5, 0.305);
}, { use: (I) => ({ label: 'بازی با دستگاه (۲ سکه)', go: (p) => { if (!pay(2)) return; doAt(I, p, 4, 'type', () => { Audio.play('complete'); ui().toast('رکورد جدید زدی!', 'good', null, 2000); }); } }), live: (g, I, X) => { const s = screen(g, X, 'game', 0.6, 0.45, 0, 1.4, 0.11, 0, -0.2); return () => s(true); } });
O('trampoline', 'ترامپولین', 'fun', 160, [2.4, 0.6, 2.4], (k, X) => {
  k.geo(new THREE.TorusGeometry(1.15, 0.06, 8, 36), C(0x2f62c0, 0.4), 0, 0.55, 0, PI / 2, 0, 0); cy(k, X.black, 1.08, 0.02, 0, 0.53, 0, 36);
  for (let i = 0; i < 6; i++) { const a = i * PI / 3; cy(k, X.steel, 0.025, 0.55, Math.cos(a) * 1.12, 0, Math.sin(a) * 1.12, 8); }
}, { col: [[0, 0, 1.15, 1.15, 0, 0.55]], tramp: true });
O('treadmill', 'تردمیل', 'fun', 180, [0.8, 1.4, 1.8], (k, X) => {
  bx(k, X.dark, 0.8, 0.18, 1.8, 0, 0, 0); bx(k, X.rubber, 0.6, 0.02, 1.6, 0, 0.18, 0); for (const x of [-0.36, 0.36]) { k.rod(X.dark, x, 0.18, -0.7, x, 1.3, -0.85, 0.025); bx(k, X.dark, 0.04, 0.04, 0.5, x, 1.0, -0.55); }
  bx(k, X.dark, 0.7, 0.3, 0.1, 0, 1.25, -0.88, -0.4, 0, 0); bx(k, X.black, 0.3, 0.15, 0.01, 0, 1.3, -0.82, -0.4, 0, 0);
}, { col: [[0, 0, 0.4, 0.9, 0, 0.2]], use: useEnergy('ورزش با تردمیل', 'dance', 4, 10, 'ورزش کردی و سرحال شدی!') });
O('dumbbells', 'وزنه و نیمکت', 'fun', 90, [1.4, 1.2, 1.4], (k, X) => {
  bx(k, X.seatBlue, 0.32, 0.08, 1.2, 0, 0.42, 0); for (const z of [-0.45, 0.45]) bx(k, X.dark, 0.3, 0.42, 0.06, 0, 0, z);
  for (const x of [-0.45, 0.45]) { bx(k, X.dark, 0.05, 1.2, 0.05, x, 0, -0.5); bx(k, X.dark, 0.1, 0.04, 0.12, x, 1.0, -0.45); }
  cyx(k, X.chrome, 0.015, 1.4, 0, 1.06, -0.43, 8); for (const x of [-0.6, 0.6]) cyx(k, X.black, 0.16, 0.06, x, 1.06, -0.43, 18);
}, { seats: [[0, 0.5, 0.2]], col: [[0, 0, 0.18, 0.6, 0, 0.5]] });

// ================================================================== LIGHT & DECOR
O('floorLamp', 'آباژور ایستاده', 'light', 40, [0.45, 1.7, 0.45], (k, X) => { cy(k, X.dark, 0.16, 0.03, 0, 0, 0, 18); cy(k, X.chrome, 0.015, 1.4, 0, 0.03, 0, 8); k.geo(shadeGeo(), C(0xf2e6c8, 0.9), 0, 1.45, 0, 0, 0, 0, 1.4); k.sph(X.lamp, 0.05, 0, 1.5, 0); }, { cyl: [[0, 0, 0.17, 0, 1.7]], use: useToggle('خاموش کردن چراغ', 'روشن کردن چراغ'), live: (g, I) => { const l = glow(g, 0, 1.52, 0, 1.4); return () => l(I.st.on ? 0 : 0.3 + G.night * 0.7); } });
O('wallLamp', 'چراغ دیواری', 'light', 25, [0.25, 0.35, 0.25], (k, X) => { bx(k, C(0xc9a24a, 0.3, 0.9), 0.1, 0.16, 0.03, 0, 0.05, -0.11); k.rod(C(0xc9a24a, 0.3, 0.9), 0, 0.13, -0.1, 0, 0.18, 0.02, 0.01); k.geo(shadeGeo(), new THREE.MeshStandardMaterial({ color: 0xfff1d6, emissive: 0xffd28a, emissiveIntensity: 0.4, roughness: 0.6 }), 0, 0.18, 0.02, 0, 0, 0, 0.6); }, { mount: 'wall', col: false, live: (g) => { const l = glow(g, 0, 0.26, 0.04, 0.9); return () => l(0.25 + G.night * 0.75); } });
O('neon', 'تابلو نئون صنعت شهر', 'light', 120, [1.6, 0.5, 0.08], (k, X) => { bx(k, X.black, 1.6, 0.48, 0.04, 0, 0, -0.02); bx(k, X.neonSign, 1.5, 0.4, 0.01, 0, 0.04, 0.005); }, { mount: 'wall', col: false, live: (g, I, X) => { const l = glow(g, 0, 0.25, 0.1, 2.4, 0xff60c0); return (dt, t) => l(0.25 + G.night * 0.5 * (Math.sin(t * 23) > -0.9 ? 1 : 0.2)); } });
O('spotlight', 'پروژکتور', 'light', 70, [0.5, 1.8, 0.5], (k, X) => { for (let i = 0; i < 3; i++) { const a = i * PI * 2 / 3; k.rod(X.dark, Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3, 0, 1.4, 0, 0.015); } k.geo(new THREE.CylinderGeometry(0.16, 0.12, 0.3, 16), X.black, 0, 1.55, 0.05, -0.9 + PI / 2, 0, 0); cyz(k, X.lamp, 0.15, 0.01, 0, 1.62, 0.18, 18); }, { cyl: [[0, 0, 0.32, 0, 1.8]], live: (g) => { const l = glow(g, 0, 1.64, 0.25, 2.2, 0xffffff); return () => l(0.15 + G.night * 0.85); } });
O('statue', 'مجسمه', 'light', 250, [1.0, 2.6, 1.0], (k, X) => {
  const st = bmat('marble'), bz = C(0x8a6a3a, 0.35, 0.9); bx(k, st, 0.9, 0.9, 0.9, 0, 0, 0); bx(k, st, 1.0, 0.08, 1.0, 0, 0.9, 0); bx(k, st, 1.0, 0.08, 1.0, 0, 0, 0);
  k.geo(new THREE.CapsuleGeometry(0.16, 0.6, 4, 12), bz, 0, 1.6, 0); k.sph(bz, 0.12, 0, 2.15, 0); for (const x of [-0.08, 0.08]) k.cyl(bz, 0.06, 0.6, x, 1.2, 0, 0, 0, 0, 8);
  k.rod(bz, -0.18, 1.85, 0, -0.35, 2.3, 0.05, 0.04); k.rod(bz, 0.18, 1.85, 0, 0.28, 1.5, 0.15, 0.04); k.geo(new THREE.TorusGeometry(0.12, 0.03, 8, 16), bz, 0, 2.2, 0, PI / 2, 0, 0, 1);
  bx(k, C(0xc9a24a, 0.3, 1), 0.5, 0.1, 0.01, 0, 0.5, 0.455);
});
O('plantBox', 'گلدان شمعدانی', 'light', 20, [0.8, 0.45, 0.3], (k, X) => { bx(k, C(0xb85a3a, 0.8), 0.8, 0.22, 0.3, 0, 0, 0); bx(k, M.dirt, 0.74, 0.02, 0.24, 0, 0.2, 0); const r = seeded(5), ico = new THREE.IcosahedronGeometry(1, 0); for (let i = 0; i < 7; i++) k.geo(ico, X.leaf2, -0.3 + i * 0.1, 0.26, (r() - 0.5) * 0.1, r(), r(), 0, 0.07); for (let i = 0; i < 10; i++) k.sph(C(0xe83a5a, 0.6), 0.03, -0.33 + r() * 0.66, 0.3 + r() * 0.1, (r() - 0.5) * 0.16); }, { col: [[0, 0, 0.4, 0.15, 0, 0.3]] });
O('flowerVase', 'گلدان رومیزی', 'light', 10, [0.25, 0.5, 0.25], (k, X) => { k.geo(vaseGeo(), new THREE.MeshStandardMaterial({ color: 0x2f62c0, roughness: 0.15, metalness: 0.1 }), 0, 0, 0); for (let i = 0; i < 6; i++) { const a = i * 1.05; k.rod(X.leaf2, 0, 0.2, 0, Math.cos(a) * 0.08, 0.42, Math.sin(a) * 0.08, 0.005); k.sph(C([0xe83a5a, 0xffd43a, 0xffffff][i % 3], 0.6), 0.035, Math.cos(a) * 0.08, 0.44, Math.sin(a) * 0.08); } }, { col: false });
O('carpetSmall', 'گلیم', 'light', 30, [1.2, 0.02, 1.8], (k, X) => bx(k, X.rug, 1.2, 0.012, 1.8, 0, 0, 0), { col: false, flat: true });

// ================================================================== COOL & MAGIC
const neonC = new Map();
const NE = (hex, i = 1.6) => { const key = hex + '_' + i; if (!neonC.has(key)) neonC.set(key, new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: i, roughness: 0.3 })); return neonC.get(key); };
const shared = (g) => { g.userData.shared = true; return g; };
function chevron(k, m, y, z) { bx(k, m, 0.4, 0.025, 0.09, -0.13, y, z, 0, -0.67, 0); bx(k, m, 0.4, 0.025, 0.09, 0.13, y, z, 0, 0.67, 0); }
// a coloured light that can be moved around
function spot(g, color, s) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: M.glowSprite.map, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 }));
  sp.scale.setScalar(s); sp.userData.ownMat = true; g.add(sp); return sp;
}
O('teleport', 'تله‌پورت جادویی', 'cool', 300, [1.6, 0.2, 1.6], (k, X) => {
  cy(k, X.dark, 0.8, 0.12, 0, 0, 0, 40); cy(k, C(0x30343c, 0.35, 0.7), 0.74, 0.06, 0, 0.12, 0, 40);
  k.geo(new THREE.TorusGeometry(0.72, 0.035, 8, 48), NE(0x38e8ff), 0, 0.17, 0, PI / 2, 0, 0);
  cy(k, NE(0x1a8cff, 0.9), 0.5, 0.02, 0, 0.18, 0, 40);
  for (let i = 0; i < 8; i++) { const a = (i * PI) / 4; bx(k, NE(0x9a5cff, 1.2), 0.16, 0.03, 0.07, Math.cos(a) * 0.62, 0.15, Math.sin(a) * 0.62, 0, -a, 0); }
}, { col: [[0, 0, 0.78, 0.78, 0, 0.2]], tele: true, live: (g, I) => {
  const ring = (r, hex) => { const m = new THREE.Mesh(once('tpRing' + r, () => shared(new THREE.TorusGeometry(r, 0.022, 6, 48))), NE(hex, 2.2)); m.rotation.x = PI / 2; g.add(m); return m; };
  const r1 = ring(0.6, 0x38e8ff), r2 = ring(0.45, 0xb070ff), r3 = ring(0.3, 0x38e8ff), s = spot(g, 0x50c0ff, 2.4);
  return (dt, t, near) => {
    r1.position.y = 0.45 + Math.sin(t * 2) * 0.22; r2.position.y = 1.05 + Math.sin(t * 2 + 1.6) * 0.28; r3.position.y = 1.6 + Math.sin(t * 2 + 3.1) * 0.25;
    r1.rotation.y = Math.sin(t * 1.3) * 0.25; r2.rotation.y = Math.sin(t * 1.1 + 1) * 0.3;
    s.position.y = 0.6; s.material.opacity = 0.45 + Math.sin(t * 4) * 0.15;
    if (near && Math.random() < dt * 22) { const a = Math.random() * PI * 2, rr = Math.random() * 0.62, c = I.world(Math.cos(a) * rr, 0.2, Math.sin(a) * rr); FX.add.spawn(c.x, c.y, c.z, 0, 1 + Math.random() * 1.5, 0, 1.3, 0.16, 0.02, 0.4, 0.85, 1, 0.9, 0.5, -0.5); }
  };
} });
O('jumpPad', 'سکوی پرتاب', 'cool', 220, [1.4, 0.3, 1.4], (k, X) => {
  bx(k, X.hazard, 1.4, 0.22, 1.4, 0, 0, 0); bx(k, C(0x22262c, 0.4, 0.5), 1.2, 0.06, 1.2, 0, 0.22, 0);
  for (let i = 0; i < 3; i++) chevron(k, NE(0x40ff70, 1.5), 0.28, -0.32 + i * 0.3);
  for (const [x, z] of [[-0.62, -0.62], [0.62, -0.62], [-0.62, 0.62], [0.62, 0.62]]) cy(k, X.chrome, 0.04, 0.04, x, 0.22, z, 10);
}, { col: [[0, 0, 0.7, 0.7, 0, 0.28]], tramp: 19, push: 11, live: (g) => { const s = spot(g, 0x50ff80, 1.9); s.position.y = 0.45; return (dt, t) => { s.material.opacity = 0.25 + 0.4 * Math.max(0, Math.sin(t * 5)); }; } });
O('elevator', 'آسانسور', 'cool', 600, [2.0, 3.2, 2.0], (k, X) => {
  const H = 3.2, fr = Pn(0x3a4048, 0.35, 0.6);
  for (const [x, z] of [[-0.95, -0.95], [0.95, -0.95], [-0.95, 0.95], [0.95, 0.95]]) bx(k, fr, 0.1, H, 0.1, x, 0, z);
  bx(k, X.glass, 1.8, H - 0.2, 0.03, 0, 0.05, -0.96); for (const x of [-0.96, 0.96]) bx(k, X.glass, 0.03, H - 0.2, 1.8, x, 0.05, 0);
  bx(k, fr, 2.0, 0.15, 2.0, 0, H - 0.15, 0); bx(k, X.hazard, 2.0, 0.015, 0.14, 0, H, 0.93); bx(k, fr, 2.0, 0.06, 2.0, 0, 0, 0);
  for (const x of [-0.85, 0.85]) bx(k, C(0x15171a, 0.4, 0.6), 0.05, H - 0.3, 0.05, x, 0.1, -0.88);
  bx(k, NE(0xffd23a, 1.2), 0.5, 0.1, 0.02, 0, H - 0.42, 0.99);
}, { reachTop: true, col: [[-0.95, -0.95, 0.05, 0.05, 0, 3.2], [0.95, -0.95, 0.05, 0.05, 0, 3.2], [-0.95, 0.95, 0.05, 0.05, 0, 3.2], [0.95, 0.95, 0.05, 0.05, 0, 3.2], [0, -0.96, 0.95, 0.03, 0, 3.2], [-0.96, 0, 0.03, 0.95, 0, 3.2], [0.96, 0, 0.03, 0.95, 0, 3.2], [0, 0, 1.0, 1.0, 3.05, 3.2], [0, 0, 1.0, 1.0, 0, 0.06]],
use: (I) => { if (I.st.busy) return null; const top = G.player.pos.y > I.y + I.size[1] * 0.6; return { label: top ? 'پایین رفتن با آسانسور' : 'بالا رفتن با آسانسور', go: (p) => G.builder.ride(I, p, !top) }; },
live: (g, I) => {
  const cab = liveGroup('liftCab', (k, X) => {
    bx(k, C(0x6a7078, 0.4, 0.6), 1.7, 0.05, 1.7, 0, 0, 0);
    for (const x of [-0.82, 0.82]) { k.rod(X.chrome, x, 0.05, -0.8, x, 1.0, -0.8, 0.02); k.rod(X.chrome, x, 1.0, -0.8, x, 1.0, 0.8, 0.02); k.rod(X.chrome, x, 0.05, 0.8, x, 1.0, 0.8, 0.02); }
    bx(k, X.dark, 0.25, 0.4, 0.05, 0.62, 0.8, -0.78); bx(k, NE(0x40ff70, 1.4), 0.06, 0.06, 0.02, 0.62, 1.08, -0.75); bx(k, NE(0xff4040, 1.4), 0.06, 0.06, 0.02, 0.62, 0.92, -0.75);
  });
  g.add(cab);
  return () => { cab.position.y = 0.06 + Math.max(0, I.st.cab || 0) / I.sy; };
} });
O('fireworks', 'آتش‌بازی', 'cool', 150, [0.8, 0.7, 0.8], (k, X) => {
  bx(k, C(0x8a1a1a, 0.5), 0.8, 0.35, 0.8, 0, 0, 0); bx(k, C(0xffd23a, 0.5), 0.82, 0.05, 0.82, 0, 0.3, 0);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { cy(k, C([0xe83a5a, 0x3a8ae8, 0x3ae87a, 0xffd23a][(i + j) % 4], 0.4), 0.09, 0.3, -0.24 + i * 0.24, 0.35, -0.24 + j * 0.24, 12); cy(k, X.black, 0.07, 0.01, -0.24 + i * 0.24, 0.65, -0.24 + j * 0.24, 12); }
}, { use: (I) => ({ label: I.st.fireT > G.t ? 'آتش‌بازی در جریان است!' : 'آتش‌بازی کن!', go: () => G.builder.fireworks(I) }) });
O('danceFloor', 'سکوی رقص نورانی', 'cool', 250, [3.0, 0.15, 3.0], (k, X) => {
  bx(k, X.dark, 3.0, 0.1, 3.0, 0, 0, 0);
  for (const s of [-1, 1]) { bx(k, X.chrome, 3.04, 0.05, 0.05, 0, 0.1, s * 1.5); bx(k, X.chrome, 0.05, 0.05, 3.04, s * 1.5, 0.1, 0); }
}, { col: [[0, 0, 1.5, 1.5, 0, 0.15]], use: (I) => ({ label: 'رقصیدن روی سکو', go: (p) => { p.doEmote('dance'); const c = I.center(); emit.confetti(c.x, c.y + 2.2, c.z); Audio.play('complete'); } }), live: (g) => {
  const n = 5, s = 3 / n, tiles = [], geo = once('danceTile', () => { const b = new THREE.BoxGeometry(1, 0.05, 1); b.translate(0, 0.025, 0); return shared(b); });
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const m = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffffff, emissiveIntensity: 1, roughness: 0.2, metalness: 0.2 }); const t = new THREE.Mesh(geo, m); t.scale.set(s - 0.05, 1, s - 0.05); t.position.set(-1.5 + s * (i + 0.5), 0.1, -1.5 + s * (j + 0.5)); t.userData.ownMat = true; g.add(t); tiles.push({ m, i, j }); }
  const pal = [0xff2a6a, 0x2affd0, 0xffe02a, 0x6a4aff, 0x2a8aff, 0xff8a2a];
  let acc = 1, step = 0;
  return (dt) => {
    acc += dt; if (acc < 0.28) return; acc = 0; step++;
    const mode = Math.floor(step / 16) % 3;
    for (const q of tiles) {
      const k = mode === 0 ? q.i + q.j + step : mode === 1 ? Math.abs(q.i - 2) + Math.abs(q.j - 2) - step : (q.i * 3 + q.j * 5 + step * 7) % 11;
      q.m.emissive.setHex(pal[((k % pal.length) + pal.length) % pal.length]); q.m.emissiveIntensity = (k & 1) ? 1.5 : 0.35;
    }
  };
} });
O('discoBall', 'توپ دیسکو', 'cool', 120, [0.6, 0.9, 0.6], (k, X) => { k.rod(X.chrome, 0, 0.9, 0, 0, 0.58, 0, 0.008); cy(k, X.chrome, 0.07, 0.04, 0, 0.86, 0, 12); }, { mount: 'ceil', col: [], use: useToggle('روشن کردن توپ دیسکو', 'خاموش کردن توپ دیسکو'), live: (g, I) => {
  if (I.st.on === undefined) I.st.on = true;
  const mat = once('discoMat', () => new THREE.MeshStandardMaterial({ color: 0xe8e8f0, metalness: 1, roughness: 0.12, flatShading: true, emissive: 0x222230 }));
  const ball = new THREE.Mesh(once('discoBall', () => shared(new THREE.IcosahedronGeometry(0.28, 2))), mat); ball.position.y = 0.3; g.add(ball);
  const sp = [0xff3a7a, 0x3affd0, 0xffe03a, 0x7a5aff, 0x3a8aff].map((c) => spot(g, c, 0.9));
  return (dt, t) => {
    const on = I.st.on; ball.rotation.y = t * (on ? 0.9 : 0);
    sp.forEach((s, i) => { const a = t * 1.4 + (i * PI * 2) / sp.length; s.visible = on; s.position.set(Math.cos(a) * 0.55, 0.3 + Math.sin(t * 2.3 + i) * 0.18, Math.sin(a) * 0.55); s.material.opacity = 0.55 + 0.3 * Math.sin(t * 6 + i); });
  };
} });
O('fountainBig', 'فواره موزیکال', 'cool', 400, [3.0, 0.6, 3.0], (k, X) => {
  cy(k, X.marble, 1.5, 0.5, 0, 0, 0, 40); cy(k, X.aqWater, 1.35, 0.06, 0, 0.42, 0, 40); cy(k, X.marble, 0.2, 0.55, 0, 0, 0, 16);
  for (let i = 0; i < 8; i++) { const a = (i * PI) / 4; cy(k, NE([0xff3a7a, 0x3affd0, 0xffe03a, 0x7a5aff][i % 4], 1.2), 0.06, 0.04, Math.cos(a) * 1.05, 0.46, Math.sin(a) * 1.05, 10); }
}, { cyl: [[0, 0, 1.5, 0, 0.5]], live: (g, I) => {
  const cols = [[1, 0.3, 0.5], [0.3, 1, 0.85], [1, 0.9, 0.3], [0.5, 0.4, 1]];
  return (dt, t, near) => {
    if (!near) return;
    const beat = 0.6 + 0.4 * Math.abs(Math.sin(t * 2.2));
    for (let n = 0; n < 3; n++) { const c = I.world(0, 0.55, 0); FX.smoke.spawn(c.x, c.y, c.z, (Math.random() - 0.5) * 0.6, 7 * beat + Math.random(), (Math.random() - 0.5) * 0.6, 1.1, 0.12, 0.35, 0.8, 0.92, 1, 0.8, 0.1, 9.8); }
    for (let i = 0; i < 8; i++) { if (Math.random() > dt * 30) continue; const a = (i * PI) / 4, c = I.world(Math.cos(a) * 1.05, 0.5, Math.sin(a) * 1.05), q = cols[i % 4]; FX.add.spawn(c.x, c.y, c.z, -Math.cos(a) * 0.9, 4.5 * beat, -Math.sin(a) * 0.9, 1.0, 0.18, 0.08, q[0], q[1], q[2], 0.9, 0.2, 9.8); }
  };
} });

// ================================================================== VEHICLES (drivable)
const carBuild = (col) => (k) => { const c = carKit(col); for (const p of c.kit.parts) k.parts.push(p); for (const w of c.wheels) kitWheel(k, w.x, w.y, w.z, w.r, w.w); };
O('car', 'ماشین سواری قرمز', 'vehicle', 800, [2.0, 1.6, 4.6], carBuild(0xd21f2b), { vehicle: 'car', color: 0xd21f2b, col: false });
O('carBlue', 'ماشین سواری آبی', 'vehicle', 800, [2.0, 1.6, 4.6], carBuild(0x2f62c0), { vehicle: 'car', color: 0x2f62c0, col: false });
O('carYellow', 'تاکسی زرد', 'vehicle', 800, [2.0, 1.6, 4.6], carBuild(0xf2c21a), { vehicle: 'car', color: 0xf2c21a, col: false });
O('forklift', 'لیفتراک', 'vehicle', 900, [1.3, 2.4, 3.0], (k, X) => {
  const o = Pn(0xff8a1f, 0.45, 0.3); bx(k, o, 1.1, 0.8, 1.8, 0, 0.2, -0.3); bx(k, X.dark, 0.9, 0.6, 0.5, 0, 0.6, -1.0); for (const x of [-0.5, 0.5]) { bx(k, X.dark, 0.06, 1.6, 0.06, x, 1.0, -0.9); bx(k, X.dark, 0.06, 1.6, 0.06, x, 1.0, 0.2); } bx(k, X.dark, 1.1, 0.06, 1.2, 0, 2.2, -0.35);
  for (const x of [-0.3, 0.3]) { bx(k, X.dark, 0.08, 2.2, 0.1, x, 0, 0.75); bx(k, X.steel, 0.12, 0.05, 1.0, x, 0.05, 1.3); } for (const [x, z] of [[-0.55, 0.35], [0.55, 0.35], [-0.55, -0.9], [0.55, -0.9]]) cyx(k, X.rubber, 0.28, 0.24, x, 0.28, z, 16); bx(k, X.seatBlue, 0.45, 0.12, 0.45, 0, 1.0, -0.4);
}, { vehicle: 'fork', color: 0xff8a1f, col: false });

// ------------------------------------------------------------------ small geometries
let _geo = {};
const once = (k, f) => _geo[k] || (_geo[k] = f());
const _tv = new THREE.Vector3();
function lathe(pts, seg = 20) { return new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg); }
function potGeo() { return once('pot', () => lathe([[0, 0], [0.16, 0], [0.2, 0.05], [0.23, 0.4], [0.25, 0.44], [0.22, 0.44], [0.2, 0.42]])); }
function vaseGeo() { return once('vase', () => lathe([[0, 0], [0.06, 0], [0.09, 0.08], [0.1, 0.16], [0.05, 0.26], [0.04, 0.3], [0.06, 0.33], [0.05, 0.33]])); }
function samovarGeo() { return once('samovar', () => lathe([[0, 0], [0.12, 0], [0.16, 0.06], [0.17, 0.2], [0.14, 0.3], [0.09, 0.32], [0.06, 0.36], [0, 0.36]], 18)); }
function teapotGeo() { return once('teapot', () => lathe([[0, 0], [0.05, 0], [0.08, 0.04], [0.08, 0.09], [0.05, 0.12], [0.02, 0.14], [0, 0.15]], 16)); }
function bowlGeo() { return once('bowl', () => lathe([[0.06, 0], [0.13, 0.08], [0.2, 0.3], [0.21, 0.4], [0.19, 0.4], [0.17, 0.32], [0.08, 0.2], [0, 0.2]], 20)); }
function shadeGeo() { return once('shade', () => new THREE.CylinderGeometry(0.1, 0.18, 0.22, 18, 1, true).translate(0, 0, 0)); }
function candleGeo() { return once('candle', () => new THREE.CylinderGeometry(0.018, 0.018, 0.08, 8).translate(0, 0.04, 0)); }
function domeGeo(r) { return once('dome' + r, () => new THREE.SphereGeometry(r, 24, 10, 0, PI * 2, 0, PI / 2)); }
function dishGeo() { return once('dish', () => new THREE.SphereGeometry(0.45, 20, 8, 0, PI * 2, 0, 0.6).rotateX(PI).translate(0, 0.37, 0)); }
function ringGeo(R, r, h) { return once('ring' + R, () => { const s = new THREE.Shape(); s.absarc(0, 0, R, 0, PI * 2, false); const hole = new THREE.Path(); hole.absarc(0, 0, r, 0, PI * 2, true); s.holes.push(hole); return new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 32 }).rotateX(-PI / 2); }); }
function leafGeo() { return once('leaf', () => { const g = new THREE.SphereGeometry(0.12, 8, 4); g.scale(0.5, 0.15, 1.6); g.translate(0, 0, 0.18); return g; }); }
function frondGeo() { return once('frond', () => { const g = new THREE.PlaneGeometry(0.5, 2.4, 1, 8); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) + 1.2; p.setXYZ(i, p.getX(i) * (1 - y / 2.6), -y * y * 0.18, y); } g.computeVertexNormals(); return g; }); }
function trunkGeo() { return once('trunk', () => lathe([[0.34, 0], [0.26, 0.3], [0.22, 1.5], [0.2, 2.6], [0.12, 3.6], [0, 3.8]], 10)); }
function fishGeo() { return once('fish', () => { const g = new THREE.SphereGeometry(0.04, 10, 6); g.scale(1, 0.8, 2.2); const t = new THREE.ConeGeometry(0.035, 0.05, 4); t.rotateX(-PI / 2); t.translate(0, 0, -0.11); const m = mergeGeometries([g.toNonIndexed(), t.toNonIndexed()]); return m; }); }
function curtainGeo(w, h) { return once('curtain', () => { const g = new THREE.PlaneGeometry(w, h, 16, 1); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 40) * 0.04); g.translate(0, h / 2, 0); g.computeVertexNormals(); return g; }); }
function netGeo() { return once('net', () => { const g = new THREE.BoxGeometry(3.0, 2.0, 1.1, 12, 8, 4); g.translate(0, 1.0, -0.05); return g; }); }
function barrel(k, m) { cy(k, m, 0.29, 0.88, 0, 0.01, 0, 20); for (const y of [0.02, 0.3, 0.6, 0.87]) k.geo(new THREE.TorusGeometry(0.29, 0.012, 6, 24), m, 0, y, 0, PI / 2, 0, 0); cy(k, M.darkSteel, 0.03, 0.02, 0.15, 0.89, 0.05, 10); }

// ------------------------------------------------------------------ baked catalogue
let baked = false;
export function objDefs() {
  if (baked) return DEFS;
  baked = true;
  const X = mats();
  for (const d of LIST) {
    const k = new Kit(); curDef = d.id; d.build(k, X); d.parts = mergeKit(k).map((p) => ({ geo: p.geo, matObj: p.mat }));
    if (d.col === undefined && !d.cyl) d.col = [[0, 0, d.size[0] / 2, d.size[2] / 2, 0, d.size[1]]];
    d.cols = (d.col || []).map((c) => c.slice()); d.cyls = (d.cyl || []).map((c) => c.slice());
    d.mount = d.mount || 'floor';
  }
  return DEFS;
}
export const OBJ_LIST = LIST;
