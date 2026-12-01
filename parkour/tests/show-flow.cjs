// آزمون ماژول نمایش (src/show*.js) در مرورگر: کارت معرفی رقبا، نقشهٔ کوچک، تماشاچی‌ها، سکوی قهرمانی
// (بازیکن اول و بازیکن پنجم، با برگشت درست شخصیت‌ها و فیزیک رقبا) و نقشهٔ سفر مراحل؛ روی رایانه، Pixel 7 عمودی و افقی.
// اجرا: node tests/show-flow.cjs [مسیر index.html یا http://…] — عکس‌ها در SHOT_DIR (پیش‌فرض /tmp)
const { chromium, devices } = require('playwright');
const path = require('path');
const arg = process.argv[2] || path.resolve(__dirname, '../dist/index.html');
const URL = /^https?:/.test(arg) ? arg : 'file://' + path.resolve(arg);
const SHOTS = process.env.SHOT_DIR || '/tmp';
const DEVICES = [
  ['desktop', { viewport: { width: 1280, height: 720 } }],
  ['Pixel7', devices['Pixel 7']],
  ['Pixel7landscape', devices['Pixel 7 landscape']],
];

let failed = 0;
const check = (name, ok, info = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? ' — ' + info : ''}`);
};

async function run(browser, dev, opts) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join(' ')));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('ERR ' + m.text()); });
  await page.goto(URL);
  await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 120000 });
  // حلقهٔ رندر متوقف؛ فریم‌ها دستی و بدون رندر جلو می‌روند (SwiftShader کند است)؛ پنجرهٔ جایزهٔ ورود پنهان
  await page.evaluate(() => {
    const st = document.createElement('style');
    st.textContent = '#progLogin{display:none!important}';
    document.head.appendChild(st);
    const g = window.__game;
    g.renderer.setAnimationLoop(null);
    g._render = g.render.bind(g);
    g.render = () => {};
    g.clock.getDelta = () => 1 / 60;
    g.save.data.owned.grapple = true;
    g.save.data.owned.focus = true;
    g.save.data.modeMax.forward = Math.max(g.save.data.modeMax.forward, 40);
    g.save.data.maxLevel = Math.max(g.save.data.maxLevel, 40);
    g.applyUpgrades();
    window.ff = (n) => { for (let i = 0; i < n; i++) g.frame(); };
    window.toState = (s, max = 900) => { let k = 0; while (g.state !== s && k++ < max) g.frame(); return g.state; };
    // رندر دیده‌شده برای عکس (با رندر واقعی یک فریم)
    window.paint = () => g._render(0.016);
  });
  const shot = async (name) => { await page.evaluate(() => window.paint()); await page.screenshot({ path: path.join(SHOTS, `show-${dev}-${name}.png`) }); };
  // دکمه‌ها و نوارهای دیده‌شدهٔ HUD (برای بررسی هم‌پوشانی)
  const hudRects = () => page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('#hud button, #hud .hud-top > *, #hud .hud-bars > *, #touch .tbtn, #ui > button, .social-emo-btn')) {
      if (el.id === 'showMinimap' || el.closest('[hidden]')) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      out.push({ id: el.id || el.className, x: r.left, y: r.top, w: r.width, h: r.height, btn: el.tagName === 'BUTTON' });
    }
    return out;
  });

  // ---------- ۱. کارت معرفی رقبا ----------
  const intro = await page.evaluate(() => {
    const g = window.__game;
    g.startLevel(7);
    window.ff(30);
    const cards = document.querySelectorAll('.show-intro .show-ic').length;
    const skip = document.getElementById('skipBtn');
    const r = skip && skip.getBoundingClientRect();
    const hit = r && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return { state: g.state, cards, active: g.bots.active.length, skipOk: !!hit && (hit === skip || skip.contains(hit)) };
  });
  check(`${dev} intro cards`, intro.state === 'intro' && intro.cards === intro.active && intro.cards > 0, JSON.stringify(intro));
  check(`${dev} skip button stays clickable over cards`, intro.skipOk);
  await shot('intro');
  await page.click('#skipBtn');
  const afterSkip = await page.evaluate(() => { window.ff(3); return { state: window.__game.state, cards: !!document.querySelector('.show-intro:not(.out)') }; });
  check(`${dev} intro skip hides cards`, afterSkip.state !== 'intro' && !afterSkip.cards, JSON.stringify(afterSkip));

  // ---------- ۲. نقشهٔ کوچک ----------
  const mm = await page.evaluate(() => {
    const g = window.__game;
    window.toState('play');
    document.getElementById('hint').hidden = true;
    // بازیکن را وسط مسیر بگذار تا نقشه سکوهای بیشتری نشان دهد
    const L = g.L;
    let k = Math.floor(L.route.length * 0.4);
    while (k < L.route.length - 1 && !L.route[k].b) k++;
    const P = L.platforms[L.route[k].b ? L.route[k].b.p : 0];
    g.player.spawn({ x: P.x, y: P.top, z: P.z }, P.yaw);
    g.player.lastGround = g.player.groundCol = g.course.colliders[P.id];
    g.player.grounded = true;
    g.rig.snap(g.player.pos, P.yaw);
    const m = g.show.minimap;
    let draws = 0;
    const d0 = m.draw.bind(m);
    m.draw = () => { draws++; d0(); };
    window.ff(120);
    m.draw = d0;
    const el = document.getElementById('showMinimap'), r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    // بوم واقعاً چیزی کشیده؟
    const px = m.ctx.getImageData(0, 0, m.cv.width, m.cv.height).data;
    let lit = 0;
    for (let i = 3; i < px.length; i += 16) if (px[i] > 0) lit++;
    return { hidden: el.hidden, draws, x: r.x, y: r.y, w: r.width, h: r.height, hitOk: hit === el || el.contains(hit), lit };
  });
  check(`${dev} minimap visible and drawn`, !mm.hidden && mm.w > 60 && mm.lit > 100 && mm.hitOk, JSON.stringify(mm));
  check(`${dev} minimap ~15 Hz`, mm.draws >= 26 && mm.draws <= 34, `${mm.draws} draws in 2 s`);
  const overlapCheck = async (label) => {
    const r = await page.evaluate(() => { const e = document.getElementById('showMinimap').getBoundingClientRect(); return { x: e.left, y: e.top, w: e.width, h: e.height }; });
    const rects = await hudRects();
    const hits = rects.filter((o) => o.x < r.x + r.w && r.x < o.x + o.w && o.y < r.y + r.h && r.y < o.y + o.h).map((o) => o.id);
    // هر دکمهٔ HUD در مرکزش خودش را می‌گیرد (نه نقشه)
    const blocked = await page.evaluate((list) => list.filter((o) => o.btn).filter((o) => {
      const el = document.elementFromPoint(o.x + o.w / 2, o.y + o.h / 2);
      return el && el.closest('#showMinimap');
    }).map((o) => o.id), rects);
    check(`${dev} minimap no overlap (${label})`, !hits.length && !blocked.length, `overlap=${JSON.stringify(hits)} blocked=${JSON.stringify(blocked)} mm=${JSON.stringify(r)} n=${rects.length}`);
  };
  await overlapCheck('small');
  await shot('minimap');
  // لمس: بزرگ/کوچک
  const box = await page.locator('#showMinimap').boundingBox();
  if (opts.hasTouch) await page.tap('#showMinimap'); else await page.click('#showMinimap');
  await page.evaluate(() => window.ff(4));
  await page.waitForTimeout(350); // گذار CSS اندازه
  const big = await page.evaluate(() => document.getElementById('showMinimap').getBoundingClientRect().width);
  check(`${dev} minimap tap toggles size`, big > box.width + 10, `${box.width} → ${big}`);
  await overlapCheck('big');
  await shot('minimap-big');
  await page.evaluate(() => { window.__game.show.minimap.toggle(); window.ff(2); });

  // ---------- ۳. تماشاچی‌ها ----------
  const crowd = await page.evaluate(() => {
    const g = window.__game, c = g.show.crowd;
    const out = { q: g.qualityKey, count: c.count, draws: c.group ? c.group.children.length : 0, inScene: !!(c.group && c.group.parent) };
    // کیفیت کم: ساخته نمی‌شود
    const q0 = g.save.s.quality;
    g.save.s.quality = 'low';
    g.applyQuality();
    window.ff(2);
    out.low = c.count;
    g.save.s.quality = q0;
    g.applyQuality();
    window.ff(2);
    out.back = c.count;
    return out;
  });
  check(`${dev} crowd present on ${crowd.q} (${crowd.count} spectators, ${crowd.draws} draw calls)`, crowd.count > 40 && crowd.draws === 2 && crowd.inScene);
  check(`${dev} crowd absent on low`, crowd.low === 0 && crowd.back > 0, JSON.stringify(crowd));
  // نمای تماشاچی‌ها از روی سکوی پایان
  await page.evaluate(() => {
    const g = window.__game, F = g.L.platforms[g.L.finish.plat];
    // فقط برای عکس: بازیکن یخ‌زده روی پایان، بدون «رسیدن» (grounded=false)
    g.player.spawn({ x: F.x - Math.sin(F.yaw) * 6, y: F.top, z: F.z - Math.cos(F.yaw) * 6 }, F.yaw);
    g.player.frozen = true;
    g.player.grounded = false;
    g.player.groundCol = null;
    g.rig.snap(g.player.pos, F.yaw + 0.6);
    window.ff(30);
    window.__crowdFinished = g.finished;
  });
  await shot('crowd');
  const cheer = await page.evaluate(() => {
    const g = window.__game, c = g.show.crowd, ex0 = c.ex;
    g.player.frozen = false;
    g.finishRace();
    window.ff(40);
    return { ex0, ex1: c.ex, early: window.__crowdFinished };
  });
  check(`${dev} crowd cheers louder when the player finishes`, !cheer.early && cheer.ex1 > 0.8 && cheer.ex1 > cheer.ex0 + 0.2, JSON.stringify(cheer));

  // ---------- ۴. سکوی قهرمانی: بازیکن اول ----------
  const pod1 = await page.evaluate(() => {
    const g = window.__game;
    const mgr = g.bots;
    window.toState('results');
    window.ff(10);
    const on = g.show.podium.on;
    if (!on) return { ok: false };
    // حالت فیزیکی خلبان‌ها (بازیکن headless هر رقیب) در مراسم نباید عوض شود
    const before = mgr.bots.map((b) => (b.pilot ? { pos: b.pilot.pl.pos.clone(), vel: b.pilot.pl.vel.clone(), phase: b.pilot.phase, i: b.pilot.i } : null));
    const cam0 = g.camera.position.clone();
    window.ff(150);
    const cam1 = g.camera.position.clone();
    window.ff(150);
    const std = [...document.querySelectorAll('#resPodium .nm')].map((e) => e.textContent.trim());
    // مرکز سکو روی صفحه بیرون از کارت نتایج
    const v = on.center.clone().project(g.camera);
    const sx = (v.x * 0.5 + 0.5) * innerWidth, sy = (-v.y * 0.5 + 0.5) * innerHeight;
    const cr = document.querySelector('#results .card').getBoundingClientRect();
    const inCard = sx > cr.left && sx < cr.right && sy > cr.top && sy < cr.bottom;
    const phys = mgr.bots.every((b, i) => !b.pilot || (b.pilot.pl.pos.distanceTo(before[i].pos) < 1e-9 && b.pilot.pl.vel.distanceTo(before[i].vel) < 1e-9 && b.pilot.phase === before[i].phase && b.pilot.i === before[i].i));
    const next = document.getElementById('rNext').getBoundingClientRect();
    const nh = document.elementFromPoint(next.x + next.width / 2, next.y + next.height / 2);
    return {
      ok: true,
      racers: on.racers.map((e) => `${e.place}:${e.me ? 'me' : e.bot.name}`),
      standings: std.slice(0, 3),
      moved: cam0.distanceTo(cam1),
      onScreen: v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && !inCard,
      frozen: phys,
      overridden: Object.prototype.hasOwnProperty.call(mgr, 'update'),
      visible: on.racers.filter((e) => e.place).every((e) => e.char.root.visible),
      nextOk: !!nh && nh.closest && !!nh.closest('#rNext'),
      group: !!on.group.parent,
      bodyClass: document.body.classList.contains('show-pod'),
    };
  });
  const top3 = pod1.ok && pod1.racers.slice(0, 3).map((r) => r.split(':')[1]);
  check(`${dev} podium (player 1st) built with the right racers`, pod1.ok && pod1.racers[0] === '1:me' && top3[1] === pod1.standings[1] && top3[2] === pod1.standings[2], JSON.stringify(pod1));
  check(`${dev} podium camera path runs and frames podium beside the card`, pod1.ok && pod1.moved > 0.05 && pod1.onScreen, `moved=${pod1.moved && pod1.moved.toFixed(2)} onScreen=${pod1.onScreen}`);
  check(`${dev} podium: rivals frozen, physics untouched, card buttons clickable`, pod1.ok && pod1.frozen && pod1.overridden && pod1.visible && pod1.nextOk);
  await shot('podium-first');
  // کارت کنار برود و برگردد
  await page.evaluate(() => { const g = window.__game; g.show.podium.setFull(true); window.ff(90); });
  const full = await page.evaluate(() => ({ card: getComputedStyle(document.querySelector('#results .card')).display, back: !document.querySelector('.show-pod-back').hidden }));
  await shot('podium-full');
  await page.click('.show-pod-back');
  const unfull = await page.evaluate(() => getComputedStyle(document.querySelector('#results .card')).display);
  check(`${dev} podium full view toggle`, full.card === 'none' && full.back && unfull !== 'none', JSON.stringify({ full, unfull }));
  // مسابقهٔ بعد: پاک‌سازی و رقبای سالم
  await page.click('#rNext');
  const clean1 = await page.evaluate(() => {
    const g = window.__game;
    const out = {
      podium: !!g.show.podium.on,
      bodyClass: document.body.classList.contains('show-pod'),
      overridden: Object.prototype.hasOwnProperty.call(g.bots, 'update'),
      playerVisible: g.player.char.root.visible,
      emote: g.player.char.emoteT,
      cele: g.player.cele,
    };
    if (g.rig.fly) g.rig.fly.t = g.rig.fly.T;
    window.toState('play');
    const p0 = g.bots.bots.map((b) => b.progress);
    window.ff(240);
    out.botsMoving = g.bots.bots.filter((b, i) => b.progress > p0[i]).length;
    out.playerStart = g.player.pos.distanceTo(g.player.char.root.position) < 0.5;
    out.state = g.state;
    return out;
  });
  check(`${dev} podium cleanup on next race`, !clean1.podium && !clean1.bodyClass && !clean1.overridden && clean1.playerVisible && clean1.emote < 0 && !clean1.cele, JSON.stringify(clean1));
  check(`${dev} next race runs normally`, clean1.state === 'play' && clean1.botsMoving >= 4 && clean1.playerStart, JSON.stringify(clean1));

  // ---------- ۵. سکوی قهرمانی: بازیکن پنجم ----------
  const pod5 = await page.evaluate(() => {
    const g = window.__game;
    const bs = g.bots.bots.filter((b) => !b.out);
    bs.slice(0, 4).forEach((b, i) => { b.finished = true; b.finishTime = 1 + i; });
    g.finishRace();
    window.toState('results');
    window.ff(240);
    const on = g.show.podium.on;
    if (!on) return { ok: false };
    const me = on.racers.find((e) => e.me);
    return {
      ok: true,
      rank: g.finalRank,
      racers: on.racers.map((e) => `${e.place}:${e.me ? 'me' : e.bot.name}`),
      expect: bs.slice(0, 3).map((b) => b.name),
      meSpectator: !!me && me.place === 0 && g.player.char.root.visible,
      hidden: on.hide.map((b) => b.char.root.visible),
      title: document.getElementById('resTitle').textContent,
    };
  });
  check(`${dev} podium (player 5th): top-3 rivals on steps, player beside`, pod5.ok && pod5.rank === 5 && pod5.racers.slice(0, 3).join() === pod5.expect.map((n, i) => `${i + 1}:${n}`).join() && pod5.meSpectator && pod5.hidden.every((v) => !v), JSON.stringify(pod5));
  await shot('podium-fifth');
  await page.click('#rMenu');
  const clean5 = await page.evaluate(() => {
    const g = window.__game;
    window.ff(5);
    return { state: g.state, podium: !!g.show.podium.on, visible: g.player.char.root.visible, bots: g.bots.bots.filter((b) => !b.out && !b.char.root.visible).length };
  });
  check(`${dev} podium cleanup on menu`, clean5.state === 'menu' && !clean5.podium && clean5.visible && clean5.bots === 0, JSON.stringify(clean5));

  // ---------- ۶. نقشهٔ سفر ----------
  if (opts.hasTouch) await page.tap('#btnLevels'); else await page.click('#btnLevels');
  const map = await page.evaluate(() => {
    const g = window.__game, m = g.show.map;
    if (m.view !== 'map') m.setView('map');
    let draws = 0;
    const d0 = m.draw.bind(m);
    m.draw = () => { draws++; d0(); };
    const sc = document.querySelector('.show-map-scroll');
    const t0 = performance.now();
    for (let i = 0; i < 20; i++) { sc.scrollTop += 37; m.draw(); }
    const ms = (performance.now() - t0) / 20;
    m.scrollTo(g.save.data.level, false);
    m.draw = d0;
    const box = document.querySelector('.show-map').getBoundingClientRect();
    return { shown: m.shown(), h: box.height, w: box.width, draws, ms, grid: getComputedStyle(document.getElementById('levelGrid')).display, total: sc.scrollHeight };
  });
  check(`${dev} world map renders and scrolls`, map.shown && map.h > 150 && map.draws >= 20 && map.grid === 'none' && map.total > 60000, JSON.stringify(map));
  check(`${dev} world map draw cost`, map.ms < 25, `${map.ms.toFixed(2)} ms per redraw (SwiftShader)`);
  await shot('map');
  // گرهٔ قفل: کاری نمی‌کند
  const lockedPt = await page.evaluate(() => {
    const g = window.__game, m = g.show.map, max = g.save.modeMaxLevel(g.save.s.mode);
    m.scrollTo(max + 3, false);
    return { p: m.nodePoint(max + 3), lv: max + 3 };
  });
  if (lockedPt.p) { if (opts.hasTouch) await page.touchscreen.tap(lockedPt.p.x, lockedPt.p.y); else await page.mouse.click(lockedPt.p.x, lockedPt.p.y); }
  const afterLocked = await page.evaluate(() => ({ state: window.__game.state, screen: window.__game.ui.screen }));
  check(`${dev} world map locked node does nothing`, !!lockedPt.p && afterLocked.state === 'menu' && afterLocked.screen === 'levels', JSON.stringify({ lockedPt, afterLocked }));
  await shot('map-locked');
  // فهرست ← نقشه
  const tab = (v) => (opts.hasTouch ? page.tap(`.show-seg [data-v=${v}]`) : page.click(`.show-seg [data-v=${v}]`));
  await tab('list');
  const list = await page.evaluate(() => ({ grid: getComputedStyle(document.getElementById('levelGrid')).display, map: document.querySelector('.show-map').hidden, n: document.querySelectorAll('#levelGrid .lv').length }));
  await tab('map');
  check(`${dev} map / list toggle`, list.grid !== 'none' && list.map && list.n === 50, JSON.stringify(list));
  // گرهٔ باز: همان مرحله شروع می‌شود
  const openPt = await page.evaluate(() => { const m = window.__game.show.map; m.scrollTo(5, false); return m.nodePoint(5); });
  if (openPt) { if (opts.hasTouch) await page.touchscreen.tap(openPt.x, openPt.y); else await page.mouse.click(openPt.x, openPt.y); }
  const started = await page.evaluate(() => ({ state: window.__game.state, level: window.__game.level }));
  check(`${dev} world map tap starts that level`, !!openPt && started.state === 'intro' && started.level === 5, JSON.stringify({ openPt, started }));

  // ---------- ۷. هزینهٔ فریم ----------
  if (dev === 'desktop') {
    const cost = await page.evaluate(() => {
      const g = window.__game, lab = g.save.s.lab;
      if (g.rig.fly) g.rig.fly.t = g.rig.fly.T;
      window.toState('play');
      const F = g.L.platforms[g.L.finish.plat];
      g.player.spawn({ x: F.x, y: F.top, z: F.z - 4 }, F.yaw);
      g.player.lastGround = g.player.groundCol = g.course.colliders[F.id];
      g.player.frozen = true;
      const time = () => { window.ff(30); const t0 = performance.now(); window.ff(240); return (performance.now() - t0) / 240; };
      // نوبتی برای کاهش نویز
      const on = [], off = [];
      for (let k = 0; k < 3; k++) {
        lab.minimap = lab.crowd = true; on.push(time());
        lab.minimap = lab.crowd = false; off.push(time());
      }
      lab.minimap = lab.crowd = true;
      on.sort((a, b) => a - b); off.sort((a, b) => a - b);
      return { on: on[1], off: off[1] };
    });
    check('desktop frame cost sanity (minimap + crowd)', cost.on - cost.off < 1.0, `on=${cost.on.toFixed(2)} ms off=${cost.off.toFixed(2)} ms per frame (CPU, no render)`);
  }
  check(`${dev} no page errors`, !errs.length, errs.slice(0, 6).join(' | '));
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const only = process.env.SHOW_DEV;
  for (const [dev, opts] of DEVICES) {
    if (only && only !== dev) continue;
    try { await run(browser, dev, opts); } catch (e) { failed++; console.log(`FAIL ${dev} exception: ${e.message}`); }
  }
  await browser.close();
  console.log(failed ? `${failed} check(s) failed` : 'all show checks passed');
  process.exit(failed ? 1 : 0);
})();
