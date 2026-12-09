import { THREE, G, clamp, faNum } from './core.js';
import { Audio } from './audio.js';

// ---------------------------------------------------------------------------------------------
// Photo mode: time stops (or keeps going), the HUD hides and the camera floats free around a
// point you steer with the stick. Filters, focal length, roll, time of day, depth of field and a
// shutter that saves a full-resolution picture with the filter, vignette and a small stamp.
// ---------------------------------------------------------------------------------------------
const $ = (id) => document.getElementById(id);
export const FILTERS = [
  { id: 'none', name: 'عادی', css: 'none' },
  { id: 'cine', name: 'سینمایی', css: 'contrast(1.14) saturate(1.18) brightness(.96)', tint: 'rgba(0,70,90,.16)', blend: 'soft-light', bars: true, vig: 0.55 },
  { id: 'bw', name: 'سیاه‌وسفید', css: 'grayscale(1) contrast(1.22) brightness(1.03)', vig: 0.5 },
  { id: 'old', name: 'قدیمی', css: 'sepia(.72) contrast(1.06) brightness(1.04) saturate(.85)', vig: 0.7, grain: true },
  { id: 'warm', name: 'غروب گرم', css: 'saturate(1.3) contrast(1.05) brightness(1.03)', tint: 'rgba(255,120,30,.28)', blend: 'soft-light', vig: 0.35 },
  { id: 'cold', name: 'سرد', css: 'saturate(.9) contrast(1.08) brightness(1.04)', tint: 'rgba(40,120,255,.26)', blend: 'soft-light', vig: 0.35 },
  { id: 'dream', name: 'رؤیایی', css: 'saturate(1.3) brightness(1.08) contrast(.92)', glow: true, tint: 'rgba(255,170,230,.18)', blend: 'screen', vig: 0.3 },
  { id: 'neon', name: 'نئون', css: 'saturate(1.9) contrast(1.22) hue-rotate(-14deg)', tint: 'rgba(170,0,255,.18)', blend: 'overlay', vig: 0.6 },
];

export class PhotoMode {
  // hooks: { camera, renderer, gfx, env, cam (the game camera state), hiRes(fn), achieve(id) }
  constructor(hooks) {
    this.h = hooks; this.on = false; this.freeze = true; this.filter = FILTERS[0];
    this.target = new THREE.Vector3(); this.roll = 0; this.fov = 60; this.dof = false; this.hide = false;
    this.poseT = 0; this.poseI = 0; this.grid = false; this.last = null;
    this._d = new THREE.Vector3();
    const chips = $('phFilters');
    for (const f of FILTERS) {
      const b = document.createElement('button'); b.textContent = f.name; b.dataset.f = f.id;
      b.addEventListener('click', () => { this.setFilter(f); Audio.play('click'); });
      chips.appendChild(b);
    }
    const tg = (id, fn) => $(id).addEventListener('click', (e) => { fn(); Audio.play('click'); this.sync(); });
    tg('phHide', () => { this.hide = !this.hide; });
    tg('phFreeze', () => { this.freeze = !this.freeze; });
    tg('phDof', () => { this.dof = !this.dof; });
    tg('phGrid', () => { this.grid = !this.grid; });
    tg('phPose', () => this.pose());
    tg('phMin', () => { this.mini = !this.mini; });
    $('phExit').addEventListener('click', () => this.exit());
    $('phShot').addEventListener('click', () => this.shoot());
    $('phAgain').addEventListener('click', () => { $('phPrev').classList.add('hidden'); });
    $('phSave').addEventListener('click', () => this.save());
    $('phFov').addEventListener('input', (e) => { this.fov = +e.target.value; });
    $('phRoll').addEventListener('input', (e) => { this.roll = +e.target.value; });
    $('phTime').addEventListener('input', (e) => { G.save.hours = +e.target.value; this.h.env.setTime(G.save.hours); this.timeSet = true; });
    // the panel and its sliders must not turn the camera or move the stick
    for (const id of ['phPanel', 'phTop', 'phPrev']) $(id).addEventListener('pointerdown', (e) => e.stopPropagation());
  }
  toggle() { if (this.on) this.exit(); else this.enter(); }
  enter() {
    const p = G.player; if (!p || this.on || G.state !== 'play') return;
    this.on = true;
    const c = this.h.cam, cam = this.h.camera;
    this.saved = { fov: cam.fov, dist: c.dist, pitch: c.pitch, hours: G.save.hours };
    this.target.copy(c.target);
    this.home = this.target.clone();
    c.dist = clamp(c.curDist || c.dist, 2.5, 30);
    this.fov = Math.round(cam.fov); this.roll = 0; this.timeSet = false;
    $('phFov').value = this.fov; $('phRoll').value = 0; $('phTime').value = G.save.hours.toFixed(1);
    document.body.classList.add('photo');
    $('photo').classList.remove('hidden'); $('phPrev').classList.add('hidden');
    for (const m of ['emotes']) $(m).classList.add('hidden');
    this.setFilter(this.filter);
    this.sync();
    Audio.play('shutter');
  }
  exit() {
    if (!this.on) return;
    this.on = false;
    const cam = this.h.camera, c = this.h.cam;
    cam.fov = this.saved.fov; cam.updateProjectionMatrix();
    c.dist = clamp(this.saved.dist, 2.6, 13); c.pitch = clamp(c.pitch, -0.12, 1.3);
    if (this.timeSet) { G.save.hours = this.saved.hours; this.h.env.setTime(G.save.hours); }
    if (G.player) G.player.root.visible = true;
    this.h.renderer.domElement.style.filter = '';
    this.h.gfx.setDof && this.h.gfx.setDof(null);
    document.body.classList.remove('photo');
    $('photo').classList.add('hidden');
  }
  setFilter(f) {
    this.filter = f;
    for (const b of $('phFilters').children) b.classList.toggle('on', b.dataset.f === f.id);
    this.h.renderer.domElement.style.filter = f.css === 'none' ? '' : f.css;
    const fr = $('phFrame');
    fr.style.setProperty('--tint', f.tint || 'transparent');
    fr.style.setProperty('--blend', f.blend || 'normal');
    fr.style.setProperty('--vig', String(f.vig || 0));
    fr.classList.toggle('bars', !!f.bars); fr.classList.toggle('glow', !!f.glow); fr.classList.toggle('grain', !!f.grain);
  }
  sync() {
    $('phHide').classList.toggle('on', this.hide);
    $('phFreeze').classList.toggle('on', this.freeze);
    $('phDof').classList.toggle('on', this.dof);
    $('phDof').classList.toggle('hidden', !(this.h.gfx.post > 0));
    $('phGrid').classList.toggle('on', this.grid);
    $('phMin').classList.toggle('on', !!this.mini); $('phMin').textContent = this.mini ? '▴' : '▾'; $('photo').classList.toggle('min', !!this.mini);
    $('phFrame').classList.toggle('grid', this.grid);
    if (G.player) G.player.root.visible = !this.hide;
  }
  pose() {
    const p = G.player; if (!p || p.drive || p.seated || p.seq) return;
    const list = ['wave', 'cheer', 'dance'];
    p.emote = null; p.doEmote(list[this.poseI++ % list.length]);
    this.poseT = 0.9;   // let the pose play out for a moment, then stop time again
  }
  // is the world stopped this frame?
  frozen() { return this.on && this.freeze && this.poseT <= 0; }
  update(dt, inp, up) {
    if (!this.on) return;
    if (this.poseT > 0) this.poseT -= dt;
    const c = this.h.cam;
    // the stick moves the point the camera looks at, along the ground relative to the view
    const sp = (3 + c.dist * 0.45) * dt;
    const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw);
    this.target.x += (fx * inp.y - fz * inp.x) * sp;
    this.target.z += (fz * inp.y + fx * inp.x) * sp;
    this.target.y += up * sp;
    // stay near where photo mode started (the world around it is what is loaded)
    const dx = this.target.x - this.home.x, dz = this.target.z - this.home.z, d = Math.hypot(dx, dz), R = 45;
    if (d > R) { this.target.x = this.home.x + dx / d * R; this.target.z = this.home.z + dz / d * R; }
    this.target.y = clamp(this.target.y, this.home.y - 6, this.home.y + 40);
  }
  camera() {
    const c = this.h.cam, cam = this.h.camera, d = this._d;
    const pitch = c.pitch;
    d.set(Math.sin(c.yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(c.yaw) * Math.cos(pitch));
    cam.position.copy(this.target).addScaledVector(d, c.dist);
    if (cam.position.y < 0.15) cam.position.y = 0.15;
    if (Math.abs(cam.fov - this.fov) > 0.01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
    cam.lookAt(this.target);
    if (this.roll) cam.rotateZ(this.roll * Math.PI / 180);
    const g = this.h.gfx;
    if (g.setDof) g.setDof(this.dof ? { focus: cam.position.distanceTo(this.target), aperture: 0.00045 * 60 / Math.max(15, this.fov) } : null);
  }
  // ---------------------------------------------------------------------------- the shutter
  shoot() {
    if (!this.on || this.busy) return;
    this.busy = true;
    const f = this.filter;
    let url = null;
    try {
      this.h.hiRes(() => {
        const src = this.h.renderer.domElement, W = src.width, H = src.height;
        const out = document.createElement('canvas'); out.width = W; out.height = H;
        const x = out.getContext('2d');
        x.filter = f.css === 'none' ? 'none' : f.css;
        x.drawImage(src, 0, 0);
        x.filter = 'none';
        if (f.glow) { x.globalAlpha = 0.38; x.globalCompositeOperation = 'screen'; x.filter = 'blur(' + Math.round(W / 90) + 'px)'; x.drawImage(out, 0, 0); x.filter = 'none'; x.globalAlpha = 1; }
        if (f.tint) { x.globalCompositeOperation = f.blend || 'source-over'; x.fillStyle = f.tint; x.fillRect(0, 0, W, H); }
        x.globalCompositeOperation = 'source-over';
        if (f.grain) { const n = Math.round(W * H / 900); x.fillStyle = 'rgba(255,240,210,.09)'; for (let i = 0; i < n; i++) x.fillRect(Math.random() * W, Math.random() * H, 1.5, 1.5); }
        if (f.vig) { const g = x.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.32, W / 2, H / 2, Math.hypot(W, H) * 0.55); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,' + f.vig + ')'); x.fillStyle = g; x.fillRect(0, 0, W, H); }
        if (f.bars) { const b = Math.max(0, (H - W / 2.39) / 2); x.fillStyle = '#000'; x.fillRect(0, 0, W, b); x.fillRect(0, H - b, W, b); }
        // a small stamp in the corner
        const s = Math.max(14, Math.round(H / 42));
        x.font = '800 ' + s + 'px Vazirmatn, Tahoma, sans-serif'; x.textAlign = 'left'; x.direction = 'rtl';
        x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = s * 0.4;
        x.fillStyle = 'rgba(255,194,26,.92)';
        const by = f.bars ? Math.max(0, (H - W / 2.39) / 2) : 0;
        x.fillText('صنعت‌شهر', s * 0.9, H - by - s * 0.9);
        x.shadowBlur = 0;
        url = out.toDataURL('image/jpeg', 0.92);
      });
    } catch (e) { console.warn(e); }
    this.busy = false;
    const fl = $('phFlash'); fl.classList.remove('go'); void fl.offsetWidth; fl.classList.add('go');
    Audio.play('shutter');
    if (!url) { $('phMsg').textContent = 'گرفتن عکس ممکن نشد.'; return; }
    this.last = url;
    G.save.stats.photos = (G.save.stats.photos || 0) + 1;
    $('phImg').src = url; $('phMsg').textContent = 'عکس شمارهٔ ' + faNum(G.save.stats.photos);
    $('phPrev').classList.remove('hidden');
    this.h.achieve('photo');
  }
  save() {
    if (!this.last) return;
    const name = 'sanatshahr-' + new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14) + '.jpg';
    const A = window.AndroidApp;
    if (A && A.savePhoto) {
      let r = 'fail';
      try { r = A.savePhoto(this.last, name); } catch (e) { /* bridge missing */ }
      $('phMsg').textContent = r === 'gallery' ? 'در گالری گوشی (پوشهٔ صنعت‌شهر) ذخیره شد.' : r === 'file' ? 'در پوشهٔ عکس‌های برنامه ذخیره شد.' : 'ذخیره نشد؛ دوباره امتحان کن.';
      Audio.play(r === 'fail' ? 'deny' : 'ding');
      return;
    }
    try {
      const a = document.createElement('a'); a.href = this.last; a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      $('phMsg').textContent = 'دانلود شد. اگر دانلود نشد، روی عکس انگشت نگه دار و «ذخیره تصویر» را بزن.';
    } catch (e) { $('phMsg').textContent = 'روی عکس انگشت نگه دار و «ذخیره تصویر» را بزن.'; }
    Audio.play('ding');
  }
}
