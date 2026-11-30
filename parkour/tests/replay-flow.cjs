// آزمون مرورگری ضبط، بازپخش، عکاسی و روح (دسکتاپ + لمسی Pixel 7)
// اجرا: node tests/replay-flow.cjs [پوشهٔ ساخت، پیش‌فرض dist]
const path = require('path');
const { spawn } = require('child_process');
const zlib = require('zlib');
const { chromium, devices } = require('playwright');

const DIR = path.resolve(process.argv[2] || path.join(__dirname, '../dist'));
const PORT = 4192;
const URL = `http://127.0.0.1:${PORT}/index.html`;

// همهٔ دکمه‌های دیده‌شده: لمس‌پذیر (elementFromPoint در مرکز) و بدون هم‌پوشانی
async function checkButtons(page, sel, label) {
  await page.evaluate(() => document.querySelectorAll('.overlay:not(#pause):not(#results):not(#modal):not(#codeBox)').forEach((o) => { o.hidden = true; }));
  const r = await page.evaluate((sel) => {
    const els = [...document.querySelectorAll(sel)].filter((e) => e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden');
    const bad = [], over = [];
    // هم‌پوشانی: همه در یک وضعیت اسکرول اندازه گرفته می‌شوند
    const boxes = els.map((e) => [e, e.getBoundingClientRect()]);
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i][1], b = boxes[j][1];
      if (boxes[i][0].contains(boxes[j][0]) || boxes[j][0].contains(boxes[i][0])) continue;
      if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) over.push(`${boxes[i][0].textContent.trim().slice(0, 10)} / ${boxes[j][0].textContent.trim().slice(0, 10)}`);
    }
    // لمس‌پذیری: هر دکمه بعد از آوردن به دید
    for (const e of els) {
      e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const b = e.getBoundingClientRect();
      const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
      const inView = b.right > 0 && b.bottom > 0 && b.left < innerWidth && b.top < innerHeight;
      if (!inView || !hit || !(hit === e || e.contains(hit))) bad.push((e.id || e.textContent.trim().slice(0, 14)) + '→' + (hit ? hit.id || hit.className : 'none'));
    }
    return { n: els.length, bad, over };
  }, sel);
  const ok = r.n > 0 && !r.bad.length && !r.over.length;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} buttons[${label}] n=${r.n}${r.bad.length ? ' unclickable=' + JSON.stringify(r.bad) : ''}${r.over.length ? ' overlap=' + JSON.stringify(r.over) : ''}`);
  return ok;
}

async function runDevice(browser, name, opts) {
  const { quality, ...ctxOpts } = opts;
  const ctx = await browser.newContext({ ...ctxOpts, acceptDownloads: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  let fails = 0;
  const ok = (cond, msg) => { if (!cond) fails++; console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${msg}`); };
  const touch = !!opts.hasTouch;
  // پنجره‌های ماژول‌های دیگر (مثل جایزهٔ روزانه) جلوی این آزمون را نگیرند
  const dismiss = () => page.evaluate(() => document.querySelectorAll('.overlay:not(#pause):not(#results):not(#modal):not(#codeBox)').forEach((o) => { o.hidden = true; }));
  const press = async (sel) => { await dismiss(); const l = page.locator(sel).first(); if (touch) await l.tap(); else await l.click(); };
  const W = (fn, arg, t = 60000) => page.waitForFunction(fn, arg, { timeout: t });
  console.log(`\n== ${name}`);
  await page.goto(URL);
  await W(() => window.__game && window.__game.state === 'menu', null, 120000);
  // SwiftShader کند است: کیفیت پایین‌تر (دسکتاپ با شیدر رنگ، گوشی بدون آن تا هر دو مسیر فیلتر آزموده شوند)
  await page.evaluate((q) => { const g = window.__game; g.save.s.quality = q; g.applyQuality(); }, opts.quality);

  // شروع مسابقه، رد کردن معرفی و شمارش
  const startRace = async () => {
    await W(() => ['intro', 'countdown', 'play'].includes(window.__game.state));
    await page.evaluate(() => { const g = window.__game; if (g.rig.fly) g.rig.fly.t = g.rig.fly.T; document.getElementById('hint').hidden = true; });
    await W(() => ['countdown', 'play'].includes(window.__game.state));
    await page.evaluate(() => { const g = window.__game; if (g.state === 'countdown') g.go(); });
    await W(() => window.__game.state === 'play');
  };
  // دویدن با ورودی واقعی: جلو، پرش و حرکت نمایشی
  // در این مدت رندر خاموش است تا شبیه‌سازی با سرعت واقعی جلو برود (SwiftShader خیلی کند است)
  const runAbout = async (sec) => {
    await page.evaluate(() => { const g = window.__game; g.input.keys.add('KeyW'); g.render = () => {}; });
    const t0 = Date.now();
    while (Date.now() - t0 < sec * 1000) {
      await page.evaluate(() => { const i = window.__game.input; i.jumpQueued = true; setTimeout(() => { i.trickQueued = true; }, 250); });
      await page.waitForTimeout(700);
    }
    await page.evaluate(() => { const g = window.__game; g.input.keys.delete('KeyW'); delete g.render; });
  };

  await page.evaluate(() => window.__game.startLevel(window.__game.save.data.level));
  await startRace();
  ok(await page.evaluate(() => window.__game.replay.recording), 'recording starts on raceStart');
  await runAbout(9);
  const raceT = await page.evaluate(() => window.__game.raceTime);
  await page.evaluate(() => window.__game.finishRace());
  await W(() => window.__game.state === 'results', null, 60000);
  // پیشرفت عادی بعد از مسابقهٔ معمولی؛ مسابقه‌های روح نباید آن را تغییر دهند
  const progress = () => page.evaluate(() => { const d = window.__game.save.data; return JSON.stringify([d.level, d.maxLevel, d.modeMax, d.stats, d.medals]); });
  const levelBefore = await progress();
  const rec = await page.evaluate(() => {
    const r = window.__game.replay.lastRun, t = r.tracks[0];
    let moved = 0;
    for (let i = 1; i < t.n; i++) moved += Math.hypot(t.x[i] - t.x[i - 1], t.z[i] - t.z[i - 1]);
    let air = 0;
    for (let i = 0; i < t.n; i++) if (!(t.flags[i] & 1)) air++;
    return { n: t.n, dt: t.dt, time: r.time, rivals: r.tracks.length - 1, rn: r.tracks[1] ? r.tracks[1].n : 0, moved, air, events: r.events.length, bytes: window.__game.replay.encodeRun(r, { rivals: false }).length, full: window.__game.replay.encodeRun(r).length };
  });
  console.log(`  run: ${JSON.stringify(rec)} raceTime≈${raceT.toFixed(2)}`);
  ok(rec.n >= Math.floor(rec.time / 0.05) && rec.n <= Math.ceil(rec.time / 0.05) + 2, `player sampled at 20 Hz (${rec.n} frames for ${rec.time.toFixed(2)} s)`);
  ok(rec.rivals >= 1 && Math.abs(rec.rn - rec.n / 2) <= 2, `rivals sampled at 10 Hz (${rec.rivals} rivals)`);
  ok(rec.moved > 3 && rec.air > 0, `player moved ${rec.moved.toFixed(1)} m and jumped`);
  await W(() => Object.keys(window.__game.save.data.ghosts || {}).length > 0, null, 10000).catch(() => {});
  const stored = await page.evaluate(() => { const g = window.__game, k = g.replay.courseKey(), e = g.save.data.ghosts[k]; return e ? { k, len: e.data.length, time: e.time, seed: e.seed === g.L.seed } : null; });
  ok(stored && stored.seed, `best run stored as ghost (${stored && stored.k}, ${stored && stored.len} chars)`);

  // دکمه‌های نتایج
  const labels = await page.evaluate(() => [...document.querySelectorAll('#resExtra button')].map((b) => b.textContent));
  ok(['🎬 بازپخش', '🏁 مسابقه با روح خودم', '📤 کد روح'].every((l) => labels.includes(l)), `results buttons: ${labels.join(' | ')}`);
  if (!(await checkButtons(page, '#resExtra button, .res-buttons button', 'results'))) fails++;

  // ---------- بازپخش ----------
  await press('#resExtra button:has-text("بازپخش")');
  await W(() => window.__game.replay.mode === 'replay');
  const vis = await page.evaluate(() => ({ results: getComputedStyle(document.getElementById('results')).display, ui: !document.getElementById('replayView').hidden, overlay: !!window.__game.overlay }));
  ok(vis.results === 'none' && vis.ui && vis.overlay, 'replay takes over (results hidden, controls shown)');
  if (!(await checkButtons(page, '#replayView button, #replayRange', 'replay'))) fails++;
  const p0 = await page.evaluate(() => window.__game.player.char.root.position.toArray());
  await page.waitForTimeout(1500);
  const p1 = await page.evaluate(() => window.__game.player.char.root.position.toArray());
  ok(Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) > 0.05, 'replayed runner moves');
  for (const s of ['0.25', '0.5', '2', '1']) {
    await press(`#replaySpeed button[data-s="${s}"]`);
  }
  ok(await page.evaluate(() => document.querySelector('#replaySpeed button.on').dataset.s === '1'), 'speed buttons switch (0.25/0.5/2/1)');
  const pl0 = await page.evaluate(() => window.__game.overlay.playing);
  await press('#replayPlay');
  const pl1 = await page.evaluate(() => window.__game.overlay.playing);
  if (pl1) await press('#replayPlay');
  ok(pl0 !== pl1 && !(await page.evaluate(() => window.__game.overlay.playing)), 'play/pause button toggles');
  await page.evaluate(() => { const r = document.getElementById('replayRange'); r.value = '600'; r.dispatchEvent(new Event('input')); r.dispatchEvent(new Event('change')); });
  const tScrub = await page.evaluate(() => window.__game.overlay.t / window.__game.overlay.dur);
  ok(Math.abs(tScrub - 0.6) < 0.01, `scrub moves time (${tScrub.toFixed(3)})`);
  const camNames = [];
  for (let i = 0; i < 6; i++) { await press('#replayCam'); camNames.push(await page.evaluate(() => window.__game.overlay.cam)); }
  ok(new Set(camNames).size === 6 && camNames[5] === 'auto', `camera modes cycle: ${camNames.join(',')}`);
  await page.keyboard.press('Space');
  ok(await page.evaluate(() => window.__game.overlay.playing), 'Space toggles replay');
  await page.waitForTimeout(600);
  const shots = await page.evaluate(() => window.__game.overlay.shots.map((s) => s.kind).join(','));
  console.log(`  shots: ${shots}`);

  // ---------- عکاسی از بازپخش ----------
  await press('#replayPhotoBtn');
  await W(() => window.__game.replay.mode === 'photo');
  if (!(await checkButtons(page, '#replayPhoto .replay-btns button, #replayPhoto .replay-chip, #replayLift', 'photo/filters'))) fails++;
  await press('#replayChips button[data-id="noir"]');
  await press('#replayTabs button[data-tab="pose"]');
  if (!(await checkButtons(page, '#replayPhoto .replay-chip', 'photo/poses'))) fails++;
  await press('#replayChips button[data-id="dance1"]');
  await press('#replayWm');
  await press('#replayWm');
  await page.evaluate(() => { const r = document.getElementById('replayLift'); r.value = '2'; r.dispatchEvent(new Event('input')); });
  await press('#replaySave');
  await W(() => !!window.__game.replay.lastPhoto, null, 20000);
  const photo = await page.evaluate(async () => {
    const url = window.__game.replay.lastPhoto;
    const img = new Image();
    await new Promise((r) => { img.onload = r; img.src = url; });
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const x = c.getContext('2d');
    x.drawImage(img, 0, 0, 64, 64);
    const d = x.getImageData(0, 0, 64, 64).data;
    let mn = 255, mx = 0, sat = 0;
    for (let i = 0; i < d.length; i += 4) { mn = Math.min(mn, d[i + 1]); mx = Math.max(mx, d[i + 1]); sat = Math.max(sat, Math.abs(d[i] - d[i + 2])); }
    return { png: url.startsWith('data:image/png;base64,'), len: url.length, w: img.width, h: img.height, range: mx - mn, sat, photos: window.__game.save.data.stats2.photos };
  });
  ok(photo.png && photo.range > 30 && photo.w > 100, `photo is a real PNG frame (${photo.w}x${photo.h}, ${Math.round(photo.len / 1024)} KB, contrast ${photo.range})`);
  ok(photo.photos >= 1, 'photos stat counted');
  await page.keyboard.press('Escape');
  await W(() => window.__game.replay.mode === 'replay');
  ok(await page.evaluate(() => !document.getElementById('replayView').hidden && document.body.classList.contains('replay-on') && !document.body.classList.contains('replay-photo') && !Object.prototype.hasOwnProperty.call(window.__game, 'render')), 'photo exit returns to replay');
  await page.keyboard.press('Escape');
  await W(() => window.__game.replay.mode === null);
  const back = await page.evaluate(() => ({ overlay: window.__game.overlay, results: getComputedStyle(document.getElementById('results')).display, cls: document.body.className, state: window.__game.state, ownRender: Object.prototype.hasOwnProperty.call(window.__game, 'render'), stepCb: !!window.__game.player.char.stepCb }));
  ok(back.overlay === null && back.results !== 'none' && !/replay/.test(back.cls) && back.state === 'results' && !back.ownRender && back.stepCb, 'replay exit restores results screen and loop');

  // ---------- اشتراک کد روح ----------
  await press('#resExtra button:has-text("کد روح")');
  await page.waitForTimeout(400);
  const code = await page.evaluate(() => window.__game.replay.ghostCode());
  ok(typeof code === 'string' && code.startsWith('OUJG'), `ghost code (${code ? code.length : 0} chars)`);

  // ---------- مسابقه با روح خودم ----------
  await press('#resExtra button:has-text("مسابقه با روح")');
  await startRace();
  const gh0 = await page.evaluate(() => { const g = window.__game, h = g.replay.ghost; return { on: !!h, label: h && h.label, kind: g.kind, np: g.noProgress, p: h && h.char.root.position.toArray(), tag: !!document.querySelector('#tags .tag') }; });
  await runAbout(2);
  const gh1 = await page.evaluate(() => { const h = window.__game.replay.ghost; return h && h.char.root.position.toArray(); });
  ok(gh0.on && gh0.label === 'روح تو' && gh0.kind === 'ghost' && gh0.np, `ghost race: ghost shown (${gh0.label}), kind=${gh0.kind}, noProgress=${gh0.np}`);
  ok(gh1 && Math.hypot(gh1[0] - gh0.p[0], gh1[2] - gh0.p[2]) > 0.3, 'ghost character moves along the recorded run');
  const tagShown = await page.evaluate(() => [...document.querySelectorAll('#tags .tag')].some((t) => t.textContent.includes('روح تو')));
  ok(tagShown, 'ghost name tag exists');

  // ---------- حالت عکاسی از منوی توقف ----------
  await page.evaluate(() => window.__game.pause());
  await W(() => window.__game.state === 'paused');
  if (!(await checkButtons(page, '#pause button', 'pause'))) fails++;
  const camBefore = await page.evaluate(() => window.__game.camera.position.toArray());
  await press('#pPhoto');
  await W(() => window.__game.replay.mode === 'photo');
  ok(await page.evaluate(() => getComputedStyle(document.getElementById('pause')).display === 'none' && getComputedStyle(document.getElementById('hud')).display === 'none'), 'photo hides pause card and HUD');
  // کشیدن برای چرخاندن دوربین
  const vp = page.viewportSize();
  if (touch) {
    await page.evaluate(([w, h]) => {
      const el = document.querySelector('#replayPhoto .replay-hit');
      const ev = (type, x) => el.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', clientX: x, clientY: h / 2, bubbles: true }));
      ev('pointerdown', w / 2); ev('pointermove', w / 2 + 60); ev('pointermove', w / 2 + 120); ev('pointerup', w / 2 + 120);
    }, [vp.width, vp.height]);
  } else {
    await page.mouse.move(vp.width / 2, vp.height / 3);
    await page.mouse.down();
    await page.mouse.move(vp.width / 2 + 120, vp.height / 3 + 30, { steps: 4 });
    await page.mouse.up();
    await page.mouse.wheel(0, 300);
  }
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(500);
  await page.keyboard.up('KeyW');
  const camMoved = await page.evaluate((b) => { const p = window.__game.camera.position; return Math.hypot(p.x - b[0], p.y - b[1], p.z - b[2]); }, camBefore);
  ok(camMoved > 0.2, `free camera moves (${camMoved.toFixed(2)} m)`);
  await press('#replayChips button[data-id="warm"]');
  await page.evaluate(() => { window.__game.replay._prevPhoto = window.__game.replay.lastPhoto; });
  await press('#replaySave');
  await W(() => window.__game.replay.lastPhoto && window.__game.replay.lastPhoto !== window.__game.replay._prevPhoto, null, 20000);
  ok(true, 'photo saved from pause');
  await press('#replayPhotoExit');
  await W(() => window.__game.replay.mode === null);
  const pz = await page.evaluate((b) => { const g = window.__game, p = g.camera.position; return { state: g.state, pause: getComputedStyle(document.getElementById('pause')).display, d: Math.hypot(p.x - b[0], p.y - b[1], p.z - b[2]), overlay: g.overlay, filter: g.canvas.style.filter }; }, camBefore);
  ok(pz.state === 'paused' && pz.pause !== 'none' && pz.d < 1e-3 && pz.overlay === null && !pz.filter, 'photo exit returns to pause exactly (camera restored)');
  await page.evaluate(() => window.__game.resume());
  await page.waitForTimeout(300);
  ok(await page.evaluate(() => window.__game.state === 'play'), 'game resumes after photo mode');

  // ---------- کد روح دوست: ورود از صفحهٔ «روح‌ها» ----------
  await page.evaluate(() => window.__game.toMenu());
  await W(() => window.__game.state === 'menu');
  ok((await progress()) === levelBefore, 'normal progress (level, modes, stats, medals) untouched by ghost race');
  if (!(await checkButtons(page, '#menuExtra button', 'menu row'))) fails++;
  await press('#btnGhosts');
  await W(() => document.getElementById('ghosts') && document.getElementById('ghosts').classList.contains('show'));
  const listN = await page.evaluate(() => document.querySelectorAll('#replayList .item').length);
  ok(listN >= 1, `ghost list shows ${listN} stored ghost(s)`);
  if (!(await checkButtons(page, '#ghosts button', 'ghosts screen'))) fails++;
  await page.fill('#replayCodeIn', 'OUJGZ:this-is-not-a-code');
  await press('#replayImport');
  await W(() => document.getElementById('replayCodeMsg').classList.contains('bad'));
  ok(true, 'invalid ghost code rejected with message');
  // کد دست‌کاری‌شده با نام خطرناک (از کد واقعی ساخته می‌شود)
  const m = /^OUJG([ZJ]):(.+)$/.exec(code);
  const raw = Buffer.from(m[2], 'base64url');
  const obj = JSON.parse((m[1] === 'Z' ? zlib.inflateRawSync(raw) : raw).toString('utf8'));
  obj.name = '<img src=x onerror="window.__xss=1">\u202eسارا\u0007';
  const friend = 'OUJGJ:' + Buffer.from(JSON.stringify(obj)).toString('base64url');
  await page.fill('#replayCodeIn', `بیا مسابقه بدیم!\n${friend}`);
  await press('#replayImport');
  await startRace();
  const fr = await page.evaluate(() => { const g = window.__game, h = g.replay.ghost; return { on: !!h, label: h && h.label, kind: g.kind, friendKeys: Object.keys(g.save.data.ghosts).filter((k) => k[0] === 'F').length }; });
  ok(fr.on && fr.label.startsWith('👻') && fr.kind === 'ghost' && fr.friendKeys === 1, `friend ghost race starts (${fr.label})`);
  ok(!/[<>\u202e\u0007]/.test(fr.label) && !(await page.evaluate(() => window.__xss)), 'untrusted friend name is cleaned (no markup / bidi / control chars)');
  await page.evaluate(() => window.__game.toMenu());
  ok((await progress()) === levelBefore, 'progress still unchanged after friend ghost race');

  // بدون خطای صفحه
  ok(!errs.length, `no page errors${errs.length ? ': ' + errs.slice(0, 4).join(' | ') : ''}`);
  await ctx.close();
  return fails;
}

(async () => {
  const server = spawn('python3', ['-m', 'http.server', String(PORT), '-d', DIR, '--bind', '127.0.0.1'], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 800));
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let fails = 0;
  try {
    const only = process.env.DEVICE;
    const targets = [['desktop', { viewport: { width: 960, height: 600 }, quality: 'medium' }], ['Pixel 7', { ...devices['Pixel 7'], quality: 'low' }], ['Pixel 7 landscape', { ...devices['Pixel 7 landscape'], quality: 'low' }]];
    for (const [n, o] of targets) if (!only || only === n) fails += await runDevice(browser, n, o);
  } finally {
    await browser.close();
    server.kill();
  }
  console.log(fails ? `\n${fails} FAILED` : '\nall passed');
  process.exit(fails ? 1 : 0);
})();
