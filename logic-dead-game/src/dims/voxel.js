// Pixel/block world: chunked voxels (16×16×64), caves, ores, trees, water, break/place, crafting, armor, magic tools, pixel creatures
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { Events } from '../core/events.js';
import { Input } from '../core/input.js';
import { Audio } from '../core/audio.js';
import { Dimension } from './base.js';
import { moveBody } from '../core/physics.js';
import { mulberry, hash2, hash3, vnoise2, vnoise3, fbm2, rand, pick, fa, esc, clamp, TAU } from '../core/util.js';

const CS = 16, CH = 64, WATER = 18;
// id: [name, [top, side, bottom], flags] flags: s=solid t=transparent l=liquid g=glow u=unbreakable
export const BL = [
  null, ['چمن', [0, 1, 2], 's'], ['خاک', [2, 2, 2], 's'], ['سنگ', [3, 3, 3], 's'], ['شن', [4, 4, 4], 's'], ['تنه درخت', [6, 5, 6], 's'], ['برگ', [7, 7, 7], 'st'], ['تخته', [8, 8, 8], 's'], ['شیشه', [9, 9, 9], 'st'],
  ['سنگ زغال', [10, 10, 10], 's'], ['سنگ آهن', [11, 11, 11], 's'], ['سنگ طلا', [12, 12, 12], 's'], ['سنگ الماس', [13, 13, 13], 's'], ['سنگ زمرد', [14, 14, 14], 's'], ['سنگ تیره‌آهن', [15, 15, 15], 's'],
  ['سنگ کف', [16, 16, 16], 'su'], ['آب', [17, 17, 17], 'tl'], ['برف', [18, 33, 2], 's'], ['قلوه‌سنگ', [19, 19, 19], 's'], ['آجر', [20, 20, 20], 's'], ['بلوک طلا', [21, 21, 21], 's'], ['بلوک الماس', [22, 22, 22], 's'], ['بلوک زمرد', [23, 23, 23], 's'],
  ['چراغ جادویی', [24, 24, 24], 'sg'], ['پشم قرمز', [25, 25, 25], 's'], ['پشم آبی', [26, 26, 26], 's'], ['بلوک دروازه', [27, 27, 27], 'sg'], ['بلوک رنگین‌کمان', [28, 28, 28], 'sg'], ['میز ساخت', [29, 30, 8], 's'], ['آجر قلعه', [31, 31, 31], 's'], ['بلوک تیره‌آهن', [32, 32, 32], 's'],
];
const has = (id, f) => BL[id] && BL[id][2].includes(f);
const ITEMS = { stick: '🪵 چوب‌دستی', coal: '⚫ زغال', iron: '⚙️ آهن', gold: '🟡 طلا', diamond: '💎 الماس', emerald: '💚 زمرد', darkmetal: '🟣 تیره‌آهن', kebab: '🍢 کباب پیکسلی', feather: '🪶 پر', candy: '🍬 آب‌نبات', wood_pick: '⛏️ کلنگ چوبی', stone_pick: '⛏️ کلنگ سنگی', iron_pick: '⛏️ کلنگ آهنی', diamond_pick: '⛏️ کلنگ الماسی', dark_pick: '⛏️ کلنگ تیره‌آهن', magic_pick: '✨ کلنگ جادویی (۳×۳)', wood_sword: '🗡️ شمشیر چوبی', diamond_sword: '🗡️ شمشیر الماسی', magic_wand: '🪄 عصای سازنده', armor_diamond: '🛡️ زره الماسی', armor_emerald: '🛡️ زره زمردی', armor_dark: '🛡️ زره تیره‌آهن' };
const PICKS = [['magic_pick', 6], ['dark_pick', 5], ['diamond_pick', 4], ['iron_pick', 3], ['stone_pick', 2], ['wood_pick', 1]];
const NEED = { 10: 2, 11: 3, 12: 3, 13: 3, 14: 4 };
const DROP = { 1: 'b2', 3: 'b18', 6: null, 9: 'coal', 10: 'iron', 11: 'gold', 12: 'diamond', 13: 'emerald', 14: 'darkmetal', 8: null };
const RECIPES = [
  ['b7', 4, { b5: 1 }], ['stick', 4, { b7: 2 }], ['b28', 1, { b7: 4 }], ['wood_pick', 1, { b7: 3, stick: 2 }], ['stone_pick', 1, { b18: 3, stick: 2 }], ['iron_pick', 1, { iron: 3, stick: 2 }], ['diamond_pick', 1, { diamond: 3, stick: 2 }], ['dark_pick', 1, { darkmetal: 3, diamond: 1, stick: 2 }], ['magic_pick', 1, { emerald: 2, diamond: 2, stick: 1 }],
  ['wood_sword', 1, { b7: 2, stick: 1 }], ['diamond_sword', 1, { diamond: 2, stick: 1 }], ['magic_wand', 1, { gold: 2, emerald: 1, stick: 1 }],
  ['armor_diamond', 1, { diamond: 8 }], ['armor_emerald', 1, { emerald: 8 }], ['armor_dark', 1, { darkmetal: 8 }],
  ['b8', 2, { b4: 2 }], ['b19', 4, { b2: 2, b18: 1 }], ['b23', 2, { b8: 1, gold: 1 }], ['b20', 1, { gold: 9 }], ['b21', 1, { diamond: 9 }], ['b22', 1, { emerald: 9 }], ['b30', 1, { darkmetal: 9 }], ['b27', 4, { b24: 1, b25: 1, gold: 1 }], ['b29', 4, { b18: 4 }], ['b26', 1, { emerald: 1, diamond: 1 }], ['b24', 1, { feather: 2 }], ['b25', 1, { feather: 2 }],
];
const ARMOR_COL = { armor_diamond: 0x4dd0e1, armor_emerald: 0x00e676, armor_dark: 0x4a148c };
export const itemName = k => k[0] === 'b' && BL[+k.slice(1)] ? '🧱 ' + BL[+k.slice(1)][0] : ITEMS[k] || k;

// ---------- procedural 16×16 texture atlas
function atlas() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); const r = mulberry(99);
  const px = (i, f) => { const ox = (i % 16) * 16, oy = Math.floor(i / 16) * 16; for (let v = 0; v < 16; v++) for (let u = 0; u < 16; u++) { const col = f(u, v, r()); if (!col) continue; x.fillStyle = col; x.fillRect(ox + u, oy + v, 1, 1); } };
  const n = (base, amt) => (u, v, q) => shade(base, (q - 0.5) * amt);
  const ore = (spot) => (u, v, q) => (hash2(u * 7 + spot.length, v * 13, 3) < 0.18 && (u + v) % 3 ? spot : shade('#8a8a8a', (q - 0.5) * 0.25));
  px(0, n('#5dbb3a', 0.25)); px(1, (u, v, q) => v < 3 + (hash2(u, 1, 2) * 2 | 0) ? shade('#5dbb3a', (q - 0.5) * 0.25) : shade('#8b5a2b', (q - 0.5) * 0.3)); px(2, n('#8b5a2b', 0.3)); px(3, n('#8a8a8a', 0.25)); px(4, n('#e3d18a', 0.18));
  px(5, (u, v, q) => shade(u % 4 === 0 ? '#5a3a1e' : '#7a5230', (q - 0.5) * 0.2)); px(6, (u, v) => { const d = Math.hypot(u - 7.5, v - 7.5); return shade(Math.floor(d) % 2 ? '#a07a48' : '#c49a5e', 0); });
  px(7, (u, v, q) => q < 0.12 ? null : shade('#3e9a2e', (q - 0.5) * 0.4)); px(8, (u, v, q) => shade(v % 4 === 0 ? '#8a6436' : '#b8874c', (q - 0.5) * 0.15)); px(9, (u, v) => (u === 0 || v === 0 || u === 15 || v === 15) ? '#e0f7ff' : (u === v && u > 3 && u < 8 ? '#ffffff' : null));
  px(10, ore('#202020')); px(11, ore('#d8a47f')); px(12, ore('#ffd54f')); px(13, ore('#4dd0e1')); px(14, ore('#00e676')); px(15, ore('#7b1fa2')); px(16, n('#333333', 0.6));
  px(17, (u, v, q) => shade('#2f6fd6', (q - 0.5) * 0.15 + Math.sin(u * 0.8 + v * 0.3) * 0.06)); px(18, n('#f4f8ff', 0.06)); px(19, (u, v, q) => shade((u * 3 + v * 7) % 11 < 2 ? '#666' : '#8f8f8f', (q - 0.5) * 0.25));
  px(20, (u, v, q) => (v % 5 === 0 || (u + (Math.floor(v / 5) % 2) * 4) % 8 === 0) ? '#d9d2c5' : shade('#a8432f', (q - 0.5) * 0.2));
  const blk = b => (u, v, q) => (u === 0 || v === 0) ? shade(b, 0.35) : (u === 15 || v === 15) ? shade(b, -0.3) : shade(b, (q - 0.5) * 0.12 + ((u + v) % 7 === 0 ? 0.25 : 0));
  px(21, blk('#ffc928')); px(22, blk('#5de0f0')); px(23, blk('#21e07a')); px(24, (u, v) => Math.hypot(u - 7.5, v - 7.5) < 4 ? '#fffbe0' : (u % 15 === 0 || v % 15 === 0) ? '#8a6436' : '#ffd54f');
  px(25, n('#d32f2f', 0.15)); px(26, n('#1e5fd3', 0.15)); px(27, (u, v) => { const a = Math.atan2(v - 7.5, u - 7.5) + Math.hypot(u - 7.5, v - 7.5) * 0.5; return Math.sin(a * 3) > 0 ? '#b388ff' : '#6a1bb5'; });
  px(28, (u, v) => ['#ff1744', '#ff9100', '#ffea00', '#00e676', '#2979ff', '#d500f9'][Math.floor(v / 16 * 6)]); px(29, (u, v, q) => (u % 8 === 0 || v % 8 === 0) ? '#5a3a1e' : shade('#b8874c', (q - 0.5) * 0.15)); px(30, (u, v, q) => v < 3 ? '#5a3a1e' : (u > 3 && u < 7 && v > 5 && v < 12) ? '#444' : shade('#a87a44', (q - 0.5) * 0.15));
  px(31, (u, v, q) => (v % 8 === 0 || (u + (Math.floor(v / 8) % 2) * 8) % 16 === 0) ? '#555' : shade('#9e9e9e', (q - 0.5) * 0.2)); px(32, blk('#3b1460'));
  px(33, (u, v, q) => v < 4 ? '#f4f8ff' : shade('#8b5a2b', (q - 0.5) * 0.3));
  const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; return t;
}
function shade(hex, k) { const c = new THREE.Color(hex); if (k > 0) c.lerp(new THREE.Color(1, 1, 1), k); else c.multiplyScalar(1 + k); return '#' + c.getHexString(); }
const FACES = [ // dir, corners (unit cube), shade
  [[1, 0, 0], [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], 0.8], [[-1, 0, 0], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], 0.8],
  [[0, 1, 0], [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], 1.0], [[0, -1, 0], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], 0.5],
  [[0, 0, 1], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], 0.7], [[0, 0, -1], [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], 0.7],
];

export class VoxelWorld extends Dimension {
  constructor() {
    super('voxel', 'دنیای پیکسلی'); this.music = 'chip'; this.allowCars = false; this.crowdType = 'citizen'; this.crowdCap = 0; this.skyMode = 'voxel';
    this.chunks = new Map(); this.mobs = []; this.mobT = 0; this.breakT = 0; this.sel = 0; this.boxPool = [];
  }
  get V() { return G.S.voxel; }
  build() {
    super.build(); G.voxel = this; const V = this.V; this.seed = V.seed || 1337;
    if (!V.started) { V.started = 1; V.inv = { b7: 64, b18: 64, b8: 32, b19: 32, b23: 16, b27: 16, b29: 32, b5: 8, wood_pick: 1 }; V.hot = ['b7', 'b18', 'b8', 'b19', 'b23', 'b27', 'b29', 'b5', 'b2']; V.creative = false; }
    this.editIdx = new Map(); for (const k in V.edits) { const [x, y, z] = k.split(',').map(Number); const ck = this.ck(Math.floor(x / CS), Math.floor(z / CS)); if (!this.editIdx.has(ck)) this.editIdx.set(ck, []); this.editIdx.get(ck).push([x, y, z, V.edits[k]]); }
    const tex = this.tex = atlas();
    this.matO = new THREE.MeshLambertMaterial({ map: tex, vertexColors: true, alphaTest: 0.5 });
    this.matG = new THREE.MeshBasicMaterial({ map: tex, vertexColors: true });
    this.matW = new THREE.MeshLambertMaterial({ map: tex, vertexColors: true, transparent: true, opacity: 0.72, depthWrite: false });
    // spawn area synchronously
    const sh = this.surf(8, 8); this.spawn.set(8.5, sh + 1.2, 8.5);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) this.ensure(i, j, true);
    this.buildPortal(8, 14); this.selBox = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.01, 1.01, 1.01)), new THREE.LineBasicMaterial({ color: 0x000000 })); this.root.add(this.selBox);
    this.armorG = new THREE.Group(); G.player.root.add(this.armorG); this.updateArmor();
    document.body.classList.add('voxel'); this.hotbar();
  }
  dispose() { super.dispose(); this.chunks.clear(); this.mobs = []; G.voxel = null; this.armorG?.removeFromParent(); this.tex?.dispose(); this.matO?.dispose(); this.matG?.dispose(); this.matW?.dispose(); document.body.classList.remove('voxel'); }
  ck(i, j) { return i * 100003 + j; }
  // ---------- terrain generation
  surf(x, z) { const s = this.seed; const h = 24 + fbm2(x / 70, z / 70, 4, s) * 14 + Math.max(0, vnoise2(x / 160, z / 160, s + 9)) * 22; return Math.floor(clamp(h, 4, CH - 12)); }
  biome(x, z) { const b = vnoise2(x / 220, z / 220, this.seed + 5); return b < -0.35 ? 'desert' : b > 0.4 ? 'snow' : 'plains'; }
  gen(ci, cj) {
    const d = new Uint8Array(CS * CS * CH), s = this.seed, x0 = ci * CS, z0 = cj * CS;
    const set = (x, y, z, id) => { if (x >= 0 && x < CS && z >= 0 && z < CS && y >= 0 && y < CH) d[(y * CS + z) * CS + x] = id; };
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const wx = x0 + x, wz = z0 + z, h = this.surf(wx, wz), bio = this.biome(wx, wz);
      for (let y = 0; y < CH; y++) {
        let id = 0;
        if (y === 0) id = 15;
        else if (y < h - 3) { id = 3; const r = hash3(wx, y, wz, s); if (y < 52 && r < 0.012) id = 9; else if (y < 40 && r < 0.02) id = 10; else if (y < 26 && r < 0.026) id = 11; else if (y < 16 && r < 0.031) id = 12; else if (y < 22 && r < 0.034 && r > 0.031) id = 13; else if (y < 9 && r < 0.04 && r > 0.034) id = 14;
          if (y > 1 && vnoise3(wx / 14, y / 10, wz / 14, s) > 0.42) id = 0; }
        else if (y < h) id = bio === 'desert' ? 4 : 2;
        else if (y === h) id = h <= WATER ? 4 : bio === 'desert' ? 4 : bio === 'snow' ? 17 : 1;
        else if (y <= WATER) id = 16;
        d[(y * CS + z) * CS + x] = id;
      }
      // trees
      if (x > 2 && x < 13 && z > 2 && z < 13 && h > WATER && bio !== 'desert' && hash2(wx, wz, s + 3) < 0.018) {
        const th = 4 + Math.floor(hash2(wx, wz, s + 4) * 3); for (let k = 1; k <= th; k++) set(x, h + k, z, 5);
        for (let dy = th - 1; dy <= th + 2; dy++) { const r = dy > th ? 1 : 2; for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) if ((Math.abs(dx) + Math.abs(dz) < r * 2 || dy <= th) && !(dx === 0 && dz === 0 && dy <= th)) { const i = ((h + dy) * CS + (z + dz)) * CS + (x + dx); if (h + dy < CH && d[i] === 0) d[i] = 6; } }
      } else if (bio === 'desert' && h > WATER && hash2(wx, wz, s + 7) < 0.006) for (let k = 1; k <= 3; k++) set(x, h + k, z, 6);
    }
    for (const [x, y, z, id] of (this.editIdx.get(this.ck(ci, cj)) || [])) set(x - x0, y, z - z0, id);
    return d;
  }
  ensure(ci, cj, now) {
    const k = this.ck(ci, cj); let c = this.chunks.get(k); if (c) return c;
    c = { ci, cj, d: this.gen(ci, cj), meshes: [], dirty: true }; this.chunks.set(k, c);
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = this.chunks.get(this.ck(ci + a, cj + b)); if (n) n.dirty = true; }
    if (now) this.mesh(c); return c;
  }
  get(x, y, z) {
    if (y < 0) return 15; if (y >= CH) return 0;
    const ci = Math.floor(x / CS), cj = Math.floor(z / CS); const c = this.chunks.get(this.ck(ci, cj)); if (!c) return -1;
    return c.d[(y * CS + (z - cj * CS)) * CS + (x - ci * CS)];
  }
  setBlock(x, y, z, id) {
    if (y < 1 || y >= CH) return false; const ci = Math.floor(x / CS), cj = Math.floor(z / CS); const c = this.chunks.get(this.ck(ci, cj)); if (!c) return false;
    c.d[(y * CS + (z - cj * CS)) * CS + (x - ci * CS)] = id; c.dirty = true; const k = x + ',' + y + ',' + z; this.V.edits[k] = id;
    const ck = this.ck(ci, cj); if (!this.editIdx.has(ck)) this.editIdx.set(ck, []); this.editIdx.get(ck).push([x, y, z, id]);
    const lx = x - ci * CS, lz = z - cj * CS; if (lx === 0) this.dirty(ci - 1, cj); if (lx === CS - 1) this.dirty(ci + 1, cj); if (lz === 0) this.dirty(ci, cj - 1); if (lz === CS - 1) this.dirty(ci, cj + 1);
    return true;
  }
  dirty(i, j) { const c = this.chunks.get(this.ck(i, j)); if (c) c.dirty = true; }
  mesh(c) {
    for (const m of c.meshes) { m.removeFromParent(); m.geometry.dispose(); } c.meshes = [];
    const B = [{ p: [], n: [], u: [], c: [], i: [] }, { p: [], n: [], u: [], c: [], i: [] }, { p: [], n: [], u: [], c: [], i: [] }]; const x0 = c.ci * CS, z0 = c.cj * CS, d = c.d;
    for (let y = 0; y < CH; y++) for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const id = d[(y * CS + z) * CS + x]; if (!id) continue; const def = BL[id]; if (!def) continue;
      const tr = has(id, 't'), liq = has(id, 'l'), bi = liq ? 2 : has(id, 'g') ? 1 : 0, b = B[bi];
      for (let f = 0; f < 6; f++) {
        const [dir, cs, sh] = FACES[f]; const nx = x + dir[0], ny = y + dir[1], nz = z + dir[2];
        let nb; if (nx >= 0 && nx < CS && nz >= 0 && nz < CS) nb = ny < 0 ? 15 : ny >= CH ? 0 : d[(ny * CS + nz) * CS + nx]; else nb = this.get(x0 + nx, ny, z0 + nz);
        if (nb === -1) continue; // neighbour not loaded yet: skip face (remeshed later)
        if (nb && !(has(nb, 't') && nb !== id)) continue; if (liq && nb) continue; if (liq && f !== 2 && nb === 0 && false) continue;
        const tile = def[1][f === 2 ? 0 : f === 3 ? 2 : 1], tu = (tile % 16) / 16, tv = 1 - Math.floor(tile / 16) / 16, e = 1 / 16;
        const base = b.p.length / 3; const top = liq && f === 2 ? 0.88 : 1;
        cs.forEach(([a, bb, cc], k) => { b.p.push(x0 + x + a, y + (bb ? top : 0), z0 + z + cc); b.n.push(dir[0], dir[1], dir[2]); const uu = k === 0 || k === 3 ? 0 : 1, vv = k < 2 ? 0 : 1; b.u.push(tu + uu * e * 0.999 + 0.0005, tv - e + vv * e * 0.999 + 0.0005); const s2 = bi === 1 ? 1 : sh * (tr && !liq ? 0.95 : 1); b.c.push(s2, s2, s2); });
        b.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    B.forEach((b, k) => {
      if (!b.i.length) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3)); g.setIndex(b.p.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(b.i, 1) : new THREE.Uint16BufferAttribute(b.i, 1)); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, [this.matO, this.matG, this.matW][k]); m.castShadow = k === 0 && G.Q.shadow > 0; m.receiveShadow = k !== 2; if (k === 2) m.renderOrder = 2; this.root.add(m); c.meshes.push(m);
    });
    c.dirty = false;
  }
  // ---------- physics hooks
  floorAt(x, z) { return G.player && G.player.scale > 8 ? this.heightAt(x, z) : -1000; }
  heightAt(x, z) { const xi = Math.floor(x), zi = Math.floor(z); const c = this.chunks.get(this.ck(Math.floor(xi / CS), Math.floor(zi / CS))); if (!c) return this.surf(xi, zi) + 1; for (let y = CH - 1; y > 0; y--) { const id = this.get(xi, y, zi); if (id > 0 && has(id, 's')) return y + 1; } return 1; }
  queryBoxes(x0, y0, z0, x1, y1, z1, out) {
    this.col.query(x0, y0, z0, x1, y1, z1, out); if ((x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1) > 6000) return out; const pool = out._pool ||= []; let k = 0;
    for (let y = Math.floor(y0); y <= Math.floor(y1); y++) for (let z = Math.floor(z0); z <= Math.floor(z1); z++) for (let x = Math.floor(x0); x <= Math.floor(x1); x++) {
      const id = this.get(x, y, z); if (!(id > 0 && has(id, 's')) && id !== -1) continue; if (id === -1 && y > 2) continue;
      let b = pool[k]; if (!b) b = pool[k] = { min: [0, 0, 0], max: [0, 0, 0] }; k++; b.min[0] = x; b.min[1] = y; b.min[2] = z; b.max[0] = x + 1; b.max[1] = y + 1; b.max[2] = z + 1; out.push(b);
    }
    return out;
  }
  zoneAt(p) { const id = this.get(Math.floor(p.x), Math.floor(p.y + 0.4), Math.floor(p.z)); return id === 16 ? (this._wz ||= { id: 'water', water: 0 }, this._wz.water = Math.floor(p.y + 0.4) + 1.9, this._wz) : null; }
  dda(o, d, maxD) {
    let x = Math.floor(o.x), y = Math.floor(o.y), z = Math.floor(o.z); const sx = Math.sign(d.x), sy = Math.sign(d.y), sz = Math.sign(d.z);
    const tdx = Math.abs(1 / d.x), tdy = Math.abs(1 / d.y), tdz = Math.abs(1 / d.z);
    let tx = (sx > 0 ? x + 1 - o.x : o.x - x) * tdx, ty = (sy > 0 ? y + 1 - o.y : o.y - y) * tdy, tz = (sz > 0 ? z + 1 - o.z : o.z - z) * tdz; let t = 0, n = [0, 0, 0];
    for (let i = 0; i < 400 && t <= maxD; i++) {
      const id = this.get(x, y, z); if (id > 0 && !has(id, 'l')) return { x, y, z, id, t, n };
      if (tx < ty && tx < tz) { x += sx; t = tx; tx += tdx; n = [-sx, 0, 0]; } else if (ty < tz) { y += sy; t = ty; ty += tdy; n = [0, -sy, 0]; } else { z += sz; t = tz; tz += tdz; n = [0, 0, -sz]; }
    }
    return null;
  }
  raycast(o, d, maxD) { const h = this.dda(o, d, maxD); const b = this.col.raycast(o, d, maxD); return Math.min(h ? h.t : Infinity, b); }
  // ---------- interaction
  target() {
    const cam = G.camera, dir = new THREE.Vector3(); cam.getWorldDirection(dir); const P = G.player; const reach = 7 * Math.max(1, P.scale);
    const startDist = G.cam.mode === 'first' ? 0 : cam.position.distanceTo(P.eye); return this.dda(cam.position, dir, startDist + reach);
  }
  pickLevel() { const inv = this.V.inv; for (const [k, l] of PICKS) if (inv[k] > 0) return l; return 0; }
  breakAt(h, silent) {
    if (!h || has(h.id, 'u')) return false; const lvl = this.pickLevel(), need = NEED[h.id] || 0;
    this.setBlock(h.x, h.y, h.z, 0);
    const col = new THREE.Color().setHSL(hash2(h.id, 1) , 0.4, 0.5); G.particles.cubesBurst(new THREE.Vector3(h.x + 0.5, h.y + 0.5, h.z + 0.5), 8, { colors: [col.getHex(), 0x8b5a2b, 0x888888], size: [0.15, 0.15, 0.15], speed: 3 });
    if (!silent) Audio.sfx('break');
    let drop = h.id in DROP ? DROP[h.id] : 'b' + h.id; if (h.id === 6 && Math.random() < 0.15) drop = 'stick';
    if (need > lvl) { if (!silent) G.ui.toast(`برای گرفتن ${BL[h.id][0]} کلنگ قوی‌تر لازمه! ⛏️`); drop = null; }
    if (drop) this.give(drop, 1, silent);
    G.S.stats.blocks = (G.S.stats.blocks || 0) + 1; Events.emit('blockBreak', h.id); return true;
  }
  give(k, n = 1, silent) { const inv = this.V.inv; inv[k] = (inv[k] || 0) + n; if (k[0] === 'b' && !this.V.hot.includes(k) && this.V.hot.some(h => !inv[h])) { const i = this.V.hot.findIndex(h => !inv[h]); this.V.hot[i] = k; } this.hotbar(); }
  placeAt(h) {
    if (!h) return; const k = this.V.hot[this.sel]; const inv = this.V.inv; if (!k || k[0] !== 'b') { G.ui.toast('یک بلوک در نوار پایین انتخاب کن'); return; }
    if (!this.V.creative && !(inv[k] > 0)) { G.ui.toast('از این بلوک نداری! (حالت خلاقانه رو در کوله روشن کن یا با جادو بساز)'); return; }
    const x = h.x + h.n[0], y = h.y + h.n[1], z = h.z + h.n[2]; const P = G.player.pos, hw = G.player.body.hw;
    if (x + 1 > P.x - hw && x < P.x + hw && z + 1 > P.z - hw && z < P.z + hw && y + 1 > P.y && y < P.y + G.player.height) return;
    const cur = this.get(x, y, z); if (cur > 0 && !has(cur, 'l')) return;
    const id = +k.slice(1); if (this.setBlock(x, y, z, id)) { if (!this.V.creative) inv[k]--; Audio.sfx('place'); G.S.stats.blocks = (G.S.stats.blocks || 0) + 1; Events.emit('blockPlace', id); this.hotbar(); if (id === 26) G.ui.toast('🌀 بلوک دروازه! با تعامل (E) کنارش به زمین برگرد'); }
  }
  hotbar() {
    const el = document.getElementById('hotbar'); if (!el) return; const inv = this.V.inv;
    const tp = id => { const t = BL[id]?.[1][1] ?? 0; return `${-(t % 16) * 28}px ${-Math.floor(t / 16) * 28}px`; };
    el.innerHTML = this.V.hot.map((k, i) => `<button class="${i === this.sel ? 'on' : ''}" data-h="${i}"><span>${k ? (k[0] === 'b' ? `<i class="tile" style="background-position:${tp(+k.slice(1))}"></i>` : (ITEMS[k] || '').split(' ')[0]) : ''}</span><small>${this.V.creative ? '∞' : fa(inv[k] || 0)}</small></button>`).join('');
    if (!this._atlasUrl) this._atlasUrl = this.tex.image.toDataURL(); el.querySelectorAll('.tile').forEach(t => t.style.backgroundImage = `url(${this._atlasUrl})`);
    el.onpointerdown = e => { const b = e.target.closest('button'); if (!b) return; e.stopPropagation(); this.sel = +b.dataset.h; this.hotbar(); };
    document.getElementById('creaTag').textContent = this.V.creative ? 'حالت خلاقانه ∞' : '';
  }
  inventory() {
    const inv = this.V.inv; const keys = Object.keys(inv).filter(k => inv[k] > 0);
    const canCraft = r => this.V.creative || Object.entries(r[2]).every(([k, n]) => (inv[k] || 0) >= n);
    const html = `<div class="row"><button data-cr="1">${this.V.creative ? '🔒 خاموش‌کردن حالت خلاقانه' : '✨ حالت خلاقانه (بلوک بی‌نهایت)'}</button><span>زره: <b>${this.V.armor ? ITEMS[this.V.armor] : 'ندارد'}</b></span>${inv.kebab > 0 ? '<button data-eat="1">🍢 خوردن کباب پیکسلی</button>' : ''}${this.V.armor ? '<button data-unarm="1">درآوردن زره</button>' : ''}</div>
      <p>روی هر آیتم بزن تا در خانه انتخاب‌شده نوار پایین (${fa(this.sel + 1)}) قرار بگیره.</p><div class="cards">${keys.map(k => `<button class="card" data-k="${k}">${esc(itemName(k))} × ${fa(inv[k])}</button>`).join('') || '<p>کوله خالیه</p>'}</div>
      <h3>🛠️ ساخت (کرفت)</h3><div class="cards">${RECIPES.map((r, i) => `<div class="card"><div class="cardT">${esc(itemName(r[0]))} ×${fa(r[1])}</div><small>${Object.entries(r[2]).map(([k, n]) => esc(itemName(k)) + ' ×' + fa(n)).join(' + ')}</small><div class="row"><button data-rc="${i}" ${canCraft(r) ? '' : 'disabled'}>ساختن</button><button data-mg="${i}">✨ با جادو</button></div></div>`).join('')}</div>
      <h3>🧱 همه بلوک‌ها (خلاقانه)</h3><div class="cards">${BL.map((b, i) => b && i !== 15 && i !== 16 ? `<button class="card" data-all="b${i}">${esc(b[0])}</button>` : '').join('')}</div>`;
    const p = G.ui.panel('کوله و ساخت ابزار 🎒', html, { wide: true }); G.ui.openName = 'inventory';
    p.onclick = e => {
      const b = e.target.closest('button'); if (!b || b.disabled) return; Audio.sfx('click');
      if (b.dataset.eat) { inv.kebab--; G.player.hp = 10; Audio.sfx('eat'); Events.emit('eat', 'kebab'); G.ui.toast('🍢 کباب پیکسلی خوردی! انرژی پر شد'); return this.inventory(); }
      if (b.dataset.unarm) { this.V.armor = null; this.updateArmor(); return this.inventory(); }
      if (b.dataset.cr) { this.V.creative = !this.V.creative; this.hotbar(); return this.inventory(); }
      if (b.dataset.k || b.dataset.all) { const k = b.dataset.k || b.dataset.all; if (b.dataset.all && !this.V.creative && !(inv[k] > 0)) { G.ui.toast('برای برداشتن همه بلوک‌ها حالت خلاقانه رو روشن کن'); return; } this.V.hot[this.sel] = k; this.hotbar(); G.ui.toast(itemName(k) + ' در خانه ' + fa(this.sel + 1)); return; }
      const r = RECIPES[+(b.dataset.rc ?? b.dataset.mg)]; if (!r) return;
      if (b.dataset.rc && !this.V.creative) for (const [k, n] of Object.entries(r[2])) inv[k] -= n;
      if (b.dataset.mg) G.magic.fx(G.player.pos.clone().setY(G.player.pos.y + 1), 0xb388ff);
      this.give(r[0], r[1]); Audio.sfx('success'); Events.emit('craft', r[0]); if (r[0].startsWith('armor')) { this.V.armor = r[0]; this.updateArmor(); Events.emit('armor', r[0]); G.ui.toast('🛡️ ' + ITEMS[r[0]] + ' پوشیده شد!'); }
      this.inventory();
    };
  }
  updateArmor() {
    const g = this.armorG; if (!g) return; while (g.children.length) { const c = g.children[0]; g.remove(c); c.geometry.dispose(); } const a = this.V.armor; if (!a) return;
    const m = new THREE.MeshStandardMaterial({ color: ARMOR_COL[a], metalness: 0.8, roughness: 0.25, emissive: ARMOR_COL[a], emissiveIntensity: 0.25 });
    const pot = G.player.form === 'pot'; const add = (w, h, d, y) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.y = y; g.add(b); };
    if (pot) { add(1.25, 0.25, 1.25, 0.55); add(0.9, 0.15, 0.9, 1.2); } else { add(0.56, 0.6, 0.36, 1.2); add(0.42, 0.12, 0.42, 1.85); add(0.44, 0.1, 0.44, 1.62); }
  }
  // ---------- structures (magic in the block world)
  onSpell(sp, at) {
    const P = G.player.pos, f = G.player.forward(); const bx = Math.floor(P.x + f.x * 8), bz = Math.floor(P.z + f.z * 8), by = this.heightAt(bx, bz);
    const fill = (x0, y0, z0, x1, y1, z1, id, hollow) => { for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { if (hollow && x > x0 && x < x1 && z > z0 && z < z1 && y > y0 && y < y1) { this.setBlockQuiet(x, y, z, 0); continue; } this.setBlockQuiet(x, y, z, id); } };
    let done = true;
    switch (sp.id) {
      case 'house': fill(bx - 3, by, bz - 3, bx + 3, by + 4, bz + 3, 7, true); fill(bx - 4, by + 5, bz - 4, bx + 4, by + 5, bz + 4, 19); this.setBlockQuiet(bx, by + 1, bz - 3, 0); this.setBlockQuiet(bx, by + 2, bz - 3, 0); this.setBlockQuiet(bx - 3, by + 2, bz, 8); this.setBlockQuiet(bx + 3, by + 2, bz, 8); this.setBlockQuiet(bx, by + 4, bz, 23); break;
      case 'castle': case 'worldHotel': { const s = 10; fill(bx - s, by, bz - s, bx + s, by + 8, bz + s, 29, true); for (const [cx, cz] of [[-s, -s], [s, -s], [-s, s], [s, s]]) { fill(bx + cx - 2, by, bz + cz - 2, bx + cx + 2, by + 14, bz + cz + 2, 29, true); fill(bx + cx - 2, by + 15, bz + cz - 2, bx + cx + 2, by + 15, bz + cz + 2, 25); } fill(bx - 4, by, bz - 4, bx + 4, by + 20, bz + 4, 29, true); fill(bx - 1, by + 21, bz - 1, bx + 1, by + 23, bz + 1, 20); for (let y = 1; y <= 4; y++) this.setBlockQuiet(bx, by + y, bz - s, 0); this.setBlockQuiet(bx, by + 20, bz, 23); break; }
      case 'building': case 'skyscraper': { const h = sp.id === 'skyscraper' ? CH - by - 2 : 18; fill(bx - 4, by, bz - 4, bx + 4, by + h, bz + 4, 8, true); for (let y = by; y <= by + h; y += 4) fill(bx - 4, y, bz - 4, bx + 4, y, bz + 4, 18); break; }
      case 'newCity': for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const x = bx + i * 12, z = bz + j * 12, y = this.heightAt(x, z), h = 5 + Math.floor(Math.random() * 12); fill(x - 3, y, z - 3, x + 3, y + h, z + 3, pick([19, 7, 29, 20, 27]), true); } break;
      case 'pyramid': for (let k = 0; k < 9; k++) fill(bx - 9 + k, by + k, bz - 9 + k, bx + 9 - k, by + k, bz + 9 - k, 20); break;
      case 'forest': for (let k = 0; k < 8; k++) { const x = bx + Math.floor(rand(-10, 10)), z = bz + Math.floor(rand(-10, 10)), y = this.heightAt(x, z); for (let t = 0; t < 5; t++) this.setBlockQuiet(x, y + t, z, 5); fill(x - 2, y + 4, z - 2, x + 2, y + 6, z + 2, 6); } break;
      case 'portal': fill(bx - 2, by, bz, bx + 2, by + 5, bz, 22); fill(bx - 1, by + 1, bz, bx + 1, by + 4, bz, 26); break;
      case 'statue': case 'giantPuzzle': fill(bx - 2, by, bz - 2, bx + 2, by + 4, bz + 2, 27); break;
      case 'moneyTower': case 'goldBars': fill(bx - 1, by, bz - 1, bx + 1, by + 6, bz + 1, 20); break;
      case 'stadium': for (let a = 0; a < 64; a++) { const x = bx + Math.round(Math.cos(a / 64 * TAU) * 14), z = bz + Math.round(Math.sin(a / 64 * TAU) * 10); fill(x, this.heightAt(x, z), z, x, this.heightAt(x, z) + 3, z, a % 2 ? 24 : 25); } break;
      case 'bridge': for (let k = -12; k <= 12; k++) fill(bx + k, by + 6, bz - 1, bx + k, by + 6, bz + 1, 27); break;
      case 'undo': done = false; break;
      default: done = false;
    }
    if (done) { this.flushDirty(); Events.emit('voxelBuild', sp.id); Audio.sfx('place'); }
    return done;
  }
  setBlockQuiet(x, y, z, id) { if (this.get(x, y, z) === 15) return; this.setBlock(x, y, z, id); }
  flushDirty() { for (const c of this.chunks.values()) if (c.dirty) this.mesh(c); }
  buildPortal(x, z) {
    const y = this.heightAt(x, z); for (let i = -2; i <= 2; i++) for (let k = 0; k <= 5; k++) { const edge = Math.abs(i) === 2 || k === 0 || k === 5; this.setBlockQuiet(x + i, y + k, z, edge ? 22 : 26); }
    this.portalPos = new THREE.Vector3(x + 0.5, y + 1, z - 1.5); this.flushDirty();
    this.addInteract({ pos: this.portalPos, r: 4, label: '🌀 دروازه پیکسلی: بازگشت به زمین', act: () => G.world.switchDim('earth') });
    this.addInteract({ pos: this.portalPos.clone().setX(x + 0.52), r: 4, label: '🪐 سفر به دنیاهای دیگر', act: () => G.ui.worldsMenu() });
  }
  persist() { /* edits are written directly into S.voxel.edits; nothing else to flush */ }
  calmMobs(on) { for (const m of this.mobs) if (m.type === 'zombie') m.friendly = on; }
  // ---------- mobs (pixel creatures)
  makeMob(type, x, y, z) {
    const g = new THREE.Group(); const L = c => new THREE.MeshLambertMaterial({ color: c, flatShading: true }); const box = (w, h, d, c, px, py, pz) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), L(c)); m.position.set(px, py, pz); m.castShadow = true; g.add(m); return m; };
    const legs = [];
    if (type === 'zombie') { box(0.5, 0.7, 0.3, 0x00897b, 0, 1.05, 0); box(0.45, 0.45, 0.45, 0x66bb6a, 0, 1.65, 0); box(0.08, 0.08, 0.02, 0x000000, 0.1, 1.7, 0.23); box(0.08, 0.08, 0.02, 0x000000, -0.1, 1.7, 0.23); for (const s of [-1, 1]) { const a = box(0.16, 0.6, 0.16, 0x66bb6a, s * 0.33, 1.15, 0.25); a.rotation.x = -1.4; legs.push(box(0.2, 0.7, 0.2, 0x283593, s * 0.12, 0.35, 0)); } }
    else { const col = { cow: 0x6d4c41, sheep: 0xf5f5f5, pig: 0xf8a5c2, chicken: 0xffffff, slime: 0x76ff03 }[type]; const s = type === 'chicken' ? 0.5 : type === 'slime' ? 0.9 : 1; if (type === 'slime') { const b = box(0.9, 0.9, 0.9, col, 0, 0.45, 0); b.material.transparent = true; b.material.opacity = 0.8; box(0.12, 0.12, 0.02, 0, 0.18, 0.6, 0.46); box(0.12, 0.12, 0.02, 0, -0.18, 0.6, 0.46); } else { box(0.6 * s, 0.5 * s, 1.0 * s, col, 0, 0.75 * s, 0); box(0.45 * s, 0.45 * s, 0.4 * s, type === 'cow' ? 0x4e342e : col, 0, 0.95 * s, 0.6 * s); box(0.07, 0.07, 0.02, 0, 0.12 * s, 1.02 * s, 0.81 * s); box(0.07, 0.07, 0.02, 0, -0.12 * s, 1.02 * s, 0.81 * s); if (type === 'chicken') box(0.12, 0.08, 0.15, 0xff9800, 0, 0.9 * s, 0.85 * s); if (type === 'cow') box(0.6, 0.06, 0.6, 0xffffff, 0, 1.01, -0.1); for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) legs.push(box(0.16 * s, 0.5 * s, 0.16 * s, type === 'pig' ? col : 0x3e2723, a * 0.2 * s, 0.25 * s, b * 0.35 * s)); } }
    g.position.set(x, y, z); this.root.add(g);
    return { type, g, legs, pos: new THREE.Vector3(x, y, z), vel: new THREE.Vector3(), yaw: rand(0, TAU), t: rand(1, 4), hp: type === 'zombie' ? 3 : 1, friendly: !!G.S.world.monstersFriendly, body: null };
  }
  updateMobs(dt) {
    const P = G.player, pp = P.pos, night = G.sky.night > 0.5; this.mobT -= dt;
    if (this.mobT < 0 && this.mobs.length < 14) { this.mobT = 2.5; const a = rand(0, TAU), r = rand(14, 34); const x = Math.floor(pp.x + Math.cos(a) * r) + 0.5, z = Math.floor(pp.z + Math.sin(a) * r) + 0.5; const cave = pp.y < 14; const y = cave ? Math.floor(pp.y) : this.heightAt(x, z); if (this.get(Math.floor(x), Math.floor(y), Math.floor(z)) === 0 && this.chunks.has(this.ck(Math.floor(x / CS), Math.floor(z / CS)))) { const zomb = night || cave; const type = zomb ? (Math.random() < 0.8 ? 'zombie' : 'slime') : pick(['cow', 'sheep', 'pig', 'chicken', 'cow', 'slime']); this.mobs.push(this.makeMob(type, x, y, z)); } }
    for (let i = this.mobs.length - 1; i >= 0; i--) {
      const m = this.mobs[i]; const d = m.pos.distanceTo(pp);
      if (d > 60 || (m.type === 'zombie' && !night && m.pos.y > 20 && Math.random() < dt * 0.05)) { m.g.removeFromParent(); m.g.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); }); this.mobs.splice(i, 1); continue; }
      m.t -= dt; const chase = m.type === 'zombie' && !m.friendly && d < 16 && !P.invisible;
      if (chase) m.yaw = Math.atan2(pp.x - m.pos.x, pp.z - m.pos.z); else if (m.t < 0) { m.t = rand(2, 5); m.yaw = rand(0, TAU); m.idle = Math.random() < 0.4; }
      const sp = chase ? 2.2 : m.idle || (m.friendly && m.type === 'zombie') ? 0 : m.type === 'chicken' ? 1.4 : 1;
      m.vel.x = Math.sin(m.yaw) * sp; m.vel.z = Math.cos(m.yaw) * sp; m.vel.y -= 22 * dt;
      if (m.type === 'slime' && Math.random() < dt * 0.8 && m.grounded) m.vel.y = 7;
      const body = m.body ||= { pos: m.pos, vel: m.vel, hw: 0.3, h: m.type === 'zombie' ? 1.9 : 0.9, step: 0.6, grounded: false };
      moveBody(body, dt); if (body.hitWall && body.grounded) body.vel.y = 7; m.grounded = body.grounded;
      if (m.pos.y < -10) { m.pos.copy(pp).add(new THREE.Vector3(10, 5, 10)); }
      m.g.position.copy(m.pos); m.g.rotation.y = m.yaw; const w = Math.sin(G.time * 8 + i) * (sp > 0 ? 0.6 : 0); m.legs.forEach((l, k) => l.rotation.x = k % 2 ? w : -w);
      if (m.friendly && m.type === 'zombie') m.g.rotation.y += Math.sin(G.time * 5) * 0.8;
      if (chase && d < 1.3 && !P.car) { const away = pp.clone().sub(m.pos).setY(0).normalize(); const k = this.V.armor ? 4 : 9; P.vel.addScaledVector(away, k).setY(5); Audio.sfx('boo'); G.cam.shake(0.2); m.t = 1; m.yaw += Math.PI; if (Math.random() < 0.3) G.ui.toast(pick(['زامبی پیکسلی: «بغل می‌خوام!» 🧟', 'زامبی: «ببخشید! اشتباهی اومدم!»', 'یه زامبی هلت داد! (ولی بی‌آزاره)'])); }
    }
  }
  hitMob(maxD) {
    const cam = G.camera, dir = new THREE.Vector3(); cam.getWorldDirection(dir); const o = cam.position; let best = null, bd = maxD;
    for (const m of this.mobs) { const c = m.pos.clone().setY(m.pos.y + 0.7); const t = c.clone().sub(o).dot(dir); if (t < 0 || t > bd) continue; const pt = o.clone().addScaledVector(dir, t); if (pt.distanceTo(c) < 0.9) { bd = t; best = m; } }
    if (!best) return false; best.hp -= (this.V.inv.diamond_sword ? 3 : this.V.inv.wood_sword ? 2 : 1); best.vel.y = 5; best.yaw += Math.PI; Audio.sfx('hit');
    if (best.hp <= 0) { const p = best.pos.clone().setY(best.pos.y + 0.6); G.particles.cubesBurst(p, 24, { colors: best.type === 'zombie' ? [0x66bb6a, 0x00897b, 0xff80ab, 0xffeb3b] : [0xffffff, 0xff80ab, 0x80d8ff], size: [0.2, 0.2, 0.2], speed: 5 }); Audio.sfx('poof'); best.g.removeFromParent(); this.mobs.splice(this.mobs.indexOf(best), 1); const drop = { zombie: 'candy', cow: 'kebab', pig: 'kebab', sheep: 'b24', chicken: 'feather', slime: 'b25' }[best.type]; if (drop) this.give(drop, 1); Events.emit('mobPoof', best.type); G.ui.toast(best.type === 'zombie' ? '🧟 زامبی به مکعب‌های رنگی تبدیل شد! (یه آب‌نبات جا گذاشت)' : '✨ پوف! به مکعب‌های رنگی تبدیل شد و بعداً برمی‌گرده'); }
    return true;
  }
  // ---------- per-frame
  update(dt) {
    const P = G.player, pp = P.pos; const ci = Math.floor(pp.x / CS), cj = Math.floor(pp.z / CS), R = G.Q.voxelR || 3;
    let budget = G.Q.level >= 6 ? 2 : 1; const need = [];
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) { if (i * i + j * j > R * R + 1) continue; const k = this.ck(ci + i, cj + j); const c = this.chunks.get(k); if (!c) need.push([i * i + j * j, ci + i, cj + j]); else if (c.dirty && budget > 0 && (c.meshes.length || i * i + j * j <= R * R)) { this.mesh(c); budget--; } }
    need.sort((a, b) => a[0] - b[0]); for (const [, i, j] of need) { if (budget-- <= 0) break; this.mesh(this.ensure(i, j)); }
    for (const [k, c] of this.chunks) { const di = c.ci - ci, dj = c.cj - cj; if (di * di + dj * dj > (R + 2) * (R + 2)) { for (const m of c.meshes) { m.removeFromParent(); m.geometry.dispose(); } this.chunks.delete(k); } }
    // aiming & actions
    const h = G.uiOpen ? null : this.target(); this.selBox.visible = !!h; if (h) this.selBox.position.set(h.x + 0.5, h.y + 0.5, h.z + 0.5);
    this.breakT -= dt; const lvl = this.pickLevel(); const cd = [0.45, 0.35, 0.28, 0.2, 0.14, 0.1, 0.08][lvl];
    if ((Input.pressed('primary') || (Input.held('break') && this.breakT <= 0)) && !G.uiOpen) {
      this.breakT = cd; const reach = 7 * Math.max(1, P.scale) + (G.cam.mode === 'first' ? 0 : G.camera.position.distanceTo(P.eye));
      if (!this.hitMob(reach) && h) { if (this.V.inv.magic_pick > 0) { for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) { const id = this.get(h.x + x, h.y + y, h.z + z); if (id > 0 && !has(id, 'u') && !has(id, 'l')) this.breakAt({ x: h.x + x, y: h.y + y, z: h.z + z, id }, !(x === 0 && y === 0 && z === 0)); } } else this.breakAt(h); P.castAnim(0.25); }
    }
    if (Input.pressed('secondary') && !G.uiOpen && h) { if (h.id === 26) { G.world.switchDim('earth'); return; } this.placeAt(h); P.castAnim(0.2); }
    for (let n = 1; n <= 9; n++) if (Input.pressed('digit' + n)) { this.sel = n - 1; this.hotbar(); }
    if (this._form !== P.form) { this._form = P.form; this.updateArmor(); }
    this.updateMobs(dt);
    if (P.pos.y < -30) P.respawn();
  }
}
