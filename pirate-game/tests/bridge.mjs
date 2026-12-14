// Android-wrapper contract test. A JS mock of window.AndroidBridge stands in for the Java side
// (SharedPreferences store, vibrator, gallery). It exercises everything the game expects from the native app:
// saves mirrored to the bridge, restore after the WebView's own storage is wiped, autosave on onAndroidPause,
// the back button (window.onAndroidBack), vibration and saving photo-mode pictures to the gallery.
// Usage: node tests/bridge.mjs     (needs dist/pirate-treasure.html; exits 1 on failure)
import { createRequire } from 'node:module'; import path from 'node:path';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require('/opt/node22/lib/node_modules/playwright'); }
const html = 'file://' + path.resolve(process.env.GAME_HTML || 'dist/pirate-treasure.html') + '?test=1';
const browser = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
let failed = 0; const errors = [];
const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info !== '' ? '  — ' + JSON.stringify(info) : ''}`); };

// mirrors MainActivity.Bridge: synchronous saveData/loadData over a key-value store, vibrate, savePhoto, isAndroid
const bridgeScript = (store) => `(() => {
  const S = ${JSON.stringify(store)}; const log = { vibrate: 0, photos: [] };
  window.__bridge = { S, log };
  window.AndroidBridge = {
    saveData(k, v) { if (v == null || v === '') delete S[k]; else S[k] = String(v); },
    loadData(k) { return S[k] == null ? '' : S[k]; },
    vibrate(ms) { log.vibrate++; },
    savePhoto(url) { const ok = typeof url === 'string' && url.startsWith('data:image/'); if (ok) log.photos.push(url.length); return ok; },
    exitApp() {}, isAndroid() { return true; },
  };
})();`;

async function open(store) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, hasTouch: true });
  await ctx.addInitScript({ content: bridgeScript(store) });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(html);
  const t0 = Date.now(); while (Date.now() - t0 < 240000) { if (await page.evaluate(() => window.__ready === true).catch(() => false)) break; await page.waitForTimeout(250); }
  return { ctx, page, ev: (fn, a) => page.evaluate(fn, a) };
}
const sim = (ev, sec) => ev((sec) => { const g = window.__game; g.noRender = true; for (let i = 0; i < Math.round(sec / 0.05); i++) g.update(0.05); g.noRender = false; g.update(0.016); }, sec);

// ---- session 1: a fresh install
let A = await open({});
await A.ev(() => { const g = window.__game; g.actions.newGame({ name: 'نیما', parrotName: 'پیکو' }); });
await sim(A.ev, 1);
await A.ev(() => { const g = window.__game; if (g.mode === 'cutscene') { g.cameraCtl.cinematic = null; g.mode = 'foot'; g.touch.setMode('foot'); g.ui.hud.setVisible(true); g.ui.dialog?.cutscene?.(false); } g.sys.progress?.skipTutorial?.(); g.actions.claimDaily?.(); g.ui.menus.isOpen() && g.ui.menus.close(); });
check('the game detects the Android bridge', await A.ev(() => !!window.AndroidBridge?.isAndroid()));

const saved = await A.ev(() => { const g = window.__game; g.state.gold = 777; g.state.name = 'نیما'; const r = g.actions.save(1); return { r, keys: Object.keys(window.__bridge.S) }; });
check('save mirrors the slot into the bridge (SharedPreferences)', saved.keys.includes('stormy-sea-treasures:1'), saved.keys);
check('settings (prefs) are mirrored too', saved.keys.includes('stormy-sea-treasures:prefs'), saved.keys);

await A.ev(() => { window.__game.state.gold = 778; window.onAndroidPause(); });
const autoGold = await A.ev(() => { const s = window.__bridge.S['stormy-sea-treasures:auto']; return s ? JSON.parse(s).gold : null; });
check('onAndroidPause (app goes to background) autosaves through the bridge', autoGold === 778, { autoGold });

// back button: pause menu → back closes it; map → back closes it
await A.ev(() => window.onAndroidBack()); await A.page.waitForTimeout(150);
const m1 = await A.ev(() => window.__game.ui.menus.current);
await A.ev(() => window.onAndroidBack()); await A.page.waitForTimeout(150);
const m2 = await A.ev(() => window.__game.ui.menus.current);
check('back button opens the pause menu, pressing it again resumes', m1 === 'pause' && !m2, { m1, m2 });
await A.ev(() => window.__game.ui.map.open()); await A.ev(() => window.onAndroidBack());
check('back button closes the big map', !(await A.ev(() => window.__game.ui.map.isOpen)));

// vibration goes to the native vibrator
const v0 = await A.ev(() => window.__bridge.log.vibrate);
await A.ev(() => { const g = window.__game; g.state.settings.vibrate = true; g.vibrate(30); });
check('vibration goes through AndroidBridge.vibrate', (await A.ev(() => window.__bridge.log.vibrate)) > v0);

// photo mode → shutter → AndroidBridge.savePhoto(dataURL) and a "saved to gallery" toast
await A.ev(() => window.__game.ui.menus.open('photo')); await A.page.waitForTimeout(300);
await A.page.click('[data-act="shoot"]'); await A.page.waitForTimeout(1200);
const ph = await A.ev(() => ({ n: window.__bridge.log.photos.length, size: window.__bridge.log.photos[0] || 0, toast: [...document.querySelectorAll('.menu-toasts .toast')].map((t) => t.textContent).join(' | ') }));
check('photo-mode shutter saves the picture to the gallery', ph.n === 1 && ph.size > 10000 && /گالری/.test(ph.toast), ph);
await A.ev(() => window.__game.ui.menus.close());
const store = await A.ev(() => window.__bridge.S);
await A.ctx.close();

// ---- session 2: app restarted after Android wiped the WebView's own storage (new context = empty localStorage)
const B = await open(store);
const ls = await B.ev(() => (localStorage.getItem('stormy-sea-treasures:1') ? 1 : 0));
const info = await B.ev(() => window.__game.actions.saveInfo(1));
check('after a restart with WebView storage wiped, the save is found via the bridge', ls === 0 && info && info.gold === 777, { localStorageKeys: ls, info });
const tb = await B.ev(() => { const r = window.onAndroidBack(); return { r, menu: window.__game.ui.menus.current, mode: window.__game.mode }; });
check('back button on the title screen keeps the title menu (no accidental quit)', tb.menu === 'title' && tb.r === true, tb);
const cont = await B.ev(() => { const g = window.__game; const r = g.actions.load(1); return { r, gold: g.state.gold, name: g.state.name }; });
check('loading that save restores the game', cont.gold === 777 && cont.name === 'نیما', cont);
await B.ctx.close();

await browser.close();
console.log(`\n${failed ? 'FAILED: ' + failed : 'all bridge checks passed'}; page errors: ${errors.length}`, errors.slice(0, 5));
process.exit(failed || errors.length ? 1 : 0);
