// Free/sandbox mode: simulation rules, mass spawning (BigInt), city builder, puzzle & scenario creators, events, reset
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { Events } from '../core/events.js';
import { Audio } from '../core/audio.js';
import { B, fmt, parseBig, P10 } from '../core/bignum.js';
import { fa, faInt, esc, rand, clamp } from '../core/util.js';
import { CATS } from './magic.js';

const SKIP_TEST = new Set(['carMass', 'worlds', 'createWorld', 'skyText', 'home', 'randomTeleport', 'sky9000', 'magicOff', 'wardrobe', 'find6', 'preAnswer', 'exam', 'riddle', 'mega', 'bigPage', 'undo', 'autoSolve', 'invisible', 'pixelWorld', 'candyLand', 'infinite', 'freeze', 'form', 'pixelSelf', 'fly', 'x1000', 'doubleMoney', 'fastTime', 'slowTime', 'stopClock', 'takeMagic']);

export class Sandbox {
  constructor() { this.tab = 'rules'; this.testing = false; }
  open(tab) {
    this.tab = tab || this.tab; const S = G.S, sim = S.sim;
    const tabs = [['rules', '⚖️ قوانین'], ['spawn', '👥 احضار انبوه'], ['city', '🏙️ شهرسازی'], ['puzzle', '🧩 معماساز'], ['scenario', '🎬 سناریوساز'], ['events', '📰 رویدادها'], ['test', '🧪 تست جادوها'], ['money', '💰 پول'], ['reset', '♻️ ریست']];
    const sl = (k, min, max, step, name) => `<label>${name}: <b>×${fa(sim[k] ?? 1)}</b><input type="range" data-sim="${k}" min="${min}" max="${max}" step="${step}" value="${sim[k] ?? 1}"></label>`;
    let body = '';
    if (this.tab === 'rules') body = sl('gravity', 0, 4, 0.05, 'جاذبه') + sl('time', 0, 60, 0.5, 'سرعت زمان') + sl('npcSpeed', 0, 5, 0.1, 'سرعت مردم') + sl('carSpeed', 0, 5, 0.1, 'سرعت ترافیک') + sl('playerSpeed', 0.2, 10, 0.1, 'سرعت قابلمه') + sl('npcDensity', 0, 2, 0.05, 'تراکم مردم (محدود به توان دستگاه)') +
      `<label>قدرت جادو: <b>×${fa(S.world.magicPower || 1)}</b><input type="range" data-w="magicPower" min="1" max="100" step="1" value="${S.world.magicPower || 1}"></label>
      <div class="row"><label class="chk"><input type="checkbox" data-chk="events" ${sim.events !== false ? 'checked' : ''}> رویدادهای تصادفی</label><label class="chk"><input type="checkbox" data-wchk="freeze" ${S.world.freeze ? 'checked' : ''}> فریز مردم</label><label class="chk"><input type="checkbox" data-wchk="clockStop" ${S.world.clockStop ? 'checked' : ''}> توقف ساعت</label><label class="chk"><input type="checkbox" data-wchk="partyMode" ${S.world.partyMode ? 'checked' : ''}> حالت مهمانی همیشگی</label><label class="chk"><input type="checkbox" data-wchk="monstersFriendly" ${S.world.monstersFriendly ? 'checked' : ''}> هیولاهای دوستانه</label></div>`;
    if (this.tab === 'spawn') body = `<p>تعداد واقعی ثبت می‌شه (حتی میلیاردها و کوادریلیون‌ها)، ولی فقط به اندازه توان دستگاه به‌صورت سه‌بعدی نمایش داده می‌شه (الان: ${faInt(G.crowd.cap)} آدم، ${faInt(G.Q.swarm)} ماشین).</p>
      <div class="row"><input id="sbN" value="۱ میلیارد" style="flex:1"><select id="sbT"><option value="citizen">مردم</option><option value="robot">ربات</option><option value="alien">فضایی</option><option value="martian">مریخی</option><option value="zero">بی‌منطق</option><option value="horror">کارتونی</option></select><button data-sp="people">👥 احضار آدم</button><button data-sp="cars">🚗 احضار ماشین</button></div>
      <div class="statgrid"><div>جمعیت ثبت‌شده<b>${fmt(S.stats.population)}</b></div><div>ماشین‌های ثبت‌شده<b>${fmt(S.stats.carsSpawned || 0)}</b></div><div>آدم‌های نمایش‌داده‌شده<b>${faInt(G.crowd.npcs.filter(n => n.active).length)}</b></div><div>جادوگرها<b>${fmt(S.stats.wizards || 0)}</b></div></div>
      <div class="row"><button data-q="crowd">۲۵ نفر کنارم</button><button data-q="giants">غول‌ها</button><button data-q="clones">۸ قابلمه کپی</button><button data-q="bodyguards">بادیگارد</button><button data-q="dog">سگ زره‌پوش</button><button data-q="aliens">فضایی‌ها</button><button data-q="robots">ربات‌ها</button></div>`;
    if (this.tab === 'city') body = `<label>اندازه شهر (بلوک): <input type="range" id="ctS" min="2" max="10" step="1" value="5"></label><label>سبک: <select id="ctT"><option value="modern">مدرن</option><option value="gold">طلایی</option><option value="robot">رباتی</option><option value="candy">آب‌نباتی</option><option value="car">ماشینی</option></select></label><button class="big" data-city="1">🏙️ ساختن شهر جلوی من</button>
      <h3>ساختمان سفارشی</h3><div class="row"><label>عرض<input type="number" id="bW" value="20" style="width:70px"></label><label>عمق<input type="number" id="bD" value="20" style="width:70px"></label><label>ارتفاع<input type="number" id="bH" value="80" style="width:80px"></label><label>رنگ<input type="color" id="bC" value="#8fb8d8"></label><label class="chk"><input type="checkbox" id="bG"> طلایی</label><button data-bld="1">🏢 بساز</button></div>
      <div class="row"><button data-q="undo">↩️ حذف آخرین سازه</button><button data-clear="1" class="danger">🗑️ حذف همه سازه‌های جادویی (${fa(G.spawned.objs.length)})</button></div>`;
    if (this.tab === 'puzzle') body = `<div class="row"><input id="pzT" value="معمای غول‌آسای من" style="flex:1"><label>اندازه<input type="number" id="pzS" min="2" max="6" value="4" style="width:60px"></label><button data-pz="1">🧩 ساخت معما در دنیا</button></div><p>معماهای ساخته‌شده رو در دنیا پیدا کن و با تعامل (E) حلشون کن، یا با جادوی «حل خودکار».</p><div class="row"><button data-mini="puzzle">ورود به مرکز پازل</button><button data-mini="exam">مرکز امتحانات</button><button data-mini="find6">پیدا کردن ۶</button></div>`;
    if (this.tab === 'scenario') { const L = S.scenarios || []; body = `<p>سناریوی داستانی خودت رو بساز: یک عنوان، یک متن، و چند جادو که پشت سر هم اجرا می‌شن.</p><div class="form"><label>عنوان<input id="scN" value="روزی که همه‌چیز طلا شد"></label><label>متن شروع<input id="scT" value="یک روز آفتابی، قابلمه تصمیم گرفت..."></label><label>جادوها (با کاما جدا کن)<input id="scS" value="goldNear, fireworks, danceAll, moneyRain"></label><label>فاصله بین جادوها (ثانیه)<input id="scD" type="number" value="2"></label></div><button data-scn="1">💾 ذخیره سناریو</button><h3>سناریوهای من</h3>${L.map((s, i) => `<div class="row"><span style="flex:1">🎬 ${esc(s.name)}</span><button data-play="${i}">▶️ اجرا</button><button data-sdel="${i}">🗑️</button></div>`).join('') || '<p>هنوز سناریویی نساختی.</p>'}<details><summary>شناسه جادوها</summary><small>${G.magic.list.map(s => s.id + ' (' + esc(s.name) + ')').join(' • ')}</small></details>`; }
    if (this.tab === 'events') body = `<div class="cards">${G.world.events.map(e => `<button class="card" data-ev="${e[0]}">${esc(e[1])}</button>`).join('')}</div><button data-ev="">🎲 رویداد تصادفی</button>`;
    if (this.tab === 'test') body = `<p>همه جادوها رو پشت سر هم امتحان کن (جادوهایی که منو باز می‌کنن یا دنیا رو عوض می‌کنن رد می‌شن). استفاده‌شده تا حالا: ${fa(Object.keys(S.magic.used || {}).length)} از ${fa(G.magic.count)}</p><div class="row">${CATS.map(c => `<button data-tc="${c[0]}">${c[2]} ${c[1]}</button>`).join('')}</div><button class="big" data-tc="all">🧪 تست همه جادوها</button>`;
    if (this.tab === 'money') body = `<p>موجودی: <b>${fmt(G.econ.money, G.econ.infinite)}</b></p><div class="row"><input id="mnV" value="۱ کوینتیلیون" style="flex:1"><button data-mn="set">تنظیم موجودی</button><button data-mn="add">اضافه کن</button></div><button data-mn="inf">${G.econ.infinite ? 'خاموش‌کردن' : 'روشن‌کردن'} پول نامحدود ♾️</button>`;
    if (this.tab === 'reset') body = `<p>ریست دنیا: سازه‌های جادویی، طلاها، خرابی‌ها، آب‌وهوا، قوانین و جمعیت به حالت اول برمی‌گردن (داستان، پول و ماشین‌های خریده‌شده حفظ می‌شن).</p><button class="big danger" data-reset="1">♻️ ریست دنیا</button><p>شروع کامل از اول (همه‌چیز):</p><button class="danger" data-full="1">🔄 شروع کامل از اول</button>`;
    const p = G.ui.panel('حالت آزاد / سندباکس 🧪' + (S.mode === 'free' ? ' (پول نامحدود)' : ''), `<div class="tabs">${tabs.map(t => `<button data-tab="${t[0]}" class="${this.tab === t[0] ? 'on' : ''}">${t[1]}</button>`).join('')}</div>${body}`, { wide: true });
    G.ui.openName = 'sandbox';
    p.oninput = e => { const t = e.target; if (t.dataset.sim) { sim[t.dataset.sim] = +t.value; t.previousElementSibling.textContent = '×' + fa(t.value); if (t.dataset.sim === 'npcDensity') G.crowd.applyQuality(); Events.emit('simRule', t.dataset.sim); } if (t.dataset.w) { S.world[t.dataset.w] = +t.value; t.previousElementSibling.textContent = '×' + fa(t.value); } };
    p.onchange = e => { const t = e.target; if (t.dataset.chk) sim[t.dataset.chk] = t.checked; if (t.dataset.wchk) S.world[t.dataset.wchk] = t.checked; };
    p.onclick = e => {
      const b = e.target.closest('button'); if (!b) return; const d = b.dataset; Audio.sfx('click');
      if (d.tab) return this.open(d.tab);
      if (d.sp) { const n = parseBig(p.querySelector('#sbN').value); if (n <= 0n) return G.ui.toast('تعداد رو درست بنویس'); this.massSpawn(d.sp, n, p.querySelector('#sbT').value); this.open('spawn'); }
      if (d.q) { G.ui.closeAll(); G.magic.cast(d.q); }
      if (d.city) { G.ui.closeAll(); G.magic.cast('newCity', false, { size: +p.querySelector('#ctS').value, style: p.querySelector('#ctT').value }); }
      if (d.bld) { const at = G.magic.target(30); const o = { w: clamp(+p.querySelector('#bW').value, 2, 400), d: clamp(+p.querySelector('#bD').value, 2, 400), h: clamp(+p.querySelector('#bH').value, 2, 3000), color: parseInt(p.querySelector('#bC').value.slice(1), 16), gold: p.querySelector('#bG').checked }; G.spawned.make({ t: 'building', x: at.x, y: at.y, z: at.z, ry: 0, o, temp: G.dim.id !== 'earth' }, true); G.magic.fx(at, 0xffc23a, 3); Audio.sfx('place'); G.ui.toast('🏢 ساختمان سفارشی ساخته شد'); }
      if (d.clear) { G.spawned.clearAll(); G.ui.toast('همه سازه‌های جادویی حذف شدن'); this.open('city'); }
      if (d.pz) { G.ui.closeAll(); const at = G.magic.target(20); G.spawned.make({ t: 'puzzleCube', x: at.x, y: at.y, z: at.z, ry: 0, o: { title: p.querySelector('#pzT').value.slice(0, 30), size: clamp(+p.querySelector('#pzS').value, 2, 6) }, temp: G.dim.id !== 'earth' }, true); G.magic.fx(at, 0xb388ff, 3); Events.emit('customPuzzle'); }
      if (d.mini) { ({ puzzle: () => G.mini.puzzleMenu(), exam: () => G.mini.examMenu(), find6: () => G.mini.find6() })[d.mini](); }
      if (d.scn) { const s = { name: p.querySelector('#scN').value || 'سناریو', text: p.querySelector('#scT').value, spells: p.querySelector('#scS').value.split(/[,،\s]+/).map(x => x.trim()).filter(x => G.magic.byId[x]), delay: clamp(+p.querySelector('#scD').value || 2, 0.2, 30) }; if (!s.spells.length) return G.ui.toast('هیچ جادوی معتبری نوشته نشده'); (S.scenarios ||= []).push(s); G.ui.toast('🎬 سناریو ذخیره شد'); this.open('scenario'); }
      if (d.play !== undefined) { G.ui.closeAll(); this.playScenario(S.scenarios[+d.play]); }
      if (d.sdel !== undefined) { S.scenarios.splice(+d.sdel, 1); this.open('scenario'); }
      if (d.ev !== undefined) { G.ui.closeAll(); G.world.randomEvent(d.ev || undefined); }
      if (d.tc) { G.ui.closeAll(); this.testSpells(d.tc); }
      if (d.mn) { const v = parseBig(p.querySelector('#mnV').value); if (d.mn === 'set') G.econ.money = v; if (d.mn === 'add') G.econ.add(v); if (d.mn === 'inf') G.econ.setInfinite(!G.econ.infinite); G.ui.updateMoney(); this.open('money'); }
      if (d.reset) G.ui.confirm('دنیا ریست بشه؟', () => this.resetWorld());
      if (d.full) G.ui.confirm('همه‌چیز از اول شروع بشه؟ (ذخیره خودکار پاک می‌شه)', () => { G.boot.newGame(S.mode || 'story', true); });
    };
  }
  massSpawn(kind, n, arche) {
    const S = G.S;
    if (kind === 'people') {
      S.stats.population = (B(S.stats.population) + n).toString(); let shown = 0; const P = G.player.pos;
      for (const npc of G.crowd.npcs) { if (npc.i >= G.crowd.cap || B(shown) >= n) break; if (npc.active) continue; const a = rand(0, 6.283), r = rand(4, 40); const x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r; if (G.crowd.spawnOne(npc, P, { at: { x, z, y: G.dim.heightAt(x, z) }, arche })) { npc.state = 'surprised'; npc.t = 3; shown++; } }
      G.magic.fx(P.clone(), 0xff9966, 4); Audio.sfx('poof'); G.ui.toast(`👥 ${fmt(n)} نفر ظاهر شدن! (${faInt(shown)} نفر کنارت نمایش داده شد؛ بقیه در آمار شبیه‌سازی می‌شن)`); Events.emit('massSpawn', { kind, n: n.toString() });
    } else {
      S.stats.carsSpawned = (B(S.stats.carsSpawned || 0) + n).toString(); const P = G.player.pos, f = G.player.forward();
      G.vehicles.carField({ x: P.x + f.x * 120, z: P.z + f.z * 120 }, Number(n > 100000n ? 100000n : n)); Events.emit('spawnCar', n); Events.emit('massSpawn', { kind, n: n.toString() });
    }
  }
  playScenario(s) {
    if (!s) return; G.ui.banner('🎬 ' + s.name, s.text); Events.emit('scenario', s.name);
    s.spells.forEach((id, i) => G.magic.later(2 + i * s.delay, () => G.magic.cast(id, true)));
    G.magic.later(2 + s.spells.length * s.delay + 1, () => G.ui.banner('🎬 پایان سناریو', s.name));
  }
  testSpells(cat) {
    if (this.testing) return; this.testing = true; const L = G.magic.list.filter(s => (cat === 'all' || s.cat === cat) && !SKIP_TEST.has(s.id));
    G.ui.toast(`🧪 تست ${fa(L.length)} جادو شروع شد...`); let ok = 0, fail = 0;
    L.forEach((s, i) => G.magic.later(i * 0.9, () => { const r = G.magic.cast(s.id, true, { force: true }); r ? ok++ : fail++; if (i === L.length - 1) { this.testing = false; G.player.setScale(1, true); G.S.world.gravityMul = 1; G.ui.banner('🧪 تست جادوها تمام شد', `${fa(ok)} جادو اجرا شد${fail ? ` • ${fa(fail)} مورد در این مکان قابل اجرا نبود` : ''}`); } }));
  }
  resetWorld() {
    const S = G.S, W = S.world;
    G.spawned.clearAll(); Object.assign(W, { gold: {}, goldAll: false, goldRegions: [], damaged: {}, cityStyle: 0, candyLand: false, freeze: false, gravityMul: 1, jumpMul: 1, speedBoost: 1, partyMode: false, peopleScale: 1, wizardHouses: false, carField: null, pixelView: false, clockStop: false, slowmo: false, shieldAll: false, lightsAll: false, weather: 'clear', cleanCity: false, cleanSea: false });
    Object.assign(S.sim, { gravity: 1, time: 1, npcSpeed: 1, carSpeed: 1, playerSpeed: 1, npcDensity: 1 });
    S.stats.population = '8000000000'; S.stats.wizards = '0'; S.stats.carsSpawned = '0'; S.spawnedCars = [];
    if (G.dim.U) { G.dim.U.uStyle.value = 0; G.dim.U.uLights.value = 0; } G.dim.refreshBuildings?.(); G.dim.rebuildChunks?.();
    G.vehicles.attach(); G.crowd.npcs.forEach(n => { n.active = false; n.magic = false; n.scale = 1; }); G.crowd.applyQuality();
    G.player.setScale(1, true); G.ui.toast('♻️ دنیا ریست شد'); Events.emit('resetWorld');
  }
}
