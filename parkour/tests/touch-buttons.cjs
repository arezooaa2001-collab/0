// تست لمسی: همهٔ دکمه‌های HUD و کنترل‌ها لمس را می‌گیرند و روی هم نمی‌افتند
// اجرا: node tests/touch-buttons.cjs
const path = require('path');
const { chromium, devices } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let failed = 0;
  for (const dev of ['Pixel 7 landscape', 'iPhone 13 landscape', 'Galaxy Tab S4 landscape']) {
    const ctx = await browser.newContext({ ...devices[dev] });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await page.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
    await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 90000 });
    await page.evaluate(() => { const g = window.__game; g.save.data.owned.grapple = true; g.save.data.owned.focus = true; g.applyUpgrades(); });
    // پنجرهٔ جایزهٔ ورود روزانه (طبیعی است) را ببند
    await page.waitForTimeout(600);
    await page.evaluate(() => { const o = document.getElementById('progLogin'); if (o) o.remove(); });
    // رندر نرم‌افزاری کند است: حلقه را نگه دار تا لمس فوری پردازش شود، بعد فریم‌ها را دستی جلو ببر
    await page.evaluate(() => { const g = window.__game; g.renderer.setAnimationLoop(null); g.render = () => {}; g.clock.getDelta = () => 1 / 60; });
    await page.tap('#btnPlay');
    await page.evaluate(() => {
      const g = window.__game;
      if (g.rig.fly) g.rig.fly.t = g.rig.fly.T;
      let k = 0;
      while (g.state !== 'play' && k++ < 900) g.frame();
      document.getElementById('hint').hidden = true;
      for (let i = 0; i < 5; i++) g.frame();
    });
    await page.waitForFunction(() => window.__game.state === 'play', null, { timeout: 60000 });
    const base = ['btnPause', 'btnChat', 'tJump', 'tSlide', 'tTrick', 'tGrapple', 'tFocus'];
    // دکمه‌های تازهٔ HUD (شکلک، ژتون قدرتی و …) که الان دیده می‌شوند
    const extra = await page.evaluate((base) => [...document.querySelectorAll('#hud button, #ui > button, #touch button')].filter((b) => b.id && !base.includes(b.id) && b.offsetParent !== null && b.getBoundingClientRect().width > 0).map((b) => b.id), base);
    const ids = [...base, ...extra];
    const res = await page.evaluate((ids) => {
      const out = { hit: {}, overlap: [] };
      const boxes = ids.map((id) => [id, document.getElementById(id).getBoundingClientRect()]);
      for (const [id, r] of boxes) {
        const el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        out.hit[id] = el && (el.id === id || el.closest('#' + id)) ? 'ok' : (el ? el.id || el.className : 'none');
      }
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i][1], b = boxes[j][1];
        if (a.width && b.width && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) out.overlap.push(boxes[i][0] + '/' + boxes[j][0]);
      }
      return out;
    }, ids);
    // جامپ و حرکت نمایشی واقعی
    const tap = async (id) => { const b = await page.locator('#' + id).boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); };
    // پرش و حرکت نمایشی در یک لحظه (رندر نرم‌افزاری کند است)
    await page.evaluate(() => {
      const fire = (id, type) => { const el = document.getElementById(id); const r = el.getBoundingClientRect(); const t = new Touch({ identifier: id.length, target: el, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }); el.dispatchEvent(new TouchEvent(type, { touches: type === 'touchend' ? [] : [t], changedTouches: [t], bubbles: true, cancelable: true })); };
      fire('tJump', 'touchstart');
      const g = window.__game;
      for (let i = 0; i < 12; i++) g.frame();
      fire('tJump', 'touchend'); fire('tTrick', 'touchstart'); fire('tTrick', 'touchend');
      for (let i = 0; i < 20; i++) g.frame();
    });
    await page.waitForFunction(() => !!window.__game.player.trick || window.__game.player.airTricks > 0 || window.__game.extras.tricksStarted > 0, null, { timeout: 8000 }).catch(() => {});
    const air = await page.evaluate(() => ({ jumped: !window.__game.player.grounded || window.__game.player.airT > 0, trick: !!window.__game.player.trick || window.__game.player.airTricks > 0 || window.__game.extras.tricksStarted > 0 }));
    await tap('btnPause');
    await page.waitForTimeout(200);
    const paused = await page.evaluate(() => window.__game.state);
    await page.tap('#pResume');
    await tap('btnChat');
    await page.waitForTimeout(200);
    const chat = await page.evaluate(() => window.__game.ui.chatOpen);
    const okHits = Object.values(res.hit).every((v) => v === 'ok');
    const pass = okHits && !res.overlap.length && paused === 'paused' && chat && air.trick && !errs.length;
    if (!pass) failed++;
    console.log(`${pass ? 'PASS' : 'FAIL'} ${dev}: hits=${JSON.stringify(res.hit)} overlap=${JSON.stringify(res.overlap)} air=${JSON.stringify(air)} pause=${paused} chat=${chat} errors=${errs.length}`);
    await ctx.close();
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
