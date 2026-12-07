// آزمون مرورگری «⏱️ تایم تریل» و «📱 چالش‌های ترند» (Pixel 7 عمودی و افقی + دسکتاپ):
// باز کردن هر دو صفحه با کلیک از «🏁 حالت‌ها»، یک تایم تریل با فریم‌های گام‌به‌گام تا خط پایان، رکورد و مدال،
// کد روح دوست (خروجی و ورود با کلیک) و ردیف «دوست: …»، مسابقه با روح دوست، چهار چالش (برد و باخت)،
// کارت اشتراک ۹:۱۶، «🎬 بازپخش»، لمس‌پذیری دکمه‌ها، نبود خطای صفحه و پوشش ترجمهٔ انگلیسی متن‌ها.
// اجرا: node tests/trials-flow.cjs [پوشهٔ ساخت، پیش‌فرض dist]   (SHOT_DIR=پوشهٔ عکس‌ها، DEVICE=فقط یک دستگاه)
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');
const { chromium, devices } = require('playwright');

const DIR = path.resolve(process.argv[2] || path.join(__dirname, '../dist'));
const PORT = 4243;
const URL = `http://127.0.0.1:${PORT}/index.html`;
const SHOTS = process.env.SHOT_DIR || path.join(DIR, 'trials-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const OTHER_OVERLAYS = '.overlay:not(#pause):not(#results):not(#modal):not(#codeBox):not(.tcard-ov)';

async function checkButtons(page, sel, label, ok) {
  const r = await page.evaluate(([sel, other]) => {
    document.querySelectorAll(other).forEach((o) => { o.hidden = true; });
    const els = [...document.querySelectorAll(sel)].filter((e) => e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden');
    const bad = [], over = [];
    const boxes = els.map((e) => [e, e.getBoundingClientRect()]);
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i][1], b = boxes[j][1];
      if (boxes[i][0].contains(boxes[j][0]) || boxes[j][0].contains(boxes[i][0])) continue;
      if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) over.push(`${boxes[i][0].textContent.trim().slice(0, 12)} / ${boxes[j][0].textContent.trim().slice(0, 12)}`);
    }
    let wide = 0;
    for (const e of els) {
      e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const b = e.getBoundingClientRect();
      if (b.left < -1 || b.right > innerWidth + 1) wide++;
      const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
      const inView = b.right > 0 && b.bottom > 0 && b.left < innerWidth && b.top < innerHeight;
      if (!inView || !hit || !(hit === e || e.contains(hit))) bad.push((e.id || e.textContent.trim().slice(0, 14)) + '→' + (hit ? hit.id || hit.className : 'none'));
    }
    return { n: els.length, bad, over, wide, hscroll: document.documentElement.scrollWidth > innerWidth + 1 };
  }, [sel, OTHER_OVERLAYS]);
  ok(r.n > 0 && !r.bad.length && !r.over.length && !r.wide, `buttons[${label}] n=${r.n} tappable at centre, no overlap, inside the screen${r.bad.length ? ' unclickable=' + JSON.stringify(r.bad.slice(0, 6)) : ''}${r.over.length ? ' overlap=' + JSON.stringify(r.over.slice(0, 6)) : ''}${r.wide ? ` offscreen=${r.wide}` : ''}`);
}

async function runDevice(browser, name, opts, tr) {
  const ctx = await browser.newContext({ ...opts, acceptDownloads: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join(' ')));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  let fails = 0;
  const ok = (cond, msg) => { if (!cond) fails++; console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${msg}`); };
  const touch = !!opts.hasTouch;
  const slug = name.replace(/\s+/g, '-').toLowerCase();
  const shot = async (n) => {
    await page.evaluate(() => { const g = window.__game; delete g.render; g.render(0); });
    await page.screenshot({ path: path.join(SHOTS, `${slug}-${n}.png`) });
  };
  const press = async (loc) => { await page.evaluate((o) => document.querySelectorAll(o).forEach((x) => { x.hidden = true; }), OTHER_OVERLAYS); const l = loc.first(); if (touch) await l.tap(); else await l.click(); };
  const sim = (fn, arg) => page.evaluate(fn, arg);
  // کلیک‌ها ممکن است ناهمگام مسابقه را شروع کنند (مثلاً باز کردن روح فشرده)
  const toPlay = async () => {
    await page.waitForFunction(() => ['intro', 'countdown', 'play'].includes(window.__game.state), null, { timeout: 20000 }).catch(() => {});
    return toPlaySync();
  };
  const toPlaySync = () => sim(() => {
    const g = window.__game;
    g.render = () => {};
    let k = 0;
    if (g.rig.fly) g.rig.fly.t = g.rig.fly.T;
    k = 0;
    while (g.state !== 'play' && k++ < 900) g.frame();
    for (let i = 0; i < 30; i++) g.frame();
    return g.state;
  });
  // دونده را روی سکوی پایان بگذار تا خود بازی پایان را تشخیص دهد (زمان مسابقه از پیش تنظیم می‌شود)
  const finishAt = (t) => sim((t) => {
    const g = window.__game, L = g.L, f = L.platforms[L.finish.plat];
    g.raceTime = t;
    g.player.pos.set(f.x, f.top + 0.3, f.z);
    g.player.vel.set(0, -2, 0);
    let k = 0;
    while (!g.finished && k++ < 90) g.frame();
    const viaPad = g.finished;
    if (!g.finished) g.finishRace();
    k = 0;
    while (g.state !== 'results' && k++ < 300) g.frame();
    return { viaPad, state: g.state, time: g.raceTime };
  }, t);
  const toResults = (maxF = 1200) => sim((maxF) => { const g = window.__game; let k = 0; while (g.state !== 'results' && k++ < maxF) g.frame(); return g.state; }, maxF);
  const res = () => sim(() => ({
    title: document.getElementById('resTitle').textContent,
    level: document.getElementById('resLevel').textContent,
    lines: [...document.querySelectorAll('#resLines .res-line')].map((e) => e.textContent),
    medal: document.getElementById('resMedal').textContent,
    detail: document.getElementById('resCoinsDetail').textContent,
    extra: [...document.querySelectorAll('#resExtra button')].map((e) => e.textContent),
    next: !document.getElementById('rNext').hidden,
  }));
  const texts = async (sel) => sim((sel) => {
    const out = [], root = document.querySelector(sel);
    if (!root) return out;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) { const s = n.data.replace(/\s+/g, ' ').trim(); if (/[ء-ي]/.test(s) && n.parentElement.offsetParent !== null) out.push(s); }
    for (const e of root.querySelectorAll('[placeholder],[aria-label]')) for (const a of ['placeholder', 'aria-label']) if (e.getAttribute(a) && /[ء-ي]/.test(e.getAttribute(a))) out.push(e.getAttribute(a));
    return out;
  }, sel);
  const faTexts = new Set();
  // خط‌های فصل و مربی مال ماژول‌های دیگرند
  const collect = async (sel) => { for (const s of await texts(sel)) if (!/^(🎟️|🧑‍🏫)/.test(s)) faTexts.add(s); };

  console.log(`\n== ${name}`);
  await page.goto(URL);
  await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 180000 });
  await sim(() => {
    const g = window.__game;
    g.renderer.setAnimationLoop(null);
    g.clock.getDelta = () => 1 / 60;
    g.save.s.quality = 'low';
    g.applyQuality();
    g.frame();
    const o = document.getElementById('progLogin');
    if (o) o.remove();
    const idle = () => ({ x: 0, z: 0, mag: 0, jump: false, jumpHeld: false, slide: false, slideHeld: false, trick: false, grapple: false, focusHeld: false, camDX: 0, camDY: 0, zoom: 0 });
    g.input.keys.clear();
    g.input.jumpQueued = false;
    window.__idle = idle;
  });

  // ---------- ۱. صفحهٔ حالت‌ها ← تایم تریل ----------
  await press(page.locator('#btnModes'));
  await page.waitForTimeout(200);
  const cards = await sim(() => [...document.querySelectorAll('#modes .modes-card h3')].map((e) => e.textContent.trim()));
  ok(cards[0].includes('تایم تریل') && cards[1].includes('چالش‌های ترند'), `hub cards first: ${cards.slice(0, 3).join(' / ')}`);
  await shot('01-hub');
  await press(page.locator('#modes .modes-card', { hasText: 'تایم تریل' }).locator('button'));
  await page.waitForTimeout(200);
  const list = await sim(() => ({ screen: window.__game.ui.screen, cards: document.querySelectorAll('#trials .tt-card').length, locked: document.querySelectorAll('#trials .tt-card.lock').length }));
  ok(list.screen === 'trials' && list.cards >= 24 && list.locked > 0, `trials list: ${list.cards} courses, ${list.locked} locked`);
  await shot('02-trials-list');
  await checkButtons(page, '#trials .tt-card, #trials .btn', 'trials list', ok);
  await collect('#trials');
  // رده‌ی قفل: پیام و ماندن در فهرست
  await press(page.locator('#trials .tt-card.lock').first());
  ok(await sim(() => document.querySelector('#trials .tt-card') !== null && window.__game.trials.view === 'list'), 'locked course stays in the list');
  await press(page.locator('#trials .tt-card[data-id=first]'));
  await page.waitForTimeout(150);
  const det = await sim(() => ({ view: window.__game.trials.view, medals: [...document.querySelectorAll('#trials .tt-medals div')].map((e) => e.textContent) }));
  ok(det.view === 'detail' && det.medals.length === 4 && det.medals[3].includes('؟؟؟'), `course detail: ${det.medals.join(' | ')}`);
  await shot('03-trial-detail');
  await checkButtons(page, '#trials .btn', 'trial detail', ok);
  await collect('#trials');

  // ---------- ۲. اجرای تایم تریل تا خط پایان: طلا ----------
  // قدرت‌های جادهٔ ستاره باز باشند تا خاموش شدنشان در کیت استاندارد آزموده شود
  const coins0 = await sim(() => { const g = window.__game; g.save.data.powers = { claimed: ['r2', 'r5', 'r8'] }; g.applyUpgrades(); return g.save.data.coins; });
  ok(await sim(() => !!window.__game.player.powers), 'star-road powers are on outside the trials (test setup)');
  await press(page.locator('#trials .btn', { hasText: '▶️ شروع' }));
  ok((await toPlay()) === 'play', 'trial race reaches play');
  const run1 = await sim(() => {
    const g = window.__game, T = g.trials.cur;
    for (let i = 0; i < 120; i++) g.frame();
    const hud = document.querySelector('.trials-hud');
    return { kind: g.kind, bots: g.bots.active.length, dj: g.player.canDouble, focus: g.player.hasFocus, speed: g.player.baseSpeed, powers: g.player.powers, hud: hud && !hud.hidden ? hud.textContent : '', times: T && T.times, moved: g.raceTime };
  });
  ok(run1.kind === 'timetrial' && run1.bots === 0 && run1.dj && !run1.focus && Math.abs(run1.speed - 7.4) < 1e-6 && run1.powers === null, `standard kit, no rivals, no star-road powers (kind=${run1.kind} bots=${run1.bots} dj=${run1.dj} focus=${run1.focus} speed=${run1.speed} powers=${run1.powers})`);
  ok(/طلا|سازنده/.test(run1.hud), `trial HUD shows the medal target: "${run1.hud}"`);
  const hudBox = await page.evaluate(() => {
    const r = (sel) => { const e = document.querySelector(sel); if (!e || e.hidden || e.offsetParent === null) return null; const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; };
    return { hud: r('.trials-hud'), others: ['#hudTime', '#hudLevel', '#hudRank', '#btnPause', '#btnChat', '#hudCoins', '#raceBar', '#flowBar', '#medalTarget', '#puList'].map((s) => [s, r(s)]).filter((x) => x[1]) };
  });
  const hit = hudBox.hud ? hudBox.others.filter(([, b]) => b[0] < hudBox.hud[2] && hudBox.hud[0] < b[2] && b[1] < hudBox.hud[3] && hudBox.hud[1] < b[3]).map((x) => x[0]) : ['no hud'];
  ok(!hit.length, `trial HUD pill clear of the race HUD (${hit.join(', ') || 'no overlap'})`);
  await shot('03b-trial-hud');
  const f1 = await finishAt(run1.times[2] - 0.4);
  ok(f1.state === 'results' && f1.viaPad, `finished on the finish pad (state=${f1.state} viaPad=${f1.viaPad})`);
  let r = await res();
  ok(r.title.includes('طلا') && r.medal.includes('طلا') && !r.next, `trial result: "${r.title}" medal="${r.medal.slice(0, 40)}"`);
  ok(r.lines.some((l) => l.includes('اولین رکورد')) && r.lines.some((l) => l.includes('پاداش مدال تازه')), `trial lines: ${r.lines.join(' | ')}`);
  ok(r.detail.includes('۸۰'), `one-time medal reward 15+25+40=80: "${r.detail}"`);
  ok(r.extra.some((x) => x.includes('بازپخش')) && r.extra.some((x) => x.includes('کد روح برای دوست')) && r.extra.some((x) => x.includes('▶️')), `result buttons: ${r.extra.join(' / ')}`);
  const st1 = await sim(() => { const g = window.__game; return { pb: g.save.data.trials.pb.first, coins: g.save.data.coins, st: g.save.data.stats2.timetrialWins, g2: g.save.data.stats2.trialGolds }; });
  ok(st1.pb && st1.pb.m === 2 && Math.abs(st1.pb.t - (run1.times[2] - 0.4)) < 0.2 && st1.st === 1 && st1.g2 === 1, `PB saved ${JSON.stringify(st1.pb)} stats=${st1.st}/${st1.g2}`);
  ok(st1.coins - coins0 >= 80, `coins +${st1.coins - coins0} (medal reward plus any achievement)`);
  // زمان صفحهٔ نتیجه همان زمان رسیدن به خط پایان است (نه ۱٫۴ ثانیه بعد)
  const shown = await page.evaluate(() => document.getElementById('resTime').textContent);
  const sec = ((m) => (m ? +m[1] * 60 + +m[2] : NaN))(shown.replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace('٫', '.').match(/(\d+):(\d+(?:\.\d+)?)/));
  ok(Math.abs(sec - st1.pb.t) < 0.02, `results time matches the finish time: ${shown} vs ${st1.pb.t.toFixed(3)}`);
  await shot('04-trial-results');
  await checkButtons(page, '#results .btn', 'trial results', ok);
  await collect('#results');
  // دوباره با همان زمان: بدون پاداش تکراری
  await press(page.locator('#rRetry'));
  await toPlay();
  await finishAt(run1.times[2] - 0.2);
  r = await res();
  ok(r.detail.includes('فقط یک بار') && !r.lines.some((l) => l.includes('پاداش مدال تازه')), `repeat medal pays nothing: "${r.detail}"`);

  // ---------- ۳. رکورد و مدال در فهرست و جدول ----------
  await press(page.locator('#resExtra button', { hasText: 'جدول این مسیر' }));
  await page.waitForTimeout(150);
  const board = await sim(() => ({ view: window.__game.trials.view, me: [...document.querySelectorAll('#trials .tt-board .r.me')].map((e) => e.textContent), note: document.querySelector('#trials .tt-head + .note').textContent }));
  ok(board.view === 'detail' && board.me.length === 1 && board.note.includes('طلا'), `board shows my PB: ${board.me[0]} · ${board.note}`);
  // جدول همه: در مرورگر بدون Claude پیام نسخهٔ Claude
  await press(page.locator('#trials .tt-tabs .btn', { hasText: 'جدول همه' }));
  await page.waitForFunction(() => !document.querySelector('#trials .tt-board').textContent.includes('در حال خواندن'), null, { timeout: 20000 });
  ok(await sim(() => document.querySelector('#trials .tt-board').textContent.includes('Claude')), 'shared board explains it needs the Claude version');
  await collect('#trials');
  await press(page.locator('#trials .tt-tabs .btn', { hasText: 'تو و دوستان' }));

  // ---------- ۴. کد روح دوست: خروجی با نام دیگر، ورود با کلیک، ردیف «دوست: …» ----------
  const code = await sim(async () => {
    const g = window.__game, c = g.trials.course('first');
    for (let i = 0; i < 60 && !g.trials.ownGhost(c); i++) await new Promise((r) => setTimeout(r, 100));
    const old = g.save.s.playerName;
    g.save.s.playerName = 'سارا';
    const s = await g.trials.friendCode('first');
    g.save.s.playerName = old;
    return s;
  });
  ok(typeof code === 'string' && /^OUJG[ZJ]:/.test(code), `friend code exported (${code ? code.length : 0} chars)`);
  await page.locator('#trials textarea.tt-in').fill(`بیا مسابقه! ${code}`);
  await press(page.locator('#trials .btn', { hasText: 'افزودن به جدول' }));
  await page.waitForFunction(() => document.querySelector('#trials .tt-board .r.fr'), null, { timeout: 20000 });
  const fr = await sim(() => [...document.querySelectorAll('#trials .tt-board .r.fr')].map((e) => e.textContent));
  ok(fr.length === 1 && fr[0].includes('دوست: سارا'), `friend row: ${fr[0]}`);
  await shot('05-friend-row');
  await checkButtons(page, '#trials .btn', 'board with friend', ok);
  await collect('#trials');
  // کد خراب و کد مسیر دیگر
  const badMsgs = await sim(async () => {
    const g = window.__game;
    const a = await g.trials.importCode('OUJGZ:abc');
    const b = await g.replay.importGhostCode('چیز بی‌ربط');
    return [a.ok, a.msg, b.ok];
  });
  ok(badMsgs[0] === false && badMsgs[1] && badMsgs[2] === false, `bad codes rejected: ${badMsgs[1]}`);
  // مسابقه با روح دوست و جلو زدن از او
  await press(page.locator('#trials .tt-board .r.fr button'));
  await toPlay();
  const gh = await sim(() => { const g = window.__game; for (let i = 0; i < 30; i++) g.frame(); return g.replay.ghost ? g.replay.ghost.label : `none state=${g.state} kind=${g.kind} t=${g.raceTime.toFixed(1)}`; });
  ok(gh === '👻 سارا', `racing the friend's ghost: ${gh}`);
  await finishAt(run1.times[3] - 0.1);
  r = await res();
  const fst = await sim(() => window.__game.save.data.stats2.trialFriendWins);
  ok(r.title.includes('سازنده') && r.lines.some((l) => l.includes('از سارا جلو زدی')) && fst === 1, `beat the friend with an author medal: ${r.title} · ${r.lines.join(' | ')} · friendWins=${fst}`);
  ok(r.detail.includes('۶۰'), `author medal pays only its own 60: "${r.detail}"`);
  // کد روح دوست از صفحهٔ «روح‌ها» هم به تایم تریل می‌رسد
  const viaGhosts = await sim(async (code) => { const g = window.__game; g.toMenu(); const x = await g.replay.importGhostCode(code); return [x.ok, g.ui.screen, g.trials.friends('first').length]; }, code);
  ok(viaGhosts[0] === true && viaGhosts[1] === 'trials' && viaGhosts[2] === 1, `ghost-screen import forwards T: codes ${JSON.stringify(viaGhosts)}`);

  // ---------- ۵. چالش‌های ترند ----------
  await sim(() => window.__game.toMenu());
  await press(page.locator('#btnModes'));
  await press(page.locator('#modes .modes-card', { hasText: 'چالش‌های ترند' }).locator('button'));
  await page.waitForTimeout(150);
  const tl = await sim(() => ({ screen: window.__game.ui.screen, n: document.querySelectorAll('#trend .tr-card').length, feat: document.querySelector('#trend .tr-feat button').dataset.id, want: window.__game.trials.trend.featured().id }));
  ok(tl.screen === 'trend' && tl.n === 20 && tl.feat === tl.want, `trend list: ${tl.n} challenges, today's = ${tl.feat}`);
  await shot('06-trend-list');
  await checkButtons(page, '#trend .btn', 'trend list', ok);
  await collect('#trend');
  const coinsT0 = await sim(() => window.__game.save.data.coins);

  // برد: اسپیدران ۲۰ ثانیه
  await press(page.locator('#trend .tr-grid button[data-id=speedrun]'));
  await toPlay();
  const sp = await sim(() => { const g = window.__game; for (let i = 0; i < 60; i++) g.frame(); const h = document.querySelector('.trials-hud'); return h.hidden ? '' : h.textContent; });
  ok(sp.includes('⏰'), `speedrun HUD countdown: "${sp}"`);
  await finishAt(12);
  r = await res();
  const featBonus = tl.want === 'speedrun';
  ok(r.title.includes('انجام شد') && r.detail.includes(featBonus ? '۱۱۰' : '۵۰') && r.extra.some((x) => x.includes('کارت اشتراک')) && r.extra.some((x) => x.includes('بازپخش')), `speedrun win: ${r.title} · ${r.detail} · [${r.extra.join(' / ')}]`);
  await shot('07-trend-win');
  await checkButtons(page, '#results .btn', 'trend results', ok);
  await collect('#results');
  // کارت اشتراک ۹:۱۶
  await press(page.locator('#resExtra button', { hasText: 'کارت اشتراک' }));
  await page.waitForFunction(() => { const i = document.querySelector('.tcard-ov img'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 20000 });
  const card = await sim(() => {
    const img = document.querySelector('.tcard-ov img');
    const c = document.createElement('canvas');
    c.width = 54; c.height = 96;
    const x = c.getContext('2d');
    x.drawImage(img, 0, 0, 54, 96);
    // عکس صحنه وسط کارت خالی نیست (رنگ‌ها تنوع دارند)
    const d = x.getImageData(5, 20, 44, 40).data;
    const set = new Set();
    for (let i = 0; i < d.length; i += 4) set.add((d[i] >> 5) * 64 + (d[i + 1] >> 5) * 8 + (d[i + 2] >> 5));
    return { w: img.naturalWidth, h: img.naturalHeight, colors: set.size, btns: [...document.querySelectorAll('.tcard-ov .btn')].map((b) => b.textContent) };
  });
  ok(card.w === 1080 && card.h === 1920 && card.colors > 6, `share card 1080×1920 with a screenshot (${card.colors} colour bins)`);
  ok(['ذخیره', 'اشتراک', 'بازپخش', 'بستن'].every((k) => card.btns.some((b) => b.includes(k))), `card buttons: ${card.btns.join(' / ')}`);
  await shot('08-share-card');
  await checkButtons(page, '.tcard-ov .btn', 'share card', ok);
  await collect('.tcard-ov');
  const dl = page.waitForEvent('download', { timeout: 15000 }).catch(() => null);
  await press(page.locator('.tcard-ov .btn', { hasText: 'ذخیره' }));
  const d1 = await dl;
  ok(d1 && /\.png$/.test(d1.suggestedFilename()), `card saved as ${d1 && d1.suggestedFilename()}`);
  // «🎬 بازپخش» از کارت
  await press(page.locator('.tcard-ov .btn', { hasText: 'بازپخش' }));
  const rp = await sim(() => { const g = window.__game; const m = g.replay.mode; for (let i = 0; i < 20; i++) g.frame(); const card = !!document.querySelector('.tcard-ov'); g.onBack(); return [m, card, g.replay.mode]; });
  ok(rp[0] === 'replay' && !rp[1] && rp[2] === null, `replay opens from the card and closes ${JSON.stringify(rp)}`);

  // برد با هدف: پنج حرکت نمایشی با فرود عالی (رویدادهای واقعی بازیکن)
  await press(page.locator('#resExtra button', { hasText: 'چالش‌ها' }));
  await press(page.locator('#trend .tr-grid button[data-id=tricks5]'));
  await toPlay();
  const tk = await sim(() => {
    const g = window.__game, ev = g.player.events;
    ev.onTrickLand(true, 1, 1); ev.onTrickLand(true, 1, 1); ev.onTrickLand(false, 0, 0);
    for (let i = 0; i < 5; i++) { ev.onTrickLand(true, 1, 1); g.frame(); }
    for (let i = 0; i < 20; i++) g.frame();
    const r = g.trials.trend.r;
    return { ok: r.ok, best: r.best, hud: document.querySelector('.trials-hud').textContent };
  });
  ok(tk.ok && tk.best === 5 && tk.hud.includes('✅'), `tricks streak (bad landing resets): best=${tk.best} hud="${tk.hud}"`);
  await finishAt(30);
  r = await res();
  ok(r.title.includes('انجام شد') && r.lines.some((l) => l.includes('۵ از ۵')), `tricks5 win: ${r.title} · ${r.lines[0]}`);

  // باخت: یک جان (افتادن)
  await press(page.locator('#resExtra button', { hasText: 'چالش‌ها' }));
  await press(page.locator('#trend .tr-grid button[data-id=onelife]'));
  await toPlay();
  await sim(() => { const g = window.__game; g.respawnPlayer(true, 0.05); });
  await toResults();
  r = await res();
  ok(r.title.includes('افتادی') && r.detail.includes('۳'), `onelife fail: ${r.title} · ${r.detail}`);
  ok(r.extra.some((x) => x.includes('بازپخش')), 'replay offered after a fail too');
  await shot('09-trend-fail');

  // باخت طبیعی: گدازه بالا می‌آید و دوندهٔ ایستاده را می‌گیرد
  await press(page.locator('#resExtra button', { hasText: 'چالش‌ها' }));
  await press(page.locator('#trend .tr-grid button[data-id=lava]'));
  await toPlay();
  const lv = await sim(() => { const g = window.__game; for (let i = 0; i < 90; i++) g.frame(); return { lava: !!g.trials.trend.lava, hud: document.querySelector('.trials-hud').textContent }; });
  ok(lv.lava && lv.hud.includes('گدازه'), `lava rises: "${lv.hud}"`);
  ok((await toResults(60 * 40)) === 'results', 'standing still, the lava ends the run');
  r = await res();
  ok(r.title.includes('گدازه'), `lava fail: ${r.title}`);
  ok(await sim(() => !!window.__game.trials.trend.lava), 'lava stays visible on the results screen');

  // کنترل برعکس فقط در همان چالش
  await press(page.locator('#resExtra button', { hasText: 'چالش‌ها' }));
  ok(await sim(() => !window.__game.trials.trend.lava), 'lava mesh removed after leaving');
  await press(page.locator('#trend .tr-grid button[data-id=mirror]'));
  await toPlay();
  const mi = await sim(() => { const g = window.__game; const a = g.input.mirror; g.toMenu(); return [a, g.input.mirror, g.canvas.style.transform, document.querySelector('.trials-hud').hidden, g.player.baseSpeed]; });
  ok(mi[0] === true && mi[1] === false && mi[2] === '' && mi[3], `mirror only during the challenge ${JSON.stringify(mi)}`);
  const ups = await sim(() => { const g = window.__game; return { dj: g.player.canDouble, own: !!g.save.data.upgrades.doubleJump }; });
  ok(ups.dj === ups.own, 'upgrades restored after leaving');
  const stT = await sim(() => { const g = window.__game, s = g.save.data.stats2; return { w: s.trendWins, d: s.trendDistinct, coins: g.save.data.coins }; });
  ok(stT.w === 2 && stT.d === 2, `trend stats wins=${stT.w} distinct=${stT.d}`);
  ok(stT.coins - coinsT0 >= 50 + 50 + 3 + 3, `trend rewards +${stT.coins - coinsT0}`);

  // ---------- ۶. منو و ترجمه ----------
  await shot('10-menu-after');
  const missing = [...faTexts].filter((s) => /[ء-ي]/.test(tr.translate(s)));
  ok(!missing.length, `English: ${faTexts.size} Persian UI texts all translate${missing.length ? ' — missing: ' + JSON.stringify(missing.slice(0, 12)) : ''}`);
  ok(!errs.length, `no page errors${errs.length ? ': ' + errs.slice(0, 4).join(' | ') : ''}`);
  await ctx.close();
  return fails;
}

(async () => {
  const { Translator } = await import(pathToFileURL(path.join(__dirname, '../src/i18n.js')).href);
  const { BOT_PERSONAS } = await import(pathToFileURL(path.join(__dirname, '../src/chat-data.js')).href);
  const tr = new Translator(undefined, undefined, Object.fromEntries(BOT_PERSONAS.map((p) => [p.name, p.tag])));
  const server = spawn('python3', ['-m', 'http.server', String(PORT), '-d', DIR, '--bind', '127.0.0.1'], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 800));
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let fails = 0;
  try {
    const only = process.env.DEVICE;
    const targets = [['Pixel 7', { ...devices['Pixel 7'] }], ['Pixel 7 landscape', { ...devices['Pixel 7 landscape'] }], ['desktop', { viewport: { width: 1280, height: 800 } }]];
    for (const [n, o] of targets) if (!only || only === n) fails += await runDevice(browser, n, o, tr);
  } finally {
    await browser.close();
    server.kill();
  }
  console.log(`\nscreenshots: ${SHOTS}`);
  console.log(fails ? `\n✗ ${fails} trials flow checks FAILED` : '\n✓ trials flow passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
