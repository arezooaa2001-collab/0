// صدا: گزارشگر فارسی مسابقه + خواندن پیام رقبا (قابلیت tts در Claude) و گفتن پیام با صدا (dictation)
// بدون Claude: نوار گزارشگر روی صفحه، speechSynthesis فقط اگر صدای فارسی داشته باشد، و webkitSpeechRecognition اگر مرورگر داشته باشد.
import { ANNOUNCER } from './progression-data.js';
import { fillLine } from './social-logic.js';
import { PERSONA_VOICE } from './social-data.js';

const pick = (a) => a[Math.floor(Math.random() * a.length)];
// متن قابل خواندن: بدون ایموجی و فاصله‌های اضافه
const speakable = (s) => String(s).replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{1F3FB}-\u{1F3FF}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 300);
// خطاهایی که یعنی «این‌جا خواندن با صدا مجاز نیست»؛ صدای مرورگر هم نباید جایش را بگیرد
const BLOCKED = new Set(['not_granted', 'unavailable']);

export function setupVoice(S) {
  const { game, save, ui, h } = S;
  const V = {
    tts: null, dict: null, blocked: false, faVoice: null,
    queue: [], speaking: false, pauseUntil: 0, needGesture: false, lastChatT: -99, lastAnnT: -99, watch: 0,
    base: '', dictLang: true, rec: null, recOn: false,
  };
  const cl = typeof window !== 'undefined' ? window.claude : null;
  const use = (name) => (cl && typeof cl.use === 'function' ? Promise.resolve().then(() => cl.use(name)).catch(() => null) : Promise.resolve(null));

  // ---------- موتور صدا ----------
  const engine = () => (V.blocked ? null : V.tts ? 'claude' : V.faVoice && window.speechSynthesis ? 'browser' : null);
  const voiceOn = () => !!engine() && save.s.ttsOn !== false;
  const hiddenOrPaused = () => document.hidden || game.state === 'paused';

  function enqueue(text, { voice = 'buttery', lang = 'fa', prio = 1 } = {}) {
    if (!voiceOn() || hiddenOrPaused()) return;
    text = speakable(text);
    if (!text) return;
    V.queue.push({ text, voice, lang, prio, t: S.now() });
    // صف کوتاه: گزارشگر جلوتر، بیشتر از دو مورد منتظر نماند
    V.queue.sort((a, b) => b.prio - a.prio || a.t - b.t);
    if (V.queue.length > 2) V.queue.length = 2;
    pump();
  }
  function pump() {
    if (V.speaking || V.needGesture || S.now() < V.pauseUntil || !voiceOn() || hiddenOrPaused()) return;
    let it;
    while ((it = V.queue.shift()) && S.now() - it.t > 7);
    if (!it) return;
    setSpeaking(true);
    const done = () => { setSpeaking(false); setTimeout(pump, 350); };
    if (engine() === 'claude') {
      const opts = { voice: it.voice, rate: 1.1 };
      if (it.lang) opts.language = it.lang; // فقط برای متن‌هایی که خودمان نوشته‌ایم
      V.tts.speak(it.text, opts).then(done, (e) => { onSpeakError(e); done(); });
    } else {
      const u = new SpeechSynthesisUtterance(it.text);
      u.lang = 'fa-IR';
      u.voice = V.faVoice;
      u.rate = 1.1;
      u.onend = u.onerror = done;
      window.speechSynthesis.speak(u);
    }
  }
  function onSpeakError(e) {
    const code = e && e.code;
    if (BLOCKED.has(code)) { V.blocked = true; V.queue = []; refreshControls(); }
    else if (code === 'rate_limited') V.pauseUntil = S.now() + (e.retryAfterMs ? e.retryAfterMs / 1000 : 30);
    else if (code === 'busy') V.pauseUntil = S.now() + 3;
    else if (code === 'no_gesture') {
      // تا لمس یا کلید بعدی بازیکن صبر کن
      V.needGesture = true;
      const go = () => { V.needGesture = false; removeEventListener('pointerdown', go, true); removeEventListener('keydown', go, true); };
      addEventListener('pointerdown', go, true);
      addEventListener('keydown', go, true);
    }
  }
  function stopAll() {
    V.queue = [];
    if (V.tts) V.tts.stop().catch(() => {});
    else if (window.speechSynthesis) window.speechSynthesis.cancel();
    setSpeaking(false);
  }
  // توقف یا پنهان شدن بازی = سکوت (رویداد frame موقع توقف نمی‌آید، پس یک تایمر سبک فقط هنگام خواندن)
  function setSpeaking(on) {
    V.speaking = on;
    speakPill.hidden = !on;
    if (on && !speakPill.isConnected) document.getElementById('toasts').appendChild(speakPill);
    clearInterval(V.watch);
    if (on) V.watch = setInterval(() => { if (hiddenOrPaused()) stopAll(); }, 400);
  }

  // ---------- کنترل‌ها ----------
  // «در حال خواندن» با دکمهٔ توقف، در ستون اعلان‌ها (هیچ‌وقت روی HUD نمی‌افتد)
  const speakPill = h('div', { class: 'social-speak', role: 'status' }, '<span>🔊 در حال خواندن…</span>');
  speakPill.hidden = true;
  const stopBtn = h('button', { type: 'button', id: 'socialTtsStop', 'aria-label': 'توقف خواندن' }, '⏹ ساکت');
  stopBtn.onclick = (e) => { e.stopPropagation(); stopAll(); };
  speakPill.appendChild(stopBtn);

  // روشن/خاموش خواندن با صدا در سربرگ چت
  const ttsBtn = h('button', { type: 'button', class: 'icon-btn', id: 'socialTts' });
  ttsBtn.hidden = true;
  ttsBtn.onclick = () => {
    ui.click();
    save.s.ttsOn = save.s.ttsOn === false;
    save.save();
    refreshControls();
    if (!save.s.ttsOn) stopAll();
    else enqueue('صدا روشن شد؛ پیام بچه‌ها و گزارش مسابقه رو می‌خونم.', { prio: 2 });
  };
  document.getElementById('chatClose').before(ttsBtn);

  // میکروفون در فرم چت
  const mic = h('button', { type: 'button', class: 'icon-btn social-mic', id: 'socialMic', 'aria-label': 'گفتن پیام با صدا' }, '🎤');
  mic.hidden = true;
  document.querySelector('#chatForm .send').before(mic);
  const input = document.getElementById('chatText');
  const joinText = (base, t) => (base ? base + (/\s$/.test(base) || /^\s/.test(t) ? '' : ' ') + t : t.replace(/^\s+/, '')).slice(0, 300);

  function refreshControls() {
    const on = save.s.ttsOn !== false;
    ttsBtn.hidden = !engine();
    ttsBtn.textContent = on ? '🔊' : '🔇';
    ttsBtn.setAttribute('aria-label', on ? 'خاموش کردن خواندن با صدا' : 'روشن کردن خواندن با صدا');
    ttsBtn.title = ttsBtn.getAttribute('aria-label');
    mic.hidden = !V.dict && !V.rec;
  }

  mic.onclick = () => {
    // start() باید مستقیم از همین کلیک صدا زده شود؛ قبلش هیچ await نیست
    if (V.dict) {
      if (V.dict.active()) { V.dict.stop().catch(() => {}); return; }
      V.base = input.value;
      V.dict.start(V.dictLang ? { language: 'fa' } : undefined).catch(onDictError);
    } else if (V.rec) {
      if (V.recOn) { V.rec.stop(); return; }
      V.base = input.value;
      try { V.rec.start(); } catch (e) { /* در حال اجراست */ }
    }
  };
  function onDictError(e) {
    const code = e && e.code;
    if (code === 'unavailable' && V.dictLang) { V.dictLang = false; ui.toast('فارسی پشتیبانی نشد؛ دوباره روی 🎤 بزن تا با زبان دستگاه امتحان کنم.'); }
    else if (code === 'unavailable') { V.dict = null; refreshControls(); ui.toast('گفتن پیام با صدا این‌جا در دسترس نیست.'); }
    else if (code === 'not_granted') ui.toast('اجازهٔ میکروفون داده نشد.');
    else if (code === 'rate_limited') ui.toast('میکروفون فعلاً مشغوله؛ چند لحظه بعد دوباره امتحان کن.');
  }
  function wireDictation(d) {
    d.onPartial(({ text }) => { if (text) input.value = joinText(V.base, text); });
    d.onFinal(({ text }) => { V.base = joinText(V.base, text); input.value = V.base; });
    d.onState(({ state, reason }) => {
      mic.classList.toggle('on', state !== 'idle');
      if (state === 'idle') { input.value = V.base; if (reason && reason !== 'stopped' && reason !== 'viewer_stopped') onDictError({ code: reason }); }
    });
  }
  // نبود dictation در Claude یا مرورگر/APK: تشخیص گفتار مرورگر اگر باشد
  function browserRecognition() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR || V.dict) return;
    const rec = new SR();
    rec.lang = 'fa-IR';
    rec.interimResults = true;
    rec.onstart = () => { V.recOn = true; mic.classList.add('on'); };
    rec.onend = () => { V.recOn = false; mic.classList.remove('on'); input.value = V.base; };
    rec.onresult = (e) => {
      let part = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) V.base = joinText(V.base, r[0].transcript.trim());
        else part += r[0].transcript;
      }
      input.value = part ? joinText(V.base, part) : V.base;
    };
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed' || e.error === 'audio-capture' || e.error === 'language-not-supported') {
        V.rec = null;
        refreshControls();
        ui.toast('گفتن پیام با صدا این‌جا در دسترس نیست.');
      }
    };
    V.rec = rec;
  }
  // صدای فارسی مرورگر (فقط وقتی tts در Claude نیست)
  function browserVoice() {
    const ss = window.speechSynthesis;
    if (!ss || V.tts) return;
    const find = () => { V.faVoice = ss.getVoices().find((v) => /^fa([-_]|$)/i.test(v.lang)) || null; refreshControls(); };
    find();
    if (ss.addEventListener) ss.addEventListener('voiceschanged', find);
  }

  // قابلیت‌ها یک بار در شروع گرفته و نگه داشته می‌شوند (dictation.start باید بدون await از کلیک صدا زده شود)
  use('tts').then((t) => {
    if (t) {
      V.tts = t;
      t.onState(({ state }) => { if (state === 'idle' && V.speaking) setSpeaking(false); else if (state !== 'idle' && !V.speaking) setSpeaking(true); });
    } else browserVoice();
    refreshControls();
  });
  use('dictation').then((d) => {
    if (d) { V.dict = d; wireDictation(d); } else browserRecognition();
    refreshControls();
  });

  // ---------- گزارشگر ----------
  const banner = (text) => {
    const el = h('div', { class: 'social-ann' });
    el.textContent = `🎙️ ${text}`;
    document.getElementById('toasts').appendChild(el);
    setTimeout(() => el.remove(), 3200);
  };
  // force = لحظه‌های اصلی (شروع، پایان) بدون فاصلهٔ زمانی
  S.announce = (kind, vars = {}, force = false) => {
    if (!save.lab('announcer') || !ANNOUNCER[kind]) return;
    const t = S.now();
    if (!force && t - V.lastAnnT < 6) return;
    V.lastAnnT = t;
    const fa = fillLine(pick(ANNOUNCER[kind]), vars);
    // در حالت انگلیسی، گوینده هم انگلیسی حرف می‌زند
    const en = game.i18n && game.i18n.lang === 'en';
    const line = en ? game.i18n.t(fa) : fa;
    banner(fa);
    enqueue(line, { voice: 'buttery', lang: en ? 'en' : 'fa', prio: 2 });
  };
  const nameOf = (b) => (b ? b.name : S.playerName());
  game.on('raceStart', () => S.announce('start', { n: S.racers().length + 1 }, true));
  S.on('leader', (b) => {
    const gap = b ? Math.max(2, Math.round(b.pos.distanceTo(game.player.pos) / 5) * 5) : 0;
    S.announce(b ? 'lead' : 'overtake', { name: nameOf(b), n: b ? gap : 1 });
  });
  S.on('finalStretch', (b) => {
    const p = b ? b.pos : game.player.pos, f = game.L.finish;
    S.announce('finalStretch', { name: nameOf(b), n: Math.max(5, Math.round(Math.hypot(f.x - p.x, f.y - p.y, f.z - p.z) / 5) * 5) });
  });
  S.on('botFinished', (b, first) => first && S.announce('finishFirst', { name: b.name }, true));
  game.on('finish', (ctx) => S.announce(ctx.win ? 'finishFirst' : 'finish', { name: S.playerName(), n: ctx.rank }, true));
  game.on('fall', () => { if (Math.random() < 0.3) S.announce('fall', { name: S.playerName(), n: game.falls + 1 }); });
  game.on('results', (ctx, res) => { if (res.summary && res.summary.newRecord) S.announce('record', { name: S.playerName(), n: Math.round(res.time) }, true); });

  // ---------- خواندن پیام رقبا ----------
  game.on('chatMessage', (m) => {
    if (m.from !== 'bot' || !voiceOn()) return;
    const st = game.state;
    if (!(st === 'play' || st === 'countdown' || st === 'results' || ui.chatOpen)) return;
    const t = S.now();
    if (t - V.lastChatT < 4 || m.text.length > 160) return;
    V.lastChatT = t;
    // متن هوش مصنوعی: زبان را نمی‌گوییم تا خود سکو تشخیص دهد
    enqueue(`${m.name}: ${m.text}`, { voice: PERSONA_VOICE[m.bot] || 'buttery', lang: m.ai ? null : 'fa', prio: 1 });
  });
  game.on('leave', () => { V.queue = []; });
}
