// The button everything turns around: drag it anywhere, pin it, write into it as much as you like.
import { el, store, clamp } from '../core/util.js';
import { icon } from './icons.js';
import { T, t, IDEAS } from './text.js';
import { toast } from './sheets.js';

const W = 46, TOP = 8, LOW = 96;
export class WishBox {
  // o: {send(text), open(on), voice: dictation capability or null, sound}
  constructor(o) {
    this.o = o; this.at = store.get('wb', {}); this.pin = !!this.at.pin; this.seen = !!store.get('wbSeen', 0); this.draft = ''; this.old = store.get('wrote', []); this.busy = 0;
    this.dia = el('button', { class: 'dia', type: 'button' }, icon('nib')); this.cap = el('span', { class: 'cap' }); this.pn = el('button', { class: 'pn', type: 'button', onclick: e => { e.stopPropagation(); this.setPin(true); } }, icon('pin')); this.hint = el('div', { class: 'hint', hidden: true, dir: 'auto' }); this.el = el('div', { class: 'wb', hidden: true }, this.dia, this.cap, el('kbd', { text: 'Enter' }), this.pn, this.hint); document.body.append(this.el); this.words(); this.drag(); addEventListener('resize', () => this.place()); this.state();
  }
  words() { this.cap.textContent = t('write'); this.dia.setAttribute('aria-label', t('write')); this.pn.setAttribute('aria-label', t('pinIt')); this.pn.title = t('pinIt'); if (!this.hint.hidden) this.hint.textContent = t(this.done ? 'placeIt' : 'dragHint'); }
  get way() { return innerWidth < innerHeight ? 'p' : 'l'; }
  place() { const p = this.at[this.way] ?? [.5, 0], w = innerWidth, h = innerHeight; this.x = clamp(p[0] * w, W + 2, w - W - 2); this.y = clamp(p[1] * h, TOP, h - LOW); this.move(); }
  move() { this.el.style.transform = `translate(${this.x.toFixed(1)}px, ${this.y.toFixed(1)}px)`; this.el.classList.toggle('low', this.y > innerHeight * .55); this.hint.style.setProperty('--hx', `${Math.round(clamp(this.x, 123, Math.max(123, innerWidth - 123)) - this.x)}px`); document.documentElement.style.setProperty('--stack', Math.abs(this.x - innerWidth / 2) < Math.min(240, innerWidth * .4) && this.y < 70 ? `${Math.round(this.y + 96 + (this.hint.hidden || this.el.hidden ? 0 : 66))}px` : 'calc(12px + var(--sat))'); }
  keep() { this.at[this.way] = [this.x / innerWidth, this.y / innerHeight]; this.at.pin = this.pin; store.set('wb', this.at); }
  home() { this.at = {}; this.pin = false; this.place(); this.keep(); this.state(); }
  setPin(on) { this.pin = on; this.keep(); this.state(); this.o.sound?.('tick'); if (on) { this.told(); toast(t('pinned'), 1800); this.done?.(); } }
  state() { this.el.classList.toggle('loose', !this.pin); this.pn.hidden = this.pin; }
  told() { this.seen = true; store.set('wbSeen', 1); this.hint.hidden = true; this.place(); }
  show(on) { this.el.hidden = !on; clearTimeout(this.ht); if (on) { if (this.home1 === undefined) { this.home1 = 1; this.ask(t('dragHint'), 10); } this.place(); } else this.close(true); }
  // the note beside it, only until it has been used once
  ask(s, sec) { clearTimeout(this.ht); this.hint.hidden = this.seen && sec > 0; if (this.hint.hidden) return; this.hint.textContent = s; if (sec) this.ht = setTimeout(() => { this.hint.hidden = true; this.place(); }, sec * 1000); }
  // put it somewhere else: the page calls this from the pause screen, done runs when it is pinned
  arrange(done) { this.done = done; this.show(true); this.pin = false; this.state(); this.ask(t('placeIt'), 0); this.place(); }
  think(n) { this.el.classList.toggle('busy', n > 0); }
  // tap opens, pulling moves while it is loose, holding a pinned one loosens it
  drag() {
    const d = this.dia; let id = null, x = 0, y = 0, far = false, hold = 0; d.addEventListener('pointerdown', e => { if (e.button > 0) return; e.stopPropagation(); id = e.pointerId; x = e.clientX - this.x; y = e.clientY - this.y; far = false; try { d.setPointerCapture(id); } catch { /* pointer already gone */ } if (this.pin) hold = setTimeout(() => { if (id === null || far) return; far = true; this.pin = false; this.state(); navigator.vibrate?.(25); this.o.sound?.('tick'); }, 480); this.dx = e.clientX; this.dy = e.clientY; });
    d.addEventListener('pointermove', e => { if (e.pointerId !== id) return; const m = Math.hypot(e.clientX - this.dx, e.clientY - this.dy); if (m > 7) { clearTimeout(hold); if (this.pin) { far = true; return; } far = true; this.el.classList.add('drag'); } if (far && !this.pin) { this.x = clamp(e.clientX - x, W + 2, innerWidth - W - 2); this.y = clamp(e.clientY - y, TOP, innerHeight - LOW); this.move(); if (m > 40) this.hint.hidden = true; } });
    const up = e => { if (e.pointerId !== id) return; id = null; clearTimeout(hold); this.el.classList.remove('drag'); if (far) { this.keep(); this.skip = performance.now(); } }; d.addEventListener('pointerup', up); d.addEventListener('pointercancel', up); d.addEventListener('click', () => { if (performance.now() - (this.skip ?? -999) < 350 || this.done) return; this.open(); }); d.addEventListener('contextmenu', e => e.preventDefault());
  }
  get opened() { return !!this.p; }
  toggle() { if (this.p) this.close(); else this.open(); }
  open() {
    if (this.p || this.el.hidden) return; this.told(); const touch = matchMedia('(pointer: coarse)').matches, note = this.o.open?.(true); const ta = this.ta = el('textarea', { rows: 3, dir: 'auto', placeholder: IDEAS[Math.random() * IDEAS.length | 0][T.fa ? 0 : 1], 'aria-label': t('wTitle'), value: this.draft, spellcheck: false, oninput: () => this.grow() }); this.ls = el('div', { class: 'ls', hidden: true });
    this.mic = this.o.voice?.() ? el('button', { class: 'sq', type: 'button', 'aria-label': t('dictate'), title: t('dictate'), onclick: () => this.talk() }, icon('mic')) : null; const ok = el('button', { class: 'btn gold', type: 'button', onclick: () => this.send() }, icon('check'), t('ok')); const tab = (ic, k, fn) => el('button', { class: 'btn', type: 'button', onclick: fn }, icon(ic), t(k));
    this.p = el('div', { class: 'wp', role: 'dialog', 'aria-label': t('wTitle') }, el('div', { class: 'hd' }, el('h2', { text: t('wTitle') }), el('button', { class: 'sq', type: 'button', 'aria-label': t('cancel'), onclick: () => this.close() }, icon('close'))), ta, el('small', { class: 'opt', text: t('wHint') }), this.ls, el('div', { class: 'ft' }, this.mic, tab('bulb', 'ideas', () => this.list('ideas')), this.old.length ? tab('clock', 'recent', () => this.list('recent')) : null, ok), note ? el('small', { text: note }) : null);
    this.p.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); this.close(); } else if (e.key === 'Enter' && e.target === ta && !e.isComposing && ((!touch && !e.shiftKey) || e.ctrlKey || e.metaKey)) { e.preventDefault(); this.send(); } }); this.p.addEventListener('keyup', e => e.stopPropagation()); document.body.append(this.p); this.el.style.visibility = 'hidden'; this.grow(); ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length); this.o.sound?.('open');
  }
  grow() { const a = this.ta; if (!a) return; this.draft = a.value; a.style.height = 'auto'; a.style.height = Math.min(a.scrollHeight + 2, innerHeight * .4) + 'px'; }
  list(k) { const L = this.ls; if (this.lk === k && !L.hidden && k !== 'ideas') { L.hidden = true; return; } this.lk = k; L.hidden = false; const items = k === 'recent' ? this.old : [...IDEAS].sort(() => Math.random() - .5).slice(0, 5).map(q => q[T.fa ? 0 : 1]); L.replaceChildren(...items.map(s => el('button', { type: 'button', text: s.length > 160 ? s.slice(0, 160) + '…' : s, onclick: () => { this.ta.value = s; this.grow(); L.hidden = true; this.ta.focus(); } }))); }
  // speaking instead of typing
  talk() {
    const d = this.o.voice?.(); if (!d) return; if (this.on) { d.stop().catch(() => {}); return; } const base = () => this.ta?.value ?? ''; let kept = base(), off = []; const put = (s, fin) => { if (!this.ta) return; const v = kept + (kept && !/\s$/.test(kept) ? ' ' : '') + s; this.ta.value = v; if (fin) kept = v; this.grow(); };
    const p = d.start(); off.push(d.onPartial(({ text }) => put(text)), d.onFinal(({ text }) => put(text, true)), d.onState(({ state }) => { this.on = state === 'listening'; this.mic?.classList.toggle('on', this.on); if (state === 'idle') { for (const f of off) f?.(); off = []; } })); p.catch(e => { this.on = false; this.mic?.classList.remove('on'); for (const f of off) f?.(); if (e?.code === 'not_granted') this.mic?.remove(); });
  }
  send() { const s = (this.ta?.value ?? '').trim(); if (!s) { this.ta?.focus(); return; } this.old = [s, ...this.old.filter(q => q !== s)].slice(0, 20); store.set('wrote', this.old.map(q => q.slice(0, 6000))); this.draft = ''; this.close(true); this.o.sound?.('type'); this.o.open?.(false); this.o.send(s); }
  close(quiet) { if (!this.p) return; if (this.on) this.o.voice?.()?.stop().catch(() => {}); this.p.remove(); this.p = this.ta = null; this.el.style.visibility = ''; if (!quiet) { this.o.sound?.('close'); this.o.open?.(false); } }
}
