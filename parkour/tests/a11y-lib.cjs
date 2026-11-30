// ابزار مشترک آزمون‌های دسترسی‌پذیری (tests/a11y-*.cjs)
// نشانی بازی: A11Y_URL (پیش‌فرض dist/index.html)، پوشهٔ عکس‌ها: A11Y_SHOTS (اختیاری)
const path = require('path');
const { chromium, devices } = require('playwright');

const URL = process.env.A11Y_URL || 'file://' + path.resolve(__dirname, '../dist/index.html');
const SHOTS = process.env.A11Y_SHOTS || '';
const KEY = 'ouj_parkour_save_v1';

async function launch() {
  return chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
}
// صفحهٔ تازه؛ اگر ذخیره‌ای نیست، settings (و کیفیت کم برای سرعت رندر نرم‌افزاری) نوشته می‌شود
async function open(browser, dev, settings = {}, opts = {}) {
  const ctx = await browser.newContext(dev === 'desktop' ? { viewport: { width: 1280, height: 800 } } : { ...devices[dev] });
  await ctx.addInitScript(([key, st]) => {
    if (localStorage.getItem(key)) return;
    const d = { version: 2, settings: { quality: 'low', lab: { weather: false, godrays: false }, ...st } };
    localStorage.setItem(key, JSON.stringify(d));
  }, [KEY, settings]);
  // پنجرهٔ خودکار جایزهٔ ورود (ماژول progression) با تأخیر باز می‌شود و روی کنترل‌ها می‌افتد
  await ctx.addInitScript(() => setInterval(() => { const o = document.getElementById('progLogin'); if (o && !o.hidden) o.hidden = true; }, 50));
  if (opts.init) await ctx.addInitScript(opts.init);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL);
  await waitMenu(page);
  return { ctx, page, errors };
}
async function waitMenu(page) {
  await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 180000 });
  await page.waitForTimeout(300);
  await closePopups(page);
}
// پنجره‌های خودکار (جایزهٔ ورود، …) که آزمون را می‌پوشانند
const closePopups = (page) => page.evaluate(() => { const o = document.getElementById('progLogin'); if (o) o.hidden = true; });

async function startRace(page) {
  await closePopups(page);
  await page.evaluate(() => window.__game.startLevel(window.__game.save.data.level));
  await page.waitForTimeout(200);
  await page.evaluate(() => { const g = window.__game; if (g.rig.fly) g.rig.fly.t = g.rig.fly.T; const h = document.getElementById('hint'); if (h) h.hidden = true; });
  await page.waitForFunction(() => window.__game.state === 'play', null, { timeout: 120000 });
  await page.waitForTimeout(300);
}
async function finishRace(page) {
  await page.evaluate(() => { window.__game.raceTime = 42.5; window.__game.finishRace(); });
  await page.waitForFunction(() => !document.getElementById('results').hidden, null, { timeout: 90000 });
  await page.waitForTimeout(1200);
}
async function shot(page, name) {
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `a11y-${name}.png`), timeout: 90000 });
}
// دکمه‌های قابل دیدن یک محدوده: روی هم افتاده‌اند؟ وسطشان کلیک‌پذیر است؟ از صفحه بیرون زده‌اند؟
async function checkButtons(page, selector) {
  return page.evaluate((sel) => {
    const els = [...document.querySelectorAll(sel)].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.closest('[hidden]') && getComputedStyle(e).visibility !== 'hidden'; });
    const out = { n: els.length, overlap: [], blocked: [], offscreen: [] };
    const rs = els.map((e) => e.getBoundingClientRect());
    const name = (e) => e.id || e.className || e.tagName;
    for (let i = 0; i < els.length; i++) {
      const r = rs[i];
      if (r.left < -1 || r.right > innerWidth + 1) out.offscreen.push(name(els[i]));
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      if (cy > 0 && cy < innerHeight) {
        const hit = document.elementFromPoint(cx, cy);
        if (!hit || !(hit === els[i] || els[i].contains(hit))) out.blocked.push(`${name(els[i])}→${hit ? name(hit) : 'none'}`);
      }
      for (let j = i + 1; j < els.length; j++) {
        const a = r, b = rs[j];
        if (els[i].contains(els[j]) || els[j].contains(els[i])) continue;
        if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.overlap.push(`${name(els[i])}/${name(els[j])}`);
      }
    }
    return out;
  }, selector);
}
// متن‌های فارسی که هنوز روی صفحه دیده می‌شوند (به‌جز پیام و حباب ربات‌ها که عمداً فارسی می‌مانند)
async function visiblePersian(page) {
  return page.evaluate(() => {
    const out = [];
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) {
      if (!/[ء-يٱ-ۓ]/.test(n.data)) continue;
      const el = n.parentElement;
      if (!el || el.closest('[translate=no],script,style,.tag .bub,.msg.bot,.msg.me,#chatTyping')) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || el.closest('[hidden]') || getComputedStyle(el).visibility === 'hidden') continue;
      out.push(n.data.trim().slice(0, 90));
    }
    return out;
  });
}
function report(name, ok, info) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? ': ' + (typeof info === 'string' ? info : JSON.stringify(info)) : ''}`);
  return ok;
}
module.exports = { launch, open, waitMenu, closePopups, startRace, finishRace, shot, checkButtons, visiblePersian, report, KEY };
