// آزمون دکمه‌های لمسی: اندازه، ویرایشگر «جابه‌جا کردن دکمه‌ها» (کشیدن با لمس واقعی)، ماندگاری بعد از بارگذاری دوباره،
// نبودِ هم‌پوشانی، آینهٔ چپ‌دست و سمت جوی‌استیک، «پیش‌فرض»، و کلیک‌پذیر بودن همهٔ کنترل‌های تازهٔ تنظیمات.
// اجرا: node tests/a11y-touch.cjs   (A11Y_URL=http://localhost:4197/index.html برای ساخت آزمایشی)
const { launch, open, waitMenu, closePopups, startRace, shot, checkButtons, report } = require('./a11y-lib.cjs');

const TB = '#tJump, #tSlide, #tTrick, #tGrapple, #tFocus, #socialEmote';
// دکمه‌ها (دایره) با فاصلهٔ کمینه و زیر نوار بالا؟
const circleCheck = (page, sel) => page.evaluate((sel) => {
  // دکمهٔ شکلکِ داخل نوار بالای HUD (صفحهٔ پهن) جزو دکمه‌های لمسی نیست
  const els = [...document.querySelectorAll(sel)].filter((e) => e.getBoundingClientRect().width > 0 && !e.hidden && /fixed|absolute/.test(getComputedStyle(e).position));
  const c = els.map((e) => { const r = e.getBoundingClientRect(); return { id: e.id || e.dataset.k, x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2, top: r.top, l: r.left, rt: r.right, b: r.bottom }; });
  const bad = [];
  for (let i = 0; i < c.length; i++) {
    if (c[i].l < 0 || c[i].rt > innerWidth || c[i].b > innerHeight || c[i].top < 100) bad.push(`out:${c[i].id}`);
    for (let j = i + 1; j < c.length; j++) if (Math.hypot(c[i].x - c[j].x, c[i].y - c[j].y) < c[i].r + c[j].r + 8) bad.push(`${c[i].id}/${c[j].id}`);
  }
  return { n: c.length, bad, pos: Object.fromEntries(c.map((x) => [x.id, [Math.round(x.x), Math.round(x.y)]])) };
}, sel);

async function openCtrl(page) {
  await closePopups(page);
  await page.evaluate(() => { const g = window.__game; g.ui.openSettings('menu'); g.ui.setTab = 'ctrl'; g.ui.buildSettings(); });
  await page.waitForTimeout(150);
}
// هر کنترل را به دید بیاور و ببین وسطش کلیک می‌گیرد
const clickable = (page, sels) => page.evaluate((sels) => {
  const bad = [];
  for (const s of sels) {
    const el = document.querySelector(s);
    if (!el) { bad.push(`missing:${s}`); continue; }
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!hit || !(hit === el || el.contains(hit))) bad.push(`${s}→${hit ? hit.id || hit.className : 'none'}`);
  }
  return bad;
}, sels);

async function drag(page, cdp, from, to, touch) {
  const steps = 10;
  if (!touch) {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let i = 1; i <= steps; i++) await page.mouse.move(from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps);
    await page.mouse.up();
    return;
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from.x, y: from.y, id: 1 }] });
  for (let i = 1; i <= steps; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps, id: 1 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
const center = (page, sel) => page.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }; }, sel);

(async () => {
  const browser = await launch();
  let ok = true;
  for (const dev of (process.env.A11Y_DEVS || 'Pixel 7,Pixel 7 landscape,desktop').split(',')) {
    const touch = dev !== 'desktop';
    const { ctx, page, errors } = await open(browser, dev, { lab: { weather: false, godrays: false }, quality: 'low' }, { init: () => { window.__vib = []; navigator.vibrate = (p) => { window.__vib.push(p); return true; }; } });
    const cdp = touch ? await ctx.newCDPSession(page) : null;
    const t = (name, cond, info) => { ok = report(`${dev} · ${name}`, cond, info) && ok; };
    // کنترل‌های تازه در زبانهٔ کنترل
    await openCtrl(page);
    const tabLabel = await page.evaluate(() => document.querySelector('#setTabs [data-tab=ctrl]').textContent);
    t('tab renamed', tabLabel === 'کنترل و دسترسی‌پذیری', tabLabel);
    const bad = await clickable(page, ['#a11yLang', '#a11yLayoutBtn', '#a11yHaptic', '#a11yHapticTest', '#a11yCb', '#setBody input[aria-label="اندازهٔ متن"]']);
    t('settings controls clickable', !bad.length, bad);
    const rows = await checkButtons(page, '#setBody .row label, #setBody .row select, #setBody .row button, #setBody .row input');
    t('settings rows do not overlap', !rows.overlap.length && !rows.offscreen.length, rows);
    // اندازهٔ دکمه‌ها
    await page.locator('#setBody input[aria-label="اندازهٔ دکمه‌های لمسی"]').fill('1.3');
    const tb = await page.evaluate(() => [window.__game.save.s.btnScale, getComputedStyle(document.documentElement).getPropertyValue('--tb').trim()]);
    t('button size slider', tb[0] === 1.3 && tb[1] === '1.3', tb);
    await page.click('#a11yHapticTest');
    t('haptic test button', (await page.evaluate(() => window.__vib.length)) > 0 || !touch);
    // ویرایشگر چیدمان
    await page.click('#a11yLayoutBtn');
    await page.waitForSelector('#a11yLayout');
    await shot(page, `layout-${dev.replace(/\s+/g, '')}`);
    const W = await page.evaluate(() => [innerWidth, innerHeight]);
    const j0 = await center(page, '#a11yLayout [data-k=jump]');
    t('editor buttons sized', Math.abs(j0.w - 96 * 1.3) < 2, j0);
    const target = { x: Math.round(W[0] * 0.3), y: Math.round(W[1] * 0.55) }; // جای خالی (دور از دکمهٔ شکلک)
    await drag(page, cdp, j0, target, touch);
    const j1 = await center(page, '#a11yLayout [data-k=jump]');
    t('drag moves button', Math.hypot(j1.x - target.x, j1.y - target.y) < 4, { j1, target });
    // دکمهٔ دیگری روی پرش رها شود: باید کنار برود
    const s0 = await center(page, '#a11yLayout [data-k=slide]');
    await drag(page, cdp, s0, j1, touch);
    // و یک دکمه به بالای صفحه (نوار HUD) و بیرون صفحه
    const tr0 = await center(page, '#a11yLayout [data-k=trick]');
    await drag(page, cdp, tr0, { x: W[0] - 2, y: 5 }, touch);
    let cc = await circleCheck(page, '#a11yLayout .a11y-lay-btn');
    t('no overlap after drops (editor)', !cc.bad.length && cc.n >= 5, cc);
    const bar = await checkButtons(page, '#a11yLayout [data-act]');
    t('editor toolbar clickable', !bar.blocked.length && !bar.overlap.length, bar);
    await page.click('#a11yLayout [data-act=save]');
    const saved = await page.evaluate(() => { const g = window.__game; const o = innerWidth >= innerHeight ? 'landscape' : 'portrait'; return { o, lay: g.save.s.touchLayout && g.save.s.touchLayout[o] }; });
    t('layout saved per orientation', !!(saved.lay && saved.lay.jump && saved.lay.slide), saved);
    await page.waitForTimeout(400); // ذخیرهٔ تأخیری
    // بارگذاری دوباره: جای دکمه‌ها می‌ماند
    await page.reload();
    await waitMenu(page);
    await page.evaluate(() => { const g = window.__game; g.save.data.owned.grapple = true; g.save.data.owned.focus = true; g.applyUpgrades(); });
    await startRace(page);
    if (touch) {
      cc = await circleCheck(page, TB);
      const jx = saved.lay.jump[0] * W[0], jy = saved.lay.jump[1] * W[1];
      t('layout persists after reload', Math.hypot(cc.pos.tJump[0] - jx, cc.pos.tJump[1] - jy) < 3, { pos: cc.pos.tJump, want: [Math.round(jx), Math.round(jy)] });
      t('in-game buttons: no overlap, below HUD', !cc.bad.length && cc.n >= 5, cc);
      // دکمه‌های گرد با فاصلهٔ دایره‌ای سنجیده شدند؛ این‌جا فقط کلیک‌پذیری وسط هر دکمه و نوار بالا
      const hud = await checkButtons(page, `${TB}, #btnPause, #btnChat`);
      const top = await checkButtons(page, '#btnPause, #btnChat');
      t('in-game buttons clickable', !hud.blocked.length && !top.overlap.length, { blocked: hud.blocked, top: top.overlap });
      await shot(page, `layout-game-${dev.replace(/\s+/g, '')}`);
      // چپ‌دست: آینه + جوی‌استیک سمت راست
      await page.evaluate(() => { const g = window.__game; g.save.s.leftHanded = true; g.ui.updateTouchButtons(); });
      const m = await circleCheck(page, TB);
      t('left-handed mirrors custom layout', Math.abs(m.pos.tJump[0] - (W[0] - cc.pos.tJump[0])) < 3 && !m.bad.length, m.pos);
      const joy = await page.evaluate(() => {
        const g = window.__game, z = document.getElementById('touchZone');
        const fire = (type, x, id) => { const tt = new Touch({ identifier: id, target: z, clientX: x, clientY: innerHeight * 0.6 }); z.dispatchEvent(new TouchEvent(type, { touches: type === 'touchend' ? [] : [tt], changedTouches: [tt], bubbles: true, cancelable: true })); };
        fire('touchstart', innerWidth * 0.85, 7);
        const right = g.input.joy.active;
        fire('touchend', innerWidth * 0.85, 7);
        fire('touchstart', innerWidth * 0.15, 8);
        const left = g.input.joy.active;
        fire('touchend', innerWidth * 0.15, 8);
        return { lefty: g.input.lefty, right, left };
      });
      t('left-handed joystick on the right', joy.lefty && joy.right && !joy.left, joy);
      await page.evaluate(() => { const g = window.__game; g.save.s.leftHanded = false; g.ui.updateTouchButtons(); });
      // جهت دیگر صفحه چیدمان جدا دارد (پیش‌فرض)
      await page.setViewportSize({ width: W[1], height: W[0] });
      await page.waitForTimeout(300);
      const other = await page.evaluate(() => document.getElementById('tJump').style.left);
      const oc = await circleCheck(page, TB);
      t('other orientation uses its own (default) layout', other === '' && !oc.bad.length, { other, bad: oc.bad });
      await page.setViewportSize({ width: W[0], height: W[1] });
      await page.waitForTimeout(300);
    }
    // «پیش‌فرض»
    await page.evaluate(() => window.__game.toMenu());
    await waitMenu(page);
    await openCtrl(page);
    await page.click('#a11yLayoutBtn');
    await page.click('#a11yLayout [data-act=reset]');
    const reset = await page.evaluate(() => { const g = window.__game; const o = innerWidth >= innerHeight ? 'landscape' : 'portrait'; return !(g.save.s.touchLayout && g.save.s.touchLayout[o]) && document.getElementById('tJump').style.left === ''; });
    t('reset to default', reset);
    await page.click('#a11yLayout [data-act=cancel]');
    t('editor closed', !(await page.$('#a11yLayout')));
    t('no page errors', !errors.length, errors);
    await ctx.close();
  }
  await browser.close();
  process.exit(ok ? 0 : 1);
})();
