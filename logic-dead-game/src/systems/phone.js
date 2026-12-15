// In-game phone: «جادوگرام» feed, bank, garage, dealer, contacts, photo mode, stats
import { G } from '../core/ctx.js';
import { Events } from '../core/events.js';
import { Audio } from '../core/audio.js';
import { Engine } from '../core/engine.js';
import { fmt, B } from '../core/bignum.js';
import { fa, faInt, esc, pick, rand } from '../core/util.js';

const CONTACTS = [
  ['nora', 'نورا 🌀', ['الو؟ این تلفن از دیروز زنگ خورده بود؟', 'من الان توی فردای پریروزم، بعداً بهم زنگ بزن!', 'گوشیم برعکس کار می‌کنه، اول جواب می‌دم بعد زنگ می‌خوره!'], 'noraArrived'],
  ['hotelBoss', 'رئیس هتل جهانی 🎩', ['قابلمه جان، ۹۰۰۰ اتاق جدید رزرو شد! همه‌شون فضایی!', 'مهمونای مریخی می‌خوان استخر داشته باشه که آبش آبمیوه باشه!', 'بودجه هتل؟ چند کوینتیلیون کافیه.'], 'hotelBoss'],
  ['landlord', 'صاحبخانه پیر 👴', ['اجاره این ماه چی شد؟ آهان، تو کل شهر رو خریدی؟ پس هیچی!', 'پسرم، پشت‌بوم چکه می‌کنه... آهان، با جادو درستش کردی؟ آفرین!'], null],
  ['fruit', 'هندوانه‌فروش 🍉', ['هندوانه‌های امروز شیرین‌تر از عسل! بیا ببر!', 'طالبی دارم اندازه یخچال! توت‌فرنگی دارم اندازه توپ!'], null],
  ['zorg', 'زورگ فضایی 👽', ['بیب بوپ! سیاره ما هم قابلمه می‌خواد!', 'سفینه‌مون پنچر شد، می‌شه یه جادو بفرستی؟'], 'aliensArrived'],
  ['elderPot', 'قابلمه بزرگ (استاد) 🍲', ['جادو یعنی مسئولیت... و البته کلی ماشین!', 'یادت باشه: قدرتت هیچ‌وقت از بین نمی‌ره، مگه اینکه خودت بخوای.'], null],
];

export class Phone {
  constructor() { this.tab = 'feed'; }
  get feed() { return G.S.feed ||= []; }
  post(p) {
    const f = this.feed; f.unshift({ ...p, likes: String(p.likes ?? 0), t: G.S.world.day + ':' + Math.floor(G.S.world.time) }); if (f.length > 40) f.length = 40;
    G.S.stats.feedCount = (G.S.stats.feedCount || 0) + 1; G.ui.phoneBadge?.(true); Events.emit('post', p);
  }
  open(tab) {
    this.tab = tab || this.tab; G.ui.phoneBadge?.(false); const theme = G.S.player.phoneTheme === 'car' ? ' car' : '';
    const tabs = [['feed', '📲 جادوگرام'], ['bank', '🏦 بانک'], ['cars', '🚗 ماشین‌ها'], ['contacts', '📞 تماس'], ['camera', '📸 دوربین'], ['stats', '📊 آمار']];
    let body = '';
    if (this.tab === 'feed') body = `<div class="row"><button data-a="video">🎥 پست ویدیو از جادوی من</button></div>` + (this.feed.length ? this.feed.map(p => `<div class="post"><b>${esc(p.author)}</b> <small>${esc(p.handle || '')}</small><p>${esc(p.text)}</p><small>❤️ ${fmt(p.likes)} لایک</small></div>`).join('') : '<p>هنوز پستی نیست. یه جادو کن تا مردم ازش فیلم بگیرن! 📱</p>');
    if (this.tab === 'bank') body = `<p>موجودی: <b>${fmt(G.econ.money, G.econ.infinite)}</b> سکه</p><div class="row"><button data-a="bank">باز کردن بانک</button></div>`;
    if (this.tab === 'cars') body = `<div class="row"><button data-a="dealer">🛒 نمایشگاه آنلاین (۵۲ مدل)</button><button data-a="garage">🅿️ گاراژ من</button><button data-a="carmagic">✨ احضار ماشین</button></div>`;
    if (this.tab === 'contacts') body = CONTACTS.filter(c => !c[3] || G.S.flags[c[3]]).map(c => `<div class="post"><b>${c[1]}</b><div class="row"><button data-call="${c[0]}">📞 تماس</button></div></div>`).join('');
    if (this.tab === 'camera') body = `<p>عکس از صحنه بازی بگیر و ذخیره کن (منوها مخفی می‌شن).</p><div class="row"><button data-a="photo">📸 گرفتن عکس</button><button data-a="selfie">🤳 سلفی (دوربین جلو)</button></div>`;
    if (this.tab === 'stats') { const s = G.S.stats; const rows = [['جمعیت دنیا', fmt(s.population || 0)], ['جادوگرهای مردمی', fmt(s.wizards || 0)], ['ماشین‌های احضارشده', fmt(s.carsSpawned || 0)], ['ماشین‌های خریده‌شده', faInt(s.carsBought || 0)], ['جادوهای اجراشده', faInt(s.spells || 0)], ['جادوهای امتحان‌شده', fa(Object.keys(G.S.magic.used || {}).length) + ' از ' + fa(G.magic.count)], ['سازه‌های ساخته‌شده', faInt(s.built || 0)], ['درخواست‌های انجام‌شده', faInt(s.requests || 0)], ['کیلومتر رانندگی', fa((s.driven || 0) / 1000 | 0)], ['نبردهای رپ', faInt(s.rapBattles || 0) + ' (برد: ' + faInt(s.rapWins || 0) + ')'], ['امتحان‌ها', faInt(s.exams || 0)], ['قسمت‌های داستان', fa(G.S.story.ep) + ' از ' + fa(G.story.total)], ['روز بازی', fa(G.S.world.day)], ['بلوک‌های دنیای پیکسلی', faInt(s.blocks || 0)]]; body = `<div class="statgrid">${rows.map(r => `<div>${r[0]}<b>${r[1]}</b></div>`).join('')}</div>`; }
    const html = `<div class="phone${theme}"><div class="ptabs">${tabs.map(t => `<button data-tab="${t[0]}" class="${this.tab === t[0] ? 'on' : ''}">${t[1]}</button>`).join('')}</div><div class="pbody">${body}</div></div>`;
    const p = G.ui.panel(theme ? '📱🚗 ماشین‌گوشی قابلمه' : '📱 گوشی قابلمه', html);
    p.onclick = e => {
      const b = e.target.closest('button'); if (!b) return; Audio.sfx('click');
      if (b.dataset.tab) return this.open(b.dataset.tab);
      const a = b.dataset.a;
      if (a === 'bank') G.econ.bank(); if (a === 'dealer') G.vehicles.dealer(); if (a === 'garage') G.vehicles.garage(); if (a === 'carmagic') { G.ui.closeAll(); G.magic.cast('car'); }
      if (a === 'video') { const likes = B(Math.floor(rand(1e3, 1e6))) * B(1 + (G.S.stats.spells || 0)); this.post({ author: 'قابلمه 🍲', handle: '@ghablameh_official', text: pick(['ببینید چیکار کردم! ✨ #جادو', 'امروز یه شهر ساختم، فردا یه سیاره! 🌍', 'کی گفته قابلمه نمی‌تونه رپ بخونه؟ 🎤', 'فقط یه روز معمولی تو زندگی یه قابلمه جادویی 😎']), likes }); G.econ.add(G.econ.scaled(3)); G.ui.toast('ویدیوت وایرال شد! ❤️ ' + fmt(likes)); Events.emit('postVideo'); this.open('feed'); }
      if (a === 'photo' || a === 'selfie') this.photo(a === 'selfie');
      if (b.dataset.call) { const c = CONTACTS.find(c => c[0] === b.dataset.call); Audio.sfx('beep'); setTimeout(() => G.ui.dialog({ name: '📞 ' + c[1], text: pick(c[2]) }), 600); Events.emit('call', c[0]); }
    };
  }
  photo(selfie) {
    G.ui.closeAll(); const prev = G.cam.mode; if (selfie) G.cam.selfie = 1.5;
    document.body.classList.add('photo');
    setTimeout(() => {
      try { G.cam.update(0); Engine.render(); const url = G.renderer.domElement.toDataURL('image/png'); const a = document.createElement('a'); a.href = url; a.download = 'ghablameh-' + Date.now() + '.png'; document.body.appendChild(a); a.click(); a.remove(); G.ui.toast('📸 عکس ذخیره شد!'); Audio.sfx('pop'); G.S.stats.photos = (G.S.stats.photos || 0) + 1; Events.emit('photo'); }
      catch (e) { G.ui.toast('ذخیره عکس در این مرورگر ممکن نشد'); }
      document.body.classList.remove('photo'); G.cam.selfie = 0;
    }, 120);
  }
}
