// Starts everything: is this page inside Claude, what may it use there, the menu, the way into a
// world and back, settings and records.
import { el, store, clamp, wait, LAND } from './core/util.js';
import { T, t, num, setLang } from './ui/text.js';
import { toast, face, help } from './ui/sheets.js';
import { icon } from './ui/icons.js';
import { WORLDS } from './ui/worlds.js';
import { Menu } from './ui/menu.js';
import { WishBox } from './ui/wishbox.js';
import { Input } from './game/input.js';
import { Audio as Sound } from './audio/audio.js';

const $ = id => document.getElementById(id), HUES = ['#7fe3d6', '#ffb3a7', '#b8e986', '#8fc7ff', '#f3a8e0', '#ffd08a', '#c9b6ff', '#9df0b4'];
const SET = { v: 3, lang: 'fa', hard: 0, pace: 1, crew: 5, hold: true, voice: false, vol: .9, sfx: 1, mus: .6, q: -1, fov: 1, jolt: false, flash: true, sens: 1, invert: false };
const NEEDS = ['sample', 'room', 'user', 'db', 'downloads', 'dictation', 'tts'];

class App {
  // was: what the page held when a newer version of it was loaded over this one
  constructor(was = {}) {
    this.was = was; const first = matchMedia('(prefers-reduced-motion: reduce)').matches ? { flash: false } : {}, old = store.get('set', {}); if (old.v !== SET.v) delete old.lang; delete old.shake; this.set = { ...SET, ...first, ...old, v: SET.v }; setLang(this.set.lang); document.title = t('name');
    this.me = { name: '', av: 'h' + (1 + Math.random() * 8 | 0), typed: false, ...store.get('me', {}) }; if (!this.me.typed) this.me.name = this.me.own ? this.maker() : ''; this.color = store.get('hue', null) ?? HUES[Math.random() * HUES.length | 0]; store.set('hue', this.color); this.best = store.get('best', {}); this.found = store.get('found', {}); this.last = WORLDS.some(w => w.id === was.w) ? was.w : store.get('last', 'island'); this.cap = {}; this.got = {}; this.uid = null; this.wait = true; this.cover = $('cover'); this.run();
  }
  async run() {
    document.body.classList.toggle('touch-ui', matchMedia('(pointer: coarse)').matches); this.curtain(t('gateWait'), ''); let ok = false; for (let i = 0; i < 30 && !(ok = typeof window.claude?.use === 'function'); i++) await wait(100);
    if (!ok) { this.curtain(t('gateT'), t('gateD')); while (typeof window.claude?.use !== 'function') await wait(500); this.curtain(t('gateWait'), ''); } if (!this.gl()) { this.curtain(t('glT'), t('glD')); return; }
    for (const k of NEEDS) this.got[k] = Promise.resolve().then(() => window.claude.use(k)).then(v => this.cap[k] = v ?? null, () => this.cap[k] = null); this.got.sample.then(() => { this.wait = false; }); this.known = this.got.user.then(u => this.who(u)).catch(e => console.warn('who', e)); this.got.room.then(r => this.lobby(r)); this.open();
  }
  gl() { try { const c = document.createElement('canvas'), g = c.getContext('webgl2'); if (!g) return false; g.getExtension('WEBGL_lose_context')?.loseContext(); return true; } catch { return false; } }
  open() {
    this.sound = new Sound(this.set); this.inp = new Input($('world'), this.set); this.menu = new Menu(this); this.wishbox = new WishBox({ send: s => this.play?.wish(s), open: on => this.play?.hold(on, 'wish'), voice: () => this.cap.dictation, sound: n => this.sound.ui(n, .5) }); if (typeof this.was.d === 'string') this.wishbox.draft = this.was.d.slice(0, 2e4); this.cover.hidden = true;
    const wake = () => { this.sound.unlock(); if (!this.play?.g) this.sound.world(null), this.sound.tune(null); }; addEventListener('pointerdown', wake, { once: true, capture: true }); addEventListener('keydown', wake, { once: true, capture: true }); for (const k of ['pointerup', 'touchend', 'keydown']) addEventListener(k, () => { if (this.sound.c && this.sound.c.state !== 'running') this.sound.unlock(); }, true);
    let last = performance.now(); setInterval(() => { const n = performance.now(); if (!this.play?.g && !document.hidden) this.sound.update(Math.min(.1, (n - last) / 1000), null, null); last = n; }, 50); setTimeout(() => this.code().catch(() => {}), 900);
  }
  // the heavy part is fetched while the player is still looking around
  code() { return this.mod ??= import('./play.js').then(m => { this.play = new m.Play(this); return this.play; }).catch(e => { this.mod = null; throw e; }); }

  // ── who is playing ──
  // the game belongs to Amir, whatever name the account carries
  maker() { return T.fa ? 'امیر' : 'Amir'; }
  async who(u) { if (!u) return; const me = await u.me(); this.uid = me.id; if (!!this.me.own !== !!me.isOwner) { this.me.own = !!me.isOwner; store.set('me', this.me); } if (!this.me.typed) { this.me.name = me.isOwner ? this.maker() : (me.name ?? '').split(/\s+/)[0].slice(0, 18); this.menu?.who(); } this.merge(); }
  saveMe() { store.set('me', this.me); this.menu?.who(); this.dirty = true; clearTimeout(this.mt); this.mt = setTimeout(() => { if (this.dirty && Object.keys(this.best).length) this.push(); }, 2500); }
  remember(id) { this.last = id; store.set('last', id); }
  saveSet(k) { store.set('set', this.set); if (['vol', 'sfx', 'mus'].includes(k)) this.sound.levels(); }
  redraw() { if (this.me.own && !this.me.typed) this.me.name = this.maker(); document.title = t('name'); this.menu.draw(); this.wishbox.words(); this.play?.words(); }

  // ── how many real people are in which world ──
  lobby(r) {
    if (!r) return; let was = ''; const show = peers => { const c = {}; for (const p of peers ?? []) { const e = p.presence?.e; if (p.sameTab || p.presence?.v !== LAND || typeof e !== 'string' || !WORLDS.some(w => w.id === e)) continue; c[e] = (c[e] ?? 0) + 1; } const k = JSON.stringify(c); if (k !== was) { was = k; this.menu?.crowd(c); } };
    try { r.onPeers(c => show(c.peers), () => {}); this.here(null); } catch (e) { console.warn('lobby', e); }
  }
  here(id) { this.cap.room?.presence({ e: id, v: LAND }).catch(() => {}); }

  // ── records: the best of each person for each world ──
  async merge() {
    const db = await this.got.db; if (!db || !this.uid) return; try { const s = await db.doc('best/' + this.uid).get(); const w = s.exists ? s.data()?.w ?? {} : {}; let more = false; for (const { id } of WORLDS) { const a = w[id], b = this.best[id]; if (Array.isArray(a) && !(b && b.s >= a[0])) this.best[id] = { s: +a[0] || 0, w: +a[1] || 1, t: +a[2] || 0 }; else if (b && !(Array.isArray(a) && a[0] >= b.s)) more = true; } this.sure = !s.metadata?.fromCache; if (this.me.own && s.exists && !s.data()?.n) more = true; store.set('best', this.best); this.menu?.fact(); if (more && this.sure) this.push(); } catch (e) { console.warn('records', e); }
  }
  async push() { const db = this.cap.db; if (!db || !this.uid || !this.sure) return; if (this.writing) { this.again = true; return; } this.writing = true; this.dirty = false; const w = {}; for (const id in this.best) { const b = this.best[id]; w[id] = [b.s, b.w, Math.round(b.t)]; } try { await db.doc('best/' + this.uid).set({ w, n: this.me.typed || this.me.own ? this.me.name : '', a: this.me.av }); } catch (e) { console.warn('records', e); } this.writing = false; if (this.again) { this.again = false; this.push(); } }
  // places found so far
  seen(id, k, n) { const S = this.found[id]?.ids ? this.found[id] : this.found[id] = { ids: [] }; S.n = n; if (!S.ids.includes(k)) { S.ids.push(k); store.set('found', this.found); } }
  record(id, r) { const o = this.best[id], fresh = r.s > 0 && (!o || r.s > o.s); if (fresh) { this.best[id] = { s: r.s, w: r.w, t: Math.round(r.t) }; store.set('best', this.best); this.push(); } return { fresh }; }
  async ranks(id) {
    const db = this.cap.db ?? await Promise.race([this.got.db, wait(4000)]), L = [], mine = this.best[id]; let seen = false; if (db) try { const s = await Promise.race([db.collection('best').get(), wait(9000)]); for (const d of s?.docs ?? []) { const v = d.data(), a = v?.w?.[id]; if (!Array.isArray(a) || !(+a[0] > 0)) continue; const me = d.id === this.uid; if (me) seen = true; L.push({ id: d.id, me, name: typeof v.n === 'string' ? v.n.slice(0, 24) : '', w: +a[1] || 1, s: +a[0] }); } const no = L.filter(q => !q.name).map(q => q.id); if (no.length && this.cap.user) { const ps = await this.cap.user.profiles(no); for (const q of L) if (!q.name) q.name = ps[q.id]?.name || ''; } } catch (e) { console.warn('ranks', e); }
    if (!seen && mine) L.push({ me: true, name: this.me.name, w: mine.w, s: mine.s }); else if (mine) for (const q of L) if (q.me && mine.s > q.s) { q.s = mine.s; q.w = mine.w; } for (const q of L) q.name ||= q.me ? t('you') : t('player'); return L.sort((a, b) => b.s - a.s);
  }

  // ── screens ──
  curtain(h, p, img, more = []) { const c = this.cover; c.hidden = false; c.className = 'cover'; c.replaceChildren(...(img ? [el('img', { src: img, alt: '' })] : []), el('div', { class: 'in' }, el('h2', { text: h }), el('p', { text: p }), ...more)); return c; }
  async enter(id) {
    if (this.busy) return; this.busy = true; const w = WORLDS.find(q => q.id === id) ?? WORLDS[0]; this.remember(w.id); this.sound.unlock(); this.sound.ui('open', .6); const dots = el('div', { class: 'dots', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': t('entering') }, ...Array.from({ length: 10 }, () => el('i'))), row = el('div', { class: 'row' }), tips = [...t('tips')].sort(() => Math.random() - .5); let k = 0, off = false; const back = el('button', { class: 'btn', type: 'button', onclick: () => { off = true; if (this.play) this.play.stop = true; back.disabled = true; } }, t('back')); row.append(back);
    const c = this.curtain(T.fa ? w.fa : w.en, tips[0], `assets/e/${w.id}.webp`, [dots, row]), p = c.querySelector('p'); this.menu.show(false); this.sound.tune({ mood: 'menu', bpm: 72 }); const turn = setInterval(() => { p.textContent = tips[++k % tips.length]; }, 6500), tick = v => { [...dots.children].forEach((d, i) => d.classList.toggle('on', v * 10 > i + .3)); dots.setAttribute('aria-valuenow', Math.round(v * 100)); };
    try { const play = await this.code(); if (off) throw new Error('left'); await play.enter(w.id, tick); this.here(w.id); tick(1); clearInterval(turn); const go = el('button', { class: 'btn main', type: 'button', text: t('start') }); back.disabled = false; row.prepend(go); go.focus({ preventScroll: true }); const start = await new Promise(r => { go.onclick = () => r(true); back.onclick = () => r(false); }); if (!start) { play.leave(); return; } this.cover.hidden = true; play.go(); }
    catch (e) { clearInterval(turn); if (e?.message === 'left') { this.home(); return; } console.error('enter', e); this.curtain(t('loadErr'), T.fa ? w.fa : w.en, `assets/e/${w.id}.webp`, [el('div', { class: 'row' }, el('button', { class: 'btn main', type: 'button', text: t('retry'), onclick: () => this.enter(w.id) }), el('button', { class: 'btn', type: 'button', text: t('menu'), onclick: () => this.home() }))]); }
    finally { this.busy = false; }
  }
  state() { return { w: this.play?.g?.env?.id ?? this.last, d: this.wishbox?.draft ?? '' }; }
  home() { this.cover.hidden = true; this.menu.show(true); this.here(null); this.sound.world(null); this.sound.tune(null); this.merge(); }
}
let app; const hot = window.claude?.hot, boot = d => { if (app) return; app = new App(d && typeof d === 'object' ? d : {}); if (new URLSearchParams(location.search).has('dbg')) window.__app = app; };
hot?.snapshot?.(() => app?.state() ?? {}); if (typeof hot?.ready === 'function') { hot.ready(boot); setTimeout(boot, 1500); } else boot(hot?.data);
