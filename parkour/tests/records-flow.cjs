// آزمون «کد مسیر»، مسابقهٔ زمانی سفارشی، جدول امتیاز محلی و مسیر مشترک/زنده (با جایگزین ساختگی db و room)
// اجرا: node tests/records-flow.cjs [مسیر index.html]
const { chromium } = require('playwright');
const path = require('path');
const file = process.argv[2] || path.resolve(__dirname, '../dist/index.html');
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 900, height: 560 } });
  const logs = [];
  page.on('pageerror', (e) => logs.push('PAGEERROR: ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join(' ')));
  page.on('console', (m) => { if (m.type() === 'error') logs.push('ERR ' + m.text()); });
  // قابلیت‌های ساختگی Claude: db در حافظه و room با یک همتای جعلی
  await page.addInitScript(() => {
    const store = new Map();
    const snap = (id, v) => ({ id, exists: v !== undefined, data: () => v, metadata: { fromCache: false, hasPendingWrites: false } });
    const db = {
      collection: (c) => ({
        doc: (id) => ({ get: async () => snap(id, store.get(c + '/' + id)), set: async (v) => store.set(c + '/' + id, JSON.parse(JSON.stringify(v))) }),
        limit: () => ({ get: async () => ({ docs: [...store.entries()].filter(([k]) => k.startsWith(c + '/')).map(([k, v]) => snap(k.split('/')[1], v)) }) }),
      }),
    };
    store.set('lb/friend', { n: '<b>دوست</b>', b: {}, at: 1 });
    window.__dbStore = store;
    const handlers = [];
    const room = { join: async (name) => ({ name, presence: async (p) => { window.__myPresence = p; }, peers: () => [], onPeers: (f) => { handlers.push(f); return () => {}; }, leave: async () => {} }) };
    window.__peers = (list) => handlers.forEach((f) => f({ peers: list, joined: list, left: [], updated: [] }));
    const user = { id: async () => 'me123' };
    window.claude = { use: async (n) => ({ db, room, user }[n] || null) };
  });
  await page.goto('file://' + file);
  await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 120000 });
  const res = await page.evaluate(async () => {
    const g = window.__game;
    g.renderer.setAnimationLoop(null);
    g.render = () => {};
    g.clock.getDelta = () => 1 / 60;
    g.input.read = () => ({ x: 0, z: 0, mag: 0, jump: false, jumpHeld: false, slide: false, camDX: 0, camDY: 0 });
    const lo = document.getElementById('progLogin'); if (lo) lo.remove();
    const out = [];
    const toPlay = () => { if (g.rig.fly) g.rig.fly.t = g.rig.fly.T; let k = 0; while (g.state !== 'play' && k++ < 900) g.frame(); };
    const toResults = () => { let k = 0; while (g.state !== 'results' && k++ < 600) g.frame(); };
    const sig = (L) => `${L.platforms.length}/${L.route.length}/${L.platforms.reduce((a, p) => a + p.x * 3 + p.z * 7 + p.top, 0).toFixed(2)}`;
    try {
      await g.records.capReady;
      g.save.data.maxLevel = 30; g.save.data.modeMax = { forward: 30, down: 30, up: 30 };
      g.startLevel(12);
      toPlay();
      const L1 = g.L, s1 = sig(L1);
      for (let f = 0; f < 120; f++) g.frame();
      g.finishRace();
      toResults();
      const btns = [...document.querySelectorAll('#resExtra .btn')].map((b) => b.textContent.trim());
      out.push('result buttons: ' + btns.join(' | '));
      const code = g.records.codeOf(g.L, 'normal');
      out.push('code ' + code);
      // کد را بدو: همان مسیر
      g.records.playCode(code);
      toPlay();
      out.push(`same course: ${sig(g.L) === s1} kind=${g.kind} noProgress=${g.noProgress}`);
      g.finishRace();
      toResults();
      // بازهٔ زمانی سفارشی
      const stops = g.records.stops(g.L);
      g.startLevel(12, { kind: 'trial', salt: g.L.salt, mode: g.L.mode, noProgress: true, abilities: g.L.opts.abilities, flags: g.L.opts.flags, trialFrom: 3, trialTo: 7, modeLabel: '⏱️' });
      toPlay();
      const onP = g.player.groundCol && g.player.groundCol.p.id;
      out.push(`trial spawn on stop3=${onP === stops[3]} bots active=${g.bots.active.length} same=${sig(g.L) === s1}`);
      // پرش ساختگی به سکوی مقصد
      const tp = g.L.platforms[stops[7]];
      g.player.pos.set(tp.x, tp.top + 0.05, tp.z); g.player.vel.set(0, 0, 0);
      for (let f = 0; f < 40 && g.state === 'play'; f++) g.frame();
      toResults();
      out.push(`trial finished: "${document.getElementById('resTitle').textContent}" code=${g.records.trial && g.records.trial.code}`);
      // جدول امتیاز
      const keys = Object.keys(g.save.data.local).filter((k) => k[0] !== '_');
      out.push('boards: ' + keys.join(', ') + ' | first: ' + JSON.stringify(g.save.data.local[keys[0]].slice(0, 2)));
      g.records.open('board', keys[0]);
      await new Promise((r) => setTimeout(r, 200));
      out.push('board rows: ' + document.querySelectorAll('#records .rec-board .r').length + ' shared section: ' + !!document.querySelector('#records .rec-sec + .rec-board, #records .rec-sec'));
      out.push('db store: ' + JSON.stringify([...window.__dbStore.keys()]) + ' my doc keys: ' + Object.keys((window.__dbStore.get('lb/me123') || {}).b || {}).join(','));
      // زنده: پیوستن و یک همتای جعلی با داده‌های نامعتبر
      await g.records.joinRoom(code);
      g.records.playCode(code);
      toPlay();
      window.__peers([{ peer: 'p1', isMe: false, kind: 'viewer', presence: { code, n: '<img src=x onerror=alert(1)>', x: 1e9, y: 'bad', z: 3, yaw: 0.5, p: 0.3 } }, { peer: 'me', isMe: true, kind: 'viewer', presence: {} }]);
      for (let f = 0; f < 30; f++) g.frame();
      const tagTxt = g.ui.tags.get('peer-p1') ? g.ui.tags.get('peer-p1').el.textContent : '';
      out.push(`live peers=${g.records.peers.size} tag="${tagTxt}" presenceSent=${!!window.__myPresence} x=${[...g.records.peers.values()][0].tgt.x}`);
      g.toMenu();
      out.push(`after menu live=${!!g.records.live} peers=${g.records.peers.size}`);
    } catch (e) { out.push('EXC ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 4).join(' ')); }
    return out;
  });
  console.log(res.join('\n'));
  console.log(logs.length ? logs.slice(0, 12).join('\n') : 'no page errors');
  await browser.close();
  process.exit(logs.length ? 1 : 0);
})();
