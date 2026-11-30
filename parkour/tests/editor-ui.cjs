// آزمون رابط سازندهٔ مرحله روی گوشی لمسی (Pixel 7 عمودی و افقی) و دسکتاپ:
// ساخت مرحله با رابط (≥۴ قطعه)، کشیدن قطعه، همهٔ دکمه‌های بازرس، بررسی، تست (توقف و پایان)، ذخیره،
// کد اشتراک ← وارد کردن، بازی با رقبا، تغییر نام، حذف؛ بدون خطای صفحه و بدون دکمهٔ روی‌هم/پوشیده.
// اجرا: node build.mjs --out <dir> && python3 -m http.server 4191 -d <dir> & node tests/editor-ui.cjs [url]
const { chromium, devices } = require('playwright');
const URL = process.argv[2] || 'http://localhost:4191/index.html';
const SAVE_KEY = 'ouj_parkour_save_v1';
let lastStep = '';

// همهٔ دکمه‌های نوارهای ویرایشگر: روی صفحه، قابل لمس در مرکز، حداقل ۳۲ پیکسل، بدون هم‌پوشانی
function controlsCheck(scope) {
  const out = { bad: [], n: 0 };
  const label = (b) => (b.id || b.getAttribute('aria-label') || b.textContent || '').trim().slice(0, 24);
  const vis = (e) => !e.closest('[hidden]') && e.getClientRects().length > 0;
  const root = document.querySelector(scope);
  const bars = [...root.querySelectorAll(':scope > .editor-bar, :scope > .card')].filter(vis);
  const inter = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
  for (let i = 0; i < bars.length; i++) for (let j = i + 1; j < bars.length; j++) if (inter(bars[i].getBoundingClientRect(), bars[j].getBoundingClientRect())) out.bad.push(`bars overlap: ${bars[i].className} / ${bars[j].className}`);
  const btns = [...root.querySelectorAll('button, input, textarea')].filter(vis);
  // هم‌پوشانی داخل هر نوار (فقط آنهایی که الان در قاب پیمایش دیده می‌شوند)
  const shown = btns.map((b) => [b, b.getBoundingClientRect()]).filter(([b, r]) => {
    const sc = b.closest('.editor-pal, .editor-insp, .editor-issues');
    if (!sc) return true;
    const c = sc.getBoundingClientRect();
    return r.left >= c.left - 1 && r.right <= c.right + 1 && r.top >= c.top - 1 && r.bottom <= c.bottom + 1;
  });
  for (let i = 0; i < shown.length; i++) for (let j = i + 1; j < shown.length; j++) {
    if (shown[i][0].contains(shown[j][0]) || shown[j][0].contains(shown[i][0])) continue;
    if (inter(shown[i][1], shown[j][1])) out.bad.push(`overlap: ${label(shown[i][0])} / ${label(shown[j][0])}`);
  }
  for (const b of btns) {
    if (b.closest('.editor-pal, .editor-insp, .editor-issues, .shop-body')) b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const r = b.getBoundingClientRect();
    out.n++;
    if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) out.bad.push(`offscreen: ${label(b)}`);
    if (r.width < 32 || r.height < 32) out.bad.push(`small: ${label(b)} ${r.width.toFixed(0)}x${r.height.toFixed(0)}`);
    const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    if (!e || (e !== b && !b.contains(e))) out.bad.push(`covered: ${label(b)} by ${e ? e.id || e.className || e.tagName : 'none'}`);
  }
  for (const sc of root.querySelectorAll('.editor-pal, .editor-insp, .shop-body')) { sc.scrollLeft = 0; sc.scrollTop = 0; }
  return out;
}

async function runDevice(browser, name) {
  const ctxs = [];
  try { return await runFlow(browser, name, ctxs); } catch (e) {
    const shot = process.env.SHOT_DIR;
    if (shot && ctxs[0]) await ctxs[0].pages()[0].screenshot({ path: `${shot}/fail-${name.replace(/ /g, '_')}.png` }).catch(() => {});
    if (ctxs[0]) await ctxs[0].close();
    throw e;
  }
}
async function runFlow(browser, name, ctxs) {
  const desktop = name === 'desktop';
  const ctx = await browser.newContext(desktop ? { viewport: { width: 1280, height: 720 } } : { ...devices[name] });
  ctxs.push(ctx);
  await ctx.addInitScript((k) => { if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify({ version: 2, seenTutorial: true, settings: { quality: 'low' } })); }, SAVE_KEY);
  const page = await ctx.newPage();
  const cdp = desktop ? null : await ctx.newCDPSession(page);
  const errs = [];
  const fails = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errs.push('console: ' + m.text()); });
  const check = (ok, what) => { if (!ok) fails.push(what); return ok; };
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const wait = (fn, arg, t = 60000) => { lastStep = 'wait ' + String(fn).slice(6, 90); return page.waitForFunction(fn, arg, { timeout: t }); };
  const press = async (sel) => { lastStep = sel; const loc = page.locator(sel).first(); await loc.scrollIntoViewIfNeeded(); if (desktop) await loc.click(); else await loc.tap(); };
  const pal = (k) => press(`#editorPal [data-k="${k}"]`);
  const count = () => ev(() => window.__game.editor.doc.items.length);
  const controls = async (tag, scope = '#editorScreen') => { const r = await ev(controlsCheck, scope); check(!r.bad.length, `${tag}: ${r.bad.join(' | ')}`); return r.n; };
  // لمس/کلیک روی بوم
  const tapAt = async (x, y) => { if (desktop) await page.mouse.click(x, y); else await page.touchscreen.tap(x, y); };
  const drag = async (x0, y0, x1, y1) => {
    const steps = 8;
    if (desktop) {
      await page.mouse.move(x0, y0); await page.mouse.down();
      for (let i = 1; i <= steps; i++) await page.mouse.move(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps);
      await page.mouse.up();
      return;
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0, id: 1 }] });
    for (let i = 1; i <= steps; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + ((x1 - x0) * i) / steps, y: y0 + ((y1 - y0) * i) / steps, id: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  // نقطه‌ای روی رویهٔ بالای قطعه که پرتوِ آن واقعاً به همین قطعه می‌خورد (نه سکه یا قطعهٔ جلوتر)
  const screenOf = (i) => ev((i) => {
    const ed = window.__game.editor, b = ed.view.boxes[i], o = {};
    for (const [u, w] of [[0, 0], [0.3, 0.3], [-0.3, 0.3], [0.3, -0.3], [-0.3, -0.3], [0, 0.4], [0, -0.4]]) {
      const c = Math.cos(b.yaw), s = Math.sin(b.yaw), lx = u * b.sx, lz = w * b.sz;
      ed.view.project(b.x + c * lx + s * lz, b.y + b.sy / 2, b.z - s * lx + c * lz, o);
      const h = ed.view.pick(o.x, o.y);
      if (o.vis && h && h.i === i && document.elementFromPoint(o.x, o.y).id === 'game') return o;
    }
    ed.view.project(b.x, b.y + b.sy / 2, b.z, o);
    return o;
  }, i);
  const t0 = Date.now();

  await page.goto(URL);
  await wait(() => window.__game && window.__game.state === 'menu', null, 150000);
  await page.addStyleTag({ content: '#progLogin{display:none!important}' });
  const stat0 = await ev(() => window.__game.save.data.stats2.levelsCreated || 0);

  // ---------- مراحل من ← ساخت مرحلهٔ جدید ----------
  await press('#btnMyLevels');
  await wait(() => document.getElementById('editorLevels').classList.contains('show'));
  await controls('levels screen', '#editorLevels');
  await press('#editorLevels .editor-lv-actions .btn.primary');
  await wait(() => window.__game.editor.active && window.__game.overlay);
  check((await count()) === 4, 'new level starts with start + 2 platforms + finish');
  await controls('editor+tip');
  await press('#editorHint .btn');

  // ---------- گذاشتن قطعه‌ها ----------
  await pal('box');
  check(await ev(() => window.__game.editor.armed === 'box'), 'palette arms a kind');
  await controls('armed hint');
  await pal('box'); // بار دوم: کنار قطعهٔ انتخابی
  await pal('checkpoint'); await press('#editorHint .btn.primary');
  await pal('laser'); await press('#editorHint .btn.primary');
  const onHost = await ev(() => { const ed = window.__game.editor, r = ed.L.editor.itemRef[ed.sel]; return r.haz >= 0; });
  check(onHost, 'laser placed on the checkpoint platform');
  await pal('swing'); await press('#editorHint .btn.primary');
  await pal('box'); await pal('box');
  await pal('mover'); await press('#editorHint .btn.primary');
  await pal('box'); await pal('box');
  // سکه با لمس روی زمین خالی
  await pal('coins');
  const empty = await ev(() => {
    const ed = window.__game.editor;
    const top = document.querySelector('.editor-top').getBoundingClientRect().bottom + 10;
    const bottom = Math.min(...[...document.querySelectorAll('#editorHint,#editorPal,#editorInsp')].filter((e) => !e.hidden).map((e) => e.getBoundingClientRect().top)) - 10;
    for (let y = top + 10; y < bottom; y += 23) for (let x = 30; x < innerWidth - 30; x += 37) {
      const el = document.elementFromPoint(x, y);
      if (el && el.id === 'game' && !ed.view.pick(x, y) && ed.view.planeHit(x, y, ed.refY())) return { x, y };
    }
    return null;
  });
  const n0 = await count();
  if (check(!!empty, 'found empty ground to tap')) {
    await tapAt(empty.x, empty.y);
    await wait((n) => window.__game.editor.doc.items.length === n + 1, n0);
    check(await ev(() => window.__game.editor.item.k === 'coins'), 'tap on ground places the armed coins');
  }
  const placed = (await count()) - 4;
  check(placed >= 8, `placed ${placed} pieces through the UI`);

  // ---------- انتخاب با لمس و کشیدن ----------
  const boxIdx = await ev(() => window.__game.editor.doc.items.findIndex((it, i) => i > 1 && it.k === 'box'));
  // دوربین را روی همان سکو بگذار (قطعهٔ آخر ممکن است دوربین را دور برده باشد)
  await ev((i) => { const v = window.__game.editor.view, b = v.boxes[i]; v.focusTo = null; v.cam.target.set(b.x, b.y, b.z); v.cam.dist = 26; v.apply(); }, boxIdx);
  let p = await screenOf(boxIdx);
  await tapAt(p.x, p.y);
  check(await ev((i) => window.__game.editor.sel === i, boxIdx), 'tap on a platform selects it');
  await controls('inspector');
  const before = await ev((i) => ({ ...window.__game.editor.doc.items[i] }), boxIdx);
  p = await screenOf(boxIdx);
  await drag(p.x, p.y, p.x + 45, p.y + 25);
  await wait((i) => !window.__game.editor.gesture && !window.__game.editor.rebuildAt, boxIdx);
  const after = await ev((i) => ({ ...window.__game.editor.doc.items[i] }), boxIdx);
  check(after.x !== before.x || after.z !== before.z, `drag moved the platform (${before.x},${before.z} → ${after.x},${after.z})`);
  check(await ev((i) => window.__game.editor.view.boxes[i].x === window.__game.editor.L.platforms[window.__game.editor.L.editor.itemRef[i].plat].x, boxIdx), 'scene rebuilt after drag');
  // دکمه‌های بازرس
  const it = () => ev(() => ({ ...window.__game.editor.item, n: window.__game.editor.doc.items.length, sel: window.__game.editor.sel }));
  const ib = (label) => press(`#editorInsp button[aria-label="${label}"]`);
  let s0 = await it();
  await ib('بالاتر (نیم متر)'); check((await it()).y === s0.y + 0.5, 'up button');
  await ib('پایین‌تر (نیم متر)'); check((await it()).y === s0.y, 'down button');
  await ib('چرخش ۱۵ درجه'); check(((await it()).r || 0) === ((s0.r || 0) + 1) % 24, 'rotate ccw');
  await ib('چرخش ۱۵ درجه برعکس'); check(((await it()).r || 0) === (s0.r || 0), 'rotate cw');
  await press('#editorInsp .editor-chip'); check(((await it()).s || 0) !== (s0.s || 0), 'size chip cycles');
  await ib('یک قدم دیرتر در مسیر'); check((await it()).sel === s0.sel + 1, 'reorder later');
  await ib('یک قدم زودتر در مسیر'); check((await it()).sel === s0.sel, 'reorder earlier');
  await ib('کپی (Ctrl+D)'); check((await it()).n === s0.n + 1, 'duplicate');
  await ib('حذف (Delete)'); check((await it()).n === s0.n, 'delete');
  await press('#editorUndo'); check((await it()).n === s0.n + 1, 'undo restores deleted piece');
  await press('#editorRedo'); check((await it()).n === s0.n, 'redo');
  // دوربین
  const cam0 = await ev(() => ({ ...window.__game.editor.view.cam, target: null }));
  await press('#editorCam');
  check(await ev((p0) => window.__game.editor.view.cam.pitch !== p0, cam0.pitch), 'camera view button');
  if (desktop) {
    await page.mouse.move(640, 360); await page.mouse.wheel(0, 300);
    await page.waitForTimeout(200);
    check(await ev((d) => window.__game.editor.view.cam.dist > d, cam0.dist), 'wheel zooms out');
    await page.mouse.move(640, 360); await page.mouse.down({ button: 'right' }); await page.mouse.move(700, 340); await page.mouse.up({ button: 'right' });
    check(await ev((y) => window.__game.editor.view.cam.yaw !== y, cam0.yaw), 'right-drag orbits');
    // کیبورد
    const k0 = await it();
    await page.keyboard.press('KeyQ'); check(((await it()).r || 0) === ((k0.r || 0) + 1) % 24, 'Q rotates');
    await page.keyboard.press('KeyE');
    await page.keyboard.press('ArrowUp'); const k1 = await it(); check(k1.x !== k0.x || k1.z !== k0.z, 'arrow moves');
    await page.keyboard.press('Control+z'); const k2 = await it(); check(k2.x === k0.x && k2.z === k0.z, 'Ctrl+Z undoes');
    await page.keyboard.press('Delete'); check((await it()).n === k0.n - 1, 'Delete key');
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Enter');
    check(await ev(() => !window.__game.ui.chatOpen), 'game chat hotkey does not open inside editor');
  } else {
    const d0 = await ev(() => window.__game.editor.view.cam.dist);
    const cx = (await page.viewportSize()).width / 2, cy = (await page.viewportSize()).height / 2;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx - 30, y: cy, id: 1 }, { x: cx + 30, y: cy, id: 2 }] });
    for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx - 30 - i * 12, y: cy - i * 3, id: 1 }, { x: cx + 30 + i * 12, y: cy + i * 3, id: 2 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    check(await ev((d) => window.__game.editor.view.cam.dist < d, d0), 'pinch zooms in');
  }
  // تنظیمات: نام و محیط
  await press('#editorName');
  await page.fill('#editorDlg input[type=text]', 'مسیر آزمون');
  await press('#editorDlg .editor-themes button:nth-child(3)');
  await controls('settings dialog', '#editorDlg');
  await press('#editorDlg .res-buttons .btn.primary');
  check(await ev(() => window.__game.editor.doc.name === 'مسیر آزمون' && window.__game.editor.doc.theme === 'morning'), 'settings dialog renames and changes theme');

  // ---------- بررسی با حل‌کننده ----------
  await wait(() => ['ok', 'bad'].includes(window.__game.editor.checkState), null, 120000);
  let state = await ev(() => ({ s: window.__game.editor.checkState, issues: window.__game.editor.issues.map((x) => x.msg) }));
  // اگر پرشی ناممکن شد: قطعهٔ قرمز و برچسب قرمز دیده شود، بعد با برگرداندن درستش کن
  for (let k = 0; k < 6 && state.s === 'bad'; k++) {
    check(await ev(() => document.querySelectorAll('.editor-lbl.bad').length > 0 && window.__game.editor.view.errs.some((m) => m.visible)), 'failing pieces highlighted red');
    await press('#editorStatus');
    check(await ev(() => !document.getElementById('editorIssues').hidden && document.querySelectorAll('#editorIssues button').length > 0), 'issues list opens');
    await controls('issues list');
    await press('#editorStatus');
    await press('#editorUndo');
    await wait(() => ['ok', 'bad'].includes(window.__game.editor.checkState), null, 120000);
    state = await ev(() => ({ s: window.__game.editor.checkState, issues: window.__game.editor.issues.map((x) => x.msg) }));
  }
  check(state.s === 'ok', `level passable: ${state.issues.join(' / ')}`);
  check(await ev(() => document.getElementById('editorStatus').textContent.includes('قابل رد شدن')), 'status shows ✓ قابل رد شدن');

  // ---------- تست: توقف ← بازگشت؛ بعد پایان ← بازگشت ----------
  const skipIntro = async () => {
    await wait(() => ['intro', 'countdown', 'play'].includes(window.__game.state));
    await ev(() => { const g = window.__game; if (g.rig.fly) g.rig.fly.t = g.rig.fly.T; });
    await wait(() => window.__game.state === 'play', null, 90000);
  };
  const docJson = await ev(() => JSON.stringify(window.__game.editor.doc));
  await press('#editorTest');
  await skipIntro();
  check(await ev(() => window.__game.L.custom && window.__game.bots.bots.length > 0 && window.__game.kind === 'custom'), 'test runs the custom level with rivals');
  check(await ev(() => document.getElementById('hudLevel').textContent === 'مسیر آزمون'), 'HUD shows level name');
  await press('#btnPause');
  await wait(() => !document.getElementById('pause').hidden);
  check(await ev(() => !document.getElementById('pEditorBack').hidden), 'pause offers back-to-editor');
  await controls('pause card', '#pause');
  await press('#pEditorBack');
  await wait(() => window.__game.editor.active && window.__game.overlay);
  check(await ev((j) => JSON.stringify(window.__game.editor.doc) === j, docJson), 'editor restored with same doc');
  await press('#editorTest');
  await skipIntro();
  await ev(() => window.__game.finishRace());
  await wait(() => window.__game.state === 'results', null, 90000);
  check(await ev(() => document.getElementById('resLevel').textContent.includes('مسیر آزمون') && document.getElementById('rNext').hidden), 'results show custom name, no next');
  check(await ev(() => [...document.querySelectorAll('#resLines .res-line')].some((e) => e.textContent.includes('آزمایشی'))), 'results explain test run');
  await press('#resExtra button.primary');
  await wait(() => window.__game.editor.active && window.__game.overlay);
  check(await ev(() => document.getElementById('pEditorBack').hidden), 'pause button hidden after leaving test');

  // ---------- ذخیره و اشتراک ----------
  await press('#editorSave');
  const rec = await ev(() => { const l = window.__game.save.data.myLevels; return l.length && { id: l[0].id, valid: l[0].valid, n: l[0].doc.items.length, name: l[0].name }; });
  check(rec && rec.valid && rec.name === 'مسیر آزمون', 'saved as valid record');
  check(await ev((s0) => (window.__game.save.data.stats2.levelsCreated || 0) === s0 + 1, stat0), 'levelsCreated stat +1');
  await press('#editorSave');
  check(await ev((s0) => (window.__game.save.data.stats2.levelsCreated || 0) === s0 + 1 && window.__game.save.data.myLevels.length === 1, stat0), 'second save does not count again');
  await press('#editorShare');
  await wait(() => !document.getElementById('editorDlg').hidden);
  const code = await ev(() => document.querySelector('#editorDlg textarea').value);
  check(/^OUJL[ZJ]:/.test(code), 'share code generated');
  await controls('share dialog', '#editorDlg');
  await press('#editorDlg .res-buttons .btn.primary');
  await press('#editorDlg .res-buttons .btn.ghost');
  await press('#editorExit');
  await wait(() => document.getElementById('editorLevels').classList.contains('show') && !window.__game.overlay, null, 90000);
  check(await ev(() => window.__game.state === 'menu' && window.__game.player.char.root.visible), 'exit restores menu');

  // ---------- وارد کردن کد ----------
  await press('#editorLevels .editor-lv-actions .btn:nth-child(2)');
  await page.fill('#editorDlg textarea', 'سلام! این کد خراب است OUJLZ:@@@@');
  await press('#editorDlg .res-buttons .btn.primary');
  check(await ev(() => document.querySelector('#editorDlg .editor-msg').textContent.length > 0 && window.__game.save.data.myLevels.length === 1), 'broken code rejected');
  await page.fill('#editorDlg textarea', `مرحلهٔ من در پارکور اوج:\n${code.slice(0, 40)}\n${code.slice(40)} 🙂`);
  await press('#editorDlg .res-buttons .btn.primary');
  await wait(() => window.__game.save.data.myLevels.length === 2);
  const imp = await ev(() => { const r = window.__game.save.data.myLevels[0]; return { n: r.doc.items.length, valid: r.valid, imported: r.imported, name: r.name }; });
  check(imp.n === rec.n && imp.valid && imp.imported && imp.name === 'مسیر آزمون', `import round-trip (${JSON.stringify(imp)})`);
  await controls('levels list', '#editorLevels');

  // ---------- بازی با رقبا ----------
  await press('#editorLevels .editor-lv-card .btn.primary');
  await skipIntro();
  check(await ev(() => window.__game.bots.bots.length >= 3 && !window.__game.levelExtra.fromEditor), 'imported level raced with rivals');
  await page.waitForTimeout(1500);
  check(await ev(() => window.__game.bots.bots.some((b) => b.progress > 0.2 || (b.pilot && b.pos.distanceTo(window.__game.player.pos) > 1))), 'rivals are running the custom route');
  await ev(() => { window.__game.raceTime = 42.5; window.__game.finishRace(); });
  await wait(() => window.__game.state === 'results', null, 90000);
  check(await ev(() => [...document.querySelectorAll('#resExtra button')].some((b) => b.textContent.includes('ویرایش')) && window.__game.save.data.myLevels[0].best === 42.5), 'results: edit button + best time saved');
  await press('#rMenu');
  await wait(() => window.__game.state === 'menu');

  // ---------- تغییر نام و حذف ----------
  await press('#btnMyLevels');
  await press('#editorLevels .editor-lv-card .editor-lv-btns button:nth-child(4)');
  await page.fill('#editorDlg input[type=text]', '<b>نام تازه</b>');
  await press('#editorDlg .res-buttons .btn.primary');
  check(await ev(() => window.__game.save.data.myLevels[0].name === 'bنام تازه/b' && !document.querySelector('#editorLevels b b')), 'rename cleans and escapes names');
  await press('#editorLevels .editor-lv-card .editor-lv-btns button:nth-child(5)');
  await wait(() => !document.getElementById('modal').hidden);
  await press('#modalOk');
  await wait(() => window.__game.save.data.myLevels.length === 1);
  // پیش‌نویس: تغییر بدون ذخیره، خروج با «بی‌خیال» = می‌ماند
  await press('#editorLevels .editor-lv-card .editor-lv-btns button:nth-child(2)');
  await wait(() => window.__game.editor.active);
  await pal('box'); await pal('box');
  check(await ev(() => !!window.__game.save.data.editorDraft), 'unsaved changes kept as draft');
  await press('#editorExit');
  await wait(() => !document.getElementById('modal').hidden);
  await press('#modalCancel');
  check(await ev(() => window.__game.editor.active), 'exit can be cancelled');
  await press('#editorExit');
  await wait(() => !document.getElementById('modal').hidden);
  await press('#modalOk');
  await wait(() => !window.__game.overlay && document.getElementById('editorLevels').classList.contains('show'), null, 90000);
  check(await ev(() => !window.__game.save.data.editorDraft), 'discarding clears the draft');
  // مرحلهٔ عادی: دکمهٔ ویرایشگر در توقف پنهان
  await press('#editorLevels .close');
  await press('#btnPlay');
  await skipIntro();
  await press('#btnPause');
  await wait(() => !document.getElementById('pause').hidden);
  check(await ev(() => document.getElementById('pEditorBack').hidden), 'no back-to-editor in normal races');

  check(!errs.length, `page errors: ${errs.join(' | ')}`);
  console.log(`${fails.length ? 'FAIL' : 'PASS'} ${name} (${((Date.now() - t0) / 1000).toFixed(0)}s, ${placed} pieces placed)${fails.length ? '\n  - ' + fails.join('\n  - ') : ''}`);
  await ctx.close();
  return fails.length;
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let failed = 0;
  for (const dev of (process.env.DEVICES || 'Pixel 7,Pixel 7 landscape,desktop').split(',')) {
    try { failed += await runDevice(browser, dev); } catch (e) { failed++; console.log(`FAIL ${dev}: ${e.message.split('\n')[0]} (last step: ${lastStep})`); }
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
