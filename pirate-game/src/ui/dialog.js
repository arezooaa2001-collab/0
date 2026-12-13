// Conversation box (portrait, name, role, typewriter text, choices), subtitles, chapter cards,
// cutscene letterbox with skip button and fade-to-black.
import { NPCS } from '../world/data.js';
import { fa } from '../core/util.js';

const EXTRA = {
  parrot: { name: 'طوطی', role: 'همسفر پرحرف', emoji: '🦜', bg: ['#9be7a0', '#2f9d55'] },
  player: { name: 'ناخدا', role: 'ناخدای جوان', emoji: '🧑‍✈️', bg: ['#ffe28a', '#d98d12'] },
  redbeard: { name: 'ناخدا ریش‌قرمز', role: 'دزد دریایی رقیب', emoji: '🏴‍☠️', bg: ['#ff9a7a', '#a52a1a'] },
  ghost: { name: 'ناخدای ارواح', role: 'کشتی ارواح', emoji: '👻', bg: ['#c9f7ff', '#4aa3b8'] },
};
const FACE = {
  bahram: ['🧓', '#bfe7ff', '#3c78b0'], taraneh: ['👩‍🎨', '#c7f0df', '#2f7d6d'], kian: ['👦', '#cfeaff', '#5fa8d3'], rahim: ['👳', '#f6d2e4', '#9b3d6b'],
  jahangir: ['🧔', '#ffe0b8', '#8a5a2b'], goli: ['👩‍🍳', '#ffd6d0', '#c84b4b'], niloofar: ['👩‍🔬', '#e0d8ff', '#5b4a8a'], yunes: ['👴', '#fff0b0', '#d4a82e'],
  shirin: ['👩', '#c8f2e6', '#1f8a70'], monkeyKing: ['🐵', '#fff0a8', '#c48a1a'],
};
const ALIAS = { Q: 'parrot', P: 'player' };

export class Dialog {
  constructor(root, game) {
    this.root = root; this.game = game; this.isOpen = false; this.portraits = new Map();
    const L = this.layer = document.createElement('div'); L.className = 'dlg-layer noev';
    L.innerHTML = `
      <div class="cine-bar top"></div><div class="cine-bar bot"></div>
      <button class="btn small wood-btn skip hidden">رد کردن ⏭</button>
      <div class="dialog paper hidden" role="dialog">
        <div class="portrait"></div>
        <div class="body">
          <div class="who"><span class="nm"></span><small class="rl"></small></div>
          <div class="txt"><span class="shown"></span><span class="rest"></span></div>
          <div class="choices hidden"></div>
        </div>
        <div class="next">▼</div>
      </div>
      <div class="subtitle hidden"></div>
      <div class="chapter-card hidden"><div class="n"></div><div class="t"></div><div class="line"></div><div class="d"></div></div>
      <div class="fade-black"></div>`;
    root.appendChild(L);
    const q = (s) => L.querySelector(s);
    this.e = { box: q('.dialog'), por: q('.portrait'), nm: q('.nm'), rl: q('.rl'), shown: q('.shown'), rest: q('.rest'), ch: q('.choices'), next: q('.next'),
      sub: q('.subtitle'), card: q('.chapter-card'), fade: q('.fade-black'), skip: q('.skip') };
    this.e.box.addEventListener('pointerup', (ev) => { if (ev.target.closest('.choices button')) return; ev.stopPropagation(); this.advance(); });
    this.e.ch.addEventListener('click', (ev) => {
      const b = ev.target.closest('button[data-i]'); if (!b) return; ev.stopPropagation();
      const c = this.choices && this.choices[+b.dataset.i]; this.sfx('click'); this.close(); c && c.onPick && c.onPick();
    });
    this.e.skip.addEventListener('click', (ev) => { ev.stopPropagation(); this.sfx('click'); const f = this.onSkip; f && f(); });
    document.addEventListener('keydown', (ev) => {
      if (!this.isOpen) return;
      if (['Space', 'Enter', 'KeyE', 'NumpadEnter'].includes(ev.code)) {
        ev.preventDefault(); ev.stopPropagation();
        if (this.choices && this.idx >= this.lines.length - 1 && this.typed) { const b = this.e.ch.querySelector('button'); b && b.click(); return; }
        this.advance();
      } else if (/^Digit[1-9]$/.test(ev.code) && this.choices && this.typed && this.idx >= this.lines.length - 1) {
        const b = this.e.ch.querySelector(`button[data-i="${+ev.code.slice(5) - 1}"]`); if (b) { ev.preventDefault(); ev.stopPropagation(); b.click(); }
      }
    }, true);
  }
  sfx(n) { try { this.game.audio && this.game.audio.play(n); } catch (e) { /* ignore */ } }
  fill(text) {
    const st = this.game.state || {};
    return String(text || '').replace(/\{name\}/g, st.name || 'ناخدا').replace(/\{parrot\}/g, st.parrotName || 'طوطی');
  }
  /** lines: [{who, text}] or [[who, text]]; opts: { onDone, choices:[{text, onPick}] } */
  show(lines, opts = {}) {
    this.lines = (lines || []).map((l) => (Array.isArray(l) ? { who: l[0], text: l[1] } : l));
    if (!this.lines.length) { opts.onDone && opts.onDone(); return; }
    this.onDone = opts.onDone || null; this.choices = opts.choices && opts.choices.length ? opts.choices : null;
    this.idx = -1; this.isOpen = true;
    this.e.box.classList.remove('hidden', 'out'); this.layer.classList.add('dlg-open');
    this.sfx('open');
    this.nextLine();
  }
  speaker(who) {
    who = ALIAS[who] || who; const st = this.game.state || {};
    const n = NPCS[who]; const x = EXTRA[who];
    let name = n ? n.name : x ? x.name : who; let role = n ? n.role : x ? x.role : '';
    if (who === 'parrot') name = st.parrotName || name;
    if (who === 'player') name = st.name ? `ناخدا ${st.name}` : name;
    return { id: who, name, role };
  }
  portrait(id) {
    if (this.portraits.has(id)) return this.portraits.get(id);
    let url = null; try { url = this.game.portrait ? this.game.portrait(id) : null; } catch (e) { url = null; }
    if (url) this.portraits.set(id, url);
    return url;
  }
  nextLine() {
    this.idx++;
    if (this.idx >= this.lines.length) { this.finish(); return; }
    const L = this.lines[this.idx]; const sp = this.speaker(L.who);
    const e = this.e;
    e.nm.textContent = sp.name; e.rl.textContent = sp.role || ''; e.rl.classList.toggle('hidden', !sp.role);
    if (this.curWho !== sp.id) {
      this.curWho = sp.id;
      const url = this.portrait(sp.id); e.por.innerHTML = '';
      if (url) { const img = new Image(); img.src = url; img.alt = sp.name; e.por.appendChild(img); e.por.style.background = ''; }
      else {
        const f = FACE[sp.id] || (EXTRA[sp.id] ? [EXTRA[sp.id].emoji, ...EXTRA[sp.id].bg] : ['🙂', '#d8ecff', '#5aa9d6']);
        e.por.innerHTML = `<span class="medal">${f[0]}</span>`; e.por.style.background = `radial-gradient(circle at 45% 35%, ${f[1]}, ${f[2]})`;
      }
      e.por.classList.remove('pop'); void e.por.offsetWidth; e.por.classList.add('pop');
    }
    e.ch.classList.add('hidden'); e.ch.innerHTML = '';
    e.box.classList.toggle('player', sp.id === 'player');
    this.full = this.fill(L.text); this.pos = 0; this.typed = false;
    e.shown.textContent = ''; e.rest.textContent = this.full; e.next.classList.add('hidden');
    clearInterval(this.tw);
    const step = Math.max(1, Math.round(this.full.length / 90));
    this.tw = setInterval(() => {
      this.pos = Math.min(this.full.length, this.pos + step);
      // avoid splitting a word mid-way: reveal up to the next space so letter joining stays stable
      let p = this.pos; const sp2 = this.full.indexOf(' ', p); if (sp2 !== -1 && sp2 - p < 12) p = sp2; else p = this.full.length > p ? p : this.full.length;
      e.shown.textContent = this.full.slice(0, p); e.rest.textContent = this.full.slice(p);
      this.pos = p;
      if (p >= this.full.length) this.endType();
    }, 34);
  }
  endType() {
    clearInterval(this.tw); this.typed = true; const e = this.e;
    e.shown.textContent = this.full; e.rest.textContent = '';
    const last = this.idx >= this.lines.length - 1;
    if (last && this.choices) {
      e.ch.innerHTML = this.choices.map((c, i) => `<button class="btn small ${c.color || (i === 0 ? '' : 'wood-btn')}" data-i="${i}">${c.icon ? c.icon + ' ' : ''}<span></span></button>`).join('');
      [...e.ch.querySelectorAll('button span')].forEach((s, i) => { s.textContent = this.fill(this.choices[i].text); });
      e.ch.classList.remove('hidden'); e.next.classList.add('hidden');
    } else e.next.classList.remove('hidden');
  }
  advance() {
    if (!this.isOpen) return;
    if (!this.typed) { this.endType(); return; }
    if (this.idx >= this.lines.length - 1 && this.choices) return; // wait for a choice
    this.sfx('click'); this.nextLine();
  }
  finish() { const cb = this.onDone; this.close(); cb && cb(); }
  close() {
    if (!this.isOpen) return; this.isOpen = false; clearInterval(this.tw); this.curWho = null; this.layer.classList.remove('dlg-open');
    const b = this.e.box; b.classList.add('out'); setTimeout(() => { if (!this.isOpen) b.classList.add('hidden'); }, 220);
  }
  subtitle(text, dur = 3.5) {
    const s = this.e.sub; s.textContent = this.fill(text); s.classList.remove('hidden', 'out');
    clearTimeout(this.subT); this.subT = setTimeout(() => { s.classList.add('out'); setTimeout(() => s.classList.add('hidden'), 400); }, dur * 1000);
  }
  chapterCard(num, title, sub = '', dur = 3.5) {
    const c = this.e.card;
    c.querySelector('.n').textContent = typeof num === 'number' ? `فصل ${fa(num)}` : (num || '');
    c.querySelector('.t').textContent = title || ''; c.querySelector('.d').textContent = this.fill(sub || '');
    c.classList.remove('hidden', 'out'); void c.offsetWidth;
    this.sfx('achievement');
    clearTimeout(this.cardT); this.cardT = setTimeout(() => { c.classList.add('out'); setTimeout(() => c.classList.add('hidden'), 700); }, dur * 1000);
  }
  /** Letterbox bars + optional skip button. Adds class "cine" on the UI root (hides HUD and touch controls). */
  cutscene(on, onSkip) {
    this.onSkip = on ? onSkip || null : null;
    this.layer.classList.toggle('cine-on', !!on);
    this.root.classList.toggle('cine', !!on);
    this.e.skip.classList.toggle('hidden', !(on && onSkip));
  }
  fade(toBlack, dur = 0.45) {
    const f = this.e.fade; f.style.transitionDuration = `${dur}s`;
    f.classList.toggle('on', !!toBlack);
    return new Promise((res) => setTimeout(res, dur * 1000 + 20));
  }
}

/** Inner HTML for a round portrait medallion: rendered face when the game provides one, else an emoji medallion. */
export function portraitHTML(game, who, cls = 'medal-p') {
  who = ALIAS[who] || who;
  let url = null; try { url = game && game.portrait ? game.portrait(who) : null; } catch (e) { url = null; }
  if (url) return `<span class="${cls}"><img src="${url}" alt=""></span>`;
  const f = FACE[who] || (EXTRA[who] ? [EXTRA[who].emoji, ...EXTRA[who].bg] : ['🙂', '#d8ecff', '#5aa9d6']);
  return `<span class="${cls}" style="background:radial-gradient(circle at 45% 35%, ${f[1]}, ${f[2]})"><b>${f[0]}</b></span>`;
}
