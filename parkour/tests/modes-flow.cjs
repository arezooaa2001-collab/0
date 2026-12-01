// آزمون حالت‌های بازی در مرورگر: هر حالت شروع، چند ثانیه شبیه‌سازی، پایان (برد/باخت) و برگشت به منو.
// اجرا: node tests/modes-flow.cjs [مسیر index.html]
const { chromium } = require('playwright');
const path = require('path');
const file = process.argv[2] || path.resolve(__dirname, '../dist/index.html');
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 900, height: 560 } });
  const logs = [];
  page.on('pageerror', (e) => logs.push('PAGEERROR: ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join(' ')));
  page.on('console', (m) => { if (m.type() === 'error') logs.push('ERR ' + m.text()); });
  await page.goto('file://' + file);
  await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 120000 });
  // حلقهٔ رندر را متوقف کن تا SwiftShader کلیک‌ها را کند نکند؛ بعد صفحهٔ حالت‌ها با کلیک واقعی
  await page.evaluate(() => { const g = window.__game; g.renderer.setAnimationLoop(null); g.frame(); });
  await page.evaluate(() => { const o = document.getElementById('progLogin'); if (o) o.remove(); });
  await page.screenshot({ path: path.resolve(process.env.SHOT_DIR || '/tmp', 'menu.png') }).catch(() => {});
  await page.click('#btnModes', { timeout: 10000 });
  await page.waitForTimeout(300);
  const cards = await page.$$eval('#modes .modes-card', (els) => els.map((e) => e.querySelector('h3').textContent.trim()));
  await page.screenshot({ path: path.resolve(process.env.SHOT_DIR || '/tmp', 'modes-hub.png') }).catch(() => {});
  const res = await page.evaluate(async () => {
    const g = window.__game;
    g.renderer.setAnimationLoop(null);
    const realRender = g.render.bind(g);
    g.render = () => {};
    g.clock.getDelta = () => 1 / 60;
    g.save.data.infiniteCoins = true;
    const idle = () => ({ x: 0, z: 0, mag: 0, jump: false, jumpHeld: false, slide: false, camDX: 0, camDY: 0 });
    g.input.read = idle;
    const out = [];
    const run = (id, opts, end) => {
      const t0 = performance.now();
      g.modes.begin(id, opts);
      if (g.rig.fly) g.rig.fly.t = g.rig.fly.T;
      let k = 0;
      while (g.state !== 'play' && k++ < 900) g.frame();
      const tS = performance.now();
      for (let f = 0; f < 60 * 8; f++) g.frame();
      const ms = (performance.now() - tS) / (60 * 8);
      const active = g.bots.active.length;
      const hud = document.querySelector('.modes-hud');
      const hudText = hud && !hud.hidden ? hud.textContent : '';
      end && end();
      k = 0;
      while (g.state !== 'results' && k++ < 600) g.frame();
      const title = document.getElementById('resTitle').textContent;
      const lines = [...document.querySelectorAll('#resLines .res-line')].map((e) => e.textContent).join(' | ');
      out.push(`${id}: state=${g.state} active=${active} frame=${ms.toFixed(2)}ms hud="${hudText}" title="${title}" ${lines} next=${!document.getElementById('rNext').hidden} t=${(performance.now() - t0).toFixed(0)}ms`);
    };
    try {
      run('chase', {}, () => g.finishRace());
      run('chase', {}, () => { const d = g.extras.boss; d.s = d.playerS(); d.delay = 0; for (let i = 0; i < 120 && !g.finished; i++) g.frame(); });
      run('hunter', {}, () => { const tg = g.modes.cur.target; g.player.pos.copy(tg.pos); });
      run('elimination', {}, () => g.finishRace());
      // دور دوم و سوم
      for (let r = 2; r <= 3; r++) {
        const btn = document.getElementById('rNext');
        out.push(` round-next-btn: "${btn.textContent}" hidden=${btn.hidden}`);
        g.nextLevel();
        if (g.rig.fly) g.rig.fly.t = g.rig.fly.T;
        let k = 0;
        while (g.state !== 'play' && k++ < 900) g.frame();
        out.push(` round ${r}: active=${g.bots.active.length} kind=${g.kind}`);
        g.finishRace();
        k = 0;
        while (g.state !== 'results' && k++ < 600) g.frame();
        out.push(`  -> "${document.getElementById('resTitle').textContent}"`);
      }
      // بقا: مرحلهٔ ۱ رد، مرحلهٔ ۲ با سه سقوط تمام
      run('survival', {}, () => g.finishRace());
      out.push(` survival next: "${document.getElementById('rNext').textContent}" lives=${g.modes.cur && g.modes.cur.lives}`);
      g.nextLevel();
      if (g.rig.fly) g.rig.fly.t = g.rig.fly.T;
      { let k = 0; while (g.state !== 'play' && k++ < 900) g.frame(); }
      for (let i = 0; i < 3; i++) { g.respawnPlayer(true, 0.05); for (let f = 0; f < 20; f++) g.frame(); }
      { let k = 0; while (g.state !== 'results' && k++ < 900) g.frame(); }
      out.push(` survival end: "${document.getElementById('resTitle').textContent}" best=${(g.save.data.stats2 || {}).survivalBest} next=${!document.getElementById('rNext').hidden}`);
      const c0 = g.save.data.coins;
      run('duel', { rival: g.bots.bots[2].persona.id, bet: 100 }, () => g.finishRace());
      out.push(` duel coins delta=${g.save.data.coins - c0}`);
      run('tower', {}, () => { g.modes.cur.left = 0.01; });
      const r0 = (g.save.data.rank && g.save.data.rank.points) || 0;
      run('ranked', {}, () => g.finishRace());
      out.push(` ranked points ${r0} -> ${g.save.data.rank.points}`);
      run('split', {}, () => {
        // یک فریم واقعی با دو نما
        realRender(0.016);
        out.push(` split: p2=${!!g.split} cams=${g.split && g.split.camera.aspect.toFixed(2)} input.split=${g.input.split}`);
        g.finishRace();
      });
      g.toMenu();
      out.push(`after menu: split=${!!g.split} input.split=${g.input.split} modes.cur=${!!g.modes.cur} state=${g.state}`);
    } catch (e) { out.push('EXC ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 4).join(' ')); }
    return out;
  });
  console.log('cards:', cards.join(' / '));
  console.log(res.join('\n'));
  console.log(logs.length ? logs.slice(0, 12).join('\n') : 'no page errors');
  await browser.close();
  process.exit(logs.length ? 1 : 0);
})();
