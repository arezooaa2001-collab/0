// The first screen: one large picture of the chosen world, twenty small ones to choose from.
import { el } from '../core/util.js';
import { icon } from './icons.js';
import { T, t, num, pick, setLang } from './text.js';
import { WORLDS } from './worlds.js';
import { settings, records, help, profile, face } from './sheets.js';

export class Menu {
  constructor(app) { this.app = app; this.root = document.getElementById('menu'); this.id = app.last; this.count = {}; this.draw(); addEventListener('keydown', e => this.key(e)); }
  world(id = this.id) { return WORLDS.find(w => w.id === id) ?? WORLDS[0]; }
  draw() {
    const app = this.app, R = this.root; this.pics = [el('img', { alt: '' }), el('img', { alt: '' })]; this.k = 0; this.h = el('h2'); this.say = el('p', { class: 'say' }); this.facts = el('div', { class: 'facts' }); this.go = el('button', { class: 'btn main', type: 'button', text: t('enter'), onclick: () => app.enter(this.id) }); this.face = el('img', { alt: '' }); this.nm = el('span', { dir: 'auto' }); this.btns = new Map();
    const tool = (n, k, fn) => el('button', { class: 'sq', type: 'button', 'aria-label': t(k), title: t(k), onclick: fn }, icon(n)); const tiles = el('div', { class: 'tiles' }); for (const w of WORLDS) { const n = el('i', { hidden: true }), b = el('button', { class: 'tile', type: 'button', 'aria-pressed': 'false', onclick: () => this.choose(w.id), ondblclick: () => app.enter(w.id) }, el('img', { src: `assets/e/${w.id}-s.webp`, alt: '', loading: 'lazy', decoding: 'async' }), n, el('b', { text: T.fa ? w.fa : w.en })); this.btns.set(w.id, { b, n }); tiles.append(b); }
    R.replaceChildren(el('section', { class: 'pic' }, ...this.pics, el('div', { class: 'logo' }, el('h1', { text: t('name') }), el('p', { text: t('lead') }), el('p', { class: 'by', text: t('by') })), el('button', { class: 'sq lang', type: 'button', lang: T.fa ? 'en' : 'fa', 'aria-label': T.fa ? 'English' : 'فارسی', title: T.fa ? 'English' : 'فارسی', text: T.fa ? 'EN' : 'فا', onclick: () => { app.set.lang = T.fa ? 'en' : 'fa'; app.saveSet('lang'); setLang(app.set.lang); app.redraw(); } }), el('div', { class: 'info' }, this.h, this.say, this.facts, el('div', { class: 'go' }, this.go, el('p', { class: 'usage', text: t('usage') })))),
      el('section', { class: 'deck' }, el('div', { class: 'bar' }, el('button', { class: 'meb', type: 'button', 'aria-label': t('me'), onclick: () => profile(app, () => this.who()) }, this.face, this.nm), el('claude-people'), el('claude-share'), tool('trophy', 'records', () => records(app, this.id)), tool('help', 'help', () => help(app)), tool('gear', 'settings', () => settings(app))), tiles)); this.who(); const id = this.id; this.id = null; this.choose(id, true); this.crowd(this.count);
  }
  who() { this.face.src = face(this.app.me.av); this.nm.textContent = this.app.me.name || t('player'); }
  choose(id, quiet) {
    if (id === this.id) return; const w = this.world(id), app = this.app; this.id = w.id; app.remember(w.id); for (const [k, q] of this.btns) q.b.setAttribute('aria-pressed', String(k === w.id)); const a = this.pics[this.k ^= 1], b = this.pics[this.k ^ 1], url = `assets/e/${w.id}.webp`; const show = () => { if (this.id !== w.id) return; a.classList.add('on'); b.classList.remove('on'); }; a.classList.remove('on'); a.onload = show; a.src = url; if (a.complete) show(); this.h.textContent = T.fa ? w.fa : w.en; this.say.textContent = T.fa ? w.dfa : w.den; this.fact(); if (!quiet) app.sound?.ui('tap', .5);
  }
  fact() { const w = this.world(), B = this.app.best[w.id], n = this.count[w.id] ?? 0, S = this.app.found[w.id], F = (i, s) => el('span', {}, icon(i), s); this.facts.replaceChildren(F('ride', pick(w.veh)), F('warn', w.haz.slice(0, 3).map(pick).join(T.fa ? '، ' : ', ')), F('flag', S?.ids?.length ? t('foundN', num(Math.min(S.ids.length, w.pl)), num(w.pl)) : t('placesN', num(w.pl))), ...(B ? [F('trophy', `${num(B.s)} ${t('score')}${T.fa ? '، ' : ', '}${t('wave')} ${num(B.w)}`)] : []), ...(n ? [F('people', t('here', num(n)))] : [])); }
  crowd(c) { this.count = c; for (const [k, q] of this.btns) { const n = c[k] ?? 0; q.n.hidden = !n; q.n.textContent = num(n); } this.fact(); }
  key(e) { if (this.root.hidden || document.querySelector('dialog') || !/^Arrow/.test(e.key)) return; const cols = getComputedStyle(this.root.querySelector('.tiles')).gridTemplateColumns.split(' ').length, i = WORLDS.findIndex(w => w.id === this.id), s = T.fa ? -1 : 1, j = i + ({ ArrowLeft: -s, ArrowRight: s, ArrowUp: -cols, ArrowDown: cols })[e.key]; if (j < 0 || j >= WORLDS.length) return; e.preventDefault(); this.choose(WORLDS[j].id); this.btns.get(WORLDS[j].id).b.focus({ preventScroll: false }); }
  show(on) { this.root.hidden = !on; if (on) { this.fact(); this.who(); } }
}
