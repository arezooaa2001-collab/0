// پهپاد همراه: کمی عقب و بالای بازیکن با تأخیر نرم پرواز می‌کند، بالا و پایین می‌رود، ملخ می‌چرخاند، نور ملایم دارد
// و سکه‌های خیلی نزدیک به خودش را جمع می‌کند. چند ظاهر مختلف (کوادکوپتر، گوی، هدهد، بشقاب‌پرنده، مکعب، فانوس، کوچولو).
import * as THREE from 'three';
import { bake, M4, box, cyl, ball } from './cosmetics-fx.js';
import { clamp, damp, dampAngle, TAU } from './util.js';

const V3 = THREE.Vector3;
const rgb = (h) => new THREE.Color(h);
let GLOW_TEX = null;
function glowTex() {
  if (GLOW_TEX) return GLOW_TEX;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  GLOW_TEX = new THREE.CanvasTexture(c);
  GLOW_TEX.colorSpace = THREE.SRGBColorSpace;
  return GLOW_TEX;
}

// قطعه‌های هر ظاهر: body (ثابت)، glow (درخشان)، spin (چرخان: [هندسه، x، y، z، سرعت، محور])، flap (بال‌زن)
function skinParts(item) {
  const c = rgb(item.color || '#3de1ff'), L = rgb(item.light || item.color || '#ffffff');
  const dark = rgb('#22252e'), white = rgb('#eef2f8');
  const B = [], G = [], spin = [];
  const rotor = (r) => bake([[box(r * 2, 0.006, 0.03), rgb('#c8ccd6'), M4(0, 0, 0)], [box(0.03, 0.006, r * 2), rgb('#c8ccd6'), M4(0, 0, 0)], [cyl(0.012, 0.012, 0.02, 8), dark, M4(0, -0.008, 0)]]);
  let flap = null;
  switch (item.style) {
    case 'mini':
      B.push([ball(0.11, 16, 12), c, M4(0, 0, 0, 0, 0, 0, 1, 0.72, 1)]);
      B.push([ball(0.06, 12, 8), dark, M4(0, -0.01, 0.075, 0, 0, 0, 1, 0.8, 0.6)]);
      for (const s of [1, -1]) B.push([box(0.12, 0.014, 0.02), dark, M4(0.13 * s, 0.03, 0)]);
      G.push([ball(0.022, 8, 6), L, M4(0, -0.005, 0.11)]);
      for (const s of [1, -1]) spin.push([rotor(0.07), 0.2 * s, 0.05, 0, 55 * s]);
      break;
    case 'quad':
      B.push([box(0.16, 0.06, 0.2), c, M4(0, 0, 0)]);
      B.push([ball(0.04, 10, 8), dark, M4(0, -0.05, 0.07)]);
      for (let i = 0; i < 4; i++) {
        const a = Math.PI / 4 + (i * Math.PI) / 2, x = Math.cos(a) * 0.19, z = Math.sin(a) * 0.19;
        B.push([box(0.27, 0.018, 0.026), dark, M4(x / 2, 0.01, z / 2, 0, -a, 0)]);
        B.push([cyl(0.025, 0.03, 0.04, 10), dark, M4(x, 0.02, z)]);
        spin.push([rotor(0.085), x, 0.045, z, i % 2 ? 60 : -60]);
      }
      G.push([box(0.17, 0.012, 0.012), L, M4(0, -0.025, 0.1)]);
      G.push([ball(0.012, 6, 4), L, M4(0, -0.05, 0.107)]);
      break;
    case 'orb':
      G.push([ball(0.1, 18, 14), L, M4(0, 0, 0)]);
      B.push([ball(0.125, 18, 14), c.clone().multiplyScalar(0.35), M4(0, 0, 0, 0, 0, 0, 1, 0.25, 1)]);
      spin.push([bake([[new THREE.TorusGeometry(0.17, 0.012, 6, 32), c, M4(0, 0, 0, Math.PI / 2)]]), 0, 0, 0, 2.2, 'x']);
      spin.push([bake([[new THREE.TorusGeometry(0.21, 0.008, 6, 32), c, M4(0, 0, 0, Math.PI / 2 + 0.6)]]), 0, 0, 0, -1.4, 'z']);
      break;
    case 'bird': {
      // هدهد: بدن نارنجی، تاج سیاه‌سر، نوک بلند، بال‌های راه‌راه
      B.push([ball(0.1, 14, 10), c, M4(0, 0, 0, 0, 0, 0, 0.85, 0.8, 1.3)]);
      B.push([ball(0.065, 12, 10), c, M4(0, 0.07, 0.11)]);
      B.push([new THREE.ConeGeometry(0.012, 0.13, 6), dark, M4(0, 0.06, 0.23, Math.PI / 2)]);
      for (let i = 0; i < 5; i++) {
        const a = -0.6 + i * 0.3;
        B.push([new THREE.ConeGeometry(0.018, 0.12, 5), c.clone().lerp(white, 0.2), M4(0, 0.15, 0.11 - i * 0.025, a - 0.3, 0, 0)]);
        B.push([ball(0.012, 5, 4), dark, M4(0, 0.15 + Math.cos(a - 0.3) * 0.06, 0.11 - i * 0.025 - Math.sin(a - 0.3) * 0.06)]);
      }
      B.push([box(0.09, 0.015, 0.16), dark, M4(0, -0.01, -0.17, -0.25)]);
      G.push([ball(0.012, 6, 4), white, M4(0.035, 0.09, 0.16)]);
      G.push([ball(0.012, 6, 4), white, M4(-0.035, 0.09, 0.16)]);
      const wing = [[box(0.24, 0.012, 0.11), c.clone().multiplyScalar(0.6), M4(0.12, 0, 0)]];
      for (let i = 0; i < 3; i++) wing.push([box(0.035, 0.014, 0.112), i % 2 ? white : dark, M4(0.08 + i * 0.05, 0.002, 0)]);
      flap = bake(wing);
      break;
    }
    case 'ufo':
      B.push([ball(0.22, 24, 10), c, M4(0, 0, 0, 0, 0, 0, 1, 0.22, 1)]);
      B.push([cyl(0.09, 0.12, 0.04, 18), dark, M4(0, -0.05, 0)]);
      G.push([ball(0.1, 16, 10, 0), L.clone().multiplyScalar(0.6), M4(0, 0.04, 0, 0, 0, 0, 1, 0.75, 1)]);
      {
        const lights = [];
        for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; lights.push([ball(0.014, 6, 4), i % 2 ? L : white, M4(Math.cos(a) * 0.2, -0.005, Math.sin(a) * 0.2)]); }
        spin.push([bake(lights), 0, 0, 0, 1.6, 'y', true]);
      }
      break;
    case 'cube':
      G.push([box(0.1, 0.1, 0.1), L, M4(0, 0, 0)]);
      {
        const edges = [];
        for (const [x, y, z, w, h, d] of [[0, 0.09, 0.09, 0.2, 0.02, 0.02], [0, -0.09, 0.09, 0.2, 0.02, 0.02], [0, 0.09, -0.09, 0.2, 0.02, 0.02], [0, -0.09, -0.09, 0.2, 0.02, 0.02],
          [0.09, 0, 0.09, 0.02, 0.2, 0.02], [-0.09, 0, 0.09, 0.02, 0.2, 0.02], [0.09, 0, -0.09, 0.02, 0.2, 0.02], [-0.09, 0, -0.09, 0.02, 0.2, 0.02],
          [0.09, 0.09, 0, 0.02, 0.02, 0.2], [-0.09, 0.09, 0, 0.02, 0.02, 0.2], [0.09, -0.09, 0, 0.02, 0.02, 0.2], [-0.09, -0.09, 0, 0.02, 0.02, 0.2]]) edges.push([box(w, h, d), c, M4(x, y, z)]);
        spin.push([bake(edges), 0, 0, 0, 1.1, 'xy']);
      }
      break;
    case 'lantern':
      B.push([cyl(0.1, 0.1, 0.2, 14), c, M4(0, 0, 0)]);
      B.push([cyl(0.06, 0.1, 0.03, 14), dark, M4(0, 0.115, 0)]);
      B.push([cyl(0.1, 0.06, 0.03, 14), dark, M4(0, -0.115, 0)]);
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; B.push([box(0.012, 0.2, 0.012), dark, M4(Math.cos(a) * 0.101, 0, Math.sin(a) * 0.101)]); }
      B.push([box(0.012, 0.09, 0.012), rgb('#ffd23d'), M4(0, -0.17, 0)]);
      B.push([new THREE.TorusGeometry(0.03, 0.006, 6, 12), dark, M4(0, 0.15, 0)]);
      G.push([ball(0.05, 10, 8), L, M4(0, 0, 0)]);
      break;
    default: // کوادکوپتر ساده
      return skinParts({ ...item, style: 'quad' });
  }
  return { body: bake(B), glow: bake(G), spin, flap };
}

export class Drone {
  constructor(scene, item, qkey) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.model = new THREE.Group();
    this.group.add(this.model);
    this.pos = new V3();
    this.vel = new V3();
    this.home = new V3();
    this.target = null; // سکه‌ای که دنبالش رفته
    this.t = Math.random() * 10;
    this.yaw = 0;
    this.placed = false;
    this.offset = new V3(-0.85, 2.05, -0.75); // پشت، کمی راست و بالای سر (فضای محلی بازیکن)
    this.bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.35 });
    this.glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(2.4, 2.4, 2.4) });
    // نور: هالهٔ درخشان همیشه؛ نور واقعی فقط در کیفیت زیاد و فوق‌العاده
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.halo.scale.setScalar(0.9);
    this.group.add(this.halo);
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.35 }));
    this.blob.renderOrder = 1;
    scene.add(this.blob);
    if (qkey === 'high' || qkey === 'ultra') {
      this.light = new THREE.PointLight(0xffffff, 2.2, 4.5, 2);
      this.group.add(this.light);
    }
    scene.add(this.group);
    this.setSkin(item);
  }
  setSkin(item) {
    this.clearModel();
    this.item = item;
    const P = skinParts(item);
    this.parts = P;
    const L = rgb(item.light || item.color || '#ffffff');
    if (P.body) this.model.add(new THREE.Mesh(P.body, this.bodyMat));
    if (P.glow) this.model.add(new THREE.Mesh(P.glow, this.glowMat));
    this.spinners = P.spin.map(([g, x, y, z, speed, axis = 'y', glow]) => {
      const m = new THREE.Mesh(g, glow ? this.glowMat : this.bodyMat);
      m.position.set(x, y, z);
      m.userData = { speed, axis };
      this.model.add(m);
      return m;
    });
    this.flaps = P.flap ? [1, -1].map((s) => { const m = new THREE.Mesh(P.flap, this.bodyMat); m.scale.x = s; m.position.set(0.05 * s, 0.02, 0); this.model.add(m); return m; }) : [];
    this.halo.material.color.copy(L).multiplyScalar(item.style === 'orb' || item.style === 'lantern' ? 0.9 : 0.55);
    this.blob.material.color.copy(L);
    if (this.light) this.light.color.copy(L);
    this.model.traverse((o) => { o.frustumCulled = false; });
  }
  clearModel() {
    if (!this.parts) return;
    for (const o of [...this.model.children]) this.model.remove(o);
    const P = this.parts;
    if (P.body) P.body.dispose();
    if (P.glow) P.glow.dispose();
    if (P.flap) P.flap.dispose();
    for (const s of P.spin) s[0].dispose();
    this.parts = null;
  }
  // anchor: نقطهٔ بازیکن { x, y, z }، yaw: رو به کجا، groundY: ارتفاع زمین زیر بازیکن
  update(dt, anchor, yaw, groundY, visible = true) {
    this.t += dt;
    this.group.visible = this.blob.visible = visible;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const ox = this.offset.x, oy = this.offset.y, oz = this.offset.z;
    this.home.set(anchor.x + c * ox + s * oz, anchor.y + oy, anchor.z - s * ox + c * oz);
    const goal = this.target ? this.target : this.home;
    if (!this.placed || this.pos.distanceToSquared(this.home) > 30 * 30) {
      this.pos.copy(this.home);
      this.vel.set(0, 0, 0);
      this.placed = true;
    }
    // فنر میرای بحرانی: دنبال کردن نرم با کمی تأخیر
    const k = this.target ? 60 : 26, d = 2 * Math.sqrt(k);
    const h = Math.min(dt, 1 / 30);
    this.vel.x += ((goal.x - this.pos.x) * k - this.vel.x * d) * h;
    this.vel.y += ((goal.y - this.pos.y) * k - this.vel.y * d) * h;
    this.vel.z += ((goal.z - this.pos.z) * k - this.vel.z * d) * h;
    const vmax = this.target ? 16 : 22, vl = this.vel.length();
    if (vl > vmax) this.vel.multiplyScalar(vmax / vl);
    this.pos.addScaledVector(this.vel, h);
    const bob = Math.sin(this.t * 2.6) * 0.07;
    this.group.position.set(this.pos.x, this.pos.y + bob, this.pos.z);
    // رو به حرکت، کج شدن در جهت شتاب
    const hs = Math.hypot(this.vel.x, this.vel.z);
    this.yaw = dampAngle(this.yaw, hs > 0.8 ? Math.atan2(this.vel.x, this.vel.z) : yaw, 4, dt);
    this.model.rotation.set(clamp(hs * 0.035, 0, 0.35), this.yaw, Math.sin(this.t * 1.3) * 0.06);
    if (this.item.style === 'lantern') this.model.rotation.z += Math.sin(this.t * 2.1) * 0.12;
    for (const m of this.spinners) {
      const u = m.userData, a = u.speed * dt;
      if (u.axis === 'x') m.rotation.x += a;
      else if (u.axis === 'z') m.rotation.z += a;
      else if (u.axis === 'xy') { m.rotation.x += a; m.rotation.y += a * 0.7; }
      else m.rotation.y += a;
    }
    for (let i = 0; i < this.flaps.length; i++) this.flaps[i].rotation.z = (i ? -1 : 1) * Math.sin(this.t * 14) * 0.6;
    const f = 0.85 + 0.15 * Math.sin(this.t * 5);
    this.halo.material.opacity = f;
    if (this.light) this.light.intensity = 2 * f;
    // لکهٔ نور روی زمین زیر پهپاد
    const hgt = this.pos.y - groundY;
    this.blob.position.set(this.pos.x, groundY + 0.04, this.pos.z);
    this.blob.material.opacity = clamp(0.5 - hgt * 0.1, 0, 0.35) * f;
  }
  dispose() {
    this.clearModel();
    this.scene.remove(this.group);
    this.scene.remove(this.blob);
    this.bodyMat.dispose();
    this.glowMat.dispose();
    this.halo.material.dispose();
    this.blob.geometry.dispose();
    this.blob.material.dispose();
    if (this.light) this.light.dispose();
  }
}
