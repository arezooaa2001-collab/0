// میان‌پردهٔ داستان: کارت عنوان، گفت‌وگوی تایپ‌شونده با چهرهٔ گوینده و دوربین سینمایی روی مسیر.
// با game.overlay کار می‌کند (شبیه‌سازی می‌ایستد، صحنه زنده می‌ماند)؛ با لمس/Space جلو می‌رود، با «رد کردن» یا Esc تمام می‌شود.
import * as THREE from 'three';
import { SPEAKERS } from './story-data.js';
import { fa } from './util.js';

const V3 = THREE.Vector3;
const CPS = 38; // سرعت تایپ (حرف در ثانیه)

export class Cutscene {
  // opts: { title, subtitle, lines[], boss (StoryBoss برای نمایش)، onDone }
  constructor(game, opts) {
    this.g = game;
    this.o = opts;
    this.lines = opts.lines || [];
    this.i = opts.title ? -1 : 0; // -1 = کارت عنوان
    this.t = 0;
    this.lt = 0;
    this.chars = 0;
    this.camPos = new V3();
    this.camLook = new V3();
    this.want = new V3();
    this.wantLook = new V3();
    this.tmp = new V3();
    this.snap = true;
  }
  get active() { return this.g.overlay === this; }

  start() {
    const g = this.g, a = g.audio;
    this.prevTheme = a.themeId;
    if (a.setTheme) a.setTheme('persia');
    this.fov = g.camera.fov;
    g.camera.fov = 50;
    g.camera.updateProjectionMatrix();
    this.prevOverlay = g.overlay;
    g.overlay = this;
    document.body.classList.add('story-cine-on');
    this.build();
    this.onKey = (e) => {
      if (!this.active) return;
      if (e.code === 'Escape') this.finish();
      else if (e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'ArrowLeft') this.next();
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    addEventListener('keydown', this.onKey, true);
    this.show();
    return this;
  }
  build() {
    const el = (this.el = document.createElement('div'));
    el.className = 'story-cine';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'میان‌پردهٔ داستان');
    el.innerHTML = `<i class="story-bar top"></i><i class="story-bar bot"></i>
      <div class="story-title" hidden><small></small><b></b><span class="story-orn" aria-hidden="true">✦ ✧ ✦</span></div>
      <div class="story-box" hidden><div class="story-face" aria-hidden="true"></div><div class="story-say"><b class="story-who"></b><p class="story-text" aria-hidden="true"></p></div><span class="story-more" aria-hidden="true">◀</span></div>
      <div class="story-count" aria-hidden="true"></div>
      <button class="btn small story-skip" type="button">رد کردن ⏭</button>`;
    el.querySelector('.story-skip').onclick = (e) => { e.stopPropagation(); this.g.ui.click(); this.finish(); };
    el.addEventListener('pointerdown', (e) => { if (!e.target.closest('.story-skip')) this.next(); });
    document.getElementById('ui').appendChild(el);
    requestAnimationFrame(() => el.classList.add('on'));
  }
  // نمایش خط فعلی یا کارت عنوان
  show() {
    const el = this.el, o = this.o;
    this.lt = 0;
    this.chars = this.g.save.s.reduceMotion ? 1e9 : 0;
    this.shown = -1;
    const title = el.querySelector('.story-title'), box = el.querySelector('.story-box');
    if (this.i < 0) {
      title.hidden = false;
      title.querySelector('small').textContent = o.subtitle || '';
      title.querySelector('b').textContent = o.title;
      box.hidden = true;
      el.querySelector('.story-count').textContent = '';
      return;
    }
    title.hidden = true;
    const ln = this.lines[this.i];
    const sp = SPEAKERS[ln.speaker] || SPEAKERS['راوی'];
    const color = this.speakerColor(sp);
    box.hidden = false;
    box.classList.remove('story-in');
    void box.offsetWidth;
    box.classList.add('story-in');
    box.setAttribute('aria-label', `${ln.speaker}: ${ln.text}`);
    const face = box.querySelector('.story-face');
    face.textContent = sp.icon;
    face.style.setProperty('--c', color);
    const who = box.querySelector('.story-who');
    who.textContent = sp.player ? this.g.save.s.playerName || ln.speaker : ln.speaker;
    who.style.color = color;
    box.querySelector('.story-text').textContent = '';
    box.classList.remove('done');
    el.querySelector('.story-count').textContent = `${fa(this.i + 1)} / ${fa(this.lines.length)}`;
    if (sp.player && this.i === this.firstPlayerLine()) this.g.player.char.wave && this.g.player.char.wave();
  }
  firstPlayerLine() { return this.lines.findIndex((l) => (SPEAKERS[l.speaker] || {}).player); }
  speakerColor(sp) {
    if (sp.player) return this.g.displayColor ? this.g.displayColor() : sp.color;
    const b = sp.bot && this.botOf(sp.bot);
    return (b && b.color) || sp.color;
  }
  botOf(id) { return this.g.bots && this.g.bots.bots.find((b) => b.persona && b.persona.id === id); }
  lineDone() { return this.i < 0 ? this.lt > 0.6 : this.shown >= this.lines[this.i].text.length; }
  next() {
    if (!this.active) return;
    if (this.i >= 0 && !this.lineDone()) { this.chars = 1e9; return; }
    this.i++;
    if (this.i >= this.lines.length) return this.finish();
    this.show();
  }
  finish() {
    if (this.done) return;
    this.done = true;
    const g = this.g;
    removeEventListener('keydown', this.onKey, true);
    if (g.overlay === this) g.overlay = this.prevOverlay && this.prevOverlay !== this ? this.prevOverlay : null;
    document.body.classList.remove('story-cine-on');
    this.el.classList.remove('on');
    setTimeout(() => this.el.remove(), 350);
    g.camera.fov = this.fov;
    g.camera.updateProjectionMatrix();
    if (this.o.boss) this.o.boss.group.visible = false;
    if (g.audio.setTheme && this.prevTheme) g.audio.setTheme(this.prevTheme);
    if (g.clock) g.clock.getDelta();
    this.o.onDone && this.o.onDone();
  }

  // ---------- حلقه ----------
  frame(realDt) {
    const g = this.g, dt = Math.min(0.1, realDt);
    this.t += dt;
    this.lt += dt;
    // صحنه زنده: سکوهای متحرک، حالت ایستادهٔ دونده‌ها، آسمان
    g.t += dt;
    g.course.updateColliders(g.t);
    g.course.update(g.t, dt);
    g.player.updateVisual(dt);
    g.bots.update(dt, g.t, g.camera.position);
    if (this.o.boss) this.bossPos = this.o.boss.preview(dt);
    this.updateText(dt);
    this.updateCamera(dt);
    g.world.update(dt, g.camera, this.camLook);
    return true;
  }
  updateText(dt) {
    if (this.i < 0) {
      if (this.lt > 3.2) this.next();
      return;
    }
    const len = this.lines[this.i].text.length;
    if (this.shown < len) {
      this.chars += dt * CPS;
      const n = Math.min(len, Math.floor(this.chars));
      if (n !== this.shown) {
        this.shown = n;
        this.el.querySelector('.story-text').textContent = this.lines[this.i].text.slice(0, n);
        if (n >= len) { this.doneAt = this.lt; this.el.querySelector('.story-box').classList.add('done'); }
      }
    } else if (this.lt - this.doneAt > 2.8 + len / 40) this.next(); // خودکار جلو برو
  }

  // ---------- دوربین ----------
  // نما بر اساس گوینده: راوی = هوایی/در امتداد مسیر/خط پایان، دونده‌ها = نمای نزدیک، خط اول رویارویی = خود باس
  shotFor(i) {
    if (i < 0) return 'aerial';
    const ln = this.lines[i], sp = SPEAKERS[ln.speaker] || {};
    if (this.o.boss && i === 0) return 'boss';
    if (sp.player) return 'hero';
    if (sp.bot && this.botOf(sp.bot)) return 'bot';
    return ['aerial', 'sweep', 'finish'][i % 3];
  }
  updateCamera(dt) {
    const g = this.g, L = g.L, B = L.bounds, cam = g.camera, W = this.want, Lk = this.wantLook;
    const shot = this.shotFor(this.i);
    const t = this.lt;
    const fwd = this.tmp.set(Math.sin(L.start.yaw), 0, Math.cos(L.start.yaw));
    if (shot === 'aerial') {
      const r = Math.min(170, Math.max(45, B.radius * 0.75)), a = (this.i < 0 ? 0.4 : 1.6 + this.i) + this.t * 0.05;
      W.set(B.center.x + Math.sin(a) * r, B.maxY + 20 + r * 0.22, B.center.z + Math.cos(a) * r);
      Lk.set(B.center.x, (B.minY + B.maxY) / 2, B.center.z);
    } else if (shot === 'sweep' || shot === 'finish') {
      const P = L.platforms;
      const u = shot === 'finish' ? 0.97 : Math.min(0.9, 0.2 + t * 0.06);
      const k = Math.floor(u * (P.length - 1)), a = P[k], b = P[Math.min(P.length - 1, k + 2)];
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
      const back = shot === 'finish' ? -10 : 8;
      W.set(a.x - (dx / l) * back + (dz / l) * 9, a.top + 7, a.z - (dz / l) * back - (dx / l) * 9);
      Lk.set(shot === 'finish' ? a.x : b.x, (shot === 'finish' ? a.top : b.top) + 1, shot === 'finish' ? a.z : b.z);
    } else if (shot === 'boss' && this.bossPos) {
      const bp = this.bossPos;
      W.set(g.player.pos.x + fwd.x * 3, g.player.pos.y + 3.2, g.player.pos.z + fwd.z * 3);
      Lk.set(bp.x, bp.y + 4, bp.z);
    } else {
      // نمای نزدیک گوینده (رو به صورتش، آرام دورش می‌چرخد)
      const ln = this.lines[this.i], sp = SPEAKERS[ln.speaker] || {};
      const b = sp.bot && this.botOf(sp.bot);
      const p = b ? b.pos : g.player.pos;
      const yaw = (b ? b.yaw : g.player.yaw) + 0.5 + Math.sin(t * 0.25) * 0.35;
      W.set(p.x + Math.sin(yaw) * 3.6, p.y + 2.0, p.z + Math.cos(yaw) * 3.6);
      Lk.set(p.x, p.y + 1.45, p.z);
    }
    this.camPos.lerp(W, this.snap ? 1 : 1 - Math.exp(-dt * 2.2));
    this.camLook.lerp(Lk, this.snap ? 1 : 1 - Math.exp(-dt * 3));
    this.snap = false;
    cam.position.copy(this.camPos);
    cam.lookAt(this.camLook);
  }
}

// کارت پایان فصل با جایزه‌ها؛ buttons = [{ label, primary, onClick }]
export function storyCard(game, { title, sub, lines, buttons }) {
  const el = document.createElement('div');
  el.className = 'story-card-wrap overlay';
  el.innerHTML = `<div class="card story-card" role="dialog" aria-modal="true"><div class="story-card-orn" aria-hidden="true">✦</div><h2></h2><p class="story-card-sub"></p><ul class="story-card-list">${lines.map((l) => `<li>${l}</li>`).join('')}</ul><div class="story-card-btns"></div></div>`;
  el.querySelector('h2').textContent = title;
  el.querySelector('.story-card-sub').textContent = sub || '';
  const row = el.querySelector('.story-card-btns');
  const close = () => el.remove();
  for (const b of buttons) {
    const btn = document.createElement('button');
    btn.className = `btn${b.primary ? ' primary' : ''}`;
    btn.textContent = b.label;
    btn.onclick = () => { game.ui.click(); if (!b.keep) close(); b.onClick && b.onClick(btn); };
    row.appendChild(btn);
  }
  document.getElementById('ui').appendChild(el);
  return { el, close };
}
