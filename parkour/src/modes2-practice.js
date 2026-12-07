// «🎯 حالت تمرین»: یک حرکت را جدا تمرین کن (مسیری که فقط همان سگمنت را تکرار می‌کند) یا هر مرحلهٔ بازشده را
// بی‌دغدغه برو.
// - بدون رقیب، زمان، سکه، تجربه، ستاره، رکورد، مأموریت و دستاورد: finishRace اصلی هیچ‌وقت صدا زده نمی‌شود
//   (پایان مسیر = یک «تکرار» و برگشت خودکار به شروع) و تا وقتی تمرین فعال است save.stat و save.addCoins کاری
//   نمی‌کنند. همهٔ جایگزینی‌ها روی همین نمونه‌ها انجام و در cleanup برگردانده می‌شوند.
// - افتادن: برگشت فوری (۰٫۱۸ ثانیه) به آخرین سکوی امنی که رویش ایستاده‌ای (پس هر سکو یک پرچم است).
// - راهنمای همان حرکت (راهنمای آموزش بازی با tutorial: true، و متن خود تمرین)، حرکت آهسته ۰٫۵×، «تکرار».
import { generateValidLevel } from './solver.js';
import { anchorWorld } from './level.js';
import { THEMES } from './config.js';
import { DRILLS, DRILL_DIFF, drillAvailable, drillGenOpts, practiceSafe } from './modes2-logic.js';
import { fa, formatTime, clamp } from './util.js';

const LABEL = '🎯 تمرین';
const newSalt = () => (Math.random() * 0x7fffffff) >>> 0;
const strSalt = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
function h(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
}
const labOf = (g) => ({ moves: g.save.lab('moves'), mechanics: g.save.lab('mechanics') });

// ---------- صفحهٔ انتخاب تمرین ----------
export class PracticePicker {
  constructor(g, modes) {
    this.g = g;
    this.modes = modes;
    this.diff = 'normal';
    this.lv = 0;
    this.last = null; // آخرین مسابقهٔ معمولی (برای «همان مسیر»)
    this.body = g.ui.addScreen('m2practice', '🎯 حالت تمرین', { wide: true, onClose: () => { g.ui.show('modes'); modes.build(); } });
    g.on('prepare', (L, extra) => { if (!extra && g.kind === 'normal' && L) this.last = { level: g.level, mode: g.mode, salt: L.salt >>> 0 }; });
    // میان‌بُرهای صفحه‌کلید در تمرین: R تکرار، H حرکت آهسته
    addEventListener('keydown', (e) => {
      const M = modes.cur;
      if (!M || M.id !== 'practice' || g.state !== 'play' || e.repeat || (g.ui && g.ui.chatOpen)) return;
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (e.code === 'KeyR') M.loop(true);
      else if (e.code === 'KeyH') M.toggleSlow();
    });
  }
  open() {
    this.render();
    this.g.ui.show('m2practice');
  }
  render() {
    const g = this.g, body = this.body;
    body.innerHTML = '';
    body.appendChild(h('p', 'note', 'تمرین بدون فشار: رقیب، زمان، سکه و رکورد ندارد. هر بار بیفتی، فوری روی آخرین سکویی که ایستاده بودی برمی‌گردی. حرکت آهسته و «تکرار» هم داری.'));
    body.appendChild(h('h3', 'm2-sec', '⚙️ سختی تمرین حرکت‌ها'));
    const pick = h('div', 'modes-pick');
    for (const d of DRILL_DIFF) {
      const b = h('button', `btn small${d.id === this.diff ? ' sel' : ''}`, d.name);
      b.onclick = () => { g.ui.click(); this.diff = d.id; pick.querySelectorAll('.btn').forEach((x) => x.classList.toggle('sel', x === b)); };
      pick.appendChild(b);
    }
    body.appendChild(pick);
    body.appendChild(h('h3', 'm2-sec', '🤸 تمرین حرکت‌ها'));
    const grid = h('div', 'm2-drills');
    const owned = g.save.data.owned || {}, lab = labOf(g);
    for (const d of DRILLS) {
      const ok = drillAvailable(d, owned, lab);
      const b = h('button', `m2-drill${ok ? '' : ' locked'}`, `<span class="ic">${d.icon}</span><span>${d.name}</span>${ok ? '' : '<small>🔒</small>'}`);
      b.dataset.drill = d.id;
      b.onclick = () => {
        g.ui.click();
        if (!ok) {
          if (d.need === 'grapple' && !owned.grapple) return g.ui.toast('🪝 اول قلاب را از فروشگاه بخر.');
          if (d.need === 'mechanics') return g.ui.toast('این تمرین با «مانع‌های تازه» در آزمایشگاه تنظیمات باز می‌شود.');
          return g.ui.toast('این تمرین با «حرکت‌های تازه» در آزمایشگاه تنظیمات باز می‌شود.');
        }
        this.modes.begin('practice', { drill: d.id, diff: this.diff });
      };
      grid.appendChild(b);
    }
    body.appendChild(grid);
    // تمرین یک مرحلهٔ بازشده
    const mode = g.save.s.mode || 'forward';
    const max = Math.max(1, Math.min(1000, g.save.modeMaxLevel(mode) || 1));
    if (!this.lv) this.lv = clamp(g.save.data.level || 1, 1, max);
    this.lv = clamp(this.lv, 1, max);
    body.appendChild(h('h3', 'm2-sec', '🗺️ تمرین یک مرحله'));
    body.appendChild(h('p', 'note', `هر مرحله‌ای که باز کرده‌ای (۱ تا ${fa(max)}) را تمرین کن؛ روی هر سکو که بایستی، همان‌جا جای برگشتن است.`));
    const row = h('div', 'm2-lv');
    const minus = h('button', 'btn small', '−'), plus = h('button', 'btn small', '+');
    const range = h('input');
    range.type = 'range'; range.min = '1'; range.max = String(max); range.step = '1'; range.value = String(this.lv);
    range.setAttribute('aria-label', 'شمارهٔ مرحله');
    const lab2 = h('b', '', '');
    const sync = () => { lab2.textContent = `مرحلهٔ ${fa(this.lv)}`; range.value = String(this.lv); };
    range.oninput = () => { this.lv = clamp(+range.value | 0, 1, max); sync(); };
    minus.onclick = () => { g.ui.click(); this.lv = clamp(this.lv - 1, 1, max); sync(); };
    plus.onclick = () => { g.ui.click(); this.lv = clamp(this.lv + 1, 1, max); sync(); };
    row.append(minus, range, plus, lab2); // − کنار کمینه و + کنار بیشینهٔ نوار (در هر دو جهت نوشتن)
    sync();
    body.appendChild(row);
    const go = h('div', 'modes-pick');
    const start = h('button', 'btn primary', '▶ تمرین این مرحله');
    start.id = 'm2PracLevel';
    start.onclick = () => { g.ui.click(); this.modes.begin('practice', { level: this.lv, mode }); };
    go.appendChild(start);
    if (this.last) {
      const L0 = this.last;
      const again = h('button', 'btn', `🔁 مسیر آخرین مسابقه (مرحلهٔ ${fa(L0.level)})`);
      again.onclick = () => { g.ui.click(); this.modes.begin('practice', { level: L0.level, mode: L0.mode, salt: L0.salt }); };
      go.appendChild(again);
    }
    body.appendChild(go);
  }
}

// ---------- خود حالت ----------
export function practiceMode(g, opts, modes) {
  const patches = [];
  const patch = (obj, key, fn) => {
    patches.push({ obj, key, own: Object.prototype.hasOwnProperty.call(obj, key), prev: obj[key] });
    obj[key] = fn;
  };
  const unpatch = () => {
    while (patches.length) {
      const p = patches.pop();
      if (p.own) p.obj[p.key] = p.prev;
      else delete p.obj[p.key];
    }
  };
  const M = {
    slow: false,
    launch() {
      if (opts.drill) {
        const d = (this.drill = DRILLS.find((x) => x.id === opts.drill) || DRILLS[0]);
        this.diff = opts.diff || 'normal';
        this.salt = opts.salt !== undefined ? opts.salt >>> 0 : strSalt(`${d.id}:${this.diff}`);
        return { level: 1, extra: { mode: 'forward', tutorial: true, makeL: () => this.makeL(), hudLabel: `${d.icon} ${d.name}`, modeLabel: LABEL } };
      }
      this.lvN = clamp(opts.level | 0 || 1, 1, 1000);
      this.mode = opts.mode || 'forward';
      this.salt = opts.salt !== undefined ? opts.salt >>> 0 : newSalt();
      return { level: this.lvN, extra: { mode: this.mode, tutorial: true, makeL: () => this.makeL(), hudLabel: `🗺️ مرحلهٔ ${fa(this.lvN)}`, modeLabel: LABEL } };
    },
    // همان مسیر برای همهٔ «دوباره»ها؛ بدون سکه، جعبهٔ قدرت، میانبر و باس
    makeL() {
      if (this.L0) return this.L0;
      const base = g.levelOpts({ noBoss: true, noPowerups: true, noShortcuts: true, custom: 'practice' });
      let L;
      if (this.drill) {
        const theme = THEMES.find((t) => t.id === 'morning');
        L = generateValidLevel(1, 'forward', this.salt, { ...base, ...drillGenOpts(this.drill, this.diff), theme });
      } else L = generateValidLevel(this.lvN, this.mode, this.salt, base);
      L.coins.length = 0;
      this.L0 = L;
      return L;
    },
    prepare(L) {
      for (const b of g.bots.bots) g.bots.setOut(b, true);
      this.L = L;
      this.safe = practiceSafe(L);
      // جای برگشتن روی هر سکو: لنگر رسیدن مسیر به آن (جای دورخیز برای پرش بعد دارد)
      this.anch = new Map([[L.start.plat, { p: L.start.plat, lx: 0.95, lz: -3 }]]);
      for (const e of L.route) if (e.b && !this.anch.has(e.b.p)) this.anch.set(e.b.p, { p: e.b.p, lx: e.b.lx, lz: e.b.lz });
      this.lastP = L.start.plat;
      this.reps = 0;
      this.falls = 0;
      this.best = 0;
      this.ending = false;
      this.repT0 = 0;
      g.tutSeg = -1;
      // سپرِ همراه بازیکن در تمرین خرج نمی‌شود (افتادن همیشه برگشت تمرین است)؛ در cleanup برمی‌گردد
      const pu = g.player.pu;
      if (this.shield0 === undefined) this.shield0 = !!pu.shield;
      pu.shield = false;
      this.install();
      document.body.classList.add('m2-practice');
      this.buildTools();
    },
    install() {
      if (patches.length) return;
      const E = g.extras, ts = E.timeScale;
      patch(g, 'finishRace', (o) => this.endRep(o));
      patch(g, 'respawnPlayer', (death = true) => this.respawn(death));
      patch(g.save, 'stat', () => {});
      patch(g.save, 'addCoins', () => {});
      patch(E, 'timeScale', () => ts.call(E) * (this.slow ? 0.5 : 1));
    },
    start() {
      this.repT0 = g.raceTime;
      this.showHint();
    },
    showHint() {
      const d = this.drill;
      const keys = g.isTouch ? '' : '<br><small><kbd>R</kbd> تکرار · <kbd>H</kbd> حرکت آهسته</small>';
      if (d && d.hint) g.ui.hint(`${d.icon} ${d.hint}${keys}`, 9);
      else if (!d) g.ui.hint('🎯 تمرین آزاد: هر جا بیفتی، روی آخرین سکو برمی‌گردی.' + keys, 6);
    },
    frame() {
      const pl = g.player;
      if (pl.grounded && pl.groundCol && pl.groundCol.p && this.safe[pl.groundCol.p.id]) this.lastP = pl.groundCol.p.id;
    },
    visual(dt, realDt, st) {
      const on = st === 'play' && !this.summary;
      if (this.tools && on !== this.toolsOn) {
        this.toolsOn = on;
        this.tools.hidden = !on;
        // نقشهٔ کوچک جایش را دوباره پیدا کند (نوار ابزار جای گوشهٔ بالا را گرفته)
        const mm = g.show && g.show.minimap;
        if (mm) mm.placeT = 0;
      }
    },
    // رسیدن به پایان مسیر = یک تکرار؛ بعد خودکار از اول (بدون جایزه و ثبت)
    endRep(o) {
      if ((o && o.lose) || this.ending) return;
      this.ending = true;
      const t = g.raceTime - this.repT0;
      this.reps++;
      if (!this.best || t < this.best) this.best = t;
      const pl = g.player;
      pl.vel.set(0, 0, 0);
      pl.frozen = true;
      pl.cele = true;
      g.audio.checkpoint();
      g.particles.confetti(pl.pos, 70, 4);
      g.haptic(30);
      g.ui.toast(`✅ تکرار ${fa(this.reps)} · ${formatTime(t)}`, 'good');
      g.after(1.2, () => { if (modes.cur === this && this.ending) this.loop(false); });
    },
    // برگشت به شروع همین مسیر (دکمهٔ «تکرار»، کلید R یا بعد از رسیدن به پایان)
    loop(manual) {
      if (modes.cur !== this || g.state !== 'play' || g.respawning) return;
      this.ending = false;
      this.resetCourse();
      const L = g.L, pl = g.player;
      pl.cele = false;
      g.spawnAtStart();
      g.checkpoint = { plat: L.start.plat, order: -1 };
      this.lastP = L.start.plat;
      pl.frozen = false;
      this.repT0 = g.raceTime;
      g.tutSeg = -1;
      g.particles.poof(pl.pos, [0.7, 0.95, 1]);
      if (manual) g.ui.toast('🔁 از اول');
      this.showHint();
    },
    respawn(death) {
      if (g.respawning) return;
      g.respawning = true;
      const pl = g.player;
      if (death) {
        this.falls++;
        g.emit('fall');
        g.audio.fall();
        g.ui.flash();
      }
      pl.frozen = true;
      if (g.audio.zipline) g.audio.zipline(false);
      g.after(0.18, () => {
        const L = g.L;
        const id = L.platforms[this.lastP] ? this.lastP : L.start.plat;
        const p = L.platforms[id];
        const w = anchorWorld(L, this.anch.get(id) || { p: id, lx: 0, lz: 0 }, g.t);
        const yaw = id === L.start.plat ? L.start.yaw : p.yaw;
        this.resetCourse();
        pl.spawn(w, yaw);
        pl.groundCol = g.course.colliders[id];
        pl.lastGround = pl.groundCol;
        pl.grounded = true;
        pl.char.stepCb = (sn) => g.onStep(sn);
        g.rig.snap(pl.pos, yaw);
        g.particles.poof(pl.pos, [0.7, 0.95, 1]);
        g.respawning = false;
        if (g.state === 'play' && !this.ending) pl.frozen = false;
      });
    },
    // سکوهای ریزان دوباره سر جایشان
    resetCourse() {
      for (const d of g.course.dynamic) {
        if (d.p.kind !== 'crumble') continue;
        if (d.state === 'shaking') { d.state = 'idle'; d.mesh.rotation.set(0, d.mesh.rotation.y, 0); }
        else if (d.state === 'falling') { d.state = 'respawn'; d.timer = 0.6; d.mesh.visible = true; }
      }
    },
    toggleSlow() {
      this.slow = !this.slow;
      if (this.slowBtn) this.slowBtn.classList.toggle('on', this.slow);
      g.ui.toast(this.slow ? '🐢 حرکت آهسته (۰٫۵×) روشن شد' : '🐇 سرعت عادی');
    },
    buildTools() {
      if (!this.tools) {
        const t = (this.tools = h('div', 'm2-tools'));
        const rep = h('button', 'btn', '🔁 تکرار');
        rep.id = 'm2Loop';
        rep.onclick = () => { g.ui.click(); this.loop(true); };
        const slow = (this.slowBtn = h('button', `btn${this.slow ? ' on' : ''}`, '🐢 آهسته'));
        slow.id = 'm2Slow';
        slow.onclick = () => { g.ui.click(); this.toggleSlow(); };
        const end = h('button', 'btn', '✖ پایان');
        end.id = 'm2End';
        end.setAttribute('aria-label', 'پایان تمرین');
        end.onclick = () => { g.ui.click(); this.end(); };
        t.append(rep, slow, end);
        document.getElementById('ui').appendChild(t);
      }
      this.tools.hidden = true;
      this.toolsOn = false;
      // در منوی توقف هم (موس قفل‌شده روی کامپیوتر)
      const ui = g.ui;
      this.pbtn = [
        ui.pauseButton('m2pLoop', '🔁 تکرار تمرین', () => { g.resume(); this.loop(true); }),
        ui.pauseButton('m2pSlow', '🐢 حرکت آهسته (روشن/خاموش)', () => { g.resume(); this.toggleSlow(); }),
        ui.pauseButton('m2pEnd', '✖ پایان تمرین', () => { g.resume(); this.end(); }),
      ];
      for (const b of this.pbtn) b.hidden = false;
    },
    // پایان تمرین: خلاصه (بدون جایزه) و انتخاب بعدی
    end() {
      if (this.summary || modes.cur !== this) return;
      const pl = g.player;
      g.state = 'results';
      g.ui.setPlaying(false);
      if (document.pointerLockElement) document.exitPointerLock();
      pl.frozen = true;
      pl.vel.set(0, 0, 0);
      g.rig.yaw = pl.yaw;
      g.rig.startOrbit(pl.pos, 5.5, 1.6, 0.25);
      modes.hud.hidden = true;
      if (this.tools) { this.tools.hidden = true; this.toolsOn = false; }
      const d = this.drill;
      const ov = (this.summary = h('div', 'overlay m2-sumov'));
      const card = h('div', 'card small');
      card.appendChild(h('h3', '', '🎯 تمرین تمام شد'));
      card.appendChild(h('div', 'm2-sum', `<b>${d ? `${d.icon} ${d.name}` : `🗺️ مرحلهٔ ${fa(this.lvN)}`}</b><span>✅ تکرارهای کامل: ${fa(this.reps)} · 💥 افتادن: ${fa(this.falls)}</span>${this.best ? `<span>⏱️ بهترین تکرار: ${formatTime(this.best)}</span>` : ''}<small class="note">در تمرین سکه، ستاره و رکوردی ثبت نمی‌شود.</small>`));
      const row = h('div', 'res-buttons');
      const again = h('button', 'btn primary', '🔁 دوباره');
      again.id = 'm2SumAgain';
      const other = h('button', 'btn', '🎯 تمرین دیگر');
      other.id = 'm2SumOther';
      const menu = h('button', 'btn ghost', 'منو');
      menu.id = 'm2SumMenu';
      row.append(again, other, menu);
      card.appendChild(row);
      ov.appendChild(card);
      document.getElementById('ui').appendChild(ov);
      const close = () => { ov.remove(); this.summary = null; };
      again.onclick = () => { g.ui.click(); close(); g.restart(); };
      other.onclick = () => { g.ui.click(); close(); g.toMenu(); modes.m2.picker.open(); };
      menu.onclick = () => { g.ui.click(); close(); g.toMenu(); };
    },
    cleanup() {
      unpatch();
      if (this.shield0) g.player.pu.shield = true;
      this.shield0 = undefined;
      this.slow = false;
      document.body.classList.remove('m2-practice');
      if (this.tools) { this.tools.remove(); this.tools = null; }
      if (this.pbtn) for (const b of this.pbtn) b.hidden = true;
      if (this.summary) { this.summary.remove(); this.summary = null; }
    },
  };
  return M;
}

