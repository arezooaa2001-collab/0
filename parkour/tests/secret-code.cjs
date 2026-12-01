// آزمون کد مخفی: نوار زرد پایین تنظیمات ← کد ۱۰۰ ← سکهٔ بی‌نهایت و ارتقای کامل؛ کد قدیمی دیگر کار نمی‌کند
// اجرا: node tests/secret-code.cjs [مسیر index.html]
const { chromium } = require('playwright');
const path = require('path');
const file = process.argv[2] || path.resolve(__dirname, '../dist/index.html');
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 900, height: 560 } });
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto('file://' + file);
  await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 120000 });
  await page.evaluate(() => {
    const st = document.createElement('style'); st.textContent = '#progLogin{display:none!important}'; document.head.appendChild(st);
    window.__game.renderer.setAnimationLoop(null);
  });
  const tryCode = async (code) => {
    await page.evaluate(() => { const g = window.__game; g.ui.openSettings('menu'); });
    await page.click('#secretSlot');
    await page.fill('#codeIn', code);
    await page.click('#codeForm button[type=submit]');
    await page.waitForTimeout(200);
    const r = await page.evaluate(() => ({ inf: !!window.__game.save.data.infiniteCoins, msg: document.getElementById('codeMsg').textContent, open: !document.getElementById('codeBox').hidden }));
    if (r.open) await page.evaluate(() => window.__game.ui.closeCodeBox());
    return r;
  };
  const old = await tryCode('152175');
  const wrong = await tryCode('101');
  const fa = await tryCode('۱۰۰');
  const up = await page.evaluate(() => ({ ...window.__game.save.data.upgrades, coin: document.getElementById('menuCoins').textContent }));
  const ok = !old.inf && !wrong.inf && fa.inf && up.coin === '∞' && up.speed === 10 && up.jump === 10 && !errs.length;
  console.log(`${ok ? 'PASS' : 'FAIL'} old=${JSON.stringify(old)} wrong=${JSON.stringify(wrong)} new=${JSON.stringify(fa)} upgrades=${JSON.stringify(up)} errors=${errs.length}`);
  await browser.close();
  process.exit(ok ? 0 : 1);
})();
