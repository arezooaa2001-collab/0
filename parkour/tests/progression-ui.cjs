// آزمون مرورگری «روزانه و دستاوردها» روی گوشی لمسی (Pixel 7 عمودی و افقی) و دسکتاپ:
// پنجرهٔ جایزهٔ ورود، همهٔ زبانه‌ها و دکمه‌ها، چرخاندن گردونه، گرفتن جایزه‌ها، دستاوردهای گذشته‌نگر،
// چالش روزانه تا پایان (finishRace)، چیپ ژتون قدرتی وسط مسابقه، تغییر روز و زنجیرهٔ ورود.
// هر دکمه با elementFromPoint در مرکزش بررسی می‌شود و نباید روی دکمهٔ دیگری بیفتد.
// اجرا: node tests/progression-ui.cjs   (پیش‌فرض dist/index.html؛ یا PROG_URL=http://localhost:4193/index.html)
const path = require('path');
const { chromium, devices } = require('playwright');

const URL = process.env.PROG_URL || 'file://' + path.resolve(__dirname, '../dist/index.html');
const SAVE_KEY = 'ouj_parkour_save_v1';
// بازیکن قدیمی: آمارهای پیش از stats2 تا دستاوردهای گذشته‌نگر باز شوند
const LEGACY = { coins: 500, maxLevel: 31, level: 31, wins: 12, totalCoins: 1500, totalFalls: 40, modeMax: { forward: 31, down: 1, up: 1 },
  stats: Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`forward:${i + 1}`, { rank: 1, time: 30 }])), version: 2,
  settings: { quality: 'low' } }; // کیفیت پایین تا رندر نرم‌افزاری آزمون را کند نکند

let failed = 0;
const check = (cond, msg) => { if (!cond) { failed++; console.log('  ✗', msg); } else if (process.env.VERBOSE) console.log('  ✓', msg); };

// هر دکمهٔ دیده‌شده باید در مرکزش خودش را بگیرد و روی دکمهٔ دیگر نیفتد
async function hitTest(page, selector, label, need = true) {
  const res = await page.evaluate((sel) => {
    const els = [...document.querySelectorAll(sel)].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; });
    const bad = [], over = [];
    // هر دکمه همان لحظه‌ای که دیده می‌شود آزموده می‌شود؛ هم‌پوشانی در یک حالت اسکرول سنجیده می‌شود
    for (const e of els) {
      e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const r = e.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) { bad.push((e.id || e.textContent.trim().slice(0, 20)) + ' offscreen'); continue; }
      const hit = document.elementFromPoint(x, y);
      if (!hit || (hit !== e && !e.contains(hit))) bad.push(`${e.id || e.textContent.trim().slice(0, 24)} -> ${hit ? hit.id || hit.className : 'none'}`);
    }
    const boxes = els.map((e) => [e, e.getBoundingClientRect()]);
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i][1], b = boxes[j][1];
      if (boxes[i][0].contains(boxes[j][0]) || boxes[j][0].contains(boxes[i][0])) continue;
      if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) over.push(`${boxes[i][0].textContent.trim().slice(0, 16)} / ${boxes[j][0].textContent.trim().slice(0, 16)}`);
    }
    return { n: els.length, bad, over };
  }, selector);
  if (need) check(res.n > 0, `${label}: found buttons`);
  check(!res.bad.length, `${label}: clickable ${JSON.stringify(res.bad)}`);
  check(!res.over.length, `${label}: no overlap ${JSON.stringify(res.over)}`);
  return res;
}
// جعبهٔ دو گروه عنصر نباید روی هم بیفتد
async function noOverlap(page, mine, others, label) {
  const over = await page.evaluate(([mine, others]) => {
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.closest('[hidden]'); };
    const A = [...document.querySelectorAll(mine)].filter(vis), B = [...document.querySelectorAll(others)].filter(vis);
    const out = [];
    for (const a of A) for (const b of B) {
      const p = a.getBoundingClientRect(), q = b.getBoundingClientRect();
      if (p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom) out.push(`${a.id || a.className} × ${b.id || b.className}`);
    }
    return out;
  }, [mine, others]);
  check(!over.length, `${label}: ${JSON.stringify(over)}`);
}
// اندازه‌گیری و لمس در یک قدم (مرورگر نرم‌افزاری زیر بار کند است)
const tap = async (page, sel, touch) => {
  const b = await page.evaluate((sel) => {
    const e = document.querySelector(sel);
    if (!e || e.closest('[hidden]')) return null;
    e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const r = e.getBoundingClientRect();
    return r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
  }, sel);
  if (!b) throw new Error('not visible: ' + sel);
  if (touch) await page.touchscreen.tap(b.x, b.y);
  else await page.mouse.click(b.x, b.y);
};
// پنجرهٔ ژتون بعد از ۶ ثانیه خودش بسته می‌شود؛ پیش از هر کار دوباره بازش می‌کنیم
const openPicker = async (page, touch) => {
  if (await page.evaluate(() => document.getElementById('progTokPick').hidden)) await tap(page, '#progTokBtn', touch);
};

let MISSIONS = [];
async function run(browser, name, ctxOpts) {
  console.log(`— ${name}`);
  const ctx = await browser.newContext(ctxOpts);
  const touch = !!ctxOpts.hasTouch;
  await ctx.addInitScript(([k, v]) => {
    if (!sessionStorage.getItem('seeded')) { localStorage.setItem(k, v); sessionStorage.setItem('seeded', '1'); }
    // همهٔ پیام‌ها ثبت می‌شوند (هر پیام بعد از ۲٫۷ ثانیه پاک می‌شود و مرورگر نرم‌افزاری کند است)
    window.__toasts = [];
    new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.classList && n.classList.contains('toast')) window.__toasts.push(n.textContent); })
      .observe(document, { childList: true, subtree: true });
  }, [SAVE_KEY, JSON.stringify(LEGACY)]);
  const page = await ctx.newPage();
  page.setDefaultTimeout(120000);
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.goto(URL);
  await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 120000 });
  // پنجرهٔ ورود ۹۰۰ میلی‌ثانیه بعد از منو
  await page.waitForFunction(() => { const o = document.getElementById('progLogin'); return o && !o.hidden; }, null, { timeout: 60000 });
  const st0 = await page.evaluate(() => {
    const g = window.__game, d = g.save.data;
    return { toasts: window.__toasts.slice(), ach: Object.keys(d.achievements).length, coins: d.coins, streak: d.daily.streak, missions: d.daily.missions.length };
  });
  check(st0.ach >= 7, `retroactive achievements unlocked silently (${st0.ach})`);
  check(st0.toasts.filter((t) => t.includes('دستاورد')).length === 1, `one batched retro toast ${JSON.stringify(st0.toasts)}`);
  check(st0.streak === 1 && st0.missions === 3, 'streak day 1 and 3 missions rolled');
  await hitTest(page, '#progLogin button', 'login popup');
  await tap(page, '#progLogin [data-act="claimLogin"]', touch);
  const st1 = await page.evaluate(() => ({ coins: window.__game.save.data.coins, hidden: document.getElementById('progLogin').hidden, claimed: window.__game.save.data.daily.loginClaimed }));
  check(st1.hidden && st1.coins === st0.coins + 40 && !!st1.claimed, `login day 1 claimed (+40): ${st0.coins} -> ${st1.coins}`);

  // دکمهٔ منو با نقطهٔ قرمز
  await hitTest(page, '#menu button', 'menu buttons');
  check(await page.evaluate(() => document.getElementById('btnDaily').classList.contains('prog-has')), 'menu badge on (wheel + achievements)');
  await tap(page, '#btnDaily', touch);
  check(await page.evaluate(() => window.__game.ui.screen === 'daily'), 'daily screen open');

  // همهٔ زبانه‌ها
  for (const t of ['challenge', 'missions', 'wheel', 'login', 'ach']) {
    await tap(page, `#dailyTabs [data-tab="${t}"]`, touch);
    await page.waitForTimeout(150);
    check(await page.evaluate((t) => document.querySelector('#dailyTabs .tab.active').dataset.tab === t, t), `tab ${t} active`);
    await hitTest(page, '#dailyTabs .tab', `tabs (${t})`);
    if (t !== 'ach') await hitTest(page, '#dailyBody button:not([disabled])', `${t} buttons`, t === 'challenge' || t === 'wheel');
    else await hitTest(page, '#dailyBody .prog-chips button, #dailyBody [data-act="claimAll"]', 'achievement chips');
    await page.screenshot({ path: `${process.env.SHOTS || '/tmp'}/prog-${name.replace(/\W+/g, '_')}-${t}.png` });
  }

  // دستاوردها: فیلترها و «دریافت همه»
  for (const f of ['ready', 'race', 'moves', 'daily', 'all']) {
    await page.evaluate((f) => document.querySelector(`#dailyBody [data-f="${f}"]`).scrollIntoView({ inline: 'center', block: 'nearest' }), f);
    await tap(page, `#dailyBody [data-f="${f}"]`, touch);
  }
  const a0 = await page.evaluate(() => ({ coins: window.__game.save.data.coins, n: document.querySelectorAll('#dailyBody .prog-ach').length }));
  check(a0.n >= 50, `achievement grid shows all (${a0.n})`);
  await tap(page, '#dailyBody [data-act="claimAll"]', touch);
  const a1 = await page.evaluate(() => { const st = window.__game.save.data.achievements; return { coins: window.__game.save.data.coins, unclaimed: Object.values(st).filter((s) => !s.claimed).length }; });
  check(a1.unclaimed === 0 && a1.coins > a0.coins, `claim all: coins ${a0.coins} -> ${a1.coins}`);

  // گردونه
  await tap(page, '#dailyTabs [data-tab="wheel"]', touch);
  const w0 = await page.evaluate(() => { const d = window.__game.save.data; return { coins: d.coins, tokens: JSON.stringify(d.tokens), insight: d.insight, items: d.owned.cosmetics.length }; });
  await tap(page, '#dailyBody [data-act="spin"]', touch);
  check(await page.evaluate(() => window.__game.save.data.daily.wheelDate === window.__game.progression.dailyInfo().date), 'wheel day stored at spin start');
  await page.waitForFunction(() => !document.querySelector('#dailyBody [data-act="spin"]') || document.querySelector('#dailyBody [data-act="spin"]').textContent.includes('چرخش بعدی'), null, { timeout: 60000 });
  const w1 = await page.evaluate(() => { const d = window.__game.save.data; return { coins: d.coins, tokens: JSON.stringify(d.tokens), insight: d.insight, items: d.owned.cosmetics.length, pending: d.daily.wheelPending, dis: document.querySelector('#dailyBody [data-act="spin"]').disabled, rot: document.getElementById('progWheel').style.transform }; });
  check(!w1.pending && w1.dis, 'wheel paid and locked for today');
  check(w1.coins !== w0.coins || w1.tokens !== w0.tokens || w1.insight !== w0.insight || w1.items !== w0.items, `wheel reward granted ${JSON.stringify([w0, w1])}`);
  check(/rotate\(/.test(w1.rot), 'wheel rotated');

  // مأموریت: کامل کردن با آمار و گرفتن جایزه
  await tap(page, '#dailyTabs [data-tab="missions"]', touch);
  // آمار همان مأموریت را مستقیم بالا می‌بریم (مثل اتفاق‌های مسابقه)
  const mis0 = await page.evaluate(() => window.__game.save.data.daily.missions[0]);
  const stat = MISSIONS.find((x) => x.id === mis0.id).stat;
  const m = await page.evaluate(async ([stat, n]) => {
    const g = window.__game;
    g.save.stat(stat, n - 1);
    const half = g.save.data.daily.missions[0].done;
    g.save.stat(stat, 1);
    g.save.stat(stat, 5); // بعد از کامل شدن، پیام دوباره نمی‌آید
    await new Promise((r) => setTimeout(r, 50)); // MutationObserver بعد از همین اسکریپت خبر می‌دهد
    return { half, done: g.save.data.daily.missions[0].done, toasts: window.__toasts.filter((t) => t.includes('مأموریت انجام شد')) };
  }, [stat, mis0.n]);
  check(!m.half || mis0.n === 1, 'mission not done before target');
  check(m.done && m.toasts.length === 1, `mission completes with one toast: ${JSON.stringify(m)}`);
  await page.evaluate(() => window.__game.progression.open('missions'));
  const c0 = await page.evaluate(() => window.__game.save.data.coins);
  await tap(page, '#dailyBody [data-act="claimMission"]', touch);
  const c1 = await page.evaluate(() => ({ coins: window.__game.save.data.coins, pass: window.__game.save.data.season.points, claimed: window.__game.save.data.daily.missions[0].claimed }));
  check(c1.claimed && c1.coins > c0 && c1.pass > 0, `mission claimed (+coins, +season pass): ${JSON.stringify(c1)}`);

  // ورود روزانه: امروز گرفته شده
  await tap(page, '#dailyTabs [data-tab="login"]', touch);
  check(await page.evaluate(() => document.querySelector('#dailyBody [data-act="claimLogin"]').disabled), 'login claim disabled after claiming');

  // چالش روزانه: شروع، ژتون وسط مسابقه، پایان اجباری
  await page.evaluate(() => { const d = window.__game.save.data; d.tokens = { jetpack: 1, shield: 2 }; window.__dailyRes = null; window.__game.on('dailyResult', (r) => (window.__dailyRes = r)); });
  await tap(page, '#dailyTabs [data-tab="challenge"]', touch);
  const info = await page.evaluate(() => window.__game.progression.dailyInfo());
  check(info.code && info.level >= 15 && info.level <= 300 && typeof info.salt === 'number', `dailyInfo ${JSON.stringify(info)}`);
  await tap(page, '#dailyBody [data-act="startDaily"]', touch);
  await page.waitForFunction(() => window.__game.state === 'intro', null, { timeout: 60000 });
  const run0 = await page.evaluate(() => { const g = window.__game; return { kind: g.kind, level: g.level, mode: g.mode, salt: g.levelExtra.salt, np: g.noProgress, mods: g.extras.modList() }; });
  check(run0.kind === 'daily' && run0.level === info.level && run0.mode === info.mode && run0.salt === info.salt && run0.np, `daily race started ${JSON.stringify(run0)}`);
  check(!info.mutator || run0.mods.includes(info.mutator), 'daily mutator active');
  await page.evaluate(() => { const g = window.__game; if (g.rig.fly) g.rig.fly.t = g.rig.fly.T; });
  await page.waitForFunction(() => window.__game.state === 'countdown' || window.__game.state === 'play', null, { timeout: 30000 });
  await page.evaluate(() => { const g = window.__game; if (g.state === 'countdown') g.go(); document.getElementById('hint').hidden = true; });
  await page.waitForFunction(() => !document.getElementById('progTok').hidden, null, { timeout: 30000 });
  check(await page.evaluate(() => document.getElementById('progTokBtn').textContent.includes('۳')), 'token chip shows ×۳');
  const hudSel = '#btnPause, #btnChat, .hud-rank, .hud-level, .hud-coins, .hud-center, #flowBar, #puList .pu-chip, #medalTarget, #skipSec, #tJump, #tSlide, #tTrick, #tGrapple, #tFocus';
  await noOverlap(page, '#progTokBtn', hudSel, 'token chip vs HUD');
  await hitTest(page, '#progTokBtn', 'token chip');
  await tap(page, '#progTokBtn', touch);
  check(await page.evaluate(() => !document.getElementById('progTokPick').hidden), 'token picker open');
  await openPicker(page, touch);
  await hitTest(page, '#progTokPick button', 'token picker');
  await openPicker(page, touch);
  await noOverlap(page, '#progTokPick button', hudSel, 'token picker vs HUD');
  await openPicker(page, touch);
  await tap(page, '#progTokPick [data-pu="jetpack"]', touch);
  const tk = await page.evaluate(() => { const g = window.__game; return { tokens: g.save.data.tokens, jet: g.player.pu.jet, pick: document.getElementById('progTokPick').hidden }; });
  check(!tk.tokens.jetpack && tk.tokens.shield === 2 && tk.jet > 0 && tk.pick, `jetpack token used ${JSON.stringify(tk)}`);
  if (!touch) {
    await page.keyboard.press('KeyB');
    await page.keyboard.press('Digit1');
    check(await page.evaluate(() => window.__game.save.data.tokens.shield === 1 && window.__game.player.pu.shield), 'keyboard B + 1 uses shield');
  }
  const r0 = await page.evaluate(() => ({ coins: window.__game.save.data.coins, insight: window.__game.save.data.insight, level: window.__game.save.data.level }));
  await page.evaluate(() => { const g = window.__game; g.raceTime = 61.25; g.finishRace(); });
  check(await page.evaluate(() => document.getElementById('progTok').hidden), 'chip hidden on finish');
  await page.waitForFunction(() => window.__game.state === 'results', null, { timeout: 30000 });
  const r1 = await page.evaluate(() => {
    const g = window.__game, d = g.save.data;
    return { coins: d.coins, insight: d.insight, level: d.level, best: d.daily.best, done: d.stats2.dailyDone, rewardDate: d.daily.rewardDate, lines: document.getElementById('resLines').textContent, title: document.getElementById('resTitle').textContent, next: document.getElementById('rNext').hidden, res: window.__dailyRes };
  });
  check(Math.abs(r1.best - 61.25) < 0.01 && r1.done === 1 && r1.rewardDate === info.date, `daily best/attempt recorded ${JSON.stringify(r1)}`);
  check(r1.insight === r0.insight + 1 && r1.coins > r0.coins && r1.level === r0.level, 'daily reward once, normal progress untouched');
  check(r1.lines.includes(info.code) && r1.title.includes('چالش') && r1.next, 'results show code, title, no next');
  check(r1.res && r1.res.code === info.code && r1.res.first === true, 'dailyResult event');
  await page.screenshot({ path: `${process.env.SHOTS || '/tmp'}/prog-${name.replace(/\W+/g, '_')}-results.png` });
  await hitTest(page, '#results button:not([hidden])', 'results buttons');
  // پایان دوم همان روز: جایزهٔ روزانه دوباره داده نمی‌شود
  await page.evaluate(() => { const g = window.__game; g.restart(); });
  await page.waitForFunction(() => window.__game.state === 'intro', null, { timeout: 60000 });
  await page.evaluate(() => { const g = window.__game; g.rig.fly && (g.rig.fly.t = g.rig.fly.T); });
  await page.waitForFunction(() => window.__game.state === 'countdown' || window.__game.state === 'play', null, { timeout: 30000 });
  await page.evaluate(() => { const g = window.__game; if (g.state === 'countdown') g.go(); g.raceTime = 70; g.finishRace(); });
  await page.waitForFunction(() => window.__game.state === 'results', null, { timeout: 30000 });
  const r2 = await page.evaluate(() => { const d = window.__game.save.data; return { insight: d.insight, done: d.stats2.dailyDone, best: d.daily.best, attempts: d.daily.attempts, first: window.__dailyRes.first }; });
  check(r2.insight === r1.insight && r2.done === 1 && Math.abs(r2.best - 61.25) < 0.01 && r2.attempts === 2 && r2.first === false, `second finish: no second reward ${JSON.stringify(r2)}`);
  // دکمهٔ «🎯 روزانه» در نتایج
  await page.evaluate(() => [...document.querySelectorAll('#resExtra button')].find((b) => b.textContent.includes('روزانه')).click());
  await page.waitForFunction(() => window.__game.state === 'menu' && window.__game.ui.screen === 'daily', null, { timeout: 60000 });

  // تغییر روز: فردا (زنجیره +۱) و بعد یک روز جاافتاده (زنجیره ۱)
  const day = await page.evaluate(() => {
    const g = window.__game, dl = g.save.data.daily;
    const shift = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    dl.date = shift(-1); dl.loginDate = shift(-1); dl.streak = 3; dl.wheelDate = shift(-1); dl.loginClaimed = shift(-1);
    g.progression.open('login');
    const a = { streak: dl.streak, best: dl.best, missions: dl.missions.every((m) => !m.done), wheel: document.getElementById('btnDaily').classList.contains('prog-has') };
    dl.loginDate = shift(-2); dl.streak = 5;
    g.progression.open('login');
    return { a, b: dl.streak, maxStreak: g.save.data.stats2.loginStreak, claim: !document.querySelector('#dailyBody [data-act="claimLogin"]').disabled };
  });
  check(day.a.streak === 4 && day.a.best === 0 && day.a.missions && day.a.wheel, `next day: streak 4, fresh day ${JSON.stringify(day)}`);
  check(day.b === 1 && day.maxStreak >= 4 && day.claim, 'missed day resets streak, max kept, claimable');
  // روز تازه در منو دوباره پنجرهٔ ورود را باز می‌کند و دکمهٔ «بازگشت» اندروید آن را می‌بندد
  await page.evaluate(() => { const g = window.__game; g.ui.show('menu'); g.emit('menu'); });
  await page.waitForFunction(() => !document.getElementById('progLogin').hidden, null, { timeout: 60000 });
  const back = await page.evaluate(() => ({ handled: window.__onAndroidBack(), hidden: document.getElementById('progLogin').hidden, screen: window.__game.ui.screen }));
  check(back.handled && back.hidden && back.screen === 'menu', `android back closes login popup ${JSON.stringify(back)}`);
  check(!errs.length, `no page errors ${JSON.stringify(errs)}`);
  await ctx.close();
}

(async () => {
  MISSIONS = (await import('../src/progression-data.js')).DAILY_MISSIONS;
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const configs = [
    ['Pixel 7', { ...devices['Pixel 7'] }],
    ['Pixel 7 landscape', { ...devices['Pixel 7 landscape'] }],
    ['Desktop', { viewport: { width: 1366, height: 768 } }],
  ];
  const only = process.env.ONLY;
  for (const [name, opts] of configs) {
    if (only && !name.toLowerCase().includes(only.toLowerCase())) continue;
    try { await run(browser, name, opts); } catch (e) { failed++; console.log('  ✗ crashed:', e.message); }
  }
  await browser.close();
  console.log(failed ? `✗ ${failed} checks failed` : '✓ progression UI checks passed');
  process.exit(failed ? 1 : 0);
})();
