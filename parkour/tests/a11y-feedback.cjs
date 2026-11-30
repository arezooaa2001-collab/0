// آزمون الگوهای لرزش (navigator.vibrate و AndroidBridge.vibratePattern با شدت ملایم/قوی/خاموش) و حالت کوررنگی
// (رنگ و نشانهٔ شکلی لیزر، پرچم، سکوی پرشی، سکوی فروریز، نقطه‌های رقبا، مدال، برگشت به رنگ اصلی، فیلتر دالتونیزه).
// اجرا: node tests/a11y-feedback.cjs
const { launch, open, closePopups, startRace, finishRace, shot, report } = require('./a11y-lib.cjs');

// یک رویداد بازیکن را مثل خود بازی صدا بزن و لرزش‌های همان لحظه را برگردان
const fire = (page, code) => page.evaluate(async (code) => {
  const g = window.__game;
  window.__vib = []; window.__ab = [];
  await new Promise((r) => setTimeout(r, 450)); // پایان الگوی قبلی
  new Function('g', code)(g);
  await new Promise((r) => setTimeout(r, 0));
  return { web: window.__vib.slice(), ab: window.__ab.slice() };
}, code);
const EVENTS = {
  jump: "g.player.events.onJump('ground')",
  doubleJump: "g.player.events.onJump('double')",
  hardLanding: 'g.player.events.onLand(30, 6)',
  knock: 'g.player.events.onKnock()',
  trickPerfect: 'g.player.events.onTrickLand(true, 2, 1)',
  checkpoint: "g.emit('checkpoint', g.L.platforms.find((p) => p.kind === 'checkpoint') || {})",
  finishWin: "g.emit('finish', { win: true, rank: 1 })",
};
const hex = (c) => '#' + [c.r, c.g, c.b].map((v) => Math.round(Math.min(1, v) * 255).toString(16).padStart(2, '0')).join('');
// رنگ (بدون ضریب درخشش) به شکل نسبت‌های r:g:b
const norm = (c) => { const m = Math.max(c.r, c.g, c.b) || 1; return { r: c.r / m, g: c.g / m, b: c.b / m }; };
const near = (a, b, e = 0.08) => Math.abs(a.r - b.r) < e && Math.abs(a.g - b.g) < e && Math.abs(a.b - b.b) < e;
const fromHex = (h) => norm({ r: parseInt(h.slice(1, 3), 16) / 255, g: parseInt(h.slice(3, 5), 16) / 255, b: parseInt(h.slice(5, 7), 16) / 255 });

const probe = (page) => page.evaluate(() => {
  const g = window.__game, C = g.course;
  const c = (col) => col && { r: col.r, g: col.g, b: col.b };
  const laser = C.hazards.find((h) => h.type === 'laser');
  const cpId = Object.keys(C.checkpointVis)[0];
  const cp = C.checkpointVis[cpId];
  return {
    laser: laser && c(laser.beams[0].material.color), laserMap: !!(laser && laser.beams[0].material.map),
    cpRing: c(cp.ringMat.color), cpFlag: c(cp.flagMat.color), cpMap: !!cp.flagMat.map, cpActive: cp.active,
    bounce: C.mats.bounce && c(C.mats.bounce.color), bounceMap: !!(C.mats.bounce && C.mats.bounce.map),
    crumble: c(C.mats.crumble.emissive),
    vision: g.extras && g.extras.hl ? c(g.extras.hl[0].material.color) : null,
    dots: [...document.querySelectorAll('#raceBar .race-dot:not(.me)')].map((d) => d.dataset.l || ''),
    cb: document.body.classList.contains('a11y-cb'),
  };
});

(async () => {
  const browser = await launch();
  let ok = true;
  const t = (name, cond, info) => { ok = report(name, cond, info) && ok; };

  // ---------- لرزش: مرورگر ----------
  {
    const { ctx, page, errors } = await open(browser, 'Pixel 7', {}, { init: () => { window.__vib = []; navigator.vibrate = (p) => { window.__vib.push(p); return true; }; } });
    await startRace(page);
    const got = {};
    for (const [k, code] of Object.entries(EVENTS)) got[k] = (await fire(page, code)).web;
    t('haptics: one vibration per event', Object.values(got).every((v) => v.length === 1), got);
    const pats = Object.values(got).map((v) => JSON.stringify(v[0]));
    t('haptics: distinct pattern per event', new Set(pats).size === pats.length, Object.fromEntries(Object.keys(got).map((k, i) => [k, pats[i]])));
    t('haptics: jump is a light tick, double jump a double tick', got.jump[0].length === 1 && got.jump[0][0] < 15 && got.doubleJump[0].length === 3, [got.jump, got.doubleJump]);
    // ملایم: لرزش‌ها کوتاه‌تر
    await page.evaluate(() => { window.__game.save.s.hapticLevel = 'light'; });
    const light = (await fire(page, EVENTS.knock)).web[0];
    t('haptics: light intensity shortens buzzes', light[0] < got.knock[0][0] && light[1] === got.knock[0][1], { strong: got.knock[0], light });
    await page.evaluate(() => { window.__game.save.s.haptics = false; });
    t('haptics: off sends nothing', !(await fire(page, EVENTS.knock)).web.length);
    // تنظیم از زبانهٔ کنترل (سازگار با haptics قدیمی)
    await page.evaluate(() => { const g = window.__game; g.pause(); g.ui.openSettings('pause'); g.ui.setTab = 'ctrl'; g.ui.buildSettings(); });
    t('haptics select shows off', (await page.$eval('#a11yHaptic', (s) => s.value)) === 'off');
    await page.selectOption('#a11yHaptic', 'strong');
    const st = await page.evaluate(() => [window.__game.save.s.haptics, window.__game.save.s.hapticLevel]);
    t('haptics select → strong', st[0] === true && st[1] === 'strong', st);
    t('no page errors (haptics web)', !errors.length, errors);
    await ctx.close();
  }
  // ---------- لرزش: پل اندروید با شدت ----------
  {
    const { ctx, page, errors } = await open(browser, 'Pixel 7', {}, { init: () => { window.__ab = []; window.AndroidBridge = { vibratePattern: (csv) => { window.__ab.push(csv); return true; }, vibrate: () => {} }; } });
    await startRace(page);
    const k = (await fire(page, EVENTS.knock)).ab;
    t('android: vibratePattern csv with pause first and amplitude', k.length === 1 && /^0,80:255,35,90:255$/.test(k[0]), k);
    await page.evaluate(() => { window.__game.save.s.hapticLevel = 'light'; });
    const l = (await fire(page, EVENTS.checkpoint)).ab;
    t('android: light uses lower amplitude', l.length === 1 && /:90/.test(l[0]) && !/:255/.test(l[0]), l);
    const legacy = await page.evaluate(async () => { window.__ab = []; await new Promise((r) => setTimeout(r, 450)); window.__game.haptic([0, 20, 30, 20]); await new Promise((r) => setTimeout(r, 0)); return window.__ab; });
    t('android: legacy game.haptic arrays still work', legacy.length === 1 && legacy[0].startsWith('20,'), legacy);
    t('no page errors (android)', !errors.length, errors);
    await ctx.close();
  }
  // ---------- کوررنگی ----------
  {
    const { ctx, page, errors } = await open(browser, 'Pixel 7');
    const go = async () => {
      await closePopups(page);
      await page.evaluate(() => window.__game.startLevel(29, { salt: 0 }));
      await page.waitForTimeout(200);
      await page.evaluate(() => { const g = window.__game; if (g.rig.fly) g.rig.fly.t = g.rig.fly.T; });
      await page.waitForFunction(() => window.__game.state === 'play', null, { timeout: 120000 });
      await page.waitForTimeout(200);
    };
    await go();
    const base = await probe(page);
    t('course has lasers, checkpoints, bounce pads', !!(base.laser && base.cpRing && base.bounce), base);
    await page.evaluate(() => window.__game.toMenu());
    await page.waitForFunction(() => window.__game.state === 'menu');
    await closePopups(page);
    await page.evaluate(() => { const g = window.__game; g.ui.openSettings('menu'); g.ui.setTab = 'ctrl'; g.ui.buildSettings(); });
    await page.selectOption('#a11yCb', 'deutan');
    const sw = '#setBody button[aria-label^="فیلتر اصلاح رنگ"]';
    t('filter switch appears for colorblind mode', !!(await page.$(sw)));
    await page.click(sw);
    const fOn = await page.evaluate(() => [window.__game.save.s.cbFilter, document.getElementById('game').style.filter]);
    await page.click(sw);
    const fOff = await page.evaluate(() => [window.__game.save.s.cbFilter, document.getElementById('game').style.filter]);
    t('filter switch toggles the canvas filter', fOn[0] === true && /a11yDalton/.test(fOn[1]) && fOff[0] === false && !fOff[1], { fOn, fOff });
    await page.evaluate(() => window.__game.ui.back());
    await go();
    let d = await probe(page);
    t('deutan: lasers amber + dashed', near(norm(d.laser), fromHex('#ffb000')) && d.laserMap, { laser: hex(norm(d.laser)), base: hex(norm(base.laser)) });
    t('deutan: checkpoint idle blue', near(norm(d.cpRing), fromHex('#3d8bff')), hex(norm(d.cpRing)));
    t('deutan: bounce pad cyan + chevron', near(norm(d.bounce), fromHex('#3de1ff')) && d.bounceMap, hex(norm(d.bounce)));
    t('deutan: crumble warning orange', near(norm(d.crumble), fromHex('#ff9d00')), hex(norm(d.crumble)));
    t('deutan: runner vision not red', d.vision && near(norm(d.vision), fromHex('#4dc3ff')), d.vision && hex(norm(d.vision)));
    t('deutan: rival dots get initials', d.cb && d.dots.length >= 6 && d.dots.every((x) => x), d.dots);
    // گرفتن پرچم مثل خود بازی: اول رویداد، بعد activateCheckpoint
    await page.evaluate(async () => {
      const g = window.__game, id = Object.keys(g.course.checkpointVis)[0];
      const p = g.L.platforms.find((x) => String(x.id) === String(id));
      g.emit('checkpoint', p); g.course.activateCheckpoint(p.id);
      await Promise.resolve();
    });
    d = await probe(page);
    t('deutan: taken checkpoint yellow + check mark', d.cpActive && near(norm(d.cpFlag), fromHex('#ffd23d')) && d.cpMap, { flag: hex(norm(d.cpFlag)), map: d.cpMap });
    await shot(page, 'cb-deutan-hud');
    // فیلتر دالتونیزه و هزینهٔ fps (رندر نرم‌افزاری؛ فقط مقایسهٔ نسبی)
    const fps = async () => page.evaluate(async () => { const g = window.__game; let s = 0, n = 0; for (let i = 0; i < 16; i++) { await new Promise((r) => setTimeout(r, 250)); s += g.fps; n++; } return Math.round((s / n) * 10) / 10; });
    const f0 = await fps();
    await page.evaluate(() => { const g = window.__game; g.save.s.cbFilter = true; g.a11y.color.apply(); });
    const filt = await page.evaluate(() => [document.getElementById('game').style.filter, (document.querySelector('#a11yDaltonSvg feColorMatrix') || {}).getAttribute && document.querySelector('#a11yDaltonSvg feColorMatrix').getAttribute('values')]);
    const f1 = await fps();
    t('daltonize filter on canvas', /a11yDalton/.test(filt[0]) && filt[1].split(' ').length === 20, { filt, fpsOff: f0, fpsOn: f1 });
    await page.evaluate(() => { const g = window.__game; g.save.s.cbFilter = false; g.a11y.color.apply(); });
    await finishRace(page);
    const mc = await page.$eval('.medal-badge', (e) => getComputedStyle(e).getPropertyValue('--mc').trim());
    t('deutan: medal colors from safe palette', ['#a8642c', '#e6edf5', '#ffd400', '#4da6ff', '#d77bff'].includes(mc), mc);
    // تریتان، بعد برگشت به حالت عادی
    await page.evaluate(() => { const g = window.__game; g.save.s.colorblind = 'tritan'; g.a11y.color.apply(); });
    d = await probe(page);
    t('tritan: checkpoint taken pink, bounce orange', near(norm(d.cpFlag), fromHex('#ff3d8b')) && near(norm(d.bounce), fromHex('#ff8a3d')), { flag: hex(norm(d.cpFlag)), bounce: hex(norm(d.bounce)) });
    await page.evaluate(() => { const g = window.__game; g.save.s.colorblind = 'none'; g.a11y.color.apply(); });
    d = await probe(page);
    t('none: original colors restored', near(norm(d.laser), norm(base.laser), 0.02) && !d.laserMap && near(norm(d.bounce), norm(base.bounce), 0.02) && !d.bounceMap && !d.cpMap && near(norm(d.cpFlag), fromHex('#4dff8a')) && !d.cb,
      { laser: hex(norm(d.laser)), bounce: hex(norm(d.bounce)), flag: hex(norm(d.cpFlag)) });
    const mc2 = await page.evaluate(() => { const g = window.__game; g.ui.results({ level: 1, modeName: '', rank: 1, total: 7, time: 40, falls: 0, coins: 0, base: 0, mult: 1, picked: 0, lines: [], standings: [], summary: { medal: 2, stars: [true, false, false], times: { gold: 1, diamond: 1, dev: 1 } } }); return getComputedStyle(document.querySelector('.medal-badge')).getPropertyValue('--mc').trim(); });
    t('none: medal colors restored', mc2 === '#ffc93d', mc2);
    t('no page errors (colorblind)', !errors.length, errors);
    await ctx.close();
  }
  await browser.close();
  process.exit(ok ? 0 : 1);
})();
