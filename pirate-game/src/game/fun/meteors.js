// «باران شهاب» — on some clear nights shooting stars cross the sky. Tap one (or press I while it's on screen)
// to make a wish: a small random gift and a sweet wish line from the parrot (3 wishes a night).
import * as THREE from 'three';
import { clamp } from '../../core/util.js';
import { el, fa } from './util.js';

const _v = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4(), _f = new THREE.Vector3();
const POOL = 3, PER_NIGHT = 3;
const TINTS = [0xffffff, 0xcfe8ff, 0xfff1b8, 0xd9c8ff];
const WISH_LINES = [
  'آرزو کردم دریا همیشه آروم و آبی بمونه 🌊', 'آرزو کردم یه روز با نهنگ‌ها آواز بخونیم 🐋', 'آرزو کردم یه جزیره‌ی پر از موز پیدا کنیم 🍌',
  'آرزو کردم بادبان‌هامون همیشه پر از باد باشه ⛵', 'آرزو کردم طوطی‌ها هم بتونن آواز بخونن 🦜', 'آرزو کردم بزرگ‌ترین گنج دنیا رو پیدا کنیم 💎',
  'آرزو کردم همه‌ی دلفین‌ها دوستمون بشن 🐬', 'آرزو کردم یه کیک شکلاتی به بزرگی کشتی داشته باشیم 🎂', 'آرزو کردم ستاره‌ها هر شب برامون چشمک بزنن ⭐',
  'آرزو کردم فردا هوا آفتابی و قشنگ باشه ☀️', 'آرزو کردم خرچنگ‌ها دیگه شیطونی نکنن 🦀', 'آرزو کردم {name} بهترین ناخدای دنیا بشه! 🏴‍☠️',
];

export class Meteors {
  constructor(fun) { this.fun = fun; this.g = fun.game; this.list = []; this.spawnT = 2; this.told = -1; this.tonight = false; }
  init() {
    const g = this.g;
    // streak texture: faint tail -> bright head, soft edges
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 16; const cx = cv.getContext('2d');
    const gr = cx.createLinearGradient(0, 0, 128, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.75, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.97, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    cx.fillStyle = gr; cx.fillRect(0, 0, 128, 16); const vg = cx.createLinearGradient(0, 0, 0, 16); vg.addColorStop(0, 'rgba(0,0,0,1)'); vg.addColorStop(0.5, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,1)');
    cx.globalCompositeOperation = 'destination-out'; cx.fillStyle = vg; cx.fillRect(0, 0, 128, 16);
    const tex = new THREE.CanvasTexture(cv); const geo = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < POOL; i++) {
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0 });
      const m = new THREE.Mesh(geo, mat); m.visible = false; m.frustumCulled = false; m.renderOrder = -4; g.scene.add(m);
      const b = el('div', 'wish-bubble hidden', '<span>🌠</span><b>آرزو کن!</b>'); this.fun.layer.appendChild(b);
      const it = { m, b, on: false, t: 0, dur: 2.6, head: new THREE.Vector3(), start: new THREE.Vector3(), dir: new THREE.Vector3(), speed: 150, len: 0, sx: -999, sy: -999, onScreen: false, wished: false, bVis: false };
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.wish(it); });
      this.list.push(it);
    }
  }
  reset() { for (const it of this.list) this.kill(it); }
  nightDay() { const g = this.g; const d = g.state.world.day || 1; return g.sky.hour < 12 ? d - 1 : d; }
  isShowerNight(day) { if (day === 1) return true; let h = (day * 2654435761) >>> 0; h ^= h >>> 15; return h % 100 < 30; }
  clearSky() { const w = this.g.weather; return w.storm < 0.15 && (w.rain || 0) < 0.2 && w.type !== 'foggy' && w.type !== 'rainy' && w.type !== 'storm'; }
  update(dt, blocked) {
    const g = this.g; const I = g.input; const S = this.fun.S;
    const night = g.sky.night > 0.8 && !g.inInterior; const nd = this.nightDay();
    this.tonight = night && this.clearSky() && this.isShowerNight(nd);
    if (this.tonight && this.told !== nd && g.mode !== 'cutscene' && g.mode !== 'title') {
      this.told = nd;
      if (!this.fun.tip('meteors', this.fun.touchy() ? 'امشب بارون شهابه! 🌠 هر وقت یه ستاره‌ی دنباله‌دار دیدی، سریع روش بزن و آرزو کن!' : 'امشب بارون شهابه! 🌠 هر وقت یه ستاره‌ی دنباله‌دار دیدی، روش کلیک کن یا کلید I رو بزن و آرزو کن!', 6.5)) g.toast('🌠 امشب بارون شهابه! به آسمون نگاه کن...', 'info');
    }
    if (this.tonight && g.mode !== 'cutscene' && g.mode !== 'title') { this.spawnT -= dt; if (this.spawnT <= 0) { this.spawnT = 3.2 + Math.random() * 4; this.spawn(); } }
    for (const it of this.list) if (it.on) this.step(it, dt, night);
    if (!blocked && I.pressed.has('wish') && g.mode !== 'title') {
      let best = null, bd = 1e9; for (const it of this.list) if (it.on && it.onScreen && !it.wished) { const d = Math.hypot(it.sx - innerWidth / 2, it.sy - innerHeight / 2); if (d < bd) { bd = d; best = it; } }
      if (best) this.wish(best); else g.toast(this.tonight ? '🌠 صبر کن تا یه شهاب از آسمون رد شه!' : '🌙 امشب شهابی نمی‌باره... یه شب دیگه امتحان کن!', 'info');
    }
    void S;
  }
  spawn() {
    const g = this.g; const cam = g.camera; const it = this.list.find((q) => !q.on); if (!it) return;
    cam.getWorldDirection(_f); const az = Math.atan2(_f.x, _f.z) + (Math.random() - 0.5) * 0.6; const fEl = Math.asin(clamp(_f.y, -1, 1));
    const half = THREE.MathUtils.degToRad(cam.fov) * 0.5; const el0 = Math.max(0.06, fEl + half * 0.25), el1 = Math.min(0.8, fEl + half * 0.85); const elv = el0 + Math.random() * Math.max(0.02, el1 - el0);
    const D = 800; it.start.set(cam.position.x + Math.sin(az) * Math.cos(elv) * D, cam.position.y + Math.sin(elv) * D, cam.position.z + Math.cos(az) * Math.cos(elv) * D);
    const side = Math.random() < 0.5 ? 1 : -1; it.dir.set(Math.cos(az) * side, -0.35 - Math.random() * 0.3, -Math.sin(az) * side).normalize();
    it.on = true; it.t = 0; it.dur = 2.4 + Math.random() * 1.1; it.speed = 120 + Math.random() * 50; it.wished = false; it.m.visible = true; it.m.material.color.set(TINTS[Math.floor(Math.random() * TINTS.length)]);
    g.audio.play('funMeteor', { vol: 0.3 });
  }
  step(it, dt, night) {
    const g = this.g; const cam = g.camera; it.t += dt; const u = it.t / it.dur;
    if (u >= 1 || !night) { this.kill(it); return; }
    it.head.copy(it.start).addScaledVector(it.dir, it.speed * it.t);
    const len = Math.min(150, it.speed * it.t * 1.1) * (u > 0.75 ? 1 - (u - 0.75) * 2 : 1); const fade = Math.min(1, it.t * 4) * (u > 0.8 ? (1 - u) / 0.2 : 1);
    it.m.material.opacity = (it.wished ? 1 : 0.95) * fade;
    // billboard along the flight direction
    _x.copy(it.dir); _z.copy(cam.position).sub(it.head).normalize(); _z.addScaledVector(_x, -_x.dot(_z)).normalize(); _y.crossVectors(_z, _x);
    _m.makeBasis(_x, _y, _z); it.m.quaternion.setFromRotationMatrix(_m); it.m.scale.set(Math.max(1, len), it.wished ? 10 : 6.5, 1);
    it.m.position.copy(it.head).addScaledVector(it.dir, -Math.max(1, len) * 0.5);
    // where is the head on screen? (for tapping and the wish bubble)
    _v.copy(it.head).project(cam); const vis = _v.z < 1 && Math.abs(_v.x) < 0.98 && Math.abs(_v.y) < 0.98;
    it.sx = (_v.x * 0.5 + 0.5) * innerWidth; it.sy = (-_v.y * 0.5 + 0.5) * innerHeight; it.onScreen = vis && u < 0.9;
    // the tap bubble only in the open middle of the screen (never over the joystick or the buttons)
    const U = Math.min(innerWidth / 100, innerHeight * 0.018, 12); const mid = it.sx > U * 28 && it.sx < innerWidth - U * 28 && it.sy > U * 6 && it.sy < innerHeight * 0.6;
    const show = it.onScreen && mid && !it.wished && fade > 0.3 && this.g.mode !== 'cutscene';
    if (show !== it.bVis) { it.bVis = show; it.b.classList.toggle('hidden', !show); }
    if (show) it.b.style.transform = `translate(${it.sx.toFixed(0)}px,${it.sy.toFixed(0)}px)`;
  }
  kill(it) { it.on = false; it.m.visible = false; it.bVis = false; it.b.classList.add('hidden'); it.onScreen = false; }
  // canvas tap near a shooting star's head
  tap(e) {
    for (const it of this.list) if (it.on && it.onScreen && !it.wished && Math.hypot(e.clientX - it.sx, e.clientY - it.sy) < 80) { this.wish(it); return true; }
    return false;
  }
  wish(it) {
    const g = this.g; const S = this.fun.S; if (!it.on || it.wished || g.mode === 'title') return;
    const nd = this.nightDay(); if (S.wishDay !== nd) { S.wishDay = nd; S.wishN = 0; }
    it.wished = true; it.bVis = false; it.b.classList.add('hidden');
    if (S.wishN >= PER_NIGHT) { g.toast(`🌙 امشب ${fa(PER_NIGHT)} تا آرزو کردی! بقیه‌ش بمونه برای یه شب دیگه ✨`, 'info'); return; }
    S.wishN++; S.wishes++; g.audio.play('funWish'); g.vibrate(30);
    const line = WISH_LINES[Math.floor(Math.random() * WISH_LINES.length)]; g.say(line, 4.5);
    const r = Math.random(); let msg;
    if (r < 0.35) { const n = 20 + Math.floor(Math.random() * 40); g.addGold(n, false); msg = `+${fa(n)} 🪙`; }
    else if (r < 0.55) { const gem = ['pearl', 'amethyst', 'ruby', 'sapphire'][Math.floor(Math.random() * 4)]; msg = g.addItem(gem, 1, false) ? `${{ pearl: '⚪', amethyst: '🟣', ruby: '♦️', sapphire: '🔷' }[gem]} یه جواهر` : `+${fa(30)} 🪙`; if (msg.endsWith('🪙')) g.addGold(30, false); }
    else if (r < 0.7) { msg = g.addItem('fireworks', 2, false) ? `🎆 ${fa(2)} فشفشه` : '✨ یه آرزوی قشنگ'; }
    else if (r < 0.88) { g.addXP(50); msg = `+${fa(50)} تجربه ⭐`; }
    else { g.addGold(80, false); msg = `+${fa(80)} 🪙 (خوش‌شانسی!)`; }
    g.toast(`🌠 آرزوت برآورده شد! ${msg}`, 'gold');
    if (it.onScreen) { const cam = g.camera; _v.copy(it.head).sub(cam.position).normalize().multiplyScalar(30).add(cam.position); g.particles.sparkle(_v, 16, 0xfff3a0); }
    this.fun.ach('wish1'); if (S.wishes >= 5) this.fun.ach('wish5');
  }
}
