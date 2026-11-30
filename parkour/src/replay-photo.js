// حالت عکاسی: توقف زمان، دوربین آزاد، فیلتر، ژست، نشان‌واره و ذخیرهٔ عکس
// + ابزار مشترک با بازپخش: دوربین مداری، اشاره‌های لمسی/موس و دستهٔ بازی
import * as THREE from 'three';
import { snapChar, restoreChar } from './replay-puppet.js';
import { saveDataUrl } from './codes.js';
import { clamp } from './util.js';

const V3 = THREE.Vector3;
const UP = new V3(0, 1, 0);

// ---------- دوربین مداری: چرخش دور سوژه، زوم، جابه‌جایی، ارتفاع ----------
export class OrbitCam {
  constructor() {
    this.base = new V3(); // نقطهٔ سوژه
    this.off = new V3(); // جابه‌جایی کاربر نسبت به سوژه
    this.yaw = 0;
    this.pitch = 0.25;
    this.dist = 5;
    this.lift = 0;
    this._t = new V3();
    this._p = new V3();
  }
  // از جای فعلی دوربین شروع کن تا پرشی دیده نشود
  fromCamera(cam, base) {
    this.base.copy(base);
    this.off.set(0, 0, 0);
    this.lift = 0;
    const d = this._t.subVectors(cam.position, base);
    this.dist = clamp(d.length(), 1.2, 40);
    this.yaw = Math.atan2(d.x, d.z);
    this.pitch = Math.asin(clamp(d.y / this.dist, -0.98, 0.98));
  }
  orbit(dx, dy) {
    this.yaw -= dx * 0.006;
    this.pitch = clamp(this.pitch + dy * 0.005, -1.2, 1.5);
  }
  zoom(f) {
    this.dist = clamp(this.dist * f, 0.8, 40);
  }
  // جابه‌جایی در صفحهٔ دوربین (دو انگشت یا کلیک راست)
  pan(dx, dy) {
    const k = this.dist * 0.0017;
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    this.off.x -= c * dx * k;
    this.off.z += s * dx * k;
    this.off.y += dy * k;
    this.clampOff();
  }
  // حرکت افقی نسبت به جهت دوربین (WASD یا دستهٔ بازی)
  move(right, fwd, dt) {
    const sp = (2.5 + this.dist * 0.6) * dt;
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    this.off.x += (c * right - s * fwd) * sp;
    this.off.z += (-s * right - c * fwd) * sp;
    this.clampOff();
  }
  clampOff() {
    if (this.off.length() > 30) this.off.setLength(30);
  }
  apply(cam) {
    const t = this._t.copy(this.base).add(this.off);
    t.y += this.lift;
    const cp = Math.cos(this.pitch);
    this._p.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp).multiplyScalar(this.dist).add(t);
    cam.position.copy(this._p);
    cam.lookAt(t);
  }
}

// اشاره‌ها روی یک لایهٔ تمام‌صفحه: کشیدن = چرخش، دو انگشت = زوم + جابه‌جایی، چرخ موس = زوم، لمس کوتاه = tap
export function bindGestures(el, h) {
  const pts = new Map();
  let moved = 0, downT = 0, multi = false, lastD = 0, lastX = 0, lastY = 0;
  const pair = () => {
    const [a, b] = [...pts.values()];
    return [(a.x + b.x) / 2, (a.y + b.y) / 2, Math.hypot(a.x - b.x, a.y - b.y)];
  };
  el.addEventListener('pointerdown', (e) => {
    try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button });
    if (pts.size === 1) { moved = 0; downT = performance.now(); multi = false; }
    if (pts.size === 2) { multi = true; [lastX, lastY, lastD] = pair(); }
    e.preventDefault();
  });
  el.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    moved += Math.abs(dx) + Math.abs(dy);
    if (pts.size === 1) {
      if (p.b === 2 || e.shiftKey) h.pan(dx, dy);
      else h.orbit(dx, dy);
    } else if (pts.size === 2) {
      const [x, y, d] = pair();
      if (lastD > 0 && d > 0) h.zoom(lastD / d);
      h.pan(x - lastX, y - lastY);
      lastX = x; lastY = y; lastD = d;
    }
  });
  const up = (e) => {
    if (!pts.delete(e.pointerId)) return;
    if (pts.size === 2) [lastX, lastY, lastD] = pair();
    if (!pts.size && !multi && moved < 10 && performance.now() - downT < 400 && h.tap) h.tap();
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', (e) => { e.preventDefault(); h.zoom(Math.exp(clamp(e.deltaY, -200, 200) * 0.0015)); }, { passive: false });
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}

// دستهٔ بازی: دکمه‌های تازه فشرده‌شده (edge) و محورها
export const PAD = { A: 1, B: 2, X: 4, Y: 8, LB: 16, RB: 32, START: 512, UP: 4096, DOWN: 8192, LEFT: 16384, RIGHT: 32768 };
export function readPad(st) {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  let gp = null;
  for (const p of pads) if (p) { gp = p; break; }
  let held = 0;
  if (gp) for (let i = 0; i < 16 && i < gp.buttons.length; i++) if (gp.buttons[i] && gp.buttons[i].pressed) held |= 1 << i;
  st.edge = held & ~(st.held || 0);
  st.held = held;
  const ax = (i) => { const v = gp ? gp.axes[i] || 0 : 0; return Math.abs(v) < 0.15 ? 0 : v; };
  st.lx = ax(0); st.ly = ax(1); st.rx = ax(2); st.ry = ax(3);
  return st;
}
// دکمه‌ای که با آن وارد شدیم، فوراً دوباره عمل نکند
export function primePad(st) {
  readPad(st);
  st.edge = 0;
}

// ---------- فیلترها: یونیفرم‌های شیدر رنگ (کیفیت متوسط به بالا) یا فیلتر CSS/بوم دوبعدی ----------
export const FILTERS = [
  { id: 'none', name: 'بدون فیلتر', g: { sat: 1.08, con: 1.05, vig: 0.3 }, css: '' },
  { id: 'warm', name: '🌅 گرم', g: { sat: 1.18, con: 1.06, vig: 0.38, tint: [1, 0.62, 0.3], amt: 0.11 }, css: 'sepia(0.3) saturate(1.3) hue-rotate(-8deg)' },
  { id: 'cold', name: '❄️ سرد', g: { sat: 0.92, con: 1.1, vig: 0.38, tint: [0.3, 0.62, 1], amt: 0.12 }, css: 'saturate(0.8) contrast(1.1) brightness(1.05) hue-rotate(12deg)' },
  { id: 'noir', name: '🎞️ سیاه‌وسفید', g: { sat: 0, con: 1.35, vig: 0.7, grain: 0.07 }, css: 'grayscale(1) contrast(1.35)' },
  { id: 'vintage', name: '📜 قدیمی', g: { sat: 0.6, con: 0.95, vig: 0.62, tint: [0.85, 0.66, 0.42], amt: 0.17, grain: 0.09 }, css: 'sepia(0.6) contrast(0.95) saturate(0.8)' },
  { id: 'vivid', name: '🌈 پرشور', g: { sat: 1.65, con: 1.2, vig: 0.26 }, css: 'saturate(1.65) contrast(1.15)' },
  { id: 'dream', name: '☁️ رؤیایی', g: { sat: 1.2, con: 0.86, vig: 0.45, tint: [1, 0.72, 0.95], amt: 0.14, bloom: 1.8 }, css: 'saturate(1.2) contrast(0.88) brightness(1.08)' },
];
export const POSES = [
  ['none', 'بدون ژست'], ['wave', '👋 دست تکان'], ['dance1', '💃 رقص ۱'], ['dance2', '🕺 رقص ۲'], ['clap', '👏 دست زدن'], ['laugh', '😂 خنده'], ['taunt', '😜 کُری'],
  ['salute', '🫡 احترام'], ['flex', '💪 بازو'], ['heart', '🫶 قلب'], ['cry', '😢 گریه'], ['spin', '🌀 چرخش'], ['sit', '🪑 نشستن'], ['bow', '🙇 تعظیم'], ['cheer', '🙌 هورا'],
];
// ژست ایستادن برای پخش شکلک
const STILL = { speed: 0, maxSpeed: 7.4, grounded: true, vy: 0, slide: false, wall: 0, mantle: -1, knock: false, cele: false, bank: 0, lean: 0, hang: false, swing: null, zip: false, grapple: false, vault: -1, roll: -1, jet: false };

export class PhotoMode {
  constructor(game, host) {
    this.game = game;
    this.host = host;
    this.active = false;
    this.orbit = new OrbitCam();
    this.pad = { held: 0, edge: 0 };
    this.keys = new Set();
    this.filter = 'none';
    this.wm = true;
    this.tab = 'filter';
    this.timeScale = 0; // ذرات هم بی‌حرکت
    this.base = new V3();
  }

  // from: 'pause' | 'replay' ؛ onClose بعد از برگشتن صدا زده می‌شود
  open(from, onClose) {
    if (this.active) return;
    const g = this.game, cam = g.camera;
    this.from = from;
    this.onClose = onClose || null;
    this.prevOverlay = g.overlay;
    const ch = (this.subject = g.player.char);
    this.snap = {
      char: snapChar(ch), pos: cam.position.clone(), q: cam.quaternion.clone(), fov: cam.fov, aspect: cam.aspect, near: cam.near, head: !!g.rig._headHidden,
      css: g.canvas.style.filter, grain: g.grade ? g.grade.uniforms.uGrain.value : 0, bloom: g.bloom ? g.bloom.strength : 0,
    };
    // دوربین اول‌شخص سر را پنهان می‌کند و دونفره نسبت تصویر را نصف؛ برای عکس هر دو عادی شوند
    if (this.snap.head) g.rig.setHeadHidden(g.player, false);
    cam.aspect = innerWidth / innerHeight;
    cam.near = 0.1;
    cam.updateProjectionMatrix();
    this.orbit.fromCamera(cam, this.base.copy(ch.root.position).addScaledVector(UP, 1));
    this.pose = 'none';
    this.tab = 'filter';
    this.keys.clear();
    primePad(this.pad);
    this.build();
    this.el.hidden = false;
    this.el.classList.remove('replay-ui-off');
    this.lift.value = '0';
    document.body.classList.add('replay-on', 'replay-photo');
    this.ownRender = Object.prototype.hasOwnProperty.call(g, 'render');
    this.prevRender = g.render;
    g.render = (dt) => this.render(dt);
    this.active = true;
    g.overlay = this;
    this.applyFilter();
    this.refresh();
  }
  close() {
    if (!this.active) return;
    const g = this.game, s = this.snap, cam = g.camera;
    this.active = false;
    if (this.ownRender) g.render = this.prevRender;
    else delete g.render;
    if (g.grade) g.grade.uniforms.uGrain.value = s.grain;
    if (g.bloom) g.bloom.strength = s.bloom;
    g.canvas.style.filter = s.css;
    restoreChar(this.subject, s.char);
    if (s.head) g.rig.setHeadHidden(g.player, true);
    cam.position.copy(s.pos);
    cam.quaternion.copy(s.q);
    cam.fov = s.fov;
    cam.aspect = s.aspect;
    cam.near = s.near;
    cam.updateProjectionMatrix();
    if (g.overlay === this) g.overlay = this.prevOverlay;
    this.el.hidden = true;
    document.body.classList.remove('replay-photo');
    if (this.from !== 'replay') document.body.classList.remove('replay-on');
    const cb = this.onClose;
    this.onClose = null;
    if (cb) cb();
  }
  frame(realDt) {
    const g = this.game, o = this.orbit, k = this.keys;
    const p = readPad(this.pad);
    if (p.edge & (PAD.B | PAD.START)) { this.close(); return true; }
    if (p.edge & PAD.A) this.save();
    if (p.edge & PAD.X) this.cycle('filter');
    if (p.edge & PAD.Y) this.cycle('pose');
    let mx = p.lx, mz = -p.ly;
    if (k.has('KeyW') || k.has('ArrowUp')) mz += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) mz -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) mx += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) mx -= 1;
    if (mx || mz) o.move(mx, mz, realDt);
    if (p.rx || p.ry) o.orbit(p.rx * 600 * realDt, p.ry * 450 * realDt);
    const zin = (p.held & PAD.RB ? 1 : 0) - (p.held & PAD.LB ? 1 : 0) + (k.has('KeyE') ? 1 : 0) - (k.has('KeyQ') ? 1 : 0);
    if (zin) o.zoom(Math.exp(-zin * realDt * 1.6));
    const up = (p.held & PAD.UP ? 1 : 0) - (p.held & PAD.DOWN ? 1 : 0);
    if (up) { o.lift = clamp(o.lift + up * realDt * 3, -1.5, 8); this.lift.value = String(o.lift); }
    o.apply(g.camera);
    // ژست: شکلک را پشت سر هم پخش کن
    if (this.pose !== 'none') {
      const ch = this.subject;
      if (ch.emoteT < 0) ch.emote(this.pose, 3.2);
      ch.update(realDt, STILL);
    }
    return true;
  }
  onKey(e, down) {
    if (!down) { this.keys.delete(e.code); return; }
    if (e.code === 'Escape' || e.code === 'KeyP') { this.close(); return; }
    if (e.code === 'Enter') { this.save(); return; }
    this.keys.add(e.code);
  }

  // رندر جایگزین فقط در همین حالت: فیلتر روی شیدر رنگ نهایی
  render(dt) {
    const g = this.game;
    if (g.grade && g.composer) {
      const u = g.grade.uniforms, f = this.filterDef().g, w = g.world;
      u.uTime.value = g.t;
      u.uSpeed.value = 0;
      u.uAberr.value = 0.15;
      u.uSat.value = f.sat * (w.saturation || 1);
      u.uContrast.value = f.con * (w.contrast || 1);
      u.uVig.value = f.vig;
      u.uFlash.value = f.amt || 0;
      if (f.tint) u.uFlashColor.value.setRGB(f.tint[0], f.tint[1], f.tint[2]);
      u.uGrain.value = f.grain ?? this.snap.grain;
      if (g.updateRays) g.updateRays(u); // پرتوهای خورشید با دوربین تازه
      g.composer.render(dt);
    } else g.renderer.render(g.scene, g.camera);
  }
  filterDef() {
    return FILTERS.find((x) => x.id === this.filter) || FILTERS[0];
  }
  applyFilter() {
    const g = this.game, f = this.filterDef();
    if (g.bloom) g.bloom.strength = this.snap.bloom * (f.g.bloom || 1);
    // بدون شیدر رنگ (کیفیت پایین): پیش‌نمایش با CSS و همان فیلتر هنگام ذخیره روی بوم
    g.canvas.style.filter = g.grade ? this.snap.css : f.css || this.snap.css;
  }
  setFilter(id) {
    this.filter = id;
    this.applyFilter();
    this.refresh();
  }
  setPose(id) {
    this.pose = id;
    const ch = this.subject;
    if (id === 'none') restoreChar(ch, this.snap.char);
    else ch.emote(id, 3.2);
    this.refresh();
  }
  cycle(kind) {
    if (kind === 'filter') this.setFilter(FILTERS[(FILTERS.findIndex((x) => x.id === this.filter) + 1) % FILTERS.length].id);
    else this.setPose(POSES[(POSES.findIndex((x) => x[0] === this.pose) + 1) % POSES.length][0]);
  }

  // رندر با وضوح بالا (دست‌کم حدود ۱۰۸۰p، تا دو برابر صفحه) و خواندن بوم در همان لحظه (بافر رسم نگه داشته نمی‌شود)
  capture() {
    const g = this.game, scale = g.renderScale, base = g.basePixelRatio();
    const hi = clamp(1920 / Math.max(innerWidth, innerHeight), base, Math.max(base, Math.min(devicePixelRatio || 1, 2))) / base;
    const resize = Math.abs(hi - scale) > 0.01;
    const c = document.createElement('canvas');
    const x = c.getContext('2d');
    if (resize) { g.renderScale = hi; g.onResize(); }
    try {
      g.render(0);
      const src = g.renderer.domElement;
      c.width = src.width;
      c.height = src.height;
      const css = g.grade ? '' : this.filterDef().css;
      if (css && 'filter' in x) x.filter = css;
      x.drawImage(src, 0, 0);
      x.filter = 'none';
    } finally {
      if (resize) { g.renderScale = scale; g.onResize(); }
    }
    if (this.wm) drawWatermark(x, c.width, c.height);
    return c.toDataURL('image/png');
  }
  async save() {
    const g = this.game;
    g.ui.click();
    let url;
    try { url = this.capture(); } catch (e) { g.save.logError(`photo: ${e && e.message}`); g.ui.toast('ذخیرهٔ عکس ممکن نشد.'); return; }
    this.host.lastPhoto = url;
    const fl = this.el.querySelector('.replay-flash');
    fl.classList.remove('on');
    void fl.offsetWidth;
    fl.classList.add('on');
    g.save.stat('photos', 1);
    const d = new Date(), p2 = (n) => String(n).padStart(2, '0');
    const name = `ouj-parkour-${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}.png`;
    const where = await saveDataUrl(url, name);
    g.ui.toast(where === 'android' ? '📸 عکس در گالری ذخیره شد' : where ? '📸 عکس ذخیره شد' : 'ذخیرهٔ عکس ممکن نشد.', where ? 'good' : '');
  }

  // ---------- رابط ----------
  build() {
    if (this.el) return;
    const el = (this.el = document.createElement('div'));
    el.id = 'replayPhoto';
    el.className = 'replay-root';
    el.hidden = true;
    const tip = this.game.isTouch ? 'بکش: چرخش دور دونده · دو انگشت: زوم و جابه‌جایی' : 'کشیدن: چرخش · چرخ موس: زوم · کلیک راست یا WASD: جابه‌جایی';
    el.innerHTML = `<div class="replay-hit"></div><div class="replay-flash"></div>
      <div class="replay-top"><span class="pill replay-badge">📸 حالت عکاسی</span><span class="replay-tip">${tip}</span></div>
      <div class="replay-bar">
        <div class="replay-chips" id="replayChips"></div>
        <div class="replay-btns">
          <div class="replay-seg" id="replayTabs"><button data-tab="filter">🎨 فیلتر</button><button data-tab="pose">🕺 ژست</button></div>
          <label class="replay-lift">↕️ ارتفاع<input type="range" id="replayLift" min="-1.5" max="8" step="0.05" value="0" aria-label="ارتفاع دوربین"></label>
          <button class="btn" id="replayWm" aria-pressed="true">🏷️ نشان</button>
          <button class="btn primary" id="replaySave">💾 ذخیره</button>
          <button class="btn" id="replayPhotoExit">✕ خروج</button>
        </div>
      </div>`;
    document.getElementById('ui').appendChild(el);
    const $ = (id) => el.querySelector('#' + id);
    this.chips = $('replayChips');
    this.lift = $('replayLift');
    this.lift.oninput = () => { this.orbit.lift = parseFloat(this.lift.value) || 0; };
    $('replayTabs').onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      this.game.ui.click();
      this.tab = b.dataset.tab;
      this.refresh();
    };
    this.chips.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      this.game.ui.click();
      if (this.tab === 'filter') this.setFilter(b.dataset.id);
      else this.setPose(b.dataset.id);
    };
    $('replayWm').onclick = () => { this.game.ui.click(); this.wm = !this.wm; this.refresh(); };
    $('replaySave').onclick = () => this.save();
    $('replayPhotoExit').onclick = () => { this.game.ui.click(); this.close(); };
    bindGestures(el.querySelector('.replay-hit'), {
      orbit: (dx, dy) => this.orbit.orbit(dx, dy),
      pan: (dx, dy) => this.orbit.pan(dx, dy),
      zoom: (f) => this.orbit.zoom(f),
      tap: () => el.classList.toggle('replay-ui-off'),
    });
  }
  refresh() {
    if (!this.el) return;
    const list = this.tab === 'filter' ? FILTERS.map((f) => [f.id, f.name]) : POSES;
    const cur = this.tab === 'filter' ? this.filter : this.pose;
    this.chips.innerHTML = list.map(([id, name]) => `<button class="replay-chip${id === cur ? ' on' : ''}" data-id="${id}">${name}</button>`).join('');
    this.el.querySelectorAll('#replayTabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === this.tab));
    const wm = this.el.querySelector('#replayWm');
    wm.classList.toggle('on', this.wm);
    wm.setAttribute('aria-pressed', String(this.wm));
    wm.textContent = this.wm ? '🏷️ نشان ✓' : '🏷️ بی‌نشان';
  }
}

// نشان‌وارهٔ کوچک «پارکور اوج» گوشهٔ پایین عکس
function drawWatermark(x, w, h) {
  const s = Math.max(14, Math.round(Math.min(w, h) * 0.04));
  const pad = Math.round(s * 0.8);
  x.save();
  x.globalAlpha = 0.88;
  x.shadowColor = 'rgba(0,0,0,0.55)';
  x.shadowBlur = s * 0.4;
  // کوه کوچک لوگو
  const k = s / 40, ox = pad, oy = h - pad - 46 * k;
  const gr = x.createLinearGradient(ox, oy + 50 * k, ox + 56 * k, oy);
  gr.addColorStop(0, '#ff7a3d');
  gr.addColorStop(1, '#ff3d8b');
  x.fillStyle = gr;
  x.beginPath();
  x.moveTo(ox, oy + 46 * k); x.lineTo(ox + 20 * k, oy + 14 * k); x.lineTo(ox + 29 * k, oy + 26 * k); x.lineTo(ox + 38 * k, oy + 6 * k); x.lineTo(ox + 56 * k, oy + 46 * k);
  x.closePath();
  x.fill();
  x.fillStyle = '#ffffff';
  x.font = `900 ${s}px Vazirmatn, Tahoma, sans-serif`;
  x.textBaseline = 'alphabetic';
  x.textAlign = 'left';
  x.direction = 'rtl';
  x.fillText('پارکور اوج', ox + 62 * k, h - pad - 4 * k);
  x.restore();
}
