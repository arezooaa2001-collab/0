// آزمون مرورگر حالت داستانی و محیط‌های ایرانی (Playwright):
// صفحهٔ داستان، میان‌پرده (تایپ، جلو رفتن با لمس، رد کردن)، مرحلهٔ ۱ → مرحلهٔ بعد، رویارویی پایانی هر سه نوع،
// پایان فصل (میان‌پرده، کارت جایزه، لباس، آمار)، عکس از محیط‌های ایرانی و محیط‌های فصل، و همپوشانی دکمه‌ها روی Pixel 7 و دسکتاپ.
// اجرا: node build.mjs --out <dir> && python3 -m http.server 4196 -d <dir>  سپس  node tests/story-flow.cjs [url] [shotsDir]
const { chromium, devices } = require('playwright');
const fs = require('fs');

const URL = process.argv[2] || 'http://localhost:4196/index.html';
const SHOTS = process.argv[3] || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let fails = 0;
const check = (ok, msg) => { console.log(ok ? 'ok  ' : 'FAIL', msg); if (!ok) fails++; };

async function boot(ctxOpts) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext(ctxOpts);
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/GL Driver|WebGL/.test(m.text())) errs.push(m.text()); });
  await p.goto(URL);
  await p.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 180000 });
  await p.evaluate(() => { const g = window.__game; g.save.s.quality = 'low'; g.applyQuality(); });
  // پنجرهٔ جایزهٔ ورود روزانه ۹۰۰ میلی‌ثانیه بعد از منو باز می‌شود
  await p.waitForTimeout(1500);
  await closeLogin(p);
  return { browser, p, errs };
}
const closeLogin = (p) => p.evaluate(() => { const b = document.querySelector('#progLogin [data-act="closeLogin"]'); if (b && !document.getElementById('progLogin').hidden) b.click(); });
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png` }); };
// دکمه دیده می‌شود و روی مرکزش چیز دیگری نیست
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
const state = (p) => p.evaluate(() => window.__game.state);
async function skipFly(p) {
  await p.evaluate(() => { const g = window.__game; g.rig.fly && (g.rig.fly.t = g.rig.fly.T); });
  await p.waitForFunction(() => window.__game.state === 'play', null, { timeout: 120000 });
}
async function finish(p) {
  await p.evaluate(() => window.__game.finishRace());
  await p.waitForFunction(() => window.__game.state === 'results', null, { timeout: 120000 });
  await p.waitForTimeout(300);
}

(async () => {
  // ---------- دسکتاپ: جریان کامل ----------
  {
    const { browser, p, errs } = await boot({ viewport: { width: 1100, height: 680 } });
    await tap(p, '#btnStory', 'desktop: menu story button');
    await p.waitForTimeout(300);
    check(await p.evaluate(() => document.getElementById('story').classList.contains('show')), 'story screen opens');
    check(await p.evaluate(() => document.querySelectorAll('.story-ch').length === 5 && document.querySelectorAll('.story-ch.locked').length === 4), '5 chapter cards, 4 locked');
    await shot(p, 'story-screen');
    await tap(p, '.story-ch .story-acts .btn', 'desktop: chapter 1 start');
    await p.waitForTimeout(500);
    check(await p.evaluate(() => { const c = window.__game.story.cutscene; return !!c && window.__game.state === 'intro' && window.__game.L.theme.id === 'persia1'; }), 'chapter 1 starts with intro cutscene in persia1');
    await p.waitForTimeout(3500);
    await p.mouse.click(550, 300); // کارت عنوان → خط اول
    await p.waitForTimeout(1200);
    const typed = await p.evaluate(() => document.querySelector('.story-text').textContent.length);
    check(typed > 0, `dialogue types out (${typed} chars)`);
    await p.mouse.click(550, 300);
    await p.waitForTimeout(200);
    const full = await p.evaluate(() => { const c = window.__game.story.cutscene; return c && c.lineDone(); });
    check(full, 'tap completes the line');
    await shot(p, 'story-cutscene');
    await tap(p, '.story-skip', 'desktop: cutscene skip');
    await p.waitForTimeout(500);
    check(await p.evaluate(() => !window.__game.story.cutscene && !document.body.classList.contains('story-cine-on')), 'skip ends cutscene');
    await skipFly(p);
    check(await p.evaluate(() => document.getElementById('hudLevel').textContent.includes('فیروزه‌شهر')), 'HUD shows story label');
    await finish(p);
    check(await p.evaluate(() => window.__game.story.progress().done.includes('ch1:0')), 'level 1 marked done');
    check(await p.evaluate(() => document.getElementById('resLevel').textContent.includes('کاشی‌های خاموش')), 'results header shows chapter');
    check(await p.evaluate(() => [...document.querySelectorAll('#resExtra .btn')].some((b) => b.textContent.includes('داستان'))), 'results has story button');
    await tap(p, '#rNext', 'desktop: results next');
    await p.waitForTimeout(500);
    check(await p.evaluate(() => { const g = window.__game; return g.levelExtra && g.levelExtra.story && g.levelExtra.story.li === 1 && !g.story.cutscene; }), 'next → story level 2 without cutscene');

    // رویارویی پایانی فصل ۱ (نگهبان)
    await p.evaluate(() => { const s = window.__game.story.progress(); s.done = ['ch1:0', 'ch1:1', 'ch1:2', 'ch1:3', 'ch1:4']; });
    const coins0 = await p.evaluate(() => window.__game.save.data.coins);
    await p.evaluate(() => window.__game.story.play(0, 5));
    await p.waitForTimeout(800);
    check(await p.evaluate(() => { const c = window.__game.story.cutscene; return !!c && !!c.o.boss && c.o.boss.kind === 'guardian'; }), 'boss intro cutscene previews the guardian');
    await p.waitForTimeout(3300);
    await p.mouse.click(550, 300);
    await p.waitForTimeout(1500);
    await shot(p, 'boss-guardian-intro');
    await p.evaluate(() => window.__game.story.cutscene.finish());
    await skipFly(p);
    const boss = await p.evaluate(() => {
      const g = window.__game, b = g.extras.boss;
      if (!b) return null;
      for (let i = 0; i < 80; i++) b.update(0.1);
      return { kind: b.kind, active: b.active, s: b.s, visible: b.group.visible };
    });
    check(!!boss && boss.kind === 'guardian' && boss.active && boss.visible && boss.s > -28, `guardian chases (${JSON.stringify(boss)})`);
    await p.waitForTimeout(1500);
    await shot(p, 'boss-guardian-chase');
    // گرفتن بازیکن → برگشت به پرچم
    const caught = await p.evaluate(() => { const g = window.__game, b = g.extras.boss; b.s = b.playerS(); b.update(0.016); return g.respawning; });
    check(caught, 'guardian catching the player respawns at checkpoint');
    await p.waitForTimeout(1200);
    await finish(p);
    await p.waitForTimeout(800);
    check(await p.evaluate(() => !!window.__game.story.cutscene), 'boss win plays outro cutscene');
    await p.evaluate(() => window.__game.story.cutscene.finish());
    await p.waitForTimeout(400);
    check(await p.evaluate(() => !!document.querySelector('.story-card')), 'chapter reward card shown');
    await shot(p, 'story-chapter-card');
    const rw = await p.evaluate(() => { const d = window.__game.save.data; return { coins: d.coins, outfit: d.owned.outfits.includes('story1'), stat: d.stats2.storyChapters, rewarded: window.__game.story.progress().rewarded }; });
    check(rw.coins >= coins0 + 300 && rw.outfit && rw.stat === 1 && rw.rewarded.includes('ch1'), `chapter rewards granted (${JSON.stringify(rw)})`);
    await tap(p, '.story-card-btns .btn', 'desktop: wear outfit');
    check(await p.evaluate(() => window.__game.save.s.outfit === 'story1'), 'reward outfit worn');
    await tap(p, '.story-card-btns .btn:last-child', 'desktop: close card');
    check(await p.evaluate(() => !document.querySelector('.story-card') && !document.getElementById('results').hidden), 'card closes back to results');

    // دو نوع دیگر رویارویی: گردباد (فصل ۲) و فروریختن پل (فصل ۴)
    for (const [ci, kind] of [[1, 'storm'], [3, 'collapse'], [4, 'storm']]) {
      await p.evaluate((ci) => { const s = window.__game.story.progress(); const ids = ['ch1', 'ch2', 'ch3', 'ch4', 'ch5']; for (let c = 0; c <= ci; c++) for (let l = 0; l < (c < ci ? 6 : 5); l++) { const k = `${ids[c]}:${l}`; if (!s.done.includes(k)) s.done.push(k); } }, ci);
      const okPlay = await p.evaluate((ci) => window.__game.story.play(ci, 5, false), ci);
      check(okPlay, `chapter ${ci + 1} boss unlocked`);
      await skipFly(p);
      const r = await p.evaluate(() => { const b = window.__game.extras.boss; if (!b) return null; for (let i = 0; i < 60; i++) b.update(0.1); return { kind: b.kind, active: b.active }; });
      check(!!r && r.kind === kind && r.active, `chapter ${ci + 1} boss "${kind}" runs`);
      await p.waitForTimeout(1500);
      await shot(p, `boss-${kind}-ch${ci + 1}`);
    }
    check(errs.length === 0, `desktop: no page errors ${errs.slice(0, 3).join(' | ')}`);
    await browser.close();
  }

  // ---------- عکس محیط‌ها در مسابقه (کیفیت متوسط) ----------
  if (SHOTS) {
    const { browser, p, errs } = await boot({ viewport: { width: 1100, height: 620 } });
    await p.evaluate(() => { const g = window.__game; g.save.s.quality = 'medium'; g.applyQuality(); });
    for (let ci = 0; ci < 5; ci++) {
      await p.evaluate((ci) => { const s = window.__game.story.progress(); const ids = ['ch1', 'ch2', 'ch3', 'ch4', 'ch5']; for (let c = 0; c < ci; c++) if (!s.done.includes(`${ids[c]}:5`)) s.done.push(`${ids[c]}:5`); window.__game.story.play(ci, 0, false); }, ci);
      await skipFly(p);
      await p.waitForTimeout(2500);
      const id = await p.evaluate(() => window.__game.L.theme.id);
      await shot(p, `theme-${id}`);
    }
    check(errs.length === 0, `themes: no page errors ${errs.slice(0, 3).join(' | ')}`);
    await browser.close();
  }

  // ---------- Pixel 7: لمس و همپوشانی ----------
  {
    const { browser, p, errs } = await boot({ ...devices['Pixel 7'] });
    await tap(p, '#btnStory', 'pixel7: menu story button', true);
    await p.waitForTimeout(300);
    await shot(p, 'story-screen-pixel7');
    await clickable(p, '.story-lv', 'pixel7: level button');
    await tap(p, '.story-ch .story-acts .btn', 'pixel7: chapter start', true);
    await p.waitForTimeout(3600);
    await p.touchscreen.tap(200, 400);
    await p.waitForTimeout(1500);
    await shot(p, 'story-cutscene-pixel7');
    const box = await p.evaluate(() => { const b = document.querySelector('.story-box').getBoundingClientRect(), s = document.querySelector('.story-skip').getBoundingClientRect(); return { inside: b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight, overlap: !(s.bottom < b.top || s.top > b.bottom) }; });
    check(box.inside && !box.overlap, `pixel7: dialogue box fits and does not overlap skip (${JSON.stringify(box)})`);
    await tap(p, '.story-skip', 'pixel7: cutscene skip', true);
    await p.waitForTimeout(400);
    check(!(await p.evaluate(() => !!window.__game.story.cutscene)), 'pixel7: skip by touch');
    check(errs.length === 0, `pixel7: no page errors ${errs.slice(0, 3).join(' | ')}`);
    await browser.close();
  }
  console.log(fails ? `${fails} failed` : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
