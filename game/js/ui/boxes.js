// The panels in the middle of the world: pause, the end of a game, a picture just taken.
import { el } from '../core/util.js';
import { icon } from './icons.js';
import { T, t, num, clock } from './text.js';
import { settings, help, sheet, toast } from './sheets.js';

const btn = (ic, k, fn, c = '') => el('button', { class: 'btn ' + c, type: 'button', onclick: fn }, icon(ic), t(k));
export function pauseBox(play) {
  const g = play.g, app = play.app, friends = !play.alone; const L = [...g.people.values()].sort((a, b) => b.score - a.score).slice(0, 12).map(p => el('div', {}, el('i', { style: { background: p.color } }), el('span', { text: p.name }), el('small', { text: p === g.me ? t('you') : p.bot ? t('ai') : t('friend') }), el('span', { text: num(Math.round(p.score)) })));
  const main = el('div', { class: 'box', dir: T.l.dir }, el('h2', { text: t('pause') }), friends ? el('p', { class: 'usage', text: t('onlinePause') }) : null, btn('play', 'resume', () => play.resume(), 'main'), el('div', { class: 'two' }, btn('camera', 'photo', () => play.photo(true)), btn('gear', 'settings', () => settings(app, true)), btn('help', 'help', () => help(app)), btn('move', 'unpin', () => play.arrange())), el('div', { class: 'who' }, ...L), btn('exit', 'leave', () => play.leave()));
  return el('div', { class: 'veil', dir: T.l.dir }, main);
}
export function overBox(play, r) {
  const S = (v, k) => el('div', {}, el('b', { text: v }), el('span', { text: t(k) })), rank = el('p', { hidden: true }); r.ranks?.then(L => { const i = L.findIndex(q => q.me); if (i >= 0 && L.length > 1) { rank.textContent = `${t('rank')}: ${num(i + 1)}`; rank.hidden = false; } }).catch(() => {}); return el('div', { class: 'veil' }, el('div', { class: 'box wide', dir: T.l.dir }, el('h2', { text: r.fresh ? t('newbest') : t('over') }), el('p', { text: r.why }), el('div', { class: 'stats' }, S(num(r.s), 'score'), S(num(r.w), 'waves'), S(clock(r.t), 'time'), S(num(r.kills), 'kills'), S(num(r.wishes), 'wrotes'), S(num(r.tsunamis), 'tsunamis'), S(num(r.found ?? 0), 'places')), rank, btn('again', 'again', () => play.again(), 'main'), btn('exit', 'leave', () => play.leave())));
}
export function shotBox(play, blob) {
  const url = URL.createObjectURL(blob), dl = play.app.cap.downloads; return sheet(t('photo'), (b, d) => {
    b.classList.add('shotb'); b.append(el('img', { src: url, alt: '' })); const save = dl ? btn('save', 'saveIt', async () => { try { await dl.save({ filename: `${play.g?.env.id ?? 'world'}.jpg`, data: blob }); toast(t('saved')); d.close(); } catch (e) { if (e?.code !== 'declined') toast(t('noSave')); } }, 'main') : null; if (save) b.append(save); else b.append(el('p', { class: 'usage', text: t('noSave') }));
  }, () => URL.revokeObjectURL(url));
}
