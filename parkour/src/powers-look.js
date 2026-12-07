// ظاهر ۵.۰: مو، کلاه و عینک تازهٔ سازندهٔ شخصیت و درخشش کفش به‌اندازهٔ ارتقای سرعت (افزونهٔ LOOK_EXT در character.js)
// + بال نورانی «بال‌پرواز» که هنگام سُر خوردن پشت بازیکن باز می‌شود
import * as THREE from 'three';
import { LOOK_EXT } from './character.js';
import { TILE } from './cosmetics-fabric.js';
import { SHOE_TIERS } from './powers-data.js';
import { damp, TAU } from './util.js';

const C = (h) => new THREE.Color(h);

// قطعه‌های تازه روی همان اسکلت و همان دو مش (بدون فراخوانی رسم اضافه)
function build(look, k) {
  const { add, G, T, capsule, rbox, hair, accent, dark } = k;
  const hs = look.hairStyle;
  if (hs === 'curly') {
    // موی فرفری: گوی‌های کوچک دور سر
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU * 2.0, ring = i < 9 ? 0 : 1;
      const r = ring ? 0.07 : 0.12, y = ring ? 0.24 : 0.17 + (i % 2) * 0.03;
      add('head', new THREE.SphereGeometry(0.052, 8, 6), hair, T(Math.sin(a) * r, y, Math.cos(a) * r * 0.9 - 0.02), TILE.hair);
    }
  } else if (hs === 'long') {
    // موی بلند: پردهٔ پشت سر تا شانه و دو دسته کنار صورت
    add('head', rbox(0.23, 0.3, 0.07, 0.03), hair, T(0, 0.06, -0.085, 0.12, 0, 0), TILE.hair);
    for (const s of [1, -1]) add('head', capsule(0.03, 0.13, 6), hair, T(0.098 * s, 0.17, 0.035, 0.08, 0, 0.12 * s), TILE.hair);
  } else if (hs === 'mohawk') {
    // کاکل: تیغهٔ تیز از جلو تا پشت سر، نوک‌ها به رنگ درخشان
    for (let i = 0; i < 5; i++) {
      const z = 0.07 - i * 0.045, y = 0.215 + Math.sin((i / 4) * Math.PI) * 0.02;
      add('head', new THREE.ConeGeometry(0.032, 0.12 - Math.abs(i - 1.5) * 0.012, 6), hair, T(0, y + 0.04, z, -0.35 + i * 0.12, 0, 0, 0.45, 1, 1), TILE.hair);
    }
    G('head', rbox(0.012, 0.012, 0.2, 0.004, 1), accent, T(0, 0.3, -0.02, 0.1, 0, 0));
  }
  if (look.hat === 'band') {
    add('head', new THREE.TorusGeometry(0.121, 0.016, 6, 28), accent.clone().multiplyScalar(0.85), T(0, 0.155, -0.005, Math.PI / 2 - 0.2), TILE.rib);
    add('head', new THREE.SphereGeometry(0.025, 8, 6), accent.clone().multiplyScalar(0.85), T(0.02, 0.15, -0.125, 0, 0, 0, 1.4, 0.8, 0.8), TILE.rib);
  } else if (look.hat === 'crown') {
    // تاج ستاره: حلقهٔ طلایی با پنج نوک و نگین نورانی
    const gold = C('#ffcf3a');
    add('head', new THREE.CylinderGeometry(0.1, 0.1, 0.045, 20, 1, true), gold, T(0, 0.245, -0.01), TILE.metal);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      add('head', new THREE.ConeGeometry(0.022, 0.06, 5), gold, T(Math.sin(a) * 0.095, 0.29, Math.cos(a) * 0.095 - 0.01), TILE.metal);
    }
    G('head', new THREE.SphereGeometry(0.024, 4, 2), accent, T(0, 0.248, 0.093)); // نگین الماسی (کرهٔ کم‌بخش، اندیس‌دار)
  }
  const gl = look.glasses;
  if (gl === 'round' || gl === 'shades') {
    const frame = gl === 'round' ? C('#2b2b33') : dark;
    for (const s of [1, -1]) {
      if (gl === 'round') add('head', new THREE.TorusGeometry(0.03, 0.0045, 6, 18), frame, T(0.045 * s, 0.117, 0.126), TILE.metal);
      else add('head', rbox(0.068, 0.036, 0.01, 0.012, 1), C('#121218'), T(0.045 * s, 0.115, 0.125, 0, 0.1 * s, 0), TILE.metal);
      add('head', rbox(0.006, 0.006, 0.12, 0.002, 1), frame, T(0.108 * s, 0.118, 0.07), TILE.metal); // دسته
    }
    add('head', rbox(0.03, 0.006, 0.006, 0.002, 1), frame, T(0, 0.122, 0.13), TILE.metal); // پل بینی
    if (gl === 'shades') for (const s of [1, -1]) G('head', rbox(0.05, 0.004, 0.004, 0.0015, 1), accent, T(0.045 * s, 0.13, 0.131));
  } else if (gl === 'visor') {
    // نقاب نئونی: نوار خمیده جلوی چشم‌ها
    G('head', new THREE.CylinderGeometry(0.128, 0.128, 0.032, 18, 1, true, -1.05, 2.1), accent, T(0, 0.117, 0.004));
    for (const s of [1, -1]) add('head', rbox(0.008, 0.02, 0.05, 0.003, 1), dark, T(0.118 * s, 0.117, -0.005), TILE.metal);
  }
  // کفش: نوارهای نورانی بیشتر با ارتقای سرعت؛ ردهٔ ۵ بالچهٔ پاشنه هم دارد
  const tier = look.shoeTier | 0;
  if (tier > 0) {
    const col = C(SHOE_TIERS[Math.min(5, tier)].color);
    for (const f of ['footL', 'footR']) {
      for (const s of [1, -1]) {
        G(f, rbox(0.006, 0.014, 0.15, 0.003, 1), col, T(0.052 * s, -0.005, 0.07));
        if (tier >= 2) G(f, rbox(0.006, 0.01, 0.1, 0.003, 1), col, T(0.052 * s, 0.018, 0.04));
        if (tier >= 5) G(f, rbox(0.004, 0.05, 0.07, 0.002, 1), col, T(0.054 * s, 0.03, -0.09, -0.6, 0, 0.35 * s));
      }
      if (tier >= 3) G(f, rbox(0.07, 0.03, 0.012, 0.006, 1), col, T(0, 0.0, -0.077)); // پاشنه
      if (tier >= 4) G(f, rbox(0.085, 0.012, 0.05, 0.006, 1), col, T(0, 0.03, 0.15)); // سر پنجه
    }
  }
}

export function installLookExt() {
  LOOK_EXT.key = (l) => (l.glasses && l.glasses !== 'none' ? '|g:' + l.glasses : '') + (l.shoeTier ? '|s:' + l.shoeTier : '');
  LOOK_EXT.build = build;
}

// ---------- بال نورانی ----------
// دو بالهٔ شفاف با لبهٔ پیشانی روشن (رنگ رأس > ۱ = درخشش در bloom)، یک مش و یک رسم
function wingGeometry() {
  const pos = [], col = [], idx = [];
  // نقطه‌ها در فضای استخوان سینه: ریشه پشت کوله، نوک جلو، نوک عقب، ریشهٔ پایین
  const pts = [[0.07, 0.2, -0.2], [0.95, 0.3, -0.32], [0.8, 0.14, -0.5], [0.07, 0.02, -0.26]];
  for (const s of [1, -1]) {
    const b = pos.length / 3;
    for (const [x, y, z] of pts) { pos.push(x * s, y, z); col.push(0.55, 0.55, 0.55); }
    // لبهٔ پیشانی پهن و روشن
    pos.push(0.07 * s, 0.23, -0.19, 0.97 * s, 0.33, -0.31);
    col.push(2.2, 2.2, 2.2, 2.6, 2.6, 2.6);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3, b + 4, b + 5, b + 1, b + 4, b + 1, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

export class GlideWing {
  constructor() {
    this.mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false });
    this.mesh = new THREE.Mesh(wingGeometry(), this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 2;
    this.open = 0;
    this.char = null;
    this.t = 0;
  }
  // رنگ: درخشان لباس یا طلایی (جایزهٔ جاده)
  setColor(hex) {
    this.mat.color.set(hex);
  }
  // اتصال به استخوان سینهٔ شخصیت فعلی (شخصیت با عوض شدن لباس از نو ساخته می‌شود)
  attach(ch) {
    if (this.char === ch) return;
    if (this.mesh.parent) this.mesh.parent.remove(this.mesh);
    this.char = ch;
    if (ch && ch.bone) ch.bone('chest').add(this.mesh);
  }
  // on = در حال سُر خوردن؛ fade = ۱..۰ در ثانیه‌های پایانی
  update(dt, on, fade = 1) {
    this.t += dt;
    this.open = damp(this.open, on ? 1 : 0, on ? 14 : 9, dt);
    const m = this.mesh;
    m.visible = this.open > 0.02;
    if (!m.visible) return;
    const flap = Math.sin(this.t * 5) * 0.06 * this.open;
    m.scale.set(this.open, 0.6 + 0.4 * this.open, 1);
    m.rotation.set(-0.25 + flap, 0, 0);
    this.mat.opacity = 0.8 * Math.min(1, fade + Math.abs(Math.sin(this.t * 20)) * (1 - fade));
  }
  dispose() {
    if (this.mesh.parent) this.mesh.parent.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}
