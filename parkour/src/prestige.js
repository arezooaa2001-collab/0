// پیشرفت بلندمدت: تولد دوباره (Prestige)، جایزهٔ نقطه‌های عطف هر حالت، «کد ذخیره» و ذخیره در Claude
import { packData, unpackData, copyText, shareText } from './codes.js';
import { MODES, MAX_LEVEL } from './config.js';
import { fa, faNum, clamp, escapeHtml } from './util.js';

// رنگ ویژهٔ نام برای هر بار تولد دوباره
export const PRESTIGE_COLORS = ['#ff7a3d', '#ffd23d', '#3de1ff', '#b388ff', '#ff3dd9', '#7dff6a', '#ffffff'];
const MILESTONES = [
  { at: 100, coins: 600 }, { at: 250, coins: 1500 }, { at: 500, coins: 3000 }, { at: 750, coins: 5000 },
  { at: 1000, coins: 12000, cosmetic: 'aura_halo', final: true },
];
const CSS = `
.pr-big{font-size:42px;text-align:center;margin:4px 0}
.pr-card{padding:12px;border-radius:14px;background:rgba(255,255,255,.06);margin:8px 0;line-height:1.9;font-size:13.5px}
.pr-bar{height:10px;border-radius:8px;background:rgba(255,255,255,.12);overflow:hidden;margin:6px 0}
.pr-bar i{display:block;height:100%;background:linear-gradient(90deg,#ffd23d,#ff3d8b)}
.pr-modes{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px}
.pr-ta{width:100%;min-height:90px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.16);color:#fff;border-radius:12px;padding:8px;font-size:12px;direction:ltr}
`;

export function install(game) {
  game.prestige = new Prestige(game);
}

class Prestige {
  constructor(g) {
    this.g = g;
    const st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
    this.body = g.ui.addScreen('prestige', '🌟 پیشرفت و تولد دوباره', { coins: true });
    this.btn = g.ui.menuButton('btnPrestige', '🌟 پیشرفت', () => { g.ui.show('prestige'); this.build(); });
    // نام نمایشی با نشان ستاره (در نتایج، چت و جدول امتیاز)
    g.displayName = () => this.displayName();
    g.displayColor = () => PRESTIGE_COLORS[Math.min(PRESTIGE_COLORS.length - 1, this.count())];
    g.on('finish', (ctx) => this.onFinish(ctx));
    g.on('menu', () => this.refreshBadge());
    this.refreshBadge();
  }
  count() {
    return this.g.save.data.prestige | 0;
  }
  need() {
    return Math.min(MAX_LEVEL, 100 + 100 * this.count());
  }
  eligible() {
    return this.g.save.modeMaxLevel('forward') >= this.need();
  }
  mult() {
    return 1 + 0.2 * this.count();
  }
  displayName() {
    const n = (this.g.save.s.playerName || 'تو').slice(0, 18);
    const p = this.count();
    return p ? `${p > 3 ? `⭐${fa(p)}` : '⭐'.repeat(p)} ${n}` : n;
  }
  refreshBadge() {
    const b = this.btn;
    if (!b) return;
    b.classList.toggle('primary', this.eligible());
  }

  // ---------- نقطه‌های عطف هر حالت ----------
  onFinish(ctx) {
    const g = this.g, d = g.save.data;
    if (ctx.lose || ctx.noProgress || ctx.kind !== 'normal') return;
    const mm = d.modeMax || {};
    const got = (d.modeRewards = d.modeRewards || {});
    const list = (got[ctx.mode] = got[ctx.mode] || []);
    const reached = Math.max(ctx.level, (mm[ctx.mode] || 1) - 1);
    for (const m of MILESTONES) {
      if (reached < m.at || list.includes(m.at)) continue;
      list.push(m.at);
      g.save.addCoins(m.coins);
      const mode = (MODES.find((x) => x.id === ctx.mode) || {}).name || '';
      let txt = `🏆 ${m.final ? `حالت «${mode}» را تمام کردی!` : `${fa(m.at)} مرحلهٔ «${mode}»`} +${faNum(m.coins)} سکه`;
      if (m.cosmetic) {
        const own = (d.owned.cosmetics = d.owned.cosmetics || []);
        if (!own.includes(m.cosmetic)) { own.push(m.cosmetic); txt += ' + هالهٔ طلایی'; }
      }
      ctx.lines.push(txt);
      g.after(2, () => g.ui.toast(txt, 'gold'));
    }
    g.save.save();
    this.refreshBadge();
  }

  // ---------- تولد دوباره ----------
  async rebirth() {
    const g = this.g, d = g.save.data;
    if (!this.eligible()) return;
    const ok = await g.ui.confirm('🌟 تولد دوباره', `مرحله‌ها از اول شروع می‌شوند، اما سکه‌ها، ارتقاها، لباس‌ها و مدال‌ها می‌مانند. ضریب سکهٔ دائمی تو ×${fa(Math.round((this.mult() + 0.2) * 10) / 10)} می‌شود و یک ستاره کنار اسمت می‌آید.`);
    if (!ok) return;
    d.prestige = this.count() + 1;
    d.maxLevel = 1;
    d.level = 1;
    d.modeMax = { forward: 1, down: 1, up: 1 };
    d.settings.mode = 'forward';
    d.stats2 = d.stats2 || {};
    d.stats2.prestigeAt = Date.now();
    g.save.stat('prestige', d.prestige, true);
    g.save.save();
    g.ui.toast(`🌟 تولد دوباره! حالا ضریب سکه‌ات ×${fa(Math.round(this.mult() * 10) / 10)} است.`, 'gold');
    g.audio.levelUp && g.audio.levelUp();
    g.onModeChanged && g.onModeChanged();
    g.ui.show('menu');
  }
  build() {
    const g = this.g, d = g.save.data, body = this.body;
    g.ui.refreshCoins();
    body.innerHTML = '';
    const p = this.count(), need = this.need(), max = g.save.modeMaxLevel('forward');
    body.appendChild(Object.assign(document.createElement('div'), { className: 'pr-big', innerHTML: p ? `${'⭐'.repeat(Math.min(p, 5))}${p > 5 ? fa(p) : ''}` : '🌱' }));
    const card = document.createElement('div');
    card.className = 'pr-card';
    card.innerHTML = `<b>تولد دوباره: ${fa(p)} بار</b> · ضریب سکهٔ دائمی <b>×${fa(Math.round(this.mult() * 10) / 10)}</b><br>
      نام تو با نشان: <b style="color:${g.displayColor()}">${escapeHtml(this.displayName())}</b><br>
      ${p >= 10 ? 'به بالاترین سطح رسیده‌ای!' : `برای تولد دوبارهٔ بعدی به مرحلهٔ <b>${fa(need)}</b> «رو به جلو» برس (الان ${fa(max)}).`}
      <div class="pr-bar"><i style="width:${Math.round(clamp(max / need, 0, 1) * 100)}%"></i></div>`;
    body.appendChild(card);
    const b = document.createElement('button');
    b.className = `btn${this.eligible() ? ' primary' : ''}`;
    b.textContent = this.eligible() ? '🌟 تولد دوباره' : `🔒 مرحلهٔ ${fa(need)} لازم است`;
    b.disabled = !this.eligible() || p >= 10;
    b.onclick = () => { g.ui.click(); this.rebirth(); };
    body.appendChild(b);
    // پیشرفت جداگانهٔ هر حالت
    const h = document.createElement('h3');
    h.textContent = 'پیشرفت هر حالت';
    h.style.margin = '14px 0 6px';
    body.appendChild(h);
    const grid = document.createElement('div');
    grid.className = 'pr-modes';
    const got = d.modeRewards || {};
    for (const m of MODES) {
      const mx = (d.modeMax || {})[m.id] || 1;
      const next = MILESTONES.find((x) => !(got[m.id] || []).includes(x.at));
      const c = document.createElement('div');
      c.className = 'pr-card';
      c.innerHTML = `<b>${escapeHtml(m.name)}</b><br>بالاترین مرحله: ${fa(mx)}<div class="pr-bar"><i style="width:${Math.round((mx / MAX_LEVEL) * 100)}%"></i></div>${next ? `جایزهٔ بعدی در مرحلهٔ ${fa(next.at)}: ${faNum(next.coins)} سکه${next.cosmetic ? ' + هالهٔ طلایی' : ''}` : '✅ همهٔ جایزه‌ها گرفته شد'}`;
      grid.appendChild(c);
    }
    body.appendChild(grid);
  }

  // ---------- کد ذخیره و ذخیره در Claude ----------
  saveSnapshot() {
    const d = this.g.save.data;
    // روح‌ها و جدول‌ها بزرگ‌اند و برای انتقال پیشرفت لازم نیستند
    return { ...d, settings: { ...d.settings, apiKey: '' }, ghosts: {}, local: {}, errors: [] };
  }
  async exportCode() {
    return packData('OUJS', this.saveSnapshot());
  }
  async importCode(str) {
    const g = this.g;
    const s = String(str || '').trim();
    if (s.startsWith('OUJ1:')) return g.save.importCode(s);
    const obj = await unpackData('OUJS', s);
    if (!obj || typeof obj !== 'object' || !obj.settings) return false;
    // ادغام امن از راه کد قدیمی ذخیره (پشتیبان خودکار و حفظ کلید API)
    return g.save.importCode('OUJ1:' + btoa(unescape(encodeURIComponent(JSON.stringify(obj)))));
  }
  async cloud() {
    try {
      if (!window.claude || !window.claude.use) return null;
      const t = (ms) => new Promise((r) => setTimeout(() => r(null), ms));
      const [db, user] = await Promise.all([Promise.race([window.claude.use('db'), t(10000)]), Promise.race([window.claude.use('user'), t(10000)])]);
      if (!db || !user) return null;
      const id = await Promise.race([user.id(), t(5000)]);
      return id ? db.doc(`data/users/${id}/save`) : null;
    } catch (e) { return null; }
  }
  buildSaveTab(body, h) {
    const g = this.g;
    body.appendChild(h('p', { class: 'note' }, 'با «کد ذخیره» پیشرفتت را بین گوشی، مرورگر و نسخهٔ Claude جابه‌جا کن. کد را جایی امن نگه دار؛ هر کس آن را داشته باشد پیشرفت تو را دارد. کلید API هیچ‌وقت داخل کد نیست.'));
    const row = h('div', { class: 'res-buttons' });
    const ex = h('button', { class: 'btn primary small' }, '📤 ساختن کد ذخیره');
    const ta = h('textarea', { class: 'pr-ta', placeholder: 'OUJS…', spellcheck: 'false' });
    ex.onclick = async () => {
      g.ui.click();
      ta.value = await this.exportCode();
      const ok = await copyText(ta.value);
      g.ui.toast(ok ? '📋 کد ذخیره کپی شد' : 'کد ساخته شد؛ از کادر کپی کن.');
    };
    const sh = h('button', { class: 'btn small' }, '📨 اشتراک');
    sh.onclick = async () => { g.ui.click(); if (!ta.value) ta.value = await this.exportCode(); shareText(ta.value); };
    const im = h('button', { class: 'btn small' }, '📥 وارد کردن کد');
    im.onclick = async () => {
      g.ui.click();
      if (!ta.value.trim()) return g.ui.toast('اول کد ذخیره را در کادر بچسبان.');
      if (!(await g.ui.confirm('وارد کردن کد ذخیره', 'پیشرفت فعلی با پیشرفت داخل کد عوض می‌شود (یک نسخهٔ پشتیبان خودکار نگه داشته می‌شود). ادامه می‌دهی؟'))) return;
      if (await this.importCode(ta.value)) { g.ui.toast('✅ پیشرفت بازیابی شد؛ بازی دوباره بارگذاری می‌شود.', 'good'); setTimeout(() => location.reload(), 1200); }
      else g.ui.toast('این کد درست نیست.');
    };
    row.append(ex, sh, im);
    body.appendChild(ta);
    body.appendChild(row);
    // ذخیره در Claude (فقط در نسخهٔ Claude)
    if (window.claude && window.claude.use) {
      const box = h('div', { class: 'pr-card' }, '☁️ در حال بررسی ذخیرهٔ ابری…');
      body.appendChild(box);
      this.cloud().then(async (ref) => {
        if (!ref) { box.textContent = '☁️ ذخیرهٔ ابری در این نسخه در دسترس نیست.'; return; }
        let at = null;
        try { const sn = await ref.get(); at = sn.exists && sn.data() ? sn.data().at : null; } catch (e) { /* ignore */ }
        box.innerHTML = `☁️ ذخیره در Claude — ${at ? `آخرین ذخیره: ${new Date(at).toLocaleString('fa-IR')}` : 'هنوز ذخیره نشده'}`;
        const r2 = h('div', { class: 'res-buttons' });
        const up = h('button', { class: 'btn small primary' }, '☁️ ذخیره');
        up.onclick = async () => {
          g.ui.click();
          try { await ref.set({ code: await this.exportCode(), at: Date.now(), v: 2 }); g.ui.toast('☁️ در Claude ذخیره شد', 'good'); this.g.ui.buildSettings(); }
          catch (e) { g.ui.toast('ذخیره نشد؛ بعداً دوباره امتحان کن.'); }
        };
        const down = h('button', { class: 'btn small' }, '☁️ بازیابی');
        down.disabled = !at;
        down.onclick = async () => {
          g.ui.click();
          if (!(await g.ui.confirm('بازیابی از Claude', 'پیشرفت این دستگاه با ذخیرهٔ ابری عوض می‌شود. ادامه می‌دهی؟'))) return;
          try {
            const sn = await ref.get();
            const code = sn.exists && sn.data() ? String(sn.data().code || '') : '';
            if (code && (await this.importCode(code))) { g.ui.toast('✅ بازیابی شد؛ بارگذاری دوباره…', 'good'); setTimeout(() => location.reload(), 1200); }
            else g.ui.toast('ذخیرهٔ ابری خراب یا خالی است.');
          } catch (e) { g.ui.toast('بازیابی نشد.'); }
        };
        r2.append(up, down);
        box.appendChild(r2);
      });
    }
  }
}
