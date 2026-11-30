// رقیب همیشگی: هر رقیب نتیجهٔ مسابقه‌های قبلی با بازیکن را یادش می‌ماند، امتیاز رفاقت/رقابت دارد و در چت به آن اشاره می‌کند
// save.data.rivals[personaId] = { races, playerWins, botWins, streak (+ بازیکن / − ربات), rel (−۱۰۰…+۱۰۰), lastResult, lastDate, lastGap }
import { BOT_PERSONAS } from './chat-data.js';
import { BOT_LOOKS } from './config.js';
import { fa, escapeHtml } from './util.js';
import { rivalRec, applyRace, addRel, relLabel, rivalLine, rivalInterest, rivalSummary } from './social-logic.js';
import { REL_DELTA, FRIENDLY_CATS, RIVAL_CATS } from './social-data.js';

const DAY = 86400000;
const FRIENDLY_EMOTES = new Set(['wave', 'clap', 'heart', 'cheer', 'salute']);

export function setupRivals(S) {
  const { game, save, ui, h } = S;
  const on = () => save.lab('rivals');
  const store = () => (save.data.rivals = save.data.rivals && typeof save.data.rivals === 'object' ? save.data.rivals : {});
  const chatT = {}; // آخرین تغییر امتیاز از چت برای هر ربات (جلوگیری از جمع کردن امتیاز با تکرار)

  // ---------- نتیجهٔ مسابقه ----------
  game.on('finish', (ctx) => {
    if (!on() || game.tutorial) return;
    const mem = store(), now = Date.now(), L = game.L;
    for (const b of S.racers()) {
      const botFirst = b.finished && b.finishTime < ctx.time;
      // رقیبی که هنوز نرسیده: همان تخمین زمان جدول نتایج
      const botTime = b.finished ? b.finishTime : ctx.time + (L.route.length - b.entry) * (0.9 + (1 - b.skill)) + 2;
      applyRace(rivalRec(mem, b.persona.id), !botFirst, botTime - ctx.time, now, REL_DELTA);
    }
    save.save();
  });

  // ---------- خوشامد شروع مسابقه با اشاره به گذشته ----------
  game.on('raceStart', () => {
    if (!on() || !S.botChat() || game.tutorial) return;
    const mem = store(), now = Date.now();
    const cands = S.racers()
      .map((b) => ({ p: b.persona, rec: mem[b.persona.id], score: rivalInterest(mem[b.persona.id], now) }))
      .filter((x) => x.score >= 0)
      .sort((a, b) => b.score - a.score);
    const n = cands.length > 1 && cands[1].score >= 2 && Math.random() < 0.5 ? 2 : 1;
    cands.slice(0, n).forEach((c, i) => {
      const line = rivalLine(rivalRec(mem, c.p.id), { player: S.playerName(), me: c.p.name }, now);
      if (line) game.chat.botSay(c.p, line, 1.2 + i * 2.6); // push() در chat.js فیلتر می‌کند
    });
  });

  // ---------- چت و شکلک بازیکن روی رفاقت/رقابت ----------
  const shift = (ids, d) => {
    const mem = store(), t = S.now();
    for (const id of ids) {
      if (t - (chatT[id] || -99) < 20) continue;
      chatT[id] = t;
      addRel(rivalRec(mem, id), d);
    }
    save.save();
  };
  game.on('chatSent', ({ cat, named }) => {
    if (!on() || !cat) return;
    const all = BOT_PERSONAS.map((p) => p.id), ids = named.length ? named : all;
    if (FRIENDLY_CATS.includes(cat)) shift(ids, named.length ? REL_DELTA.friendlyNamed : REL_DELTA.friendly);
    else if (RIVAL_CATS.includes(cat)) shift(ids, named.length ? REL_DELTA.tauntNamed : REL_DELTA.taunt);
    else if (cat === 'challenge') shift(ids, REL_DELTA.challenge);
  });
  S.on('playerEmote', (e, ids) => {
    if (!on() || !ids.length) return;
    if (FRIENDLY_EMOTES.has(e.id)) shift(ids, REL_DELTA.emoteFriendly);
    else if (e.id === 'taunt') shift(ids, REL_DELTA.emoteTaunt);
  });

  // حافظه برای پرامپت چت Claude
  game.chat.rivalNote = () => {
    if (!on()) return '';
    const mem = store(), now = Date.now(), name = S.playerName();
    return BOT_PERSONAS.map((p) => rivalSummary(mem[p.id], `${p.name} (id "${p.id}")`, name, now)).filter(Boolean).map((x) => `- ${x}`).join('\n');
  };

  // ---------- صفحهٔ رقبا ----------
  const body = ui.addScreen('rivals', '🤝 رقبا', { wide: true });
  ui.menuButton('btnRivals', '🤝 رقبا', () => { ui.show('rivals'); render(); });
  function when(ts) {
    const d = Math.floor((Date.now() - ts) / DAY);
    return d <= 0 ? 'امروز' : d === 1 ? 'دیروز' : `${fa(d)} روز پیش`;
  }
  function render() {
    const mem = store();
    body.innerHTML = '';
    body.appendChild(h('p', { class: 'note' }, on()
      ? 'هر رقیب نتیجهٔ مسابقه‌هایش با تو را یادش می‌ماند و در چت به آن اشاره می‌کند. پیام دوستانه رفاقت را بیشتر می‌کند؛ کری خواندن و بردهای پیاپی رقابت را داغ‌تر.'
      : 'حافظهٔ رقبا در «تنظیمات ← آزمایشگاه ← رقیب همیشگی» خاموش است.'));
    const grid = h('div', { class: 'social-grid' });
    BOT_PERSONAS.forEach((p, i) => {
      const r = mem[p.id] ? rivalRec(mem, p.id) : null;
      const [, label, icon] = relLabel(r ? r.rel : 0);
      const color = (BOT_LOOKS[i % BOT_LOOKS.length] || {}).shirt || '#fff';
      const card = h('div', { class: 'social-rv' });
      const streak = !r ? '' : r.streak >= 2 ? `🔥 ${fa(r.streak)} برد پیاپی تو` : r.streak <= -2 ? `😤 ${fa(-r.streak)} برد پیاپی ${escapeHtml(p.name)}` : '';
      card.innerHTML = `<div class="social-rv-head"><i style="background:${color}"></i><b>${escapeHtml(p.name)}</b><span class="pill">${icon} ${label}</span></div>
        <p>${escapeHtml(p.personality)}</p>
        <div class="social-rv-stats">${r && r.races
          ? `<span>مسابقه <b>${fa(r.races)}</b></span><span>برد تو <b>${fa(r.playerWins)}</b></span><span>برد ${escapeHtml(p.name)} <b>${fa(r.botWins)}</b></span><span>آخرین: <b>${r.lastResult === 'win' ? 'تو بردی' : `${escapeHtml(p.name)} برد`}</b> · ${when(r.lastDate)}</span>${streak ? `<span>${streak}</span>` : ''}`
          : '<span>هنوز با هم مسابقه نداده‌اید.</span>'}</div>
        <div class="social-meter" title="امتیاز رابطه: ${fa(r ? r.rel : 0)}"><span>🤝 رفیق</span><div class="social-meter-bar"><i style="right:${(100 - (r ? r.rel : 0)) / 2}%"></i></div><span>رقیب 😤</span></div>`;
      grid.appendChild(card);
    });
    body.appendChild(grid);
  }
  S.renderRivals = render;
}
