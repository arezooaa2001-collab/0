// آزمون مرورگری بخش اجتماعی (گوشی لمسی و دسکتاپ): همهٔ دکمه‌های تازه کلیک می‌شوند، روی هم نمی‌افتند و خطای صفحه نیست.
// مسیر آفلاین کامل + مسیر Claude با window.claude ساختگی (sample / tts / dictation).
// اجرا: python3 -m http.server 4194 -d <build-dir>  سپس  node tests/social-ui.cjs [url]
const { chromium, devices } = require('playwright');
const URL = process.argv[2] || 'http://localhost:4194/';
const ONLY = process.argv[3] || ''; // مثلاً «desktop» یا «fake» برای اجرای بخشی از آزمون

// Claude ساختگی: پاسخ‌های ثابت، و ثبت هر چیزی که خوانده یا شنیده می‌شود
const FAKE_CLAUDE = () => {
  window.__spoken = [];
  window.__asked = [];
  const ttsSubs = [];
  const tts = {
    speak(text, opts) {
      window.__spoken.push({ text, opts });
      ttsSubs.forEach((f) => f({ state: 'speaking' }));
      return new Promise((r) => setTimeout(() => { ttsSubs.forEach((f) => f({ state: 'idle', reason: 'completed' })); r({ playedMs: 300 }); }, 300));
    },
    stop: () => Promise.resolve(),
    onState: (f) => { ttsSubs.push(f); return () => {}; },
    active: () => false,
  };
  const dsubs = { p: [], f: [], s: [] };
  let dOn = false;
  const dictation = {
    start(opts) {
      window.__dictStart = opts || {};
      dOn = true;
      dsubs.s.forEach((f) => f({ state: 'listening' }));
      setTimeout(() => { dsubs.p.forEach((f) => f({ text: 'سلام' })); }, 50);
      setTimeout(() => { dsubs.f.forEach((f) => f({ text: ' سلام بچه‌ها' })); dOn = false; dsubs.s.forEach((f) => f({ state: 'idle', reason: 'stopped' })); }, 150);
      return Promise.resolve();
    },
    stop: () => Promise.resolve(),
    active: () => dOn,
    onPartial: (f) => { dsubs.p.push(f); return () => {}; },
    onFinal: (f) => { dsubs.f.push(f); return () => {}; },
    onState: (f) => { dsubs.s.push(f); return () => {}; },
  };
  const sample = async (input) => { window.__asked.push('text'); return { text: '**توی بخش لیزرها ۲ ثانیه بیشتر از لازم صبر کردی.** دفعهٔ بعد با خاموش شدن اولین لیزر راه بیفت.' }; };
  sample.json = async (input) => {
    if (Array.isArray(input)) { window.__asked.push('chat'); return { replies: [{ bot: 'nika', text: 'سلام عزیزم! احمق نباش، بدو 😊' }] }; }
    window.__asked.push('json');
    return { theme: 'neon', mode: 'up', difficulty: 0.7, length: 0.8, bias: ['lasers', 'wallrun', 'bogus'], night: true, title: 'شب لیزری' };
  };
  window.claude = { use: async (name) => ({ sample, tts, dictation }[name] || null) };
};

const BTN_IDS = ['btnPause', 'btnChat', 'socialEmote', 'tJump', 'tSlide', 'tTrick', 'tGrapple', 'tFocus'];

async function checkButtons(page, ids, label) {
  const r = await page.evaluate((ids) => {
    const out = { bad: [], overlap: [] };
    // (offsetParent برای position:fixed خالی است؛ پس getClientRects)
    const boxes = ids.map((id) => [id, document.getElementById(id)]).filter(([, el]) => el && !el.hidden && el.getClientRects().length > 0).map(([id, el]) => [id, el.getBoundingClientRect()]);
    for (const [id, b] of boxes) {
      const el = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
      if (!el || !(el.id === id || el.closest('#' + id))) out.bad.push(`${id}→${el ? el.id || el.className : 'none'}`);
      if (b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight) out.bad.push(`${id} off-screen`);
    }
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i][1], b = boxes[j][1];
      if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) out.overlap.push(boxes[i][0] + '/' + boxes[j][0]);
    }
    // گروه‌های بالای HUD هم نباید روی هم بیفتند
    const g = ['.hud-left', '.hud-right', '.hud-center'].map((q) => document.querySelector(q).getBoundingClientRect()).filter((b) => b.width);
    for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) if (g[i].left < g[j].right - 1 && g[j].left < g[i].right - 1 && g[i].top < g[j].bottom && g[j].top < g[i].bottom) out.overlap.push('hud groups');
    out.n = boxes.length;
    return out;
  }, ids);
  if (r.bad.length || r.overlap.length) throw new Error(`${label}: ${JSON.stringify(r)}`);
  console.log(`  ✓ ${label}: ${r.n} buttons clickable, no overlap`);
}

const skipIntro = (page) => page.evaluate(() => { const g = window.__game; if (g.rig.fly) g.rig.fly.t = g.rig.fly.T; });
const waitState = (page, s, t = 90000) => page.waitForFunction((s) => window.__game && window.__game.state === s, s, { timeout: t });

async function run(browser, name, ctxOpts, { fake = false, full = true } = {}) {
  if (ONLY && !`${name}${fake ? ' fake' : ''}`.includes(ONLY)) return;
  console.log(`\n== ${name}${fake ? ' (fake Claude)' : ''}`);
  const ctx = await browser.newContext(ctxOpts);
  if (fake) await ctx.addInitScript(FAKE_CLAUDE);
  const page = await ctx.newPage();
  page.setDefaultTimeout(120000); // رندر نرم‌افزاری روی ماشین شلوغ خیلی کند است
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.goto(URL);
  await waitState(page, 'menu', 120000);
  // پنجرهٔ جایزهٔ ورود (ماژول پیشرفت) جلوی منو را نگیرد
  await page.addStyleTag({ content: '#progLogin{display:none!important}' });
  const tap = async (sel) => {
    const el = page.locator(sel);
    if (ctxOpts.hasTouch) await el.tap(); else await el.click();
  };
  await page.evaluate(() => {
    const g = window.__game;
    g.save.data.owned.grapple = true; g.save.data.owned.focus = true; g.applyUpgrades();
    g.save.data.maxLevel = 25; // همهٔ حالت‌ها باز
    g.save.s.quality = 'low'; g.applyQuality(); // رندر نرم‌افزاری کند است
    window.__ann = 0;
    new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.classList && n.classList.contains('social-ann')) window.__ann++; }).observe(document.getElementById('toasts'), { childList: true });
  });

  // ---- مسیر از روی متن ----
  await tap('#btnTextLevel');
  await page.waitForSelector('#textLevel.show');
  await tap('#textLevel .social-chip >> nth=0');
  if (full) await tap('#textLevel [role=radiogroup] .social-chip >> nth=1'); // حالت «رو به جلو» دستی
  await tap('#socialTlMake');
  await page.waitForSelector('#socialTlPlay', { timeout: 60000 });
  const prev = await page.textContent('.social-tl-prev');
  if (!prev.includes('حل‌کننده تأیید کرد')) throw new Error('no solver confirmation: ' + prev);
  if (fake && !prev.includes('شب لیزری')) throw new Error('AI title missing: ' + prev);
  console.log('  ✓ text course:', prev.replace(/\s+/g, ' ').slice(0, 150));
  await tap('#socialTlAgain');
  await page.waitForSelector('#socialTlPlay', { timeout: 60000 });
  await tap('#socialTlPlay');
  await page.waitForFunction(() => window.__game.kind === 'text' && window.__game.state !== 'menu');
  await skipIntro(page);
  await waitState(page, 'play');
  await page.evaluate(() => { document.getElementById('hint').hidden = true; });
  const hud = await page.textContent('#hudLevel');
  if (!hud.includes('✍️')) throw new Error('hud label ' + hud);

  // ---- دکمه‌ها و چرخهٔ شکلک ----
  await checkButtons(page, BTN_IDS, 'HUD + touch');
  const before = await page.evaluate(() => window.__game.save.data.stats2.emotesUsed || 0);
  await tap('#socialEmote');
  await page.waitForSelector('#socialWheel:not([hidden])');
  await checkButtons(page, await page.evaluate(() => [...document.querySelectorAll('.social-wheel-item')].map((b, i) => (b.id = 'sw' + i))), 'emote wheel');
  // وسط مسابقه چرخه بعد از ۶ ثانیه خودش بسته می‌شود و لمس Playwright روی رندر نرم‌افزاری کند است؛
  // قابل‌کلیک بودن بالا بررسی شد، این‌جا مستقیم کلیک می‌کنیم
  const pickEmote = (id) => page.evaluate((id) => { const g = window.__game; if (document.getElementById('socialWheel').hidden) g.social.toggleWheel(true); document.querySelector(`.social-wheel-item[data-emote="${id}"]`).click(); }, id);
  await pickEmote('clap');
  const emo = await page.evaluate(() => ({ wheel: document.getElementById('socialWheel').hidden, bub: !document.querySelector('.social-pbub').hidden, emoteT: window.__game.player.char.emoteT, n: window.__game.save.data.stats2.emotesUsed }));
  if (!emo.wheel || !emo.bub || emo.n !== before + 1) throw new Error('player emote ' + JSON.stringify(emo));
  // جواب رقیب: حباب ایموجی، یا (اگر همان لحظه پیام چتش روی حباب است) ژست/دست تکان دادن
  await page.waitForFunction(() => document.querySelector('#tags .bub .social-emo') || window.__game.bots.bots.some((b) => b.char.emoteT >= 0), null, { timeout: 60000 });
  console.log(`  ✓ player emote (anim ${emo.emoteT >= 0 ? 'playing' : 'bubble only'}) and a rival answered`);
  if (!ctxOpts.hasTouch) {
    // کلید T و عدد
    await page.mouse.move(5, 300);
    await page.keyboard.press('KeyT');
    await page.waitForSelector('#socialWheel:not([hidden])');
    await page.keyboard.press('Digit5');
    const n2 = await page.evaluate(() => ({ hidden: document.getElementById('socialWheel').hidden, n: window.__game.save.data.stats2.emotesUsed, st: window.__game.state }));
    if (!n2.hidden || n2.n !== before + 2 || n2.st !== 'play') throw new Error('keyboard wheel ' + JSON.stringify(n2));
    await page.keyboard.press('KeyT');
    await page.keyboard.press('Escape');
    const st = await page.evaluate(() => [window.__game.state, document.getElementById('socialWheel').hidden]);
    if (st[0] !== 'play' || !st[1]) throw new Error('Esc closes wheel without pausing ' + st);
    console.log('  ✓ keyboard: T opens, 5 picks, Esc closes without pausing');
  }

  // ---- چت: فیلتر، شکلک و میکروفون ----
  await tap('#btnChat');
  await page.waitForSelector('#chat:not([hidden])');
  // صبر تا انیمیشن ورود پنل چت تمام شود (روی ماشین شلوغ کند است)
  // (انیمیشن‌های بی‌پایان، مثل تپش نشانه‌های HUD، هیچ‌وقت تمام نمی‌شوند)
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect && a.effect.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))));
  await checkButtons(page, ['suggBtn', 'socialEmoteChat', 'socialMic', 'chatClose', 'socialTts'], 'chat panel');
  await page.fill('#chatText', 'تو احمقی آرشام');
  await page.press('#chatText', 'Enter');
  await page.waitForFunction(() => [...document.querySelectorAll('#chatLog .msg.me')].pop()?.textContent.includes('***'));
  console.log('  ✓ bad word filtered in chat');
  await tap('#socialEmoteChat');
  await page.waitForSelector('#socialWheel:not([hidden])');
  await pickEmote('wave');
  if (await page.isVisible('#socialMic')) {
    await tap('#socialMic');
    if (fake) {
      await page.waitForFunction(() => document.getElementById('chatText').value === 'سلام بچه‌ها');
      const lang = await page.evaluate(() => window.__dictStart.language);
      console.log('  ✓ dictation filled the input (language ' + lang + ')');
    } else console.log('  ✓ mic (browser speech recognition) clicked');
  }
  if (fake) {
    await page.fill('#chatText', 'سلام نیکا');
    await page.press('#chatText', 'Enter');
    await page.waitForFunction(() => [...document.querySelectorAll('#chatLog .msg.bot')].some((m) => m.textContent.includes('سلام عزیزم')), null, { timeout: 30000 });
    const ai = await page.evaluate(() => [...document.querySelectorAll('#chatLog .msg.bot')].map((m) => m.textContent).find((t) => t.includes('سلام عزیزم')));
    if (ai.includes('احمق')) throw new Error('AI reply not filtered: ' + ai);
    await page.waitForFunction(() => window.__spoken.some((s) => s.text.includes('سلام عزیزم')), null, { timeout: 30000 });
    const sp = await page.evaluate(() => window.__spoken.find((s) => s.text.includes('سلام عزیزم')));
    if (sp.opts.language || sp.text.includes('😊') || sp.text.includes('احمق')) throw new Error('AI line spoken wrongly ' + JSON.stringify(sp));
    console.log('  ✓ AI rival reply filtered and read aloud (voice ' + sp.opts.voice + ', no language)');
    await tap('#socialTts');
    const off = await page.evaluate(() => window.__game.save.s.ttsOn);
    await tap('#socialTts');
    if (off !== false) throw new Error('tts toggle');
  }
  await tap('#chatClose');

  // ---- پایان، مربی، حافظهٔ رقبا ----
  await page.evaluate(() => window.__game.finishRace());
  await waitState(page, 'results');
  await page.waitForFunction(() => { const c = document.querySelector('#resLines .social-coach .tx'); return c && !c.classList.contains('social-typing') && c.textContent.length > 15; }, null, { timeout: 30000 });
  const coach = await page.textContent('#resLines .social-coach');
  if (fake && !coach.includes('نکتهٔ Claude')) throw new Error('AI coach missing: ' + coach);
  console.log('  ✓ coach:', coach.trim());
  const resLevel = await page.textContent('#resLevel');
  const mem = await page.evaluate(() => Object.values(window.__game.save.data.rivals).map((r) => r.races));
  if (mem.length !== 6 || mem.some((r) => r !== 1)) throw new Error('rival memory ' + JSON.stringify(mem));
  console.log('  ✓ results label «' + resLevel + '», rival memory updated for 6 rivals');
  if (fake) {
    const spoken = await page.evaluate(() => window.__spoken.map((s) => `${s.opts.language || '-'}:${s.text}`));
    if (!spoken.some((s) => s.startsWith('fa:'))) throw new Error('announcer not spoken ' + spoken);
    console.log('  ✓ spoken:', spoken.slice(0, 4).join(' | '));
  }
  const ann = await page.evaluate(() => window.__ann);
  if (!ann) throw new Error('no announcer banner');
  console.log(`  ✓ ${ann} announcer banners`);

  // ---- صفحهٔ رقبا ----
  await tap('#rMenu');
  await waitState(page, 'menu');
  await tap('#btnRivals');
  await page.waitForSelector('#rivals.show');
  const cards = await page.$$eval('#rivals .social-rv', (els) => els.map((e) => e.textContent.replace(/\s+/g, ' ')));
  if (cards.length !== 6 || !cards.every((c) => c.includes('مسابقه ۱'))) throw new Error('rivals screen ' + cards[0]);
  console.log('  ✓ rivals screen:', cards[0].slice(0, 110));
  await tap('#rivals .close');
  await waitState(page, 'menu');

  // ---- شروع مسابقهٔ بعد: خوشامد رقیب با حافظه ----
  if (full) {
    await page.evaluate(() => { window.__game.save.s.botChat = true; window.__game.startLevel(2); });
    await skipIntro(page);
    await waitState(page, 'play');
    await page.waitForFunction(() => {
      const recs = window.__game.save.data.rivals;
      return [...document.querySelectorAll('#chatLog .msg.bot')].some((m) => /قبل|برد|باخت|دفعه|رقیب|نزدیک|فاصله/.test(m.textContent)) && recs;
    }, null, { timeout: 60000 });
    console.log('  ✓ a rival referenced the last race at the start');
  }
  if (errs.length) throw new Error('page errors: ' + errs.join(' | '));
  console.log('  ✓ no page errors');
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    await run(browser, 'Pixel 7 portrait', { ...devices['Pixel 7'] });
    await run(browser, 'Pixel 7 landscape', { ...devices['Pixel 7 landscape'] }, { full: false });
    await run(browser, 'desktop', { viewport: { width: 1280, height: 720 } });
    await run(browser, 'desktop', { viewport: { width: 1280, height: 720 } }, { fake: true, full: false });
    console.log('\nALL SOCIAL UI TESTS PASSED');
  } catch (e) {
    console.error('\nFAILED:', e.message);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
