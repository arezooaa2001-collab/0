// آزمون «آرش» در مرورگر: شروع «🧩 همکاری» و «🤝 مسابقهٔ تیمی» از مرکز حالت‌ها با کلیک واقعی، پرتاب از روی دست آرش،
// دروازهٔ صفحه‌دار (آرش صفحهٔ آن طرف را نگه می‌دارد)، پل متحرک، دروازهٔ تیمی، پاس دادن قدرتی (لمس/کلید X)، صفحهٔ نتیجهٔ تیمی،
// دکمهٔ «پاس» بدون هم‌پوشانی و قابل لمس در مرکز، روی Pixel 7 (عمودی و افقی) و رومیزی، بدون خطای صفحه.
// اجرا: node tests/companion-flow.cjs [مسیر index.html]   (عکس‌ها در SHOT_DIR اگر داده شود؛ درگاه PORT پیش‌فرض ۴۲۴۴)
const { chromium, devices } = require('playwright');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const FILE = path.resolve(process.argv[2] || path.resolve(__dirname, '../dist/index.html'));
const PORT = +(process.env.PORT || 4244);
const SHOTS = process.env.SHOT_DIR || '';
const KEY = 'ouj_parkour_save_v1';
let fails = 0;
const ok = (c, msg) => { console.log(`${c ? '✔' : '✘'} ${msg}`); if (!c) fails++; };

function serve() {
  const srv = spawn('python3', ['-m', 'http.server', String(PORT), '-d', path.dirname(FILE)], { stdio: 'ignore' });
  return new Promise((res, rej) => {
    let n = 0;
    const tryIt = () => http.get(`http://127.0.0.1:${PORT}/${path.basename(FILE)}`, (r) => { r.resume(); res(srv); }).on('error', () => (n++ > 60 ? rej(new Error('server')) : setTimeout(tryIt, 150)));
    tryIt();
  });
}

async function open(browser, dev) {
  const ctx = await browser.newContext(dev.ctx);
  await ctx.addInitScript((key) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ version: 2, settings: { quality: 'medium', lab: { weather: false } } }));
    setInterval(() => { const o = document.getElementById('progLogin'); if (o) o.remove(); const h = document.getElementById('hint'); if (h && !h.hidden) h.hidden = true; }, 50);
  }, KEY);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`${dev.name}: ${e.message} ${(e.stack || '').split('\n').slice(1, 3).join(' ')}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${dev.name} console: ${m.text()}`); });
  await page.goto(`http://127.0.0.1:${PORT}/${path.basename(FILE)}`);
  await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 180000 });
  await page.evaluate(() => {
    const g = window.__game;
    g.renderer.setAnimationLoop(null);
    g.clock.getDelta = () => 1 / 60;
    window.__rr = g.render.bind(g);
    g.render = () => {};
    g.save.data.infiniteCoins = true; // همهٔ حالت‌ها باز (کد مخفی)
    window.__inp = { x: 0, z: 0, mag: 0, jump: false, jumpHeld: false, slide: false, slideHeld: false, camDX: 0, camDY: 0 };
    g.input.read = () => window.__inp;
    window.__step = (n, render = false) => { for (let i = 0; i < n; i++) g.frame(); if (render) window.__rr(1 / 60); };
    window.__toPlay = () => { if (g.rig.fly) g.rig.fly.t = g.rig.fly.T; let k = 0; while (g.state !== 'play' && k++ < 900) g.frame(); return g.state; };
    // بازیکن را تا یک نقطهٔ محلی روی سکو راه ببر (ورودی جهان-مختصات)
    const W = (p, lx, lz) => { const c = Math.cos(p.yaw), s = Math.sin(p.yaw); return { x: p.x + c * lx + s * lz, z: p.z - s * lx + c * lz }; };
    window.__walk = (pid, lx, lz, tol = 0.35, max = 900) => {
      const p = g.L.platforms[pid], w = W(p, lx, lz), pl = g.player;
      for (let k = 0; k < max; k++) {
        const dx = w.x - pl.pos.x, dz = w.z - pl.pos.z, d = Math.hypot(dx, dz);
        if (d < tol) break;
        const m = d > 1 ? 1 : Math.max(0.3, d);
        Object.assign(window.__inp, { x: (dx / d) * m, z: (dz / d) * m, mag: m });
        g.frame();
      }
      Object.assign(window.__inp, { x: 0, z: 0, mag: 0 });
      g.frame();
      return Math.hypot(w.x - pl.pos.x, w.z - pl.pos.z);
    };
    // بازیکن را روی یک سکو بگذار
    window.__put = (pid, lx, lz) => {
      const p = g.L.platforms[pid], w = W(p, lx, lz), pl = g.player;
      pl.pos.set(w.x, p.top + 0.02, w.z);
      pl.vel.set(0, 0, 0);
      pl.groundCol = pl.lastGround = g.course.colliders[pid];
      pl.grounded = true;
      pl.yaw = p.yaw;
      g.rig.snap(pl.pos, p.yaw);
    };
    // آرش را به سکوی پیش از عنصر ci ببر (از آنجا خودش می‌پرد و کارش را می‌کند)
    window.__arashTo = (ci) => {
      const B = g.buddy, S = B.rt.S[ci], k = S.idx[0] - 1, prev = g.L.route[k - 1];
      B.pilot.warp(prev.b ? prev.b.p : prev.p, k);
    };
  });
  return { ctx, page, errors };
}

const DEVS = [
  { name: 'desktop', ctx: { viewport: { width: 1280, height: 720 } } },
  { name: 'pixel7', ctx: { ...devices['Pixel 7'] } },
  { name: 'pixel7-land', ctx: { ...devices['Pixel 7'], viewport: { width: 915, height: 412 }, screen: { width: 915, height: 412 } } },
];

(async () => {
  const srv = await serve();
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const allErr = [];
  try {
    for (const dev of DEVS.filter((d) => !process.env.ONLY || process.env.ONLY.split(',').includes(d.name))) {
      console.log(`\n== ${dev.name}`);
      const { ctx, page, errors } = await open(browser, dev);
      const shot = async (nm) => { if (!SHOTS) return; await page.evaluate(() => window.__rr(1 / 60)); await page.screenshot({ path: path.join(SHOTS, `companion-${dev.name}-${nm}.png`) }); };
      const touch = dev.name !== 'desktop';
      const tapEl = async (sel) => { const b = await page.locator(sel).first().boundingBox(); if (touch) await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); else await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); };

      // ---------- مرکز حالت‌ها ----------
      await tapEl('#btnModes');
      await page.waitForTimeout(250);
      const hub = await page.evaluate(() => {
        const cards = [...document.querySelectorAll('#modes .modes-card')].map((c) => c.querySelector('h3').textContent.trim());
        const card = document.getElementById('buddyCard');
        return { cards, card: card ? card.textContent : '' };
      });
      ok(hub.cards.some((c) => c.includes('مسابقهٔ تیمی')) && hub.cards.some((c) => c.includes('همکاری')), `hub has team + co-op cards (${hub.cards.length} cards)`);
      ok(/آرش/.test(hub.card) && /دوستی/.test(hub.card), 'Arash friendship card in hub');
      await shot('hub');
      const startBtn = async (label) => {
        const i = await page.evaluate((label) => [...document.querySelectorAll('#modes .modes-card')].findIndex((c) => c.querySelector('h3').textContent.includes(label)), label);
        await page.locator('#modes .modes-card').nth(i).locator('button').scrollIntoViewIfNeeded();
        await tapEl(`#modes .modes-card >> nth=${i} >> button`);
      };

      // ---------- همکاری ----------
      await startBtn('همکاری');
      await page.waitForFunction(() => window.__game.state !== 'menu', null, { timeout: 30000 });
      const c0 = await page.evaluate(() => {
        const g = window.__game;
        window.__toPlay();
        const B = g.buddy;
        return { state: g.state, kind: g.buddy.kind, coop: g.L.coop ? g.L.coop.map((e) => e.type) : [], rt: !!B.rt, bot: !!B.bot, rivals: g.bots.active.length, tag: !!document.querySelector('#ui .tag') };
      });
      ok(c0.state === 'play' && c0.kind === 'coop' && c0.rt && c0.bot, `co-op started (${c0.coop.join(',')})`);
      ok(c0.coop.length === 4 && c0.coop[3] === 'team', 'course has boost/gate/bridge + final team gate');
      ok(c0.rivals === 0, 'no rivals in co-op');
      // Arash runs on his own for a few seconds
      const run0 = await page.evaluate(() => {
        const g = window.__game, P = g.buddy.pilot, p0 = P.pl.pos.clone();
        window.__step(240);
        const r = { moved: P.pl.pos.distanceTo(p0), hud: document.querySelector('.modes-hud') ? document.querySelector('.modes-hud').textContent : '' };
        // آرش را به شروع برگردان تا اگر اولین عنصر دروازه/پرتاب بود، از قبل روی صفحه یا سکوی پرتاب نایستاده باشد
        P.warp(g.L.start.plat, 0);
        let k = 0;
        while (P.phase === 'respawn' && k++ < 300) g.frame();
        return r;
      });
      ok(run0.moved > 4, `Arash runs the course (${run0.moved.toFixed(1)} m)`);
      ok(/همکاری|دوستی|🧩/.test(run0.hud) || run0.hud.length > 0, `co-op HUD: "${run0.hud}"`);
      await shot('coop-start');

      const order = c0.coop;
      for (let ci = 0; ci < order.length; ci++) {
        const type = order[ci];
        if (type === 'boost') {
          const r = await page.evaluate((ci) => {
            const g = window.__game, B = g.buddy, el = g.L.coop[ci], S = B.rt.S[ci];
            window.__arashTo(ci);
            window.__put(el.a, el.spot.lx, el.spot.lz - 3);
            let k = 0;
            // پرچم «آماده» تا فریم بعد از جابه‌جایی آرش کهنه است
            while (B.pilot.phase === 'respawn' && k++ < 300) g.frame();
            k = 0;
            while (!S.ready && k++ < 1500) g.frame();
            const ready = S.ready, fs = S.auto;
            window.__walk(el.a, el.spot.lx, el.spot.lz - 0.6, 0.3);
            g.player.jumpBuf = 0.12;
            let peak = g.player.pos.y, mid = false;
            for (let i = 0; i < 200; i++) {
              g.frame();
              peak = Math.max(peak, g.player.pos.y);
              if (!mid && i === 30) mid = true;
              if (g.player.grounded && i > 10) break;
            }
            const gp = g.player.groundCol && g.player.groundCol.p;
            return { ready, fs, onC: !!gp && gp.id === el.c, rise: peak - g.L.platforms[el.a].top, cp: g.checkpoint.plat === el.c };
          }, ci);
          ok(r.ready && !r.fs, 'boost: Arash stands at the launch spot (no fail-safe)');
          ok(r.onC && r.rise > 9, `boost: Arash launched you onto the cliff (rise ${r.rise.toFixed(1)} m)`);
          ok(r.cp, 'boost: checkpoint moved to the cliff top');
          const up = await page.evaluate((ci) => { const g = window.__game, S = g.buddy.rt.S[ci]; let k = 0; while (!S.passed[1] && k++ < 600) g.frame(); return S.passed[1]; }, ci);
          ok(up, 'boost: Arash climbs up after you');
          await shot('coop-boost');
        } else if (type === 'gate') {
          const r = await page.evaluate((ci) => {
            const g = window.__game, B = g.buddy, el = g.L.coop[ci], S = B.rt.S[ci];
            window.__put(el.a, 0, el.zD - 4);
            window.__step(3);
            const closed0 = !S.open && S.solid;
            window.__walk(el.a, el.p1.lx, el.p1.lz, 0.3);
            const open1 = S.open;
            window.__arashTo(ci);
            let k = 0;
            while (!(S.passed[1] && S.p2) && k++ < 1500) g.frame();
            const arashHolds = !!(S.p2 & 2);
            const d = window.__walk(el.a, 0, el.zD + 2.5, 0.4);
            k = 0;
            while (!S.latched && k++ < 300) g.frame();
            return { closed0, open1, arashHolds, passed: S.passed.slice(), latched: S.latched, fs: S.fs, d, open: S.open };
          }, ci);
          ok(r.closed0 && r.open1, `gate: closed until you stand on the near plate${r.closed0 && r.open1 ? '' : ' ' + JSON.stringify(r)}`);
          ok(r.arashHolds, 'gate: Arash passed and holds the far plate for you');
          ok(r.passed[0] && r.passed[1] && r.latched && !r.fs && r.open, 'gate: both through, gate stays open, no fail-safe');
          await shot('coop-gate');
        } else if (type === 'bridge') {
          const r = await page.evaluate((ci) => {
            const g = window.__game, B = g.buddy, el = g.L.coop[ci], S = B.rt.S[ci];
            window.__put(el.a, 0, -2);
            window.__walk(el.a, el.spot.lx, el.spot.lz, 0.3);
            const up0 = !S.open;
            window.__arashTo(ci);
            let k = 0;
            while (!S.open && k++ < 1500) g.frame();
            const holder = S.p1;
            window.__step(1, false);
            const B2 = g.L.platforms[el.b];
            const d = window.__walk(el.b, 0, -B2.sz / 2 + 2.5, 0.4, 900);
            k = 0;
            while (!S.passed[0] && k++ < 60) g.frame();
            return { up0, down: S.open, holder, passed: S.passed.slice(), fs: S.fs, d, fell: g.falls };
          }, ci);
          ok(r.up0, 'bridge: raised at first');
          ok(r.holder === 2 && r.passed[1], 'bridge: Arash jumped off your hands and lowered the bridge');
          ok(r.passed[0] && !r.fs, `bridge: you crossed (falls ${r.fell})`);
          await shot('coop-bridge');
        } else if (type === 'team') {
          const r = await page.evaluate((ci) => {
            const g = window.__game, B = g.buddy, el = g.L.coop[ci], S = B.rt.S[ci];
            window.__put(el.a, 0, -4.5);
            window.__walk(el.a, el.plates[1].lx, el.plates[1].lz, 0.3);
            window.__arashTo(ci);
            let k = 0;
            while (!S.latched && k++ < 1500) g.frame();
            return { latched: S.latched, fs: S.fs, arashPlate: S.plates[0] };
          }, ci);
          ok(r.latched && !r.fs && r.arashPlate === 2, 'team gate: Arash takes the free plate, door opens together');
          await shot('coop-team');
        }
      }
      // تا خط پایان
      const fin = await page.evaluate(() => {
        const g = window.__game, L = g.L, F = L.platforms[L.finish.plat];
        const el = L.coop[L.coop.length - 1];
        window.__walk(el.a, 0, el.zD - 1, 0.4);
        window.__walk(el.a, 0, L.platforms[el.a].sz / 2 - 0.6, 0.4);
        Object.assign(window.__inp, { x: Math.sin(F.yaw), z: Math.cos(F.yaw), mag: 1 });
        g.player.jumpBuf = 0.12;
        for (let i = 0; i < 120 && !g.finished; i++) { if (i === 1) window.__inp.jumpHeld = true; g.frame(); }
        if (!g.finished) g.finishRace();
        Object.assign(window.__inp, { x: 0, z: 0, mag: 0, jumpHeld: false });
        let k = 0;
        while (g.state !== 'results' && k++ < 600) g.frame();
        const lines = [...document.querySelectorAll('#resLines .res-line')].map((e) => e.textContent);
        return { state: g.state, title: document.getElementById('resTitle').textContent, lines, pod: [...document.querySelectorAll('#resPodium .pod .nm')].map((e) => e.textContent), xp: g.save.data.buddy && g.save.data.buddy.xp, next: !document.getElementById('rNext').hidden };
      });
      ok(fin.state === 'results' && /همکاری|رسیدید/.test(fin.title), `co-op results: "${fin.title}"`);
      ok(fin.lines.some((l) => l.includes('دوستی')) && fin.xp >= 3, `friendship grows (xp ${fin.xp})`);
      ok(fin.pod.some((n) => n.includes('آرش')), 'Arash on the results podium');
      ok(fin.next, 'next co-op course button visible');
      await shot('coop-results');

      // ---------- مسابقهٔ تیمی ----------
      await page.evaluate(() => { window.__game.toMenu(); window.__step(2); });
      await tapEl('#btnModes');
      await page.waitForTimeout(200);
      await startBtn('مسابقهٔ تیمی');
      await page.waitForFunction(() => window.__game.state !== 'menu', null, { timeout: 30000 });
      const t0 = await page.evaluate(() => {
        const g = window.__game;
        window.__toPlay();
        window.__step(30);
        const b = document.getElementById('buddyPass');
        return { state: g.state, kind: g.buddy.kind, rivals: g.bots.active.length, btn: !!b && !b.hidden, teams: (g.buddy.teams || []).length };
      });
      ok(t0.state === 'play' && t0.kind === 'team' && t0.rivals === 4 && t0.teams === 3, `team race started (rivals ${t0.rivals}, teams ${t0.teams})`);
      ok(t0.btn, 'pass button shown');
      // آرش یک سپر دارد؛ با لمس/کلیک دکمهٔ «پاس» به بازیکن می‌رسد
      await page.evaluate(() => { const g = window.__game; g.buddy.bag = 'shield'; g.player.pu.shield = false; window.__step(20); });
      const geo = await page.evaluate(() => {
        const b = document.getElementById('buddyPass'), r = b.getBoundingClientRect();
        const el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        const over = [];
        for (const o of document.querySelectorAll('#touch .tbtn, #touch button, #hud button, #socialEmote, #hud .hud-bars')) {
          if (o === b || o.hidden || !o.offsetParent) continue;
          const q = o.getBoundingClientRect();
          if (!q.width || !q.height) continue;
          if (r.left < q.right && q.left < r.right && r.top < q.bottom && q.top < r.bottom) over.push(`${o.id || o.className}@${[q.x, q.y, q.width, q.height].map(Math.round)}`);
        }
        return { hit: !!el && (el === b || b.contains(el)), over, r: [Math.round(r.x), Math.round(r.y), Math.round(r.width)], inView: r.right <= innerWidth && r.bottom <= innerHeight && r.left >= 0 && r.top >= 0 };
      });
      ok(geo.hit && geo.inView, `pass button tappable at its centre ${JSON.stringify(geo.r)}`);
      ok(!geo.over.length, `pass button overlaps nothing ${geo.over.join(',')}`);
      await shot('team-play');
      await tapEl('#buddyPass');
      await page.evaluate(() => window.__step(3));
      const p1 = await page.evaluate(() => ({ shield: !!window.__game.player.pu.shield, bag: window.__game.buddy.bag }));
      ok(p1.shield && !p1.bag, 'pass: Arash gave you his shield');
      // بازیکن فنر دارد؛ کلید X آن را به آرش می‌دهد
      await page.evaluate(() => { const g = window.__game; g.player.pu.spring = 4; });
      if (dev.name === 'desktop') await page.keyboard.press('KeyX');
      else await tapEl('#buddyPass');
      await page.evaluate(() => window.__step(3));
      const p2 = await page.evaluate(() => ({ mine: window.__game.player.pu.spring, his: window.__game.buddy.pilot.pl.pu.spring }));
      ok(p2.mine === 0 && p2.his > 3, `pass: you gave Arash your spring (${dev.name === 'desktop' ? 'key X' : 'tap'})`);
      // اگر بازیکن خیلی عقب بماند آرش صبر می‌کند
      const wait = await page.evaluate(() => {
        const g = window.__game, B = g.buddy;
        B.holdCd = 0;
        let k = 0;
        while (!B.pilot.hold && k++ < 240) { B.bot.entry = Math.max(B.bot.entry || 0, 20); g.frame(); }
        return B.pilot.hold;
      });
      ok(wait, 'Arash waits when you fall far behind');
      const tr = await page.evaluate(() => {
        const g = window.__game;
        window.__step(120);
        g.finishRace();
        let k = 0;
        while (g.state !== 'results' && k++ < 600) g.frame();
        return { title: document.getElementById('resTitle').textContent, lines: [...document.querySelectorAll('#resLines .res-line')].map((e) => e.textContent), rank: document.getElementById('resRank').textContent, pod: [...document.querySelectorAll('#resPodium .pod .nm')].map((e) => e.textContent), passHidden: document.getElementById('buddyPass').hidden };
      });
      ok(/تیم/.test(tr.title), `team results title: "${tr.title}"`);
      ok(tr.lines.filter((l) => /امتیاز/.test(l)).length >= 3, `team scores listed: ${tr.lines.slice(0, 3).join(' | ')}`);
      ok(tr.pod.some((n) => n.includes('آرش')) && /از ۶/.test(tr.rank), `placing counts Arash (${tr.rank})`);
      ok(tr.passHidden, 'pass button hidden on results');
      await shot('team-results');
      await page.evaluate(() => { window.__game.toMenu(); window.__step(2); });
      const after = await page.evaluate(() => { const g = window.__game, t = g.ui.tags.get('arash'); return { bot: !!g.buddy.bot, kind: g.buddy.kind, tag: !!t && t.el.isConnected && t.el.style.display !== 'none', pass: !document.getElementById('buddyPass').hidden }; });
      ok(!after.bot && !after.kind && !after.tag && !after.pass, `Arash removed after leaving to the menu ${JSON.stringify(after)}`);
      ok(!errors.length, `${dev.name}: no page errors`);
      allErr.push(...errors);
      await ctx.close();
    }
  } catch (e) {
    console.log('EXC', e.message);
    fails++;
  }
  if (allErr.length) console.log(allErr.slice(0, 10).join('\n'));
  await browser.close();
  srv.kill();
  console.log(fails ? `\n${fails} FAILED` : '\nALL OK');
  process.exit(fails ? 1 : 0);
})();
