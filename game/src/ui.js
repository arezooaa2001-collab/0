// Touch + keyboard input, HUD, menus (Persian / RTL)
import { G, QUALITY } from './ctx.js';
import { REGION_INFO, regionAt, vSeg, hSeg, CHUNK, SBS, sbType, sbCenter } from './world.js';

export const input = {
  move: { x: 0, y: 0 }, look: { dx: 0, dy: 0 }, run: false, jump: false, action: false, steer: 0, throttle: 0, brake: 0,
  handbrake: false, horn: false, nitro: false, gearReq: null, camToggle: false, keys: new Set(), joyActive: false, btn: {},
};
G.input = input;

const CSS = `
:root{--glass:rgba(18,24,34,.42);--glass2:rgba(255,255,255,.14);--acc:#4fd1ff;--acc2:#ffcf4a;--txt:#f4f7fb}
#ui{position:fixed;inset:0;pointer-events:none;font-family:Vazirmatn,Tahoma,'Segoe UI',sans-serif;color:var(--txt);user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;direction:rtl;z-index:5}
#ui *{box-sizing:border-box}
#look{position:fixed;inset:0;pointer-events:auto;touch-action:none;z-index:1}
.btn{position:absolute;pointer-events:auto;touch-action:none;border-radius:50%;background:var(--glass);border:1.5px solid rgba(255,255,255,.28);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;font-size:24px;color:#fff;box-shadow:0 4px 18px rgba(0,0,0,.25);transition:transform .08s,background .12s;z-index:3}
.btn.on,.btn:active{background:rgba(79,209,255,.45);transform:scale(.94)}
.btn small{position:absolute;bottom:-17px;font-size:11px;white-space:nowrap;text-shadow:0 1px 3px #000}
.sq{border-radius:18px}
.hide{display:none!important}
#joyBase{position:absolute;width:150px;height:150px;border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.12),rgba(255,255,255,.04));border:2px solid rgba(255,255,255,.3);pointer-events:none;z-index:2;transform:translate(-50%,-50%)}
#joyBase.rest{opacity:.55}
#joyKnob{position:absolute;left:50%;top:50%;width:62px;height:62px;margin:-31px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff,#9fdcff 60%,#4a9fd8);box-shadow:0 4px 14px rgba(0,0,0,.4)}
#top{position:absolute;top:max(8px,env(safe-area-inset-top));left:8px;right:8px;display:flex;justify-content:space-between;align-items:flex-start;pointer-events:none;z-index:4}
.pill{background:var(--glass);border:1px solid var(--glass2);border-radius:14px;padding:6px 12px;font-size:14px;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);text-shadow:0 1px 2px rgba(0,0,0,.4)}
#mini{width:132px;height:132px;border-radius:50%;border:2px solid rgba(255,255,255,.4);box-shadow:0 4px 16px rgba(0,0,0,.3);pointer-events:auto}
#toast{position:absolute;top:18%;left:50%;transform:translateX(-50%);display:flex;flex-direction:column;gap:6px;align-items:center;z-index:6}
.toast{background:rgba(10,14,22,.72);padding:8px 16px;border-radius:14px;font-size:15px;animation:tin .25s ease-out;border:1px solid rgba(255,255,255,.15);max-width:80vw;text-align:center}
@keyframes tin{from{opacity:0;transform:translateY(-8px)}to{opacity:1}}
#banner{position:absolute;top:30%;left:50%;transform:translate(-50%,-50%);font-size:34px;font-weight:bold;text-shadow:0 3px 14px rgba(0,0,0,.6);opacity:0;transition:opacity .6s;text-align:center;z-index:6}
#banner small{display:block;font-size:16px;font-weight:normal;opacity:.85}
#act{position:absolute;right:50%;transform:translateX(50%);bottom:calc(26% + env(safe-area-inset-bottom));pointer-events:auto;background:linear-gradient(135deg,rgba(79,209,255,.85),rgba(40,120,255,.85));padding:12px 22px;border-radius:28px;font-size:17px;font-weight:bold;box-shadow:0 6px 20px rgba(0,60,160,.4);border:1.5px solid rgba(255,255,255,.5);z-index:4;touch-action:none;white-space:nowrap}
#speedo{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(8px + env(safe-area-inset-bottom));width:170px;height:100px;pointer-events:none;z-index:3}
#gearbox{position:absolute;right:calc(14px + env(safe-area-inset-right));bottom:calc(220px + env(safe-area-inset-bottom));width:132px;height:150px;pointer-events:auto;touch-action:none;background:var(--glass);border:1px solid var(--glass2);border-radius:18px;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);z-index:3}
#menu{position:fixed;inset:0;background:rgba(6,10,18,.78);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);pointer-events:auto;z-index:10;display:flex;flex-direction:column;padding:max(14px,env(safe-area-inset-top)) 14px 14px}
#menu h2{margin:4px 0 10px;font-size:22px}
#tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px}
#tabs button,.mbtn{font:inherit;color:#fff;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.2);border-radius:12px;padding:8px 12px;font-size:15px}
#tabs button.sel,.mbtn.sel{background:linear-gradient(135deg,#3aa8ff,#2a62e8);border-color:#8fd0ff}
.mbtn:disabled{opacity:.45}
#pane{flex:1;overflow:auto;-webkit-overflow-scrolling:touch;padding-bottom:30px}
.row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 4px;border-bottom:1px solid rgba(255,255,255,.08);flex-wrap:wrap}
.row .opts{display:flex;gap:6px;flex-wrap:wrap}
.card{background:rgba(255,255,255,.06);border-radius:14px;padding:10px 12px;margin:6px 0;display:flex;gap:10px;align-items:center}
.bar{height:7px;background:rgba(255,255,255,.12);border-radius:4px;overflow:hidden;margin-top:5px}.bar i{display:block;height:100%;background:linear-gradient(90deg,#4fd1ff,#7aff9a)}
input[type=text]{font:inherit;font-size:20px;padding:10px 14px;border-radius:12px;border:1px solid rgba(255,255,255,.3);background:rgba(0,0,0,.35);color:#fff;width:200px;text-align:center;direction:ltr}
input[type=range]{width:160px}
.feat{columns:2 240px;font-size:14px;line-height:1.7}
.feat li{break-inside:avoid}
#sandbar{position:absolute;bottom:calc(4px + env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);display:flex;flex-direction:row;flex-wrap:wrap;justify-content:center;gap:2px 8px;width:max-content;max-width:calc(100vw - 16px);pointer-events:auto;z-index:4}
#sandbar .btn{position:relative;width:50px;height:50px;font-size:20px;margin-bottom:16px}
#sandbar .btn.on{box-shadow:0 0 0 3px #ffd35a}
#fps{position:absolute;bottom:4px;left:50%;transform:translateX(-50%);font-size:11px;opacity:.7}
#mission{position:absolute;top:calc(max(8px,env(safe-area-inset-top)) + 84px);right:8px;max-width:240px;font-size:13px;pointer-events:none}
#loading{position:fixed;inset:0;z-index:20;background:radial-gradient(ellipse at 50% 30%,#1d3a5f,#070b14);display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;font-family:Vazirmatn,Tahoma,sans-serif;direction:rtl;transition:opacity .8s}
#loading h1{font-size:40px;margin:0 0 6px;letter-spacing:1px;text-shadow:0 4px 30px rgba(79,209,255,.5)}
#loading .lb{width:240px;height:8px;background:rgba(255,255,255,.12);border-radius:5px;overflow:hidden;margin-top:18px}#loading .lb i{display:block;height:100%;width:0;background:linear-gradient(90deg,#4fd1ff,#ffcf4a);transition:width .2s}
#vign{position:fixed;inset:0;pointer-events:none;z-index:2;background:radial-gradient(ellipse at center,transparent 60%,rgba(0,0,0,.28));}
#under{position:fixed;inset:0;pointer-events:none;z-index:2;background:linear-gradient(rgba(20,90,120,.25),rgba(5,40,60,.45));display:none}
@media (max-height:500px){#mini{width:104px;height:104px}#gearbox{bottom:170px;transform:scale(.85);transform-origin:right bottom}}
`;

const $ = (id) => document.getElementById(id);
function el(tag, attrs = {}, html = '') { const e = document.createElement(tag); for (const k in attrs) { if (k === 'style') e.style.cssText = attrs[k]; else e.setAttribute(k, attrs[k]); } if (html) e.innerHTML = html; return e; }

export function toast(msg, ms = 2600) { const t = el('div', { class: 'toast' }, msg); $('toast').appendChild(t); setTimeout(() => { t.style.transition = 'opacity .4s'; t.style.opacity = 0; setTimeout(() => t.remove(), 450); }, ms); while ($('toast').children.length > 4) $('toast').firstChild.remove(); }
export function banner(title, sub = '', ms = 2600) { const b = $('banner'); b.innerHTML = title + (sub ? `<small>${sub}</small>` : ''); b.style.opacity = 1; clearTimeout(b._t); b._t = setTimeout(() => (b.style.opacity = 0), ms); }
G.toast = toast; G.banner = banner;

// ---------------- build DOM ----------------
export function buildUI() {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const ui = el('div', { id: 'ui' });
  ui.innerHTML = `
  <div id="vign"></div><div id="under"></div>
  <div id="look"></div>
  <div id="joyBase" class="hide"><div id="joyKnob"></div></div>
  <div id="top">
    <div style="display:flex;gap:8px;align-items:flex-start">
      <div class="btn sq" id="bMenu" style="position:relative;width:48px;height:48px">☰</div>
      <div class="btn sq" id="bCam" style="position:relative;width:48px;height:48px;font-size:15px">👁<small id="camLbl">سوم‌شخص</small></div>
    </div>
    <div style="display:flex;flex-direction:column;align-items:flex-end;gap:6px">
      <canvas id="mini" width="264" height="264"></canvas>
      <div class="pill" id="region">…</div>
      <div class="pill" id="clock" style="font-size:12px">--:--</div>
    </div>
  </div>
  <div id="mission" class="pill hide"></div>
  <div id="toast"></div><div id="banner"></div>
  <div id="act" class="hide"></div>
  <!-- walking -->
  <div class="btn" id="bJump" style="width:74px;height:74px">⤒<small>پرش</small></div>
  <div class="btn" id="bRun" style="width:62px;height:62px;font-size:22px">🏃<small>دویدن</small></div>
  <!-- direction buttons (button mode) -->
  <div class="btn sq" id="bF" style="width:76px;height:70px">▲</div>
  <div class="btn sq" id="bB" style="width:76px;height:70px">▼</div>
  <div class="btn sq" id="bL" style="width:72px;height:76px">◀</div>
  <div class="btn sq" id="bR" style="width:72px;height:76px">▶</div>
  <!-- vehicle -->
  <div class="btn" id="bHand" style="width:60px;height:60px;font-size:13px;font-weight:bold">ترمز<br>دستی</div>
  <div class="btn" id="bHorn" style="width:52px;height:52px;font-size:20px">📯</div>
  <div class="btn" id="bNitro" style="width:56px;height:56px;font-size:20px">🔥<small>نیترو</small></div>
  <div class="btn" id="bLights" style="width:46px;height:46px;font-size:18px">💡</div>
  <canvas id="gearbox" width="264" height="300"></canvas>
  <canvas id="speedo" width="340" height="200"></canvas>
  <div id="sandbar" class="hide"></div>
  <div id="fps" class="hide"></div>
  `;
  document.body.appendChild(ui);
  setupLook(); setupButtons(); setupKeys(); setupGearbox();
  $('bMenu').addEventListener('pointerdown', (e) => { e.stopPropagation(); openMenu(); });
  $('bCam').addEventListener('pointerdown', (e) => { e.stopPropagation(); input.camToggle = true; });
  $('act').addEventListener('pointerdown', (e) => { e.stopPropagation(); input.action = true; });
  $('mini').addEventListener('pointerdown', (e) => { e.stopPropagation(); openMenu('map'); });
  layout();
  addEventListener('resize', layout);
}

// ---------------- layout depending on mode ----------------
let mode = 'walk';
export function setMode(m) { mode = m; layout(); }
function place(id, css) { const e = $(id); e.style.left = e.style.right = e.style.top = e.style.bottom = ''; Object.assign(e.style, css); }
export function layout() {
  const s = G.settings; const inCar = mode === 'car' || mode === 'bike'; const sand = mode === 'sand'; const ride = mode === 'ride';
  const ctrl = inCar ? s.ctrlCar : s.ctrlWalk; const btnMode = ctrl === 'buttons';
  const show = (id, v) => $(id).classList.toggle('hide', !v);
  const sb = 'env(safe-area-inset-bottom)', sr = 'env(safe-area-inset-right)', sl = 'env(safe-area-inset-left)';
  show('bF', btnMode && !sand && !ride); show('bB', btnMode && !sand && !ride); show('bL', btnMode && !sand && !ride); show('bR', btnMode && !sand && !ride);
  // forward/back: bottom-left corner. left/right: bottom-right corner
  place('bF', { left: `calc(18px + ${sl})`, bottom: `calc(104px + ${sb})` });
  place('bB', { left: `calc(18px + ${sl})`, bottom: `calc(22px + ${sb})` });
  place('bL', { right: `calc(102px + ${sr})`, bottom: `calc(22px + ${sb})` });
  place('bR', { right: `calc(18px + ${sr})`, bottom: `calc(22px + ${sb})` });
  $('bF').innerHTML = inCar ? '▲<small>گاز</small>' : '▲'; $('bB').innerHTML = inCar ? '▼<small>ترمز / عقب</small>' : '▼';
  show('bJump', !inCar && !sand && !ride); show('bRun', !inCar && !sand && !ride);
  const rb = btnMode ? 120 : 26;
  place('bJump', { right: `calc(22px + ${sr})`, bottom: `calc(${rb}px + ${sb})` });
  place('bRun', { right: `calc(112px + ${sr})`, bottom: `calc(${rb + 6}px + ${sb})` });
  for (const id of ['bHand', 'bHorn', 'bNitro', 'bLights']) show(id, inCar);
  show('gearbox', mode === 'car'); show('speedo', inCar);
  const gb = btnMode ? 120 : 30;
  place('bHand', { right: `calc(${btnMode ? 190 : 24}px + ${sr})`, bottom: `calc(${btnMode ? 22 : 26}px + ${sb})` });
  if (!btnMode) place('bHand', { right: `calc(24px + ${sr})`, bottom: `calc(26px + ${sb})` });
  place('bNitro', { right: `calc(${btnMode ? 26 : 100}px + ${sr})`, bottom: `calc(${gb + (btnMode ? 2 : 0)}px + ${sb})` });
  place('bHorn', { left: `calc(${btnMode ? 112 : 24}px + ${sl})`, bottom: `calc(${btnMode ? 120 : 200}px + ${sb})` });
  place('bLights', { left: `calc(${btnMode ? 120 : 30}px + ${sl})`, bottom: `calc(${btnMode ? 186 : 262}px + ${sb})` });
  $('gearbox').style.bottom = `calc(${btnMode ? 190 : 110}px + ${sb})`;
  $('sandbar').classList.toggle('hide', !sand);
  $('bRun').classList.toggle('on', input.run);
  // mission pill: top-right on foot, top-centre while driving (the gearbox lives top-right then)
  const mi = $('mission');
  if (mi) { if (inCar) { place('mission', { top: 'calc(max(8px, env(safe-area-inset-top)) + 4px)', left: '50%', right: 'auto' }); mi.style.transform = 'translateX(-50%)'; } else { place('mission', { top: 'calc(max(8px, env(safe-area-inset-top)) + 84px)', right: '8px' }); mi.style.transform = ''; } }
  // narrow (portrait) phones: the centre of the bottom row is taken by the arrow buttons, so the speedometer
  // goes to the top and handbrake / nitro stack above the steering arrows
  const narrow = innerWidth < 600;
  const sp = $('speedo'); if (sp) { if (narrow && inCar) { sp.style.bottom = 'auto'; sp.style.top = 'calc(max(8px, env(safe-area-inset-top)) + 96px)'; } else { sp.style.bottom = ''; sp.style.top = ''; } }
  if (narrow && inCar && btnMode) {
    place('bHand', { right: `calc(18px + ${sr})`, bottom: `calc(104px + ${sb})` });
    place('bNitro', { right: `calc(102px + ${sr})`, bottom: `calc(106px + ${sb})` });
    place('bHorn', { left: `calc(112px + ${sl})`, bottom: `calc(30px + ${sb})` });
    place('bLights', { left: `calc(112px + ${sl})`, bottom: `calc(104px + ${sb})` });
  }
  // action button: lower-centre on foot; while driving it moves to the top so it never covers the road
  const ac = $('act');
  if (ac) { if (inCar) { ac.style.bottom = 'auto'; ac.style.top = 'calc(max(8px, env(safe-area-inset-top)) + 50px)'; ac.style.fontSize = '15px'; ac.style.padding = '9px 18px'; } else { ac.style.bottom = ''; ac.style.top = ''; ac.style.fontSize = ''; ac.style.padding = ''; } }
  joyRest();
}
// resting joystick: always visible (faded) in the bottom-left corner when the joystick control is chosen
function joyMode() { const inCar = mode === 'car' || mode === 'bike'; return (inCar ? G.settings.ctrlCar : G.settings.ctrlWalk) === 'joystick' && mode !== 'sand' && mode !== 'ride'; }
function joyRest() {
  const jb = $('joyBase'); if (!jb || input.joyActive) return;
  if (!joyMode() || G.paused) { jb.classList.add('hide'); return; }
  jb.classList.remove('hide'); jb.classList.add('rest');
  jb.style.left = 'calc(100px + env(safe-area-inset-left))'; jb.style.top = 'calc(100% - 100px - env(safe-area-inset-bottom))';
  $('joyKnob').style.transform = '';
}

// ---------------- look + joystick ----------------
const pointers = new Map();
function setupLook() {
  const look = $('look'); const jb = $('joyBase'), jk = $('joyKnob');
  look.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const inCar = mode === 'car' || mode === 'bike';
    const joyMode = (inCar ? G.settings.ctrlCar : G.settings.ctrlWalk) === 'joystick';
    const isJoy = joyMode && mode !== 'sand' && mode !== 'ride' && e.clientX < innerWidth * 0.45 && e.clientY > innerHeight * 0.3 && ![...pointers.values()].some((p) => p.kind === 'joy');
    if (mode === 'sand' && G.sand && G.sand.pointerDown(e)) { pointers.set(e.pointerId, { kind: 'sand' }); try { look.setPointerCapture(e.pointerId); } catch (er) { /* synthetic pointer */ } return; }
    pointers.set(e.pointerId, { kind: isJoy ? 'joy' : 'look', x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY });
    try { look.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
    if (isJoy) { jb.classList.remove('hide', 'rest'); jb.style.left = e.clientX + 'px'; jb.style.top = e.clientY + 'px'; jk.style.transform = ''; input.joyActive = true; }
    if (G.audio) G.audio.resume();
  });
  look.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId); if (!p) return;
    if (p.kind === 'sand') { G.sand.pointerMove(e); return; }
    if (p.kind === 'joy') {
      let dx = e.clientX - p.x0, dy = e.clientY - p.y0; const R = 60; const l = Math.hypot(dx, dy);
      if (l > R) { dx *= R / l; dy *= R / l; }
      jk.style.transform = `translate(${dx}px,${dy}px)`; input.move.x = dx / R; input.move.y = -dy / R;
    } else {
      const sens = (G.settings.sens || 1) * (e.pointerType === 'mouse' ? 0.0042 : 0.0058);
      input.look.dx += (e.clientX - p.x) * sens; input.look.dy += (e.clientY - p.y) * sens * (G.settings.invertY ? -1 : 1);
    }
    p.x = e.clientX; p.y = e.clientY;
  });
  const up = (e) => {
    const p = pointers.get(e.pointerId); if (!p) return; pointers.delete(e.pointerId);
    if (p.kind === 'joy') { input.move.x = 0; input.move.y = 0; input.joyActive = false; joyRest(); }
    if (p.kind === 'sand') G.sand.pointerUp(e);
  };
  look.addEventListener('pointerup', up); look.addEventListener('pointercancel', up); look.addEventListener('lostpointercapture', up);
  look.addEventListener('wheel', (e) => { input.zoom = (input.zoom || 0) + Math.sign(e.deltaY); }, { passive: true });
  look.addEventListener('contextmenu', (e) => e.preventDefault());
}
function holdBtn(id, key) {
  const b = $(id);
  const on = (e) => { e.preventDefault(); e.stopPropagation(); input.btn[key] = true; b.classList.add('on'); try { b.setPointerCapture(e.pointerId); } catch (er) { /* */ } if (G.audio) G.audio.resume(); if (G.settings.vibrate && navigator.vibrate) navigator.vibrate(8); };
  const off = (e) => { input.btn[key] = false; b.classList.remove('on'); };
  b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
}
function setupButtons() {
  holdBtn('bF', 'f'); holdBtn('bB', 'b'); holdBtn('bL', 'l'); holdBtn('bR', 'r'); holdBtn('bHand', 'hand'); holdBtn('bHorn', 'horn'); holdBtn('bNitro', 'nitro');
  $('bJump').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); input.jump = true; $('bJump').classList.add('on'); setTimeout(() => $('bJump').classList.remove('on'), 140); });
  $('bRun').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); input.run = !input.run; $('bRun').classList.toggle('on', input.run); toast(input.run ? 'دویدن روشن شد 🏃' : 'دویدن خاموش شد 🚶', 1200); });
  $('bLights').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); input.lightsToggle = true; });
}
function setupKeys() {
  addEventListener('keydown', (e) => {
    if (e.target && e.target.tagName === 'INPUT') return;
    const k = e.code; if (input.keys.has(k)) return; input.keys.add(k);
    if (k === 'Space') input.jump = true;
    if (k === 'ShiftLeft' || k === 'ShiftRight') { input.run = !input.run; $('bRun').classList.toggle('on', input.run); }
    if (k === 'KeyE' || k === 'Enter' || k === 'KeyF') input.action = true;
    if (k === 'KeyC' || k === 'KeyV') input.camToggle = true;
    if (k === 'Escape' || k === 'KeyP') { if ($('menu')) closeMenu(); else openMenu(); }
    if (k === 'KeyL') input.lightsToggle = true;
    const gears = { Digit1: 1, Digit2: 2, Digit3: 3, Digit4: 4, Digit5: 5, Digit0: 0, KeyR: -1, Backquote: 0 };
    if (k in gears && (mode === 'car' || mode === 'bike')) input.gearReq = gears[k];
    if (k === 'KeyQ') input.gearStep = -1; if (k === 'KeyX') input.gearStep = 1;
    if (G.audio) G.audio.resume();
  });
  addEventListener('keyup', (e) => input.keys.delete(e.code));
  addEventListener('blur', () => input.keys.clear());
}

// per-frame consolidation into high-level controls
export function pollInput() {
  const K = input.keys, b = input.btn; const s = G.settings;
  const inCar = mode === 'car' || mode === 'bike';
  let mx = 0, my = 0;
  if (K.has('KeyW') || K.has('ArrowUp')) my += 1; if (K.has('KeyS') || K.has('ArrowDown')) my -= 1;
  if (K.has('KeyA') || K.has('ArrowLeft')) mx -= 1; if (K.has('KeyD') || K.has('ArrowRight')) mx += 1;
  if (b.f) my += 1; if (b.b) my -= 1; if (b.l) mx -= 1; if (b.r) mx += 1;
  input.kb = { x: mx, y: my };
  const btnMode = (inCar ? s.ctrlCar : s.ctrlWalk) === 'buttons';
  input.tank = btnMode || (!input.joyActive && (mx !== 0 || my !== 0) && !inCar && (b.l || b.r));
  const jx = input.joyActive ? input.move.x : 0, jy = input.joyActive ? input.move.y : 0;
  input.mx = Math.max(-1, Math.min(1, mx + jx)); input.my = Math.max(-1, Math.min(1, my + jy));
  input.handbrake = !!b.hand || K.has('Space') && inCar; input.horn = !!b.horn || K.has('KeyH'); input.nitro = !!b.nitro || K.has('KeyN');
}
export function endFrame() { input.look.dx = 0; input.look.dy = 0; input.jump = false; input.action = false; input.camToggle = false; input.gearReq = null; input.gearStep = 0; input.lightsToggle = false; input.zoom = 0; }

// ---------------- action button ----------------
let lastAct = '';
export function setAction(label) { if (label === lastAct) return; lastAct = label; const a = $('act'); if (!label) { a.classList.add('hide'); return; } a.classList.remove('hide'); a.textContent = label; }

// ---------------- gearbox (H pattern) ----------------
export const GATE = { '-1': [1, -1], 0: [0, 0], 1: [-1, 1], 2: [-1, -1], 3: [0, 1], 4: [0, -1], 5: [1, 1] };
const GLBL = { '-1': 'R', 0: 'N', 1: '1', 2: '2', 3: '3', 4: '4', 5: '5' };
function setupGearbox() {
  const c = $('gearbox');
  c.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    const r = c.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    if (y > 0.86) { input.gearModeToggle = true; return; }
    const gx = Math.round((x - 0.5) / 0.3), gy = y < 0.33 ? 1 : y > 0.62 ? -1 : 0;
    let g = 0; for (const k in GATE) if (GATE[k][0] === Math.max(-1, Math.min(1, gx)) && GATE[k][1] === gy) g = +k;
    if (gy === 0) g = 0;
    input.gearReq = g; if (G.settings.vibrate && navigator.vibrate) navigator.vibrate(12);
  });
}
function drawGearbox(veh) {
  const c = $('gearbox'); const x = c.getContext('2d'); const W = c.width, H = c.height;
  x.clearRect(0, 0, W, H);
  const auto = G.settings.gearMode === 'auto';
  const px = (gx) => W * (0.5 + gx * 0.3), py = (gy) => H * (0.47 - gy * 0.3);
  x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 8; x.lineCap = 'round';
  x.beginPath(); x.moveTo(px(-1), py(0)); x.lineTo(px(1), py(0)); for (const gx of [-1, 0, 1]) { x.moveTo(px(gx), py(1)); x.lineTo(px(gx), py(-1)); } x.stroke();
  x.font = 'bold 30px Tahoma'; x.textAlign = 'center'; x.textBaseline = 'middle';
  for (const k in GATE) { if (+k === 0) continue; const [gx, gy] = GATE[k]; const sel = veh && veh.gear === +k; x.fillStyle = sel ? '#ffcf4a' : 'rgba(255,255,255,.85)'; x.fillText(GLBL[k], px(gx) + (gx === 1 ? 30 : gx === -1 ? -30 : 30), py(gy)); }
  // knob from vehicle's shifter state
  const kx = veh ? veh.knob.x : 0, ky = veh ? veh.knob.y : 0;
  const g = x.createRadialGradient(px(kx) - 6, py(ky) - 6, 2, px(kx), py(ky), 22); g.addColorStop(0, '#fff'); g.addColorStop(1, '#3a3a3a');
  x.fillStyle = g; x.beginPath(); x.arc(px(kx), py(ky), 19, 0, 7); x.fill();
  x.fillStyle = auto ? '#7aff9a' : 'rgba(255,255,255,.75)'; x.font = '22px Tahoma'; x.fillText(auto ? 'خودکار ✓' : 'دستی (لمس=خودکار)', W / 2, H * 0.93);
}
function drawSpeedo(veh) {
  const c = $('speedo'); const x = c.getContext('2d'); const W = c.width, H = c.height; x.clearRect(0, 0, W, H);
  const kmh = Math.abs(veh.speed) * 3.6; const rpm = veh.rpm / 7000;
  const cx = W / 2, cy = H * 0.92, R = H * 0.8;
  x.lineWidth = 14; x.lineCap = 'round';
  x.strokeStyle = 'rgba(0,0,0,.35)'; x.beginPath(); x.arc(cx, cy, R, Math.PI, 2 * Math.PI); x.stroke();
  const grd = x.createLinearGradient(cx - R, 0, cx + R, 0); grd.addColorStop(0, '#4fd1ff'); grd.addColorStop(0.75, '#ffcf4a'); grd.addColorStop(1, '#ff4a4a');
  x.strokeStyle = grd; x.beginPath(); x.arc(cx, cy, R, Math.PI, Math.PI + Math.PI * Math.min(1, rpm)); x.stroke();
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = 'bold 54px Tahoma'; x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 8;
  x.fillText(Math.round(kmh), cx, cy - 34); x.font = '20px Tahoma'; x.fillText('کیلومتر بر ساعت', cx, cy - 6);
  x.font = 'bold 30px Tahoma'; x.fillStyle = '#ffcf4a'; x.fillText(veh.isBike ? GLBL[veh.gear] : (G.settings.gearMode === 'auto' && veh.gear > 0 ? 'D' + veh.gear : GLBL[veh.gear]), cx + R - 18, cy - 70);
  if (veh.nitroCharge !== undefined) { x.fillStyle = 'rgba(80,160,255,.9)'; x.fillRect(cx - R + 10, cy - 76, 60 * veh.nitroCharge, 8); }
  x.shadowBlur = 0;
}

// ---------------- minimap ----------------
let miniT = 0;
const REG_COL = {};
function drawMini() {
  const c = $('mini'); const x = c.getContext('2d'); const W = c.width; const p = G.focus; if (!p) return;
  const scale = W / 480; // metres shown
  x.save(); x.clearRect(0, 0, W, W); x.beginPath(); x.arc(W / 2, W / 2, W / 2, 0, 7); x.clip();
  const yaw = G.camYaw || 0;
  x.translate(W / 2, W / 2); x.rotate(yaw + Math.PI); x.scale(scale, scale); x.translate(-p.x, -p.z);
  // regions
  const I0 = Math.floor((p.x - 400) / SBS), I1 = Math.floor((p.x + 400) / SBS), J0 = Math.floor((p.z - 400) / SBS), J1 = Math.floor((p.z + 400) / SBS);
  for (let I = I0; I <= I1; I++) for (let J = J0; J <= J1; J++) { const t = sbType(I, J); x.fillStyle = REGION_INFO[t].color; x.globalAlpha = 0.9; x.fillRect(I * SBS, J * SBS, SBS + 1, SBS + 1); }
  x.globalAlpha = 1;
  // roads
  x.strokeStyle = '#2b2f36'; x.lineWidth = 16; x.lineCap = 'square';
  const i0 = Math.floor((p.x - 400) / CHUNK), i1 = Math.ceil((p.x + 400) / CHUNK), j0 = Math.floor((p.z - 400) / CHUNK), j1 = Math.ceil((p.z + 400) / CHUNK);
  x.beginPath();
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    if (vSeg(i, j)) { x.moveTo(i * CHUNK, j * CHUNK); x.lineTo(i * CHUNK, (j + 1) * CHUNK); }
    if (hSeg(i, j)) { x.moveTo(i * CHUNK, j * CHUNK); x.lineTo((i + 1) * CHUNK, j * CHUNK); }
  }
  x.stroke();
  // markers
  for (const v of G.vehicles) { if (!v.group.visible) continue; x.fillStyle = v === (G.player && G.player.vehicle) ? '#fff' : v.parked ? '#ffd24a' : '#bfc7d2'; x.fillRect(v.pos.x - 6, v.pos.z - 6, 12, 12); }
  if (G.markers) for (const m of G.markers) { x.fillStyle = m.col || '#ff4a8a'; x.beginPath(); x.arc(m.x, m.z, 14, 0, 7); x.fill(); }
  x.restore();
  // player arrow (always up)
  x.save(); x.translate(W / 2, W / 2); const pr = (G.player ? G.player.yaw : 0) - yaw; x.rotate(-pr);
  x.fillStyle = '#4fd1ff'; x.strokeStyle = '#fff'; x.lineWidth = 3; x.beginPath(); x.moveTo(0, -16); x.lineTo(11, 12); x.lineTo(0, 6); x.lineTo(-11, 12); x.closePath(); x.fill(); x.stroke();
  x.restore();
  x.strokeStyle = 'rgba(255,255,255,.6)'; x.lineWidth = 4; x.beginPath(); x.arc(W / 2, W / 2, W / 2 - 2, 0, 7); x.stroke();
  x.fillStyle = '#fff'; x.font = 'bold 22px Tahoma'; x.textAlign = 'center'; const nA = -yaw - Math.PI; x.fillText('N', W / 2 + Math.sin(nA) * (W / 2 - 18), W / 2 - Math.cos(nA) * (W / 2 - 18) + 8);
}

let regionShown = -1;
export function updateHUD(dt) {
  const p = G.player; if (!p) return;
  miniT -= dt; if (miniT <= 0) { miniT = 0.2; drawMini(); }
  const r = G.region;
  if (r !== regionShown) { regionShown = r; $('region').textContent = REGION_INFO[r].icon + ' ' + REGION_INFO[r].name; }
  const h = Math.floor(G.dayTime), m = Math.floor((G.dayTime - h) * 60);
  $('clock').textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} ${G.night > 0.5 ? '🌙' : '☀️'} ${{ clear: '', cloudy: '☁️', rain: '🌧️', storm: '⛈️', fog: '🌫️', snow: '❄️' }[G.sky.weather] || ''}`;
  const v = p.vehicle;
  if (v) { drawSpeedo(v); if (!v.isBike) drawGearbox(v); $('bNitro').classList.toggle('on', input.nitro); }
  $('under').style.display = G.camUnder ? 'block' : 'none';
  const f = $('fps'); f.classList.toggle('hide', !G.settings.showFps); if (G.settings.showFps) f.textContent = `${Math.round(G.fps || 0)} FPS · ${G.renderer.info.render.calls} draw · ${Math.round(G.renderer.info.render.triangles / 1000)}k tri`;
  if (G.missions) { const ms = $('mission'); const t = G.missions.trackerText(); ms.classList.toggle('hide', !t); if (t) ms.innerHTML = t; }
}

// ---------------- sand toolbar ----------------
export function buildSandBar(tools, onTool, onExit) {
  const bar = $('sandbar'); bar.innerHTML = '';
  for (const t of tools) { const b = el('div', { class: 'btn sq', 'data-k': t.k }, `${t.i}<small>${t.n}</small>`); b.addEventListener('pointerdown', (e) => { e.stopPropagation(); onTool(t.k); for (const c of bar.children) c.classList.toggle('on', c.dataset.k === t.k); }); bar.appendChild(b); }
  const sz = el('div', { class: 'btn sq', 'data-k': 'size' }, '⚪<small>اندازه</small>'); sz.addEventListener('pointerdown', (e) => { e.stopPropagation(); onTool('size'); }); bar.appendChild(sz);
  const x = el('div', { class: 'btn sq' }, '✖<small>خروج</small>'); x.addEventListener('pointerdown', (e) => { e.stopPropagation(); onExit(); }); bar.appendChild(x);
  bar.children[0].classList.add('on');
}

// ---------------- menu ----------------
let tab = 'settings';
export function openMenu(t) {
  if ($('menu')) closeMenu();
  if (t) tab = t;
  G.paused = true;
  const m = el('div', { id: 'menu' });
  m.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><h2>⏸ منو</h2><button class="mbtn" id="mClose" style="font-size:17px">▶ ادامه بازی</button></div>
    <div id="tabs">${[['settings', '⚙️ تنظیمات'], ['codes', '🔐 کدهای مخفی'], ['missions', '🎯 ماموریت‌ها'], ['map', '🗺️ نقشه'], ['features', '✨ قابلیت‌ها'], ['help', '❓ راهنما']].map(([k, n]) => `<button data-t="${k}" class="${k === tab ? 'sel' : ''}">${n}</button>`).join('')}</div><div id="pane"></div>`;
  $('ui').appendChild(m);
  m.querySelector('#mClose').onclick = closeMenu;
  m.querySelectorAll('#tabs button').forEach((b) => (b.onclick = () => { tab = b.dataset.t; m.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('sel', x === b)); renderTab(); }));
  renderTab();
}
export function closeMenu() { const m = $('menu'); if (m) m.remove(); G.paused = false; layout(); }

function opts(name, list, cur, cb) {
  return `<div class="row"><span>${name}</span><div class="opts">${list.map(([v, l, dis]) => `<button class="mbtn ${String(v) === String(cur) ? 'sel' : ''}" data-v="${v}" data-o="${cb}" ${dis ? 'disabled' : ''}>${l}</button>`).join('')}</div></div>`;
}
function renderTab() {
  const pane = $('pane'); const s = G.settings;
  if (tab === 'settings') {
    const ultra = s.unlockedUltra;
    pane.innerHTML = `
      ${opts('کیفیت گرافیک', QUALITY.map((q) => [q.id, (q.id === 3 && !ultra ? '🔒 ' : '') + q.name]), s.quality, 'quality')}
      <div style="font-size:13px;opacity:.75;padding:0 4px 8px">${ultra ? '✅ کیفیت «فوق‌العاده» باز شده است.' : '🔒 «فوق‌العاده» با انجام همه‌ی ماموریت‌ها یا وارد کردن کد مخفی در بخش «کدهای مخفی» باز می‌شود.'}</div>
      ${opts('کنترل پیاده‌روی', [['joystick', '🕹️ جوی‌استیک'], ['buttons', '🔘 دکمه‌ای']], s.ctrlWalk, 'ctrlWalk')}
      ${opts('کنترل ماشین/موتور', [['joystick', '🕹️ جوی‌استیک'], ['buttons', '🔘 دکمه‌ای']], s.ctrlCar, 'ctrlCar')}
      ${opts('دنده', [['manual', 'دستی (با انیمیشن دست)'], ['auto', 'خودکار']], s.gearMode, 'gearMode')}
      ${opts('آب‌وهوا', [['auto', 'خودکار'], ['clear', '☀️ آفتابی'], ['cloudy', '☁️ ابری'], ['rain', '🌧️ بارانی'], ['storm', '⛈️ طوفانی'], ['fog', '🌫️ مه'], ['snow', '❄️ برفی']], s.weather, 'weather')}
      ${opts('سرعت گذر زمان', [[0, 'توقف'], [0.5, 'آهسته'], [1, 'عادی'], [4, 'سریع']], s.timeSpeed, 'timeSpeed')}
      <div class="row"><span>ساعت روز</span><input type="range" min="0" max="24" step="0.25" value="${G.dayTime}" id="sTime"></div>
      <div class="row"><span>حساسیت چرخش دوربین</span><input type="range" min="0.3" max="2.5" step="0.1" value="${s.sens}" id="sSens"></div>
      <div class="row"><span>میدان دید (FOV)</span><input type="range" min="55" max="90" step="1" value="${s.fov}" id="sFov"></div>
      <div class="row"><span>صدا</span><input type="range" min="0" max="1" step="0.05" value="${s.sound}" id="sVol"></div>
      ${opts('لرزش دکمه‌ها', [[true, 'روشن'], [false, 'خاموش']], s.vibrate, 'vibrate')}
      ${opts('نمایش FPS', [[true, 'روشن'], [false, 'خاموش']], s.showFps, 'showFps')}
      ${opts('معکوس محور عمودی', [[true, 'بله'], [false, 'خیر']], s.invertY, 'invertY')}
      <div class="row"><span>شروع دوباره در نقطه‌ی اول</span><button class="mbtn" id="sRespawn">↺ بازگشت به شهر</button></div>`;
    pane.querySelectorAll('button[data-o]').forEach((b) => (b.onclick = () => {
      const k = b.dataset.o; let v = b.dataset.v; if (v === 'true') v = true; else if (v === 'false') v = false; else if (!isNaN(+v) && k !== 'ctrlWalk') v = +v;
      if (k === 'quality') { if (v === 3 && !s.unlockedUltra) { toast('🔒 اول ماموریت‌ها را کامل کن یا کد مخفی را وارد کن!'); return; } G.applyQuality(v); toast('کیفیت: ' + QUALITY[v].name); }
      else { s[k] = v; if (k === 'weather') G.sky.setWeather(v); }
      G.saveSettings(); renderTab(); layout();
    }));
    $('sTime').oninput = (e) => { G.dayTime = +e.target.value; };
    $('sSens').oninput = (e) => { s.sens = +e.target.value; G.saveSettings(); };
    $('sFov').oninput = (e) => { s.fov = +e.target.value; G.camera.fov = s.fov; G.camera.updateProjectionMatrix(); G.saveSettings(); };
    $('sVol').oninput = (e) => { s.sound = +e.target.value; if (G.audio) G.audio.setVolume(s.sound); G.saveSettings(); };
    $('sRespawn').onclick = () => { closeMenu(); G.game.respawn(); };
  } else if (tab === 'codes') {
    pane.innerHTML = `<div class="card" style="flex-direction:column;align-items:stretch;gap:10px"><div>🔐 کد مخفی را وارد کن:</div><div style="display:flex;gap:8px;flex-wrap:wrap"><input type="text" id="code" inputmode="numeric" placeholder="کد" autocomplete="off"><button class="mbtn sel" id="codeOk">ثبت کد</button></div><div id="codeMsg" style="min-height:24px"></div></div>
      <div class="card">🔓 کدهای باز شده: ${(s.codes || []).length ? s.codes.join('، ') : 'هنوز هیچ'}</div>`;
    const go = () => { const r = G.game.redeem($('code').value); $('codeMsg').innerHTML = r.msg; if (r.ok) setTimeout(renderTab, 1500); };
    $('codeOk').onclick = go; $('code').onkeydown = (e) => { if (e.key === 'Enter') go(); e.stopPropagation(); };
  } else if (tab === 'missions') {
    const M = G.missions; const list = M.list();
    const done = list.filter((m) => m.done).length;
    pane.innerHTML = `<div class="card">🏆 ${done} از ${list.length} ماموریت انجام شده. ${done === list.length ? '✨ کیفیت فوق‌العاده باز شد!' : 'با انجام همه، کیفیت «فوق‌العاده» باز می‌شود.'}</div>` +
      list.map((m) => `<div class="card" style="${m.done ? 'opacity:.7' : ''}"><div style="font-size:28px">${m.done ? '✅' : m.icon}</div><div style="flex:1"><b>${m.name}</b><div style="font-size:13px;opacity:.8">${m.desc}</div><div class="bar"><i style="width:${Math.round(m.progress * 100)}%"></i></div></div><button class="mbtn ${M.tracked === m.id ? 'sel' : ''}" data-m="${m.id}">${M.tracked === m.id ? 'دنبال می‌کنی' : 'دنبال کن'}</button></div>`).join('');
    pane.querySelectorAll('button[data-m]').forEach((b) => (b.onclick = () => { M.track(b.dataset.m); renderTab(); }));
  } else if (tab === 'map') {
    pane.innerHTML = `<canvas id="bigmap" width="900" height="900" style="width:min(92vw,62vh);height:min(92vw,62vh);border-radius:16px;display:block;margin:0 auto 10px"></canvas><div style="font-size:14px;opacity:.85;margin-bottom:6px">🚀 سفر سریع به مناطقی که کشف کرده‌ای:</div><div class="opts" id="tp" style="display:flex;flex-wrap:wrap;gap:6px"></div>`;
    drawBigMap($('bigmap'));
    const tp = $('tp'); const seen = G.stats.regions;
    for (const k of Object.keys(REGION_INFO)) { const info = REGION_INFO[k]; const b = el('button', { class: 'mbtn' }, `${info.icon} ${info.name}`); if (!seen.has(+k)) { b.disabled = true; b.textContent = '❔ ' + info.name; } b.onclick = () => { closeMenu(); G.game.teleportTo(+k); }; tp.appendChild(b); }
  } else if (tab === 'features') {
    const F = G.featureList || [];
    pane.innerHTML = `<div class="card">✨ ${F.length} قابلیت در این بازی:</div><ol class="feat">${F.map((f) => `<li>${f}</li>`).join('')}</ol>`;
  } else if (tab === 'help') {
    pane.innerHTML = `<div class="card" style="display:block;line-height:1.9">
      🕹️ <b>حرکت:</b> در حالت جوی‌استیک، نیمه‌ی چپ صفحه را لمس کن و بکش. در حالت دکمه‌ای، جلو/عقب پایین سمت چپ و چپ/راست پایین سمت راست است.<br>
      👆 <b>چرخاندن دوربین:</b> هر جای دیگر صفحه را بکش. در ماشین هم می‌توانی به اطراف و پایین (به پاهایت!) نگاه کنی.<br>
      🏃 <b>دویدن:</b> یک‌بار بزن روشن می‌شود، دوباره بزنی خاموش می‌شود. ⤒ پرش.<br>
      🚗 <b>ماشین/موتور:</b> نزدیک ماشین برو و «سوار شو» را بزن. دنده‌ها را روی جعبه‌دنده‌ی H انتخاب کن تا دست راننده دنده را جا بیندازد.<br>
      🚪 <b>درها:</b> به در خانه‌ها نزدیک شو یا به آن بچسب تا باز شود.<br>
      🏖️ <b>ساحل:</b> روی شن بایست و «ساختن با شن» را بزن، بعد با کشیدن انگشت هر چیزی که بخواهی بساز.<br>
      🧗 <b>کوه:</b> تجهیزات کوهنوردی را از کلبه‌ی پایین کوه بگیر تا بتوانی از صخره‌ها بالا بروی.<br>
      🦁 <b>تور:</b> در ایستگاه تور جنگل یا کوه سوار جیپ شو تا راهنما تو را بچرخاند.<br>
      ⌨️ <b>کیبورد:</b> WASD حرکت، Shift دویدن، Space پرش، E تعامل، C دوربین، 1-5/R/0 دنده، N نیترو، H بوق.</div>`;
  }
}
function drawBigMap(c) {
  const x = c.getContext('2d'); const W = c.width; const p = G.focus; const span = 3200; const s = W / span;
  x.fillStyle = '#0a1020'; x.fillRect(0, 0, W, W);
  x.save(); x.translate(W / 2, W / 2); x.rotate(Math.PI); x.scale(s, s); x.translate(-p.x, -p.z);
  const I0 = Math.floor((p.x - span / 2) / SBS), I1 = Math.floor((p.x + span / 2) / SBS), J0 = Math.floor((p.z - span / 2) / SBS), J1 = Math.floor((p.z + span / 2) / SBS);
  for (let I = I0; I <= I1; I++) for (let J = J0; J <= J1; J++) { const t = sbType(I, J); x.fillStyle = REGION_INFO[t].color; x.fillRect(I * SBS + 3, J * SBS + 3, SBS - 6, SBS - 6); }
  x.restore();
  x.textAlign = 'center'; x.textBaseline = 'middle';
  for (let I = I0; I <= I1; I++) for (let J = J0; J <= J1; J++) {
    const t = sbType(I, J); const [cx, cz] = sbCenter(I, J); const sx = W / 2 - (cx - p.x) * s, sy = W / 2 - (cz - p.z) * s;
    x.font = '30px Tahoma'; x.fillText(REGION_INFO[t].icon, sx, sy - 12); x.font = '15px Tahoma'; x.fillStyle = '#fff'; x.fillText(G.stats.regions.has(t) ? REGION_INFO[t].name : '؟', sx, sy + 18);
  }
  x.fillStyle = '#4fd1ff'; x.strokeStyle = '#fff'; x.lineWidth = 3; x.beginPath(); x.arc(W / 2, W / 2, 11, 0, 7); x.fill(); x.stroke();
}

// loading screen
export function loadingScreen() {
  const d = el('div', { id: 'loading' }, `<h1>🌆 شهر بی‌پایان</h1><div style="opacity:.8">جهان بی‌نهایت در حال ساخته شدن است…</div><div class="lb"><i id="lbar"></i></div><div id="ltip" style="margin-top:14px;font-size:14px;opacity:.7;max-width:80vw;text-align:center"></div>`);
  document.body.appendChild(d);
  const tips = ['🦁 در جنگل، شیر و ببر و کلی حیوان دیگر زندگی می‌کنند.', '🏖️ در ساحل می‌توانی با شن هر چیزی بسازی.', '⚙️ دنده را عوض کن و دست راننده را تماشا کن!', '🌊 موج‌های دریا تو را هل می‌دهند.', '🔐 کدهای مخفی را در تنظیمات امتحان کن…'];
  $('ltip').textContent = tips[Math.floor(Math.random() * tips.length)];
  return { set(p) { $('lbar').style.width = Math.round(p * 100) + '%'; }, done() { d.style.opacity = 0; setTimeout(() => d.remove(), 900); } };
}
