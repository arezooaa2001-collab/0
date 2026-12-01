// آزمون «مسابقهٔ آیتمی» در مرورگر: شروع از مرکز حالت‌ها با کلیک، گرفتن آیتم از جعبه، استفاده از همهٔ آیتم‌ها روی رقبا،
// استفادهٔ رقبا روی بازیکن (فلش هشدار، گیجی، مرکب، حباب، دزدی سکه، عسل)، اصلاح‌گر «جعبه‌های آیتم»، دکمهٔ لمسی روی Pixel 7
// (عمودی/افقی، چپ‌دست) و رومیزی بدون هم‌پوشانی، رقبای ساده در کیفیت کم، هزینهٔ هر فریم و نبود خطای صفحه.
// اجرا: node tests/items-flow.cjs [نشانی بازی]   (پیش‌فرض dist/index.html؛ عکس‌ها در SHOT_DIR اگر داده شود)
const { chromium, devices } = require('playwright');
const path = require('path');
const URL = process.argv[2] || 'file://' + path.resolve(__dirname, '../dist/index.html');
const SHOTS = process.env.SHOT_DIR || '';
const KEY = 'ouj_parkour_save_v1';
let fails = 0;
const ok = (c, msg) => { console.log(`${c ? '✔' : '✘'} ${msg}`); if (!c) fails++; };

async function open(browser, dev, quality, extra = {}) {
  const { lefty, ...view } = extra;
  const ctx = await browser.newContext(dev === 'desktop' ? { viewport: { width: 1280, height: 720 } } : { ...devices['Pixel 7'], ...view });
  await ctx.addInitScript(([key, q, lefty]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ version: 2, settings: { quality: q, leftHanded: lefty, lab: { weather: false, godrays: false } } }));
    // پنجرهٔ جایزهٔ ورود و راهنما روی کنترل‌ها می‌افتند
    setInterval(() => { const o = document.getElementById('progLogin'); if (o && !o.hidden) o.hidden = true; const h = document.getElementById('hint'); if (h && !h.hidden) h.hidden = true; }, 50);
  }, [KEY, quality, !!lefty]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`${dev}: ${e.message} ${(e.stack || '').split('\n').slice(1, 3).join(' ')}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${dev} console: ${m.text()}`); });
  await page.goto(URL);
  await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 180000 });
  // حلقهٔ رندر خاموش (SwiftShader کند است)؛ فریم‌ها دستی و رندر فقط پیش از عکس
  await page.evaluate(() => {
    const g = window.__game;
    g.renderer.setAnimationLoop(null);
    g.clock.getDelta = () => 1 / 60;
    window.__rr = g.render.bind(g);
    g.render = () => {};
    g.save.data.infiniteCoins = true;
    window.__step = (n, render = true) => { for (let i = 0; i < n; i++) g.frame(); if (render) window.__rr(1 / 60); };
    window.__toPlay = () => { if (g.rig.fly) g.rig.fly.t = g.rig.fly.T; let k = 0; while (g.state !== 'play' && k++ < 900) g.frame(); return g.state; };
    // بازیکن پشت سر یک رقیب، روی همان سکو
    window.__near = (r, back) => {
      const b = r.bot, pl = g.player, P = b.pilot ? b.pilot.pl : null;
      const col = P ? P.groundCol || P.lastGround : g.course.colliders[b.local.p];
      pl.pos.set(b.pos.x - Math.sin(b.yaw) * back, b.pos.y + 0.05, b.pos.z - Math.cos(b.yaw) * back);
      pl.vel.set(0, 0, 0);
      if (col) { pl.groundCol = g.course.colliders[col.id]; pl.lastGround = pl.groundCol; }
      pl.yaw = b.yaw;
      g.rig.snap(pl.pos, b.yaw);
      for (const o of g.items.racers) { o.graceT = 0; o.bubble = 0; o.pend = null; }
    };
    // بازیکن وسط اولین سکوی ثابتِ مسیر که از نظر پیشرفت جلوتر از «after» است
    window.__aheadOf = (after) => {
      const L = g.L, it = g.items, pl = g.player;
      for (let k = 0; k < L.route.length - 3; k++) {
        const e = L.route[k];
        if (e.type !== 'run' || !e.b) continue;
        const p = L.platforms[e.b.p];
        if (p.kind !== 'static' || p.hidden || g.bots.platRoute.get(p.id) + 0.5 <= after) continue;
        pl.pos.set(p.x, p.top + 0.02, p.z);
        pl.vel.set(0, 0, 0);
        pl.groundCol = pl.lastGround = g.course.colliders[p.id];
        pl.grounded = true;
        pl.yaw = p.yaw;
        g.rig.snap(pl.pos, p.yaw);
        return p.id;
      }
      return -1;
    };
  });
  return { ctx, page, errors };
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `items-${name}.png`), timeout: 120000 }); };

// هم‌پوشانی دکمهٔ آیتم با دکمه‌ها و نوارهای دیگر + کلیک‌پذیری وسطش
async function overlap(page) {
  return page.evaluate(() => {
    const slot = document.getElementById('itemsSlot');
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.closest('[hidden]') && getComputedStyle(e).visibility !== 'hidden'; };
    const R = slot.getBoundingClientRect();
    const others = [...document.querySelectorAll('#touch .tbtn, #socialEmote, #hud button, #hud .hud-top > *, #hud .hud-bars > *, .modes-hud')].filter((e) => e !== slot && !slot.contains(e) && vis(e));
    const hits = others.filter((e) => { const b = e.getBoundingClientRect(); return R.left < b.right - 1 && b.left < R.right - 1 && R.top < b.bottom - 1 && b.top < R.bottom - 1; }).map((e) => e.id || e.className);
    const cx = R.left + R.width / 2, cy = R.top + R.height / 2;
    const at = document.elementFromPoint(cx, cy);
    // دکمه‌های لمسی دیگر هم بین خودشان
    const tb = [...document.querySelectorAll('#touch .tbtn')].filter(vis);
    const pair = [];
    for (let i = 0; i < tb.length; i++) for (let j = i + 1; j < tb.length; j++) {
      const a = tb[i].getBoundingClientRect(), b = tb[j].getBoundingClientRect();
      if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) pair.push(`${tb[i].id}/${tb[j].id}`);
    }
    return { visible: vis(slot), rect: [R.left, R.top, R.width, R.height].map(Math.round), hits, clickable: !!at && (at === slot || slot.contains(at)), inScreen: R.left >= 0 && R.top >= 0 && R.right <= innerWidth && R.bottom <= innerHeight, pair, cx, cy };
  });
}

async function desktop(browser) {
  const { page, errors } = await open(browser, 'desktop', 'medium');
  // ---------- شروع از مرکز حالت‌ها ----------
  await page.click('#btnModes', { timeout: 20000 });
  await page.waitForTimeout(300);
  const card = page.locator('#modes .modes-card', { hasText: 'مسابقهٔ آیتمی' });
  ok(await card.count() === 1, 'item race card in modes hub');
  await shot(page, 'hub');
  await card.locator('button').click({ timeout: 20000 });
  await page.evaluate(() => window.__toPlay());
  // همان حالت، با مسیر ثابت (آزمون تکرارپذیر)
  const st = await page.evaluate(() => { const g = window.__game; g.startLevel(g.level, { ...g.levelExtra, salt: 4242 }); return window.__toPlay(); });
  const info = await page.evaluate(() => { const g = window.__game, it = g.items; return { kind: g.kind, active: it.active, mutator: it.mutator, boxes: it.boxes.length, racers: it.racers.length, kinds: [...new Set(it.racers.map((r) => r.kind))].join(','), pu: g.course.pw.powerups.every((b) => b.taken) }; });
  ok(st === 'play' && info.kind === 'itemrace' && info.active && !info.mutator, `item race running: ${JSON.stringify(info)}`);
  ok(info.boxes >= 3 && info.pu, 'boxes placed and normal power-ups disabled');
  // ---------- جعبه: قرعهٔ آیتم ----------
  const roll = await page.evaluate(() => {
    const g = window.__game, it = g.items, b = it.boxes[0];
    g.player.pos.set(b.x, b.y - 1, b.z);
    window.__step(3, false);
    const during = { roll: it.me.roll > 0, cls: document.getElementById('itemsSlot').className, taken: b.taken };
    window.__step(80, false);
    return { during, item: it.me.item, cls: document.getElementById('itemsSlot').className, icon: document.querySelector('#itemsSlot .ic').textContent };
  });
  ok(roll.during.roll && roll.during.taken && /rolling/.test(roll.during.cls), `box pickup starts roulette: ${JSON.stringify(roll.during)}`);
  ok(!!roll.item && /has/.test(roll.cls), `roulette lands on an item: ${roll.item} ${roll.icon}`);
  await shot(page, 'slot-has');
  // ---------- R روی صفحه‌کلید ----------
  const used0 = await page.evaluate(() => window.__game.items.stats.used);
  await page.evaluate(() => window.__game.items.give('bubble'));
  await page.keyboard.press('KeyR');
  const used1 = await page.evaluate(() => ({ used: window.__game.items.stats.used, bubble: window.__game.items.me.bubble > 0, stat: window.__game.save.data.stats2.itemsUsed || 0 }));
  ok(used1.used === used0 + 1 && used1.bubble && used1.stat > 0, `R key uses the item (bubble) ${JSON.stringify(used1)}`);
  const empty = await page.evaluate(() => window.__game.items.use());
  ok(empty === false, 'using with an empty slot does nothing');
  const ov = await overlap(page);
  ok(ov.visible && !ov.hits.length && ov.clickable && ov.inScreen, `desktop slot: ${JSON.stringify(ov)}`);
  // ---------- همهٔ آیتم‌ها روی رقبا ----------
  await page.evaluate(() => window.__step(60 * 3, false)); // رقبا پخش شوند
  const res = [];
  const all = ['rocket', 'freeze', 'shock', 'honey', 'ink', 'thunder', 'heist', 'pepper', 'portal'];
  for (const id of all) {
    const r = await page.evaluate((id) => {
      const g = window.__game, it = g.items;
      // جلوترین رقیبِ زنده که روی زمین است (برای مرکب و آذرخش باید جلوتر از بازیکن باشد)
      const bots = it.racers.filter((o) => o.bot && it.alive(o));
      const t = bots.sort((a, b) => it.prog(a) - it.prog(b))[Math.floor(bots.length / 2)] || bots[0];
      window.__near(t, id === 'honey' ? -2.2 : 2.6);
      if (id === 'ink' || id === 'thunder' || id === 'rocket') { const lg = g.course.colliders[g.L.start.plat]; g.player.lastGround = lg; } // بازیکن عقب‌تر حساب شود
      if (id === 'portal') { window.__aheadOf(3); for (let i = 0; i < 30 && !it.safe(it.me); i++) g.frame(); }
      const hits0 = it.stats.hits, coins0 = g.picked, prog0 = it.prog(it.me);
      it.give(id);
      const used = it.useItem(it.me);
      window.__step(id === 'rocket' ? 10 : 6);
      const mid = { rockets: it.rockets.length, honey: it.honey.length, waves: it.fx.waves.filter((w) => w.active).length, bolts: it.fx.bolts.filter((b) => b.active).length };
      return { id, used, mid, target: t.id, hits0, coins0, prog0 };
    }, id);
    await shot(page, `use-${id}`);
    const after = await page.evaluate((r) => {
      const g = window.__game, it = g.items;
      for (let i = 0; i < 150; i++) { g.frame(); if (r.id === 'honey' && it.stats.hits > r.hits0) break; }
      const t = it.racers.find((o) => o.id === r.target);
      return { hits: it.stats.hits - r.hits0, coins: g.picked - r.coins0, prog: it.prog(it.me) - r.prog0, fire: it.me.fireT > 0 || g.player.boostT > 0, tstate: it.statusOf(t), pend: t.pend && t.pend.kind };
    }, r);
    res.push(`${r.id}: used=${r.used} mid=${JSON.stringify(r.mid)} → hits+${after.hits} coins+${after.coins} prog+${after.prog.toFixed(1)} target=${r.target}[${after.tstate}${after.pend ? ' pend:' + after.pend : ''}]`);
    if (id === 'rocket') ok(r.mid.rockets === 1 && after.hits >= 1, 'rocket flies and hits a rival');
    if (id === 'freeze' || id === 'shock') ok(r.mid.waves >= 1 && after.hits >= 1, `${id} wave hits nearby rivals`);
    if (id === 'honey') ok(r.mid.honey >= 1, 'honey puddle dropped');
    if (id === 'thunder') ok(r.mid.bolts >= 1 && after.hits >= 1, 'thunder strikes racers ahead');
    if (id === 'ink') ok(after.hits >= 1, 'ink splashes racers ahead');
    if (id === 'heist') ok(after.coins >= 3, 'heist steals coins');
    if (id === 'pepper') ok(after.fire, 'pepper boosts');
    if (id === 'portal') ok(r.used && after.prog > 0, 'portal moves the player forward');
  }
  console.log('  ' + res.join('\n  '));
  // ---------- رقبا روی بازیکن ----------
  const vs = await page.evaluate(() => {
    const g = window.__game, it = g.items, out = {};
    // بازیکن جلوتر از همه، روی یک سکوی ثابت؛ جلوترین رقیب (پشت سرش) شلیک کند
    for (const o of it.racers) { o.graceT = 0; o.bubble = 0; o.pend = null; }
    const len = g.L.route.length;
    const bots = it.racers.filter((o) => o.bot && it.alive(o) && it.prog(o) < len - 12).sort((a, b) => it.prog(b) - it.prog(a));
    const shooter = bots[0] || it.racers[1];
    out.plat = window.__aheadOf(it.prog(shooter));
    out.ahead = it.nextAhead(shooter) === it.me;
    out.dbg = `shooter=${shooter.id} prog=${it.prog(shooter).toFixed(1)} me=${it.prog(it.me).toFixed(1)} next=${(it.nextAhead(shooter) || {}).id} alive=${it.alive(it.me)} len=${g.L.route.length}`;
    it.give('rocket', shooter.id);
    it.useItem(shooter);
    window.__step(6);
    out.warn = !document.querySelector('.items-warn').hidden && !document.querySelector('.items-warn-lb').hidden;
    out.shooter = shooter.id;
    return out;
  });
  ok(vs.ahead, `player is next ahead of the shooter (${vs.dbg})`);
  ok(vs.warn, 'incoming rocket shows the red warning arrow');
  await shot(page, 'warn');
  const hitMe = await page.evaluate(() => {
    const g = window.__game, it = g.items;
    let n = 0;
    while (it.rockets.length && n++ < 300) g.frame();
    for (let i = 0; i < 20 && !g.player.stumbleT; i++) g.frame();
    return { stumble: g.player.stumbleT > 0 || it.me.dizzyT > 0 || !!it.me.pend, taken: it.stats.taken, warn: !document.querySelector('.items-warn').hidden };
  });
  ok(hitMe.stumble && hitMe.taken >= 1 && !hitMe.warn, `rival rocket stuns the player ${JSON.stringify(hitMe)}`);
  await page.evaluate(() => window.__step(2));
  await shot(page, 'hit-me');
  const ink = await page.evaluate((sid) => {
    const g = window.__game, it = g.items, s = it.racers.find((o) => o.id === sid);
    it.me.graceT = 0;
    it.give('ink', s.id);
    it.useItem(s);
    for (let i = 0; i < 40 && !it.me.blindT; i++) g.frame();
    window.__step(20);
    return { blind: it.me.blindT > 0, op: +getComputedStyle(document.querySelector('.items-ink')).opacity };
  }, vs.shooter);
  ok(ink.blind && ink.op > 0.5, `rival ink blinds the player ${JSON.stringify(ink)}`);
  await shot(page, 'ink-me');
  const blk = await page.evaluate((sid) => {
    const g = window.__game, it = g.items, s = it.racers.find((o) => o.id === sid);
    for (let i = 0; i < 300 && it.me.blindT > 0; i++) g.frame();
    // بازیکن دوباره جلوی رقیب، روی زمین
    const ahead = () => { window.__aheadOf(it.prog(s)); for (let i = 0; i < 30 && !it.safe(it.me); i++) g.frame(); for (const o of it.racers) o.graceT = 0; };
    ahead();
    it.give('bubble');
    it.use();
    window.__step(4);
    ahead();
    const b0 = it.stats.blocked;
    it.give('thunder', s.id);
    it.useItem(s);
    window.__step(4);
    const blocked = it.stats.blocked - b0;
    it.me.graceT = 0;
    g.picked = 10;
    it.hit(it.me, 'heist', s);
    const lost = 10 - g.picked;
    ahead();
    const pl = g.player;
    const [lx, lz] = pl.localOf(pl.groundCol, pl.pos.x, pl.pos.z);
    it.addHoney(s, pl.groundCol.p.id, lx, lz);
    for (let i = 0; i < 30 && !(it.me.honeyT > 0); i++) g.frame();
    g.frame();
    const honey = it.me.honeyT > 0, spd = pl.mods.speed;
    window.__step(6);
    return { blocked, lost, honey, spd, blockStat: g.save.data.stats2.itemBlocks || 0 };
  }, vs.shooter);
  ok(blk.blocked === 1 && blk.blockStat >= 1, `bubble blocks a rival thunder ${JSON.stringify(blk)}`);
  ok(blk.lost >= 3, 'rival heist takes the player\'s coins');
  ok(blk.honey && blk.spd < 0.6, 'rival honey slows the player');
  await shot(page, 'honey-me');
  // ---------- پایان ----------
  const fin = await page.evaluate(() => {
    const g = window.__game;
    g.finishRace();
    let k = 0;
    while (g.state !== 'results' && k++ < 600) g.frame();
    return { title: document.getElementById('resTitle').textContent, lines: [...document.querySelectorAll('#resLines .res-line')].map((e) => e.textContent), wins: (g.save.data.stats2 || {}).itemraceWins || 0, hits: (g.save.data.stats2 || {}).itemHits || 0 };
  });
  ok(fin.lines.some((l) => l.includes('🎁')) && /آیتمی/.test(fin.title), `results: "${fin.title}" | ${fin.lines.join(' | ')}`);
  await page.evaluate(() => window.__rr(1 / 60));
  await shot(page, 'results');
  const win = await page.evaluate(() => {
    const g = window.__game;
    const w0 = (g.save.data.stats2 || {}).itemraceWins || 0;
    g.restart();
    window.__toPlay();
    window.__step(10, false);
    g.finishRace();
    let k = 0;
    while (g.state !== 'results' && k++ < 600) g.frame();
    const A = g.save.data.achievements || {};
    return { title: document.getElementById('resTitle').textContent, wins: ((g.save.data.stats2 || {}).itemraceWins || 0) - w0, hits: (g.save.data.stats2 || {}).itemHits || 0, active: g.items.active, ach: ['item_1', 'itemhit_25', 'itemblock_10'].filter((k) => A[k]) };
  });
  ok(win.wins === 1 && win.hits >= 1 && /قهرمان/.test(win.title), `restart + win: ${JSON.stringify(win)}`);
  ok(win.ach.includes('item_1'), `achievement unlocked: ${win.ach.join(', ')}`);
  // ---------- هوش رقبا: مسابقهٔ پرآشوب (رقبا مدام آیتم می‌گیرند) ----------
  const ai = await page.evaluate(() => {
    const g = window.__game, it = g.items;
    g.restart();
    window.__toPlay();
    const counts = {}, hitAt = new Map();
    let applies = 0, itemFalls = 0, falls = 0;
    const orig = it.useItem.bind(it), ap = it.apply.bind(it);
    it.useItem = (r) => { const id = r.item; const ok = orig(r); if (ok && r.bot) counts[id] = (counts[id] || 0) + 1; return ok; };
    it.apply = (r, kind, src) => { if (r.bot && kind !== 'heist') { applies++; hitAt.set(r.id, g.t); } return ap(r, kind, src); };
    const fell = g.bots.events.botFell;
    g.bots.events.botFell = (b) => { falls++; if (g.t - (hitAt.get(b.persona.id) ?? -99) < 2.5) itemFalls++; fell && fell(b); };
    const ids = ['rocket', 'honey', 'freeze', 'bubble', 'pepper', 'shock', 'ink', 'heist', 'thunder', 'portal'];
    let t0 = 0;
    const f0 = it.frame.bind(it);
    it.frame = (...a) => { const s = performance.now(); f0(...a); t0 += performance.now() - s; };
    const N = 60 * 25, T0 = performance.now();
    for (let i = 0; i < N; i++) {
      if (i % 30 === 0) for (const r of it.racers) if (r.bot && !r.item && it.alive(r)) it.give(ids[Math.floor(Math.random() * ids.length)], r.id);
      g.frame();
    }
    const all = (performance.now() - T0) / N;
    it.useItem = orig;
    it.apply = ap;
    it.frame = f0;
    g.bots.events.botFell = fell;
    return { counts, ms: t0 / N, all, applies, itemFalls, falls };
  });
  ok(Object.keys(ai.counts).length >= 6, `bots use items by themselves: ${JSON.stringify(ai.counts)}`);
  ok(ai.itemFalls <= Math.max(2, ai.applies * 0.08), `item hits rarely make a rival fall: ${ai.itemFalls} falls within 2.5 s of ${ai.applies} hits (all bot falls ${ai.falls})`);
  ok(ai.ms < 0.6, `items frame cost ${ai.ms.toFixed(3)} ms (whole frame ${ai.all.toFixed(2)} ms)`);
  // ---------- اصلاح‌گر ----------
  const mut = await page.evaluate(() => {
    const g = window.__game;
    g.toMenu();
    g.extras.pendingMods = ['items'];
    g.startLevel(g.save.data.level || 3);
    window.__toPlay();
    window.__step(30, false);
    const it = g.items, out = { kind: g.kind, active: it.active, mutator: it.mutator, boxes: it.boxes.length };
    g.finishRace();
    let k = 0;
    while (g.state !== 'results' && k++ < 600) g.frame();
    out.lines = [...document.querySelectorAll('#resLines .res-line')].map((e) => e.textContent).join(' | ');
    g.toMenu();
    out.after = it.active;
    out.speed = g.player.mods.speed;
    return out;
  });
  ok(mut.active && mut.mutator && mut.kind === 'normal' && mut.lines.includes('🎁') && !mut.after && mut.speed === 1, `items mutator in a normal race ${JSON.stringify(mut)}`);
  // کارت اصلاح‌گر در فروشگاه اصلاح‌گرها
  const modCard = await page.evaluate(() => { const g = window.__game; g.ui.show('mods'); g.ui.buildMods(); return [...document.querySelectorAll('#modsBody .item h4')].some((h) => h.textContent.includes('جعبه‌های آیتم')); });
  ok(modCard, 'mutator card listed in the modifiers shop');
  return errors;
}

async function touch(browser, name, extra) {
  const { page, errors } = await open(browser, 'Pixel 7', 'low', extra);
  await page.evaluate(() => { window.__game.modes.begin('itemrace'); window.__toPlay(); window.__step(4); });
  const kin = await page.evaluate(() => window.__game.items.racers.filter((r) => r.kind === 'kin').length);
  let ov = await overlap(page);
  ok(ov.visible && !ov.hits.length && ov.clickable && ov.inScreen && !ov.pair.length, `${name}: touch slot ${JSON.stringify(ov)}`);
  await shot(page, `touch-${name}`);
  // لمس واقعی دکمه
  await page.evaluate(() => window.__game.items.give('pepper'));
  await page.touchscreen.tap(ov.cx, ov.cy);
  const tapped = await page.evaluate(() => ({ used: window.__game.items.stats.used, fire: window.__game.items.me.fireT > 0 }));
  ok(tapped.used === 1 && tapped.fire, `${name}: tapping the slot uses the item`);
  // با همهٔ دکمه‌های خریدنی (نمایش، قلاب، تمرکز) و اندازهٔ بزرگ
  await page.evaluate(() => {
    const g = window.__game;
    g.save.data.owned.grapple = true; g.save.data.owned.focus = true; g.save.s.btnScale = 1.3;
    g.ui.updateTouchButtons();
    window.__game.items.hud.place();
  });
  ov = await overlap(page);
  ok(ov.visible && !ov.hits.length && ov.clickable && ov.inScreen && !ov.pair.length, `${name}: all buttons ×1.3 ${JSON.stringify(ov)}`);
  await page.evaluate(() => window.__step(1));
  await shot(page, `touch-${name}-big`);
  // چیدمان دلخواه a11y (دکمه‌ها جابه‌جا شده‌اند): دکمهٔ آیتم باز هم جای خالی پیدا می‌کند
  await page.evaluate(() => {
    const g = window.__game, or = innerWidth >= innerHeight ? 'landscape' : 'portrait';
    g.save.s.btnScale = 1;
    g.save.s.touchLayout = { [or]: { jump: [0.82, 0.62], slide: [0.62, 0.86], trick: [0.86, 0.86], grapple: [0.64, 0.64], focus: [0.9, 0.42] } };
    g.ui.updateTouchButtons();
    g.items.hud.place();
  });
  ov = await overlap(page);
  ok(ov.visible && !ov.hits.length && ov.clickable && ov.inScreen && !ov.pair.length, `${name}: custom a11y layout ${JSON.stringify(ov)}`);
  await page.evaluate(() => window.__step(1));
  await shot(page, `touch-${name}-custom`);
  // رقبای ساده (کیفیت کم) با آیتم‌ها
  const k = await page.evaluate(() => {
    const g = window.__game, it = g.items, out = [];
    for (const id of ['rocket', 'honey', 'freeze', 'shock', 'ink', 'pepper', 'bubble', 'heist', 'portal', 'thunder']) {
      const r = it.racers[1 + Math.floor(Math.random() * (it.racers.length - 1))];
      if (!it.alive(r)) continue;
      it.give(id, r.id);
      out.push(`${id}:${it.useItem(r)}`);
      for (let i = 0; i < 30; i++) g.frame();
    }
    for (let i = 0; i < 60 * 6; i++) g.frame();
    return out.join(' ');
  });
  ok(kin >= 1, `${name}: kinematic rivals in low quality (${kin}) used items: ${k}`);
  return errors;
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errors = [];
  try {
    errors.push(...await desktop(browser));
    errors.push(...await touch(browser, 'portrait', {}));
    errors.push(...await touch(browser, 'landscape', { viewport: { width: 915, height: 412 }, screen: { width: 915, height: 412 } }));
    errors.push(...await touch(browser, 'lefty', { lefty: true }));
  } catch (e) { errors.push('EXC ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 4).join(' ')); }
  ok(!errors.length, errors.length ? `page errors:\n  ${errors.slice(0, 10).join('\n  ')}` : 'no page errors');
  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'all passed');
  process.exit(fails ? 1 : 0);
})();
