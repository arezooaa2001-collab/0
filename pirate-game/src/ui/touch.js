// Virtual joystick + round action buttons with multitouch, haptics, cooldown rings and a drag/resize layout editor.
const BTN = {
  fireLeft: { i: '💣', l: 'شلیک چپ', size: 'big' }, fireRight: { i: '💣', l: 'شلیک راست', size: 'big' }, sail: { i: '⛵', l: 'بادبان' }, anchor: { i: '⚓', l: 'لنگر' },
  disembark: { i: '🚣', l: 'پیاده شدن' }, ammo: { i: '⚫', l: 'گلوله', size: 'small' }, fish: { i: '🎣', l: 'ماهیگیری', size: 'small' },
  jump: { i: '🦘', l: 'پرش', size: 'big' }, run: { i: '🏃', l: 'دویدن' }, dig: { i: '⛏️', l: 'حفاری' }, interact: { i: '✋', l: 'تعامل' }, sword: { i: '⚔️', l: 'شمشیر' },
  dance: { i: '💃', l: 'رقص', size: 'small' }, dive: { i: '🤿', l: 'شیرجه' }, cam: { i: '🎥', l: 'دوربین', size: 'small' },
};
const MODES = {
  ship: ['fireRight', 'fireLeft', 'sail', 'anchor', 'disembark', 'ammo', 'fish', 'cam'],
  foot: ['jump', 'sword', 'interact', 'dig', 'run', 'fish', 'dance', 'cam'],
  swim: ['jump', 'dive', 'interact', 'run'],
  interior: ['jump', 'interact', 'run', 'dance', 'cam'],
  none: [],
};
export const DEFAULT_LAYOUT = {
  joy: { l: 3, b: 3, s: 1 },
  ship_fireRight: { r: 3, b: 3, s: 1 }, ship_fireLeft: { r: 18, b: 3, s: 1 }, ship_sail: { r: 3.5, b: 18.5, s: 1 }, ship_anchor: { r: 16, b: 18.5, s: 1 }, ship_disembark: { r: 28.5, b: 16, s: 1 }, ship_ammo: { r: 33.5, b: 3.5, s: 1 }, ship_fish: { r: 29.5, b: 28, s: 1 }, ship_cam: { r: 4, b: 31, s: 1 },
  foot_jump: { r: 3, b: 3, s: 1 }, foot_sword: { r: 18, b: 3.5, s: 1 }, foot_interact: { r: 3.5, b: 18.5, s: 1 }, foot_dig: { r: 16, b: 17, s: 1 }, foot_run: { r: 30, b: 4, s: 1 }, foot_fish: { r: 29, b: 17, s: 1 }, foot_dance: { r: 42, b: 3.5, s: 1 }, foot_cam: { r: 4, b: 31, s: 1 },
  swim_jump: { r: 3, b: 3, s: 1 }, swim_interact: { r: 3.5, b: 18.5, s: 1 }, swim_run: { r: 18, b: 3.5, s: 1 }, swim_dive: { r: 16, b: 17, s: 1 },
  interior_jump: { r: 3, b: 3, s: 1 }, interior_interact: { r: 3.5, b: 18.5, s: 1 }, interior_run: { r: 18, b: 3.5, s: 1 }, interior_dance: { r: 30, b: 4, s: 1 }, interior_cam: { r: 4, b: 31, s: 1 },
};

// add-on buttons (feature modules): new BTN defs, extra ids per mode (new modes allowed), default layout
// and optional `when` predicates (a button whose predicate is false starts hidden; the feature toggles it later)
const WHEN = {};
export function addButtons(btns = {}, modes = {}, layout = {}, when = {}) {
  Object.assign(BTN, btns); Object.assign(WHEN, when);
  for (const m in modes) { const l = MODES[m] || (MODES[m] = []); for (const id of modes[m]) if (!l.includes(id)) l.push(id); }
  for (const k in layout) if (!DEFAULT_LAYOUT[k]) DEFAULT_LAYOUT[k] = layout[k];
}

export class TouchUI {
  constructor(root, input, opts = {}) {
    this.root = root; this.input = input; this.vibrate = opts.vibrate; this.layout = { ...DEFAULT_LAYOUT, ...(opts.layout || {}) };
    this.mode = null; this.els = {}; this.editing = false; this.sel = null; // null so the first setMode('none') hides the joystick
    this.joyEl = document.createElement('div'); this.joyEl.className = 'joy'; this.joyEl.innerHTML = '<div class="base"></div><div class="knob">🧭</div>';
    root.appendChild(this.joyEl); this.knob = this.joyEl.querySelector('.knob');
    this.btnWrap = document.createElement('div'); this.btnWrap.className = 'abtns'; root.appendChild(this.btnWrap);
    this.bindJoystick();
    this.applyJoyLayout();
  }
  applyJoyLayout() { const L = this.layout.joy; this.joyEl.style.left = `calc(var(--u)*${L.l} + var(--safe-l))`; this.joyEl.style.bottom = `calc(var(--u)*${L.b} + var(--safe-b))`; this.joyEl.style.setProperty('--s', L.s); }
  bindJoystick() {
    const el = this.joyEl; let id = null; let cx = 0, cy = 0, R = 1;
    const set = (x, y) => {
      let dx = x - cx, dy = y - cy; const d = Math.hypot(dx, dy); const m = Math.min(1, d / R);
      if (d > R) { dx = dx / d * R; dy = dy / d * R; }
      this.knob.style.transform = `translate(${dx}px,${dy}px)`;
      const dead = 0.12; const mm = m < dead ? 0 : (m - dead) / (1 - dead);
      this.input.joy.x = d > 0 ? (dx / R) * (mm / Math.max(m, 0.0001)) : 0; this.input.joy.y = d > 0 ? (-dy / R) * (mm / Math.max(m, 0.0001)) : 0;
    };
    el.addEventListener('pointerdown', (e) => {
      if (this.editing) return this.editDown(e, 'joy', el);
      e.preventDefault(); e.stopPropagation(); if (id !== null) return; id = e.pointerId; el.setPointerCapture?.(e.pointerId);
      const r = el.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; R = r.width * 0.4;
      el.classList.add('active'); this.input.joy.active = true; this.input.usingTouch = e.pointerType === 'touch' || this.input.usingTouch; set(e.clientX, e.clientY);
    });
    el.addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; e.preventDefault(); set(e.clientX, e.clientY); });
    const end = (e) => { if (e.pointerId !== id) return; id = null; el.classList.remove('active'); this.input.joy.x = this.input.joy.y = 0; this.input.joy.active = false; this.knob.style.transform = ''; };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('lostpointercapture', end);
  }
  setMode(mode) {
    if (mode === this.mode) return; this.mode = mode;
    if (this.joyEl) this.joyEl.style.display = mode === 'none' || !mode ? 'none' : '';
    this.btnWrap.innerHTML = ''; this.els = {};
    for (const id of MODES[mode] || []) {
      const d = BTN[id]; const b = document.createElement('div'); b.className = 'abtn ' + (d.size || ''); b.dataset.id = id;
      b.innerHTML = `<div class="cd"></div><span class="i">${d.i}</span><span class="l">${d.l}</span>`;
      this.btnWrap.appendChild(b); this.els[id] = b; this.placeBtn(id);
      if (!this.editing && WHEN[`${mode}_${id}`] && !WHEN[`${mode}_${id}`]()) b.classList.add('hidden');
      let pid = null;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        if (this.editing) return this.editDown(e, `${this.mode}_${id}`, b);
        if (b.classList.contains('disabled')) return;
        pid = e.pointerId; b.setPointerCapture?.(e.pointerId); b.classList.add('down');
        this.vibrate && this.vibrate(14); this.input.press(id); this.onPress && this.onPress(id);
      });
      const up = (e) => { if (e.pointerId !== pid) return; pid = null; b.classList.remove('down'); this.input.release(id); };
      b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
    }
    this.joyEl.classList.toggle('hidden', mode === 'none');
  }
  placeBtn(id) { const b = this.els[id]; if (!b) return; const L = this.layout[`${this.mode}_${id}`] || { r: 5, b: 5, s: 1 }; b.style.right = `calc(var(--u)*${L.r} + var(--safe-r))`; b.style.bottom = `calc(var(--u)*${L.b} + var(--safe-b))`; b.style.setProperty('--s', L.s); }
  setLabel(id, l) { const b = this.els[id]; if (b) { const s = b.querySelector('.l'); if (s.textContent !== l) s.textContent = l; } }
  setIcon(id, i) { const b = this.els[id]; if (b) { const s = b.querySelector('.i'); if (s.textContent !== i) s.textContent = i; } }
  setVisible(id, v) { const b = this.els[id]; if (b) b.classList.toggle('hidden', !v); }
  setEnabled(id, v) { const b = this.els[id]; if (b) b.classList.toggle('disabled', !v); }
  setOn(id, v) { const b = this.els[id]; if (b) b.classList.toggle('on', !!v); }
  setGlow(id, v) { const b = this.els[id]; if (b) b.classList.toggle('glow', !!v); }
  setCooldown(id, f) { const b = this.els[id]; if (b) b.style.setProperty('--cd', `${Math.round(f * 100)}%`); }
  setHidden(h) { this.joyEl.style.display = h ? 'none' : ''; this.btnWrap.style.display = h ? 'none' : ''; }

  // ----- layout editor -----
  startEdit(modes, onDone) {
    this.editing = true; this.root.classList.add('edit-layout'); this.editModes = modes; this.editIdx = 0; this.onEditDone = onDone;
    this.prevMode = this.mode; this.mode = null; this.setMode(modes[0]);
    const bar = document.createElement('div'); bar.className = 'layout-bar';
    bar.innerHTML = `<div>دکمه‌ها را بکش و جابه‌جا کن. برای تغییر اندازه، یک دکمه را انتخاب کن.</div>
      <div>اندازه: <input type="range" min="0.6" max="1.7" step="0.05" value="1" id="lsize"></div>
      <div style="display:flex;gap:.5em;flex-wrap:wrap;justify-content:center"><button class="btn small wood-btn" id="lmode">حالت بعدی</button><button class="btn small red" id="lreset">بازنشانی</button><button class="btn small green" id="ldone">ذخیره</button></div>`;
    this.root.appendChild(bar); this.bar = bar;
    bar.querySelector('#lsize').addEventListener('input', (e) => { if (!this.sel) return; this.layout[this.sel].s = parseFloat(e.target.value); this.applyAll(); });
    bar.querySelector('#lmode').addEventListener('click', () => { this.editIdx = (this.editIdx + 1) % modes.length; this.mode = null; this.setMode(modes[this.editIdx]); });
    bar.querySelector('#lreset').addEventListener('click', () => { this.layout = JSON.parse(JSON.stringify(DEFAULT_LAYOUT)); this.applyAll(); });
    bar.querySelector('#ldone').addEventListener('click', () => this.stopEdit());
  }
  applyAll() { this.applyJoyLayout(); for (const id in this.els) this.placeBtn(id); }
  editDown(e, key, el) {
    e.preventDefault(); e.stopPropagation();
    this.root.querySelectorAll('.sel').forEach((x) => x.classList.remove('sel')); el.classList.add('sel'); this.sel = key;
    if (!this.layout[key]) this.layout[key] = { r: 5, b: 5, s: 1 };
    this.bar.querySelector('#lsize').value = this.layout[key].s;
    const u = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--u')) || Math.min(innerWidth / 100, innerHeight * 0.018, 9);
    const start = { x: e.clientX, y: e.clientY, L: { ...this.layout[key] } };
    const move = (ev) => {
      const dx = (ev.clientX - start.x) / u, dy = (ev.clientY - start.y) / u; const L = this.layout[key];
      if (key === 'joy') { L.l = Math.max(0, start.L.l + dx); } else { L.r = Math.max(0, start.L.r - dx); }
      L.b = Math.max(0, start.L.b - dy); this.applyAll();
    };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  }
  stopEdit() {
    this.editing = false; this.root.classList.remove('edit-layout'); this.bar?.remove(); this.bar = null;
    this.root.querySelectorAll('.sel').forEach((x) => x.classList.remove('sel'));
    const m = this.prevMode; this.mode = null; this.setMode(m || 'none');
    this.onEditDone && this.onEditDone(this.layout);
  }
}
