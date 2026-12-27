'use strict';
/* ---------- the free view: the camera leaves the player and flies wherever the finger, the stick or the buttons send it; it can also be parked somewhere ---------- */
const Free = (() => {
  const F = { on: false, hold: false, yaw: 0, pitch: 0, pos: new THREE.Vector3() }, vel = new THREE.Vector3(), want = new THREE.Vector3(), dir = new THREE.Vector3(), touch = new Map(), keys = { f: 0, r: 0, u: 0 }, SPEED = [['آرام', 4.5], ['معمولی', 13], ['تند', 34]], TOP = 95, LIM = HALF - 45; let mode = 'look', sp = 1, told = 0, pinch = 0;
  const sens = () => 2.4 / Math.min(innerWidth, innerHeight), ui = () => {
    const fly = F.on && !F.hold; document.body.classList.toggle('flying', fly); document.body.classList.toggle('parked', F.on && F.hold); $('btnFree').classList.toggle('go', F.on); $('btnFree').setAttribute('aria-pressed', F.on); $('freebar').hidden = !F.on; $('freepad').hidden = !fly; document.querySelectorAll('#freebar [data-fmode]').forEach(b => { const on = b.dataset.fmode === mode; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    $('fHold').lastChild.textContent = F.hold ? 'حرکت دادن دید' : 'ثابت نگه دار'; $('fHold').classList.toggle('on', F.hold); $('fSpeed').textContent = 'سرعت: ' + SPEED[sp][0];
  };
  function start() {
    if (F.on || !['play', 'monster'].includes(G.mode) || G.menu) return; const c = G.cam; Build.cancel(); c.getWorldDirection(dir); F.on = true; F.hold = false; F.yaw = Math.atan2(dir.x, dir.z); F.pitch = clamp(Math.asin(clamp(dir.y, -1, 1)), -1.5, 1.5); F.pos.copy(c.position); vel.set(-dir.x * 5, 3.2, -dir.z * 5); touch.clear(); Object.assign(keys, { f: 0, r: 0, u: 0 }); In.fire = In.crouch = In.jump = In.hold = false; if (document.pointerLockElement) document.exitPointerLock(); Snd.whoosh(F.pos, .4); ui();
    if (Giant.state === 'chase' && G.mode === 'play') UI.toast('غول دنبالت است! خودت همان‌جا ایستاده‌ای؛ زود برگرد', 'no'); else if (told++ < 2) UI.toast(G.mode === 'play' ? 'دید آزاد روشن شد! تا وقتی پرواز می‌کنی، غول و آدم‌هایش کاری به تو ندارند' : 'دید آزاد روشن شد!', 'ok');
  }
  function stop(quiet) { if (!F.on) return; In.crouch = In.hold = false; F.on = F.hold = false; G.alt = 0; touch.clear(); ring(); Player.camD = undefined; if (!quiet) { Player.yaw = F.yaw; Player.pitch = clamp(F.pitch, -.5, .4); Snd.ui(); if (G.mode === 'play' || G.mode === 'monster') G.relock?.(); } ui(); }
  function hold(v = !F.hold) { if (!F.on) return; F.hold = v; vel.set(0, 0, 0); touch.clear(); ring(); Object.assign(keys, { f: 0, r: 0, u: 0 }); In.fire = In.crouch = In.jump = false; Snd.ui(); if (v && told < 4) { told = 4; UI.toast(G.touch ? 'دید همین‌جا ثابت ماند. حالا با دسته، خودت را راه ببر!' : 'دید همین‌جا ثابت ماند. حالا با W A S D خودت را راه ببر!', 'ok'); } ui(); }

  /* ----- fingers: one looks round or moves (your choice), two always slide the view, pinching goes in and out ----- */
  const fly = () => F.on && !F.hold && !G.menu; function ring() { const e = $('fring'); let t = null; if (touch.size === 1 && mode !== 'look') t = [...touch.values()][0]; e.hidden = !t; if (t) { e.style.transform = `translate(${t.x0}px,${t.y0}px)`; const dx = t.x - t.x0, dy = t.y - t.y0, l = Math.hypot(dx, dy) || 1, k = Math.min(1, 46 / l); e.firstElementChild.style.transform = `translate(${dx * k}px,${dy * k}px)`; } }
  function push(x, y, z) { F.pos.x += x; F.pos.y += y; F.pos.z += z; }
  function down(e) { if (!fly() || e.target !== $('view') || G.onStick(e.pointerId)) return; touch.set(e.pointerId, { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY }); if (touch.size === 2) { const [a, b] = [...touch.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); } try { e.target.setPointerCapture(e.pointerId); } catch { } ring(); }
  function moveTo(e) {
    const t = touch.get(e.pointerId); if (!t || !fly()) return; const dx = e.clientX - t.x, dy = e.clientY - t.y; t.x = e.clientX; t.y = e.clientY; if (touch.size === 1) { if (mode === 'look') { F.yaw -= dx * sens(); F.pitch = clamp(F.pitch - dy * sens(), -1.5, 1.5); } ring(); return; }
    const k = 1.5 * SPEED[sp][1] / Math.min(innerWidth, innerHeight), sy = Math.sin(F.yaw), cy = Math.cos(F.yaw); push(-cy * dx * k * .5, -dy * k * .5, sy * dx * k * .5); const [a, b] = [...touch.values()], q = Math.hypot(a.x - b.x, a.y - b.y), z = (q - pinch) * k * 1.6; pinch = q; aim(); push(dir.x * z, dir.y * z, dir.z * z); for (const o of touch.values()) { o.x0 = o.x; o.y0 = o.y; } ring();
  }
  function up(e) { if (touch.delete(e.pointerId)) { for (const o of touch.values()) { o.x0 = o.x; o.y0 = o.y; } ring(); } }
  const aim = () => { const cp = Math.cos(F.pitch); return dir.set(Math.sin(F.yaw) * cp, Math.sin(F.pitch), Math.cos(F.yaw) * cp); };

  /** takes the controls away from the player while the view is flying */
  function input(dt) {
    if (!F.on) return; if (!['play', 'monster'].includes(G.mode)) return stop(true); if (F.hold) { In.dx = In.dy = 0; return; }
    F.yaw -= In.dx * 2.3; F.pitch = clamp(F.pitch - In.dy * 2.3, -1.5, 1.5); In.dx = In.dy = 0; let r = In.x + keys.r, f = In.y + keys.f, u = keys.u + (In.hold ? 1 : 0) - (In.crouch ? 1 : 0); if (touch.size === 1 && mode !== 'look') { const t = [...touch.values()][0], R = Math.min(innerWidth, innerHeight) * .2, q = v => { const a = Math.abs(v); return a < 9 ? 0 : Math.sign(v) * Math.min(1.25, (a - 9) / R); }, h = -q(t.y - t.y0); r += q(t.x - t.x0); if (mode === 'go') f += h; else u += h; }
    const V = SPEED[sp][1] * (In.run ? 2.2 : 1), l = Math.max(1, Math.hypot(r, f)), sy = Math.sin(F.yaw), cy = Math.cos(F.yaw); want.set((sy * f - cy * r) / l * V, clamp(u, -1.25, 1.25) * V * .7, (cy * f + sy * r) / l * V); vel.lerp(want, 1 - Math.exp(-5.5 * dt)); F.pos.addScaledVector(vel, dt); bound();
  }
  function bound() { const p = F.pos, g = Math.max(groundY(p.x, p.z), -.35); p.x = clamp(p.x, -LIM, LIM); p.z = clamp(p.z, -LIM, LIM); p.y = clamp(p.y, g + .5, g + TOP); }
  function camera(dt) {
    const c = G.cam; bound(); c.position.copy(F.pos); aim(); c.up.set(0, 1, 0); c.lookAt(want.copy(F.pos).add(dir)); const fov = 62 + (innerWidth < innerHeight ? 8 : 0); if (Math.abs(c.fov - fov) > .05) { c.fov = damp(c.fov, fov, 6, dt); c.updateProjectionMatrix(); } U.fade.value = 4.4; U.duck.value = 1; U.cut.value = 0; Player.arm(false); G.shake = damp(G.shake, 0, 5, dt); G.alt = Math.max(0, F.pos.y - groundY(F.pos.x, F.pos.z) - 6);
  }
  /** keyboard: true when the key belonged to the free view */
  function key(c) { if (c === 'KeyN') { F.on ? stop() : start(); return true; } if (!F.on) return false; if (c === 'KeyL' || c === 'Enter') { hold(); return true; } if (F.hold) return false; if (c.startsWith('Digit')) { const m = ['look', 'go', 'up'][+c[5] - 1]; if (m) { mode = m; ui(); } return true; } if (c === 'KeyC' || c === 'ControlLeft') { In.crouch = true; return true; } if (c === 'KeyT') { sp = (sp + 1) % 3; ui(); return true; } return !['KeyH', 'KeyP', 'Space'].includes(c); }
  function init() {
    const v = $('view'); v.addEventListener('pointerdown', down); addEventListener('pointermove', moveTo); for (const n of ['pointerup', 'pointercancel']) addEventListener(n, up); addEventListener('wheel', e => { if (!fly()) return; aim(); const k = -Math.sign(e.deltaY) * SPEED[sp][1] * .16; push(dir.x * k, dir.y * k, dir.z * k); }, { passive: true }); addEventListener('keyup', e => { if (fly() && (e.code === 'KeyC' || e.code === 'ControlLeft')) In.crouch = false; });
    $('btnFree').onclick = () => { F.on ? stop() : start(); }; $('fBack').onclick = () => stop(); $('fHold').onclick = () => hold(); $('fSpeed').onclick = () => { sp = (sp + 1) % 3; Snd.ui(); ui(); }; document.querySelectorAll('#freebar [data-fmode]').forEach(b => { b.onclick = () => { mode = b.dataset.fmode; Snd.ui(); ui(); }; });
    document.querySelectorAll('#freepad [data-go]').forEach(b => { const [a, s] = [b.dataset.go[0], b.dataset.go[1] === '+' ? 1 : -1]; b.addEventListener('pointerdown', e => { e.preventDefault(); keys[a] = s; b.classList.add('on'); try { b.setPointerCapture(e.pointerId); } catch { } }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, () => { if (keys[a] === s) keys[a] = 0; b.classList.remove('on'); }); b.addEventListener('contextmenu', e => e.preventDefault()); });
  }
  Object.defineProperty(F, 'fly', { get: () => F.on && !F.hold }); return Object.assign(F, { init, start, stop, holdNow: hold, input, camera, key });
})();
