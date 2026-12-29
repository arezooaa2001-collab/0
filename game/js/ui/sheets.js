// Everything that opens over the page: settings, name and face, records, help, credits.
import { el } from '../core/util.js';
import { icon } from './icons.js';
import { T, t, num, clock, pick, setLang } from './text.js';
import { WORLDS } from './worlds.js';
import { MODELS, OTHER, link, BY } from './credits.js';

const A = { base: 'assets/' };
export const face = id => `${A.base}p/${/^h([1-9]|1[0-2])$/.test(id) ? id : 'h1'}.webp`;
export function toast(text, ms = 3200) { const box = document.getElementById('toasts'); const d = el('div', { text }); box.append(d); while (box.children.length > 3) box.firstChild.remove(); setTimeout(() => d.remove(), ms); }

// one dialog at a time; the page behind it waits
export function sheet(title, body, onClose) {
  document.querySelector('dialog')?.close(); const d = el('dialog', { 'aria-label': title }), x = el('button', { class: 'sq', 'aria-label': t('close'), onclick: () => d.close() }, icon('close')); const b = el('div', { class: 'body' }); d.append(el('header', {}, el('h2', { text: title }), x), b); d.addEventListener('close', () => { d.remove(); onClose?.(); }); d.addEventListener('click', e => { if (e.target === d) d.close(); }); d.addEventListener('keydown', e => e.stopPropagation()); document.body.append(d); body(b, d); d.showModal(); x.blur(); return d;
}
const row = (label, ctl, note) => el('div', { class: 'set' }, el('span', { text: label }), ctl, note ? el('small', { text: note }) : null);
const seg = (vals, cur, fn, name) => { const s = el('div', { class: 'seg', role: 'group', 'aria-label': name }); vals.forEach(([v, l]) => s.append(el('button', { type: 'button', text: l, 'aria-pressed': String(v === cur), onclick: e => { for (const b of s.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); fn(v); } }))); return s; };
const sw = (v, fn, name) => el('button', { type: 'button', class: 'sw', role: 'switch', 'aria-label': name, 'aria-checked': String(!!v), onclick: e => { const n = e.currentTarget.getAttribute('aria-checked') !== 'true'; e.currentTarget.setAttribute('aria-checked', String(n)); fn(n); } });
const range = (v, a, b, fn, name) => el('input', { type: 'range', min: a, max: b, step: (b - a) / 40, value: v, 'aria-label': name, oninput: e => fn(+e.target.value) });

export function settings(app, inGame, onClose) {
  const s = app.set, put = (k, v) => { s[k] = v; app.saveSet(k); };
  return sheet(t('settings'), b => {
    b.append(row(t('lang'), seg([['fa', 'فارسی'], ['en', 'English']], s.lang, v => { put('lang', v); setLang(v); app.redraw(); settings(app, inGame, onClose); }, t('lang'))),
      el('div', { class: 'grp', text: t('game') }), row(t('hard'), seg(t('hards').map((l, i) => [i, l]), s.hard, v => put('hard', v), t('hard'))), row(t('pace'), seg(t('paces').map((l, i) => [i, l]), s.pace, v => put('pace', v), t('pace'))), row(t('crew'), seg([3, 5, 7, 9].map(n => [n, num(n)]), s.crew, v => put('crew', v), t('crew'))), row(t('hold'), sw(s.hold, v => put('hold', v), t('hold'))), app.cap.tts ? row(t('voice'), sw(s.voice, v => put('voice', v), t('voice'))) : '', el('button', { class: 'btn', type: 'button', onclick: () => { app.wishbox?.home(); toast(t('done')); } }, icon('move'), t('resetBtn')),
      el('div', { class: 'grp', text: t('sound') }), row(t('vol'), range(s.vol, 0, 1, v => put('vol', v), t('vol'))), row(t('effects'), range(s.sfx, 0, 1, v => put('sfx', v), t('effects'))), row(t('music'), range(s.mus, 0, 1, v => put('mus', v), t('music'))),
      el('div', { class: 'grp', text: t('picture') }), row(t('quality'), seg(t('q').map((l, i) => [i - 1, l]), s.q, v => put('q', v), t('quality')), inGame ? t('qNote') : null), row(t('fov'), range(s.fov, .8, 1.3, v => put('fov', v), t('fov'))), row(t('jolt'), sw(s.jolt, v => put('jolt', v), t('jolt'))), row(t('flash'), sw(s.flash, v => put('flash', v), t('flash'))),
      el('div', { class: 'grp', text: t('controls') }), row(t('sens'), range(s.sens, .3, 2.5, v => put('sens', v), t('sens'))), row(t('invert'), sw(s.invert, v => put('invert', v), t('invert'))), ...keys());
  }, onClose);
}
const keys = () => { const k = el('div', { class: 'keys' }), touch = matchMedia('(pointer: coarse)').matches; for (const [a, b] of touch ? t('touch') : t('keys')) k.append(touch ? el('b', { text: a }) : el('kbd', { text: a }), el('span', { text: b })); return [k]; };
export function help(app, onClose) { return sheet(t('help'), b => { t('helpT').forEach((h, i) => b.append(el('div', { class: 'helpd' }, el('h3', { text: h }), el('p', { text: t('helpD')[i] })))); b.append(el('div', { class: 'grp', text: t('controls') }), ...keys(), el('p', { class: 'usage', text: t('usage') }), el('button', { class: 'btn', type: 'button', onclick: () => credits() }, icon('info'), t('credits'))); }, onClose); }

export function profile(app, onClose) {
  return sheet(t('me'), (b, d) => {
    const f = el('input', { class: 'field', maxlength: 18, value: app.me.name, 'aria-label': t('yourname'), dir: 'auto', enterKeyHint: 'done', oninput: e => { app.me.name = e.target.value.trim(); app.me.typed = !!app.me.name; app.saveMe(); }, onkeydown: e => { if (e.key === 'Enter') d.close(); } }), g = el('div', { class: 'faces' }); for (let i = 1; i <= 12; i++) { const id = 'h' + i; g.append(el('button', { type: 'button', 'aria-label': `${t('face')} ${num(i)}`, 'aria-pressed': String(app.me.av === id), onclick: e => { app.me.av = id; app.saveMe(); for (const c of g.children) c.setAttribute('aria-pressed', String(c === e.currentTarget)); } }, el('img', { src: face(id), alt: '' }))); }
    b.append(el('label', {}, el('span', { text: t('yourname') }), f), g, el('button', { class: 'btn main', type: 'button', text: t('done'), onclick: () => d.close() }));
  }, onClose);
}

export function records(app, id, onClose) {
  return sheet(t('records'), b => {
    const L = el('div', { class: 'recs' }), S = el('select', { class: 'field', 'aria-label': t('records'), onchange: () => show(S.value) }, ...WORLDS.map(w => el('option', { value: w.id, text: T.fa ? w.fa : w.en, selected: w.id === id }))); const show = async id => { L.replaceChildren(); const rows = await app.ranks(id); if (S.value !== id) return; if (!rows.length) { L.append(el('p', { text: t('norec') })); return; } rows.slice(0, 30).forEach((r, i) => L.append(el('div', { class: r.me ? 'me' : '' }, el('span', { text: num(i + 1) }), el('b', { text: r.name }), el('span', { text: `${t('wave')} ${num(r.w)}` }), el('span', { text: num(r.s) })))); };
    b.append(S, L, el('p', { class: 'usage', text: t('recNote') })); show(S.value);
  }, onClose);
}
export function credits(onClose) {
  return sheet(t('credits'), b => { const a = (h, x) => el('a', { href: h, target: '_blank', rel: 'noopener noreferrer', text: x }); b.append(el('p', { class: 'by', text: t('by') }), el('p', { class: 'lic', text: t('lic') }), el('div', { class: 'lic' }, ...MODELS.map(([n, by, id]) => el('div', {}, a(link(id), n), `, ${by} (`, a(BY, 'CC BY 4.0'), ')')), ...OTHER.map(([n, by, h]) => el('div', {}, a(h, n), ': ' + by)))); const pre = el('pre', { class: 'lic', style: { whiteSpace: 'pre-wrap', direction: 'ltr', textAlign: 'left', fontFamily: 'inherit' } }); b.append(el('button', { class: 'btn', type: 'button', text: 'MIT', onclick: async e => { e.currentTarget.remove(); try { pre.textContent = await (await fetch('licenses.txt')).text(); } catch { pre.textContent = 'licenses.txt'; } } }), pre); }, onClose);
}
export { clock, pick };
