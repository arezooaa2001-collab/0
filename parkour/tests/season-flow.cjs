// آزمون مرورگر پاس فصل (Playwright) با ساعت ساختگی:
// نشان قرمز منو، صفحهٔ فصل (تاریخ شمسی، شمارش معکوس)، امتیاز از پایان مسابقه، دریافت طبقه و «دریافت همه»،
// نور انحصاری، رویداد آخر هفته (مسابقهٔ ویژه با قانون ویژه و امتیاز دوبرابر)، محیط فصل روی مراحل عادی،
// پایان فصل (جایزه‌های گرفته‌نشده خودکار) و همپوشانی دکمه‌ها روی Pixel 7 و دسکتاپ.
// اجرا: node tests/season-flow.cjs [url] [shotsDir]
const { chromium, devices } = require('playwright');
const fs = require('fs');

const URL = process.argv[2] || 'http://localhost:4196/index.html';
const SHOTS = process.argv[3] || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let fails = 0;
const check = (ok, msg) => { console.log(ok ? 'ok  ' : 'FAIL', msg); if (!ok) fails++; };
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png` }); };

async function boot(ctxOpts) {
  const browser = await chromium.launch();
  const p = await (await browser.newContext(ctxOpts)).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/GL Driver|WebGL/.test(m.text())) errs.push(m.text()); });
  await p.goto(URL);
  await p.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 180000 });
  await p.evaluate(() => {
    const g = window.__game;
    g.save.s.quality = 'low';
    g.applyQuality();
    // پنجرهٔ جایزهٔ ورود روزانه (ماژول دیگر) جلوی دید عکس‌ها را نگیرد
    const st = document.createElement('style');
    st.textContent = '#progLogin{display:none!important}';
    document.head.appendChild(st);
  });
  return { browser, p, errs };
}
async function clickable(p, sel, label) {
  const r = await p.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return { err: 'missing' };
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const b = el.getBoundingClientRect();
    if (b.width < 30 || b.height < 30) return { err: `too small ${b.width}x${b.height}` };
    const x = b.left + b.width / 2, y = b.top + b.height / 2;
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return { err: 'offscreen' };
    const hit = document.elementFromPoint(x, y);
    return { ok: !!hit && (hit === el || el.contains(hit)), hit: hit ? `${hit.tagName}.${hit.className}#${hit.id}` : 'none', x, y };
  }, sel);
  check(!!r.ok, `${label} clickable${r.ok ? '' : ` (${r.err || r.hit})`}`);
  return r;
}
async function tap(p, sel, label, touch) {
  const r = await clickable(p, sel, label);
  if (!r.ok) return p.evaluate((sel) => document.querySelector(sel) && document.querySelector(sel).click(), sel);
  if (touch) await p.touchscreen.tap(r.x, r.y);
  else await p.mouse.click(r.x, r.y);
}
// ساعت ساختگی: (سال، ماه از ۱، روز، ساعت) به وقت محلی
const setClock = (p, y, m, d, h = 12) => p.evaluate(([y, m, d, h]) => window.__game.season.setClock(() => new Date(y, m - 1, d, h)), [y, m, d, h]);
const info = (p) => p.evaluate(() => { const i = window.__game.season.info(); return { id: i.id, points: i.points, tier: i.tier, claimable: i.claimable, env: i.env, week: i.weekend, claimed: window.__game.save.data.season.claimed.slice(), event: window.__game.save.data.season.event }; });
async function race(p, extra) {
  await p.evaluate((extra) => window.__game.startLevel(5, extra || { kind: 'test', salt: 77, noProgress: true }), extra);
  await p.evaluate(() => { const g = window.__game; g.rig.fly && (g.rig.fly.t = g.rig.fly.T); });
  await p.waitForFunction(() => window.__game.state === 'play', null, { timeout: 120000 });
  await p.evaluate(() => window.__game.finishRace());
  await p.waitForFunction(() => window.__game.state === 'results', null, { timeout: 120000 });
}
const toMenu = (p) => p.evaluate(() => window.__game.toMenu());

(async () => {
  const S = await import('../src/season-logic.js');
  {
    const { browser, p, errs } = await boot({ viewport: { width: 1100, height: 680 } });
    // چهارشنبه ۱۱ آذر ۱۴۰۵ (۲ دسامبر ۲۰۲۶): فصل s8، آخر هفته هنوز نیامده
    await setClock(p, 2026, 12, 2);
    let i = await info(p);
    check(i.id === 's8' && i.env === 'yalda' && !i.week.active && i.week.event.id === 'race', `season s8 yalda, weekend upcoming (${i.id} ${i.env} ${i.week.event.id})`);
    check(i.claimable.includes(1), 'tier 1 is free and claimable');
    check(await p.evaluate(() => document.getElementById('btnSeason').classList.contains('season-has')), 'menu button shows red dot');
    await tap(p, '#btnSeason', 'desktop: menu season button');
    await p.waitForTimeout(300);
    const hero = await p.evaluate(() => document.querySelector('.season-hero').textContent);
    check(/آذر|آبان/.test(hero) && /[۰-۹]/.test(hero), 'season hero shows Jalali dates in Persian digits');
    check(await p.evaluate(() => /پنجشنبه/.test(document.querySelector('.season-week').textContent) && !!document.querySelector('.season-cd-week')), 'weekend card shows upcoming countdown');
    check(await p.evaluate(() => document.querySelectorAll('.season-tier').length === 50), '50 tier cards');
    await shot(p, 'season-screen');
    const c0 = await p.evaluate(() => window.__game.save.data.coins);
    await tap(p, '.season-tier.claim .btn', 'desktop: claim tier 1');
    await p.waitForTimeout(200);
    i = await info(p);
    const c1 = await p.evaluate(() => window.__game.save.data.coins);
    check(i.claimed.includes(1) && c1 >= c0 + 50, `tier 1 claimed (+${c1 - c0} coins)`);
    check(!(await p.evaluate(() => document.getElementById('btnSeason').classList.contains('season-has'))), 'red dot clears after claiming');

    // امتیاز از پایان مسابقه (۲۰ مرحله + ۱۰ برد)
    await race(p);
    i = await info(p);
    check(i.points === 30, `finishing a race gives 30 points (${i.points})`);
    check(await p.evaluate(() => [...document.querySelectorAll('#resLines, #results')].some((e) => /امتیاز فصل/.test(e.textContent))), 'results show season points line');
    // نور انحصاری طبقهٔ ۶
    await p.evaluate(() => window.__game.season.addPoints(600));
    i = await info(p);
    check(i.tier >= 6 && i.claimable.includes(6), `600 points → tier ${i.tier}`);
    await p.evaluate(() => window.__game.season.claim(6));
    check(await p.evaluate(() => window.__game.save.data.owned.lightings.includes('anar')), 'tier 6 grants season-only lighting «شب انار»');
    check(await p.evaluate(() => { const g = window.__game; g.save.s.lighting = 'anar'; return g.lightingPreset().id === 'anar'; }), 'owned season lighting can be used');
    await toMenu(p);
    await p.evaluate(() => window.__game.season.open());
    await p.waitForTimeout(300);
    check(await p.evaluate(() => !!document.querySelector('.season-claimall .btn')), '«claim all» shown for several tiers');
    await tap(p, '.season-claimall .btn', 'desktop: claim all');
    i = await info(p);
    check(i.claimable.length === 0, 'claim all empties the claimable list');

    // پنجشنبه: مسابقهٔ ویژهٔ آخر هفته (جاذبهٔ کم، محیط فصل)
    await setClock(p, 2026, 12, 3, 10);
    await p.evaluate(() => window.__game.season.open());
    await p.waitForTimeout(300);
    check(await p.evaluate(() => document.querySelector('.season-week').classList.contains('on') && /همین حالا/.test(document.querySelector('.season-week').textContent)), 'weekend event live on Thursday');
    check(await p.evaluate(() => document.getElementById('btnSeason').classList.contains('season-has')), 'red dot for the live event race');
    await shot(p, 'season-weekend');
    const before = (await info(p)).points;
    await tap(p, '.season-week-act .btn', 'desktop: start event race');
    await p.waitForTimeout(500);
    const ev = await p.evaluate(() => { const g = window.__game; return { kind: g.kind, theme: g.L.theme.id, mods: g.extras.activeMods }; });
    check(ev.kind === 'seasonEvent' && ev.theme === 'yalda' && ev.mods.includes('lowGravity'), `event race: yalda + lowGravity (${JSON.stringify(ev)})`);
    await p.evaluate(() => { const g = window.__game; g.rig.fly && (g.rig.fly.t = g.rig.fly.T); });
    await p.waitForFunction(() => window.__game.state === 'play', null, { timeout: 120000 });
    await p.waitForTimeout(1500);
    await shot(p, 'season-event-race');
    await p.evaluate(() => window.__game.finishRace());
    await p.waitForFunction(() => window.__game.state === 'results', null, { timeout: 120000 });
    i = await info(p);
    check(i.points - before === 30 + 300 && i.event === i.week.id, `event bonus once (+${i.points - before})`);
    await toMenu(p);
    // پنجشنبهٔ بعد: امتیاز دوبرابر
    await setClock(p, 2026, 12, 10, 10);
    i = await info(p);
    check(i.week.active && i.week.event.id === 'double' && i.week.mult === 2, 'next Thursday is a double-points weekend');
    const b2 = i.points;
    await race(p);
    i = await info(p);
    check(i.points - b2 === 60, `double weekend doubles race points (+${i.points - b2})`);
    await toMenu(p);

    // محیط فصل روی بعضی مراحل عادی
    const lvOn = [...Array(40).keys()].map((k) => k + 1).find((lv) => S.isSeasonLevel(lv, 8));
    const lvOff = [...Array(40).keys()].map((k) => k + 1).find((lv) => !S.isSeasonLevel(lv, 8));
    const th = await p.evaluate(([a, b]) => { const g = window.__game; g.loadLevel(a, 'forward', true); const x = g.L.theme.id; g.loadLevel(b, 'forward', true); const y = g.L.theme.id; g.enterMenu(); return [x, y]; }, [lvOn, lvOff]);
    check(th[0] === 'yalda' && th[1] !== 'yalda', `season environment on level ${lvOn}, not on ${lvOff} (${th})`);

    // پایان فصل: طبقه‌های گرفته‌نشده خودکار داده می‌شوند
    await p.evaluate(() => window.__game.season.addPoints(2000));
    const left = (await info(p)).claimable.length;
    const c2 = await p.evaluate(() => window.__game.save.data.coins);
    await setClock(p, 2026, 12, 20);
    i = await info(p);
    const c3 = await p.evaluate(() => window.__game.save.data.coins);
    check(left > 0 && i.id === 's9' && i.points === 0 && i.claimed.length === 0 && c3 > c2, `rollover auto-grants ${left} tiers (+${c3 - c2} coins) and starts s9 (${i.id})`);
    await toMenu(p);
    await p.waitForTimeout(300);
    check(await p.evaluate(() => [...document.querySelectorAll('#toasts .toast')].some((t) => /فصل ۹ تمام شد/.test(t.textContent))), 'rollover summary toast on menu');
    check(errs.length === 0, `desktop: no page errors ${errs.slice(0, 3).join(' | ')}`);
    await browser.close();
  }
  // ---------- Pixel 7 ----------
  {
    const { browser, p, errs } = await boot({ ...devices['Pixel 7'] });
    await setClock(p, 2026, 12, 3, 10);
    await tap(p, '#btnSeason', 'pixel7: menu season button', true);
    await p.waitForTimeout(400);
    await shot(p, 'season-pixel7');
    await clickable(p, '.season-week-act .btn', 'pixel7: event race button');
    await tap(p, '.season-tier.claim .btn', 'pixel7: claim button', true);
    await p.waitForTimeout(300);
    check((await info(p)).claimed.includes(1), 'pixel7: tier claimed by touch');
    const wide = await p.evaluate(() => document.querySelector('#season .shop-body').scrollWidth <= document.querySelector('#season .shop-body').clientWidth + 1);
    check(wide, 'pixel7: no horizontal overflow in season screen');
    await tap(p, '#season .close', 'pixel7: close season screen', true);
    check(await p.evaluate(() => window.__game.ui.screen === 'menu'), 'pixel7: back to menu');
    check(errs.length === 0, `pixel7: no page errors ${errs.slice(0, 3).join(' | ')}`);
    await browser.close();
  }
  console.log(fails ? `${fails} failed` : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
