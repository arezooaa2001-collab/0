// Absurd BigInt economy: businesses, passive income, food, party calendar
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { Events } from '../core/events.js';
import { Audio } from '../core/audio.js';
import { B, fmt, P10, mulFloat, parseBig } from '../core/bignum.js';
import { fa, faInt, esc, pick, rand } from '../core/util.js';

export const FOODS = {
  restaurant: [['کباب کوبیده', '🍢', 1], ['جوجه‌کباب', '🍗', 1], ['قورمه‌سبزی', '🥘', 1], ['قیمه', '🍛', 1], ['فسنجان', '🥣', 1.4], ['زرشک‌پلو با مرغ', '🍚', 1.2], ['باقالی‌پلو با ماهیچه', '🍖', 2], ['سبزی‌پلو با ماهی', '🐟', 1.6], ['دیزی (آبگوشت)', '🍲', 0.8], ['کشک بادمجان', '🍆', 0.6], ['میرزاقاسمی', '🍳', 0.6], ['ته‌دیگ سیب‌زمینی', '🥔', 0.5]],
  party: [['کباب برگ جشن', '🍢', 2], ['پیتزای ۱۰۰ متری', '🍕', 3], ['ساندویچ کهکشانی', '🥪', 1.5], ['آبمیوه رنگین‌کمانی', '🧃', 0.4], ['پاپ‌کورن جادویی', '🍿', 0.3], ['کیک ۹۰ طبقه', '🎂', 5]],
  icecream: [['بستنی سنتی زعفرانی', '🍨', 0.3], ['فالوده شیرازی', '🍧', 0.3], ['بستنی قیفی سه‌طبقه', '🍦', 0.4], ['بستنی هندوانه‌ای', '🍉', 0.5], ['شیربرنج', '🍚', 0.2], ['شله‌زرد', '🟡', 0.2], ['زولبیا بامیه', '🍯', 0.3], ['باقلوا', '🥮', 0.4]],
  gold: [['استیک طلاکوب', '🥩', 50], ['همبرگر طلای ۲۴ عیار', '🍔', 40], ['چلوکباب با ورق طلا', '✨', 60], ['بستنی با ورق طلا', '🍨', 30], ['کیک الماسی (خیالی)', '💎', 200], ['ته‌دیگ طلایی سلطنتی', '👑', 100]],
};
const FRUITS = { watermelon: ['هندوانه', '🍉', 0.05, 0x43a047], strawberry: ['توت‌فرنگی', '🍓', 0.03, 0xe53935], cantaloupe: ['طالبی', '🍈', 0.04, 0xffa726] };
const BIZ = {
  restaurant: { name: 'رستوران جهانی', icon: '🍽️', flag: 'restaurantBuilt', rate: 0.02 },
  hotel: { name: 'هتل جهانی', icon: '🏨', flag: 'hotelBuilt', rate: 0.03 },
  factory: { name: 'کارخانه پول‌سازی', icon: '🏭', flag: null, rate: 0.05 },
};

export class Economy {
  constructor() { this.acc = 0; this.hudT = 0; this.lastDay = -1; }
  get S() { return G.S.econ; }
  get money() { return B(this.S.money); }
  set money(v) { this.S.money = B(v).toString(); }
  get infinite() { return !!this.S.infinite; }
  setInfinite(on) { this.S.infinite = on; G.ui.toast(on ? 'حالت پول نامحدود ♾️ فعال شد' : 'پول نامحدود خاموش شد (پول واقعی‌ات حفظ شده)'); G.ui.updateMoney?.(true); Events.emit('infinite', on); }
  /** base income unit grows with story progress and magic power */
  unit() { const ep = G.S.story?.ep || 0; const e = 4 + Math.min(60, Math.floor(ep * 0.6) + (G.S.biz.factory || 1) - 1); return P10(e) * BigInt(Math.max(1, G.S.world.magicPower || 1)); }
  scaled(m) { return mulFloat(this.unit(), m); }
  add(b, silent) { b = B(b); if (b <= 0n) return; if (G.S.buff?.k === 'gold') b *= 2n; this.money = this.money + b; const tot = B(this.S.earned || 0) + b; this.S.earned = tot.toString(); if (!silent) { G.ui.moneyPop?.('+' + fmt(b)); } G.ui.updateMoney?.(); Events.emit('money', this.money); }
  spend(b) {
    b = B(b); if (this.infinite) { Events.emit('spend', b); return true; }
    if (this.money < b) { G.ui.toast('پول کافی نیست! 💸 (با جادوی «چاپ پول» یا کسب‌وکارها پول دربیار)'); Audio.sfx('error'); return false; }
    this.money = this.money - b; G.ui.updateMoney?.(); G.ui.moneyPop?.('-' + fmt(b), true); Events.emit('spend', b); return true;
  }
  level(type) { return G.S.biz[type] || 1; }
  income(type) { const bz = BIZ[type]; if (bz.flag && !G.S.flags[bz.flag]) return 0n; const lvl = this.level(type) + (type === 'factory' ? (G.S.biz.miniFactories || 0) * 0.5 : 0); return mulFloat(this.unit(), bz.rate * lvl * Math.pow(1.6, lvl - 1)); }
  upgradeCost(type) { const l = this.level(type); return mulFloat(this.unit(), 20 * Math.pow(3, l)); }
  visit(type) {
    const t = { restaurant: 'restaurant', hotel: 'hotel', party: 'restaurant', shop: 'factory', icecream: 'restaurant' }[type] || 'restaurant';
    const st = G.S.stats; st.customers = (st.customers || 0) + 1;
    if (BIZ[t].flag && !G.S.flags[BIZ[t].flag]) return;
    this.add(mulFloat(this.unit(), 0.05 * this.level(t)), true); Events.emit('customer', type);
  }
  /** called every frame */
  update(dt) {
    this.acc += dt;
    if (this.acc >= 1) {
      this.acc -= 1; let sum = 0n; for (const k in BIZ) sum += this.income(k);
      if (sum > 0n) this.add(sum, true);
    }
    // party calendar
    const P = G.S.party, day = G.S.world.day;
    if (P && P.active && day !== this.lastDay) {
      P.day = day - P.start + 1;
      if (P.day > P.days) { P.active = false; G.S.world.partyMode = false; G.ui.toast(`🎉 جشن جهانی ${fa(P.days)} روزه تموم شد! مردم خسته ولی خوشحالن.`); Events.emit('partyEnd'); G.S.world.cleanCity = false; }
      else if (this.lastDay >= 0) { G.ui.toast(`🥳 روز ${fa(P.day)} از جشن جهانی (${fa(P.days)} روز)`); Events.emit('partyDay', P.day); }
    }
    this.lastDay = day;
    if (G.S.buff && G.S.buff.t > 0) { G.S.buff.t -= dt; if (G.S.buff.t <= 0) { if (G.S.buff.k === 'speed') G.S.world.speedBoost = 1; G.S.buff = null; } }
  }
  startParty(days = 35) {
    G.S.party = { active: true, start: G.S.world.day, days, day: 1 }; G.S.world.partyMode = true;
    G.ui.toast(`🥳 جشن جهانی ${fa(days)} روزه شروع شد! همه به ساختمان جشن جهانی دعوتن!`); Audio.sfx('cheer'); Events.emit('partyStart', days);
    if (G.dim.id === 'earth') G.magic.fireworks(G.player.pos.clone(), 10);
  }
  // ---------------- UI
  panel(type) {
    const bz = BIZ[type]; if (!bz) return;
    const built = !bz.flag || G.S.flags[bz.flag];
    const l = this.level(type), inc = this.income(type), cost = this.upgradeCost(type);
    let html = `<div class="statgrid"><div>سطح<b>${fa(l)}</b></div><div>درآمد در ثانیه<b>${fmt(inc)}</b></div><div>مشتری‌ها تا حالا<b>${faInt(G.S.stats.customers || 0)}</b></div><div>کل درآمد<b>${fmt(this.S.earned || 0)}</b></div></div>`;
    if (!built) html += '<p>هنوز ساخته نشده! با جادو بسازش.</p>';
    html += `<div class="row"><button data-up="1">ارتقا (${fmt(cost)} سکه) 📈</button><button data-up="10">ارتقای ۱۰ سطح با جادو ✨</button></div>`;
    if (type === 'restaurant') html += `<div class="row"><button data-food="restaurant">منوی غذا 🍢</button><button data-hire="chef">استخدام سرآشپز جادویی (+۱ سطح)</button><button data-ev="festival">جشنواره غذای ایرانی 🎉</button></div>`;
    if (type === 'hotel') html += `<div class="row"><button data-room="1">اتاق VIP و خواب تا صبح 🛏️</button><button data-ev="guests">پذیرش ۱ میلیارد مهمان فضایی 👽</button><button data-ev="pool">مهمانی کنار استخر 🏊</button></div><p>رئیس هتل: ${G.S.flags.hotelBoss ? 'آقای مدیر جهانی (حاضر در لابی)' : 'هنوز نیومده...'}</p>`;
    if (type === 'factory') html += `<div class="row"><button data-ev="print">چاپ فوری یک کوادریلیون 🖨️</button><button data-ev="export">صادرات پول به مریخ 🚀</button></div><p>کارخانه‌های کوچک ساخته‌شده با جادو: ${fa(G.S.biz.miniFactories || 0)}</p>`;
    const p = G.ui.panel(bz.icon + ' ' + bz.name, html);
    p.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.up === '1') { if (this.spend(cost)) { G.S.biz[type] = l + 1; Audio.sfx('levelup'); Events.emit('upgrade', type); this.panel(type); } }
      if (b.dataset.up === '10') { if (!G.magic.cast('investAll', true, { quiet: true })) return; G.S.biz[type] = (G.S.biz[type] || 1) + 9; this.panel(type); }
      if (b.dataset.food) this.foodMenu(b.dataset.food);
      if (b.dataset.hire) { if (this.spend(cost)) { G.S.biz.restaurant = l + 1; G.ui.toast('سرآشپز جادویی استخدام شد! 👨‍🍳 «من با یک قاشق کل دنیا رو سیر می‌کنم!»'); this.panel(type); } }
      if (b.dataset.room) { G.ui.closeAll(); G.ui.fade(() => { G.S.world.time = 8; G.S.world.day++; G.ui.toast('توی سوئیت VIP هتل خوابیدی 😴 صبح بخیر!'); Events.emit('sleep'); }); }
      if (b.dataset.ev === 'festival') { G.ui.closeAll(); G.magic.cast('feast', true); this.add(this.scaled(30)); Events.emit('festival'); }
      if (b.dataset.ev === 'guests') { G.S.stats.hotelGuests = (B(G.S.stats.hotelGuests || 0) + P10(9)).toString(); this.add(this.scaled(80)); G.ui.toast('۱ میلیارد مهمان فضایی پذیرش شدن! 👽🏨'); Events.emit('hotelGuests'); }
      if (b.dataset.ev === 'pool') { G.ui.closeAll(); G.magic.cast('danceAll', true); G.magic.cast('confetti', true, { quiet: true }); }
      if (b.dataset.ev === 'print') { this.add(P10(15)); Audio.sfx('cash'); Events.emit('print'); }
      if (b.dataset.ev === 'export') { this.add(this.scaled(60)); G.ui.toast('پول‌ها با موشک به مریخ رفتن و مریخی‌ها کلی سکه پس فرستادن! 🚀'); }
    };
  }
  foodMenu(kind) {
    const L = FOODS[kind] || FOODS.restaurant; const title = { restaurant: 'منوی رستوران 🍽️', party: 'غذای جشن 🎉', icecream: 'بستنی‌فروشی 🍨', gold: 'غذای طلاکوب VIP ✨' }[kind];
    const html = '<div class="cards">' + L.map(([n, ic, pr], i) => `<div class="card"><div class="cardT">${ic} ${esc(n)}</div><b>${fmt(this.scaled(pr * 0.1))} سکه</b><div class="row"><button data-i="${i}">سفارش و خوردن</button><button data-i="${i}" data-all="1">سفارش برای همه</button></div></div>`).join('') + '</div>';
    const p = G.ui.panel(title, html, { wide: true });
    p.onclick = e => {
      const b = e.target.closest('button'); if (!b) return; const [n, ic, pr] = L[+b.dataset.i]; const all = !!b.dataset.all; const cost = this.scaled(pr * 0.1 * (all ? 50 : 1));
      if (!this.spend(cost)) return; G.ui.closeAll();
      const P = G.player, at = P.pos.clone().add(P.forward().multiplyScalar(1.5 * P.scale)).setY(P.pos.y + 1.3 * P.scale);
      G.particles.cubesBurst(at, 12, { colors: [0xffcc80, 0x8d6e63, 0xffeb3b, 0x43a047], size: [0.2, 0.1, 0.2], scale: P.scale, speed: 2 }); G.particles.floatText(at.clone().setY(at.y + 1), ic + ' ' + n, '#ffe082');
      Audio.sfx('eat'); P.castAnim(0.6); G.S.stats.food = (G.S.stats.food || 0) + 1;
      if (all) { G.crowd.npcs.forEach(q => { if (q.active) { q.state = 'cheer'; q.t = 3; } }); G.ui.toast('برای همه ' + n + ' سفارش دادی! همه خوشحالن 🥳'); }
      else G.ui.toast(pick([`${n} خوردی! خیلی خوشمزه بود 😋`, `به‌به! ${n} عالی بود!`, `${n}؟ بهترین غذای دنیا!`]));
      if (kind === 'gold') { G.S.buff = { k: 'gold', t: 60 }; G.ui.toast('✨ غذای طلاکوب: درآمد جادویی تا ۶۰ ثانیه دو برابر!'); }
      if (n.includes('کباب')) { G.S.buff = { k: 'speed', t: 30 }; G.S.world.speedBoost = Math.max(G.S.world.speedBoost || 1, 1.6); }
      Events.emit('buyFood', { kind, name: n }); Events.emit('eat', n);
    };
  }
  buyFruit(kind) {
    const f = FRUITS[kind]; if (!f) return; if (!this.spend(this.scaled(f[2]))) return;
    const P = G.player, at = P.pos.clone().setY(P.pos.y + 1.4 * P.scale);
    G.particles.cubesBurst(at, 10, { colors: [f[3], 0xffffff, 0xff5252], size: [0.25, 0.25, 0.25], scale: P.scale, speed: 2 }); Audio.sfx('eat');
    G.ui.toast(`${f[1]} ${f[0]} خریدی! میوه‌فروش: «${pick(['شیرینه مثل عسل!', 'تازه از باغ بهشت!', 'نوش جان قابلمه جان!'])}»`); Events.emit('buyFruit', kind);
  }
  bank() {
    const st = G.S.stats;
    const html = `<div class="statgrid"><div>موجودی<b>${fmt(this.money, this.infinite)}</b></div><div>کل درآمد<b>${fmt(this.S.earned || 0)}</b></div><div>واحد درآمد فعلی<b>${fmt(this.unit())}</b></div><div>ماشین‌های ظاهرشده<b>${fmt(st.carsSpawned || 0)}</b></div></div>
      <div class="row"><input id="bkAmt" placeholder="مبلغ (مثلاً ۵ تریلیون یا 1e40)" style="flex:1"><button data-a="give">هدیه به مردم 🎁</button><button data-a="invest">سرمایه‌گذاری 📈</button></div>
      <p><small>واحدها: هزار، میلیون، میلیارد، تریلیون، کوادریلیون، کوینتیلیون، سکستیلیون… قابلمه‌لیون، جادولیون، هفت‌آسمان‌لیون، کهکشان‌لیون، بی‌منطق‌لیون، نوراسیون، هندوانه‌لیون، گوگول… و ∞</small></p>
      <div class="row"><button data-a="inf">${this.infinite ? 'خاموش‌کردن' : 'روشن‌کردن'} پول نامحدود ♾️</button></div>`;
    const p = G.ui.panel('بانک جادویی قابلمه 🏦', html);
    p.onclick = e => {
      const b = e.target.closest('button'); if (!b) return; const v = parseBig(p.querySelector('#bkAmt').value || '0');
      if (b.dataset.a === 'inf') { this.setInfinite(!this.infinite); this.bank(); return; }
      if (v <= 0n) { G.ui.toast('اول مبلغ رو بنویس'); return; }
      if (b.dataset.a === 'give' && this.spend(v)) { G.magic.cast('makeRich', true, { quiet: true }); G.ui.toast('🎁 ' + fmt(v) + ' سکه بین مردم پخش شد!'); Events.emit('donate', v); this.bank(); }
      if (b.dataset.a === 'invest' && this.spend(v)) { G.magic.later(10, () => { this.add(v * 3n); G.ui.toast('📈 سرمایه‌گذاری‌ات سه برابر شد: ' + fmt(v * 3n)); }); G.ui.toast('سرمایه‌گذاری شد؛ ۱۰ ثانیه دیگه سود می‌ده...'); this.bank(); }
    };
  }
}
