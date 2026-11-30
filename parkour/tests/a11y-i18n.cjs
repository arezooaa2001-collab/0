// آزمون زبان انگلیسی: انتخاب «English» در تنظیمات، چینش چپ‌به‌راست، نبودِ متن فارسی در مسیرهای اصلی
// (منو، همهٔ زبانه‌های تنظیمات، فروشگاه، مراحل، HUD، توقف، نتایج)، رقم لاتین، و برگشت کامل به فارسی بدون بارگذاری.
// صفحه‌های ماژول‌های دیگر (ردیف ابزار منو) فقط گزارش می‌شوند. عکس‌ها: A11Y_SHOTS=<پوشه>
// اجرا: node tests/a11y-i18n.cjs
const { launch, open, closePopups, startRace, finishRace, shot, visiblePersian, report } = require('./a11y-lib.cjs');

const latinNodes = (page) => page.evaluate(() => {
  let n = 0;
  const w = document.createTreeWalker(document.getElementById('ui'), NodeFilter.SHOW_TEXT);
  for (let x; (x = w.nextNode());) if (/[A-Za-z]{3,}/.test(x.data) && x.parentElement && x.parentElement.getBoundingClientRect().width && !x.parentElement.closest('[hidden],[translate=no]')) n++;
  return n;
});

(async () => {
  const browser = await launch();
  let ok = true;
  for (const dev of (process.env.A11Y_DEVS || 'Pixel 7,Pixel 7 landscape,desktop').split(',')) {
    const tag = dev.replace(/\s+/g, '');
    const t = (name, cond, info) => { ok = report(`${dev} · ${name}`, cond, info) && ok; };
    const { ctx, page, errors } = await open(browser, dev);
    const faMenu = await page.evaluate(() => [document.getElementById('playLabel').textContent, document.getElementById('btnLevels').textContent]);
    const latin0 = await latinNodes(page);
    // انتخاب زبان از تنظیمات
    await page.evaluate(() => { const g = window.__game; g.ui.openSettings('menu'); g.ui.setTab = 'ctrl'; g.ui.buildSettings(); });
    await page.selectOption('#a11yLang', 'en');
    const dir = await page.evaluate(() => [document.documentElement.lang, document.documentElement.dir, getComputedStyle(document.body).direction, document.querySelector('#setTabs [data-tab=ctrl]').textContent, document.title]);
    t('switch to English (lang/dir/LTR)', dir[0] === 'en' && dir[1] === 'ltr' && dir[2] === 'ltr' && dir[3] === 'Controls & accessibility' && dir[4] === 'Ouj Parkour', dir);
    const left = {};
    const collect = async (name) => { const v = await visiblePersian(page); if (v.length) left[name] = v; };
    for (const tab of ['mode', 'light', 'color', 'gfx', 'ctrl', 'ai', 'save', 'lab']) {
      await page.click(`#setTabs [data-tab=${tab}]`);
      await page.waitForTimeout(60);
      await closePopups(page);
      await collect(`settings/${tab}`);
    }
    await page.click('#setTabs [data-tab=ctrl]');
    await shot(page, `en-${tag}-settings`);
    await page.evaluate(() => window.__game.ui.back());
    await closePopups(page);
    await collect('menu');
    await shot(page, `en-${tag}-menu`);
    const digits = await page.evaluate(() => document.getElementById('playLabel').textContent);
    t('Latin digits', /^Start level \d+$/.test(digits), digits);
    for (const [btn, name] of [['#btnShop', 'shop'], ['#btnLevels', 'levels'], ['#btnMods', 'mods'], ['#btnNews', 'news']]) {
      await page.click(btn);
      await page.waitForTimeout(80);
      if (name === 'shop') for (const tb of ['up', 'moves', 'outfit']) { await page.click(`#shopTabs [data-tab=${tb}]`); await collect(`shop/${tb}`); }
      else await collect(name);
      await page.evaluate(() => window.__game.ui.back());
      await closePopups(page);
    }
    // صفحه‌های ماژول‌های دیگر (فقط گزارش)
    const extra = {};
    const ids = await page.$$eval('#menuExtra button', (bs) => bs.map((b) => b.id).filter(Boolean));
    for (const id of ids) {
      try {
        await page.evaluate((id) => document.getElementById(id).click(), id);
        await page.waitForTimeout(150);
        const v = await visiblePersian(page);
        if (v.length) extra[id] = v.slice(0, 6);
        await page.evaluate(() => { const g = window.__game; if (g.overlay && g.overlay.close) g.overlay.close(); if (g.state === 'menu') g.ui.back(); else g.toMenu(); });
        await page.waitForFunction(() => window.__game.state === 'menu' && window.__game.ui.screen === 'menu', null, { timeout: 30000 });
      } catch (e) {
        extra[id] = `(could not return to the menu: ${e.message.split('\n')[0]})`;
        await page.evaluate(() => { const g = window.__game; g.overlay = null; g.toMenu(); }).catch(() => {});
        await page.waitForTimeout(500);
      }
      await closePopups(page);
    }
    // مسابقه
    await startRace(page);
    await collect('hud');
    await shot(page, `en-${tag}-hud`);
    await page.evaluate(() => window.__game.pause());
    await collect('pause');
    await page.evaluate(() => window.__game.resume());
    await finishRace(page);
    await collect('results');
    await shot(page, `en-${tag}-results`);
    t('no Persian left in main flows', !Object.keys(left).length, left);
    report(`${dev} · (info) other modules' screens with Persian`, true, extra);
    // برگشت به فارسی
    await page.evaluate(() => window.__game.toMenu());
    await page.waitForFunction(() => window.__game.state === 'menu');
    await closePopups(page);
    await page.evaluate(() => { const g = window.__game; g.ui.openSettings('menu'); g.ui.setTab = 'ctrl'; g.ui.buildSettings(); });
    await page.selectOption('#a11yLang', 'fa');
    const back = await page.evaluate(() => [document.documentElement.dir, getComputedStyle(document.body).direction, document.querySelector('#setTabs [data-tab=ctrl]').textContent]);
    await page.evaluate(() => window.__game.ui.back());
    await closePopups(page);
    const faMenu2 = await page.evaluate(() => [document.getElementById('playLabel').textContent, document.getElementById('btnLevels').textContent]);
    const latin1 = await latinNodes(page);
    t('switch back restores Persian', back[0] === 'rtl' && back[1] === 'rtl' && back[2] === 'کنترل و دسترسی‌پذیری' && faMenu2[1] === faMenu[1] && /^شروع مرحله [۰-۹]+$/.test(faMenu2[0]) && latin1 <= latin0, { back, faMenu, faMenu2, latin0, latin1 });
    const miss = await page.evaluate(() => [...window.__game.a11y.i18n.translator.missing]);
    report(`${dev} · (info) runtime strings without translation (bot chat stays Persian)`, true, miss.slice(0, 30));
    t('no page errors', !errors.length, errors);
    await ctx.close();
  }
  await browser.close();
  process.exit(ok ? 0 : 1);
})();
