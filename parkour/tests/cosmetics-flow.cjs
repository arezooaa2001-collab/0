// آزمون مرورگری «ظاهر»: فروشگاه با پیش‌نمایش سه‌بعدی، خرید و پوشیدن هر نوع، افکت‌ها در مسابقه، پهپاد و سکه، حالت چهره، کیفیت پایین و هزینهٔ فریم
// روی گوشی لمسی (Pixel 7 عمودی و افقی) و دسکتاپ؛ همهٔ دکمه‌های تازه کلیک می‌شوند، روی هم نمی‌افتند و خطای صفحه نیست.
// اجرا: python3 -m http.server 4195 -d <build-dir>  سپس  node tests/cosmetics-flow.cjs [url] [پوشهٔ عکس‌ها]
const { chromium, devices } = require('playwright');
const path = require('path');
const URL = process.argv[2] || 'http://localhost:4195/';
const SHOTS = process.argv[3] || '';
const ONLY = process.argv[4] || ''; // مثلاً «desktop» یا «pixel7» برای اجرای بخشی از آزمون
const shot = (page, name) => (SHOTS ? page.screenshot({ path: path.join(SHOTS, `cosmetics-${name}.png`) }) : null);
const fail = (msg) => { throw new Error(msg); };
const ok = (cond, msg) => { if (!cond) fail(msg); console.log(`  ✓ ${msg}`); };

// دکمه‌های دیده‌شده باید با کلیک در مرکزشان خودشان برسند و روی هم نیفتند
async function checkClickable(page, selector, label) {
  const r = await page.evaluate((sel) => {
    const out = { bad: [], overlap: [], n: 0 };
    const els = [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
    const boxes = [];
    for (const e of els) {
      const b = e.getBoundingClientRect();
      // فقط آن‌هایی که کامل در قاب پیمایش‌شان دیده می‌شوند
      const sc = e.closest('.shop-body, .tabs');
      if (sc) { const s = sc.getBoundingClientRect(); if (b.top < s.top - 1 || b.bottom > s.bottom + 1 || b.left < s.left - 1 || b.right > s.right + 1) continue; }
      boxes.push([e, b]);
      const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
      if (!hit || !(hit === e || e.contains(hit))) out.bad.push(`${e.id || e.className}→${hit ? hit.id || hit.className : 'none'}`);
      if (b.left < -1 || b.top < -1 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1) out.bad.push(`${e.id || e.className} off-screen`);
      if (b.height < 34 || b.width < 34) out.bad.push(`${e.id || e.className} too small ${b.width}x${b.height}`);
    }
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i][1], b = boxes[j][1];
      if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.overlap.push(`${boxes[i][0].className}/${boxes[j][0].className}`);
    }
    out.n = boxes.length;
    return out;
  }, selector);
  if (r.bad.length || r.overlap.length) fail(`${label}: ${JSON.stringify(r)}`);
  console.log(`  ✓ ${label}: ${r.n} buttons clickable, no overlap`);
}

// پنل نباید ناحیهٔ پیش‌نمایش را بپوشاند
async function checkLayout(page, label) {
  const r = await page.evaluate(() => {
    const p = document.querySelector('#looks .panel').getBoundingClientRect(), W = innerWidth, H = innerHeight;
    const free = Math.max(p.left * H, (W - p.right) * H, p.top * W, (H - p.bottom) * W) / (W * H);
    return { free, panel: [p.left, p.top, p.width, p.height].map(Math.round), W, H };
  });
  ok(r.free > 0.3, `${label}: preview area ${(r.free * 100).toFixed(0)}% of screen (panel ${r.panel})`);
}

async function boot(page) {
  await page.goto(URL);
  await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 150000 });
  await page.evaluate(() => {
    window.__game.save.addCoins(100000);
    window.__game.ui.refreshCoins();
  });
}

// پنجره‌های خوش‌آمد (جایزهٔ ورود و …) با کمی تأخیر باز می‌شوند؛ مثل بازیکن می‌بندیمشان
const dismiss = (page) => page.evaluate(() => document.querySelectorAll('#ui > .overlay:not(#modal)').forEach((o) => { o.hidden = true; }));

async function shopFlow(page, label, buyAll) {
  await page.waitForTimeout(2500);
  await dismiss(page);
  // ردیف دکمه‌های اضافهٔ منو روی گوشی افقی پیمایش می‌شود
  await page.evaluate(() => document.getElementById('btnLooks').scrollIntoView({ inline: 'center', block: 'nearest' }));
  await page.waitForTimeout(400);
  await checkClickable(page, '#btnLooks', `${label} menu button`);
  await page.click('#btnLooks');
  await page.waitForFunction(() => { const o = window.__game.overlay; return o && o.char && document.body.classList.contains('cosmetics-on'); }, null, { timeout: 20000 });
  // استودیو دوربین خودش را دارد؛ دوربین بازی دست نمی‌خورد
  const camKey = () => page.evaluate(() => { const c = window.__game.camera; return [...c.position.toArray(), c.fov, c.aspect, c.view ? 1 : 0].map((v) => v.toFixed(4)).join(','); });
  const camOpen = await camKey();
  await page.waitForTimeout(1200);
  await checkLayout(page, label);
  // همهٔ گذرهای یک فریم (پس‌پردازش هم) جمع زده می‌شوند
  const info = await page.evaluate(async () => {
    const r = window.__game.renderer, two = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
    await two();
    r.info.autoReset = false;
    r.info.reset();
    await new Promise((res) => requestAnimationFrame(res));
    const o = { tris: r.info.render.triangles, calls: r.info.render.calls };
    r.info.autoReset = true;
    return o;
  });
  ok(info.tris > 3000 && info.calls > 4, `${label}: studio preview renders (${info.tris} tris, ${info.calls} calls)`);
  await checkClickable(page, '#looks .close, #looks .tab, #looks .cosmetics-card, #looksAct', `${label} shop`);
  await shot(page, `${label}-shop`);
  // چرخاندن با کشیدن
  const rot0 = await page.evaluate(() => window.__game.overlay.rotY);
  const st = await page.evaluate(() => { const p = document.querySelector('#looks .panel').getBoundingClientRect(); return p.top > innerHeight * 0.3 ? [innerWidth / 2, p.top / 2] : [p.left / 2, innerHeight / 2]; });
  await page.mouse.move(st[0], st[1]);
  await page.mouse.down();
  await page.mouse.move(st[0] + 120, st[1], { steps: 4 });
  await page.mouse.up();
  ok(Math.abs((await page.evaluate(() => window.__game.overlay.rotY)) - rot0) > 0.5, `${label}: drag rotates the preview`);
  if (buyAll) {
    // از هر نوع یکی بخر و بپوش (رابط واقعی: زبانه → کارت → خرید → تأیید)
    const types = await page.evaluate(() => window.__game.cosmetics.looks.types.map((t) => t.key));
    for (const key of types) {
      await page.evaluate((k) => document.querySelector(`#looksTabs [data-tab="${k}"]`).scrollIntoView({ inline: 'center' }), key);
      await page.click(`#looksTabs [data-tab="${key}"]`);
      const id = await page.evaluate((k) => { const L = window.__game.cosmetics.looks; const it = L.list(k).find((x) => x.source === 'shop' && !L.owned(x)); return it && it.id; }, key);
      if (!id) fail(`no shop item for ${key}`);
      await page.evaluate((id) => document.querySelector(`#looksBody [data-id="${id}"]`).scrollIntoView({ block: 'center' }), id);
      await page.click(`#looksBody [data-id="${id}"]`);
      await page.click('#looksAct');
      await page.waitForSelector('#modal:not([hidden])');
      await page.click('#modalOk');
      await page.waitForFunction((id) => { const L = window.__game.cosmetics.looks; return L.owned(L.byId[id]) && L.isOn(L.byId[id]); }, id, { timeout: 8000 });
      await page.waitForTimeout(700);
      await checkClickable(page, '#looks .close, #looks .tab, #looks .cosmetics-card, #looksAct', `${label} ${key} tab`);
      console.log(`  ✓ ${label}: bought + equipped ${id}`);
    }
    await shot(page, `${label}-equipped`);
    // پیش‌نمایش شکلک
    await page.click('#looksTabs [data-tab="emote"]');
    const em = await page.evaluate(() => window.__game.cosmetics.looks.list('emote').find((x) => x.anim !== 'wave').id);
    await page.click(`#looksBody [data-id="${em}"]`);
    await page.waitForTimeout(300);
    ok(await page.evaluate(() => window.__game.overlay.char.emoteT >= 0), `${label}: emote preview plays`);
    // درآوردن و دوباره پوشیدن
    await page.click('#looksTabs [data-tab="trail"]');
    const tr = await page.evaluate(() => window.__game.cosmetics.equipped('trail').id);
    await page.click(`#looksBody [data-id="${tr}"]`);
    await page.click('#looksAct');
    ok(await page.evaluate(() => !window.__game.cosmetics.equipped('trail')), `${label}: unequip works`);
    await page.click('#looksAct');
    ok(await page.evaluate((id) => window.__game.cosmetics.equipped('trail') && window.__game.cosmetics.equipped('trail').id === id, tr), `${label}: re-equip works`);
  }
  ok((await camKey()) === camOpen, `${label}: game camera untouched while the studio renders`);
  await page.click('#looks .close');
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => { const g = window.__game; return { ov: g.overlay, own: Object.prototype.hasOwnProperty.call(g, 'render'), cls: document.body.classList.contains('cosmetics-on'), screen: g.ui.screen }; });
  ok(after.ov === null && !after.own && !after.cls && after.screen === 'menu', `${label}: close restores overlay, render and menu`);
}

// مسابقه با همهٔ آیتم‌ها: فریم‌ها دستی جلو می‌روند (SwiftShader کند است)
async function raceFlow(page, label) {
  await page.evaluate(() => {
    const g = window.__game, L = g.cosmetics.looks;
    // مجموعهٔ پرکارتر برای مسابقه: بال (باز شدن در هوا)، دنبالهٔ ذره‌ای، شعله، موج فرود، ستاره‌پاش، بشقاب‌پرنده
    for (const id of ['back_wings', 'trail_galaxy', 'aura_flames', 'land_shock', 'jump_stars', 'drone_ufo']) { L.grant(L.byId[id]); L.toggle(L.byId[id], true); }
    g.renderer.setAnimationLoop(null);
    g.clock.getDelta = () => 1 / 30;
    window.__inp = { x: 0, z: 0, mag: 0, jump: false, jumpHeld: false };
    const orig = g.input.read.bind(g.input);
    g.input.read = (yaw) => { const o = orig(yaw); Object.assign(o, window.__inp); window.__inp.jump = false; return o; };
    window.__run = (n, f0 = 0) => {
      for (let i = 0; i < n; i++) {
        const yaw = g.L.start.yaw;
        Object.assign(window.__inp, { x: Math.sin(yaw), z: Math.cos(yaw), mag: 1 });
        if ((f0 + i) % 24 === 0) Object.assign(window.__inp, { jump: true, jumpHeld: true });
        if ((f0 + i) % 24 === 9) window.__inp.jumpHeld = false;
        g.frame();
      }
    };
    g.startLevel(2);
    if (g.rig.fly) g.rig.fly.t = g.rig.fly.T;
    const r = g.render;
    g.render = () => {};
    let k = 0;
    while (g.state !== 'play' && k++ < 400) g.frame();
    delete g.render;
    if (g.render !== r) g.render = r;
  });
  ok(await page.evaluate(() => window.__game.state === 'play'), `${label}: race started`);
  let trailSeen = false, wingsOpen = false;
  for (let s = 0; s < 4; s++) {
    const r = await page.evaluate((s) => {
      window.__run(10, s * 10);
      const g = window.__game, w = g.cosmetics.looks;
      const st = g.cosmetics.stats();
      const tr = st.wearer && st.wearer.parts.find((p) => p.mesh);
      const back = st.wearer && st.wearer.back;
      return { trail: !!(tr && tr.mesh.visible), wings: back && back.spread, st: { bots: st.bots, player: st.player } };
    }, s);
    trailSeen = trailSeen || r.trail;
    wingsOpen = wingsOpen || (r.wings || 0) > 0.3;
  }
  await shot(page, `${label}-race`);
  ok(trailSeen, `${label}: trail visible while running/jumping`);
  ok(wingsOpen, `${label}: back item reacts in air (wings spread)`);
  const d = await page.evaluate(() => { const g = window.__game, dr = g.cosmetics.drone; return dr ? { vis: dr.group.visible, dist: dr.pos.distanceTo(g.player.pos) } : null; });
  ok(d && d.vis && d.dist < 6, `${label}: drone follows the player (${d && d.dist.toFixed(2)} m)`);
  // پهپاد یک سکه کنارش را جمع می‌کند
  const coin = await page.evaluate(() => {
    const g = window.__game, dr = g.cosmetics.drone, cs = g.course.coinState;
    const c = cs.find((x) => !x.taken);
    if (!c) return null;
    const before = { picked: g.picked, n: g.pickedCount || 0, stat: g.save.data.stats2.coinsPicked || 0, dc: g.cosmetics.stats().droneCoins };
    c.x = dr.pos.x; c.y = dr.pos.y; c.z = dr.pos.z;
    window.__run(3, 1);
    return { taken: c.taken, dPicked: g.picked - before.picked, dCount: (g.pickedCount || 0) - before.n, dStat: (g.save.data.stats2.coinsPicked || 0) - before.stat, dDrone: g.cosmetics.stats().droneCoins - before.dc };
  });
  ok(coin && coin.taken && coin.dDrone === 1 && coin.dPicked >= 1 && coin.dCount === 1 && coin.dStat === 1, `${label}: drone collects a coin ${JSON.stringify(coin)}`);
  // چهره: سقوط → تعجب، پایان → لبخند
  ok(await page.evaluate(() => { const g = window.__game; g.respawnPlayer(true); return g.player.char.expression; }) === 'surprise', `${label}: fall → surprise`);
  await page.evaluate(() => window.__run(25, 3));
  const fin = await page.evaluate(() => { const g = window.__game; let win; const off = g.on('finishing', (c) => { win = c.win || c.rank <= 3; }); g.finishRace(); off(); return { win, ex: g.player.char.expression }; });
  ok(fin.ex === (fin.win ? 'smile' : 'sad'), `${label}: finish → ${fin.ex}`);
  await page.evaluate(() => { const g = window.__game; for (let i = 0; i < 200 && g.state !== 'results'; i++) window.__run(1, 5); }); // کُندنمایی پایان مسابقه
  ok(await page.evaluate(() => window.__game.state === 'results'), `${label}: results shown`);
  await shot(page, `${label}-results`);
  // بازپخش و عکاسی: پهپاد و افکت‌ها دنبال عروسک بازپخش می‌روند و در عکس دیده می‌شوند
  if (await page.evaluate(() => !!(window.__game.replay && window.__game.replay.lastRun))) {
    const r = await page.evaluate(() => {
      const g = window.__game, dr = g.cosmetics.drone;
      g.replay.openReplay();
      for (let i = 0; i < 45; i++) g.frame();
      const out = { mode: g.replay.mode, near: dr.pos.distanceTo(g.player.char.root.position) };
      g.replay.openPhoto();
      for (let i = 0; i < 3; i++) g.frame();
      out.photo = g.replay.mode;
      out.vis = dr.group.visible;
      return out;
    });
    ok(r.mode === 'replay' && r.near < 6, `${label}: drone follows the replayed runner (${r.near.toFixed(2)} m)`);
    ok(r.photo === 'photo' && r.vis, `${label}: drone visible in photo mode`);
    await shot(page, `${label}-photo`);
    await page.evaluate(() => { const g = window.__game; for (let i = 0; i < 4 && g.overlay && g.overlay.close; i++) { g.overlay.close(); g.frame(); } g.toMenu(); });
  }
}

// هزینهٔ شبیه‌سازی + افکت‌ها (بدون رندر) با و بدون آیتم‌ها
async function perfFlow(page, label) {
  const r = await page.evaluate(() => {
    const g = window.__game, L = g.cosmetics.looks, saved = JSON.parse(JSON.stringify(L.equip)), drone = g.save.s.lab.drone;
    const r0 = g.render;
    g.render = () => {};
    g.startLevel(2);
    if (g.rig.fly) g.rig.fly.t = g.rig.fly.T;
    let k = 0;
    while (g.state !== 'play' && k++ < 400) g.frame();
    const time = (n) => { window.__run(10, 0); const t = performance.now(); window.__run(n, 10); return (performance.now() - t) / n; };
    const on = time(90);
    Object.assign(L.equip, { emote: [], trail: '', aura: '', landFx: '', jumpFx: '', back: '', drone: '' });
    g.save.s.lab.drone = false;
    L.refresh();
    const off = time(90);
    Object.assign(L.equip, saved);
    g.save.s.lab.drone = drone;
    L.refresh();
    delete g.render;
    if (g.render !== r0) g.render = r0;
    return { on, off };
  });
  console.log(`  · ${label}: frame (no render) with cosmetics ${r.on.toFixed(2)} ms, without ${r.off.toFixed(2)} ms`);
  ok(r.on - r.off < Math.max(1.5, r.off * 0.35), `${label}: cosmetics overhead small (${(r.on - r.off).toFixed(2)} ms)`);
}

async function lowFlow(page, label) {
  await page.evaluate(() => {
    const g = window.__game;
    g.save.s.quality = 'low';
    g.applyQuality();
    const r = g.render;
    g.render = () => {};
    g.startLevel(2);
    if (g.rig.fly) g.rig.fly.t = g.rig.fly.T;
    let k = 0;
    while (g.state !== 'play' && k++ < 400) g.frame();
    delete g.render;
    if (g.render !== r) g.render = r;
    window.__run(30, 0);
  });
  const st = await page.evaluate(() => ({ q: window.__game.qualityKey, light: !!window.__game.cosmetics.drone.light, pool: window.__game.cosmetics.stats().pool }));
  ok(st.q === 'low' && !st.light && st.pool <= 200, `${label}: low quality → no drone light, small pool (${st.pool})`);
  await shot(page, `${label}-low`);
}

async function run(browser, label, ctxOpts, flows) {
  if (ONLY && !label.includes(ONLY)) return;
  console.log(`\n== ${label}`);
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  page.setDefaultTimeout(180000); // SwiftShader: هر فریم کیفیت بالا چند صد میلی‌ثانیه
  const errs = [];
  page.on('pageerror', (e) => errs.push(`pageerror: ${e.message} ${(e.stack || '').split('\n').slice(1, 3).join(' ')}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errs.push(`console: ${m.text()}`); });
  await boot(page);
  for (const f of flows) await f(page);
  const logged = await page.evaluate(() => window.__game.save.data.errors.filter((e) => /cosmetic|Wearer|Drone|Character|undefined|null/i.test(e)));
  if (errs.length || logged.length) fail(`${label} errors:\n${[...errs, ...logged].join('\n')}`);
  console.log(`  ✓ ${label}: no page errors`);
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  const t0 = Date.now();
  try {
    await run(browser, 'desktop', { viewport: { width: 1280, height: 720 } }, [
      (p) => shopFlow(p, 'desktop', !process.env.QUICK), (p) => raceFlow(p, 'desktop'), (p) => perfFlow(p, 'desktop'), (p) => lowFlow(p, 'desktop'),
    ]);
    await run(browser, 'pixel7-portrait', { ...devices['Pixel 7'] }, [(p) => shopFlow(p, 'pixel7-portrait', true), (p) => raceFlow(p, 'pixel7')]);
    const land = devices['Pixel 7'];
    await run(browser, 'pixel7-landscape', { ...land, viewport: { width: land.viewport.height, height: land.viewport.width } }, [(p) => shopFlow(p, 'pixel7-landscape', true)]);
    console.log(`\nall cosmetics checks passed (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  } catch (e) {
    console.error('\n✗ ' + e.message);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
