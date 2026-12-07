// آزمون زیست‌بوم‌های ۵.۰ و «شب و نئون» در مرورگر (src/biomes*.js):
// شهر ویران، قلعه‌های معلق و سیاره‌های معلق روی کیفیت کم/متوسط/زیاد (بی‌خطا، مناظر و موسیقی خودشان، هزینهٔ رسم و فریم
// در حد محیط‌های قبلی)، چرخش محیط مراحل و نقشهٔ سفر، نسخهٔ شبانه (نئون، ستاره، درخشش؛ کیفیت کم ارزان‌تر)، چرخهٔ
// روز ← غروب ← شب وسط مسابقه، حالت خودکار با ساعت واقعی و ردیف «زمان روز» در تنظیمات ← نور.
// روی رایانه و Pixel 7 عمودی. اجرا: node tests/biomes-flow.cjs [مسیر index.html یا http://…] — عکس‌ها در SHOT_DIR
const { chromium, devices } = require('playwright');
const os = require('os');
const path = require('path');
const arg = process.argv[2] || path.resolve(__dirname, '../dist/index.html');
const URL = /^https?:/.test(arg) ? arg : 'file://' + path.resolve(arg);
const SHOTS = process.env.SHOT_DIR || os.tmpdir();
const IDS = ['ruins', 'skycastle', 'planets'];

let failed = 0;
const check = (name, ok, info = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? ' — ' + info : ''}`);
};

async function open(browser, opts) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join(' ')));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('ERR ' + m.text()); });
  await page.goto(URL);
  await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 120000 });
  // حلقهٔ رندر متوقف؛ فریم‌ها دستی (SwiftShader کند است)؛ رندر واقعی فقط برای اندازه‌گیری و عکس
  await page.evaluate(() => {
    const st = document.createElement('style');
    st.textContent = '#progLogin{display:none!important} #countdown,#hint,#toasts{visibility:hidden!important}';
    document.head.appendChild(st);
    const g = window.__game;
    g.renderer.setAnimationLoop(null);
    g._render = g.render.bind(g);
    g.render = () => {};
    g.clock.getDelta = () => 1 / 60;
    window.ff = (n) => { for (let i = 0; i < n; i++) g.frame(); };
    // یک مرحله با محیط/کیفیت/زمان روز دلخواه؛ برگشت: اندازه‌ها
    window.biome = (sc) => {
      g.save.s.timeOfDay = sc.tod || 'day';
      if (sc.q && g.qualityKey !== sc.q) { g.save.s.quality = sc.q; g.applyQuality(); }
      const t0 = performance.now();
      g.startLevel(sc.level || 30, { theme: sc.theme ? g.biomes.theme(sc.theme) || undefined : undefined, salt: sc.salt ?? 777, noProgress: true });
      const loadMs = performance.now() - t0;
      if (g.rig.fly) g.rig.fly.t = g.rig.fly.T;
      let k = 0;
      while (g.state !== 'play' && k++ < 900) g.frame();
      const P = g.L.platforms, p = P[Math.min(P.length - 2, Math.floor(P.length * (sc.at ?? 0.4)))];
      g.player.pos.set(p.x, p.top + 0.05, p.z);
      g.player.vel.set(0, 0, 0);
      g.rig.snap(g.player.pos, p.yaw + (sc.yaw || 0));
      window.ff(3);
      // هزینهٔ منطق فریم (به‌روزرسانی جهان و ذره‌ها، بدون رندر)
      const t1 = performance.now();
      window.ff(40);
      const frameMs = (performance.now() - t1) / 40;
      return Object.assign(window.measure(), { loadMs, frameMs });
    };
    window.measure = () => {
      const w = g.world, n = g.course.neon;
      g._render(0.016); // گرم‌کردن (کامپایل شیدرها)
      g.renderer.info.autoReset = false;
      g.renderer.info.reset();
      const t = performance.now();
      g._render(0.016);
      const renderMs = performance.now() - t;
      const calls = g.renderer.info.render.calls, tris = g.renderer.info.render.triangles;
      g.renderer.info.autoReset = true;
      const sky = w.sky.material.uniforms;
      return {
        theme: g.L.theme.id, worldTheme: w.theme.id, name: w.theme.name, q: g.qualityKey, tod: w.tod, neon: w.neon || 0,
        calls, tris, renderMs,
        scenery: !!w.sceneryGroup.getObjectByName('biome-' + g.L.theme.scenery),
        music: g.audio.themeId, stars: sky.uStars.value, night: w.shared.uNight.value, bloom: w.bloom[0], top: sky.uTop.value.getHexString(),
        strips: !!(n && n.mesh.visible), lamps: !!(n && n.pts && n.pts.visible), neonObj: !!n,
        trimL: g.course.mats.trim.color.r + g.course.mats.trim.color.g + g.course.mats.trim.color.b,
        sunY: w.sunDir.y,
      };
    };
  });
  const shot = (name) => page.screenshot({ path: path.join(SHOTS, `biomes-${name}.png`) });
  const run = (sc) => page.evaluate((sc) => window.biome(sc), sc);
  return { ctx, page, errs, shot, run };
}

async function desktop(browser) {
  const dev = 'desktop';
  const { ctx, page, errs, shot, run } = await open(browser, { viewport: { width: 1280, height: 720 } });

  // ---------- ۱. داده: محیط‌ها، چرخش مراحل، نقشهٔ سفر ----------
  const data = await page.evaluate(() => {
    const g = window.__game, m = g.show && g.show.map;
    return {
      api: !!g.biomes && typeof g.biomes.setTimeOfDay === 'function',
      themes: g.biomes.ids.map((id) => !!g.biomes.theme(id)),
      names: g.biomes.ids.map((id) => g.biomes.theme(id).name),
      regions: m ? [3, 5, 8].map((k) => m.regionTheme(k, 'forward').id) : null,
      todBad: (g.save.s.timeOfDay = 'garbage', g.biomes.timeOfDay()),
    };
  });
  check(`${dev} biomes API and themes`, data.api && data.themes.every(Boolean) && new Set(data.names).size === 3, JSON.stringify(data));
  check(`${dev} rotation: levels 25/41/65 are ruins/skycastle/planets (map regions)`, data.regions && data.regions.join() === IDS.join(), JSON.stringify(data.regions));
  check(`${dev} unknown timeOfDay reads as auto`, data.todBad === 'auto', data.todBad);
  // مراحل واقعی هر سرزمین (۸ مرحله)؛ محیط ویژهٔ فصل ممکن است روی چندتایشان بنشیند، ولی هیچ‌کدام محیط چرخشی دیگری نیست
  const rot = await page.evaluate((ids) => {
    const g = window.__game, m = g.show.map;
    g.save.s.mode = 'forward';
    g.save.s.timeOfDay = 'day';
    const rotIds = new Set(Array.from({ length: 18 }, (_, k) => m.regionTheme(k, 'forward').id));
    return ids.map((id, i) => {
      const first = [25, 41, 65][i], got = [];
      for (let lv = first; lv < first + 8; lv++) { g.startLevel(lv, { noProgress: true }); got.push(g.L.theme.id); }
      const hits = got.filter((t) => t === id).length, wrong = got.filter((t) => t !== id && rotIds.has(t));
      return { id, ok: hits >= 3 && !wrong.length, got: got.join(' ') };
    });
  }, IDS);
  check(`${dev} normal levels get the new biomes (seasonal theme may replace some)`, rot.every((r) => r.ok), JSON.stringify(rot));

  // ---------- ۲. محیط‌های قبلی (مبنا) و سه زیست‌بوم روی سه کیفیت ----------
  const base = {};
  for (const id of ['sunset', 'neon', 'space']) base[id] = await run({ theme: id, q: 'medium' });
  const baseCalls = Math.max(...Object.values(base).map((b) => b.calls));
  const baseFrame = Math.max(...Object.values(base).map((b) => b.frameMs));
  const baseRender = Math.max(...Object.values(base).map((b) => b.renderMs));
  console.log('  baseline medium:', Object.values(base).map((b) => `${b.theme} ${b.calls} calls ${(b.tris / 1000) | 0}k tris ${b.frameMs.toFixed(2)}+${b.renderMs.toFixed(0)} ms`).join(' · '));
  const med = {};
  for (const id of IDS) {
    const per = {};
    for (const q of ['low', 'medium', 'high']) {
      const n0 = errs.length;
      const r = await run({ theme: id, q, yaw: 0.6 });
      per[q] = r;
      console.log(`  ${id} ${q}: ${r.calls} calls ${(r.tris / 1000) | 0}k tris, load ${r.loadMs.toFixed(0)} ms, frame ${r.frameMs.toFixed(2)} ms, render ${r.renderMs.toFixed(0)} ms`);
      check(`${dev} ${id} ${q}: loads with its scenery and music, no errors`, r.theme === id && r.scenery && r.music === id && r.tod === 'day' && errs.length === n0, JSON.stringify({ r, e: errs.slice(n0, n0 + 3) }));
      await shot(`${dev}-${id}-${q}`);
    }
    med[id] = per.medium;
    check(`${dev} ${id}: medium draw calls ≤ existing themes + 15`, per.medium.calls <= baseCalls + 15, `${per.medium.calls} vs ${baseCalls}`);
    check(`${dev} ${id}: low ≤ medium ≤ high draw calls`, per.low.calls <= per.medium.calls && per.medium.calls <= per.high.calls + 2, `${per.low.calls}/${per.medium.calls}/${per.high.calls}`);
    check(`${dev} ${id}: frame cost close to existing themes`, per.medium.frameMs <= baseFrame * 1.6 + 1.5 && per.medium.renderMs <= baseRender * 2 + 30, `frame ${per.medium.frameMs.toFixed(2)} vs ${baseFrame.toFixed(2)} ms, render ${per.medium.renderMs.toFixed(0)} vs ${baseRender.toFixed(0)} ms`);
  }
  check(`${dev} biomes look distinct (sky colours)`, new Set(IDS.map((id) => med[id].top)).size === 3 && IDS.every((id) => !Object.values(base).some((b) => b.top === med[id].top)), IDS.map((id) => med[id].top).join());
  // نمای کناری برای عکس مناظر
  for (const id of IDS) { await run({ theme: id, q: 'high', yaw: 1.3 }); await shot(`${dev}-${id}-side`); }

  // ---------- ۳. شب و نئون ----------
  const n0 = errs.length;
  const rDay = med.ruins;
  const rNight = await run({ theme: 'ruins', q: 'medium', tod: 'night', yaw: 0.6 });
  await run({ theme: 'ruins', q: 'medium', tod: 'night', yaw: 1.3 });
  await shot(`${dev}-ruins-night`);
  check(`${dev} ruins night: stars, neon strips and lamps, stronger bloom`, rNight.tod === 'night' && rNight.neon === 1 && rNight.stars > 0 && rNight.night === 1 && rNight.strips && rNight.bloom > rDay.bloom && rNight.trimL > rDay.trimL, JSON.stringify(rNight));
  check(`${dev} ruins night: ≤ 4 extra draw calls`, rNight.calls <= rDay.calls + 4, `${rDay.calls} → ${rNight.calls}`);
  const sDay = base.sunset;
  const sNight = await run({ theme: 'sunset', q: 'medium', tod: 'night' });
  check(`${dev} sunset night: ≤ 4 extra draw calls`, sNight.calls <= sDay.calls + 4, `${sDay.calls} → ${sNight.calls}`);
  await run({ theme: 'sunset', q: 'medium', tod: 'night', yaw: 0.4 });
  await shot(`${dev}-sunset-night`);
  check(`${dev} existing theme (sunset) gets a night variant`, sNight.theme === 'sunset' && sNight.tod === 'night' && sNight.top !== sDay.top && sNight.stars > 0 && sNight.strips && sNight.lamps && /\(شب\)/.test(sNight.name), JSON.stringify(sNight));
  const kNight = await run({ theme: 'skycastle', q: 'medium', tod: 'night', yaw: 0.9 });
  await shot(`${dev}-skycastle-night`);
  check(`${dev} skycastle night`, kNight.tod === 'night' && kNight.strips && kNight.stars > 0, JSON.stringify(kNight));
  const pNight = await run({ theme: 'planets', q: 'medium', tod: 'night' });
  check(`${dev} planets (already night) keeps its sky at night`, pNight.top === med.planets.top && pNight.strips, `${med.planets.top} → ${pNight.top}`);
  const lowDay = await run({ theme: 'ruins', q: 'low' });
  const lowNight = await run({ theme: 'ruins', q: 'low', tod: 'night' });
  await shot(`${dev}-ruins-low-night`);
  check(`${dev} low quality night: cheaper (no strip mesh), trims still brighter`, lowNight.tod === 'night' && !lowNight.neonObj && lowNight.calls <= lowDay.calls + 1 && lowNight.trimL > lowDay.trimL && lowNight.stars > 0, JSON.stringify({ day: lowDay.calls, night: lowNight.calls, t0: lowDay.trimL, t1: lowNight.trimL }));
  check(`${dev} night levels: no errors`, errs.length === n0, errs.slice(n0, n0 + 3).join(' | '));

  // ---------- ۴. چرخهٔ روز ← غروب ← شب ----------
  const c0 = errs.length;
  const cyc = await page.evaluate(() => {
    const g = window.__game;
    const r0 = window.biome({ theme: 'sunset', q: 'medium', tod: 'cycle' });
    const cy = g.world.cycle;
    if (!cy) return { r0, cycle: false };
    const at = (x) => { cy.t = cy.delay + cy.dur * x; window.ff(2); return window.measure(); };
    const mid = at(0.5), late = at(0.75), end = at(1);
    return { r0, cycle: true, dur: cy.dur, mid, late, end };
  });
  check(`${dev} cycle starts with the race`, cyc.cycle && cyc.r0.tod === 'cycle' && cyc.r0.neon === 0 && cyc.dur >= 20 && cyc.dur <= 150, JSON.stringify({ r0: cyc.r0 && cyc.r0.tod, dur: cyc.dur }));
  if (cyc.cycle) {
    check(`${dev} cycle: dusk at the halfway point (low sun, no neon yet)`, cyc.mid.sunY < cyc.r0.sunY && cyc.mid.neon < 0.05 && !cyc.mid.strips, JSON.stringify({ sun: [cyc.r0.sunY, cyc.mid.sunY], neon: cyc.mid.neon }));
    check(`${dev} cycle: night at the end (neon, stars, strips)`, cyc.late.neon > 0 && cyc.late.neon < 1 && cyc.end.neon === 1 && cyc.end.night > 0.99 && cyc.end.stars > 0.99 && cyc.end.strips && cyc.end.bloom > cyc.r0.bloom, JSON.stringify({ late: cyc.late.neon, end: cyc.end }));
    check(`${dev} cycle: ≤ 4 extra draw calls`, cyc.end.calls <= cyc.r0.calls + 4, `${cyc.r0.calls} → ${cyc.end.calls}`);
  }
  await shot(`${dev}-cycle-end`);
  const nativeCycle = await run({ theme: 'neon', q: 'medium', tod: 'cycle' });
  check(`${dev} cycle on an already-night theme = night, no cycle`, nativeCycle.tod === 'night' && !(await page.evaluate(() => !!window.__game.world.cycle)), JSON.stringify(nativeCycle.tod));
  check(`${dev} cycle: no errors`, errs.length === c0, errs.slice(c0, c0 + 3).join(' | '));

  // ---------- ۵. خودکار با ساعت واقعی (و پیام یک‌باره) ----------
  const auto = await page.evaluate(() => {
    const g = window.__game, gh = Date.prototype.getHours;
    const out = {};
    try {
      delete g.save.data.biomes;
      Date.prototype.getHours = () => 13;
      out.noon = window.biome({ theme: 'morning', q: 'low', tod: 'auto' }).tod;
      Date.prototype.getHours = () => 21;
      out.evening = window.biome({ theme: 'morning', q: 'low', tod: 'auto' }).tod;
      Date.prototype.getHours = () => 5;
      out.dawn = window.biome({ theme: 'morning', q: 'low', tod: 'auto' }).tod;
      Date.prototype.getHours = () => 6;
      out.six = window.biome({ theme: 'morning', q: 'low', tod: 'auto' }).tod;
      Date.prototype.getHours = () => 22;
      g.save.s.timeOfDay = 'day';
      g.startLevel(30, { salt: 777, noProgress: true });
      out.forcedDay = g.world.tod;
    } finally { Date.prototype.getHours = gh; }
    out.tip = !!(g.save.data.biomes && g.save.data.biomes.nightTip);
    return out;
  });
  check(`${dev} auto: night 19:00–06:00, day otherwise; «always day» wins`, auto.noon === 'day' && auto.evening === 'night' && auto.dawn === 'night' && auto.six === 'day' && auto.forcedDay === 'day', JSON.stringify(auto));
  check(`${dev} auto: first automatic night shows the tip once`, auto.tip, JSON.stringify(auto));

  // ---------- ۶. ردیف «زمان روز» در تنظیمات ← نور ----------
  await page.evaluate(() => { const g = window.__game; g.save.s.timeOfDay = 'day'; g.toMenu ? g.toMenu() : g.ui.show('menu'); window.ff(2); });
  await settingsRow(page, dev, false, shot);
  check(`${dev} no page errors`, errs.length === 0, errs.slice(0, 5).join(' | '));
  await ctx.close();
}

// ردیف تنظیم: فقط در زبانهٔ نور، کلیک‌پذیر در مرکز، ذخیره در save.s.timeOfDay و اعمال روی مرحلهٔ باز
async function settingsRow(page, dev, touch, shot) {
  const tap = (sel) => (touch ? page.tap(sel) : page.click(sel));
  await page.evaluate(() => { const g = window.__game; if (g.state !== 'menu' && g.toMenu) g.toMenu(); });
  await page.evaluate(() => window.__game.ui.openSettings('menu'));
  await tap('#setTabs .tab[data-tab="light"]');
  const row = await page.evaluate(() => {
    const sel = document.getElementById('biomesTod');
    if (!sel) return { ok: false };
    sel.scrollIntoView({ block: 'center' });
    const r = sel.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { ok: true, w: r.width, h: r.height, hit: hit === sel || sel.contains(hit), value: sel.value, opts: [...sel.options].map((o) => o.value).join(), inRow: !!sel.closest('.biomes-tod') };
  });
  check(`${dev} settings: «زمان روز» row in the light tab, clickable at its centre`, row.ok && row.hit && row.inRow && row.h >= 24 && row.opts === 'auto,day,night,cycle' && row.value === 'day', JSON.stringify(row));
  await shot(`${dev}-settings-light`);
  await page.selectOption('#biomesTod', 'night');
  const saved = await page.evaluate(() => window.__game.save.s.timeOfDay);
  check(`${dev} settings: choosing «همیشه شب» saves timeOfDay`, saved === 'night', saved);
  await tap('#setTabs .tab[data-tab="mode"]');
  const other = await page.evaluate(() => !!document.getElementById('biomesTod'));
  check(`${dev} settings: row only in the light tab`, !other);
  // تغییر وسط مرحله: جهان فوراً شب می‌شود و برمی‌گردد
  const live = await page.evaluate(() => {
    const g = window.__game;
    g.ui.show('menu');
    g.save.s.timeOfDay = 'day';
    g.startLevel(30, { salt: 777, noProgress: true });
    window.ff(5);
    const before = g.world.tod;
    g.biomes.setTimeOfDay('night');
    const after = g.world.tod, neon = g.world.neon, saved = g.save.s.timeOfDay;
    g.biomes.setTimeOfDay('day');
    return { before, after, neon, saved, back: g.world.tod };
  });
  check(`${dev} settings: change applies to the open level`, live.before === 'day' && live.after === 'night' && live.neon === 1 && live.saved === 'night' && live.back === 'day', JSON.stringify(live));
}

async function phone(browser) {
  const dev = 'Pixel7';
  const { ctx, page, errs, shot, run } = await open(browser, devices['Pixel 7']);
  for (const id of IDS) {
    const r = await run({ theme: id, q: 'medium' });
    check(`${dev} ${id} medium portrait`, r.theme === id && r.scenery, `${r.calls} calls`);
    await shot(`${dev}-${id}`);
  }
  const n = await run({ theme: 'ruins', q: 'medium', tod: 'night' });
  check(`${dev} ruins night portrait`, n.tod === 'night' && n.strips, `${n.calls} calls`);
  await shot(`${dev}-ruins-night`);
  await run({ theme: 'skycastle', q: 'low', tod: 'night' });
  await shot(`${dev}-skycastle-low-night`);
  await page.evaluate(() => { const g = window.__game; g.save.s.timeOfDay = 'day'; if (g.toMenu) g.toMenu(); window.ff(2); });
  await settingsRow(page, dev, true, shot);
  check(`${dev} no page errors`, errs.length === 0, errs.slice(0, 5).join(' | '));
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    await desktop(browser);
    await phone(browser);
  } catch (e) {
    failed++;
    console.log('FAIL exception — ' + (e.stack || e));
  }
  await browser.close();
  console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
  process.exit(failed ? 1 : 0);
})();
