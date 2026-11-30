const clampZ = (v) => Math.max(-0.4, Math.min(0.4, v));
// ورودی: صفحه‌کلید، موس (قفل نشانگر)، لمس (جوی‌استیک پویا + دکمه‌ها)، دسته بازی
export class Input {
  constructor(canvas, touchUI) {
    this.canvas = canvas;
    this.keys = new Set();
    this.camDX = 0;
    this.camDY = 0;
    this.jumpQueued = false;
    this.slideQueued = false;
    this.trickQueued = false;
    this.grappleQueued = false;
    this.focusTouch = false;
    this.mirror = false;
    this.lefty = false; // حالت چپ‌دست: دکمه‌ها سمت چپ، جوی‌استیک حرکت سمت راست
    this.jumpTouch = false;
    this.slideTouch = false;
    this.joy = { active: false, id: -1, x: 0, y: 0, ox: 0, oy: 0 };
    this.lookTouch = { id: -1, x: 0, y: 0 };
    this.pinch = null; // زوم با دو انگشت
    this.zoom = 0;
    this.onView = null;
    this.enabled = true;
    this.pointerLocked = false;
    this.dragMouse = false;
    this.touchUI = touchUI;
    // دونفره: بازیکن ۱ با WASD، بازیکن ۲ با دستهٔ بازی یا کلیدهای جهت
    this.split = false;
    this.p2 = { jumpQueued: false, slideQueued: false, trickQueued: false, grappleQueued: false, padA: false, padB: false, padX: false, padY: false, camDX: 0 };
    this.onPause = null;
    this.onChat = null;
    this.bind();
  }

  bind() {
    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      const k = e.code;
      if (k === 'Space' || k.startsWith('Arrow')) e.preventDefault();
      if (!this.keys.has(k)) {
        if (this.split) {
          const P = this.p2;
          if (k === 'Enter' || k === 'NumpadEnter' || k === 'Numpad0' || k === 'ControlRight') { P.jumpQueued = true; e.preventDefault(); this.keys.add(k); return; }
          if (k === 'ShiftRight' || k === 'Slash' || k === 'NumpadDecimal') { P.slideQueued = true; this.keys.add(k); return; }
          if (k === 'Period' || k === 'Numpad1') { P.trickQueued = true; this.keys.add(k); return; }
          if (k === 'Comma' || k === 'Numpad2') { P.grappleQueued = true; this.keys.add(k); return; }
        }
        if (k === 'Space') this.jumpQueued = true;
        if (k === 'ShiftLeft' || k === 'ShiftRight' || k === 'KeyC' || k === 'ControlLeft') this.slideQueued = true;
        if (k === 'KeyF') this.trickQueued = true;
        if (k === 'KeyQ' || k === 'KeyG') this.grappleQueued = true;
        if (k === 'Escape' || k === 'KeyP') this.onPause && this.onPause();
        if (k === 'KeyV') this.onView && this.onView();
        if (k === 'Enter' || k === 'KeyT') {
          e.preventDefault();
          this.onChat && this.onChat();
        }
      }
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    const c = this.canvas;
    c.addEventListener('wheel', (e) => { this.zoom += clampZ(e.deltaY * 0.0012); }, { passive: true });
    c.addEventListener('mousedown', (e) => {
      if (!this.enabled || e.pointerType === 'touch') return;
      if (e.button === 0 && !this.pointerLocked && this.allowLock) {
        try {
          const r = c.requestPointerLock && c.requestPointerLock();
          if (r && r.catch) r.catch(() => {});
        } catch (err) { /* ignore */ }
      }
      this.dragMouse = true;
    });
    window.addEventListener('mouseup', () => (this.dragMouse = false));
    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === c;
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (this.pointerLocked || this.dragMouse) {
        this.camDX += e.movementX;
        this.camDY += e.movementY;
      }
    });

    // لمس
    const T = this.touchUI;
    if (!T) return;
    const zone = T.zone;
    zone.addEventListener('touchstart', (e) => {
      if (!this.enabled) return;
      for (const t of e.changedTouches) {
        const moveSide = this.lefty ? t.clientX > window.innerWidth * 0.55 : t.clientX < window.innerWidth * 0.45;
        if (moveSide && !this.joy.active) {
          this.joy = { active: true, id: t.identifier, x: 0, y: 0, ox: t.clientX, oy: t.clientY };
          T.showJoy(t.clientX, t.clientY);
        } else if (this.lookTouch.id === -1) {
          this.lookTouch = { id: t.identifier, x: t.clientX, y: t.clientY };
        } else if (!this.pinch) {
          // انگشت دوم سمت راست: زوم
          this.pinch = { id: t.identifier, x: t.clientX, y: t.clientY, d: Math.hypot(t.clientX - this.lookTouch.x, t.clientY - this.lookTouch.y) };
        }
      }
      e.preventDefault();
    }, { passive: false });
    zone.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.joy.id) {
          const R = 52;
          let dx = t.clientX - this.joy.ox, dy = t.clientY - this.joy.oy;
          const l = Math.hypot(dx, dy);
          if (l > R) {
            // جوی‌استیک دنبال انگشت می‌آید
            this.joy.ox += (dx / l) * (l - R);
            this.joy.oy += (dy / l) * (l - R);
            dx = t.clientX - this.joy.ox; dy = t.clientY - this.joy.oy;
            T.moveJoyBase(this.joy.ox, this.joy.oy);
          }
          this.joy.x = dx / R;
          this.joy.y = dy / R;
          T.moveKnob(dx, dy);
        } else if (t.identifier === this.lookTouch.id) {
          if (!this.pinch) {
            this.camDX += (t.clientX - this.lookTouch.x) * 1.6;
            this.camDY += (t.clientY - this.lookTouch.y) * 1.6;
          }
          this.lookTouch.x = t.clientX;
          this.lookTouch.y = t.clientY;
        } else if (this.pinch && t.identifier === this.pinch.id) {
          this.pinch.x = t.clientX;
          this.pinch.y = t.clientY;
        }
      }
      if (this.pinch && this.lookTouch.id !== -1) {
        const d = Math.hypot(this.pinch.x - this.lookTouch.x, this.pinch.y - this.lookTouch.y);
        this.zoom += clampZ((this.pinch.d - d) * 0.006);
        this.pinch.d = d;
      }
      e.preventDefault();
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.joy.id) {
          this.joy = { active: false, id: -1, x: 0, y: 0, ox: 0, oy: 0 };
          T.hideJoy();
        }
        if (t.identifier === this.lookTouch.id) this.lookTouch = { id: -1, x: 0, y: 0 };
        if (this.pinch && (t.identifier === this.pinch.id || this.lookTouch.id === -1)) this.pinch = null;
      }
    };
    zone.addEventListener('touchend', end);
    zone.addEventListener('touchcancel', end);
    const btn = (el, down, up) => {
      el.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); el.classList.add('pressed'); down(); }, { passive: false });
      const u = (e) => { e.preventDefault(); el.classList.remove('pressed'); up(); };
      el.addEventListener('touchend', u);
      el.addEventListener('touchcancel', u);
      el.addEventListener('mousedown', (e) => { e.preventDefault(); down(); });
      el.addEventListener('mouseup', () => up());
    };
    btn(T.jump, () => { this.jumpQueued = true; this.jumpTouch = true; }, () => (this.jumpTouch = false));
    btn(T.slide, () => { this.slideQueued = true; this.slideTouch = true; }, () => (this.slideTouch = false));
    if (T.trick) btn(T.trick, () => { this.trickQueued = true; }, () => {});
    if (T.grapple) btn(T.grapple, () => { this.grappleQueued = true; }, () => {});
    if (T.focus) btn(T.focus, () => { this.focusTouch = true; }, () => (this.focusTouch = false));
  }

  // ورودی بازیکن دوم (دونفره): اولین دستهٔ بازی، وگرنه کلیدهای جهت + Enter/Shift راست
  readP2(camYaw) {
    const k = this.keys, P = this.p2;
    let mx = 0, my = 0, jumpHeld = k.has('Enter') || k.has('NumpadEnter') || k.has('Numpad0') || k.has('ControlRight'), slideHeld = k.has('ShiftRight') || k.has('Slash'), focusHeld = k.has('Numpad3');
    if (k.has('ArrowUp')) my += 1;
    if (k.has('ArrowDown')) my -= 1;
    if (k.has('ArrowLeft')) mx -= 1;
    if (k.has('ArrowRight')) mx += 1;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = Array.from(pads || []).find((g) => g && g.connected !== false);
    if (gp) {
      const dz = (v) => (Math.abs(v) < 0.15 ? 0 : v);
      mx += dz(gp.axes[0] || 0);
      my -= dz(gp.axes[1] || 0);
      P.camDX += dz(gp.axes[2] || 0) * 14;
      const btn = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
      const a = btn(0), b = btn(1) || btn(7), x = btn(2), y = btn(3);
      if (a && !P.padA) P.jumpQueued = true;
      if (b && !P.padB) P.slideQueued = true;
      if (y && !P.padY) P.trickQueued = true;
      if (x && !P.padX) P.grappleQueued = true;
      P.padA = a; P.padB = b; P.padX = x; P.padY = y;
      jumpHeld = jumpHeld || a;
      slideHeld = slideHeld || b;
      focusHeld = focusHeld || btn(4) || btn(5);
      if (btn(9) && !P.padStart) this.onPause && this.onPause();
      P.padStart = btn(9);
    }
    let mag = Math.hypot(mx, my);
    if (mag > 1) { mx /= mag; my /= mag; mag = 1; }
    const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
    const out = { x: fx * my - fz * mx, z: fz * my + fx * mx, mag, jump: P.jumpQueued, jumpHeld, slide: P.slideQueued, slideHeld, trick: P.trickQueued, grapple: P.grappleQueued, focusHeld, camDX: P.camDX, camDY: 0 };
    P.jumpQueued = P.slideQueued = P.trickQueued = P.grappleQueued = false;
    P.camDX = 0;
    if (!this.enabled) { out.x = out.z = out.mag = 0; out.jump = out.slide = false; }
    return out;
  }
  // خواندن ورودی نسبت به جهت دوربین
  read(camYaw) {
    const k = this.keys;
    let mx = 0, my = 0;
    const arrows = !this.split;
    if (k.has('KeyW') || (arrows && k.has('ArrowUp'))) my += 1;
    if (k.has('KeyS') || (arrows && k.has('ArrowDown'))) my -= 1;
    if (k.has('KeyA') || (arrows && k.has('ArrowLeft'))) mx -= 1;
    if (k.has('KeyD') || (arrows && k.has('ArrowRight'))) mx += 1;
    if (this.joy.active) {
      let jx = this.joy.x, jy = -this.joy.y;
      const jm = Math.hypot(jx, jy);
      if (jm < 0.14) { jx = 0; jy = 0; }
      else {
        // اگر انگشت تقریباً مستقیم است، دقیقاً مستقیم برو (بدون کشیده شدن به چپ و راست)
        let a = Math.atan2(jx, jy);
        const snap = Math.PI / 2;
        const near = Math.round(a / snap) * snap;
        if (Math.abs(a - near) < 0.24) a = near;
        const k = Math.min(1, (jm - 0.14) / 0.76);
        jx = Math.sin(a) * k; jy = Math.cos(a) * k;
      }
      mx += jx;
      my += jy;
    }
    let jumpHeld = k.has('Space') || this.jumpTouch;
    let focusHeld = k.has('KeyE') || this.focusTouch;
    let slideHeld = this.slideTouch || k.has('ShiftLeft') || k.has('KeyC');
    // دسته بازی
    const pads = this.split ? [] : navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp) continue;
      const dz = (v) => (Math.abs(v) < 0.15 ? 0 : v);
      mx += dz(gp.axes[0] || 0);
      my -= dz(gp.axes[1] || 0);
      this.camDX += dz(gp.axes[2] || 0) * 14;
      this.camDY += dz(gp.axes[3] || 0) * 10;
      const a = gp.buttons[0] && gp.buttons[0].pressed;
      const b = (gp.buttons[1] && gp.buttons[1].pressed) || (gp.buttons[7] && gp.buttons[7].pressed);
      if (a && !this._padA) this.jumpQueued = true;
      const y = gp.buttons[3] && gp.buttons[3].pressed, x = gp.buttons[2] && gp.buttons[2].pressed;
      if (y && !this._padY) this.trickQueued = true;
      if (x && !this._padX) this.grappleQueued = true;
      this._padY = y; this._padX = x;
      if ((gp.buttons[4] && gp.buttons[4].pressed) || (gp.buttons[5] && gp.buttons[5].pressed)) focusHeld = true;
      if (b && !this._padB) this.slideQueued = true;
      if (gp.buttons[9] && gp.buttons[9].pressed && !this._padStart) this.onPause && this.onPause();
      this._padA = a; this._padB = b; this._padStart = gp.buttons[9] && gp.buttons[9].pressed;
      jumpHeld = jumpHeld || a;
    }
    if (this.mirror) mx = -mx;
    let mag = Math.hypot(mx, my);
    if (mag > 1) { mx /= mag; my /= mag; mag = 1; }
    // تبدیل به جهان: جلو = جهت دوربین
    const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
    const rx = -fz, rz = fx;
    const out = {
      x: fx * my + rx * mx,
      z: fz * my + rz * mx,
      mag,
      jump: this.jumpQueued,
      jumpHeld,
      slide: this.slideQueued || false,
      slideHeld,
      trick: this.trickQueued,
      grapple: this.grappleQueued,
      focusHeld,
      camDX: this.mirror ? -this.camDX : this.camDX,
      camDY: this.camDY,
      zoom: this.zoom,
    };
    this.zoom = 0;
    this.jumpQueued = false;
    this.slideQueued = false;
    this.trickQueued = false;
    this.grappleQueued = false;
    this.camDX = 0;
    this.camDY = 0;
    if (!this.enabled) { out.x = out.z = out.mag = 0; out.jump = out.slide = out.trick = out.grapple = out.focusHeld = false; }
    return out;
  }
}
