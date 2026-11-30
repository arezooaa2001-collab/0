// ماژول اجتماعی: مربی پارکور، مسیر از روی متن، چرخهٔ شکلک و واکنش رقبا، رقیب همیشگی، صدا (گزارشگر، خواندن پیام، گفتن پیام)
// همه‌چیز فقط از رویدادهای بازی و ابزار UI استفاده می‌کند؛ نسخهٔ Claude (sample/tts/dictation) اختیاری است و نسخهٔ آفلاین همیشه کار می‌کند.
import { BOT_PERSONAS } from './chat-data.js';
import { setupVoice } from './social-voice.js';
import { setupRivals } from './social-rivals.js';
import { setupEmotes } from './social-emotes.js';
import { setupCoach } from './social-coach.js';
import { setupTextLevel } from './social-text.js';

export function install(game) {
  injectCss();
  const S = makeContext(game);
  setupVoice(S);
  setupRivals(S);
  setupEmotes(S);
  setupCoach(S);
  setupTextLevel(S);
  watchRace(S);
  game.social = S;
}

// زمینهٔ مشترک زیرماژول‌ها + یک گذرگاه رویداد کوچک بین آن‌ها
function makeContext(game) {
  const subs = {};
  return {
    game,
    save: game.save,
    ui: game.ui,
    on(evt, fn) { (subs[evt] = subs[evt] || []).push(fn); },
    emit(evt, ...a) {
      for (const f of subs[evt] || []) {
        try { f(...a); } catch (e) { console.error(e); game.save.logError(`social ${evt}: ${e && e.message}`); }
      }
    },
    h(tag, attrs = {}, html = '') {
      const el = document.createElement(tag);
      for (const [k, v] of Object.entries(attrs)) {
        if (k === 'class') el.className = v;
        else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v);
      }
      if (html) el.innerHTML = html;
      return el;
    },
    persona: (id) => BOT_PERSONAS.find((p) => p.id === id),
    playerName: () => game.chat.playerName(),
    racers: () => (game.bots ? game.bots.bots.filter((b) => !b.out) : []),
    botChat: () => game.save.s.botChat !== false,
    // زمان واقعی (ثانیه) برای محدودیت تکرار
    now: () => performance.now() / 1000,
  };
}

/**
 * پایش سبک مسابقه (هر ۰٫۲۵ ثانیه، بدون ساختن شیء): سبقت‌ها، عوض شدن نفر اول، پایان رقبا، بخش پایانی.
 * رویدادها: playerPassed(bot) · botPassed(bot) · leader(bot|null=بازیکن) · botFinished(bot, first) · finalStretch(bot|null)
 */
function watchRace(S) {
  const { game } = S;
  const ahead = new Map();
  const done = new Set();
  let acc = 0, leader = '', finals = false, anyFinished = false;
  const reset = () => { ahead.clear(); done.clear(); acc = 0; leader = ''; finals = false; anyFinished = false; };
  game.on('prepare', reset);
  game.on('finish', () => { anyFinished = true; });
  game.on('frame', (dt, realDt, st) => {
    if (st !== 'play' || !game.bots || !game.L) return;
    acc += dt;
    if (acc < 0.25) return;
    acc = 0;
    const pl = game.player;
    const prog = game.finished ? 1e6 - game.raceTime : game.bots.playerProgress(pl.lastGround ? pl.lastGround.p : null);
    let best = prog, lead = null;
    for (const b of game.bots.bots) {
      if (b.out) continue;
      const id = b.persona.id;
      const a = b.progress > prog;
      const was = ahead.get(id);
      if (was !== undefined && was !== a && game.raceTime > 4 && !game.finished) S.emit(a ? 'botPassed' : 'playerPassed', b);
      ahead.set(id, a);
      if (b.finished && !done.has(id)) {
        done.add(id);
        S.emit('botFinished', b, !anyFinished);
        anyFinished = true;
      }
      if (b.progress > best) { best = b.progress; lead = b; }
    }
    const leadId = lead ? lead.persona.id : 'me';
    if (leadId !== leader) {
      const first = !leader;
      leader = leadId;
      if (!first && game.raceTime > 5 && !game.finished) S.emit('leader', lead);
    }
    const total = game.L.route.length;
    if (!finals && game.raceTime > 8 && Math.min(best, total) / total > 0.85) {
      finals = true;
      S.emit('finalStretch', lead);
    }
  });
}

function injectCss() {
  const st = document.createElement('style');
  st.id = 'socialCss';
  st.textContent = `
.social-coach{display:flex;gap:8px;align-items:flex-start;text-align:right;border:1px solid rgba(61,225,255,.25)}
.social-coach .ic{flex:none}
.social-coach .tx{flex:1}
.social-typing::after{content:'…';display:inline-block;animation:socialDots 1.2s steps(4) infinite;overflow:hidden;vertical-align:bottom;width:0}
@keyframes socialDots{to{width:1.2em}}
.social-src{display:block;font-size:11px;color:var(--ink-3);margin-top:2px}
.social-emo-btn{font-size:21px}
@media (max-width:560px){
  #hud .social-emo-btn{position:fixed;right:calc(max(28px, env(safe-area-inset-right)) + 54px);bottom:calc(max(28px, env(safe-area-inset-bottom)) + 208px)}
  body.lefty #hud .social-emo-btn{right:auto;left:calc(max(28px, env(safe-area-inset-left)) + 54px)}
}
.social-wheel{position:absolute;inset:0;z-index:8;display:grid;place-items:center;background:rgba(4,3,12,.35);touch-action:none}
.social-wheel-ring{position:relative;width:250px;height:250px;border-radius:50%;background:radial-gradient(circle,rgba(28,24,58,.9) 0 34%,rgba(14,13,32,.72) 35% 100%);border:1px solid var(--line);box-shadow:0 20px 60px rgba(0,0,0,.5);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);animation:socialPop .18s ease-out}
@keyframes socialPop{from{transform:scale(.7);opacity:0}}
.social-wheel-item{position:absolute;left:50%;top:50%;width:58px;height:58px;margin:-29px 0 0 -29px;border-radius:50%;border:1px solid var(--line);background:rgba(255,255,255,.07);display:grid;place-items:center;align-content:center;font-size:25px;line-height:1;color:var(--ink)}
.social-wheel-item small{font-size:10px;font-weight:700;color:var(--ink-2);margin-top:2px}
.social-wheel-item kbd{position:absolute;top:-4px;left:-4px;font-family:var(--font);font-size:10px;background:var(--peak-b);color:#fff;border-radius:6px;padding:0 5px;line-height:16px}
.social-wheel-item:hover,.social-wheel-item:focus-visible{background:rgba(255,122,61,.35);border-color:var(--peak-a)}
.social-wheel-close{position:absolute;left:50%;top:50%;width:64px;height:64px;margin:-32px 0 0 -32px;border-radius:50%;border:0;background:transparent;font-size:13px;font-weight:800;color:var(--ink-2)}
.social-pbub{position:absolute;left:0;top:0;font-size:30px;line-height:1;padding:6px 9px;border-radius:16px 16px 16px 4px;background:rgba(255,255,255,.95);box-shadow:0 6px 20px rgba(0,0,0,.35);animation:bub .25s ease-out;will-change:transform}
.tag .bub .social-emo{font-size:24px;line-height:1.2}
.social-ann,.social-speak{display:flex;align-items:center;gap:8px;padding:6px 14px;border-radius:12px;background:rgba(14,13,32,.78);border:1px solid rgba(255,201,61,.45);font-size:13.5px;font-weight:700;backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px)}
.social-ann{animation:toast 3.2s ease forwards}
.social-speak{border-color:rgba(61,225,255,.45)}
.social-speak button{pointer-events:auto;border:1px solid var(--line);background:rgba(255,255,255,.1);border-radius:9px;min-height:30px;padding:0 10px;font-size:13px;font-weight:700}
#chatForm .social-mic.on{background:linear-gradient(135deg,#ff3d5e,#ff7a3d);border-color:transparent;animation:pop .8s infinite}
.social-tl textarea{width:100%;min-height:78px;resize:vertical;background:rgba(255,255,255,.07);border:1px solid var(--line);color:var(--ink);border-radius:12px;padding:10px 12px;font-size:15px;line-height:1.8}
.social-chips{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}
.social-chip{border:1px solid var(--line);background:rgba(255,255,255,.06);border-radius:99px;padding:5px 11px;font-size:13px;min-height:34px;color:var(--ink)}
.social-chip.on{background:rgba(255,122,61,.25);border-color:var(--peak-a)}
.social-chip.locked{opacity:.5}
.social-tl-out{margin-top:10px;display:grid;gap:8px}
.social-tl-prev{border:1px solid var(--line);border-radius:16px;padding:12px;background:rgba(255,255,255,.04);display:grid;gap:8px}
.social-tl-prev h4{margin:0;font-size:17px}
.social-ok{color:var(--ok);font-weight:800;margin:0}
.social-row{display:flex;gap:8px;flex-wrap:wrap}
.social-row .btn{flex:1;min-width:130px}
.social-seg{font-size:12.5px;padding:3px 9px;border-radius:99px;background:rgba(61,225,255,.1);border:1px solid rgba(61,225,255,.25)}
.social-rv{border:1px solid var(--line);border-radius:16px;padding:12px;background:rgba(255,255,255,.04);display:grid;gap:6px}
.social-rv-head{display:flex;align-items:center;gap:8px}
.social-rv-head i{width:12px;height:12px;border-radius:50%;flex:none}
.social-rv-head b{flex:1;font-size:16px}
.social-rv p{margin:0;font-size:12.5px;color:var(--ink-2);line-height:1.7}
.social-rv-stats{display:flex;flex-wrap:wrap;gap:6px 12px;font-size:13px;color:var(--ink-2)}
.social-rv-stats b{color:var(--ink)}
.social-meter{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--ink-2)}
.social-meter-bar{position:relative;flex:1;height:8px;border-radius:6px;background:linear-gradient(270deg,#4dff8a,#9aa3b5 50%,#ff4d5e)}
.social-meter-bar i{position:absolute;top:-4px;width:16px;height:16px;margin-right:-8px;border-radius:50%;background:#fff;box-shadow:0 0 8px rgba(0,0,0,.6)}
.social-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:10px}
`;
  document.head.appendChild(st);
}
