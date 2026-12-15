// Keyboard, mouse (pointer lock) and true multi-touch input
import { G } from './ctx.js';
import { clamp } from './util.js';

const KEYMAP = {
  KeyE: 'interact', KeyQ: 'magic', KeyF: 'fly', KeyC: 'camera', KeyV: 'camera', KeyG: 'car', KeyR: 'size', KeyB: 'spawn', KeyM: 'map',
  KeyT: 'transform', KeyX: 'acro', KeyP: 'phone', KeyI: 'invisible', KeyL: 'lights', KeyH: 'horn', KeyK: 'pixel', KeyJ: 'magicToggle',
  KeyN: 'flySpeed', Tab: 'story', Escape: 'settings', KeyO: 'emote', KeyU: 'inventory', KeyY: 'sandbox',
};
const MENU_ACTS = new Set(['magic', 'size', 'spawn', 'map', 'phone', 'settings', 'story', 'emote', 'inventory', 'sandbox', 'magicToggle']);

class InputSys {
  constructor() {
    this.keys = new Set(); this.axis = { x: 0, y: 0 }; this.look = { dx: 0, dy: 0 }; this.wheel = 0;
    this._pressed = new Set(); this._held = new Set(); this.touchRun = false; this.isTouch = false; this.handlers = {};
    this.joy = { id: null, ox: 0, oy: 0, x: 0, y: 0 }; this.lookTouches = new Map(); this.pinch = null;
  }
  init(canvas) {
    this.canvas = canvas;
    this.isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
    addEventListener('keydown', e => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) { if (e.code === 'Escape') e.target.blur(); return; }
      if (e.code === 'Tab' || e.code === 'Space') e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      const act = KEYMAP[e.code];
      if (/^Digit[1-9]$/.test(e.code)) this.fire('digit' + e.code.slice(5));
      if (act) this.fire(act);
      if (e.code === 'Space') this.fire('jump');
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this._held.clear(); });
    canvas.addEventListener('mousedown', e => {
      if (this.isTouchEvent) return;
      if (G.uiOpen) return;
      if (document.pointerLockElement !== canvas && G.S?.settings?.pointerLock !== false) { canvas.requestPointerLock?.(); }
      if (e.button === 0) { this._held.add('break'); this.fire('primary'); }
      if (e.button === 2) { this._held.add('place'); this.fire('secondary'); }
      this.mouseDrag = { x: e.clientX, y: e.clientY };
    });
    addEventListener('mouseup', e => { if (e.button === 0) this._held.delete('break'); if (e.button === 2) this._held.delete('place'); this.mouseDrag = null; });
    addEventListener('mousemove', e => {
      if (document.pointerLockElement === canvas) { this.look.dx += e.movementX; this.look.dy += e.movementY; }
      else if (this.mouseDrag && !G.uiOpen) { this.look.dx += (e.clientX - this.mouseDrag.x) * 1.5; this.look.dy += (e.clientY - this.mouseDrag.y) * 1.5; this.mouseDrag = { x: e.clientX, y: e.clientY }; }
    });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('wheel', e => { if (!G.uiOpen) this.wheel += Math.sign(e.deltaY); }, { passive: true });
    this.initTouch();
  }
  initTouch() {
    const zone = document.getElementById('touchZone'), knob = document.getElementById('joyKnob'), base = document.getElementById('joyBase');
    const rect = () => zone.getBoundingClientRect();
    const down = e => {
      this.isTouchEvent = e.pointerType === 'touch'; if (e.pointerType === 'mouse') return;
      e.preventDefault(); zone.setPointerCapture?.(e.pointerId);
      const leftSide = e.clientX < innerWidth * 0.42 && e.clientY > innerHeight * 0.3;
      if (leftSide && this.joy.id === null) {
        this.joy = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 };
        base.style.display = 'block'; base.style.left = e.clientX + 'px'; base.style.top = e.clientY + 'px'; knob.style.transform = 'translate(-50%,-50%)';
      } else { this.lookTouches.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() }); }
    };
    const move = e => {
      if (e.pointerType === 'mouse') return; e.preventDefault();
      if (e.pointerId === this.joy.id) {
        const R = 55; let dx = e.clientX - this.joy.ox, dy = e.clientY - this.joy.oy; const d = Math.hypot(dx, dy);
        if (d > R) { dx *= R / d; dy *= R / d; }
        this.joy.x = dx / R; this.joy.y = -dy / R;
        knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      } else if (this.lookTouches.has(e.pointerId)) {
        const t = this.lookTouches.get(e.pointerId);
        if (this.lookTouches.size >= 2) {
          const pts = [...this.lookTouches.values()]; t.x = e.clientX; t.y = e.clientY;
          const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          if (this.pinch) this.wheel += (this.pinch - d) * 0.02; this.pinch = d; return;
        }
        const s = (G.S?.settings?.touchSens ?? 1) * 2.2;
        this.look.dx += (e.clientX - t.x) * s; this.look.dy += (e.clientY - t.y) * s; t.x = e.clientX; t.y = e.clientY;
      }
    };
    const up = e => {
      if (e.pointerType === 'mouse') return;
      if (e.pointerId === this.joy.id) { this.joy = { id: null, x: 0, y: 0 }; base.style.display = 'none'; }
      const t = this.lookTouches.get(e.pointerId);
      if (t) { if (performance.now() - t.t < 220 && Math.hypot(e.clientX - t.sx, e.clientY - t.sy) < 12) this.fire('tap'); this.lookTouches.delete(e.pointerId); if (this.lookTouches.size < 2) this.pinch = null; }
    };
    zone.addEventListener('pointerdown', down); zone.addEventListener('pointermove', move);
    zone.addEventListener('pointerup', up); zone.addEventListener('pointercancel', up);
    // buttons
    document.querySelectorAll('[data-act]').forEach(b => this.bindButton(b));
  }
  bindButton(b) {
    const act = b.dataset.act, hold = b.dataset.hold;
    b.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation(); this.isTouchEvent = e.pointerType === 'touch';
      b.classList.add('down');
      if (act === 'run') { this.touchRun = !this.touchRun; b.classList.toggle('on', this.touchRun); return; }
      if (hold) this._held.add(hold);
      this.fire(act);
    });
    const rel = e => { b.classList.remove('down'); if (hold) this._held.delete(hold); };
    b.addEventListener('pointerup', rel); b.addEventListener('pointercancel', rel); b.addEventListener('pointerleave', rel);
  }
  on(act, fn) { this.handlers[act] = fn; }
  fire(act) {
    if (G.uiOpen && act !== 'settings' && !MENU_ACTS.has(act)) return;
    if (MENU_ACTS.has(act) && this.handlers[act]) { this.handlers[act](); return; }
    this._pressed.add(act);
    if (this.handlers[act]) this.handlers[act]();
  }
  pressed(a) { return this._pressed.has(a); }
  held(a) {
    const k = this.keys;
    if (a === 'jump') return k.has('Space') || this._held.has('jump');
    if (a === 'run') return k.has('ShiftLeft') || k.has('ShiftRight') || this.touchRun;
    if (a === 'down') return k.has('ControlLeft') || k.has('KeyZ') || this._held.has('down');
    return this._held.has(a);
  }
  update() {
    const k = this.keys; let x = 0, y = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) y += 1; if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1; if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    if (this.joy.id !== null) { x = this.joy.x; y = this.joy.y; }
    const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
    if (G.uiOpen) { x = 0; y = 0; }
    this.axis.x = x; this.axis.y = y;
  }
  consumeLook() { const s = G.S?.settings?.sens ?? 1; const r = { dx: this.look.dx * 0.0022 * s, dy: this.look.dy * 0.0022 * s * (G.S?.settings?.invertY ? -1 : 1) }; this.look.dx = 0; this.look.dy = 0; if (G.uiOpen) { r.dx = 0; r.dy = 0; } return r; }
  consumeWheel() { const w = this.wheel; this.wheel = 0; return clamp(w, -5, 5); }
  endFrame() { this._pressed.clear(); }
}
export const Input = new InputSys();
