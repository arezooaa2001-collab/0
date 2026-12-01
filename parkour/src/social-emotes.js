// چرخهٔ شکلک (دکمهٔ HUD، دکمهٔ چت، کلید T و عددها) + واکنش چهره و حرکت رقبا به شکلک‌ها و رویدادهای مسابقه
import { Vector3 } from 'three';
import { fillLine } from './social-logic.js';
import { EMOTES, EMOTE_ANSWER, EMOTE_LINES, PERSONA_KIND, REACT_EMOJI, FRIENDLY_FALL_EMOJI } from './social-data.js';
import { fa } from './util.js';

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const BUSY = new Set(['arc', 'fall', 'respawn', 'zip', 'wall', 'walkFinish', 'goFinish']);

export function setupEmotes(S) {
  const { game, save, ui, h } = S;
  const enabled = () => save.lab('emotes');
  const v = new Vector3();
  let lastEmoteT = -99, lastReactT = -99;
  const reactT = {};
  const pending = []; // ژست‌هایی که باید وقتی ربات ایستاد اجرا شوند (مثل هورای بعد از خط پایان)

  // ---------- حباب شکلک ----------
  // رقبا: همان حباب برچسب نام (ui.bubble) با ایموجی بزرگ‌تر؛ متن چت بعدی خودش جایش را می‌گیرد
  function bubbleBot(id, emoji) {
    const t = ui.tags && ui.tags.get(id);
    if (!t || (!t.bub.hidden && !t.bub.firstElementChild && t.until - performance.now() > 1500)) return; // پیام چت در حال نمایش
    ui.bubble(id, emoji);
    t.bub.textContent = '';
    t.bub.appendChild(h('span', { class: 'social-emo' })).textContent = emoji;
    t.until = performance.now() + 2200;
  }
  // بازیکن: حباب خودمان بالای سر (مثل برچسب رقبا، فقط وقتی دیده می‌شود جابه‌جا می‌شود)
  const pbub = h('div', { class: 'social-pbub', 'aria-hidden': 'true' });
  pbub.hidden = true;
  document.getElementById('tags').appendChild(pbub);
  let pbubUntil = 0;
  function bubblePlayer(emoji) {
    pbub.textContent = emoji;
    pbub.hidden = false;
    pbubUntil = performance.now() + 2400;
  }
  game.on('frame', () => {
    if (!pbub.hidden) {
      if (performance.now() > pbubUntil) pbub.hidden = true;
      else {
        game.player.char.headWorld(v);
        v.y += 0.55;
        v.project(game.camera);
        const vis = v.z < 1 && v.z > -1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
        pbub.style.visibility = vis ? '' : 'hidden';
        if (vis) pbub.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
      }
    }
    if (pending.length) runPending();
  });
  game.on('levelLoaded', () => { pending.length = 0; pbub.hidden = true; });

  // ژست ربات: اگر ایستاده، ژست کامل؛ وقتی می‌دود فقط دست تکان دادن (تکان بالاتنه، حالت دویدن خراب نمی‌شود)
  const still = (b) => b.mode === 'idle' || b.mode === 'done' || (!BUSY.has(b.mode) && Math.hypot(b.vel.x, b.vel.z) < 0.3);
  function botGesture(b, anim, emoji) {
    if (!b || b.out || !b.char.root.visible) return;
    if (still(b)) b.char.emote(anim, 1.8);
    else if (!BUSY.has(b.mode)) b.char.wave();
    if (emoji) bubbleBot(b.persona.id, emoji);
  }
  function runPending() {
    const t = S.now();
    for (let i = pending.length - 1; i >= 0; i--) {
      const p = pending[i];
      if (t > p.until) pending.splice(i, 1);
      else if (still(p.b)) { p.b.char.emote(p.anim, 2.4); pending.splice(i, 1); }
    }
  }

  // ---------- شکلک بازیکن ----------
  function playerEmote(e) {
    const pl = game.player, t = S.now();
    const calm = pl.cele || game.state === 'results' || game.state === 'menu' || (pl.grounded && Math.hypot(pl.vel.x, pl.vel.z) < 0.5);
    if (calm) pl.char.emote(e.id, e.dur);
    bubblePlayer(e.emoji);
    save.stat('emotesUsed', 1);
    const ids = t - lastEmoteT > 2.5 ? reactToEmote(e) : [];
    lastEmoteT = t;
    S.emit('playerEmote', e, ids);
  }
  // ۱ تا ۲ رقیب نزدیک جواب می‌دهند (ژست + ایموجی) و گاهی یک جملهٔ کوتاه
  function reactToEmote(e) {
    const p = game.player.pos;
    const near = S.racers().filter((b) => b.char.root.visible).map((b) => ({ b, d: b.pos.distanceTo(p) })).sort((a, b) => a.d - b.d);
    let list = near.filter((x) => x.d < 35).slice(0, Math.random() < 0.5 ? 1 : 2);
    if (!list.length && near.length) list = [near[Math.floor(Math.random() * near.length)]];
    let talked = false;
    list.forEach(({ b }, i) => {
      const kind = PERSONA_KIND[b.persona.id] || 'friendly';
      const ans = EMOTES.find((x) => x.id === (EMOTE_ANSWER[e.id] || EMOTE_ANSWER.wave)[kind]) || e;
      game.after(0.6 + i * 0.7 + Math.random() * 0.6, () => botGesture(b, ans.id, ans.emoji));
      if (!talked && S.botChat() && Math.random() < 0.4) {
        talked = true;
        game.chat.botSay(b.persona, fillLine(pick(EMOTE_LINES[e.id][kind]), { player: S.playerName() }), 0.8);
      }
    });
    return list.map((x) => x.b.persona.id);
  }

  // ---------- واکنش به رویدادهای مسابقه (محدود و سبک) ----------
  const canReact = (b, cool = 14) => {
    const t = S.now();
    if (t - lastReactT < 3 || t - (reactT[b.persona.id] || -99) < cool) return false;
    lastReactT = t;
    reactT[b.persona.id] = t;
    return true;
  };
  S.on('playerPassed', (b) => {
    if (Math.random() < 0.5 && canReact(b)) botGesture(b, PERSONA_KIND[b.persona.id] === 'cocky' ? 'taunt' : 'cry', pick(REACT_EMOJI.overtaken));
  });
  S.on('botPassed', (b) => {
    if (PERSONA_KIND[b.persona.id] === 'cocky' && Math.random() < 0.4 && canReact(b, 20)) botGesture(b, 'taunt', '😏');
  });
  S.on('botFinished', (b, first) => {
    if (!first) return;
    bubbleBot(b.persona.id, pick(REACT_EMOJI.cheer));
    pending.push({ b, anim: 'cheer', until: S.now() + 8 });
  });
  game.on('fall', () => {
    const c = game.player.lastGround;
    if (!c || Math.random() > 0.6) return;
    let best = null, bd = 20;
    for (const b of S.racers()) {
      const d = Math.hypot(b.pos.x - c.cx, b.pos.y - c.cy, b.pos.z - c.cz);
      if (d < bd && b.char.root.visible) { bd = d; best = b; }
    }
    if (!best || !canReact(best, 10)) return;
    const friendly = PERSONA_KIND[best.persona.id] === 'friendly';
    game.after(0.3, () => botGesture(best, friendly ? 'cry' : 'laugh', pick(friendly ? FRIENDLY_FALL_EMOJI : REACT_EMOJI.laughFall)));
  });

  // ---------- چرخه ----------
  const wheel = h('div', { class: 'social-wheel', id: 'socialWheel', role: 'dialog', 'aria-label': 'چرخهٔ شکلک' });
  wheel.hidden = true;
  const ring = h('div', { class: 'social-wheel-ring' });
  // شکلک‌های خریده‌شده از «🎨 ظاهر» هم به چرخه اضافه می‌شوند
  const EXTRA_EMOJI = { dance1: '💃', dance2: '🕺', flex: '💪', spin: '🌀', sit: '🧘', bow: '🙇' };
  let wheelList = EMOTES;
  const buildRing = () => {
    const own = game.cosmetics && game.cosmetics.emotes ? game.cosmetics.emotes() : [];
    const extra = own.filter((it) => it.anim && !EMOTES.some((x) => x.id === it.anim)).map((it) => ({ id: it.anim, emoji: EXTRA_EMOJI[it.anim] || '✨', label: it.name, dur: it.duration || 2, custom: true }));
    wheelList = EMOTES.concat(extra).slice(0, 12);
    ring.innerHTML = '';
    const R = wheelList.length > 8 ? 112 : 92;
    wheelList.forEach((e, i) => {
      const a = (i / wheelList.length) * Math.PI * 2 - Math.PI / 2;
      const b = h('button', { type: 'button', class: 'social-wheel-item', 'data-emote': e.id, 'aria-label': e.label }, `${e.emoji}<small>${e.label}</small>${game.isTouch || i > 8 ? '' : `<kbd>${fa(i + 1)}</kbd>`}`);
      b.style.transform = `translate(${Math.cos(a) * R}px, ${Math.sin(a) * R}px)`;
      b.onclick = (ev) => { ev.stopPropagation(); choose(e); };
      ring.appendChild(b);
    });
    const close = h('button', { type: 'button', class: 'social-wheel-close', 'aria-label': 'بستن' }, 'بستن');
    close.onclick = (ev) => { ev.stopPropagation(); toggleWheel(false); };
    ring.appendChild(close);
  };
  buildRing();
  wheel.appendChild(ring);
  wheel.onclick = () => toggleWheel(false);
  document.getElementById('ui').appendChild(wheel);
  let autoClose = 0;
  function toggleWheel(force) {
    const open = force ?? wheel.hidden;
    if (open && !enabled()) return;
    if (open && wheel.hidden) buildRing();
    wheel.hidden = !open;
    clearTimeout(autoClose);
    // وسط مسابقه خودش بسته می‌شود تا جلوی بازی را نگیرد
    if (open && game.state === 'play') autoClose = setTimeout(() => toggleWheel(false), 6000);
  }
  function choose(e) {
    ui.click();
    toggleWheel(false);
    playerEmote(e);
  }

  // دکمهٔ HUD (کنار چت؛ روی گوشی عمودی بالای دکمه‌های لمسی) و دکمهٔ داخل چت
  const hudBtn = h('button', { type: 'button', class: 'icon-btn social-emo-btn', id: 'socialEmote', 'aria-label': 'شکلک', title: 'شکلک (T)' }, '😀');
  hudBtn.onclick = (ev) => { ev.currentTarget.blur(); toggleWheel(); };
  document.getElementById('btnChat').before(hudBtn);
  const chatBtn = h('button', { type: 'button', class: 'icon-btn', id: 'socialEmoteChat', 'aria-label': 'شکلک' }, '😀');
  chatBtn.onclick = () => toggleWheel(true);
  document.querySelector('#chatForm .send').before(chatBtn);
  const refresh = () => { hudBtn.hidden = chatBtn.hidden = !enabled(); };
  refresh();
  game.on('prepare', refresh);
  game.on('menu', () => { refresh(); toggleWheel(false); });

  // کلید T چرخه را باز می‌کند (وسط مسابقه و نتایج؛ در منو T همچنان چت است)، عددها انتخاب می‌کنند، Esc می‌بندد.
  // در فاز capture تا Input (که T را برای چت می‌خواند) آن را نبیند.
  addEventListener('keydown', (e) => {
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (!wheel.hidden) {
      const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
      if (m && wheelList[+m[1] - 1]) choose(wheelList[+m[1] - 1]);
      else if (e.code === 'Escape' || e.code === 'KeyT') toggleWheel(false);
      else return;
    } else if (e.code === 'KeyT' && enabled() && !e.repeat && /^(play|countdown|results)$/.test(game.state) && !ui.chatOpen) toggleWheel(true);
    else return;
    // Esc بستن چرخه را مصرف می‌کند (نه توقف بازی و نه قطع صدای گزارشگر)
    e.preventDefault();
    e.stopPropagation();
  }, true);

  S.botGesture = botGesture;
  S.toggleWheel = toggleWheel;
}
