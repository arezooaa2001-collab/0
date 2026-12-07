// رابط ۵.۰: زبانهٔ «⭐ جادهٔ ستاره» در فروشگاه (قدرت‌ها با کلید روشن/خاموش، کوپن‌ها، نشانه‌های جاده)،
// نشان کفش و قفل «قلاب بلندتر» در زبانهٔ ارتقا، و زبانهٔ «👤 شخصیت» در صفحهٔ 🎨 ظاهر با پیش‌نمایش زندهٔ استودیو
import { forgetLook } from './character.js';
import {
  ROAD, POWERS, POWER_BY_ID, COUPON_ITEMS, couponPrice, couponCoins, nextRoad, powerUnlocked, partUnlocked, powersState,
  GEAR, gearLocked, shoeTier, SHOE_TIERS, SKINS, HAIR_COLORS, CLOTH_COLORS, ACCENT_COLORS, HAIR_STYLES, HATS, GLASSES, optionLocked, randomLook,
} from './powers-data.js';
import { SHOP_ITEMS } from './config.js';
import { fa, faNum } from './util.js';

const CSS = `
.powers-head { display: grid; gap: 8px; }
.powers-head h4 { justify-content: space-between; }
.powers-bar { height: 10px; border-radius: 99px; background: rgba(255, 255, 255, 0.08); overflow: hidden; }
.powers-bar i { display: block; height: 100%; border-radius: 99px; background: linear-gradient(90deg, var(--gold), #ff8a3d); }
.powers-h { margin: 6px 0 0; font-size: 15px; }
.powers-card .switch { margin-inline-start: auto; }
.powers-row { min-height: 44px; cursor: pointer; }
.powers-card small { color: var(--ink-2); font-size: 12px; line-height: 1.7; }
.powers-card.off { opacity: 0.6; }
.powers-coupon { display: flex; flex-wrap: wrap; gap: 8px; }
.powers-road { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.powers-road li { display: flex; align-items: center; gap: 10px; padding: 8px 12px; border-radius: 12px; border: 1px solid var(--line); background: rgba(255, 255, 255, 0.03); font-size: 14px; }
.powers-road li b { min-width: 52px; color: var(--gold); font-variant-numeric: tabular-nums; }
.powers-road li span { flex: 1; }
.powers-road li.done { border-color: color-mix(in srgb, var(--ok) 45%, transparent); }
.powers-road li.next { border-color: var(--gold); box-shadow: inset 0 0 0 1px var(--gold); }
.powers-road li.lock { opacity: 0.62; }
.powers-shoe { color: var(--gold) !important; }
.powers-seg { display: grid; grid-template-columns: repeat(6, 1fr); gap: 6px; }
.powers-seg button { min-height: 44px; border-radius: 12px; border: 1px solid var(--line); background: rgba(255, 255, 255, 0.04); color: var(--ink-2); font-size: 12.5px; font-weight: 700; display: grid; justify-items: center; gap: 2px; padding: 4px 2px; }
.powers-seg button i { width: 16px; height: 16px; border-radius: 50%; border: 1px solid rgba(255, 255, 255, 0.5); }
.powers-seg button.on { color: var(--ink); border-color: var(--sky); box-shadow: inset 0 0 0 1px var(--sky); }
.powers-sw { display: grid; grid-template-columns: repeat(auto-fill, minmax(38px, 1fr)); gap: 7px; }
.powers-sw button, .powers-pick { aspect-ratio: 1; min-height: 38px; border-radius: 50%; border: 2px solid rgba(255, 255, 255, 0.18); padding: 0; }
.powers-sw button.on { border-color: #fff; box-shadow: 0 0 0 2px var(--sky); }
.powers-pick { position: relative; display: grid; place-items: center; font-size: 18px; background: conic-gradient(#ff3d5a, #ffd23d, #4dff6a, #3de1ff, #7a3dff, #ff3d5a); cursor: pointer; overflow: hidden; }
.powers-pick input { position: absolute; inset: 0; opacity: 0; width: 100%; height: 100%; cursor: pointer; }
.powers-sub { margin: 4px 0 -4px; font-size: 13.5px; color: var(--ink-2); }
.powers-chips { display: flex; flex-wrap: wrap; gap: 7px; }
.powers-chips .btn.on { border-color: var(--sky); box-shadow: inset 0 0 0 1px var(--sky); color: var(--ink); }
.powers-chips .btn.lock { opacity: 0.6; }
@media (orientation: portrait) { .powers-seg button { font-size: 11.5px; } }
`;

export function installPowersUI(game, api) {
  const { ui, save } = game;
  const el = (tag, cls, html = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const st = powersState(save.data);

  // ---------- فروشگاه: زبانهٔ جاده + نشان‌های ارتقا ----------
  const tabs = document.getElementById('shopTabs');
  tabs.classList.add('scroll');
  const roadTab = el('button', 'tab', '⭐ جادهٔ ستاره');
  roadTab.dataset.tab = 'road';
  tabs.appendChild(roadTab);
  const baseShop = ui.buildShop.bind(ui);
  ui.buildShop = () => {
    if (ui.shopTab !== 'road') {
      baseShop();
      if (ui.shopTab === 'up') decorateUp();
      return;
    }
    tabs.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === 'road'));
    ui.refreshCoins();
    buildRoad(document.getElementById('shopBody'));
  };
  // سطح کفش روی کارت سرعت؛ تجهیزاتی که پیش‌نیاز ندارند قفل
  function decorateUp() {
    const cards = document.querySelectorAll('#shopBody .card-row > .item');
    SHOP_ITEMS.forEach((it, i) => {
      const c = cards[i];
      if (!c) return;
      if (it.id === 'speed') {
        const t = shoeTier(save.data.upgrades.speed || 0);
        const nm = SHOE_TIERS[t].name;
        c.insertBefore(el('p', 'powers-shoe', t < 5 ? `👟 کفش: ${nm} · ردهٔ بعد در سطح ${fa([2, 4, 6, 8, 10][t])}` : `👟 کفش: ${nm}`), c.querySelector('button'));
      }
      if (GEAR.includes(it) && gearLocked(it, save.data)) {
        const b = c.querySelector('button');
        b.disabled = true;
        b.className = 'btn';
        b.textContent = '🔒 اول قلاب را بخر';
      }
    });
  }

  // کلید روشن/خاموش که کل ردیفش هدف لمس است (خود کلید کوچک است)
  function rowSwitch(text, val, cb, id) {
    const row = ui.switchRow(text, val, cb), s = row.querySelector('.switch');
    s.id = id;
    row.classList.add('powers-row');
    row.onclick = (e) => { if (!e.target.closest('.switch')) s.click(); };
    return row;
  }
  function buildRoad(body) {
    // ستاره‌هایی که بیرون از مسابقه رسیده‌اند (مثلاً همگام‌سازی) همین‌جا جایزه می‌شوند
    const won = api.claimAll();
    if (won.length) api.announce(won);
    body.innerHTML = '';
    const n = api.stars(), nx = nextRoad(n), prev = [...ROAD].reverse().find((m) => m.stars <= n);
    const from = prev ? prev.stars : 0, k = nx ? Math.min(1, (n - from) / (nx.stars - from)) : 1;
    const head = el('div', 'item powers-head', `<h4><span>⭐ ${fa(n)} ستاره</span><small>${nx ? `جایزهٔ بعد در ${fa(nx.stars)} ⭐: ${label(nx)}` : 'همهٔ جاده را رفته‌ای! 🎉'}</small></h4><div class="powers-bar"><i style="width:${Math.round(k * 100)}%"></i></div><p>با ستاره گرفتن در مراحل (زمان طلایی، همهٔ سکه‌ها، بدون سقوط) جلو می‌روی. جایزه‌ها خودکار داده می‌شوند. قدرت‌ها اختیاری‌اند؛ هیچ مرحله‌ای به آن‌ها نیاز ندارد.</p>`);
    body.appendChild(head);
    // قدرت‌ها
    body.appendChild(el('h3', 'powers-h', '✨ قدرت‌ها'));
    const row = el('div', 'card-row');
    const labOff = !save.lab('powers');
    for (const p of POWERS) {
      const open = powerUnlocked(save.data, p.id), m = ROAD.find((x) => x.power === p.id);
      const card = el('div', `item powers-card${open && !st.off[p.id] && !labOff ? ' sel' : ''}${open ? '' : ' off'}`, `<h4><span class="ico">${p.icon}</span>${p.name}</h4><p>${p.desc}</p><small>🎮 ${p.how}</small>`);
      if (open) {
        card.appendChild(rowSwitch('روشن', !st.off[p.id], (v) => { st.off[p.id] = !v; save.save(); api.syncKit(); buildRoad(body); }, `powersOn_${p.id}`));
      } else card.appendChild(el('button', 'btn', `🔒 ${fa(m.stars)} ⭐`)).disabled = true;
      row.appendChild(card);
    }
    body.appendChild(row);
    if (labOff) body.appendChild(el('p', 'note', 'قدرت‌ها در «تنظیمات ← آزمایشگاه» خاموش شده‌اند.'));
    // کوپن‌ها
    st.coupons.forEach((pct, ci) => {
      const box = el('div', 'item', `<h4><span class="ico">🎟️</span>کوپن ${fa(pct)}٪ تخفیف</h4><p>یکی از این‌ها را ارزان‌تر بخر (فقط یک بار):</p>`);
      const acts = el('div', 'powers-coupon');
      const left = COUPON_ITEMS.filter((it) => !it.has(save.data));
      for (const it of left) {
        const b = el('button', 'btn small primary', `${it.icon} ${it.name} <span class="price"><i class="coin-ic"></i>${faNum(couponPrice(it, pct))}</span>`);
        b.onclick = async () => {
          if (!(await ui.purchase(it.name, couponPrice(it, pct)))) return;
          it.give(save.data);
          st.coupons.splice(ci, 1);
          save.save();
          game.applyUpgrades();
          buildRoad(body);
        };
        acts.appendChild(b);
      }
      if (!left.length) {
        const b = el('button', 'btn small primary', `🪙 تبدیل به ${faNum(couponCoins(pct))} سکه`);
        b.onclick = () => { st.coupons.splice(ci, 1); save.addCoins(couponCoins(pct)); save.save(); game.audio.buy(); ui.refreshCoins(); buildRoad(body); };
        acts.appendChild(b);
      }
      box.appendChild(acts);
      body.appendChild(box);
    });
    // بال طلایی (جایزهٔ جاده)
    if (partUnlocked(save.data, 'wing:gold')) {
      body.appendChild(rowSwitch('🪽 بال طلایی برای بال‌پرواز', st.wing === 'gold', (v) => { st.wing = v ? 'gold' : ''; save.save(); }, 'powersGoldWing'));
    }
    // نشانه‌ها
    body.appendChild(el('h3', 'powers-h', '🛣️ نشانه‌ها'));
    const list = el('ol', 'powers-road');
    const got = new Set(st.claimed);
    for (const m of ROAD) {
      const done = got.has(m.id), isNext = m === nx;
      list.appendChild(el('li', done ? 'done' : isNext ? 'next' : 'lock', `<b>⭐ ${fa(m.stars)}</b><span>${label(m)}</span><i>${done ? '✔' : isNext ? `${fa(m.stars - n)} مانده` : '🔒'}</i>`));
    }
    body.appendChild(list);
  }
  function label(m) {
    if (m.coins) return `🪙 ${faNum(m.coins)} سکه`;
    if (m.coupon) return `🎟️ کوپن ${fa(m.coupon)}٪ تخفیف (پرش دوبل، قلاب یا تمرکز)`;
    if (m.power) { const p = POWER_BY_ID[m.power]; return `${p.icon} قدرت «${p.name}»`; }
    return { 'glasses:visor': '🕶️ عینک «نقاب نئونی» برای شخصیت', 'hair:mohawk': '💇 موی «کاکلی» برای شخصیت', 'hat:crown': '👑 «تاج ستاره» برای شخصیت', 'wing:gold': '🪽 بال طلایی برای بال‌پرواز' }[m.part] || m.part;
  }

  // ---------- 🎨 ظاهر: زبانهٔ ساخت شخصیت ----------
  const shop = game.cosmetics && game.cosmetics.shop;
  if (!shop) return;
  const PARTS = [
    { key: 'skin', label: 'پوست', list: SKINS },
    { key: 'hair', label: 'مو', list: HAIR_COLORS },
    { key: 'shirt', label: 'بالاتنه', list: CLOTH_COLORS },
    { key: 'pants', label: 'شلوار', list: CLOTH_COLORS },
    { key: 'shoes', label: 'کفش', list: CLOTH_COLORS },
    { key: 'accent', label: 'درخشش', list: ACCENT_COLORS },
  ];
  let part = 'shirt', bodyEl = null, barEl = null, liveT = 0, applyT = 0;
  // پیش‌نمایش استودیو فوری، شخصیت بازی کمی بعد (کشیدن انتخاب‌گر رنگ ده‌ها رویداد می‌فرستد)
  const refresh = (now) => {
    clearTimeout(liveT);
    const run = () => { const old = shop.refresh(); if (old) forgetLook(old); };
    if (now) run(); else liveT = setTimeout(run, 90);
    clearTimeout(applyT);
    applyT = setTimeout(() => api.applyLook(), 450);
  };
  const change = (patch, now = true) => {
    const was = api.look.get().on;
    api.look.set({ ...patch, on: true });
    if (!was) ui.toast('👤 ظاهر سفارشی روشن شد', 'good');
    refresh(now);
  };

  function render(body, bar) {
    bodyEl = body; barEl = bar;
    body.innerHTML = '';
    const L = api.look.get();
    // انتخاب بخش و رنگ
    const seg = el('div', 'powers-seg');
    for (const p of PARTS) {
      const b = el('button', p.key === part ? 'on' : '', `<i style="background:${L[p.key]}"></i>${p.label}`);
      b.type = 'button';
      b.dataset.part = p.key;
      b.setAttribute('aria-pressed', String(p.key === part));
      b.onclick = () => { ui.click(); part = p.key; render(body, bar); };
      seg.appendChild(b);
    }
    body.appendChild(seg);
    const P = PARTS.find((x) => x.key === part);
    const sw = el('div', 'powers-sw');
    for (const [i, c] of P.list.entries()) {
      const b = el('button', L[part] === c ? 'on' : '');
      b.type = 'button';
      b.style.background = c;
      b.dataset.color = c;
      b.setAttribute('aria-label', `رنگ ${fa(i + 1)} برای ${P.label}`);
      b.onclick = () => { ui.click(); change({ [part]: c }); render(body, bar); };
      sw.appendChild(b);
    }
    const pick = el('label', 'powers-pick', '🎨');
    pick.title = 'رنگ دلخواه';
    const inp = el('input');
    inp.type = 'color';
    inp.value = L[part];
    inp.setAttribute('aria-label', `${P.label}: رنگ دلخواه`);
    inp.oninput = () => change({ [part]: inp.value }, false);
    inp.onchange = () => { change({ [part]: inp.value }); render(body, bar); };
    pick.appendChild(inp);
    sw.appendChild(pick);
    body.appendChild(sw);
    // مدل مو، کلاه، عینک
    for (const [title, key, list] of [['💇 مدل مو', 'hairStyle', HAIR_STYLES], ['🧢 کلاه', 'hat', HATS], ['👓 عینک', 'glasses', GLASSES]]) {
      body.appendChild(el('h4', 'powers-sub', title));
      const chips = el('div', 'powers-chips');
      for (const o of list) {
        const lock = optionLocked(o, save.data);
        const b = el('button', `btn small${L[key] === o.id ? ' on' : ''}${lock ? ' lock' : ''}`, `${lock ? '🔒 ' : ''}${o.name}`);
        b.type = 'button';
        b.dataset.opt = `${key}:${o.id}`;
        b.onclick = () => {
          if (lock) {
            const m = ROAD.find((x) => x.part === o.part);
            game.audio.error();
            ui.toast(`«${o.name}» با ${fa(m.stars)} ستاره در جادهٔ ستاره باز می‌شود (الان ${fa(api.stars())}).`);
            return;
          }
          ui.click();
          change({ [key]: o.id });
          render(body, bar);
        };
        chips.appendChild(b);
      }
      body.appendChild(chips);
    }
    renderBar(bar);
  }
  function renderBar(bar) {
    bar.innerHTML = '';
    const L = api.look.get();
    const info = el('div', 'cosmetics-info', `<h3>👤 ظاهر سفارشی <small>${L.on ? 'روشن' : 'خاموش (لباس انتخابی)'}</small></h3><p>پوست، مو، لباس و کلاه را خودت بساز؛ در مسابقه، سکوی قهرمانی، بازپخش و عکس هم همین دیده می‌شود.</p>`);
    const acts = el('div', 'cosmetics-acts');
    const rnd = el('button', 'btn', '🎲 تصادفی');
    rnd.id = 'powersRandom';
    rnd.onclick = () => { ui.click(); change(randomLook(Math.random, save.data)); render(bodyEl, barEl); };
    const tog = el('button', `btn${L.on ? '' : ' primary'}`, L.on ? 'خاموش' : 'روشن');
    tog.id = 'powersCustom';
    tog.onclick = () => { ui.click(); api.look.set({ on: !L.on }); refresh(true); render(bodyEl, barEl); };
    acts.append(rnd, tog);
    bar.append(info, acts);
  }
  shop.addTab({ key: 'creator', icon: '👤', label: 'شخصیت', render });
}
