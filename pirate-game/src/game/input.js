// Unified input: keyboard + mouse on desktop, virtual joystick/buttons/drag/pinch on touch (fed by ui/touch.js).
export const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'space', KeyE: 'interact', ShiftLeft: 'run', ShiftRight: 'run', KeyF: 'dig', KeyQ: 'sword', KeyR: 'sail', KeyX: 'anchor',
  KeyG: 'disembark', KeyZ: 'fireLeft', KeyC: 'fireRight', KeyM: 'map', Tab: 'map', Escape: 'menu', KeyP: 'photo', KeyV: 'camera',
  Digit1: 'ammo1', Digit2: 'ammo2', Digit3: 'ammo3', KeyT: 'fish', KeyB: 'dance', KeyH: 'cheer', KeyJ: 'jump',
};

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set(); this.held = new Set(); this.pressed = new Set(); this.released = new Set();
    this.joy = { x: 0, y: 0, active: false };
    this.look = { dx: 0, dy: 0 }; this.zoom = 0; this.enabled = true; this.usingTouch = false;
    this.canvasPointers = new Map(); this.pinchDist = 0;
    addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      const a = KEYMAP[e.code]; if (!a) return;
      if (a === 'map' || a === 'space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (!this.keys.has(e.code)) { this.keys.add(e.code); this.press(a); }
    });
    addEventListener('keyup', (e) => { const a = KEYMAP[e.code]; if (!a) return; this.keys.delete(e.code); this.release(a); });
    addEventListener('blur', () => { this.keys.clear(); this.held.clear(); this.joy.x = this.joy.y = 0; });
    // canvas pointer: camera drag / pinch
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') this.usingTouch = true;
      canvas.setPointerCapture?.(e.pointerId);
      this.canvasPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.canvasPointers.size === 2) this.pinchDist = this.pinchDistance();
      this.onCanvasTap?.(e);
    });
    canvas.addEventListener('pointermove', (e) => {
      const p = this.canvasPointers.get(e.pointerId); if (!p) return;
      if (this.canvasPointers.size >= 2) {
        p.x = e.clientX; p.y = e.clientY; const d = this.pinchDistance();
        if (this.pinchDist > 0) this.zoom += (this.pinchDist - d) / 300; this.pinchDist = d; return;
      }
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      const k = e.pointerType === 'touch' ? 1.35 : 1;
      this.look.dx += dx * k; this.look.dy += dy * k;
    });
    const up = (e) => { this.canvasPointers.delete(e.pointerId); if (this.canvasPointers.size < 2) this.pinchDist = 0; };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('lostpointercapture', up);
    canvas.addEventListener('wheel', (e) => { this.zoom += Math.sign(e.deltaY) * 0.08; e.preventDefault(); }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  pinchDistance() { const p = [...this.canvasPointers.values()]; return p.length < 2 ? 0 : Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y); }
  press(a) { if (!this.enabled && a !== 'menu') return; this.held.add(a); this.pressed.add(a); this.onPress?.(a); }
  release(a) { this.held.delete(a); this.released.add(a); }
  isHeld(a) { return this.held.has(a); }
  wasPressed(a) { return this.pressed.has(a); }
  // movement vector combining keys and joystick (x right, y forward)
  move() {
    let x = this.joy.x, y = this.joy.y;
    if (this.held.has('left')) x -= 1; if (this.held.has('right')) x += 1;
    if (this.held.has('up')) y += 1; if (this.held.has('down')) y -= 1;
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    return { x, y, mag: Math.min(1, l) };
  }
  consumeLook() { const l = { dx: this.look.dx, dy: this.look.dy, zoom: this.zoom }; this.look.dx = this.look.dy = 0; this.zoom = 0; return l; }
  endFrame() { this.pressed.clear(); this.released.clear(); }
  clear() { this.held.clear(); this.pressed.clear(); this.joy.x = this.joy.y = 0; this.keys.clear(); }
}
