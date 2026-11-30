// مسیر از روی متن: «یه مسیر شبانهٔ سخت با کلی لیزر و دیواردوی» ← تنظیمات سازندهٔ مرحله ← تأیید حل‌کننده ← پیش‌نمایش ← بازی
// آفلاین: واژه‌های LEVEL_FROM_TEXT؛ با Claude: JSON محدود به فهرست‌های معتبر (اعتبارسنجی و ادغام با برداشت آفلاین).
import { MODES, THEMES } from './config.js';
import { difficulty } from './level.js';
import { generateValidLevel } from './solver.js';
import { fa, formatTime, escapeHtml } from './util.js';
import { parseLevelText, mergeAiParams, levelSpec, textLevelPrompt, difficultyLabel, cleanText } from './social-logic.js';
import { SEGMENT_FA, TEXT_EXAMPLES } from './social-data.js';

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

export function setupTextLevel(S) {
  const { game, save, ui, h } = S;
  const st = { mode: 'auto', busy: false, built: null };
  const body = ui.addScreen('textLevel', '✍️ مسیر از روی متن', { wide: true });
  ui.menuButton('btnTextLevel', '✍️ مسیر با متن', () => { ui.show('textLevel'); render(); });

  const unlocked = () => MODES.filter((m) => save.modeUnlocked(m.id));
  const wrap = h('div', { class: 'social-tl' });
  const note = h('p', { class: 'note' });
  const area = h('textarea', { id: 'socialTlIn', maxlength: '220', rows: '3', placeholder: TEXT_EXAMPLES[0], 'aria-label': 'توضیح مسیر' });
  const chips = h('div', { class: 'social-chips' });
  for (const ex of TEXT_EXAMPLES) {
    const c = h('button', { type: 'button', class: 'social-chip' });
    c.textContent = ex;
    c.onclick = () => { ui.click(); area.value = ex; area.focus(); };
    chips.appendChild(c);
  }
  const modes = h('div', { class: 'social-chips', role: 'radiogroup', 'aria-label': 'حالت' });
  const make = h('button', { type: 'button', class: 'btn primary', id: 'socialTlMake' }, '✨ بساز');
  const out = h('div', { class: 'social-tl-out', 'aria-live': 'polite' });
  wrap.append(note, area, chips, modes, make, out);
  body.appendChild(wrap);
  make.onclick = () => { ui.click(); build(area.value); };
  area.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) build(area.value);
    if (e.key === 'Escape') area.blur();
  });

  function render() {
    const src = game.ai.source();
    note.innerHTML = `بنویس چه مسیری می‌خواهی؛ محیط، سختی، طول، شب یا روز و مانع‌ها. ${src ? '<b>Claude</b> تنظیمات سازنده را می‌چیند' : 'از روی کلمه‌های کلیدی ساخته می‌شود (برای فهم کامل متن، بازی را داخل Claude باز کن یا کلید API بگذار)'} و قبل از نمایش، <b>حل‌کنندهٔ مسیر</b> با فیزیک واقعی امتحانش می‌کند.`;
    modes.innerHTML = '';
    const opts = [{ id: 'auto', name: 'از روی متن', icon: '✍️', unlock: 0 }, ...MODES];
    for (const m of opts) {
      const ok = m.id === 'auto' || save.modeUnlocked(m.id);
      const c = h('button', { type: 'button', class: `social-chip${st.mode === m.id ? ' on' : ''}${ok ? '' : ' locked'}`, role: 'radio', 'aria-checked': String(st.mode === m.id) }, `${ok ? m.icon : '🔒'} ${m.name}`);
      c.onclick = () => {
        if (!ok) { ui.toast(`حالت «${m.name}» بعد از مرحلهٔ ${fa(m.unlock)} باز می‌شود.`); return; }
        ui.click();
        st.mode = m.id;
        render();
      };
      modes.appendChild(c);
    }
  }

  const status = (html) => { out.innerHTML = `<p class="note">${html}</p>`; };
  async function build(raw) {
    const text = cleanText(String(raw || '').trim()).slice(0, 220);
    if (st.busy) return;
    if (text.length < 3) { status('اول چند کلمه دربارهٔ مسیرت بنویس؛ مثلاً یکی از نمونه‌ها را بزن.'); return; }
    st.busy = true;
    make.disabled = true;
    try {
      const allowed = unlocked();
      let p = parseLevelText(text);
      if (game.ai.source()) {
        status('<span class="social-typing">Claude داره مسیر رو طراحی می‌کنه</span>');
        try {
          const ai = await game.ai.ask(textLevelPrompt(text, allowed, THEMES), { json: true, timeoutMs: 15000, maxTokens: 800 });
          p = mergeAiParams(ai, p, allowed.map((m) => m.id));
        } catch (e) { /* برداشت آفلاین می‌ماند */ }
      }
      // حالت: انتخاب دستی، یا خواستهٔ متن اگر باز باشد، وگرنه حالت فعلی
      let lockedNote = '';
      let mode = st.mode !== 'auto' ? st.mode : p.mode || save.s.mode;
      if (!save.modeUnlocked(mode)) {
        const m = MODES.find((x) => x.id === mode);
        if (m) lockedNote = `حالت «${m.name}» هنوز قفل است؛ با حالت باز ساخته شد. `;
        mode = save.modeUnlocked(save.s.mode) ? save.s.mode : 'forward';
      }
      status('<span class="social-typing">ساختن مسیر و امتحان با حل‌کننده</span>');
      await nextFrame();
      const spec = levelSpec(p, { mode, defaultDifficulty: difficulty(save.data.level) });
      const salt = (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0;
      st.built = { p, spec, salt, L: generate(spec, salt), text };
      preview(lockedNote);
    } catch (e) {
      console.error(e);
      save.logError(`textLevel: ${e && e.message}`);
      status('ساختن این مسیر نشد؛ یه توضیح دیگه امتحان کن.');
    } finally {
      st.busy = false;
      make.disabled = false;
    }
  }
  const generate = (spec, salt) => generateValidLevel(spec.level, spec.mode, salt, { ...game.levelOpts(), ...spec.opts });

  function preview(extraNote = '') {
    const { p, spec, L } = st.built;
    const v = L.validation || {};
    const counts = new Map();
    for (const id of L.segments) counts.set(id, (counts.get(id) || 0) + 1);
    const segs = [...counts].map(([id, n]) => `<span class="social-seg">${SEGMENT_FA[id] || id}${n > 1 ? ` ×${fa(n)}` : ''}</span>`).join('');
    const mode = MODES.find((m) => m.id === spec.mode);
    const title = p.title || `مسیر ${L.theme.name}`;
    const words = !p.ai && p.matched.length ? `<p class="note">کلمه‌های شناخته‌شده: ${p.matched.map(escapeHtml).join('، ')}</p>` : '';
    out.innerHTML = `<div class="social-tl-prev">
      <h4>${escapeHtml(title)}${p.ai ? ' <small class="pill">✨ طراحی Claude</small>' : ''}</h4>
      <p class="social-ok">✓ حل‌کننده تأیید کرد${v.bridged ? '، با چند سکوی کمکی' : ''}؛ ${fa(v.attempts || 1)} بار امتحان شد</p>
      <div class="social-row" style="gap:6px">
        <span class="pill">🌄 ${escapeHtml(L.theme.name)}</span><span class="pill">${mode ? mode.icon : ''} ${mode ? mode.name : ''}</span>
        <span class="pill">🔥 ${difficultyLabel(L.d)}</span><span class="pill">📏 ${fa(L.segments.length)} بخش، ${fa(L.checkpoints.length)} پرچم</span>
        <span class="pill">⏱️ زمان سازنده ${formatTime(L.devTime || 0)}</span>
      </div>
      <div class="social-chips">${segs}</div>
      ${words}${extraNote ? `<p class="note">${extraNote}</p>` : ''}
      <div class="social-row"><button type="button" class="btn primary" id="socialTlPlay">▶ بازی کن</button><button type="button" class="btn" id="socialTlAgain">🎲 یه نسخهٔ دیگه</button></div>
    </div>`;
    out.querySelector('#socialTlPlay').onclick = () => { ui.click(); play(); };
    out.querySelector('#socialTlAgain').onclick = async () => {
      ui.click();
      status('<span class="social-typing">ساختن نسخهٔ تازه</span>');
      await nextFrame();
      const salt = (st.built.salt * 1664525 + 1013904223) >>> 0;
      st.built = { ...st.built, salt, L: generate(st.built.spec, salt) };
      preview();
    };
  }

  // شروع دوباره همان مسیر را از روی پارامترها و salt دوباره می‌سازد (قطعی)، چون Course و حل‌کننده روی L حالت می‌نویسند
  function play() {
    const b = st.built;
    let first = b.L;
    const { spec, salt } = b;
    game.startLevel(spec.level, {
      kind: 'text',
      mode: spec.mode,
      noProgress: true,
      makeL: () => { const L = first || generate(spec, salt); first = null; return L; },
      // «مرحلهٔ بعد» = یک مسیر تازه از همان توضیح
      next: () => { st.built = { ...b, salt: (salt * 1664525 + 1013904223) >>> 0 }; st.built.L = generate(spec, st.built.salt); play(); },
    });
  }
  // شمارهٔ مرحله فقط معادل سختی است: در HUD و نتایج نام مسیر را نشان بده و جایزه را به اندازهٔ مرحلهٔ واقعی بازیکن نگه دار
  const label = () => `✍️ ${(st.built && st.built.p.title) || 'مسیر متنی'}`;
  game.on('prepare', (L, extra) => {
    if (extra && extra.kind === 'text') setTimeout(() => { document.getElementById('hudLevel').textContent = label(); }, 0);
  });
  game.on('finishing', (ctx) => {
    if (ctx.kind !== 'text') return;
    const own = Math.min(ctx.level, Math.max(1, save.data.maxLevel || 1));
    ctx.rewardMul *= (10 + own * 1.25) / (10 + ctx.level * 1.25);
    ctx.modeLabel = MODES.find((m) => m.id === ctx.mode)?.name || '';
  });
  game.on('results', (ctx) => { if (ctx.kind === 'text') document.getElementById('resLevel').textContent = `${label()} · ${ctx.modeLabel}`; });
  S.buildTextLevel = build;
}
