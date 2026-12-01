// آزمون مرورگری «🎁 گنجینه» روی Pixel 7 عمودی و افقی (لمسی) و دسکتاپ:
// کلید در مسابقه (بازیکن به کلید برده می‌شود)، زمان‌های میانی در پرچم‌ها و خط نتایج، پلاک لقب و لقب در جدول نتایج،
// باز کردن صندوقچه تا پایان پویانمایی، آلبوم (ورق زدن، کارت برچسب، ساختن با گرد، جایزهٔ صفحه)، انتخاب لقب،
// تورنمنت هفتگی (تلاش رسمی، جدول لیگ، تغییر هفته و جایزه). هر دکمه با elementFromPoint در مرکزش سنجیده می‌شود.
// اجرا: node tests/collect-flow.cjs   (پیش‌فرض dist/index.html؛ یا COLLECT_URL=http://localhost:4223/index.html)
// عکس‌ها: COLLECT_SHOTS=<پوشه>
const path = require('path');
const { chromium, devices } = require('playwright');

const URL = process.env.COLLECT_URL || 'file://' + path.resolve(__dirname, '../dist/index.html');
const SHOTS = process.env.COLLECT_SHOTS || '';
const KEY = 'ouj_parkour_save_v1';
const SAVE = { version: 2, coins: 800, maxLevel: 40, level: 12, modeMax: { forward: 40, down: 12, up: 1 }, stats2: { wallruns: 300, wins: 3, tricks: 20, levelsCompleted: 40 },
  settings: { quality: 'low', playerName: 'سارا', lab: { weather: false, godrays: false } } };

let failed = 0;
const check = (cond, msg) => { if (!cond) { failed++; console.log('  ✗', msg); } else if (process.env.VERBOSE) console.log('  ✓', msg); };

// هر دکمهٔ دیده‌شده باید در مرکزش خودش را بگیرد و روی دکمهٔ دیگری نیفتد
async function hitTest(page, selector, label) {
  const res = await page.evaluate((sel) => {
    const els = [...document.querySelectorAll(sel)].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.closest('[hidden]') && getComputedStyle(e).visibility !== 'hidden'; });
    const bad = [], over = [];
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
  check(res.n > 0, `${label}: found buttons`);
  check(!res.bad.length, `${label}: clickable ${JSON.stringify(res.bad)}`);
  check(!res.over.length, `${label}: no overlap ${JSON.stringify(res.over)}`);
}
// عنصرهای HUD این ماژول نباید روی دکمه‌ها و نوارهای HUD بیفتند
async function hudOverlap(page, label) {
  const over = await page.evaluate(() => {
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.closest('[hidden]'); };
    const mine = [...document.querySelectorAll('.collect-chip, .collect-split, .collect-plate')].filter(vis);
    const others = [...document.querySelectorAll('#hud .hud-top > div > *, #hud .hud-bars > :not(.collect-hudrow), #touch .tbtn, #progTok')].filter(vis);
    const out = [];
    for (const a of mine) for (const b of others) {
      const p = a.getBoundingClientRect(), q = b.getBoundingClientRect();
      if (p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom) out.push(`${a.className} × ${b.id || b.className}`);
    }
    for (const a of mine) { const r = a.getBoundingClientRect(); if (r.left < 0 || r.right > innerWidth) out.push(`${a.className} offscreen`); }
    return out;
  });
  check(!over.length, `${label}: HUD bits do not overlap ${JSON.stringify(over)}`);
}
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
const shot = async (page, name) => {
  if (!SHOTS) return;
  await page.evaluate(() => window.__render && window.__render());
  await page.screenshot({ path: path.join(SHOTS, `collect-${name}.png`), timeout: 90000 });
};
// مسابقه با بذر ثابت تا وقتی کلید داشته باشد؛ معرفی و شمارش معکوس با فریم‌های دستی
const raceWithKey = (page) => page.evaluate(() => {
  const g = window.__game;
  for (let s = 1; s < 60; s++) {
    g.startLevel(12, { salt: s * 977 });
    if (g.collect.race()) return { salt: s * 977, spot: g.collect.race().spot, plate: !document.querySelector('.collect-plate').hidden };
  }
  return null;
});
const toPlay = (page) => page.evaluate(() => {
  const g = window.__game;
  if (g.rig.fly) g.rig.fly.t = g.rig.fly.T;
  let k = 0;
  while (g.state !== 'play' && k++ < 900) g.frame();
  return g.state;
});
const frames = (page, n) => page.evaluate((n) => { for (let i = 0; i < n; i++) window.__game.frame(); }, n);
// همهٔ پرچم‌ها به ترتیب با زمان‌های داده‌شده؛ بعد پایان مسابقه
const runCheckpoints = (page, times, finishAt) => page.evaluate(([times, finishAt]) => {
  const g = window.__game, L = g.L, out = [];
  L.checkpoints.forEach((id, i) => {
    const p = L.platforms[id];
    g.raceTime = times[i];
    g.player.spawn({ x: p.x, y: p.top + 0.05, z: p.z }, p.yaw);
    for (let k = 0; k < 30 && g.checkpoint.plat !== id; k++) { g.player.vel.set(0, 0, 0); g.frame(); }
    const sp = document.querySelector('.collect-split');
    out.push({ ok: g.checkpoint.plat === id, text: sp && !sp.hidden ? sp.textContent : '', cls: sp ? sp.querySelector('i') && sp.querySelector('i').className : '' });
  });
  g.raceTime = finishAt;
  g.finishRace();
  let k = 0;
  while (g.state !== 'results' && k++ < 600) g.frame();
  return { cps: out, lines: [...document.querySelectorAll('#resLines .res-line')].map((e) => e.textContent), n: L.checkpoints.length };
}, [times, finishAt]);

async function run(browser, name, ctxOpts) {
  console.log(`— ${name}`);
  const ctx = await browser.newContext(ctxOpts);
  const touch = !!ctxOpts.hasTouch;
  await ctx.addInitScript(([k, v]) => {
    if (!sessionStorage.getItem('seeded')) { localStorage.setItem(k, v); sessionStorage.setItem('seeded', '1'); }
    window.__toasts = [];
    new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.classList && n.classList.contains('toast')) window.__toasts.push(n.textContent); }).observe(document, { childList: true, subtree: true });
    // پنجرهٔ خودکار جایزهٔ ورود روی کنترل‌ها می‌افتد
    setInterval(() => { const o = document.getElementById('progLogin'); if (o && !o.hidden) o.hidden = true; }, 50);
  }, [KEY, JSON.stringify(SAVE)]);
  const page = await ctx.newPage();
  page.setDefaultTimeout(120000);
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.goto(URL);
  await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 180000 });
  // حلقهٔ رندر خاموش (SwiftShader کند است)؛ فریم‌ها دستی و رندر فقط برای عکس
  await page.evaluate(() => {
    const g = window.__game;
    g.renderer.setAnimationLoop(null);
    window.__render = g.render.bind(g, 0);
    g.render = () => {};
    g.clock.getDelta = () => 1 / 60;
    g.frame();
  });
  await page.waitForTimeout(1700);

  // ---------- منو و پیشرفت قبلی ----------
  const st0 = await page.evaluate(() => { const c = window.__game.collect.state(); return { stk: Object.keys(c.stickers), titles: c.titles, toasts: window.__toasts.slice(), has: document.getElementById('btnTreasure').classList.contains('collect-has') }; });
  check(st0.stk.includes('mv_wall') && st0.stk.includes('rv_win') && st0.stk.includes('mv_flip'), `retro stickers from old stats ${st0.stk}`);
  check(st0.titles.includes('wallking') && st0.titles.includes('rookie'), `retro titles ${st0.titles}`);
  check(st0.toasts.some((t) => t.includes('پیشرفت قبلی')), 'one retro toast');
  check(st0.has, 'menu badge on');
  await hitTest(page, '#menu button', 'menu');

  // ---------- انتخاب لقب ----------
  await tap(page, '#btnTreasure', touch);
  check(await page.evaluate(() => window.__game.ui.screen === 'treasure'), 'treasure screen open');
  await tap(page, '#treasureTabs [data-tab="titles"]', touch);
  await hitTest(page, '#treasureTabs .tab', 'tabs');
  await hitTest(page, '#treasure .collect-tcard', 'title cards');
  await tap(page, '#treasure .collect-tcard[data-id="wallking"]', touch);
  check(await page.evaluate(() => window.__game.displayTitle() === '🧱 سلطان دیواردوی' && !!document.querySelector('.collect-tcard.sel[data-id="wallking"]')), 'title picked');
  await tap(page, '#treasure .collect-tcard[data-id="flipking"]', touch);
  check(await page.evaluate(() => window.__game.displayTitle() === '🧱 سلطان دیواردوی' && window.__toasts.some((t) => t.includes('🔒'))), 'locked title not selectable');
  await shot(page, `${name}-titles`);

  // ---------- کلید در مسابقه ----------
  await tap(page, '#treasure .close', touch);
  const rk = await raceWithKey(page);
  check(!!rk, 'found a course with a key');
  check(rk && !rk.plate, 'no plate during the intro fly-over (skip button)');
  // پلاک نام و لقب در شمارش معکوس؛ نباید روی عدد شمارش (خود حروف، نه جعبهٔ خط) یا دکمه‌ها بیفتد
  await page.evaluate(() => { const g = window.__game; if (g.rig.fly) g.rig.fly.t = g.rig.fly.T; for (let k = 0; k < 900 && g.state !== 'countdown'; k++) g.frame(); for (let k = 0; k < 20; k++) g.frame(); });
  const plate = await page.evaluate(() => {
    const pe = document.querySelector('.collect-plate'), p = pe.getBoundingClientRect(), out = [];
    const hit = (r, name) => { if (p.left < r.right && r.left < p.right && p.top < r.bottom && r.top < p.bottom) out.push(name); };
    for (const e of document.querySelectorAll('#skipBtn, #touch .tbtn, #hud button')) {
      const r = e.getBoundingClientRect();
      if (r.width && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[hidden]')) hit(r, e.id || e.className);
    }
    const n = document.querySelector('#countdown .n');
    if (n) { const r = n.getBoundingClientRect(), fs = parseFloat(getComputedStyle(n).fontSize), cy = (r.top + r.bottom) / 2; hit({ left: r.left, right: r.right, top: cy - 0.38 * fs, bottom: cy + 0.38 * fs }, 'countdown digit'); }
    return { shown: !pe.hidden, text: pe.textContent, out, cd: !!n };
  });
  check(plate.shown && plate.text.includes('سلطان دیواردوی') && plate.cd, `plate with title shown in the countdown ${JSON.stringify(plate)}`);
  check(!plate.out.length, `plate clear of countdown and buttons ${JSON.stringify(plate.out)}`);
  await shot(page, `${name}-countdown`);
  check((await toPlay(page)) === 'play', 'race started');
  await frames(page, 90);
  check(await page.evaluate(() => document.querySelector('.collect-plate').hidden), 'plate hides after GO');
  const chip0 = await page.evaluate(() => { const c = document.querySelector('.collect-chip'); return !c.hidden && c.textContent; });
  check(chip0 && chip0.includes('کلید پنهان'), `key chip shown "${chip0}"`);
  // نزدیک کلید بایست تا در عکس دیده شود، بعد بپر تویش
  await page.evaluate(({ spot }) => {
    const g = window.__game;
    g.player.spawn({ x: spot.x - 3.2, y: spot.y - 1.6, z: spot.z - 3.2 }, Math.PI / 4);
    g.player.frozen = true;
    g.rig.snap(g.player.pos, Math.PI / 4);
    for (let i = 0; i < 3; i++) g.frame();
  }, rk);
  await hudOverlap(page, `${name} hud`);
  await shot(page, `${name}-key`);
  const before = await page.evaluate(() => ({ ...window.__game.collect.state().keys }));
  await page.evaluate(({ spot }) => {
    const g = window.__game;
    g.player.frozen = false;
    g.player.spawn({ x: spot.x, y: spot.y - 0.9, z: spot.z }, 0);
    g.frame();
  }, rk);
  const after = await page.evaluate(() => ({ keys: { ...window.__game.collect.state().keys }, race: window.__game.collect.race(), chip: document.querySelector('.collect-chip').textContent, toast: window.__toasts.some((t) => t.includes('پیدا شد')), found: window.__game.save.data.stats2.keysFound }));
  check(after.keys[rk.spot.tier] === before[rk.spot.tier] + 1 && after.race.got, `key collected (${rk.spot.tier})`);
  check(after.chip.includes('✓') && after.toast && after.found === 1, `chip + toast + stat "${after.chip}"`);
  await shot(page, `${name}-keygot`);

  // ---------- زمان‌های میانی (دو اجرا روی همان مسیر) ----------
  const r1 = await runCheckpoints(page, [10, 20, 30, 40, 50, 60, 70], 80);
  check(r1.cps.every((c) => c.ok && /🚩/.test(c.text)), `run 1 splits at every checkpoint ${JSON.stringify(r1.cps)}`);
  check(r1.lines.some((l) => l.includes('زمان‌های میانی')) && r1.lines.some((l) => l.includes('برداشتی')), `run 1 result lines ${JSON.stringify(r1.lines)}`);
  check(await page.evaluate(() => (document.querySelector('#resPodium .pod.me .collect-ttl') || {}).textContent === '🧱 سلطان دیواردوی'), 'title next to my name in results');
  await hitTest(page, '#results button', 'results');
  await page.evaluate(() => { document.querySelector('#results .card').scrollTop = 0; });
  await shot(page, `${name}-results1`);
  await page.evaluate(() => window.__game.restart());
  check(await page.evaluate(() => !window.__game.collect.race()), 'same course: key not there twice');
  await toPlay(page);
  // اولین پرچم: زمان میانی با رکورد مقایسه می‌شود؛ HUD نباید روی دکمه‌ها بیفتد
  await page.evaluate(() => { const g = window.__game, p = g.L.platforms[g.L.checkpoints[0]]; g.raceTime = 9; g.player.spawn({ x: p.x, y: p.top + 0.05, z: p.z }, p.yaw); for (let k = 0; k < 30 && g.checkpoint.plat !== p.id; k++) { g.player.vel.set(0, 0, 0); g.frame(); } });
  const sp1 = await page.evaluate(() => { const e = document.querySelector('.collect-split'); return { shown: !e.hidden, text: e.textContent, cls: e.querySelector('i') ? e.querySelector('i').className : '' }; });
  check(sp1.shown && sp1.cls === 'neg' && sp1.text.includes('−'), `split pill green vs PB at the first checkpoint ${JSON.stringify(sp1)}`);
  await hudOverlap(page, `${name} hud with split`);
  await shot(page, `${name}-split`);
  const r2 = await runCheckpoints(page, [9, 19, 29, 39, 49, 59, 69], 75);
  check(r2.cps.every((c, i) => c.ok && (!i || (c.cls === 'neg' && c.text.includes('−')))), `run 2 green splits vs PB ${JSON.stringify(r2.cps)}`);
  check(r2.lines.some((l) => l.includes('رکورد شخصی تازه')) && r2.lines.some((l) => l.includes('−')), 'run 2 PB line with deltas');
  check(await page.evaluate(() => Object.keys(window.__game.collect.state().splits).length === 1), 'splits stored per course code');
  await shot(page, `${name}-results2`);

  // ---------- صندوقچه ----------
  await page.evaluate(() => { const g = window.__game; g.collect.addKey('gold', 2); g.toMenu(); g.collect.open('chests'); });
  await hitTest(page, '#treasure .shop-body button', 'chests tab');
  await shot(page, `${name}-chests`);
  const c0 = await page.evaluate(() => ({ coins: window.__game.save.data.coins, stk: Object.values(window.__game.collect.state().stickers).reduce((a, b) => a + b, 0), gold: window.__game.collect.state().keys.gold }));
  await tap(page, '#treasure [data-act="open"][data-tier="gold"]', touch);
  check(await page.evaluate(() => !!document.querySelector('#collectOpen .collect-chest.shake')), 'chest shakes');
  await page.waitForFunction(() => { const a = document.querySelector('#collectOpen .collect-actions'); return a && !a.hidden; }, null, { timeout: 30000 });
  const c1 = await page.evaluate(() => ({ coins: window.__game.save.data.coins, stk: Object.values(window.__game.collect.state().stickers).reduce((a, b) => a + b, 0), gold: window.__game.collect.state().keys.gold, cards: [...document.querySelectorAll('#collectOpen .collect-card')].map((e) => e.className), open: document.querySelector('#collectOpen .collect-chest').classList.contains('open') }));
  check(c1.open && c1.cards.length >= 4, `chest burst open, ${c1.cards.length} reward cards`);
  check(c1.coins > c0.coins && c1.stk >= c0.stk + 3 && c1.gold === c0.gold - 1, `rewards granted: coins ${c0.coins}→${c1.coins}, stickers ${c0.stk}→${c1.stk}`);
  check(c1.cards.some((k) => /r-(rare|epic|legendary)/.test(k)), 'rarity colors on cards');
  await hitTest(page, '#collectOpen button', 'chest dialog');
  await shot(page, `${name}-chest-open`);
  await tap(page, '#collectOpen [data-act="again"]', touch);
  await page.waitForTimeout(200);
  await tap(page, '#collectOpen', touch); // لمس = دیدن سریع جایزه‌ها
  check(await page.evaluate((g0) => !document.querySelector('#collectOpen .collect-actions').hidden && window.__game.collect.state().keys.gold === g0 - 2, c0.gold), 'second chest skip-to-reveal');
  await tap(page, '#collectOpen [data-act="done"]', touch);
  check(await page.evaluate(() => !document.getElementById('collectOpen')), 'chest dialog closed');

  // ---------- آلبوم ----------
  await tap(page, '#treasureTabs [data-tab="album"]', touch);
  await hitTest(page, '#treasure .collect-slot', 'sticker slots');
  await hitTest(page, '#treasure .collect-pnav button:not([disabled]), #treasure .collect-pfoot button', 'album nav');
  await shot(page, `${name}-album`);
  await tap(page, '#treasure .collect-pnav [data-d="1"]', touch);
  check(await page.evaluate(() => document.querySelector('.collect-page').classList.contains('in-next') && document.querySelector('.collect-ph').textContent.includes('جهان‌ها')), 'page flip next');
  await page.waitForTimeout(550);
  await tap(page, '#treasure .collect-pchip[data-i="4"]', touch);
  await page.waitForTimeout(550);
  const ph = await page.evaluate(() => document.querySelector('.collect-ph').textContent);
  check(ph.includes('حرکت‌ها'), `jump to page by chip (${ph})`);
  await tap(page, '#treasure .collect-slot[data-id="mv_wall"]', touch);
  check(await page.evaluate(() => document.querySelector('#collectStk .collect-cap').textContent.includes('جاذبه')), 'owned sticker shows caption');
  await tap(page, '#collectStk [data-act="close"]', touch);
  await page.evaluate(() => { window.__game.collect.state().dust = 300; });
  await tap(page, '#treasure .collect-slot[data-id="mv_hang"]', touch);
  await hitTest(page, '#collectStk button', 'sticker card');
  await shot(page, `${name}-sticker`);
  await tap(page, '#collectStk [data-act="craft"]', touch);
  check(await page.evaluate(() => window.__game.collect.state().stickers.mv_hang === 1 && window.__game.collect.state().dust === 260), 'crafted with dust');
  await page.evaluate(() => { const e = document.getElementById('collectStk'); if (e) e.remove(); });
  // صفحهٔ کامل ← جایزه و لقب
  await page.evaluate(() => { const g = window.__game, c = g.collect.state(); for (const id of ['rv_arsham', 'rv_nika', 'rv_bardia', 'rv_kian', 'rv_taraneh', 'rv_melika', 'rv_win', 'rv_duel']) c.stickers[id] = c.stickers[id] || 1; g.collect.open('album'); });
  await tap(page, '#treasure .collect-pchip[data-i="0"]', touch);
  await page.waitForTimeout(550); // ورق خوردن صفحه (۰٫۴۵ ثانیه) تا دکمه سر جایش بنشیند
  const coinsB = await page.evaluate(() => window.__game.save.data.coins);
  await tap(page, '#treasure [data-act="claim"][data-page="rivals"]', touch);
  const pg = await page.evaluate((cb) => ({ ok: window.__game.save.data.coins > cb && window.__game.collect.state().pages.includes('rivals') && window.__game.collect.state().titles.includes('friends'), screen: window.__game.ui.screen, ov: [...document.querySelectorAll('#ui > .overlay:not([hidden])')].map((e) => e.id || e.className) }), coinsB);
  check(pg.ok, `page reward + page title ${JSON.stringify(pg)}`);

  // ---------- تورنمنت ----------
  await tap(page, '#treasureTabs [data-tab="tour"]', touch);
  await page.waitForFunction(() => document.querySelectorAll('#collectLg .r').length === 21, null, { timeout: 60000 });
  await hitTest(page, '#treasure .shop-body button', 'tournament tab');
  await shot(page, `${name}-tour`);
  await tap(page, '#treasure [data-act="tour"]', touch);
  check(await page.evaluate(() => window.__game.kind === 'tournament' && document.getElementById('hudLevel').textContent.includes('تورنمنت')), 'tournament race started');
  await toPlay(page);
  check(await page.evaluate(() => window.__game.collect.state().tour.runs === 1 && window.__toasts.some((t) => t.includes('تلاش رسمی'))), 'official run counted');
  const tr = await page.evaluate(() => {
    const g = window.__game;
    g.raceTime = Math.max(20, g.collect.state().tour.dev * 1.25);
    g.finishRace();
    let k = 0;
    while (g.state !== 'results' && k++ < 600) g.frame();
    return { lines: [...document.querySelectorAll('#resLines .res-line')].map((e) => e.textContent), best: g.collect.state().tour.best, btn: [...document.querySelectorAll('#resExtra button')].map((b) => b.textContent) };
  });
  check(tr.best > 0 && tr.lines.some((l) => l.includes('تلاش رسمی ۱ از ۳')) && tr.lines.some((l) => l.includes('رتبهٔ فعلی')), `tournament result lines ${JSON.stringify(tr.lines)}`);
  check(tr.btn.some((b) => b.includes('جدول لیگ')), 'league table button');
  await shot(page, `${name}-tour-results`);
  await page.evaluate(() => { const b = [...document.querySelectorAll('#resExtra button')].find((x) => x.textContent.includes('جدول لیگ')); if (b) b.id = 'collectLgBtn'; });
  await tap(page, '#collectLgBtn', touch);
  await page.waitForFunction(() => document.querySelector('#collectLg .r.me .tm') && !document.querySelector('#collectLg .r.me .tm').textContent.includes('هنوز'), null, { timeout: 60000 });
  check(await page.evaluate(() => window.__game.ui.screen === 'treasure' && document.querySelectorAll('#collectLg .r').length === 21), 'league table shows my time');
  // تغییر هفته: نتیجهٔ هفتهٔ قبل با زمان‌های پایانی، کلید جایزه و کارت نتیجه
  const wk = await page.evaluate(() => {
    const g = window.__game, t = g.collect.state().tour, k0 = { ...g.collect.state().keys };
    t.week = '2026-W01'; t.idx = 2922; t.best = t.dev * 1.3;
    g.collect.open('tour');
    const k1 = g.collect.state().keys;
    return { gained: Object.keys(k1).reduce((s, x) => s + k1[x] - k0[x], 0), card: !!document.querySelector('.collect-last'), hist: t.hist.length, week: t.week };
  });
  check(wk.gained >= 1 && wk.card && wk.hist === 1 && wk.week !== '2026-W01', `week rollover settled ${JSON.stringify(wk)}`);
  await shot(page, `${name}-tour-week`);
  await tap(page, '#treasure .close', touch);
  await hitTest(page, '#menu button', 'menu after');
  check(!errs.length, `no page errors ${JSON.stringify(errs.slice(0, 5))}`);
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const only = process.env.COLLECT_ONLY;
  const runs = [['Pixel7', { ...devices['Pixel 7'] }], ['Pixel7-landscape', { ...devices['Pixel 7 landscape'] }], ['desktop', { viewport: { width: 1280, height: 800 } }]];
  for (const [n, o] of runs) if (!only || only === n) await run(browser, n, o);
  await browser.close();
  console.log(failed ? `✗ ${failed} checks failed` : '✓ collect flow passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
