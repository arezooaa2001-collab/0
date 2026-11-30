// آزمون تولد دوباره، جایزهٔ نقطهٔ عطف حالت و «کد ذخیره» (ساختن و وارد کردن)
// اجرا: node tests/prestige-flow.cjs [مسیر index.html]
const { chromium } = require('playwright');
const path = require('path');
const file = process.argv[2] || path.resolve(__dirname, '../dist/index.html');
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 900, height: 560 } });
  const logs = [];
  page.on('pageerror', (e) => logs.push('PAGEERROR: ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join(' ')));
  await page.goto('file://' + file);
  await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 120000 });
  await page.evaluate(() => {
    const st = document.createElement('style'); st.textContent = '#progLogin{display:none!important}'; document.head.appendChild(st);
    const g = window.__game; g.renderer.setAnimationLoop(null); g.render = () => {}; g.clock.getDelta = () => 1 / 60;
    g.input.read = () => ({ x: 0, z: 0, mag: 0, jump: false, jumpHeld: false, slide: false, camDX: 0, camDY: 0 });
  });
  const out = [];
  // نقطهٔ عطف: رد کردن مرحلهٔ ۱۰۰ «رو به جلو»
  out.push(await page.evaluate(() => {
    const g = window.__game;
    g.save.data.maxLevel = 100; g.save.data.modeMax = { forward: 100, down: 30, up: 1 }; g.save.data.level = 100;
    const c0 = g.save.data.coins;
    g.startLevel(100);
    if (g.rig.fly) g.rig.fly.t = g.rig.fly.T;
    let k = 0; while (g.state !== 'play' && k++ < 900) g.frame();
    g.finishRace();
    k = 0; while (g.state !== 'results' && k++ < 600) g.frame();
    const lines = [...document.querySelectorAll('#resLines .res-line')].map((e) => e.textContent).join(' | ');
    return `milestone: coins +${g.save.data.coins - c0} rewards=${JSON.stringify(g.save.data.modeRewards)} lines="${lines.slice(0, 160)}" eligible=${g.prestige.eligible()}`;
  }));
  // تولد دوباره با کلیک واقعی
  await page.evaluate(() => { window.__game.toMenu(); });
  await page.click('#btnPrestige');
  await page.click('#prestige .btn.primary:not(.close)');
  await page.click('#modalOk');
  await page.waitForTimeout(300);
  out.push(await page.evaluate(() => {
    const g = window.__game, d = g.save.data;
    return `rebirth: prestige=${d.prestige} maxLevel=${d.maxLevel} modeMax=${JSON.stringify(d.modeMax)} mult=${g.prestige.mult()} name="${g.displayName()}" color=${g.displayColor()} screen=${g.ui.screen}`;
  }));
  // کد ذخیره: ساخت، خراب کردن، وارد کردن
  out.push(await page.evaluate(async () => {
    const g = window.__game;
    const code = await g.prestige.exportCode();
    const coins = g.save.data.coins;
    g.save.data.coins = 7;
    const bad = await g.prestige.importCode('OUJSZ:garbage');
    const ok = await g.prestige.importCode(code);
    return `save code: len=${code.length} prefix=${code.slice(0, 6)} bad=${bad} ok=${ok} coinsRestored=${g.save.data.coins === coins} prestige=${g.save.data.prestige} apiKeyKept=${g.save.data.settings.apiKey === ''}`;
  }));
  // تب ذخیره در تنظیمات
  await page.evaluate(() => { const g = window.__game; g.ui.setTab = 'save'; g.ui.openSettings('menu'); g.ui.setTab = 'save'; g.ui.buildSettings(); });
  out.push('save tab buttons: ' + (await page.$$eval('#setBody .btn', (b) => b.map((x) => x.textContent.trim()).join(' | '))));
  console.log(out.join('\n'));
  console.log(logs.length ? logs.join('\n') : 'no page errors');
  await browser.close();
  process.exit(logs.length ? 1 : 0);
})();
