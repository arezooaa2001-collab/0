// آزمون مرورگری حالت‌های ۵.۰ (Pixel 7 عمودی و افقی + دسکتاپ):
// «🧱 شهر ناپدیدشونده»، «🧟 فرار از زامبی‌ها» و «🎯 حالت تمرین»؛ هر سه با کلیک از «🏁 حالت‌ها» شروع می‌شوند.
// - شهر ناپدیدشونده: ریزش سکو سر مهلت، باخت با سه افتادن، «🧱 شهر تازه» با کلیک، برد و رکورد.
// - زامبی‌ها: گیر افتادن واقعی بازیکنِ ایستاده (دوربین برمی‌گردد، دست‌ها جلو می‌آیند، نتیجهٔ باخت)، گیر افتادن رقیب‌ها،
//   «🧟 فرار تازه» با کلیک، برد کنار بالگرد نجات.
// - تمرین: صفحهٔ انتخاب، تمرین یک حرکت، برگشت فوری بعد از افتادن، آهسته، «تکرار»، رسیدن به پایان = یک تکرار،
//   دکمه‌های منوی توقف، «پایان» و خلاصه، تمرین یک مرحله؛ هیچ چیز ذخیره‌شده‌ای (سکه، ستاره، آمار، رکورد…) عوض نمی‌شود.
// - لمس‌پذیری دکمه‌ها (وسط هر دکمه، بدون هم‌پوشانی)، نبود خطای صفحه و پوشش ترجمهٔ انگلیسی همهٔ متن‌های دیده‌شده.
// اجرا: node tests/modes2-flow.cjs [پوشهٔ ساخت، پیش‌فرض dist]   (SHOT_DIR=پوشهٔ عکس‌ها، DEVICE=فقط یک دستگاه)
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');
const { chromium, devices } = require('playwright');

const DIR = path.resolve(process.argv[2] || path.join(__dirname, '../dist'));
const PORT = 4242;
const URL = `http://127.0.0.1:${PORT}/index.html`;
const SHOTS = process.env.SHOT_DIR || path.join(DIR, 'modes2-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const OTHER_OVERLAYS = '.overlay:not(#pause):not(#results):not(#modal):not(.m2-sumov)';

async function checkButtons(page, sel, label, ok) {
  const r = await page.evaluate(([sel, other]) => {
    document.querySelectorAll(other).forEach((o) => { o.hidden = true; });
    const els = [...document.querySelectorAll(sel)].filter((e) => e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden');
    const bad = [], over = [];
    const boxes = els.map((e) => [e, e.getBoundingClientRect()]);
    const pinned = (e) => { const f = e.closest('.res-buttons'); return f && getComputedStyle(f).position === 'sticky' ? f : null; };
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i][1], b = boxes[j][1];
      if (boxes[i][0].contains(boxes[j][0]) || boxes[j][0].contains(boxes[i][0])) continue;
      // با سکوی قهرمانی، ردیف دکمه‌های نتیجه ته کارت می‌چسبد و بقیه عمداً زیرش اسکرول می‌شوند (لمس‌پذیری‌شان پایین‌تر بعد از اسکرول سنجیده می‌شود)
      if (pinned(boxes[i][0]) !== pinned(boxes[j][0])) continue;
      if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) over.push(`${boxes[i][0].textContent.trim().slice(0, 12)} / ${boxes[j][0].textContent.trim().slice(0, 12)}`);
    }
    let wide = 0;
    for (const e of els) {
      e.scrollIntoView({ block: 'center', inline: 'nearest' }); // (pinned results footer covers 'nearest')
      const b = e.getBoundingClientRect();
      if (b.left < -1 || b.right > innerWidth + 1) wide++;
      const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
      const inView = b.right > 0 && b.bottom > 0 && b.left < innerWidth && b.top < innerHeight;
      if (!inView || !hit || !(hit === e || e.contains(hit))) bad.push((e.id || e.textContent.trim().slice(0, 14)) + '→' + (hit ? hit.id || hit.className : 'none'));
    }
    return { n: els.length, bad, over, wide, hscroll: document.documentElement.scrollWidth > innerWidth + 1 };
  }, [sel, OTHER_OVERLAYS]);
  ok(r.n > 0 && !r.bad.length && !r.over.length && !r.wide && !r.hscroll, `buttons[${label}] n=${r.n} tappable at centre, no overlap, inside the screen${r.bad.length ? ' unclickable=' + JSON.stringify(r.bad.slice(0, 6)) : ''}${r.over.length ? ' overlap=' + JSON.stringify(r.over.slice(0, 6)) : ''}${r.wide ? ` offscreen=${r.wide}` : ''}${r.hscroll ? ' page-scrolls-sideways' : ''}`);
}

// تفاوت دو ذخیره (مسیرهای عوض‌شده)
function diffSave(a, b, pre = '', out = []) {
  if (a === b) return out;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) { out.push(`${pre}: ${JSON.stringify(a)} → ${JSON.stringify(b)}`.slice(0, 160)); return out; }
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diffSave(a[k], b[k], pre ? `${pre}.${k}` : k, out);
  return out;
}

async function runDevice(browser, name, opts) {
  const ctx = await browser.newContext({ ...opts });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join(' ')));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  let fails = 0;
  const ok = (cond, msg) => { if (!cond) fails++; console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${msg}`); };
  const touch = !!opts.hasTouch;
  const slug = name.replace(/\s+/g, '-').toLowerCase();
  const shot = async (n) => {
    await page.evaluate(() => { document.querySelectorAll('#progLogin').forEach((o) => o.remove()); const g = window.__game; delete g.render; g.render(0); g.render = () => {}; });
    await page.screenshot({ path: path.join(SHOTS, `${slug}-${n}.png`) });
  };
  const press = async (loc) => { await page.evaluate((o) => document.querySelectorAll(o).forEach((x) => { x.hidden = true; }), OTHER_OVERLAYS); const l = loc.first(); if (touch) await l.tap(); else await l.click(); };
  const sim = (fn, arg) => page.evaluate(fn, arg);
  const frames = (n) => sim((n) => { const g = window.__game; for (let i = 0; i < n; i++) g.frame(); }, n);
  const toPlay = async () => {
    await page.waitForFunction(() => ['intro', 'countdown', 'play'].includes(window.__game.state), null, { timeout: 30000 }).catch(() => {});
    return sim(() => {
      const g = window.__game;
      g.render = () => {};
      if (g.rig.fly) g.rig.fly.t = g.rig.fly.T;
      let k = 0;
      while (g.state !== 'play' && k++ < 900) g.frame();
      for (let i = 0; i < 20; i++) g.frame();
      return g.state;
    });
  };
  const toResults = (maxF = 900) => sim((maxF) => { const g = window.__game; let k = 0; while (g.state !== 'results' && k++ < maxF) g.frame(); for (let i = 0; i < 40; i++) g.frame(); return g.state; }, maxF);
  // دونده روی سکوی پایان؛ خود بازی پایان را تشخیص می‌دهد
  const onFinish = (t) => sim((t) => {
    const g = window.__game, L = g.L, f = L.platforms[L.finish.plat];
    if (t) g.raceTime = t;
    g.player.pos.set(f.x, f.top + 0.3, f.z);
    g.player.vel.set(0, -2, 0);
    g.player.grounded = false;
    g.player.groundCol = null; // (as after a real jump; a stale conveyor collider would confuse the physics step)
  }, t);
  // دونده کمی بالای یک سکو (فرود واقعی، تا setGround صدا زده شود)
  const dropOn = (id, lx = 0, lz = 0) => sim(([id, lx, lz]) => {
    const g = window.__game, p = g.L.platforms[id];
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    g.player.pos.set(p.x + lx * c + lz * s, p.top + 0.6, p.z - lx * s + lz * c);
    g.player.vel.set(0, 0, 0);
    g.player.grounded = false;
    g.player.groundCol = null;
    let k = 0;
    while (k++ < 60 && !(g.player.grounded && g.player.groundCol && g.player.groundCol.p && g.player.groundCol.p.id === id)) g.frame();
    return g.player.grounded && g.player.groundCol && g.player.groundCol.p ? g.player.groundCol.p.id : -1;
  }, [id, lx, lz]);
  const fallOff = () => sim(() => {
    const g = window.__game;
    let k = 0;
    while (g.respawning && k++ < 120) g.frame();
    const pl = g.player;
    pl.pos.y = -900;
    pl.vel.set(0, -30, 0);
    pl.grounded = false;
    pl.groundCol = null;
    k = 0;
    while (!g.respawning && k++ < 10) g.frame();
    const started = g.respawning;
    k = 0;
    while (g.respawning && k++ < 120) g.frame();
    for (let i = 0; i < 10; i++) g.frame();
    return started;
  });
  const res = () => sim(() => ({
    title: document.getElementById('resTitle').textContent,
    level: document.getElementById('resLevel').textContent,
    lines: [...document.querySelectorAll('#resLines .res-line')].map((e) => e.textContent),
    extra: [...document.querySelectorAll('#resExtra button')].map((e) => e.textContent),
    next: !document.getElementById('rNext').hidden,
    coins: document.getElementById('resCoins').textContent,
    medal: document.getElementById('resMedal').textContent.trim(),
  }));
  const texts = async (sel) => sim((sel) => {
    const out = [];
    for (const root of document.querySelectorAll(sel)) {
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) { const s = n.data.replace(/\s+/g, ' ').trim(); if (/[ء-ي]/.test(s) && n.parentElement.offsetParent !== null) out.push(s); }
      for (const e of root.querySelectorAll('[aria-label]')) if (/[ء-ي]/.test(e.getAttribute('aria-label'))) out.push(e.getAttribute('aria-label'));
    }
    return out;
  }, sel);
  const faTexts = new Set();
  // خط‌های فصل، مربی و دستاورد مال ماژول‌های دیگرند
  const collect = async (sel) => { for (const s of await texts(sel)) if (!/^(🎟️|🧑‍🏫)/.test(s)) faTexts.add(s); };
  const cardBtn = async (id) => {
    const idx = await sim((id) => window.__game.modes.order.indexOf(id), id);
    return page.locator('#modes .modes-card').nth(idx).locator('button');
  };
  const toHub = async () => {
    await press(page.locator('#btnModes'));
    await page.waitForTimeout(150);
  };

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
    g.input.read = idle;
    // ذخیرهٔ معمولی (بدون سکهٔ بی‌نهایت): ۲۱ ستاره، مرحلهٔ ۲۴
    const d = g.save.data;
    d.infiniteCoins = false;
    d.coins = 4321;
    for (let i = 1; i <= 7; i++) d.medals[`forward:${i}`] = { medal: 2, stars: [true, true, true], best: 30 };
    d.level = Math.max(d.level || 1, 24);
    d.modeMax.forward = Math.max(d.modeMax.forward || 1, 24);
    g.save.save();
  });

  // ---------- ۱. صفحهٔ حالت‌ها ----------
  await toHub();
  const hub = await sim(() => {
    const g = window.__game, M = g.modes;
    const cards = [...document.querySelectorAll('#modes .modes-card')];
    const of = (id) => cards[M.order.indexOf(id)];
    return ['vanish', 'zombie', 'practice'].map((id) => ({ id, name: of(id) && of(id).querySelector('h3').textContent, locked: of(id) && of(id).classList.contains('locked'), meta: of(id) && of(id).querySelector('.meta').textContent, btn: of(id) && of(id).querySelector('button').textContent, stars: M.defs[id].unlockStars }));
  });
  ok(hub.every((c) => c.name && !c.locked), `hub cards: ${hub.map((c) => `${c.name} [${c.stars}⭐] "${c.meta}" «${c.btn}»`).join(' | ')}`);
  ok(hub[0].stars === 15 && hub[1].stars === 18 && hub[2].stars === 0, 'unlock stars: vanishing city 15, zombies 18, practice free');
  await sim(() => { const g = window.__game; const c = document.querySelectorAll('#modes .modes-card')[g.modes.order.indexOf('vanish')]; c.scrollIntoView({ block: 'center' }); });
  await shot('01-hub');
  await collect('#modes');
  await checkButtons(page, '#modes .modes-card button', 'hub cards', ok);

  // ---------- ۲. شهر ناپدیدشونده ----------
  const st0 = await sim(() => ({ ...(window.__game.save.data.stats2 || {}) }));
  await press(await cardBtn('vanish'));
  ok((await toPlay()) === 'play', 'vanishing city starts from its hub card');
  const v1 = await sim(() => {
    const g = window.__game, L = g.L, M = g.modes.cur;
    const vp = L.platforms.filter((p) => p.vanish && p.kind !== 'finish');
    return { id: M && M.id, ok: L.vanish && L.vanish.ok, delay: L.vanish && L.vanish.delay, nVanish: vp.length, nStable: L.platforms.filter((p) => p.stable).length, bots: g.bots.active.length, hud: document.querySelector('.modes-hud').textContent, rank: getComputedStyle(document.querySelector('.hud-rank')).display, first: vp[0] && vp[0].id, grace: vp[0] && vp[0].vanishGrace };
  });
  ok(v1.id === 'vanish' && v1.ok && v1.nVanish > 5 && v1.nStable > 0 && v1.bots === 0 && /❤️❤️❤️/.test(v1.hud) && v1.rank === 'none', `vanishing city course: ${v1.nVanish} vanishing + ${v1.nStable} stable platforms, base delay ${v1.delay && v1.delay.toFixed(2)} s, no rivals, HUD "${v1.hud}"`);
  ok((await dropOn(v1.first)) === v1.first, 'landed on a vanishing platform');
  const arm = await sim((id) => {
    const g = window.__game, M = g.modes.cur, d = M.byId.get(id);
    const s0 = d.state;
    let k = 0;
    while (d.state !== 'shaking' && d.state !== 'falling' && k++ < 300) g.frame();
    const tShake = k / 60;
    return { s0, tShake, state: d.state };
  }, v1.first);
  ok(arm.s0 === 'armed' && arm.state === 'shaking' && Math.abs(arm.tShake + 0.55 - v1.grace) < 0.2, `platform armed on landing, starts shaking after ${arm.tShake.toFixed(2)} s and falls at ≈${(arm.tShake + 0.55).toFixed(2)} s (grace ${v1.grace.toFixed(2)} s)`);
  await frames(20);
  await shot('02-vanish-shake');
  await frames(40);
  const fell = await sim((id) => { const g = window.__game; return { st: g.modes.cur.byId.get(id).state, y: g.player.pos.y, top: g.L.platforms[id].top }; }, v1.first);
  ok(fell.st === 'falling', `the platform falls away (${fell.st})`);
  // باخت: سه بار افتادن
  const falls = [];
  for (let i = 0; i < 3; i++) { await fallOff(); falls.push(await sim(() => window.__game.modes.cur.lives)); }
  ok(falls.join() === '2,1,0', `three falls use up the lives (${falls.join(' → ')})`);
  ok((await toResults()) === 'results', 'out of lives → results');
  const rv1 = await res();
  const st1 = await sim(() => ({ ...(window.__game.save.data.stats2 || {}) }));
  ok(rv1.title === '💀 جان‌هایت تمام شد!' && rv1.extra.includes('🧱 شهر تازه') && !rv1.next && !rv1.medal && (st1.vanishWins || 0) === (st0.vanishWins || 0) && st1.vanishBest === st0.vanishBest, `lose: "${rv1.title}" | ${rv1.lines.join(' | ')} | buttons ${rv1.extra.slice(0, 2).join(', ')} | no medal, win or record`);
  await shot('03-vanish-lose');
  await collect('#results');
  await checkButtons(page, '#results button', 'vanish results', ok);
  const salt1 = await sim(() => window.__game.L.salt);
  await press(page.locator('#resExtra button', { hasText: 'شهر تازه' }));
  ok((await toPlay()) === 'play', '«🧱 شهر تازه» starts a new city');
  const salt2 = await sim(() => ({ salt: window.__game.L.salt, id: window.__game.modes.cur.id }));
  ok(salt2.id === 'vanish' && salt2.salt !== salt1, 'new city = new course');
  await onFinish(48.5);
  const fin1 = await toResults();
  const finDiag = fin1 === 'results' ? '' : ' ' + JSON.stringify(await sim(() => { const g = window.__game, f = g.L.platforms[g.L.finish.plat]; return { st: g.state, resp: !!g.respawning, lives: g.modes.cur && g.modes.cur.lives, pos: g.player.pos.toArray().map((v) => +v.toFixed(1)), fin: [f.x, f.top, f.z].map((v) => +v.toFixed(1)), gc: g.player.groundCol && g.player.groundCol.p ? g.player.groundCol.p.id : null, fp: g.L.finish.plat, salt: g.L.salt, overlay: !!g.overlay }; }));
  ok(fin1 === 'results', 'reaching the finish → results' + finDiag);
  const rv2 = await res();
  const st2 = await sim(() => ({ ...(window.__game.save.data.stats2 || {}) }));
  ok(/از شهر ناپدیدشونده گذشتی|رکورد تازهٔ شهر/.test(rv2.title) && st2.vanishWins === (st0.vanishWins || 0) + 1 && st2.vanishBest > 0 && st2.vanishBest <= 48.6, `win: "${rv2.title}" | ${rv2.lines.join(' | ')} | wins ${st2.vanishWins}, best ${st2.vanishBest}`);
  await shot('04-vanish-win');
  await collect('#results');
  await press(page.locator('#rMenu'));
  await toHub();
  const meta = await sim(() => document.querySelectorAll('#modes .modes-card')[window.__game.modes.order.indexOf('vanish')].querySelector('.meta').textContent);
  ok(/رکورد/.test(meta), `vanish card shows wins and record: "${meta}"`);
  await collect('#modes');

  // ---------- ۳. فرار از زامبی‌ها ----------
  await press(await cardBtn('zombie'));
  ok((await toPlay()) === 'play', 'zombie escape starts from its hub card');
  const z1 = await sim(() => {
    const g = window.__game, M = g.modes.cur;
    return { id: M.id, theme: g.L.theme && g.L.theme.id, n: M.horde && M.horde.mesh.count, craft: !!(M.craft && M.craft.grp.parent), bots: g.bots.active.length };
  });
  ok(z1.id === 'zombie' && /ruins|volcano/.test(z1.theme) && z1.n >= 8 && z1.craft && z1.bots > 0, `zombie course: theme ${z1.theme}, ${z1.n} creatures (instanced), rescue craft on the finish, ${z1.bots} rivals`);
  await sim(() => { const g = window.__game; for (let i = 0; i < 150; i++) g.frame(); g.rig.yaw += Math.PI; g.rig.manualT = 0; for (let i = 0; i < 12; i++) { g.rig.manualT = 0; g.frame(); } });
  await shot('05-zombie-horde');
  // بازیکنِ ایستاده گیر می‌افتد
  const caught = await sim(() => {
    const g = window.__game, M = g.modes.cur;
    let k = 0, warn = false, minHud = 1e9;
    while (!M.caught && k++ < 60 * 25) {
      g.frame();
      const hud = document.querySelector('.modes-hud');
      if (hud.classList.contains('warn')) warn = true;
      const m = hud.textContent.match(/[۰-۹]+/);
      if (m) minHud = Math.min(minHud, +m[0].replace(/[۰-۹]/g, (c) => c.charCodeAt(0) - 0x6f0));
    }
    for (let i = 0; i < 30; i++) g.frame();
    const cam = g.camera, handX = M.arms ? (0.17 * M.arms.scale.x) / 0.5 / (Math.tan((cam.fov * Math.PI) / 360) * cam.aspect) : 9;
    return { caught: M.caught, t: g.raceTime, warn, minHud, arms: !!(M.arms && M.arms.visible) && handX < 0.9, handX, fov: g.camera.fov, hidden: !g.player.char.root.visible, vig: +M.vig.style.opacity };
  });
  ok(caught.caught && caught.warn && caught.minHud <= 1 && caught.arms && caught.fov > 66 && caught.vig > 0.5, `standing still: caught after ${caught.t.toFixed(1)} s (distance meter warned, reached ${caught.minHud} m), camera turns (fov ${caught.fov.toFixed(0)}), arms reach in (hands at ${(caught.handX * 100).toFixed(0)}% of the half-width), red vignette ${caught.vig}`);
  await shot('06-zombie-caught');
  ok((await toResults()) === 'results', 'caught → results');
  const rz1 = await res();
  const st3 = await sim(() => ({ ...(window.__game.save.data.stats2 || {}) }));
  ok(rz1.title === '🧟 گرفتندت!' && rz1.extra.includes('🧟 فرار تازه') && !rz1.next && !rz1.medal && (st3.zombieWins || 0) === (st0.zombieWins || 0), `lose: "${rz1.title}" | ${rz1.lines.join(' | ')} | coins ${rz1.coins}, no medal or win`);
  await shot('07-zombie-lose');
  await collect('#results');
  await checkButtons(page, '#results button', 'zombie results', ok);
  await press(page.locator('#resExtra button', { hasText: 'فرار تازه' }));
  ok((await toPlay()) === 'play', '«🧟 فرار تازه» starts a new escape');
  const cam = await sim(() => { const g = window.__game, M = g.modes.cur; return { fov: g.camera.fov, arms: !!(M.arms && M.arms.visible), vis: g.player.char.root.visible, caught: M.caught }; });
  ok(!cam.arms && cam.vis && !cam.caught && cam.fov < 70, 'grab camera, arms and hidden runner are reset on the new run');
  // رقیب‌هایی که پشت گروه بمانند گیر می‌افتند
  await frames(180);
  const far = await sim(() => {
    const g = window.__game, L = g.L, M = g.modes.cur, P = M.path;
    let best = -1, bs = 0;
    const want = P.total * 0.6;
    // سکوی ثابت و بی‌مانع (نه متحرک، ریزان، چرخان یا با چکش/لیزر)
    const haz = new Set(L.hazards.map((h) => h.p));
    for (const [id, s] of P.platS) {
      const p = L.platforms[id], c = g.course.colliders[id];
      if (p.kind !== 'static' || haz.has(id) || !c || !c.solid || c.dynamic || c.local || Math.max((p.sx || 0) * (p.sz || 0), 3.14 * (p.r || 0) ** 2) < 4) continue;
      if (best < 0 || Math.abs(s - want) < Math.abs(bs - want)) { best = id; bs = s; }
    }
    return { id: best, kind: best >= 0 && L.platforms[best].kind };
  });
  const farOn = await dropOn(far.id);
  ok(farOn === far.id, `runner moved far ahead of the pack (platform ${far.id}, ${far.kind}${farOn !== far.id ? `, landed on ${farOn}` : ''})`);
  const bc = await sim(() => {
    const g = window.__game, M = g.modes.cur, P = M.path, H = M.chase;
    const act0 = g.bots.active.length;
    let mx = 0;
    for (const b of g.bots.active) mx = Math.max(mx, P.project(b.pos, P.sOfProgress(Math.max(0, b.progress - 1))));
    H.hold = 0;
    H.tau = H.tauAt(Math.max(0, mx + 4));
    H.s = H.sAt(H.tau);
    for (let i = 0; i < 30; i++) g.frame();
    return { act0, act1: g.bots.active.length, caught: M.botsCaught, me: M.caught, gap: M.gap };
  });
  ok(bc.caught > 0 && bc.act1 === bc.act0 - bc.caught && !bc.me, `rivals behind the horde get caught (${bc.caught} of ${bc.act0}), runner ${bc.gap.toFixed(0)} m ahead is safe`);
  await onFinish(61.2);
  ok((await toResults()) === 'results', 'reaching the rescue craft → results');
  const rz2 = await res();
  const z2 = await sim(() => { const g = window.__game, M = g.modes.cur; return { lift: M && M.craft ? M.craft.lift : 0, st: { ...(g.save.data.stats2 || {}) } }; });
  ok(rz2.title === '🚁 بالگرد نجات رسید — فرار کردی!' && z2.st.zombieWins === (st0.zombieWins || 0) + 1 && z2.st.zombieBest > 0 && z2.lift > 0.5 && rz2.lines.some((l) => /رقیب‌های گیرافتاده/.test(l)), `win: "${rz2.title}" | ${rz2.lines.join(' | ')} | wins ${z2.st.zombieWins}, craft lifts off`);
  await shot('08-zombie-win');
  await collect('#results');
  await press(page.locator('#rMenu'));

  // ---------- ۴. تمرین ----------
  // سپرِ همراه بازیکن (از جعبهٔ قدرتی مسابقهٔ قبل) در تمرین خرج نمی‌شود و بعد سر جایش است
  await sim(() => { window.__game.player.pu.shield = true; });
  const save0 = await sim(() => JSON.parse(JSON.stringify(window.__game.save.data)));
  await toHub();
  await press(await cardBtn('practice'));
  await page.waitForTimeout(150);
  const pk = await sim(() => ({ screen: window.__game.ui.screen, n: document.querySelectorAll('#m2practice .m2-drill').length, locked: [...document.querySelectorAll('#m2practice .m2-drill.locked')].map((b) => b.dataset.drill) }));
  ok(pk.screen === 'm2practice' && pk.n === 27, `practice picker: ${pk.n} drills, locked: ${pk.locked.join(', ') || 'none'}`);
  await shot('09-practice-picker');
  await collect('#m2practice');
  await checkButtons(page, '#m2practice button', 'practice picker', ok);
  // نوار مرحله: «+» سمتی است که بیشینه است (در راست‌به‌چپ نوار برعکس کشیده می‌شود)
  const rr = await sim(() => { const r = document.querySelector('#m2practice .m2-lv input'); r.scrollIntoView({ block: 'center' }); const b = r.getBoundingClientRect(), p = [...document.querySelectorAll('#m2practice .m2-lv .btn')].find((x) => x.textContent.trim() === '+').getBoundingClientRect(); return { x: b.left, y: b.top + b.height / 2, w: b.width, max: +r.max, plusLeft: p.right <= b.left + 1 }; });
  await page.mouse.click(rr.x + 4, rr.y);
  const vLeft = await sim(() => +document.querySelector('#m2practice .m2-lv input').value);
  ok((vLeft > rr.max / 2) === rr.plusLeft, `level slider: «+» sits at the high end (left end = level ${vLeft} of ${rr.max})`);
  if (pk.locked.includes('grapple')) {
    await press(page.locator('#m2practice .m2-drill[data-drill=grapple]'));
    ok((await sim(() => window.__game.state)) === 'menu', 'a locked drill only shows a hint');
  }
  await press(page.locator('#m2practice .modes-pick .btn').nth(2));
  await press(page.locator('#m2practice .m2-drill[data-drill=pillars]'));
  ok((await toPlay()) === 'play', 'pillars drill starts from the picker');
  const p1 = await sim(() => {
    const g = window.__game, L = g.L, M = g.modes.cur, $ = (s) => document.querySelector(s);
    const vis = (s) => { const e = $(s); return !!e && e.offsetParent !== null && getComputedStyle(e).display !== 'none'; };
    return { id: M.id, diff: M.diff, segs: [...new Set(L.segments)].join(), coins: L.coins.length, bots: g.bots.active.length, tools: vis('.m2-tools'), time: vis('#hudTime'), hudCoins: vis('.hud-coins'), label: $('.hud-level b') && $('.hud-level b').textContent, hint: $('#hint') && !$('#hint').hidden ? $('#hint').textContent : '', ts: g.extras.timeScale() };
  });
  ok(p1.id === 'practice' && p1.diff === 'hard' && p1.segs === 'pillars' && p1.coins === 0 && p1.bots === 0, `drill course: segments "${p1.segs}" (${p1.diff}), no coins, no rivals`);
  ok(p1.tools && !p1.time && !p1.hudCoins && /ستون/.test(p1.hint || '') , `no timer or coin HUD, toolbar shown, HUD "${p1.label}", drill hint "${(p1.hint || '').slice(0, 50)}…"`);
  await shot('10-practice-drill');
  await collect('#ui');
  await checkButtons(page, '.m2-tools .btn, .hud-top button, #touch .tbtn, #showMinimap', 'practice HUD + minimap', ok);
  // افتادن: برگشت فوری روی آخرین سکوی ایستاده
  const mid = await sim(() => { const g = window.__game, L = g.L, M = g.modes.cur; const e = L.route.find((r) => r.b && r.b.p !== L.start.plat && M.safe[r.b.p] && L.platforms[r.b.p].kind !== 'finish'); return e ? e.b.p : -1; });
  ok((await dropOn(mid)) === mid, `stood on platform ${mid}`);
  const lastP = await sim(() => window.__game.modes.cur.lastP);
  const fs1 = await fallOff();
  const rs = await sim((id) => {
    const g = window.__game, M = g.modes.cur, p = g.L.platforms[id], pl = g.player;
    return { falls: M.falls, state: g.state, d: Math.hypot(pl.pos.x - p.x, pl.pos.z - p.z), dy: pl.pos.y - p.top, r: Math.max(p.sx || 0, p.sz || 0, p.r || 0) };
  }, mid);
  ok(fs1 && lastP === mid && rs.falls === 1 && rs.state === 'play' && rs.d < rs.r + 1 && Math.abs(rs.dy) < 1.5, `fall → back on the same platform in a moment (falls ${rs.falls}, ${rs.d.toFixed(1)} m from centre)`);
  // آهسته
  await press(page.locator('#m2Slow'));
  const slow1 = await sim(() => ({ on: window.__game.modes.cur.slow, ts: window.__game.extras.timeScale(), cls: document.getElementById('m2Slow').classList.contains('on') }));
  await press(page.locator('#m2Slow'));
  const slow2 = await sim(() => ({ on: window.__game.modes.cur.slow, ts: window.__game.extras.timeScale() }));
  ok(slow1.on && slow1.cls && Math.abs(slow1.ts - p1.ts * 0.5) < 1e-6 && !slow2.on && Math.abs(slow2.ts - p1.ts) < 1e-6, `slow motion toggle: ×${slow1.ts} → ×${slow2.ts}`);
  // رسیدن به پایان = یک تکرار، بعد خودکار از اول
  await onFinish();
  await frames(30);
  const rep = await sim(() => { const g = window.__game, M = g.modes.cur; return { reps: M.reps, state: g.state, fin: g.finished, toast: [...document.querySelectorAll('#toasts > *')].map((e) => e.textContent).find((t) => /تکرار/.test(t)) || '' }; });
  await frames(80);
  const back = await sim(() => { const g = window.__game, L = g.L, s = L.platforms[L.start.plat], pl = g.player; return { d: Math.hypot(pl.pos.x - s.x, pl.pos.z - s.z), frozen: pl.frozen, state: g.state }; });
  ok(rep.reps === 1 && rep.state === 'play' && !rep.fin && /تکرار ۱/.test(rep.toast) && back.d < 12 && !back.frozen, `finish = rep 1 ("${rep.toast}"), then back to the start automatically, no results screen`);
  // «تکرار» با کلیک
  await dropOn(mid);
  await press(page.locator('#m2Loop'));
  const lp = await sim(() => { const g = window.__game, L = g.L, s = L.platforms[L.start.plat], pl = g.player; return Math.hypot(pl.pos.x - s.x, pl.pos.z - s.z); });
  ok(lp < 12, `«🔁 تکرار» puts the runner back on the start (${lp.toFixed(1)} m)`);
  // منوی توقف
  await sim(() => window.__game.pause());
  const pb = await sim(() => ['m2pLoop', 'm2pSlow', 'm2pEnd'].map((id) => { const e = document.getElementById(id); return !!e && !e.hidden && e.offsetParent !== null; }));
  ok(pb.every(Boolean), 'pause menu has «🔁 تکرار تمرین», «🐢 حرکت آهسته», «✖ پایان تمرین»');
  await collect('#pause');
  await checkButtons(page, '#pause button', 'pause', ok);
  await press(page.locator('#m2pSlow'));
  const ps = await sim(() => ({ state: window.__game.state, slow: window.__game.modes.cur.slow }));
  ok(ps.state === 'play' && ps.slow, 'pause → slow motion resumes the drill slowed');
  await shot('11-practice-slow');
  // پایان و خلاصه
  await press(page.locator('#m2End'));
  await frames(10);
  const sum = await sim(() => { const g = window.__game, ov = document.querySelector('.m2-sumov'); return { state: g.state, text: ov ? ov.textContent : '', ts: g.extras.timeScale(), results: !document.getElementById('results').hidden }; });
  ok(sum.state === 'results' && !sum.results && /تکرارهای کامل: ۱/.test(sum.text) && /افتادن: ۱/.test(sum.text), `«✖ پایان» → summary: ${sum.text.replace(/\s+/g, ' ').slice(0, 120)}`);
  await shot('12-practice-summary');
  await collect('.m2-sumov');
  await checkButtons(page, '.m2-sumov button', 'practice summary', ok);
  await press(page.locator('#m2SumOther'));
  await page.waitForTimeout(100);
  const pk2 = await sim(() => ({ screen: window.__game.ui.screen, state: window.__game.state, patched: Object.prototype.hasOwnProperty.call(window.__game, 'finishRace'), slow: window.__game.extras.timeScale() }));
  ok(pk2.screen === 'm2practice' && pk2.state === 'menu' && !pk2.patched && Math.abs(pk2.slow - p1.ts) < 1e-6, '«🎯 تمرین دیگر» → picker again; finish/respawn/save hooks and slow motion are restored');
  // تمرین یک مرحله
  await press(page.locator('#m2PracLevel'));
  ok((await toPlay()) === 'play', 'level practice starts');
  const p2 = await sim(() => { const g = window.__game, L = g.L, M = g.modes.cur; return { lv: L.level, n: M.lvN, coins: L.coins.length, bots: g.bots.active.length, label: document.querySelector('.hud-level b').textContent, pu: (L.powerups || []).length }; });
  ok(p2.lv === p2.n && p2.coins === 0 && p2.bots === 0 && p2.pu === 0, `level ${p2.lv} practice: no coins, power-ups or rivals ("${p2.label}")`);
  await collect('#ui');
  const lid = await sim(() => { const g = window.__game, L = g.L, M = g.modes.cur; const ids = L.route.map((r) => r.b && r.b.p).filter((p) => p !== undefined && p !== L.start.plat && M.safe[p] && L.platforms[p].kind !== 'finish'); return ids[Math.floor(ids.length / 2)]; });
  await dropOn(lid);
  await fallOff();
  const rs2 = await sim((id) => { const g = window.__game, p = g.L.platforms[id], pl = g.player; return { d: Math.hypot(pl.pos.x - p.x, pl.pos.z - p.z), state: g.state, lp: g.modes.cur.lastP }; }, lid);
  ok(rs2.lp === lid && rs2.d < 12 && rs2.state === 'play', `every platform is a checkpoint: fell from platform ${lid}, back on it`);
  await onFinish(20);
  await frames(100);
  await press(page.locator('#m2End'));
  await shot('13-level-summary');
  await press(page.locator('#m2SumMenu'));
  const save1 = await sim(() => JSON.parse(JSON.stringify(window.__game.save.data)));
  ok(await sim(() => window.__game.player.pu.shield === true), 'a carried shield is not used up by practice falls and is back afterwards');
  // تنظیمات (کیفیت، …) و برچسب زمان ذخیره مهم نیستند
  const diff = diffSave(save0, save1).filter((d) => !/^(settings|lastSave|savedAt|updated)/.test(d));
  ok(!diff.length && save1.coins === save0.coins, `practice changed nothing saved (coins ${save1.coins}, stars, XP, stats, records, missions)${diff.length ? ' — ' + diff.slice(0, 8).join(' | ') : ''}`);
  // بعد از تمرین، مسابقهٔ معمولی سالم است
  await sim(() => window.__game.startLevel(window.__game.save.data.level));
  await toPlay();
  const nr = await sim(() => { const g = window.__game; return { kind: g.kind, bots: g.bots.active.length, coins: g.L.coins.length, cls: document.body.className, own: ['finishRace', 'respawnPlayer'].filter((k) => Object.prototype.hasOwnProperty.call(g, k)) }; });
  ok(nr.bots > 0 && nr.coins > 0 && !/m2-practice|m2-solo/.test(nr.cls) && !nr.own.length, `normal race afterwards: ${nr.bots} rivals, ${nr.coins} coins, no leftovers`);
  await sim(() => window.__game.toMenu());

  // ---------- ۵. انگلیسی (فقط دسکتاپ): صفحهٔ تمرین و کارت‌ها ----------
  if (!touch) {
    await sim(() => window.__game.a11y.setLang('en'));
    await toHub();
    await press(await cardBtn('practice'));
    await page.waitForTimeout(150);
    const en = await sim(() => [...document.querySelectorAll('#m2practice *')].filter((e) => e.children.length === 0 && e.offsetParent !== null && /[ء-ي]/.test(e.textContent)).map((e) => e.textContent.trim()).slice(0, 8));
    ok(!en.length, `English: practice picker fully translated${en.length ? ' — left: ' + en.join(' | ') : ''}`);
    await shot('14-en-picker');
    await sim(() => window.__game.a11y.setLang('fa'));
  }
  ok(!errs.length, `no page errors${errs.length ? ': ' + errs.slice(0, 4).join(' | ') : ''}`);
  await ctx.close();
  return { fails, faTexts };
}

(async () => {
  const server = spawn('python3', ['-m', 'http.server', String(PORT), '-d', DIR, '--bind', '127.0.0.1'], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 700));
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const { Translator } = await import(pathToFileURL(path.join(__dirname, '../src/i18n.js')).href);
  const { BOT_PERSONAS } = await import(pathToFileURL(path.join(__dirname, '../src/chat-data.js')).href);
  const tr = new Translator(undefined, undefined, Object.fromEntries(BOT_PERSONAS.map((p) => [p.name, p.tag])));
  const DEVS = [
    ['Pixel 7 portrait', devices['Pixel 7']],
    ['Pixel 7 landscape', devices['Pixel 7 landscape']],
    ['desktop', { viewport: { width: 1280, height: 800 } }],
  ].filter(([n]) => !process.env.DEVICE || n.toLowerCase().includes(process.env.DEVICE.toLowerCase()));
  let fails = 0;
  const all = new Set();
  try {
    for (const [n, o] of DEVS) {
      const r = await runDevice(browser, n, o);
      fails += r.fails;
      r.faTexts.forEach((s) => all.add(s));
    }
    // ترجمهٔ انگلیسی همهٔ متن‌های فارسیِ دیده‌شده در صفحه‌های این حالت‌ها (HUD بازی‌های دیگر و نام رقبا هم)
    const missing = [...all].filter((s) => /[ء-ي]/.test(tr.translate(s)));
    console.log(`\n  ${missing.length ? 'FAIL' : 'ok  '} English translation: ${all.size - missing.length}/${all.size} visible texts${missing.length ? ' — missing: ' + missing.slice(0, 12).join(' ‖ ') : ''}`);
    if (missing.length) fails++;
  } catch (e) {
    console.log('ERROR', e.stack || e.message);
    fails++;
  }
  await browser.close();
  server.kill();
  console.log(fails ? `\n✗ ${fails} modes2 flow checks FAILED (shots: ${SHOTS})` : `\n✓ modes2 flow passed (shots: ${SHOTS})`);
  process.exit(fails ? 1 : 0);
})();
