// All Persian UI: HUD, panels, dialogs, menus (magic/size/spawn/map/settings/wardrobe/emotes/worlds), title screen, interaction prompts
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { Events } from '../core/events.js';
import { Input } from '../core/input.js';
import { Audio, MUSIC_STYLES } from '../core/audio.js';
import { Engine, QUALITY } from '../core/engine.js';
import { fmt } from '../core/bignum.js';
import { fa, faInt, esc, pick, clamp, rand } from '../core/util.js';
import { REGIONS, typeAt, regionTypeAt } from '../dims/overworld.js';
import { DIMS } from '../world/worldmgr.js';
import { WEATHER } from '../world/sky.js';
import { MODELS } from '../entities/vehicles.js';
import { FLY_SPEEDS } from '../entities/player.js';
import { Save } from '../systems/save.js';

const $ = id => document.getElementById(id);
const COLORS = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac', '#d32f2f', '#1976d2', '#388e3c', '#fbc02d', '#7b1fa2', '#ff6d00', '#212121', '#fafafa', '#ffc23a', '#00e5ff', '#ff4fd8', '#795548', '#607d8b', '#c7ccd4', '#b388ff'];
const hex = n => '#' + (n >>> 0).toString(16).padStart(6, '0');

export class UI {
  constructor() {
    this.toasts = $('toasts'); this.panelWrap = $('panelWrap'); this.panelEl = this.panelWrap.querySelector('.panel'); this.pt = this.panelWrap.querySelector('.pt'); this.pb = this.panelWrap.querySelector('.pb');
    this.panelWrap.querySelector('.px').onclick = () => { Audio.sfx('close'); this.closeAll(); };
    this.panelWrap.addEventListener('pointerdown', e => { if (e.target === this.panelWrap) this.closeAll(); });
    this.dlg = $('dialog'); this.current = null; this.openName = null; this.onClose = null; this.interT = 0; this.hudT = 0; this.fpsA = 0; this.fpsN = 0;
    this.promptEl = $('prompt'); this.storyEl = $('story'); this.way = $('way');
    // menu actions
    const tog = (name, fn) => () => { if (this.openName === name && this.isOpen()) { this.closeAll(); return; } fn(); this.openName = name; };
    Input.on('magic', tog('magic', () => G.magic.openMenu()));
    Input.on('size', tog('size', () => this.sizeMenu()));
    Input.on('spawn', tog('spawn', () => this.spawnMenu()));
    Input.on('map', tog('map', () => this.map()));
    Input.on('phone', tog('phone', () => G.phone.open()));
    Input.on('story', tog('story', () => G.story.openLog()));
    Input.on('emote', tog('emote', () => this.emoteMenu()));
    Input.on('inventory', tog('inventory', () => G.dim.id === 'voxel' ? G.voxel.inventory() : this.wardrobe()));
    Input.on('sandbox', tog('sandbox', () => G.sandbox.open()));
    Input.on('magicToggle', () => G.magic.setEnabled(!G.magic.enabled));
    Input.on('settings', () => { if (this.isOpen() || this.dlgOpen) { this.closeAll(); return; } this.settings(); this.openName = 'settings'; });
    Events.on('newDay', () => this.updateHud(true));
    document.querySelectorAll('[data-ui]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); const a = b.dataset.ui; Audio.sfx('click'); if (a === 'help') this.help(); }));
    this.buildQuick(); this.applyHudSettings();
  }
  // ---------------- basic widgets
  toast(t, dur = 3) { const d = document.createElement('div'); d.className = 'toast'; d.textContent = t; this.toasts.prepend(d); while (this.toasts.children.length > 4) this.toasts.lastChild.remove(); setTimeout(() => { d.classList.add('out'); setTimeout(() => d.remove(), 400); }, dur * 1000); }
  banner(t, sub) { const b = $('banner'); b.innerHTML = `<b>${esc(t)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}`; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); clearTimeout(this._bt); this._bt = setTimeout(() => b.classList.remove('show'), 4200); }
  isOpen() { return this.panelWrap.classList.contains('open'); }
  panel(title, html, o = {}) {
    if (this.onClose && this._owner !== o.onClose) { /* replacing panel of another owner */ }
    this.pt.textContent = title; this.pb.innerHTML = html; this.panelEl.classList.toggle('wide', !!o.wide); this.pb.scrollTop = 0;
    if (!this.isOpen()) { this.panelWrap.classList.add('open'); Audio.sfx('open'); }
    this.onClose = o.onClose || null; this._owner = o.onClose; this.openName = null; this.current = this.pb; this.pb.onclick = null; this.pb.oninput = null; this.pb.onchange = null;
    document.exitPointerLock?.(); this.syncOpen(); return this.pb;
  }
  closeAll() {
    if (this.isOpen()) { this.panelWrap.classList.remove('open'); const f = this.onClose; this.onClose = null; this.current = null; try { f?.(); } catch (e) { console.error(e); } }
    this.closeDialog(); this.openName = null; this.syncOpen();
  }
  syncOpen() { G.uiOpen = (this.isOpen() ? 1 : 0) + (this.dlgOpen ? 1 : 0); document.body.classList.toggle('menu', G.uiOpen > 0); }
  fade(cb) { const f = $('fade'); f.classList.add('on'); setTimeout(() => { try { cb(); } catch (e) { console.error(e); } setTimeout(() => f.classList.remove('on'), 120); }, 380); }
  // ---------------- dialogs
  dialog({ name, text, options, mind }) {
    this.dlgOpen = true; this.dlg.className = 'show' + (mind ? ' mind' : '');
    this.dlg.innerHTML = `<div class="dn">${esc(name)}</div><div class="dt">${esc(text)}</div><div class="do">${(options || []).map((o, i) => `<button data-i="${i}">${esc(o.t)}</button>`).join('')}<button data-close="1">خداحافظ 👋</button></div>`;
    this.dlg.onclick = e => { const b = e.target.closest('button'); if (!b) return; Audio.sfx('click'); if (b.dataset.close) { this.closeDialog(); return; } const o = options[+b.dataset.i]; this.closeDialog(); o?.fn?.(); };
    document.exitPointerLock?.(); this.syncOpen();
  }
  closeDialog() { if (!this.dlgOpen) return; this.dlgOpen = false; this.dlg.className = ''; this.storyQ = null; this.syncOpen(); }
  storyDialog(head, title, lines, cb) {
    let i = 0; const show = () => {
      if (i >= lines.length) { this.closeDialog(); cb?.(); return; }
      const [who, txt] = lines[i]; this.dlgOpen = true; this.dlg.className = 'show story';
      this.dlg.innerHTML = `<div class="dh">${esc(head)} — <b>${esc(title)}</b></div><div class="dn">${esc(who)}</div><div class="dt">${esc(txt)}</div><div class="do"><button data-n="1">${i < lines.length - 1 ? 'ادامه ◀' : 'شروع! ✨'}</button><button data-s="1">رد کردن</button></div>`;
      this.dlg.onclick = e => { const b = e.target.closest('button'); if (!b) return; Audio.sfx('click'); if (b.dataset.s) i = lines.length; else i++; show(); };
      if (who && who !== 'راوی') Audio.voice({ pitch: who === 'قابلمه' ? 300 : who === 'نورا' ? 420 : 220, wave: 'triangle', speed: 0.07 }, Math.min(10, txt.length / 4));
      this.syncOpen();
    };
    document.exitPointerLock?.(); show();
  }
  prompt(title, ph, cb) {
    const p = this.panel(title, `<div class="row"><input id="pIn" placeholder="${esc(ph)}" style="flex:1" value=""><button data-ok="1">تأیید ✔️</button></div>`);
    const inp = p.querySelector('#pIn'); setTimeout(() => inp.focus(), 50);
    const ok = () => { const v = inp.value.trim() || ph; this.closeAll(); cb(v); };
    p.onclick = e => { if (e.target.closest('[data-ok]')) ok(); }; inp.onkeydown = e => { if (e.key === 'Enter') ok(); };
  }
  elevator(title, floors) {
    const p = this.panel('🛗 ' + title, floors.map((f, i) => `<button class="big" data-i="${i}">${esc(f.name)}</button>`).join(''));
    p.onclick = e => { const b = e.target.closest('button'); if (!b) return; const f = floors[+b.dataset.i]; this.closeAll(); Audio.sfx('elevator'); this.fade(() => { G.player.teleport(f.pos.clone()); Events.emit('elevator', f.name); }); };
  }
  // ---------------- HUD
  setFlyUI(on) { document.body.classList.toggle('flying', !!on); }
  setCarUI(on) { document.body.classList.toggle('driving', !!on); }
  refreshMagicBtn() { const b = $('magicBtn'); if (!b) return; const on = G.magic.enabled, lock = G.magic.locked(); b.textContent = lock ? '🔒' : on ? '✨' : '⭕'; b.classList.toggle('off', !on || lock); }
  phoneBadge(on) { $('phoneBtn')?.classList.toggle('badge', !!on); }
  saveBlink() { const s = $('saveIco'); if (!s) return; s.classList.add('on'); setTimeout(() => s.classList.remove('on'), 1200); }
  moneyPop(t, neg) { const d = document.createElement('div'); d.className = 'mpop' + (neg ? ' neg' : ''); d.textContent = t; $('moneyBox').appendChild(d); setTimeout(() => d.remove(), 1400); if (!neg && Math.random() < 0.3) Audio.sfx('coin'); }
  updateMoney() { $('money').textContent = fmt(G.econ.money, G.econ.infinite); }
  buildQuick() {
    const q = $('quick'); if (!q) return; q.innerHTML = ''; const ids = G.S?.magic?.quick || [];
    ids.forEach((id, i) => { const sp = G.magic?.byId[id]; if (!sp) return; const b = document.createElement('button'); b.innerHTML = `<i>${sp.icon}</i><small>${fa(i + 1)}</small>`; b.title = sp.name; b.onpointerdown = e => { e.stopPropagation(); e.preventDefault(); G.magic.cast(id); }; q.appendChild(b); });
  }
  refreshQuick() { this.buildQuick(); }
  applyHudSettings() { const s = G.S?.settings; if (!s) return; document.documentElement.style.setProperty('--hud', s.hudScale || 1); document.documentElement.style.setProperty('--btnA', s.btnOpacity ?? 0.85); $('fps').style.display = s.showFps ? '' : 'none'; }
  updateStory() {
    const L = G.story.hud(); this.storyEl.innerHTML = L.map(l => l.head ? `<div class="sh">${esc(l.head)}</div>` : `<div class="${l.done ? 'ok' : ''}">${l.done ? '✅' : '◻️'} ${esc(l.t)}${l.n > 1 && !l.done ? ` <small>(${fa(Math.floor(l.p))}/${fa(l.n)})</small>` : ''}</div>`).join('');
  }
  onDim(d) { document.body.dataset.dim = d.id; this.updateHud(true); this.updateStory(); this.refreshMagicBtn(); }
  updateHud(force) {
    const S = G.S, W = S.world; const p = G.player.pos;
    const reg = G.dim.regionAt ? G.dim.regionAt(p) : { name: G.dim.name }; const zone = G.dim.zoneAt?.(p);
    $('region').textContent = (zone?.name ? zone.name + ' • ' : '') + (reg?.name || G.dim.name) + (G.dim.layer ? ` • آسمان ${fa(G.dim.layer)}` : '');
    const h = Math.floor(W.time), m = Math.floor((W.time - h) * 60);
    $('clock').textContent = `روز ${fa(W.day)} • ${fa(String(h).padStart(2, '0'))}:${fa(String(m).padStart(2, '0'))} • ${WEATHER[W.weather] || ''}${S.party?.active ? ` • 🥳 جشن روز ${fa(S.party.day)}/${fa(S.party.days)}` : ''}`;
    $('pop').textContent = `👥 ${fmt(S.stats.population)} • 🧙 ${fmt(S.stats.wizards || 0)} • 🚗 ${fmt(S.stats.carsSpawned || 0)}`;
    $('scaleInfo').textContent = G.player.scale !== 1 ? `📏 ×${G.player.scale < 1 ? fa(G.player.scale.toFixed(2)) : faInt(G.player.scale)}` : '';
    $('flyInfo').textContent = G.player.flying ? `✈️ ${fa(FLY_SPEEDS[G.player.flyIdx])} م/ث • ارتفاع ${faInt(Math.max(0, p.y))} م` : G.player.car ? `🚗 ${faInt(Math.abs(G.player.car.speed) * 3.6)} کیلومتر` : '';
    this.updateMoney(); this.refreshMagicBtn();
  }
  // ---------------- interaction
  findInteract() {
    const P = G.player, p = P.pos, sc = Math.max(1, P.scale); let best = null, bd = 1e9;
    if (P.car) return null;
    for (const it of G.dim.interactables) { if (it.cond && !it.cond()) continue; const d = it.pos.distanceTo(p) / sc; if (d < (it.r || 3) && d < bd) { bd = d; best = { label: it.label, act: it.act }; } }
    const c = G.chars.nearest(p, 4 * sc); if (c) { const d = c.pos.distanceTo(p) / sc; if (d < bd + 1) { bd = d; best = { label: '💬 صحبت با ' + c.name, act: () => G.chars.talk(c) }; } }
    const n = G.crowd.nearest(p, 3.2 * sc); if (n && (!best || n.req)) { best = n.req ? { label: '✨ انجام درخواست: ' + n.req.t, act: () => G.crowd.fulfill(n), req: true } : { label: '💬 صحبت با ' + n.name, act: () => this.npcTalk(n) }; }
    if (!best && G.dim.allowCars) { const car = G.vehicles.nearest(p, 9); if (car) best = { label: '🚗 سوار شدن (' + car.m.name + ')', act: () => P.tryCar() }; }
    return best;
  }
  npcTalk(n) {
    const C = G.crowd; const t = C.line(n); C.say(n, t, 4); n.state = 'talk'; n.t = 5; n.yaw = Math.atan2(G.player.pos.x - n.x, G.player.pos.z - n.z);
    this.dialog({ name: n.name + (n.magic ? ' 🧙' : ''), text: t, options: [
      { t: '🧠 خواندن ذهن', fn: () => { this.dialog({ name: '🧠 ذهن ' + n.name, text: C.thought(n), mind: true }); Events.emit('mindRead', 'npc'); Audio.sfx('teleport'); } },
      { t: '✨ دادن جادو', fn: () => { n.req = { k: 'magic', t: '' }; C.fulfill(n); } },
      { t: '🎁 هدیه پول', fn: () => { if (G.econ.spend(G.econ.scaled(0.2))) { C.say(n, pick(['وای! مرسی! 😍', 'پولدار شدم!', 'باهاش هندونه می‌خرم!'])); n.state = 'cheer'; n.t = 3; Events.emit('gift'); } } },
      { t: '💃 بیا برقصیم', fn: () => { n.state = 'dance'; n.t = 15; G.player.emoteDance(); } },
      { t: '📏 بزرگش کن', fn: () => { n.scale = Math.min(8, n.scale * 2); G.magic.fx(new THREE.Vector3(n.x, n.y + 1, n.z), 0x8cff66); } },
    ] });
    Events.emit('talk', 'npc');
  }
  update(dt) {
    this.interT -= dt; if (this.interT < 0) { this.interT = 0.12; this.inter = G.uiOpen ? null : this.findInteract(); const e = this.promptEl; if (this.inter) { e.style.display = 'block'; if (e._l !== this.inter.label) { e.innerHTML = `<b>${Input.isTouch ? '👆' : 'E'}</b> ${esc(this.inter.label)}`; e._l = this.inter.label; } e.classList.toggle('req', !!this.inter.req); } else e.style.display = 'none'; }
    if ((Input.pressed('interact') || Input.pressed('tapPrompt')) && this.inter && !G.uiOpen) { Audio.sfx('click'); try { this.inter.act(); } catch (er) { console.error(er); } this.interT = 0; }
    this.hudT -= dt; if (this.hudT < 0) { this.hudT = 0.25; this.updateHud(); }
    // waypoint arrow
    const w = G.story.waypoint(); if (w && !G.uiOpen) { const v = w.v.clone().project(G.camera); const P = G.player.pos; const dist = Math.hypot(w.x - P.x, w.z - P.z); const ang = Math.atan2(w.x - P.x, w.z - P.z) - G.cam.yaw; this.way.style.display = 'block'; this.way.style.transform = `translateX(-50%) rotate(${-ang}rad)`; this.way.title = w.name; $('wayTxt').textContent = `📍 ${w.name} • ${faInt(dist)} متر`; $('wayTxt').style.display = 'block'; } else { this.way.style.display = 'none'; $('wayTxt').style.display = 'none'; }
    // fps
    this.fpsA += dt; this.fpsN++; if (this.fpsA > 0.5) { $('fps').textContent = `${fa(Math.round(this.fpsN / this.fpsA))} FPS • ${QUALITY[G.Q.level].name}`; this.fpsA = 0; this.fpsN = 0; }
  }
  // ---------------- menus
  help() {
    this.panel('راهنمای بازی ❓', `<div class="help"><h3>⌨️ کامپیوتر</h3><p><b>WASD / جهت‌ها</b> حرکت • <b>ماوس</b> چرخاندن دوربین (کلیک برای قفل) • <b>Space</b> پرش / بالا رفتن در پرواز • <b>Shift</b> دویدن / پرواز سریع • <b>Ctrl یا Z</b> پایین آمدن در پرواز<br>
      <b>E</b> تعامل • <b>Q</b> منوی جادو • <b>F</b> پرواز • <b>N</b> سرعت پرواز • <b>G</b> سوار/پیاده ماشین • <b>C</b> دوربین اول‌شخص/سوم‌شخص • <b>R</b> اندازه • <b>B</b> منوی ظاهر کردن اشیا • <b>T</b> قابلمه/انسان • <b>K</b> پیکسلی • <b>I</b> نامرئی • <b>X</b> حرکات سامورایی • <b>O</b> رقص و حرکات • <b>J</b> خاموش/روشن کردن جادو • <b>M</b> نقشه • <b>P</b> گوشی • <b>Tab</b> داستان • <b>Y</b> حالت آزاد (سندباکس) • <b>U</b> کمد لباس/کوله • <b>H</b> بوق • <b>L</b> چراغ ماشین • <b>۱ تا ۹</b> جادوهای سریع • <b>Esc</b> تنظیمات</p>
      <h3>📱 موبایل و تبلت</h3><p>نیمه چپ صفحه: جوی‌استیک (هر جا لمس کنی ظاهر می‌شه) • نیمه راست: کشیدن برای چرخاندن دوربین • دو انگشت: زوم • دکمه‌ها: پرش ⬆️، دویدن 🏃، تعامل 👆، جادو ✨، پرواز 🕊️، دوربین 🎥، ماشین 🚗، اندازه 📏، اشیا 📦، سامورایی 🥷، تبدیل 🧍، بالا/پایین در پرواز، بوق و چراغ در ماشین. همه لمس‌ها هم‌زمان (چندلمسی) کار می‌کنن.</p>
      <h3>🎯 نکته‌ها</h3><p>• فلش بالای صفحه مقصد داستان رو نشون می‌ده. • با «رد کردن با جادو» در دفتر داستان هیچ‌وقت گیر نمی‌کنی. • تعداد واقعی هر چیزی که احضار کنی (حتی کوادریلیون) ثبت می‌شه، ولی فقط به اندازه توان دستگاهت نمایش داده می‌شه. • کیفیت گرافیک خودکار با سرعت دستگاه تنظیم می‌شه (در تنظیمات قابل تغییره).</p></div>`, { wide: true });
  }
  musicMenu() {
    const p = this.panel('انتخاب موسیقی 🎵', `<div class="cards">${Object.entries(MUSIC_STYLES).map(([k, n]) => `<div class="card"><div class="cardT">🎶 ${n}</div><button data-m="${k}">${Audio.style === k ? '▶️ در حال پخش' : 'پخش'}</button></div>`).join('')}<div class="card"><div class="cardT">🔁 موسیقی خودکار هر منطقه</div><button data-m="">انتخاب</button></div></div>`);
    p.onclick = e => { const b = e.target.closest('button'); if (!b) return; const m = b.dataset.m; G.S.settings.musicOverride = m || null; Audio.setMusic(m || G.dim.music); Events.emit('music', m); this.musicMenu(); };
  }
  sizeMenu() {
    const P = G.player; const pre = [[0.05, 'مورچه‌ای ×۰٫۰۵'], [0.2, 'کوچولو ×۰٫۲'], [0.5, 'نصف'], [1, 'عادی'], [3, '×۳'], [10, '×۱۰ (ساختمانی)'], [50, '×۵۰ (غول)'], [300, '×۳۰۰ (کوه)'], [1000, '×۱۰۰۰ (ابرها)'], [30000, '×۳۰٬۰۰۰ (هزار برابر غول!)']];
    const p = this.panel('اندازه قابلمه 📏', `<p>اندازه فعلی: <b>×${fa(P.targetScale < 1 ? P.targetScale.toFixed(2) : Math.round(P.targetScale))}</b></p><input type="range" id="szR" min="-3.9" max="10.31" step="0.01" value="${Math.log(P.targetScale)}" style="width:100%"><div class="cards">${pre.map(([s, n]) => `<button class="card" data-s="${s}">${n}</button>`).join('')}</div>
      <h3>تغییر اندازه اشیا و آدم‌ها</h3><div class="row"><button data-c="growPeople">بزرگ‌کردن مردم 🔼</button><button data-c="shrinkPeople">کوچک‌کردن مردم 🔽</button><button data-c="normalPeople">مردم عادی ↕️</button><button data-car="3">ماشین نزدیک ×۳</button><button data-car="0.5">ماشین نزدیک ×۰٫۵</button><button data-obj="5">آخرین سازه ×۵</button></div>`);
    p.querySelector('#szR').onchange = e => { P.setScale(Math.exp(+e.target.value)); this.sizeMenu(); };
    p.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.s) { P.setScale(+b.dataset.s); if (+b.dataset.s >= 30000) Events.emit('mega'); this.sizeMenu(); }
      if (b.dataset.c) G.magic.cast(b.dataset.c);
      if (b.dataset.car) { const c = G.vehicles.nearest(P.pos, 40); if (!c) return this.toast('ماشینی نزدیک نیست'); c.sc = clamp(c.sc * +b.dataset.car, 0.2, 20); c.outer.scale.setScalar(c.sc); c.radius = (c.baseR || c.radius) * 1; G.magic.fx(c.pos, 0x8cff66); Events.emit('scaleObj'); }
      if (b.dataset.obj) { const o = G.spawned.objs[G.spawned.objs.length - 1]; if (!o) return this.toast('سازه‌ای نیست'); o.s.sc = (o.s.sc || 1) * 5; o.g.scale.setScalar(o.s.sc); G.magic.fx(o.g.position, 0x8cff66, 4); this.toast('سازه ۵ برابر شد (برخورد قبلی حفظ می‌شه)'); Events.emit('scaleObj'); }
    };
  }
  spawnMenu(tab = 'build') {
    const tabs = [['build', '🏗️ سازه‌ها'], ['cars', '🚗 ماشین‌ها (۵۲)'], ['people', '👥 آدم‌ها و موجودات'], ['food', '🍢 غذا و میوه'], ['fun', '🎉 سرگرمی']];
    const groups = { build: ['house', 'carHouse', 'building', 'skyscraper', 'worldHotel', 'worldRestaurant', 'castle', 'parking', 'factory', 'stadium', 'pyramid', 'statue', 'fountain', 'bridge', 'newCity', 'iceShop', 'moneyTower', 'forest', 'carTower', 'portal', 'snowman', 'giantPuzzle', 'undo'], people: ['crowd', 'bodyguards', 'dog', 'aliens', 'robots', 'giants', 'clones'], food: ['kebab', 'ghormeh', 'tahdig', 'iceCream', 'faloodeh', 'ash', 'goldFood', 'feast', 'watermelon', 'fruitRain'], fun: ['fireworks', 'confetti', 'lightShow', 'laser', 'hologram', 'danceFloor', 'bubbles', 'skyText', 'rainbow', 'potRain', 'flowers', 'moneyRain', 'goldBars'] };
    let body = '';
    if (tab === 'cars') body = `<div class="row"><button data-sp="carRain">🌧️ باران ۱۰۰ ماشین</button><button data-sp="carMass">🚙 احضار انبوه (هر تعداد)</button><button data-sp="monster">🛻 ماشین هیولا</button><button data-sp="phoneCar">📱 ماشین‌گوشی</button></div><div class="cards">${MODELS.map(m => `<button class="card" data-car="${m.i}"><span class="sw" style="background:${hex(m.color)}"></span> ${esc(m.name)}<small>${m.clsFa}</small></button>`).join('')}</div>`;
    else body = `<div class="cards">${groups[tab].map(id => { const s = G.magic.byId[id]; return s ? `<button class="card" data-sp="${id}"><span class="si">${s.icon}</span> ${esc(s.name)}</button>` : ''; }).join('')}</div>`;
    const p = this.panel('منوی ظاهر کردن اشیا 📦', `<div class="tabs">${tabs.map(t => `<button data-tab="${t[0]}" class="${t[0] === tab ? 'on' : ''}">${t[1]}</button>`).join('')}</div>${body}`, { wide: true });
    this.openName = 'spawn';
    p.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.tab) { this.spawnMenu(b.dataset.tab); return; } this.closeAll(); if (b.dataset.sp) G.magic.cast(b.dataset.sp); if (b.dataset.car) G.magic.cast('car', false, { mi: +b.dataset.car }); };
  }
  emoteMenu() {
    const P = G.player; const ems = [['dance', '💃 رقص (هر بار سبک جدید)'], ['acro', '🥷 حرکت سامورایی'], ['samurai', '⚔️ نمایش کامل سامورایی'], ['sit', '🪑 نشستن'], ['wave', '👋 دست تکان دادن'], ['cheer', '🙌 تشویق'], ['film', '📱 فیلم گرفتن'], ['cast', '✨ ژست جادو']];
    const p = this.panel('حرکات و رقص 💃', `<div class="cards">${ems.map(e => `<button class="card" data-e="${e[0]}">${e[1]}</button>`).join('')}</div>`);
    p.onclick = e => { const b = e.target.closest('button'); if (!b) return; const k = b.dataset.e; this.closeAll();
      if (k === 'dance') P.emoteDance(); else if (k === 'acro') P.acro(); else if (k === 'samurai') G.magic.cast('samurai'); else if (k === 'sit') P.sit(P.pos.clone(), P.yaw); else if (k === 'cast') P.castAnim(1.5);
      else { if (P.form === 'pot' && k !== 'cheer') P.setForm('human', true); P.emote = k; setTimeout(() => { if (P.emote === k) P.emote = null; }, 3500); Events.emit('emote', k); } };
  }
  wardrobe() {
    const o = G.S.player.outfit; const P = G.player;
    const sw = (key) => `<div class="row">${COLORS.map(c => `<button class="sw" data-k="${key}" data-v="${c}" style="background:${c}${hex(o[key] ?? 0) === c ? ';outline:3px solid #fff' : ''}"></button>`).join('')}</div>`;
    const sel = (key, opts) => `<div class="row">${opts.map(([v, n]) => `<button data-k="${key}" data-s="${v}" class="${String(o[key]) === String(v) ? 'on' : ''}">${n}</button>`).join('')}</div>`;
    const html = `<div class="row"><button data-rand="1">🎲 لباس تصادفی</button><button data-form="1">${P.form === 'pot' ? '🧍 تبدیل به انسان' : '🍲 تبدیل به قابلمه'}</button><button data-pix="1">⬛ پیکسلی</button></div>
      <h3>🍲 ظاهر قابلمه</h3>رنگ: ${sw('potColor')}${sel('potHat', [['null', 'بدون کلاه'], ['crown', '👑 تاج'], ['wizard', '🧙 جادوگر'], ['chef', '👨‍🍳 آشپز'], ['cap', '🧢 کپ'], ['top', '🎩 رسمی'], ['samurai', '🥷 سامورایی'], ['headphones', '🎧 هدفون']])}${sel('potEnamel', [['false', 'استیل'], ['true', 'لعابی']])}${sel('potDots', [['false', 'ساده'], ['true', 'خال‌خالی']])}
      <h3>🧍 ظاهر انسانی</h3>پوست: ${sw('skin')}پیراهن: ${sw('shirt')}شلوار: ${sw('pants')}مو: ${sw('hair')}
      ${sel('hairStyle', [['short', 'کوتاه'], ['long', 'بلند'], ['spiky', 'سیخ‌سیخی'], ['curly', 'فرفری'], ['bun', 'گوجه‌ای'], ['pony', 'دم‌اسبی'], ['bald', 'کچل']])}
      ${sel('hat', [['null', 'بدون کلاه'], ['pot', '🍲 کلاه‌قابلمه'], ['crown', '👑 تاج'], ['wizard', '🧙 جادوگر'], ['cap', '🧢 کپ'], ['capBack', 'کپ برعکس'], ['top', '🎩'], ['samurai', '🥷'], ['beanie', 'بافتنی'], ['headphones', '🎧']])}کلاه: ${sw('hatColor')}
      ${sel('style', [['casual', 'معمولی'], ['suit', '🤵 کت‌وشلوار'], ['robe', '🧙 ردای جادوگری']])}${sel('glasses', [['null', 'بدون عینک'], ['sun', '🕶️ آفتابی'], ['round', '👓 گرد']])}${sel('cape', [['null', 'بدون شنل'], ['13369599', '🟣 شنل بنفش'], ['16729156', '🔴 شنل قرمز'], ['16766720', '🟡 شنل طلایی']])}${sel('chain', [['false', 'بدون زنجیر'], ['true', '⛓️ زنجیر طلا']])}${sel('gloves', [['false', 'بدون دستکش'], ['true', '🧤 دستکش']])}`;
    const p = this.panel('کمد لباس جادویی 👔', html, { wide: true });
    p.onclick = e => {
      const b = e.target.closest('button'); if (!b) return; Audio.sfx('pop');
      if (b.dataset.rand) { this.randomOutfit(); return this.wardrobe(); }
      if (b.dataset.form) { P.setForm(P.form === 'pot' ? 'human' : 'pot'); return this.wardrobe(); }
      if (b.dataset.pix) { P.setPixel(!P.pixel); return this.wardrobe(); }
      const k = b.dataset.k; if (!k) return; let v = b.dataset.v !== undefined ? parseInt(b.dataset.v.slice(1), 16) : b.dataset.s;
      if (v === 'null') v = null; else if (v === 'true') v = true; else if (v === 'false') v = false; else if (typeof v === 'string' && /^\d+$/.test(v)) v = +v;
      o[k] = v; P.buildModels(); G.magic.fx(P.pos.clone().setY(P.pos.y + 1), 0xff66cc, 0.6); Events.emit('outfit'); this.wardrobe();
    };
  }
  randomOutfit() { const o = G.S.player.outfit, c = () => parseInt(pick(COLORS).slice(1), 16); Object.assign(o, { shirt: c(), pants: c(), hair: c(), hatColor: c(), potColor: c(), hairStyle: pick(['short', 'long', 'spiky', 'curly', 'bun', 'pony', 'bald']), hat: pick([null, 'pot', 'crown', 'wizard', 'cap', 'top', 'samurai', 'headphones']), style: pick(['casual', 'suit', 'robe']), glasses: pick([null, 'sun', 'round']), cape: pick([null, 0xcc00ff, 0xff4444, 0xffd700]), potHat: pick([null, 'crown', 'wizard', 'chef', 'cap']), potEnamel: Math.random() < 0.5, potDots: Math.random() < 0.3, chain: Math.random() < 0.3 }); G.player.buildModels(); Events.emit('outfit'); }
  worldsMenu() {
    const cur = G.dim.id; const cust = G.S.custom || [];
    const html = `<div class="cards">${Object.entries(DIMS).map(([id, d]) => `<button class="card ${cur === id ? 'on' : ''}" data-d="${id}"><span class="si">${d.icon}</span> ${esc(d.name)}</button>`).join('')}</div>
      <h3>☁️ لایه آسمان</h3><div class="row"><input id="skyL" type="number" min="1" max="9000" value="9000" style="width:120px"><button data-sky="1">رفتن به این لایه</button></div>
      <h3>🌏 دنیاهای ساخت خودت</h3><div class="cards">${cust.map((c, i) => `<button class="card" data-c="${i}">🌐 ${esc(c.name)}</button>`).join('') || '<p>هنوز دنیایی نساختی.</p>'}<button class="card" data-new="1">➕ ساخت دنیای جدید</button></div>
      ${Object.entries(DIMS).map(([id, d]) => { const ps = Object.values(G.pois).filter(q => q.dim === id); return ps.length ? `<h3>${d.icon} مکان‌های ${esc(d.name)}</h3><div class="cards">${ps.map(q => `<button class="card" data-poi="${q.id}">📍 ${esc(q.name)}</button>`).join('')}</div>` : ''; }).join('')}`;
    const p = this.panel('سفر بین دنیاها 🌀', html, { wide: true });
    p.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.d) G.world.switchDim(b.dataset.d);
      if (b.dataset.sky) G.world.switchDim('sky', { layer: clamp(+p.querySelector('#skyL').value || 1, 1, 9000) | 0 });
      if (b.dataset.c) G.world.switchDim('custom', { cfg: cust[+b.dataset.c] });
      if (b.dataset.new) this.createWorldMenu();
      if (b.dataset.poi) { this.closeAll(); G.world.travel(G.pois[b.dataset.poi].dim, b.dataset.poi); }
    };
  }
  createWorldMenu() {
    const html = `<div class="form"><label>نام دنیا <input id="cwN" value="دنیای ${fa(Math.floor(rand(1, 999)))}"></label>
      <label>نوع زمین <select id="cwG"><option value="grass">چمنزار 🌿</option><option value="candy">آب‌نباتی 🍭</option><option value="lava">آتشفشانی (بی‌خطر) 🌋</option><option value="ice">یخی ❄️</option><option value="crystal">کریستالی 💎</option><option value="desert">بیابانی 🏜️</option><option value="gold">طلایی ✨</option></select></label>
      <label>رنگ آسمان <input id="cwS" type="color" value="#7ec8ff"></label>
      <label>جاذبه <input id="cwGr" type="range" min="0.1" max="3" step="0.1" value="1"></label>
      <label>تراکم ساختمان <input id="cwB" type="range" min="0" max="1" step="0.05" value="0.4"></label>
      <label>سبک ساختمان‌ها <select id="cwT"><option value="modern">مدرن</option><option value="gold">طلایی</option><option value="robot">رباتی</option><option value="candy">آب‌نباتی</option><option value="car">ماشینی</option></select></label>
      <label>ساکنان <select id="cwP"><option value="citizen">مردم</option><option value="robot">ربات‌ها</option><option value="alien">فضایی‌ها</option><option value="martian">مریخی‌ها</option><option value="zero">آدم‌های بی‌منطق</option></select></label>
      <label>تپه‌ها <input id="cwH" type="range" min="0" max="80" step="1" value="20"></label>
      <label>عدد جادویی (seed) <input id="cwSeed" type="number" value="${Math.floor(rand(1, 99999))}"></label></div><button class="big" data-go="1">🌏 ساختن و رفتن!</button>`;
    const p = this.panel('ساخت دنیای جدید 🌏', html);
    p.onclick = e => { if (!e.target.closest('[data-go]')) return; const v = id => p.querySelector(id).value; G.world.createWorld({ name: v('#cwN') || 'دنیای جدید', ground: v('#cwG'), sky: v('#cwS'), gravity: +v('#cwGr'), density: +v('#cwB'), style: v('#cwT'), people: v('#cwP'), hills: +v('#cwH'), seed: +v('#cwSeed') || 1 }); };
  }
  map() {
    const isEarth = G.dim.id === 'earth';
    const html = `${isEarth ? `<p>برای تله‌پورت روی نقشه بزن 📍 (مقصد داستان با ⭐)</p><div class="mapbox"><canvas id="mapC" width="700" height="700"></canvas></div>` : `<p>الان در «${esc(G.dim.name)}» هستی.</p><button class="big" data-earth="1">🌍 بازگشت به زمین</button>`}<div class="row"><button data-worlds="1">🌀 همه دنیاها</button></div><div class="legend">${Object.values(REGIONS).map(r => `<span><i style="background:${r.col}"></i>${r.name}</span>`).join('')}</div>`;
    const p = this.panel('نقشه دنیا 🗺️', html, { wide: true }); this.openName = 'map';
    p.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.earth) G.world.switchDim('earth'); if (b.dataset.worlds) this.worldsMenu(); };
    if (!isEarth) return;
    const c = p.querySelector('#mapC'), x = c.getContext('2d'), S = 700 / 7000, toPx = (wx, wz) => [(wx + 3500) * S, (wz + 3500) * S];
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { x.fillStyle = REGIONS[typeAt(i, j)].col; x.fillRect((i + 3) * 100, (j + 3) * 100, 100, 100); if (REGIONS[typeAt(i, j)].city) { x.strokeStyle = 'rgba(0,0,0,.15)'; for (let k = 1; k < 10; k++) { x.beginPath(); x.moveTo((i + 3) * 100 + k * 10, (j + 3) * 100); x.lineTo((i + 3) * 100 + k * 10, (j + 4) * 100); x.moveTo((i + 3) * 100, (j + 3) * 100 + k * 10); x.lineTo((i + 4) * 100, (j + 3) * 100 + k * 10); x.stroke(); } } }
    x.font = 'bold 13px Tahoma'; x.textAlign = 'center';
    const wp = G.story.waypoint();
    for (const q of Object.values(G.pois)) { if (q.dim !== 'earth') continue; const [px, py] = toPx(q.x, q.z); x.fillStyle = wp && wp.id === q.id ? '#ffeb3b' : '#fff'; x.beginPath(); x.arc(px, py, wp && wp.id === q.id ? 8 : 5, 0, 7); x.fill(); x.strokeStyle = '#000'; x.stroke(); x.fillStyle = '#000'; x.fillText((wp && wp.id === q.id ? '⭐ ' : '') + q.name, px + 1, py - 9); x.fillStyle = '#fff'; x.fillText((wp && wp.id === q.id ? '⭐ ' : '') + q.name, px, py - 10); }
    const P = G.player; const [px, py] = toPx(P.pos.x, P.pos.z); x.save(); x.translate(px, py); x.rotate(-P.yaw + Math.PI); x.fillStyle = '#ff1744'; x.beginPath(); x.moveTo(0, -12); x.lineTo(8, 9); x.lineTo(-8, 9); x.closePath(); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 2; x.stroke(); x.restore();
    c.onclick = e => { const r = c.getBoundingClientRect(); const wx = (e.clientX - r.left) / r.width * 7000 - 3500, wz = (e.clientY - r.top) / r.height * 7000 - 3500; this.closeAll(); const h = G.dim.heightAt(wx, wz); G.magic.fx(G.player.pos.clone(), 0xb388ff); G.player.teleport(new THREE.Vector3(wx, Math.max(h, 0) + 1 + (G.player.flying ? 30 : 0), wz)); Audio.sfx('teleport'); Events.emit('teleport'); };
  }
  settings() {
    const s = G.S.settings; const slot = n => { const i = Save.info(n); return i ? `روز ${fa(i.day)} • قسمت ${fa(i.ep + 1)} • ${new Date(i.saved).toLocaleString('fa-IR')}` : 'خالی'; };
    const html = `<h3>🎨 کیفیت گرافیک (۱۰ سطح)</h3><div class="row qual">${QUALITY.map((q, i) => `<button data-q="${i}" class="${G.Q.level === i && !s.autoQuality ? 'on' : ''}">${q.name}</button>`).join('')}<button data-q="auto" class="${s.autoQuality ? 'on' : ''}">🤖 خودکار (${QUALITY[G.Q.level].name})</button></div>
      <label>وضوح رندر: <b id="rsV">${fa(Math.round(s.renderScale * 100))}٪</b><input type="range" data-set="renderScale" min="0.4" max="1.5" step="0.05" value="${s.renderScale}"></label>
      <label>میدان دید (FOV): <b>${fa(s.fov)}</b><input type="range" data-set="fov" min="50" max="100" step="1" value="${s.fov}"></label>
      <h3>🔊 صدا</h3><label>صدای کلی<input type="range" data-set="volume" min="0" max="1" step="0.05" value="${s.volume}"></label><label>موسیقی<input type="range" data-set="music" min="0" max="1" step="0.05" value="${s.music}"></label><label>افکت‌ها<input type="range" data-set="sfx" min="0" max="1" step="0.05" value="${s.sfx}"></label><button data-a="music">🎵 انتخاب سبک موسیقی</button>
      <h3>🎮 کنترل</h3><label>حساسیت ماوس<input type="range" data-set="sens" min="0.2" max="3" step="0.1" value="${s.sens}"></label><label>حساسیت لمسی<input type="range" data-set="touchSens" min="0.2" max="3" step="0.1" value="${s.touchSens}"></label>
      <label>اندازه دکمه‌ها و رابط<input type="range" data-set="hudScale" min="0.7" max="1.5" step="0.05" value="${s.hudScale}"></label><label>شفافیت دکمه‌ها<input type="range" data-set="btnOpacity" min="0.3" max="1" step="0.05" value="${s.btnOpacity}"></label>
      <div class="row"><label class="chk"><input type="checkbox" data-chk="invertY" ${s.invertY ? 'checked' : ''}> معکوس محور عمودی</label><label class="chk"><input type="checkbox" data-chk="pointerLock" ${s.pointerLock !== false ? 'checked' : ''}> قفل ماوس</label><label class="chk"><input type="checkbox" data-chk="showFps" ${s.showFps ? 'checked' : ''}> نمایش FPS</label><label class="chk"><input type="checkbox" data-chk="storyIntros" ${s.storyIntros !== false ? 'checked' : ''}> گفتگوهای داستان</label><label class="chk"><input type="checkbox" data-chk="autoWeather" ${s.autoWeather ? 'checked' : ''}> آب‌وهوای خودکار</label></div>
      <div class="row"><button data-a="cam">🎥 دوربین: ${G.cam.mode === 'first' ? 'اول‌شخص' : 'سوم‌شخص'}</button><button data-a="help">❓ راهنما</button></div>
      <h3>💾 ذخیره و بارگذاری</h3>${[1, 2, 3].map(n => `<div class="row"><span style="flex:1">خانه ${fa(n)}: ${slot(n)}</span><button data-sv="${n}">ذخیره</button><button data-ld="${n}">بارگذاری</button><button data-del="${n}">🗑️</button></div>`).join('')}
      <div class="row"><span style="flex:1">ذخیره خودکار: ${slot('auto')}</span><button data-sv="auto">ذخیره الان</button></div>
      <div class="row"><button data-a="title">🏠 منوی اصلی</button><button data-a="restart" class="danger">🔄 شروع دوباره داستان</button></div>`;
    const p = this.panel('تنظیمات ⚙️', html, { wide: true }); this.openName = 'settings';
    p.onclick = e => {
      const b = e.target.closest('button'); if (!b) return; Audio.sfx('click');
      if (b.dataset.q !== undefined) { if (b.dataset.q === 'auto') { s.autoQuality = true; } else { s.autoQuality = false; s.quality = +b.dataset.q; Engine.applyQuality(+b.dataset.q); } this.settings(); }
      if (b.dataset.a === 'music') this.musicMenu(); if (b.dataset.a === 'help') this.help(); if (b.dataset.a === 'cam') { G.cam.toggle(); this.settings(); }
      if (b.dataset.sv) { Save.write(b.dataset.sv); this.settings(); }
      if (b.dataset.ld) { if (!Save.has(b.dataset.ld)) return this.toast('این خانه خالیه'); G.boot.load(b.dataset.ld); }
      if (b.dataset.del) { Save.remove(b.dataset.del); this.settings(); }
      if (b.dataset.a === 'title') { Save.auto(); location.reload(); }
      if (b.dataset.a === 'restart') this.confirm('داستان از اول شروع بشه؟ (ذخیره خودکار پاک می‌شه، خانه‌های ۱ تا ۳ می‌مونن)', () => { Save.remove('auto'); G.boot.newGame('story'); });
    };
    p.oninput = e => { const t = e.target; if (t.dataset.set) { s[t.dataset.set] = +t.value; if (t.dataset.set === 'renderScale') { Engine.resize(); p.querySelector('#rsV').textContent = fa(Math.round(+t.value * 100)) + '٪'; } if (['volume', 'music', 'sfx'].includes(t.dataset.set)) Audio.applyVolumes(); if (['hudScale', 'btnOpacity'].includes(t.dataset.set)) this.applyHudSettings(); } };
    p.onchange = e => { const t = e.target; if (t.dataset.chk) { s[t.dataset.chk] = t.checked; this.applyHudSettings(); } };
  }
  confirm(text, yes) { const p = this.panel('مطمئنی؟ 🤔', `<p>${esc(text)}</p><div class="row"><button data-y="1" class="danger">بله</button><button data-n="1">نه</button></div>`); p.onclick = e => { if (e.target.closest('[data-y]')) { this.closeAll(); yes(); } else if (e.target.closest('[data-n]')) this.closeAll(); }; }
  // ---------------- title screen
  title(onPick) {
    const t = $('title'); t.style.display = 'flex'; const has = Save.has('auto'); const info = Save.info('auto');
    t.querySelector('.tbtns').innerHTML = `${has ? `<button data-t="continue" class="big">▶️ ادامه بازی <small>روز ${fa(info?.day || 1)} • قسمت ${fa((info?.ep || 0) + 1)} از ۹۳</small></button>` : ''}<button data-t="story" class="big">📖 داستان جدید (۹۳ قسمت)</button><button data-t="free" class="big">🧪 حالت آزاد (سندباکس)</button>${[1, 2, 3].some(n => Save.has(n)) ? '<button data-t="load">💾 بارگذاری</button>' : ''}<button data-t="help">❓ راهنما</button>`;
    t.onclick = e => { const b = e.target.closest('button'); if (!b) return; Audio.init(); Audio.sfx('click'); const k = b.dataset.t;
      if (k === 'help') { t.querySelector('.thelp').style.display = 'block'; return; }
      if (k === 'load') { t.querySelector('.tbtns').innerHTML = [1, 2, 3].filter(n => Save.has(n)).map(n => { const i = Save.info(n); return `<button data-l="${n}" class="big">خانه ${fa(n)} • روز ${fa(i.day)} • قسمت ${fa(i.ep + 1)}</button>`; }).join('') + '<button data-t="back">بازگشت</button>'; return; }
      if (k === 'back') return this.title(onPick);
      if (b.dataset.l) { t.style.display = 'none'; onPick('load', b.dataset.l); return; }
      t.style.display = 'none'; onPick(k); };
  }
}
