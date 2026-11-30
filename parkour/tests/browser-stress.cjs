const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 320, height: 200 } });
  const logs = [];
  page.on('pageerror', (e) => logs.push('PAGEERROR: ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join(' ')));
  page.on('console', (m) => { if (m.type() === 'error') logs.push('ERR ' + m.text()); });
  await page.goto('file://' + require('path').resolve(__dirname, '../dist/index.html'));
  await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 90000 });
  const res = await page.evaluate(() => {
    const g = window.__game;
    g.renderer.setAnimationLoop(null);
    g.render = () => {};
    g.clock.getDelta = () => 1 / 60;
    g.save.data.maxLevel = 1000; g.save.data.modeMax = { forward: 1000, down: 1000, up: 1000 }; g.save.data.owned.grapple = true; g.save.data.owned.focus = true; g.applyUpgrades();
    g.input.read = () => ({ x: 0, z: 0, mag: 0, jump: false, jumpHeld: false, slide: false, camDX: 0, camDY: 0 });
    const out = [];
    for (const mode of ['forward', 'down', 'up']) {
      for (const lv of [1, 14, 50, 100, 300, 1000]) {
        const t0 = performance.now();
        try {
          g.save.s.mode = mode;
          g.startLevel(lv);
          if (g.rig.fly) g.rig.fly.t = g.rig.fly.T;
          let k = 0;
          while (g.state !== 'play' && k++ < 600) g.frame();
          const build = performance.now() - t0;
          const tSim = performance.now();
          for (let f = 0; f < 60 * 100; f++) g.frame();
          const ms = (performance.now() - tSim) / (60 * 120);
          out.push(`${mode} ${lv}: plats=${g.L.platforms.length} build=${build.toFixed(0)}ms frame=${ms.toFixed(2)}ms bots=${g.bots.bots.map(b => (b.finished ? 'F' : Math.round(100 * b.entry / g.L.route.length) + '%') + '/' + b.falls).join(' ')} calls=${g.renderer.info.render.calls}`);
        } catch (e) { out.push(`${mode} ${lv}: EXC ${e.message} ${(e.stack||'').split('\n')[1]}`); }
      }
    }
    return out;
  });
  console.log(res.join('\n'));
  console.log(logs.slice(0, 10).join('\n'));
  await browser.close();
})();
