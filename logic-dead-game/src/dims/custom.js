// Player-created worlds (from the "create a new world" spell/menu): terrain type, sky color, gravity, buildings, residents
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { Dimension } from './base.js';
import { makeTerrain, sign, portal, scatter, anim } from './common.js';
import { stdMat, BOXB } from '../world/textures.js';
import { mulberry, fbm2, vnoise2, TAU, clamp, smooth } from '../core/util.js';

const GROUND = {
  grass: { a: [0.3, 0.6, 0.25], b: [0.45, 0.75, 0.3], name: 'چمنزار' }, candy: { a: [1, 0.6, 0.8], b: [0.7, 0.9, 1], name: 'آب‌نباتی' }, lava: { a: [0.25, 0.08, 0.05], b: [1, 0.35, 0.05], name: 'آتشفشانی', glow: 0xff3d00 },
  ice: { a: [0.8, 0.92, 1], b: [0.6, 0.8, 0.95], name: 'یخی' }, crystal: { a: [0.55, 0.4, 0.9], b: [0.3, 0.9, 0.95], name: 'کریستالی', glow: 0x7c4dff }, desert: { a: [0.85, 0.72, 0.45], b: [0.95, 0.82, 0.55], name: 'بیابانی' }, gold: { a: [0.85, 0.65, 0.15], b: [1, 0.85, 0.35], name: 'طلایی', glow: 0xffb300 },
};
const STYLE = { modern: [0x90a4ae, 0xb0bec5, 0x607d8b, 0xeceff1, 0x4fc3f7], gold: [0xffc928, 0xffd54f, 0xffb300], robot: [0x546e7a, 0x37474f, 0x00e5ff, 0x78909c], candy: [0xff80ab, 0x80deea, 0xfff59d, 0xce93d8, 0xffffff], car: [0xe53935, 0x1e88e5, 0xfdd835, 0x43a047] };
export class CustomWorld extends Dimension {
  constructor(cfg = {}) {
    super('custom', cfg.name || 'دنیای جدید'); this.cfg = cfg = { ground: 'grass', sky: '#7ec8ff', gravity: 1, density: 0.4, style: 'modern', people: 'citizen', hills: 20, seed: 1, ...cfg };
    this.gravity = 22 * clamp(cfg.gravity, 0.1, 3); this.music = cfg.style === 'robot' ? 'electro' : cfg.ground === 'candy' ? 'persian' : 'city'; this.crowdType = cfg.people; this.crowdMul = 0.5; this.allowCars = true; this.skyMode = 'custom';
    const sky = new THREE.Color(cfg.sky); const top = sky.clone().multiplyScalar(0.55), bot = sky.clone().lerp(new THREE.Color(1, 1, 1), 0.45);
    this.skyOpt = { top: top.getHex(), bot: bot.getHex(), fog: bot.getHex(), sunColor: 0xffffff, hemiTop: bot.getHex(), hemiBot: 0x555555, clouds: true, cloudColor: 0xffffff, fogNear: 250, fogFar: 1500, rainbow: cfg.ground === 'candy' ? 0.6 : 0 };
    this.spawn.set(0, this.heightAt(0, 0) + 0.5, 0);
  }
  heightAt(x, z) { const c = this.cfg; return (fbm2(x / 200, z / 200, 4, c.seed) * c.hills + vnoise2(x / 30, z / 30, c.seed + 3) * c.hills * 0.05) * smooth(40, 160, Math.hypot(x, z)); }
  regionAt() { return { id: 'custom', name: this.cfg.name + ' (' + (GROUND[this.cfg.ground]?.name || '') + ')' }; }
  build() {
    super.build(); const c = this.cfg, gr = GROUND[c.ground] || GROUND.grass, hf = (x, z) => this.heightAt(x, z), r = mulberry(c.seed);
    makeTerrain(this, 2000, 160, hf, (x, z, h, col) => { const t = (vnoise2(x / 60, z / 60, c.seed + 9) + 1) / 2; col.setRGB(gr.a[0] + (gr.b[0] - gr.a[0]) * t, gr.a[1] + (gr.b[1] - gr.a[1]) * t, gr.a[2] + (gr.b[2] - gr.a[2]) * t); }, { metal: c.ground === 'gold' || c.ground === 'ice' ? 0.5 : 0, rough: c.ground === 'ice' ? 0.15 : 0.9 });
    if (gr.glow) { const lp = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: gr.glow, transparent: true, opacity: 0.15, depthWrite: false })); lp.position.y = -1.5; this.root.add(lp); }
    // buildings (instanced) on a grid around the centre
    const cols = STYLE[c.style] || STYLE.modern, list = [];
    for (let i = -9; i <= 9; i++) for (let j = -9; j <= 9; j++) { if (Math.abs(i) < 2 && Math.abs(j) < 2) continue; if (r() > c.density) continue; const x = i * 32 + (r() - 0.5) * 6, z = j * 32 + (r() - 0.5) * 6, w = 10 + r() * 12, d = 10 + r() * 12, h = (8 + r() * r() * 110) * (c.style === 'gold' ? 1.3 : 1); list.push([x, hf(x, z) - 0.5, z, w, h, d]); }
    if (list.length) {
      const im = new THREE.InstancedMesh(BOXB(), new THREE.MeshStandardMaterial({ roughness: c.style === 'gold' ? 0.2 : 0.6, metalness: c.style === 'gold' || c.style === 'robot' ? 0.85 : 0.1 }), list.length), m4 = new THREE.Matrix4(), col = new THREE.Color();
      list.forEach(([x, y, z, w, h, d], k) => { m4.makeScale(w, h, d).setPosition(x, y, z); im.setMatrixAt(k, m4); im.setColorAt(k, col.setHex(cols[k % cols.length])); this.addBox(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2); });
      im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); this.root.add(im);
      // window lights
      const lights = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xfff1a8 }), Math.min(4000, list.length * 30)); let k = 0;
      for (const [x, y, z, w, h, d] of list) for (let f = 3; f < h - 2 && k < lights.count; f += 4) for (let s = -1; s <= 1; s += 2) { if (r() < 0.5) continue; m4.makeScale(1.4, 1.8, 1).setPosition(x + s * w * 0.25, y + f, z - d / 2 - 0.05); m4.multiply(new THREE.Matrix4().makeRotationY(Math.PI)); lights.setMatrixAt(k++, m4); }
      lights.count = k; lights.computeBoundingSphere(); this.root.add(lights);
    }
    // nature
    const treeCols = c.ground === 'candy' ? [0xff80ab, 0x80deea, 0xfff59d] : c.ground === 'crystal' ? [0x7c4dff, 0x18ffff] : c.ground === 'gold' ? [0xffd54f] : c.ground === 'ice' ? [0xe1f5fe, 0xb3e5fc] : c.ground === 'lava' ? [0x3e2723, 0xff6d00] : [0x2e7d32, 0x43a047, 0x66bb6a];
    if (c.ground !== 'desert') scatter(this, new THREE.ConeGeometry(2.4, 7, 8).translate(0, 5, 0), stdMat(0xffffff, { e: c.ground === 'crystal' || c.ground === 'lava' ? 0x220022 : 0, flat: true }), 240, c.seed + 1, 1700, hf, { avoid: 60, smin: 0.7, smax: 2, colors: treeCols, collide: 0.6, colH: 7 });
    else scatter(this, new THREE.CylinderGeometry(0.6, 0.7, 5, 8).translate(0, 2.5, 0), stdMat(0x2e7d32), 120, c.seed + 1, 1700, hf, { avoid: 60, collide: 0.6, colH: 5 });
    sign(this, ['🌏 ' + c.name, 'ساخته شده با جادوی قابلمه • جاذبه × ' + c.gravity], 0, this.heightAt(0, -20) + 9, -20, 16, { face: true, glow: '#000' });
    portal(this, 14, -12, { color: 0x00e676 });
  }
  update(dt) { anim(this, dt); }
}
