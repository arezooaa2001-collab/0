// آزمون اندازهٔ متن: در ۱۴۰٪ (و ۸۵٪) منو، تنظیمات، HUD، توقف و نتایج روی Pixel 7 عمودی/افقی و کامپیوتر
// سرریز افقی ندارند و دکمه‌ها روی هم نمی‌افتند؛ اسلایدر «اندازهٔ متن» هم مقدار را اعمال می‌کند.
// اجرا: node tests/a11y-text.cjs
const { launch, open, closePopups, startRace, finishRace, shot, checkButtons, report } = require('./a11y-lib.cjs');

// سرریز افقی صفحه یا یک ظرف
const overflow = (page, sels) => page.evaluate((sels) => {
  const bad = [];
  if (document.documentElement.scrollWidth > innerWidth + 1) bad.push(`page:${document.documentElement.scrollWidth}`);
  for (const s of sels) for (const el of document.querySelectorAll(s)) {
    const r = el.getBoundingClientRect();
    if (!r.width || el.closest('[hidden]')) continue;
    if (el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflowX !== 'auto') bad.push(`${s}:${el.scrollWidth}>${el.clientWidth}`);
    if (r.left < -1 || r.right > innerWidth + 1) bad.push(`${s}:out ${Math.round(r.left)}..${Math.round(r.right)}`);
  }
  return bad;
}, sels);

(async () => {
  const browser = await launch();
  let ok = true;
  for (const dev of (process.env.A11Y_DEVS || 'Pixel 7,Pixel 7 landscape,desktop').split(',')) {
    const tag = dev.replace(/\s+/g, '');
    const t = (name, cond, info) => { ok = report(`${dev} · ${name}`, cond, info) && ok; };
    const { ctx, page, errors } = await open(browser, dev, { textScale: 1.4 });
    const fs = await page.$eval('#btnSettings', (e) => parseFloat(getComputedStyle(e).fontSize));
    t('140% scales UI text', Math.abs(fs - 21) < 0.5, fs);
    await closePopups(page);
    await shot(page, `text140-${tag}-menu`);
    const m = await checkButtons(page, '#menu .menu-buttons > .btn, #menu .menu-grid:not(#menuExtra) > .btn, #menu .mode-chip, #menu .topbar .pill, #btnMenuChat');
    // ردیف ابزار ماژول‌ها (#menuExtra) روی گوشی عمداً افقی اسکرول می‌شود
    const mo = await overflow(page, ['#menu .menu-main', '#menu .menu-buttons', '#menu .btn:not(#menuExtra .btn)', '#menuExtra']);
    t('menu: no overlap / overflow', !m.overlap.length && !m.offscreen.length && !mo.length, { m, mo });
    // تنظیمات (همهٔ زبانه‌ها)
    await page.evaluate(() => window.__game.ui.openSettings('menu'));
    const so = [];
    for (const tab of ['mode', 'light', 'color', 'gfx', 'ctrl', 'ai', 'save', 'lab']) {
      await page.evaluate((tab) => { const g = window.__game; g.ui.setTab = tab; g.ui.buildSettings(); }, tab);
      so.push(...(await overflow(page, ['#settings .panel', '#setBody .row', '#setBody .item'])).map((x) => `${tab}:${x}`));
    }
    await page.evaluate(() => { const g = window.__game; g.ui.setTab = 'ctrl'; g.ui.buildSettings(); });
    await shot(page, `text140-${tag}-settings`);
    t('settings: no horizontal overflow', !so.length, so);
    // اسلایدر اندازهٔ متن ← ۸۵٪
    await page.locator('#setBody input[aria-label="اندازهٔ متن"]').fill('0.85');
    const v = await page.evaluate(() => [window.__game.save.s.textScale, getComputedStyle(document.documentElement).getPropertyValue('--a11y-ts').trim(), parseFloat(getComputedStyle(document.getElementById('btnSettings')).fontSize)]);
    t('text size slider applies 85%', v[0] === 0.85 && v[1] === '0.85' && Math.abs(v[2] - 12.75) < 0.5, v);
    await page.locator('#setBody input[aria-label="اندازهٔ متن"]').fill('1.4');
    await page.evaluate(() => window.__game.ui.back());
    // HUD، توقف، نتایج
    await startRace(page);
    await shot(page, `text140-${tag}-hud`);
    const h = await checkButtons(page, '#hud .hud-level, #hud .hud-coins, #hud .hud-center, #hud .hud-rank, #btnChat, #btnPause, #hud .flowbar, #hud .medal-target');
    t('HUD: no overlap / offscreen', !h.overlap.length && !h.offscreen.length, h);
    await page.evaluate(() => window.__game.pause());
    const p = await checkButtons(page, '#pause .card > .btn, #pauseExtra .btn');
    const po = await overflow(page, ['#pause .card']);
    t('pause: no overlap / overflow', !p.overlap.length && !p.offscreen.length && !po.length, { p, po });
    await page.evaluate(() => window.__game.resume());
    await finishRace(page);
    await shot(page, `text140-${tag}-results`);
    const ALL = '#results .res-buttons .btn, #resExtra .btn, #results .res-stats > div, #results .medal-badge';
    const sticky = await page.evaluate(() => getComputedStyle(document.querySelector('#results .res-buttons')).position === 'sticky');
    let r;
    if (!sticky) r = await checkButtons(page, ALL);
    else {
      // با سکوی قهرمانی، ردیف دکمه‌ها ته کارت می‌چسبد و بقیهٔ کارت عمداً زیرش اسکرول می‌شود:
      // دکمه‌ها نباید روی هم بیفتند، و هر آمار/دکمهٔ دیگر وقتی به آن اسکرول شد باید دیده و لمس شود.
      r = await checkButtons(page, '#results .res-buttons .btn, #results .medal-badge');
      r.blocked.push(...(await page.evaluate(() => {
        const bad = [];
        for (const e of document.querySelectorAll('#resExtra .btn, #results .res-stats > div')) {
          if (e.closest('[hidden]') || !e.getBoundingClientRect().width) continue;
          e.scrollIntoView({ block: 'center' });
          const b = e.getBoundingClientRect();
          const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
          if (!hit || !(hit === e || e.contains(hit))) bad.push(`${e.id || e.className || e.tagName}→${hit ? hit.id || hit.className || hit.tagName : 'none'}`);
        }
        document.querySelector('#results .card').scrollTop = 0;
        return bad;
      })));
    }
    const ro = await overflow(page, ['#results .card', '#results .res-stats', '#results .pod']);
    t('results: no overlap / overflow', !r.overlap.length && !r.offscreen.length && !r.blocked.length && !ro.length, { r, ro, sticky });
    t('no page errors', !errors.length, errors);
    await ctx.close();
  }
  await browser.close();
  process.exit(ok ? 0 : 1);
})();
