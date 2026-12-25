'use strict';
// رابط کاربری، ورودی‌ها و حلقه‌ی اصلی
{
  const $ = i => document.getElementById(i), B = document.body, calm = matchMedia('(prefers-reduced-motion:reduce)').matches, canvas = $('c');
  const fail = m => { $('err').hidden = false; $('err').firstElementChild.textContent = m; };
  UI.touch = matchMedia('(pointer:coarse)').matches;
  const setTouch = v => { UI.touch = v; B.classList.toggle('touch', v); help(); };

  // ── نوشته‌ها
  let shown = 0; $('bar').innerHTML = '<i></i>'.repeat(16);
  const paintScore = () => { $('score').textContent = fa(G0.score); const c = clarity(); [...$('bar').children].forEach((d, i) => d.classList.toggle('on', c >= (i + 1) / 16 - .001)); $('barT').textContent = c < 1 ? `وضوح دنیا ${fa(Math.round(c * 100))}٪` : 'دنیا کامل شد'; };
  UI.score = () => { paintScore(); const s = $('score'); s.classList.remove('up'); void s.offsetWidth; s.classList.add('up'); };
  let tT; UI.toast = (m, s = 3) => { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tT); tT = setTimeout(() => t.classList.remove('on'), s * 1000); };
  UI.mission = m => { const t = $('task'); t.hidden = !m; if (m) t.firstElementChild.textContent = TASKS[m.type].t; };
  const says = []; UI.say = (o, text, s) => { const old = says.findIndex(q => q.o === o); if (old >= 0) says.splice(old, 1)[0].el.remove(); if (says.length > 2) says.shift().el.remove(); const el = document.createElement('div'); el.className = 'say'; el.textContent = text; el.style.visibility = 'hidden'; $('bubbles').append(el); says.push({ o, el, t: s }); };
  const tickSays = dt => { for (const q of [...says]) { q.t -= dt; const o = q.o.st === 'ride' ? q.o.car : q.o, h = q.o === cat ? .8 : q.o.p ? 1.9 : 2 * (q.o.s || 1), d = Math.hypot(o.x - cam.p[0], o.z - cam.p[2]), p = Render.project && Render.project([o.x, (o.y || 0) + h, o.z]); if (q.t <= 0) { q.el.remove(); says.splice(says.indexOf(q), 1); continue; } if (!p || d > 34 || p[0] < -30 || p[0] > innerWidth + 30 || p[1] < 0 || p[1] > innerHeight * .8) { q.el.style.visibility = 'hidden'; continue; } const w = q.el.offsetWidth; q.el.style.visibility = 'visible'; q.el.style.transform = `translate(${Math.round(clamp(p[0] - w / 2, 8, innerWidth - w - 8))}px,${Math.round(clamp(p[1] - q.el.offsetHeight - 12, 8, innerHeight - 80))}px)`; } };
  const SW = '<circle cx="24" cy="24" r="6"/>' + [0, 1, 2, 3, 4, 5, 6, 7].map(i => { const a = i * TAU / 8, r = i % 2 ? 19 : 14; return `<circle cx="${24 + Math.cos(a) * r}" cy="${24 + Math.sin(a) * r}" r="${i % 2 ? 2.6 : 3.8}"/>`; }).join(''), HORN = '<path d="M8 19h8l14-10v30L16 29H8zM36 16q5 8 0 16l3 2q7-10 0-20z"/>';
  UI.carMode = v => { B.classList.toggle('car', v); $('bSwarm').firstElementChild.innerHTML = v ? HORN : SW; $('bSwarm').lastElementChild.textContent = v ? 'بوق' : 'پخش شو'; $('bJump').lastElementChild.textContent = v ? 'ترمز' : 'پرش'; keys(v); };
  const kb = l => l.map(([k, t]) => `<span><kbd>${k}</kbd> ${t}</span>`).join('');
  const keys = v => { const r = Park.on?.r; $('keys').innerHTML = kb(r ? [...(r.drive ? [['W A S D', 'رانندگی']] : r.spin ? [['A D', 'چرخاندن فنجون']] : []), ['ماوس', r.game ? 'نشانه‌گیری' : 'نگاه کردن'], ['E', 'تعامل'], ...(r.game ? [['S', 'ول کردن']] : [['V', 'دید']])] : v ? [['W A S D', 'رانندگی'], ['E', 'تعامل'], ['Space', 'ترمز'], ['Q', 'بوق'], ['V', 'دید']] : [['W A S D', 'حرکت'], ['E', 'تعامل'], ['Shift', 'دویدن'], ['Space', 'پرش'], ['Q', 'پرواز'], ['V', 'دید']]); };
  UI.rideMode = r => { B.classList.toggle('ride', !!r); B.classList.toggle('joy', !!(r && (r.drive || r.spin))); B.classList.toggle('aim', !!r?.game); input.jx = input.jy = 0; keys(false); mapT = 0; };
  UI.stamps = () => { const N = Park.ALL.length, nm = {}; for (const q of [...Park.rides, ...Park.shop]) nm[q.id] = q.name; $('card').firstElementChild.textContent = `کارت شهربازی: ${fa(Park.done.size)} مهر از ${fa(N)}`; $('card').lastElementChild.innerHTML = Park.ALL.map(i => `<li class="${Park.done.has(i) ? 'on' : ''}">${nm[i]}</li>`).join(''); };
  const help = () => { const l = UI.touch ? [['دایره‌ی چپ', 'راه‌رفتن؛ تا ته بکشی می‌دوی'], ['کشیدن روی صفحه', 'چرخاندن دید'], ['پخش شو', 'تبدیل به ابر نقطه، پرواز و رد شدن از دیوار'], ['چشم', 'دیدن از چشم خودت'], ['تعامل', 'همه‌ی دستگاه‌های شهربازی، ماشین، نیمکت، مغازه و آدم‌ها']] : [['W A S D', 'حرکت'], ['ماوس', 'چرخاندن دید'], ['E', 'تعامل: همه‌ی دستگاه‌های شهربازی، ماشین، نیمکت، مغازه و آدم‌ها'], ['Q', 'تبدیل به ابر نقطه، پرواز و رد شدن از دیوار'], ['V', 'دیدن از چشم خودت']]; $('help').innerHTML = l.map(([a, b]) => `<b>${a}</b><span>${b}</span>`).join(''); };

  // ── نقشه: خودش هم نقطه‌ای است
  const mc = $('map').getContext('2d'); let mapT = 0;
  const drawMap = () => {
    const S = 224, n = 13, sp = S / 2 / n, R = 5.2; mc.clearRect(0, 0, S, S); const s = Math.sin(cam.yaw), c = Math.cos(cam.yaw), px = World.gpix;
    for (let i = -n; i <= n; i++) for (let k = -n; k <= n; k++) { if (i * i + k * k > (n - .5) ** 2) continue; const x = player.x - c * i * R - s * k * R, z = player.z + s * i * R - c * k * R; const g = groundPx(x, z); let col = `rgb(${px[g]},${px[g + 1]},${px[g + 2]})`; if (hitsNear(x, z).some(b => b[4] > 2.8 && b[3] - b[0] > .8 && b[5] - b[2] > .8 && x > b[0] - 1 && x < b[3] + 1 && z > b[2] - 1 && z < b[5] + 1)) col = '#f3cdb6'; mc.fillStyle = col; mc.beginPath(); mc.arc(S / 2 + i * sp, S / 2 + k * sp, sp * .4, 0, TAU); mc.fill(); }
    const mark = (x, z, col, r, clip) => { const dx = x - player.x, dz = z - player.z; let u = (-dx * c + dz * s) / R * sp, v = -(dx * s + dz * c) / R * sp; const d = Math.hypot(u, v), M = S / 2 - 14; if (d > M) { if (!clip) return; u *= M / d; v *= M / d; } mc.fillStyle = '#2b1a40'; mc.beginPath(); mc.arc(S / 2 + u, S / 2 + v, r + 4, 0, TAU); mc.fill(); mc.fillStyle = col; mc.beginPath(); mc.arc(S / 2 + u, S / 2 + v, r, 0, TAU); mc.fill(); };
    for (const q of Park.rides) mark(q.x, q.z, Park.done.has(q.id) ? '#8fe0d8' : '#1fc9bb', 6); for (const o of orbs) if (o.w <= 0) mark(o.x, o.z, '#ffd75e', 4.5);
    if (!mission) for (const o of offers) mark(o.p.x, o.p.z, '#ff4a78', 8, true);
    else if (mission.type === 'cat' && !mission.on) { mark(mission.cx, mission.cz, '#ffffff33', 1, true); const dx = mission.cx - player.x, dz = mission.cz - player.z; mc.fillStyle = '#ff4a7866'; mc.save(); mc.beginPath(); mc.arc(S / 2, S / 2, S / 2, 0, TAU); mc.clip(); mc.beginPath(); mc.arc(S / 2 + (-dx * c + dz * s) / R * sp, S / 2 - (dx * s + dz * c) / R * sp, 16 / R * sp, 0, TAU); mc.fill(); mc.restore(); mark(mission.cx, mission.cz, '#ff4a78', 6, true); }
    else if (mission.type === 'taxi' && !mission.on) mark(mission.p.x, mission.p.z, '#ff4a78', 8, true); else mark(mission.x, mission.z, '#ff4a78', 9, true);
    const a = player.yaw - cam.yaw; mc.save(); mc.translate(S / 2, S / 2); mc.rotate(-a); mc.fillStyle = '#fff'; mc.strokeStyle = '#2b1a40'; mc.lineWidth = 4; mc.beginPath(); mc.moveTo(0, -14); mc.lineTo(10, 10); mc.lineTo(0, 5); mc.lineTo(-10, 10); mc.closePath(); mc.stroke(); mc.fill(); mc.restore();
  };
  let ctx = null;
  const tickHud = dt => {
    if ((mapT -= dt) > 0) return; mapT = .09; drawMap(); const h = Math.floor(G0.hour), m = Math.floor((G0.hour % 1) * 6) * 10; $('clock').textContent = fa(`${h}:${String(m).padStart(2, 0)}`);
    ctx = context(); const a = $('act'); a.hidden = !ctx; if (ctx) a.lastElementChild.textContent = ctx.l; $('bSwarm').style.setProperty('--e', player.car ? 1 : player.en.toFixed(2));
    if (mission) { const t = TASKS[mission.type]; let s = t.go(mission); if (mission.type === 'box') s += `؛ ${fa(Math.max(0, Math.ceil(mission.t)))} ثانیه`; if (mission.x !== undefined && (mission.on || mission.type === 'box')) s += `، ${fa(Math.round(Math.hypot(mission.x - player.x, mission.z - player.z)))} متر`; const e = $('task').children[1]; if (e.textContent !== s) e.textContent = s; }
  };

  // ── ورودی
  const act = () => { ctx = context(); if (ctx) { ctx.f(); mapT = 0; } }, view = () => { cam.fp = !cam.fp; cam.oy = cam.op = 0; B.classList.toggle('fp', cam.fp); if (cam.fp) { cam.pitch = -.1; if (!player.car) cam.yaw = player.yaw; } else cam.pitch = -.16; };
  const pause = v => { if (G0.mode !== 'play' && G0.mode !== 'pause') return; G0.mode = v ? 'pause' : 'play'; $('pause').hidden = !v; input.k.clear(); input.jx = input.jy = 0; Sound.sleep(v); if (v) { document.exitPointerLock?.(); $('sSize').value = G0.size; $('sSens').value = G0.sens; $('sSnd').textContent = Sound.on ? 'صدا روشن است' : 'صدا خاموش است'; wxT(); UI.stamps(); $('back').focus({ preventScroll: true }); } else save(); };
  addEventListener('keydown', e => {
    if (G0.mode === 'pause') { if (e.code === 'Escape' || e.code === 'KeyP') pause(false); return; } if (G0.mode !== 'play') return;
    if (/^(Arrow|Space)/.test(e.code)) e.preventDefault(); if (UI.touch) setTouch(false); if (e.repeat) return; input.k.add(e.code);
    if (e.code === 'KeyE' || e.code === 'KeyF' || e.code === 'Enter') act(); if (e.code === 'KeyQ') toggleSwarm(); if (e.code === 'KeyV') view(); if (e.code === 'KeyP' || e.code === 'Escape') pause(true);
  });
  addEventListener('keyup', e => input.k.delete(e.code)); addEventListener('blur', () => input.k.clear());
  const look = new Map(); let joyId = null, joyC = [0, 0];
  canvas.addEventListener('pointerdown', e => {
    if (G0.mode !== 'play') return; if (e.pointerType === 'touch' !== UI.touch) setTouch(e.pointerType === 'touch');
    if (e.pointerType === 'touch' && joyId === null && e.clientX < innerWidth * .45 && e.clientY > innerHeight * .4) { joyId = e.pointerId; const r = $('joy').getBoundingClientRect(), near = Math.hypot(e.clientX - r.x - 66, e.clientY - r.y - 66) < 90; joyC = near ? [r.x + 66, r.y + 66] : [e.clientX, e.clientY]; $('joy').style.transform = near ? '' : `translate(${joyC[0] - r.x - 66}px,${joyC[1] - r.y - 66}px)`; moveJoy(e); }
    else { look.set(e.pointerId, [e.clientX, e.clientY]); if (e.pointerType === 'mouse' && !document.pointerLockElement) try { canvas.requestPointerLock?.()?.catch?.(() => { }); } catch { } }
    try { canvas.setPointerCapture(e.pointerId); } catch { }
  });
  const moveJoy = e => { let x = (e.clientX - joyC[0]) / 52, y = (e.clientY - joyC[1]) / 52; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } input.jx = Math.abs(x) < .08 ? 0 : x; input.jy = Math.abs(y) < .08 ? 0 : y; $('joy').firstElementChild.style.transform = `translate(${x * 40}px,${y * 40}px)`; };
  canvas.addEventListener('pointermove', e => {
    if (G0.mode !== 'play') return; if (e.pointerId === joyId) return moveJoy(e); const k = .0046 * G0.sens;
    if (document.pointerLockElement === canvas) { input.lx += clamp(e.movementX, -120, 120) * k * .55; input.ly += clamp(e.movementY, -120, 120) * k * .5; return; }
    const p = look.get(e.pointerId); if (!p) return; input.lx += (e.clientX - p[0]) * k * (UI.touch ? 1.35 : 1); input.ly += (e.clientY - p[1]) * k; p[0] = e.clientX; p[1] = e.clientY;
  });
  const up = e => { look.delete(e.pointerId); if (e.pointerId === joyId) { joyId = null; input.jx = input.jy = 0; $('joy').style.transform = ''; $('joy').firstElementChild.style.transform = ''; } }; canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  document.addEventListener('contextmenu', e => e.preventDefault()); document.addEventListener('gesturestart', e => e.preventDefault());
  $('act').onclick = act; $('bSwarm').onclick = toggleSwarm; $('bView').onclick = view; $('bMenu').onclick = () => pause(true); $('back').onclick = () => pause(false); $('drop').onclick = () => mission && endTask(false, 'باشه، یه وقت دیگه.');
  const bj = $('bJump'); bj.onpointerdown = e => { input.jump = true; try { bj.setPointerCapture(e.pointerId); } catch { } }; bj.onpointerup = bj.onpointercancel = () => input.jump = false;
  $('sSize').oninput = e => G0.size = +e.target.value; $('sSens').oninput = e => G0.sens = +e.target.value; $('sSnd').onclick = () => { Sound.set(!Sound.on); $('sSnd').textContent = Sound.on ? 'صدا روشن است' : 'صدا خاموش است'; }; $('sTime').onclick = () => { G0.hour = (G0.hour + 3) % 24; UI.toast(`ساعت ${fa(Math.floor(G0.hour))}`); drawFrame(0); };
  const wxT = () => $('sWx').textContent = `هوا: ${WX[G0.wx.k]}`; $('sWx').onclick = () => { const k = (G0.wx.k + 1) % 4, W = G0.wx; setWx(k); W.t = 240; Object.assign(W, { cloud: k ? (k === 1 ? .75 : 1) : 0, fall: k > 1 ? 1 : 0, wet: k === 2 ? 1 : 0, snow: k === 3 ? 1 : 0 }); wxT(); drawFrame(0); };
  document.addEventListener('visibilitychange', () => { if (document.hidden && G0.mode === 'play') pause(true); });

  // ── صفحه‌ی شروع
  const pickers = () => { $('kinds').innerHTML = [['مرد', 0], ['زن', 1], ['روسری', 2], ['پیرمرد', 3], ['بچه', 4]].map(([t, i]) => `<button id="k${i}" aria-pressed="${player.kind === i}">${t}</button>`).join(''); $('shirts').innerHTML = [0, 1, 2, 3, 5, 6, 7].map(i => `<button id="s${i}" style="--c:rgb(${SHIRT[i]})" aria-label="رنگ ${fa(i + 1)}" aria-pressed="${player.pal[0] === SHIRT[i]}"></button>`).join(''); };
  $('kinds').onclick = e => { const b = e.target.closest('button'); if (b) { player.kind = +b.id.slice(1); pickers(); boom(player); $(b.id).focus(); } }; $('shirts').onclick = e => { const b = e.target.closest('button'); if (b) { player.pal = [SHIRT[+b.id.slice(1)], ...player.pal.slice(1)]; pickers(); boom(player); $(b.id).focus(); } };
  UI.title = l => { // اسم بازی هم ابر نقطه است و جلوی دوربین می‌ایستد
    if (G0.mode === 'play' || G0.mode === 'pause' || !Render.basis) return; const r = $('title').getBoundingClientRect(), { fw, f, asp } = Render.basis, D = 5, W = Render.S.w, H = Render.S.h, u = ((r.x + r.width / 2) / W * 2 - 1) * D / f * asp, v = (1 - (r.y + r.height / 2) / H * 2) * D / f, w = Math.min(r.width, r.height * World.P.title.w * .95) / W * 2 * D / f * asp, s = w / World.P.title.w, rt = [-Math.cos(cam.yaw), 0, Math.sin(cam.yaw)], up = [rt[1] * fw[2] - rt[2] * fw[1], rt[2] * fw[0] - rt[0] * fw[2], rt[0] * fw[1] - rt[1] * fw[0]];
    l.push({ p: World.P.title, x: cam.p[0] + fw[0] * D + rt[0] * u + up[0] * v, y: cam.p[1] + fw[1] * D + up[1] * v, z: cam.p[2] + fw[2] * D + rt[2] * u + up[2] * v, yaw: cam.yaw + PI, s, flat: 1, form: G0.form * 1.4, det: 1.2 });
  };
  // پیش از شروع، بازیکن لبه‌ی پشت‌بام ایستاده و کل شهر پیداست
  const menuCam = () => {
    const [x, y, z] = World.roof, side = innerWidth >= 1000 && innerHeight > 560 || innerHeight <= 560, low = innerHeight <= 560, a = calm ? 0 : Math.sin(G0.t * .16) * .05, d = low ? 5.4 : 4.4; Object.assign(player, { x: x - 4.2, y, z: z - 5.7, yaw: PI + .12 });
    cam.yaw = PI + .1 + a + (low ? .1 : side ? -.17 : 0); cam.pitch = low ? -.12 : side ? 0 : -.13; cam.p = [player.x - Math.sin(PI + .1 + a) * d, y + (side ? 1.75 : 1.5), player.z - Math.cos(PI + .1 + a) * d];
  };
  $('go').onclick = () => { Sound.start(); Sound.fx('form'); G0.mode = 'play'; B.className = 'play' + (UI.touch ? ' touch' : ''); Object.assign(player, { x: 0, y: 0, z: 91.4, yaw: PI, bt: -1, burst: 0 }); cam.yaw = PI; cam.pitch = -.06; cam.sy = undefined; if (!calm) { G0.form = 6; } else G0.form = 999; paintScore(); $('go').blur(); keys(false); setTimeout(() => mission || UI.toast(UI.touch ? 'شهربازی روبه‌روته! کنار هر دستگاه دکمه‌ی «تعامل» رو بزن.' : 'شهربازی روبه‌روته! کنار هر دستگاه E (تعامل) رو بزن.', 6), 3200); };

  // ── حلقه‌ی اصلی؛ اگر دستگاه کند بود، وضوح تصویر را کم می‌کند
  let last = 0, avg = 16, chk = 0, dead = false;
  const loop = now => {
    if (dead) return; requestAnimationFrame(loop); const raw = now - last; last = now; const dt = Math.min(raw / 1000, .05); if (G0.mode === 'load') return;
    if (raw < 200) avg += (raw - avg) * .04; if (now - chk > 1500 && G0.mode === 'play') { chk = now; const S = Render.S; if (avg > 26 && S.scale > .4) S.scale = Math.max(.4, S.scale - (avg > 45 ? .2 : .1)); else if (avg < 17.4 && S.scale < 1) S.scale = Math.min(1, S.scale + .04); }
    if (G0.mode !== 'pause') { step(dt); if (G0.mode === 'menu') { menuCam(); tickBoom(player, 0); walkPose(player.ang, 0, 0); player.item = null; player.ang[2] = player.ang[4] = .06; tickMenuPlayer(dt); } else { tickSays(dt); tickHud(dt); } }
    drawFrame(G0.mode === 'pause' ? 0 : dt); Sound.tick(player.car && G0.mode === 'play' ? player.car.v : null, G0.hour > 19 || G0.hour < 6, G0.mode === 'play' ? Math.max(Park.wind(), player.sw ? 6 : 0) : 0, G0.wx.kind < .5 ? G0.wx.fall : 0, G0.mode === 'play' ? clamp(1.25 - Math.hypot(player.x, Math.max(0, Math.abs(player.z - 34) - 40)) / 62) ** 2 : 0);
  };
  const tickMenuPlayer = dt => { if (player.bt >= 0) tickBoom(player, dt); };
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); dead = true; fail('کارت گرافیک ارتباطش را از دست داد. صفحه را دوباره باز کن.'); });

  (async () => {
    setTouch(UI.touch); keys(false); load(); pickers(); UI.carMode(false); paintScore(); UI.stamps();
    try { if (!Render.init(canvas)) return fail('این مرورگر WebGL2 ندارد. با نسخه‌ی تازه‌ی کروم، سافاری یا فایرفاکس امتحان کن.'); } catch (e) { console.error(e); return fail('گرافیک این دستگاه نتوانست بازی را اجرا کند.'); }
    const nap = () => new Promise(r => setTimeout(r)); await Promise.race([Promise.all([document.fonts.load('60px Lalezar', 'نقطه'), document.fonts.load('700 16px Vazirmatn', 'نقطه')]).catch(() => { }), new Promise(r => setTimeout(r, 3500))]);
    try {
      await buildProtos(async p => { $('prog').firstElementChild.style.width = p * 92 + '%'; await nap(); }); buildWorld(); await nap(); Render.setWorld(); initGame();
    } catch (e) { console.error(e); return fail('ساختن شهر به مشکل خورد. صفحه را دوباره باز کن.'); }
    B.classList.remove('load'); G0.mode = 'menu'; G0.form = calm ? 999 : 12; requestAnimationFrame(t => { last = t; loop(t); });
  })();
}
