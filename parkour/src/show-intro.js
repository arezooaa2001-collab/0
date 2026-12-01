// معرفی رقبا: در پرواز سینمایی آغاز مسابقه (حالت intro با game.rig.startFly) نام سرزمین و کارت رقبای همین
// مسابقه می‌آید: چهرهٔ کوچک به رنگ لباس، نام، جملهٔ معروف (BOT_PERSONAS)، مهارت و کارنامهٔ رودررو
// (save.data.rivals). با دکمهٔ «رد کردن» یا پایان پرواز، کارت‌ها کنار می‌روند. فقط DOM، بدون کار در هر فریم
// جز یک بررسی وضعیت.
import { fa, clamp, escapeHtml } from './util.js';

export const INTRO_CSS = `
#ui>.show-intro{position:absolute;inset:0;z-index:3;pointer-events:none;display:flex;flex-direction:column;justify-content:space-between;align-items:center;padding:calc(max(12px,env(safe-area-inset-top)) + 74px) max(14px,env(safe-area-inset-right)) calc(max(24px,env(safe-area-inset-bottom)) + 64px) max(14px,env(safe-area-inset-left))}
.show-intro-head{text-align:center;animation:showIcIn .5s .05s ease-out both;padding:8px 26px 10px;border-radius:20px;background:radial-gradient(closest-side,rgba(10,8,24,.7),rgba(10,8,24,.38) 70%,rgba(10,8,24,0));max-width:94vw}
.show-intro-head small{display:block;font-size:13px;font-weight:800;color:var(--sky);letter-spacing:.3px}
.show-intro-head b{display:block;font-size:clamp(26px,5vw,44px);font-weight:900;line-height:1.35;background:linear-gradient(90deg,#fff,#ffe0b8);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 4px 18px rgba(255,61,139,.45))}
.show-intro-cards{display:grid;grid-template-columns:repeat(var(--cols,3),minmax(0,200px));justify-content:center;gap:8px;width:100%}
body.show-intro-on #touch .tbtn{opacity:.14;transition:opacity .25s}
.show-ic{--c:#fff;position:relative;display:flex;align-items:center;gap:10px;padding:9px 12px 9px 10px;border-radius:16px;background:linear-gradient(115deg,color-mix(in srgb,var(--c) 26%,rgba(14,13,32,.86)),rgba(14,13,32,.84) 62%);border:1px solid color-mix(in srgb,var(--c) 55%,transparent);box-shadow:0 10px 30px rgba(0,0,0,.4);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);animation:showIcIn .45s var(--d,0s) cubic-bezier(.2,1.4,.4,1) both;overflow:hidden;min-width:0}
.show-ic::before{content:'';position:absolute;inset-block:0;inset-inline-start:0;width:4px;background:var(--c);box-shadow:0 0 14px var(--c)}
.show-ic-av{position:relative;flex:none;width:44px;height:44px;border-radius:50%;overflow:hidden;background:radial-gradient(circle at 50% 35%,rgba(255,255,255,.28),rgba(0,0,0,.25));border:2px solid var(--c)}
.show-ic-av i{position:absolute;display:block}
.show-ic-av .b{left:5px;right:5px;bottom:-12px;height:24px;border-radius:13px 13px 0 0;background:var(--sh)}
.show-ic-av .h{left:13px;top:8px;width:15px;height:17px;border-radius:50%;background:var(--sk)}
.show-ic-av .r{left:12px;top:5px;width:17px;height:9px;border-radius:9px 9px 3px 3px;background:var(--hr)}
.show-ic-tx{display:grid;gap:1px;min-width:0;text-align:start}
.show-ic-tx b{font-size:15px;font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.show-ic-tx q{font-size:11.5px;color:var(--ink-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;quotes:'«' '»'}
.show-ic-tx span{font-size:11px;font-weight:700;color:color-mix(in srgb,var(--c) 60%,#fff)}
.show-ic-sk{position:absolute;top:8px;inset-inline-end:10px;display:flex;gap:2px}
.show-ic-sk i{width:5px;height:5px;border-radius:2px;background:rgba(255,255,255,.18)}
.show-ic-sk i.on{background:var(--c)}
.show-intro.out{animation:showIcOut .3s ease-in forwards}
@keyframes showIcIn{from{opacity:0;transform:translateY(18px) scale(.94)}}
@keyframes showIcOut{to{opacity:0;transform:translateY(10px)}}
@media (max-width:560px){.show-ic{padding:7px 9px 7px 8px;gap:8px}.show-ic-av{width:38px;height:38px}}
@media (max-height:520px){.show-intro{padding-top:calc(max(8px,env(safe-area-inset-top)) + 62px);padding-bottom:calc(max(16px,env(safe-area-inset-bottom)) + 56px)}.show-intro-cards{gap:6px}.show-ic{padding:6px 8px;gap:7px}.show-ic-av{width:34px;height:34px}.show-ic-tx q{display:none}.show-intro-head b{font-size:26px}}
`;

export class IntroCards {
  constructor(game) {
    this.g = game;
    this.el = null;
    this.pending = false;
    // در prepare هنوز HUD (نام مرحله) پر نشده؛ کارت‌ها در اولین فریم پرواز ساخته می‌شوند
    game.on('prepare', () => { this.close(true); this.pending = true; });
    game.on('frame', (dt, realDt, st) => {
      if (this.pending && st === 'intro') { this.pending = false; this.open(); }
      if (this.el && st !== 'intro') this.close();
    });
    for (const ev of ['leave', 'menu', 'raceStart']) game.on(ev, () => { this.pending = false; this.close(true); });
  }
  open() {
    const g = this.g;
    this.close(true);
    if (g.state !== 'intro' || g.tutorial || g.split || !g.bots) return;
    const bots = g.bots.active;
    if (!bots.length) return;
    const mem = (g.save.data.rivals && typeof g.save.data.rivals === 'object') ? g.save.data.rivals : {};
    const el = (this.el = document.createElement('div'));
    el.className = 'show-intro';
    const lvl = document.getElementById('hudLevel'), md = document.getElementById('hudMode');
    const sub = [lvl && lvl.textContent, md && md.textContent].filter(Boolean).join(' · ');
    const theme = (g.theme && g.theme.name) || '';
    const cards = bots.map((b, i) => {
      const p = b.persona || {}, look = (b.char && b.char.look) || {};
      const rec = mem[p.id];
      const races = rec ? rec.races | 0 : 0;
      const line = races ? `رودررو: ${fa(rec.playerWins | 0)} برد، ${fa(rec.botWins | 0)} باخت` : 'اولین رویارویی';
      const sk = clamp(Math.round((p.skill || 0.5) * 5), 1, 5);
      const quote = (p.catchphrases && p.catchphrases[0]) || '';
      return `<div class="show-ic" style="--c:${b.color};--d:${(0.3 + i * 0.12).toFixed(2)}s">
        <span class="show-ic-av" style="--sh:${look.shirt || b.color};--sk:${look.skin || '#e0ac86'};--hr:${look.hair || '#2a1a12'}"><i class="b"></i><i class="h"></i><i class="r"></i></span>
        <span class="show-ic-tx"><b>${escapeHtml(b.name)}</b>${quote ? `<q>${escapeHtml(quote)}</q>` : ''}<span>${line}</span></span>
        <span class="show-ic-sk" title="مهارت" aria-label="مهارت">${'<i class="on"></i>'.repeat(sk)}${'<i></i>'.repeat(5 - sk)}</span>
      </div>`;
    }).join('');
    el.innerHTML = `<div class="show-intro-head">${sub ? `<small>${escapeHtml(sub)}</small>` : ''}<b>${escapeHtml(theme)}</b></div><div class="show-intro-cards">${cards}</div>`;
    // ستون‌ها: هرچند تا که در یک ردیف جا شوند (گوشی عمودی ۲ ستون)
    const W = innerWidth, short = innerHeight <= 520, min = short ? 118 : 168;
    const cols = W <= 560 ? Math.min(2, bots.length) : Math.max(1, Math.min(bots.length, Math.floor((W - 28 + 8) / (min + 8))));
    el.style.setProperty('--cols', cols);
    // در صفحهٔ باریک، عنوان زیر نوارهای کناری HUD (جریان، کلید، …) می‌نشیند
    if (W < 700) {
      let bottom = 0;
      for (const n of document.querySelectorAll('#hud .hud-top > *, #hud .hud-bars > *')) {
        const r = n.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && r.bottom < innerHeight * 0.4) bottom = Math.max(bottom, r.bottom);
      }
      if (bottom) el.style.paddingTop = `${Math.round(bottom + 10)}px`;
    }
    document.getElementById('ui').appendChild(el);
    document.body.classList.add('show-intro-on');
  }
  close(now) {
    const el = this.el;
    if (!el) return;
    this.el = null;
    document.body.classList.remove('show-intro-on');
    if (now) { el.remove(); return; }
    el.classList.add('out');
    setTimeout(() => el.remove(), 320);
  }
}
