// آزمون مرورگری ۵.۰ «قدرت‌ها و تجهیزات»: خرید تجهیزات با کلیک (لباس مقاوم، دستکش، قلاب بلندتر قفل تا خرید قلاب، درخشش کفش)،
// زبانهٔ «⭐ جادهٔ ستاره» (قفل، جایزه با ستاره، کلید روشن/خاموش)، سازندهٔ شخصیت در 🎨 ظاهر (هر بخش، هر رنگ، رنگ دلخواه، مو/کلاه/عینک،
// گزینهٔ قفل، تصادفی، روشن/خاموش، پیش‌نمایش زنده، ماندن بعد از بارگذاری دوباره، دیده شدن در مسابقه و بازپخش)،
// بال‌پرواز و کوبش در مسابقهٔ واقعی با صفحه‌کلید، دستهٔ بازی و دکمه‌های لمسی، شکستن سکوی ترک‌خورده، جایزهٔ جاده در نتایج.
// روی Pixel 7 عمودی و افقی و دسکتاپ؛ دکمه‌ها کلیک‌پذیر و بی‌هم‌پوشانی، بدون خطای صفحه.
// اجرا: python3 -m http.server 4246 -d <build-dir>  سپس  node tests/powers-flow.cjs [url] [پوشهٔ عکس‌ها] [desktop|portrait|landscape]
const { chromium, devices } = require('playwright');
const path = require('path');
const URL = process.argv[2] || 'http://localhost:4246/';
const SHOTS = process.argv[3] || '';
const ONLY = process.argv[4] || '';
const KEY = 'ouj_parkour_save_v1';
let fails = 0;
const ok = (c, msg) => { console.log(`  ${c ? '✓' : '✘'} ${msg}`); if (!c) fails++; return c; };

async function checkClickable(page, selector, label) {
  const r = await page.evaluate((sel) => {
    const out = { bad: [], overlap: [], n: 0 };
    const els = [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[hidden]'));
    const boxes = [];
    for (const e of els) {
      const b = e.getBoundingClientRect();
      const sc = e.closest('.shop-body, .tabs');
      if (sc) { const s = sc.getBoundingClientRect(); if (b.top < s.top - 1 || b.bottom > s.bottom + 1 || b.left < s.left - 1 || b.right > s.right + 1) continue; }
      boxes.push([e, b]);
      const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
      const nm = (x) => x.id || x.dataset.part || x.dataset.color || x.dataset.opt || x.dataset.tab || x.className;
      if (!hit || !(hit === e || e.contains(hit))) out.bad.push(`${nm(e)}→${hit ? nm(hit) : 'none'}`);
      if (b.left < -1 || b.top < -1 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1) out.bad.push(`${nm(e)} off-screen`);
      if (b.height < 34 || b.width < 34) out.bad.push(`${nm(e)} too small ${Math.round(b.width)}x${Math.round(b.height)}`);
    }
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i][1], b = boxes[j][1];
      if (boxes[i][0].contains(boxes[j][0]) || boxes[j][0].contains(boxes[i][0])) continue;
      if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.overlap.push(`${boxes[i][0].className}/${boxes[j][0].className}`);
    }
    out.n = boxes.length;
    return out;
  }, selector);
  ok(!r.bad.length && !r.overlap.length, `${label}: ${r.n} controls clickable, no overlap${r.bad.length || r.overlap.length ? ' ' + JSON.stringify(r) : ''}`);
}

async function open(browser, dev) {
  const opts = dev === 'desktop' ? { viewport: { width: 1280, height: 720 } } : dev === 'portrait' ? { ...devices['Pixel 7'] } : { ...devices['Pixel 7 landscape'] };
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript((key) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ version: 2, settings: { quality: 'low', lab: { weather: false, godrays: false } } }));
  }, KEY);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`${dev}: ${e.message} ${(e.stack || '').split('\n').slice(1, 3).join(' ')}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(`${dev} console: ${m.text()}`); });
  await boot(page);
  return { ctx, page, errors };
}
async function boot(page, reload) {
  if (reload) await page.reload(); else await page.goto(URL);
  await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 180000 });
  await page.evaluate(() => {
    const g = window.__game;
    g.save.addCoins(200000);
    g.ui.refreshCoins();
    window.__ev = [];
    g.on('powers', (n, a) => window.__ev.push(a === true ? n + ':on' : a === false ? n + ':off' : typeof a === 'number' ? `${n}:${a}` : n));
    window.__sig = (ch) => { let n = 0; ch.root.traverse((o) => { if (o.isMesh && o.geometry && o.geometry.attributes.position) n += o.geometry.attributes.position.count; }); return n; };
  });
  await page.waitForTimeout(2500);
  await dismiss(page);
}
const dismiss = (page) => page.evaluate(() => { document.querySelectorAll('#ui > .overlay:not(#modal)').forEach((o) => { o.hidden = true; }); const h = document.getElementById('hint'); if (h) h.hidden = true; });
const shot = async (page, name, render) => {
  if (!SHOTS) return;
  if (render) await page.evaluate(() => window.__rr && window.__rr(1 / 60));
  await page.screenshot({ path: path.join(SHOTS, `powers-${name}.png`), timeout: 120000 });
};
async function menuBtn(page, id) {
  await page.evaluate((id) => document.getElementById(id).scrollIntoView({ inline: 'center', block: 'nearest' }), id);
  await page.waitForTimeout(250);
  await page.click('#' + id);
}
async function confirmModal(page) {
  await page.waitForSelector('#modal:not([hidden])', { timeout: 10000 });
  await page.click('#modalOk');
  await page.waitForTimeout(200);
}
const shopTab = async (page, tab) => {
  await page.evaluate((t) => document.querySelector(`#shopTabs [data-tab="${t}"]`).scrollIntoView({ inline: 'center', block: 'nearest' }), tab);
  await page.click(`#shopTabs [data-tab="${tab}"]`);
  await page.waitForTimeout(200);
};
const upCard = (page, name) => page.locator('#shopBody .item').filter({ has: page.locator('h4', { hasText: name }) }).first();
async function buyUp(page, name) {
  const c = upCard(page, name);
  await c.scrollIntoViewIfNeeded();
  await c.locator('button').click();
  await confirmModal(page);
}

// ---------- فروشگاه: تجهیزات و جادهٔ ستاره ----------
async function shopFlow(page, label, full) {
  await menuBtn(page, 'btnShop');
  await page.waitForSelector('#shopBody .item', { state: 'visible' });
  await shopTab(page, 'up');
  const tabs = await page.evaluate(() => [...document.querySelectorAll('#shopTabs .tab')].map((t) => t.dataset.tab).join(','));
  ok(/road/.test(tabs), `${label}: shop has the star-road tab (${tabs})`);
  ok(/ساده/.test(await page.textContent('#shopBody .powers-shoe')), `${label}: shoe badge on the speed card (plain)`);
  const hook = await upCard(page, 'قلاب بلندتر').locator('button').evaluate((b) => ({ dis: b.disabled, t: b.textContent }));
  ok(hook.dis && /قلاب را بخر/.test(hook.t), `${label}: longer hook locked until grapple is bought (${hook.t})`);
  await buyUp(page, 'لباس مقاوم');
  const arm = await page.evaluate(() => ({ lv: window.__game.save.data.upgrades.armor, k: window.__game.player.armorK }));
  ok(arm.lv === 1 && Math.abs(arm.k - 0.92) < 1e-6, `${label}: armour bought by click → level 1, armorK ${arm.k}`);
  if (full) {
    await buyUp(page, 'دستکش چسبنده');
    ok(await page.evaluate(() => window.__game.player.wallRunT > 1e-3 && window.__game.save.data.upgrades.grip === 1), `${label}: sticky gloves bought → longer wallrun`);
    const sig0 = await page.evaluate(() => window.__sig(window.__game.player.char));
    for (let i = 0; i < 2; i++) await buyUp(page, 'سرعت دویدن');
    const shoe = await page.evaluate(() => ({ t: window.__game.player.char.look.shoeTier, sig: window.__sig(window.__game.player.char), txt: document.querySelector('#shopBody .powers-shoe').textContent }));
    ok(shoe.t === 1 && shoe.sig > sig0 && /برنزی/.test(shoe.txt), `${label}: speed 2 → bronze glowing shoes on the runner (${shoe.txt}, verts ${sig0}→${shoe.sig})`);
    // قلاب از «حرکت‌ها»، بعد قلاب بلندتر باز می‌شود
    await shopTab(page, 'moves');
    await upCard(page, 'قلاب').locator('button').click();
    await confirmModal(page);
    await shopTab(page, 'up');
    await buyUp(page, 'قلاب بلندتر');
    ok(await page.evaluate(() => Math.abs(window.__game.player.hookRange - 17.6) < 1e-6), `${label}: grapple bought, longer hook level 1 → range 17.6 m`);
  }
  await checkClickable(page, '#shop .close, #shopTabs .tab, #shopBody button:not([disabled])', `${label} upgrades tab`);
  await shot(page, `${label}-shop-up`);
  // جادهٔ ستاره: هنوز قفل
  await shopTab(page, 'road');
  const r0 = await page.evaluate(() => ({ locks: document.querySelectorAll('#shopBody .powers-card button[disabled]').length, items: document.querySelectorAll('#shopBody .powers-road li').length, head: document.querySelector('#shopBody .powers-head').textContent }));
  ok(r0.locks === 3 && r0.items >= 12, `${label}: road tab lists ${r0.items} milestones, 3 powers locked`);
  // ستاره‌ها (مدال واقعی در save) → با باز کردن دوبارهٔ زبانه جایزه‌ها داده می‌شوند
  const before = await page.evaluate(() => {
    const g = window.__game;
    for (let i = 0; i < 30; i++) g.save.data.medals[`test:${i}`] = { medal: 2, stars: [true, true, true], best: 40 };
    return g.save.data.coins;
  });
  await shopTab(page, 'up');
  await shopTab(page, 'road');
  const r1 = await page.evaluate(() => {
    const g = window.__game, P = g.save.data.powers;
    return { claimed: P.claimed.length, coupons: P.coupons.length, coins: g.save.data.coins, sw: [...document.querySelectorAll('#shopBody .powers-card .switch')].map((s) => s.id), kit: { ...g.powers.kit.on }, has: g.player.powers === g.powers.kit, next: document.querySelector('#shopBody .powers-road li.next') && document.querySelector('#shopBody .powers-road li.next').textContent };
  });
  ok(r1.claimed === 8 && r1.coupons === 1 && r1.coins > before && r1.sw.length === 3 && r1.kit.glide && r1.kit.pound && r1.kit.chain && r1.has, `${label}: 90 stars → 8 milestones claimed, 3 powers on, 1 coupon ${JSON.stringify(r1)}`);
  await shot(page, `${label}-shop-road`);
  await checkClickable(page, '#shop .close, #shopTabs .tab, #shopBody button:not([disabled]):not(.switch), #shopBody .powers-row', `${label} road tab`);
  // کلید روشن/خاموش (کلیک واقعی)
  await page.locator('#powersOn_glide').scrollIntoViewIfNeeded();
  await page.click('#powersOn_glide');
  const off = await page.evaluate(() => ({ glide: window.__game.powers.kit.on.glide, st: window.__game.save.data.powers.off.glide }));
  ok(!off.glide && off.st === true, `${label}: glide switched off by click`);
  await page.locator('#powersOn_glide').evaluate((e) => e.closest('.powers-row').querySelector('label').scrollIntoView({ block: 'center' }));
  await page.click('#shopBody .powers-card .powers-row label >> nth=0');
  ok(await page.evaluate(() => window.__game.powers.kit.on.glide), `${label}: glide switched back on (tapping the row label)`);
  if (full) {
    // کوپن: پرش دوبل ارزان‌تر
    const cp = page.locator('#shopBody .powers-coupon button').first();
    await cp.scrollIntoViewIfNeeded();
    const t = await cp.textContent();
    await cp.click();
    await confirmModal(page);
    const after = await page.evaluate(() => ({ dj: window.__game.save.data.upgrades.doubleJump || 0, coupons: window.__game.save.data.powers.coupons.length }));
    ok(/پرش دوبل/.test(t) && after.dj === 1 && after.coupons === 0, `${label}: coupon buys double jump at a discount (${t.trim()}) ${JSON.stringify(after)}`);
    // آزمایشگاه خاموش → قدرت‌ها خاموش
    const lab = await page.evaluate(() => { const g = window.__game; g.save.s.lab.powers = false; g.powers.syncKit(); const r = { on: g.player.powers }; g.save.s.lab.powers = true; g.powers.syncKit(); r.back = g.player.powers === g.powers.kit; return r; });
    ok(lab.on === null && lab.back, `${label}: lab toggle «powers» disables every power`);
  }
  await page.click('#shop .close');
  await page.waitForTimeout(300);
}

// ---------- 🎨 سازندهٔ شخصیت ----------
async function creatorFlow(page, label, full) {
  await menuBtn(page, 'btnLooks');
  await page.waitForFunction(() => { const o = window.__game.overlay; return o && o.char && document.body.classList.contains('cosmetics-on'); }, null, { timeout: 20000 });
  ok(await page.evaluate(() => document.querySelector('#looksTabs .tab').dataset.tab === 'creator'), `${label}: «👤 شخصیت» is the first 🎨 tab`);
  await page.click('#looksTabs [data-tab="creator"]');
  await page.waitForSelector('#looksBody .powers-seg');
  const look = () => page.evaluate(() => ({ save: { ...window.__game.save.data.look }, prev: { ...window.__game.overlay.char.look }, sig: window.__sig(window.__game.overlay.char) }));
  // هر بخش و یک رنگ تازه
  const parts = await page.evaluate(() => [...document.querySelectorAll('#looksBody .powers-seg button')].map((b) => b.dataset.part));
  ok(parts.length === 6, `${label}: 6 colour parts (${parts})`);
  for (const p of parts) {
    await page.click(`#looksBody .powers-seg [data-part="${p}"]`);
    const sw = page.locator('#looksBody .powers-sw button[data-color]:not(.on)').nth(2);
    await sw.scrollIntoViewIfNeeded();
    const c = await sw.getAttribute('data-color');
    await sw.click();
    await page.waitForTimeout(120);
    const L = await look();
    ok(L.save[p] === c && L.save.on && L.prev[p] === c, `${label}: ${p} → ${c} (saved + live preview)`);
    if (!full) break;
  }
  if (full) {
    const counts = await page.evaluate(async () => {
      const out = {};
      for (const p of ['skin', 'hair', 'shirt']) { document.querySelector(`#looksBody .powers-seg [data-part="${p}"]`).click(); await new Promise((r) => setTimeout(r, 30)); out[p] = document.querySelectorAll('#looksBody .powers-sw button[data-color]').length; }
      return out;
    });
    ok(counts.skin >= 8 && counts.hair >= 8 && counts.shirt >= 12, `${label}: palette sizes ${JSON.stringify(counts)}`);
    // رنگ دلخواه (انتخاب‌گر رنگ)
    await page.click('#looksBody .powers-seg [data-part="shirt"]');
    await page.locator('#looksBody .powers-pick input').fill('#12ab56');
    await page.waitForTimeout(300);
    const L = await look();
    ok(L.save.shirt === '#12ab56' && L.prev.shirt === '#12ab56', `${label}: custom colour picker → shirt #12ab56`);
  }
  // مدل مو، کلاه، عینک (هر گزینهٔ باز)؛ گزینهٔ قفل پیام می‌دهد و چیزی عوض نمی‌شود
  const opts = await page.evaluate(() => [...document.querySelectorAll('#looksBody .powers-chips button')].map((b) => ({ k: b.dataset.opt, lock: b.classList.contains('lock') })));
  ok(opts.filter((o) => o.k.startsWith('hairStyle')).length >= 6 && opts.some((o) => o.k.startsWith('hat')) && opts.some((o) => o.k.startsWith('glasses')), `${label}: ${opts.length} hair/hat/glasses options`);
  const sigs = new Set();
  for (const o of opts) {
    if (!full && !/curly|crown|round|band|long/.test(o.k)) continue;
    const [key, id] = o.k.split(':');
    const b = page.locator(`#looksBody [data-opt="${o.k}"]`);
    await b.scrollIntoViewIfNeeded();
    const was = await look();
    await b.click();
    await page.waitForTimeout(100);
    const L = await look();
    if (o.lock) ok(L.save[key] === was.save[key] && L.sig === was.sig, `${label}: locked ${o.k} stays locked`);
    else {
      ok(L.save[key] === id && L.prev[key] === id, `${label}: ${o.k} chosen (preview verts ${L.sig})`);
      sigs.add(`${key}:${L.sig}`);
    }
  }
  if (full) ok(sigs.size >= 10, `${label}: options change the preview mesh (${sigs.size} distinct)`);
  await shot(page, `${label}-creator`, false);
  await checkClickable(page, '#looks .close, #looksTabs .tab, #looksBody button, #looksBody .powers-pick, #powersRandom, #powersCustom', `${label} creator`);
  // تصادفی
  const r0 = await look();
  await page.click('#powersRandom');
  await page.waitForTimeout(150);
  const r1 = await look();
  ok(JSON.stringify(r0.save) !== JSON.stringify(r1.save) && r1.prev.shirt === r1.save.shirt, `${label}: 🎲 random changes the look and the preview`);
  // خاموش → لباس انتخابی، روشن → دوباره سفارشی
  await page.click('#powersCustom');
  await page.waitForTimeout(150);
  const o1 = await page.evaluate(() => ({ on: window.__game.save.data.look.on, shirt: window.__game.overlay.char.look.shirt, hs: window.__game.overlay.char.look.hairStyle }));
  ok(!o1.on && o1.shirt === '#ff6a3d' && o1.hs === 'short', `${label}: custom look off → preset outfit in preview ${JSON.stringify(o1)}`);
  await page.click('#powersCustom');
  await page.waitForTimeout(700);
  const o2 = await page.evaluate(() => ({ on: window.__game.save.data.look.on, shirt: window.__game.overlay.char.look.shirt, want: window.__game.save.data.look.shirt, pl: window.__game.player.char.look.shirt }));
  ok(o2.on && o2.shirt === o2.want && o2.pl === o2.want, `${label}: custom look on → preview and runner use it`);
  await shot(page, `${label}-creator2`, false);
  // زبانه‌های دیگر هنوز کار می‌کنند
  await page.click('#looksTabs [data-tab="trail"]');
  await page.waitForTimeout(200);
  ok(await page.evaluate(() => document.querySelectorAll('#looksBody .cosmetics-card').length > 3 && !document.querySelector('#looksBody .powers-seg')), `${label}: other 🎨 tabs still render their cards`);
  await page.click('#looks .close');
  await page.waitForTimeout(300);
  ok(await page.evaluate(() => window.__game.overlay === null && window.__game.ui.screen === 'menu'), `${label}: 🎨 closes back to the menu`);
}

// ---------- مسابقه: بال‌پرواز و کوبش با ورودی واقعی ----------
async function raceSetup(page) {
  await page.evaluate(() => {
    const g = window.__game;
    g.renderer.setAnimationLoop(null);
    g.clock.getDelta = () => 1 / 60;
    if (!window.__rr) { window.__rr = g.render.bind(g); g.render = () => {}; }
    window.__step = (n) => { for (let i = 0; i < n; i++) g.frame(); };
    window.__race = (lv, salt) => {
      g.startLevel(lv, { salt });
      if (g.rig.fly) g.rig.fly.t = g.rig.fly.T;
      let k = 0;
      while (g.state !== 'play' && k++ < 900) g.frame();
      document.getElementById('hint').hidden = true;
      return g.state;
    };
    // بازیکن صاف بالای جای فعلی‌اش (یا یک سکو) در هوا
    window.__lift = (h, p) => {
      const pl = g.player;
      const base = p ? { x: p.x, y: p.top, z: p.z } : { x: pl.pos.x, y: pl.pos.y, z: pl.pos.z };
      pl.pos.set(base.x, base.y + h, base.z);
      pl.vel.set(0, 0, 0);
      pl.grounded = false; pl.groundCol = null; pl.airT = 0.3;
      g.rig.snap(pl.pos, pl.yaw);
      window.__ev.length = 0;
      return base.y;
    };
    window.__land = (max = 600) => { const pl = g.player; let i = 0; while (i++ < max && !pl.grounded && g.state === 'play') g.frame(); return i; };
    window.__fire = (id, type) => { const el = document.getElementById(id), r = el.getBoundingClientRect(); const t = new Touch({ identifier: id.length, target: el, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }); el.dispatchEvent(new TouchEvent(type, { touches: type === 'touchend' ? [] : [t], changedTouches: [t], bubbles: true, cancelable: true })); };
    window.__pad = { a: false, b: false };
    window.__padOn = () => { navigator.getGamepads = () => [{ connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: (i === 0 && window.__pad.a) || (i === 1 && window.__pad.b), value: 0 })) }]; };
  });
}
// via: keys | touch | pad
async function input(page, via, what, down) {
  if (via === 'keys') { const k = what === 'jump' ? 'Space' : 'KeyC'; if (down) await page.keyboard.down(k); else await page.keyboard.up(k); }
  else if (via === 'touch') await page.evaluate(([id, t]) => window.__fire(id, t), [what === 'jump' ? 'tJump' : 'tSlide', down ? 'touchstart' : 'touchend']);
  else await page.evaluate(([w, d]) => { window.__pad[w === 'jump' ? 'a' : 'b'] = d; }, [what, down]);
}
async function glideAndPound(page, label, via) {
  if (via === 'pad') await page.evaluate(() => window.__padOn());
  // بال‌پرواز: در هوا پرش را بزن و نگه دار
  const g0 = await page.evaluate(() => { const y = window.__lift(10); window.__step(10); return { y, falls: window.__game.falls }; });
  await input(page, via, 'jump', true);
  const gl = await page.evaluate(() => {
    const g = window.__game, pl = g.player, k = g.powers.kit, out = { vy: [], gl: [] };
    for (let i = 0; i < 6; i++) { window.__step(10); out.vy.push(+pl.vel.y.toFixed(2)); out.gl.push(k.gliding); }
    out.wing = g.powers.wing.mesh.visible && g.powers.wing.open > 0.5;
    out.ev = window.__ev.slice();
    out.y = pl.pos.y;
    return out;
  });
  ok(gl.gl.slice(1).every(Boolean) && gl.vy.slice(2).every((v) => v > -3.2 && v < 0) && gl.wing && gl.ev.includes('glide:on'), `${label} ${via}: glide while holding jump in the air (vy ${gl.vy.join(' ')}, wing open)`);
  await shot(page, `${label}-${via}-glide`, true);
  await input(page, via, 'jump', false);
  const gl2 = await page.evaluate(() => { window.__step(4); const g = window.__game; const r = { gliding: g.powers.kit.gliding, ev: window.__ev.slice() }; r.n = window.__land(); r.y = g.player.pos.y; r.state = g.state; r.falls = g.falls; r.ground = g.player.grounded; return r; });
  ok(!gl2.gliding && gl2.ev.includes('glide:off') && gl2.ground && Math.abs(gl2.y - g0.y) < 0.6 && gl2.state === 'play' && gl2.falls === g0.falls, `${label} ${via}: releasing jump ends the glide, lands on the same floor (y ${gl2.y.toFixed(2)} vs ${g0.y.toFixed(2)})`);
  // کوبش: در هوا سُر بزن
  const p0 = await page.evaluate(() => { const g = window.__game; window.__step(30); const y = window.__lift(9); window.__step(6); return { y, falls: g.falls, clear: g.powers.kit.clearance(g.player) }; });
  await input(page, via, 'slide', true);
  const pd = await page.evaluate(() => { const g = window.__game; window.__step(2); return { pounding: g.powers.kit.pounding, ev: window.__ev.slice() }; });
  await input(page, via, 'slide', false);
  await page.evaluate(() => window.__step(8));
  await shot(page, `${label}-${via}-pound`, true);
  const pd2 = await page.evaluate(() => {
    const g = window.__game, pl = g.player;
    const n = window.__land();
    const r = { n, y: pl.pos.y, ev: window.__ev.slice(), ground: pl.grounded, hard: pl.hardT > 0, stumble: pl.stumbleT > 0, state: g.state, falls: g.falls };
    window.__step(3);
    return r;
  });
  ok(pd.pounding && pd.ev.includes('pound') && p0.clear > 2.2, `${label} ${via}: slide in the air starts a ground pound (clearance ${p0.clear.toFixed(1)} m)`);
  ok(pd2.ev.includes('poundLand') && pd2.ground && Math.abs(pd2.y - p0.y) < 0.6 && !pd2.hard && !pd2.stumble && pd2.state === 'play' && pd2.falls === p0.falls, `${label} ${via}: pound lands on the floor in ${pd2.n} frames, no stun, no fall-through (y ${pd2.y.toFixed(2)})`);
  await shot(page, `${label}-${via}-poundland`, true);
}

async function raceFlow(page, label, via, full) {
  await raceSetup(page);
  const st = await page.evaluate(() => window.__race(10, 777));
  ok(st === 'play', `${label}: race started (level 10)`);
  // ظاهر سفارشی و درخشش کفش در مسابقه
  const lk = await page.evaluate(() => { const g = window.__game, L = g.save.data.look, c = g.player.char.look; return { on: L.on, same: ['skin', 'hair', 'shirt', 'pants', 'shoes', 'accent'].every((k) => c[k] === L[k]), shoe: c.shoeTier, pk: g.player.powers === g.powers.kit }; });
  ok(lk.on && lk.same && lk.pk, `${label}: custom look on the runner in the race, powers active ${JSON.stringify(lk)}`);
  if (via === 'touch') {
    const t = await page.evaluate(() => ['tJump', 'tSlide'].map((id) => { const e = document.getElementById(id), r = e.getBoundingClientRect(), h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!h && (h === e || e.contains(h)) && r.width >= 44; }));
    ok(t.every(Boolean), `${label}: jump and slide touch buttons reachable (used for glide and pound)`);
  }
  await glideAndPound(page, label, via);
  if (full) await glideAndPound(page, label, 'pad');
  // کوبش روی سکوی ترک‌خورده: فوری می‌ریزد، بازیکن خودکار بالا می‌پرد و گیر نمی‌کند
  const cr = await page.evaluate(() => {
    const g = window.__game, p = g.L.platforms.find((x) => x.kind === 'crumble');
    if (!p) return null;
    const d = g.course.dynamic.find((x) => x.p.id === p.id || x.p === p);
    window.__lift(6, p);
    window.__step(6);
    g.powers.kit.startPound(g.player);
    let i = 0;
    while (i++ < 240 && !window.__ev.includes('crumble')) g.frame();
    const r = { ev: window.__ev.slice(), state: d && d.state, vy: g.player.vel.y };
    for (let j = 0; j < 24; j++) { g.frame(); r.vy = Math.max(r.vy, g.player.vel.y); }
    window.__step(240);
    r.after = g.state;
    r.ok = Number.isFinite(g.player.pos.y);
    return r;
  });
  if (cr) ok(cr.ev.includes('crumble') && cr.state === 'falling' && cr.vy > 4 && cr.after === 'play' && cr.ok, `${label}: pound breaks a crumble platform at once, runner hops off ${JSON.stringify({ st: cr.state, vy: +cr.vy.toFixed(2), after: cr.after })}`);
  else console.log(`  · ${label}: no crumble platform in this level`);
  // جایزهٔ جاده در صفحهٔ نتایج
  if (full) {
    const res = await page.evaluate(() => {
      const g = window.__game;
      for (let i = 30; i < 38; i++) g.save.data.medals[`test:${i}`] = { medal: 2, stars: [true, true, true], best: 40 };
      g.finishRace();
      for (let i = 0; i < 300 && g.state !== 'results'; i++) g.frame();
      return { state: g.state, txt: document.getElementById('results') ? document.getElementById('results').textContent : '' };
    });
    ok(res.state === 'results' && /جادهٔ ستاره/.test(res.txt), `${label}: results card lists the star-road reward`);
    await shot(page, `${label}-results`, true);
    // بازپخش و عکس با همان ظاهر
    const rp = await page.evaluate(() => {
      const g = window.__game;
      if (!g.replay || !g.replay.lastRun) return null;
      g.replay.openReplay();
      for (let i = 0; i < 30; i++) g.frame();
      const r = { mode: g.replay.mode, shirt: g.player.char.look.shirt, want: g.save.data.look.shirt };
      g.replay.openPhoto();
      for (let i = 0; i < 3; i++) g.frame();
      r.photo = g.replay.mode;
      r.shirt2 = g.player.char.look.shirt;
      return r;
    });
    if (rp) {
      ok(rp.mode === 'replay' && rp.photo === 'photo' && rp.shirt === rp.want && rp.shirt2 === rp.want, `${label}: replay + photo mode show the custom look`);
      await shot(page, `${label}-photo`, true);
      await page.evaluate(() => { const g = window.__game; for (let i = 0; i < 4 && g.overlay && g.overlay.close; i++) { g.overlay.close(); g.frame(); } });
    }
  }
  await page.evaluate(() => { const g = window.__game; g.toMenu(); for (let i = 0; i < 3; i++) g.frame(); g.renderer.setAnimationLoop(() => g.frame()); delete g.render; window.__rr = null; });
}

async function persistFlow(page, label) {
  const before = await page.evaluate(() => JSON.stringify(window.__game.save.data.look));
  await page.evaluate(() => window.__game.save.save());
  await boot(page, true);
  const r = await page.evaluate((b) => { const g = window.__game, L = g.save.data.look, c = g.player.char.look; return { same: JSON.stringify(L) === b, on: L.on, shirt: c.shirt === L.shirt, hs: c.hairStyle === L.hairStyle, hat: c.hat === L.hat, gl: c.glasses === L.glasses, powers: g.save.data.powers.claimed.length, armor: g.save.data.upgrades.armor }; }, before);
  ok(r.same && r.on && r.shirt && r.hs && r.hat && r.gl && r.powers >= 8 && r.armor === 1, `${label}: look, road and gear persist after reload ${JSON.stringify(r)}`);
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const all = [];
  for (const dev of ['desktop', 'portrait', 'landscape']) {
    if (ONLY && ONLY !== dev) continue;
    console.log(`— ${dev}`);
    const full = dev === 'desktop';
    const { ctx, page, errors } = await open(browser, dev);
    try {
      await shopFlow(page, dev, full);
      await creatorFlow(page, dev, full);
      if (full) await persistFlow(page, dev);
      await raceFlow(page, dev, dev === 'desktop' ? 'keys' : 'touch', full);
      await shot(page, `${dev}-menu`);
    } catch (e) {
      ok(false, `${dev}: ${e.message.split('\n')[0]}`);
      try { await page.screenshot({ path: path.join(SHOTS || '.', `powers-${dev}-error.png`) }); } catch (_) { /* */ }
    }
    ok(!errors.length, `${dev}: no page errors${errors.length ? ' ' + errors.slice(0, 4).join(' | ') : ''}`);
    all.push(...errors);
    await ctx.close();
  }
  await browser.close();
  console.log(fails ? `✘ ${fails} powers-flow checks failed` : '✓ all powers-flow checks passed');
  process.exit(fails ? 1 : 0);
})();
