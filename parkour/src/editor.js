// سازندهٔ مرحله و «مراحل من»: سکو، مانع، دستگیره، قدرت و پرچم بگذار، با کشیدن جابه‌جا کن،
// با فیزیک واقعی بسنج، امتحانش کن، ذخیره کن و با کد متنی به اشتراک بگذار؛ رقبا هم همین مراحل را می‌دوند.
import { Course } from './course.js';
import { THEMES } from './config.js';
import { packData, unpackData, copyText, shareText } from './codes.js';
import { censorText } from './progression-data.js';
import { fa, formatTime, escapeHtml } from './util.js';
import {
  KINDS, PALETTE, ROT, MAX_ITEMS, NAME_MAX, isRoute, sanitizeDoc, newDoc, docToLevel, validateLevel, solveSteps,
  levelIssues, suggestPlacement, findHost, sanitizeItemPos, cleanName, levelAbilities, snapYawSteps, localOf, worldOf,
} from './editor-doc.js';
import { EditorView } from './editor-view.js';
import { injectEditorStyle } from './editor-style.js';

const MAX_LEVELS = 40;
const UNDO_MAX = 80;
const CODE_RE = /OUJL[ZJ]:[A-Za-z0-9_-]+/;
const PITCHES = [0.8, 1.5, 0.5];
const $ = (id) => document.getElementById(id);
const now = () => performance.now();
const clone = (o) => JSON.parse(JSON.stringify(o));
const fnum = (v) => fa(String(Math.round(v * 10) / 10).replace('.', '٫'));
function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
}
function btn(cls, html, label, onClick) {
  const b = el('button', cls, html);
  b.type = 'button';
  if (label) { b.setAttribute('aria-label', label); b.title = label; }
  b.onclick = onClick;
  return b;
}

export function install(game) {
  injectEditorStyle();
  const ed = new Editor(game);
  game.editor = ed;
  game.ui.menuButton('btnMyLevels', '🛠️ سازنده', () => ed.showLevels());
  // دکمهٔ «بازگشت به ویرایشگر» در توقف؛ فقط در اجرای آزمایشی دیده می‌شود
  const pauseBtn = game.ui.pauseButton('pEditorBack', '✏️ بازگشت به ویرایشگر', () => ed.backToEditor());
  pauseBtn.hidden = true;
  let tempGrapple = false;
  game.on('prepare', (L, extra) => {
    pauseBtn.hidden = !(extra && extra.fromEditor);
    if (!(extra && extra.editorDoc)) return;
    // مرحلهٔ ساخته‌شده با قلاب: قلاب برای همین مسابقه فعال می‌شود
    if (levelAbilities(L).grapple && !game.player.hasGrapple) {
      tempGrapple = true;
      game.player.hasGrapple = true;
      game.ui.toast('⚓ قلاب برای این مرحله موقتاً فعال شد', 'good');
    }
    queueMicrotask(() => {
      $('hudLevel').textContent = extra.customName;
      if (tempGrapple && game.isTouch) $('tGrapple').hidden = false;
    });
  });
  game.on('leave', () => {
    pauseBtn.hidden = true;
    if (tempGrapple) { tempGrapple = false; game.applyUpgrades(); }
  });
  game.on('finishing', (ctx) => ed.onFinishing(ctx));
  game.on('results', () => ed.onResults());
  // دکمهٔ بازگشت اندروید داخل ویرایشگر
  const back = game.onBack.bind(game);
  game.onBack = () => {
    if (!$('modal').hidden) return back();
    if (!ed.dlg.hidden) { ed.closeDialog(); return true; }
    if (ed.active) { ed.requestExit(); return true; }
    return back();
  };
}

class Editor {
  constructor(game) {
    this.g = game;
    this.ui = game.ui;
    this.save = game.save;
    this.active = false;
    this.t = 0;
    this.view = null;
    this.course = null;
    this.pointers = new Map();
    this.gesture = null;
    this.overlay = { frame: (dt) => this.frame(dt), timeScale: 1 };
    this.shared = null;
    this.buildDialog();
    this.buildLevelsScreen();
    this.bindInput();
  }

  // =================== «مراحل من» ===================
  levels() {
    const d = this.save.data;
    if (!Array.isArray(d.myLevels)) d.myLevels = [];
    d.myLevels = d.myLevels.filter((r) => r && typeof r === 'object' && typeof r.id === 'string' && r.doc && typeof r.doc === 'object');
    return d.myLevels;
  }
  record(id) {
    return this.levels().find((r) => r.id === id) || null;
  }
  buildLevelsScreen() {
    this.lvBody = this.ui.addScreen('editorLevels', '🛠️ مراحل من', { wide: true });
  }
  showLevels() {
    this.ui.show('editorLevels');
    this.buildList();
  }
  buildList() {
    const body = this.lvBody;
    body.innerHTML = '';
    const list = this.levels();
    const act = el('div', 'editor-lv-actions');
    act.append(
      btn('btn primary', '➕ ساخت مرحلهٔ جدید', '', () => { this.ui.click(); this.open(null); }),
      btn('btn', '📥 وارد کردن کد', '', () => { this.ui.click(); this.importDialog(); }),
    );
    body.appendChild(act);
    const draft = this.save.data.editorDraft;
    const dd = draft && sanitizeDoc(draft.doc);
    if (dd) {
      const card = el('div', 'item editor-lv-card', `<h4><span class="ico">📝</span><span></span></h4><p>کار ذخیره‌نشده از دفعهٔ قبل</p>`);
      card.querySelector('h4 span:last-child').textContent = dd.name;
      const row = el('div', 'editor-lv-btns');
      row.append(
        btn('btn small primary', '✏️ ادامهٔ ساخت', '', () => { this.ui.click(); this.open({ id: draft.id && this.record(draft.id) ? draft.id : null, doc: dd }, true); }),
        btn('btn small ghost', '🗑 دور انداختن', '', () => { this.ui.click(); this.clearDraft(); this.buildList(); }),
      );
      card.appendChild(row);
      body.appendChild(card);
    }
    body.appendChild(el('p', 'note', `مسیر خودت را با سکو، مانع، قلاب، قدرت و پرچم بساز؛ رقبا هم همان را می‌دوند. مرحله‌ای که با فیزیک واقعی <b>قابل رد شدن</b> باشد را می‌توانی با کد متنی برای دوستانت بفرستی. (حداکثر ${fa(MAX_LEVELS)} مرحله)`));
    if (!list.length) {
      body.appendChild(el('div', 'editor-empty', 'هنوز مرحله‌ای نساخته‌ای.<br>با «ساخت مرحلهٔ جدید» شروع کن یا کد مرحلهٔ یک دوست را وارد کن.'));
      return;
    }
    const grid = el('div', 'card-row');
    for (const rec of list) {
      const doc = sanitizeDoc(rec.doc);
      if (!doc) continue;
      const theme = THEMES.find((t) => t.id === doc.theme);
      const card = el('div', 'item editor-lv-card');
      card.innerHTML = `<h4><span class="ico">🛠️</span><span>${escapeHtml(rec.name || doc.name)}</span></h4>
        <p>${fa(doc.items.length)} قطعه · ${escapeHtml(theme ? theme.name : '')} · ${rec.valid ? '<b class="ok">✓ قابل رد شدن</b>' : '<b class="draft">پیش‌نویس</b>'}</p>
        <p>${rec.best ? `بهترین زمان: ${formatTime(rec.best)} · ` : ''}${escapeHtml(dateFa(rec.updated))}</p>`;
      const row = el('div', 'editor-lv-btns');
      row.append(
        btn('btn small primary', '▶ بازی', `بازی «${rec.name}» با رقبا`, () => { this.ui.click(); this.playRecord(rec); }),
        btn('btn small', '✏️ ویرایش', 'ویرایش', () => { this.ui.click(); this.open({ id: rec.id, doc }); }),
        btn('btn small', '🔗 کد', 'کد اشتراک', () => { this.ui.click(); this.shareDoc(doc, rec.valid); }),
        btn('btn small', '✎ نام', 'تغییر نام', () => { this.ui.click(); this.renameDialog(rec); }),
        btn('btn small ghost', '🗑', 'حذف', () => { this.ui.click(); this.deleteRecord(rec); }),
      );
      card.appendChild(row);
      grid.appendChild(card);
    }
    body.appendChild(grid);
  }
  async playRecord(rec) {
    const doc = sanitizeDoc(rec.doc);
    if (!doc) return;
    if (!rec.valid && !(await this.ui.confirm('هنوز قابل رد شدن نیست', 'سازنده این مرحله را تأیید نکرده؛ شاید بعضی پرش‌ها ممکن نباشند. باز هم بازی می‌کنی؟'))) return;
    this.startCustom(doc, { editorRec: rec.id });
  }
  async deleteRecord(rec) {
    if (!(await this.ui.confirm('حذف مرحله', `«${rec.name}» برای همیشه پاک شود؟`))) return;
    const list = this.levels();
    const i = list.indexOf(rec);
    if (i >= 0) list.splice(i, 1);
    if (this.recId === rec.id) this.recId = null;
    this.save.save();
    this.buildList();
  }
  renameDialog(rec) {
    const inp = el('input');
    inp.type = 'text';
    inp.maxLength = NAME_MAX;
    inp.value = rec.name || '';
    inp.setAttribute('aria-label', 'نام مرحله');
    this.dialog('تغییر نام مرحله', [inp], [
      { label: 'ذخیره', cls: 'primary', onClick: () => {
        const name = cleanName(inp.value);
        if (!name) return false;
        rec.name = name;
        rec.doc.name = name;
        rec.updated = Date.now();
        this.save.save();
        this.buildList();
      } },
      { label: 'بی‌خیال', cls: 'ghost' },
    ]);
    setTimeout(() => inp.focus(), 50);
  }
  importDialog() {
    const ta = el('textarea');
    ta.maxLength = 100000;
    ta.placeholder = 'OUJLZ:…';
    ta.setAttribute('aria-label', 'کد مرحله');
    const msg = el('p', 'editor-msg');
    this.dialog('وارد کردن کد مرحله', [el('p', 'note', 'کدی که دوستت فرستاده را اینجا بچسبان.'), ta, msg], [
      { label: '📥 وارد کن', cls: 'primary', onClick: () => { this.importCode(ta.value, msg); return false; } },
      { label: 'بستن', cls: 'ghost' },
    ]);
  }
  async importCode(text, msg) {
    const m = CODE_RE.exec(String(text || '').replace(/\s+/g, ''));
    const raw = m ? await unpackData('OUJL', m[0]) : null;
    const doc = raw && sanitizeDoc(raw);
    if (!doc) { msg.textContent = 'این کد معتبر نیست؛ کامل و بدون تغییر کپی‌اش کن.'; this.g.audio.error(); return; }
    if (this.levels().length >= MAX_LEVELS) { msg.textContent = `حداکثر ${fa(MAX_LEVELS)} مرحله جا دارد؛ اول یکی را پاک کن.`; return; }
    doc.name = cleanName(censorText(doc.name)) || 'مرحلهٔ دوست';
    const L = docToLevel(doc);
    const ok = validateLevel(L).ok && !L.editor.issues.length;
    const t = Date.now();
    this.levels().unshift({ id: newId(), name: doc.name, created: t, updated: t, valid: ok, best: 0, doc, imported: true });
    this.save.save();
    this.closeDialog();
    this.ui.toast(`📥 «${doc.name}» به مراحل من اضافه شد`, 'good');
    this.buildList();
  }
  async shareDoc(doc, valid) {
    if (!valid) { this.g.audio.error(); this.ui.toast('اول مرحله را قابل رد شدن کن (تیک سبز)، بعد کدش را بفرست.'); return; }
    const code = await packData('OUJL', doc);
    const ta = el('textarea');
    ta.readOnly = true;
    ta.value = code;
    ta.setAttribute('aria-label', 'کد مرحله');
    this.dialog('کد اشتراک مرحله', [el('p', 'note', `دوستت این کد را در «🛠️ سازنده ← وارد کردن کد» بچسباند تا «${escapeHtml(doc.name)}» را با رقبا بدود.`), ta], [
      { label: '📋 کپی', cls: 'primary', onClick: async () => { this.ui.toast((await copyText(code)) ? 'کد کپی شد ✓' : 'کپی نشد؛ کد را انتخاب و کپی کن', 'good'); return false; } },
      { label: '📤 اشتراک', onClick: async () => { await shareText(`مرحلهٔ «${doc.name}» در پارکور اوج: ${code}`); return false; } },
      { label: 'بستن', cls: 'ghost' },
    ]);
    ta.onclick = () => ta.select();
  }

  // =================== پنجرهٔ کوچک (نام، تنظیمات، کد) ===================
  buildDialog() {
    const d = (this.dlg = el('div', 'overlay'));
    d.id = 'editorDlg';
    d.hidden = true;
    d.innerHTML = '<div class="card small editor-dlg" role="dialog" aria-modal="true"><h3></h3><div class="editor-dlg-body"></div><div class="res-buttons"></div></div>';
    d.onclick = (e) => { if (e.target === d) this.closeDialog(); };
    $('ui').insertBefore(d, $('modal'));
  }
  dialog(title, nodes, buttons) {
    const d = this.dlg;
    d.querySelector('h3').textContent = title;
    const body = d.querySelector('.editor-dlg-body');
    body.innerHTML = '';
    body.append(...nodes);
    const row = d.querySelector('.res-buttons');
    row.innerHTML = '';
    for (const b of buttons) {
      row.appendChild(btn(`btn ${b.cls || ''}`, b.label, '', async () => {
        this.ui.click();
        const keep = b.onClick ? (await b.onClick()) === false : false;
        if (!keep) this.closeDialog();
      }));
    }
    d.hidden = false;
  }
  closeDialog() {
    this.dlg.hidden = true;
    const a = document.activeElement;
    if (a && a.blur) a.blur();
  }

  // =================== باز و بسته کردن ویرایشگر ===================
  open(rec, fromDraft = false) {
    const doc = rec && rec.doc ? sanitizeDoc(rec.doc) : newDoc(`مرحلهٔ من ${fa(this.levels().length + 1)}`, THEMES[(this.levels().length * 3) % THEMES.length].id);
    this.doc = doc;
    this.recId = rec ? rec.id : null;
    this.dirty = !this.recId || fromDraft;
    this.undoS = [];
    this.redoS = [];
    this.sel = -1;
    this.armed = null;
    this.tipShown = false;
    this.camInit = false;
    this.issues = [];
    this.enter();
  }
  enter() {
    const g = this.g;
    if (!this.root) this.buildEditorUI();
    if (!this.view) this.view = new EditorView(g);
    this.active = true;
    g.overlay = this.overlay;
    this.ui.show('editorScreen');
    // بازیکن، رقبا و دید دونده تا پایان ویرایش پنهان
    g.player.char.root.visible = false;
    for (const b of g.bots.bots) b.char.root.visible = false;
    g.extras.updateVision(false);
    g.extras.rope.visible = false;
    if (g.course && g.course !== this.course) { this.freeTextures(g.course); g.course.dispose(); }
    this.course = null;
    this.worldState = null;
    this.view.attach();
    this.rebuild();
    if (!this.camInit) {
      // نمای سه‌رخ از پشت سکوی شروع رو به ادامهٔ مسیر
      const st = this.L.platforms[0], c = this.view.cam;
      c.target.set(st.x + Math.sin(st.yaw) * 12, st.top, st.z + Math.cos(st.yaw) * 12);
      c.yaw = st.yaw + 0.55;
      c.pitch = PITCHES[0];
      c.dist = 34;
      this.camInit = true;
    }
    this.view.apply();
    this.scheduleCheck(0);
    this.renderAll();
    if (!this.tipShown) {
      this.tipShown = true;
      this.showTip('از نوار پایین یک قطعه انتخاب کن و روی صحنه بزن. قطعه‌ها را با کشیدن جابه‌جا کن؛ با دو انگشت (یا کلیک راست و چرخ موس) دوربین را بچرخان و زوم کن.');
    }
  }
  // بستن نمای ویرایشگر و پس دادن حلقهٔ بازی
  leave() {
    const g = this.g;
    this.active = false;
    this.endGesture();
    g.overlay = null;
    this.view.detach();
    this.closeDialog();
    if (this.course) this.freeTextures(this.course); // خود Course را loadLevel بعدی پاک می‌کند
    this.course = null;
    g.player.char.root.visible = true;
    this.ui.show('none');
  }
  async requestExit() {
    if (this.dirty && !(await this.ui.confirm('خروج از سازنده', 'تغییرات ذخیره نشده‌اند و از دست می‌روند. خارج می‌شوی؟'))) return;
    this.clearDraft();
    this.leave();
    this.g.toMenu();
    this.showLevels();
  }
  // اجرای مرحلهٔ ساخته‌شده (تست یا «بازی» از مراحل من)
  startCustom(doc, extra) {
    const L0 = docToLevel(doc);
    const dev = validateLevel(L0).devTime; // زمان سازنده برای مدال‌ها، یک بار برای همهٔ «دوباره»ها
    this.g.startLevel(L0.level, {
      kind: 'custom', noProgress: true, mode: 'forward', customName: doc.name, editorDoc: doc,
      makeL: () => { const L = docToLevel(doc); L.devTime = dev; return L; },
      ...extra,
    });
  }
  async test() {
    const r = this.fullCheck();
    if (!r.ok && !(await this.ui.confirm('هنوز قابل رد شدن نیست', 'بخش‌های قرمز با فیزیک واقعی رد نمی‌شوند. باز هم امتحانش می‌کنی؟'))) return;
    this.leave();
    this.startCustom(clone(this.doc), { fromEditor: true });
  }
  // از توقف یا کارت نتایج اجرای آزمایشی به همان ویرایشگر
  backToEditor() {
    if (!this.doc) return this.g.toMenu();
    this.leaveRace();
    this.enter();
  }
  editFromRace(id) {
    const rec = this.record(id);
    if (!rec) return;
    this.leaveRace();
    this.open({ id: rec.id, doc: rec.doc });
  }
  // همان پاک‌سازی toMenu، بدون ساختن مرحلهٔ منو (ویرایشگر صحنهٔ خودش را می‌سازد)
  leaveRace() {
    const g = this.g, ui = this.ui;
    g.extras.activeMods = [];
    g.emit('leave');
    g.levelExtra = null;
    g.noProgress = false;
    g.kind = 'normal';
    g.tutorial = false;
    g.timers = [];
    g.state = 'menu';
    ui.hideResults();
    ui.showPause(false);
    ui.setPlaying(false);
    ui.countdown(-1);
    ui.skipButton(false);
    if (ui.chatOpen) ui.toggleChat(false);
    if (document.pointerLockElement) document.exitPointerLock();
    g.input.allowLock = false;
    g.player.frozen = true;
    g.player.cele = false;
  }
  onFinishing(ctx) {
    const ex = this.g.levelExtra;
    if (!ex || !ex.editorDoc) return;
    ctx.noNext = true;
    ctx.modeLabel = `🛠️ ${ex.customName}`;
    if (ex.fromEditor) {
      ctx.flatReward = 0;
      ctx.lines.push(`🧪 اجرای آزمایشی سازنده — سکه‌ای داده نمی‌شود. زمان سازنده (تخمین): ${formatTime(ctx.L.devTime || 0)}`);
      return;
    }
    ctx.flatReward = ctx.win ? 30 : 12;
    const rec = this.record(ex.editorRec);
    if (rec) {
      const prev = rec.best || 0;
      if (!prev || ctx.time < prev) { rec.best = ctx.time; this.save.save(); }
      ctx.lines.push(prev && ctx.time >= prev ? `🏁 بهترین زمانت در این مرحله: ${formatTime(prev)}` : '🎉 رکورد تازه در این مرحله!');
    }
  }
  onResults() {
    const ex = this.g.levelExtra;
    if (!ex || !ex.editorDoc) return;
    $('resLevel').textContent = `🛠️ ${ex.customName}`;
    if (ex.fromEditor) this.ui.resultButton('✏️ بازگشت به ویرایشگر', () => this.backToEditor(), 'primary');
    else if (this.record(ex.editorRec)) this.ui.resultButton('✏️ ویرایش این مرحله', () => this.editFromRace(ex.editorRec));
  }

  // =================== ذخیره، پیش‌نویس، اشتراک ===================
  writeDraft() {
    this.save.data.editorDraft = { id: this.recId, doc: this.doc, at: Date.now() };
    this.save.save();
  }
  clearDraft() {
    if (this.save.data.editorDraft) { delete this.save.data.editorDraft; this.save.save(); }
  }
  saveLevel() {
    const r = this.fullCheck();
    const list = this.levels();
    let rec = this.recId && this.record(this.recId);
    const t = Date.now();
    if (!rec) {
      if (list.length >= MAX_LEVELS) { this.g.audio.error(); this.ui.toast(`حداکثر ${fa(MAX_LEVELS)} مرحله جا دارد؛ از «مراحل من» یکی را پاک کن.`); return; }
      rec = { id: newId(), created: t, best: 0 };
      this.recId = rec.id;
    } else list.splice(list.indexOf(rec), 1);
    Object.assign(rec, { name: this.doc.name, updated: t, valid: r.ok, doc: clone(this.doc) });
    list.unshift(rec);
    // اولین ذخیرهٔ معتبر هر مرحله در آمار «مرحله ساختم»
    if (r.ok && !rec.counted) { rec.counted = true; this.save.stat('levelsCreated', 1); }
    this.dirty = false;
    this.clearDraft();
    this.save.save();
    this.ui.toast(r.ok ? '💾 ذخیره شد · ✓ قابل رد شدن' : '💾 ذخیره شد (پیش‌نویس؛ بخش‌های قرمز را درست کن)', r.ok ? 'good' : '');
  }
  shareCurrent() {
    const r = this.fullCheck();
    if (!r.ok) { this.toggleIssues(true); }
    this.shareDoc(clone(this.doc), r.ok);
  }

  // =================== اعتبارسنجی ===================
  scheduleCheck(ms = 450) {
    this.check = null;
    this.checkAt = now() + ms;
    this.checkState = 'run';
    this.renderStatus();
  }
  stepCheck() {
    if (!this.check && this.checkAt && now() >= this.checkAt) {
      const L = docToLevel(this.doc);
      this.check = { L, gen: solveSteps(L) };
      this.checkAt = 0;
    }
    if (!this.check) return;
    const t0 = now();
    let r;
    do { r = this.check.gen.next(); } while (!r.done && now() - t0 < 6);
    if (r.done) { this.setResult(this.check.L, r.value.fails); this.check = null; }
  }
  // بررسی کامل و هم‌زمان با Solver (پیش از تست، ذخیره و اشتراک)
  fullCheck() {
    const L = docToLevel(this.doc);
    const res = validateLevel(L);
    this.check = null;
    this.checkAt = 0;
    this.setResult(L, res.fails);
    return { ok: !this.issues.length, L };
  }
  setResult(L, fails) {
    this.issues = levelIssues(L, fails);
    this.checkState = this.issues.length ? 'bad' : 'ok';
    this.renderStatus();
    this.renderErrors();
    if (!this.issEl.hidden) this.renderIssues();
  }

  // =================== ساخت صحنه ===================
  rebuild() {
    const g = this.g;
    this.rebuildAt = 0;
    this.L = docToLevel(this.doc);
    this.applyWorld();
    if (this.course) { this.freeTextures(this.course); this.course.dispose(); }
    this.course = new Course(this.L, g.courseCtx());
    g.course = this.course;
    // هنگام کشیدن، جعبه‌ها حالا جای فعلی قطعه را نشان می‌دهند
    this.dragOff = null;
    const G = this.gesture;
    if (G && G.type === 'drag') { const it = this.doc.items[G.i]; G.bx = it.x; G.by = it.y; G.bz = it.z; }
    this.view.setLevel(this.doc, this.L);
    this.syncLabels();
    this.renderErrors();
    this.renderSelection();
  }
  scheduleRebuild(ms) {
    const at = now() + ms;
    if (!this.rebuildAt || at < this.rebuildAt) this.rebuildAt = at;
  }
  // آسمان و زمین؛ دوباره ساختن فقط وقتی محیط عوض شد یا مسیر از محدودهٔ خالیِ مناظر بیرون رفت
  applyWorld() {
    const g = this.g, L = this.L, b = L.bounds, w = this.worldState;
    const out = w && b.points.some((p) => Math.hypot(p.x - w.cx, p.z - w.cz) > w.R - 12);
    if (w && w.theme === L.theme.id && b.minY >= w.minY - 4 && b.minY <= w.minY + 30 && !out) return;
    const R = Math.max(70, b.radius + 45), cx = b.center.x, cz = b.center.z;
    const pts = b.points.slice();
    for (let x = -R; x <= R; x += 9) for (let z = -R; z <= R; z += 9) if (x * x + z * z <= R * R) pts.push({ x: cx + x, y: b.minY, z: cz + z });
    const s = this.save.s;
    g.world.apply(L.theme, g.lightingPreset(), this.save.data.owned.customLight ? s.customLight : null, { minY: b.minY - 4, maxY: b.maxY, center: b.center, radius: R, points: pts });
    g.renderer.toneMappingExposure = g.world.exposure;
    if (g.bloom) [g.bloom.strength, g.bloom.radius, g.bloom.threshold] = g.world.bloom;
    this.worldState = { theme: L.theme.id, minY: b.minY, cx, cz, R };
  }
  // بافت‌های بوم (بنر، جعبهٔ قدرت، نوار نقاله) را Course.dispose آزاد نمی‌کند؛ با هر ساخت دوباره نشت نکنند
  freeTextures(course) {
    if (!this.shared) {
      this.shared = new Set();
      for (const v of Object.values(this.g.assets)) for (const t of v.isTexture ? [v] : Object.values(v)) if (t && t.isTexture) this.shared.add(t);
    }
    const seen = new Set();
    const visit = (m) => {
      for (const t of [m.map, m.emissiveMap]) if (t && t.isTexture && !this.shared.has(t) && !seen.has(t)) { seen.add(t); t.dispose(); }
    };
    course.group.traverse((o) => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(visit); });
    Object.values(course.mats).forEach(visit);
  }

  frame(dt) {
    this.t += dt;
    if (this.rebuildAt && now() >= this.rebuildAt) this.rebuild();
    this.view.frame(dt);
    this.course.update(this.t, dt);
    this.g.world.update(dt, this.g.camera, this.view.cam.target);
    this.placeLabels();
    this.stepCheck();
    return true;
  }

  // =================== تغییر سند ===================
  snapshot() {
    return JSON.stringify(this.doc);
  }
  pushUndo() {
    this.undoS.push(this.snapshot());
    if (this.undoS.length > UNDO_MAX) this.undoS.shift();
    this.redoS.length = 0;
  }
  // structural: ترتیب/تعداد قطعه‌ها عوض شد، پس شمارهٔ قطعه‌های قرمز قبلی دیگر معتبر نیست
  changed(rebuildMs = 0, structural = false) {
    this.dirty = true;
    if (structural) this.issues = [];
    if (rebuildMs) this.scheduleRebuild(rebuildMs);
    else this.rebuild();
    this.scheduleCheck();
    this.writeDraft();
    this.renderTop();
  }
  edit(fn, structural = false) {
    this.pushUndo();
    fn();
    this.changed(0, structural);
  }
  undo(redo = false) {
    const from = redo ? this.redoS : this.undoS, to = redo ? this.undoS : this.redoS;
    if (!from.length) return;
    to.push(this.snapshot());
    this.doc = JSON.parse(from.pop());
    if (this.sel >= this.doc.items.length) this.sel = -1;
    this.changed(0, true);
  }
  get item() {
    return this.sel >= 0 ? this.doc.items[this.sel] : null;
  }
  select(i) {
    this.sel = i;
    this.renderSelection();
    this.renderLabelsClass();
  }
  // قطعه‌هایی که با یک سکو جابه‌جا می‌شوند: مانع‌های رویش و قدرت/سکهٔ بالای آن
  attachedTo(i) {
    const ref = this.L.editor.itemRef[i];
    if (!ref || ref.plat === undefined) return [];
    const p = this.L.platforms[ref.plat], out = [];
    this.doc.items.forEach((it, j) => {
      const r = this.L.editor.itemRef[j] || {};
      if (r.haz !== undefined && r.haz >= 0 && this.L.hazards[r.haz].p === p.id) out.push(j);
      else if (it.k === 'pu' || it.k === 'coins') {
        const [lx, lz] = p.shape === 'cyl' ? [Math.hypot(it.x - p.x, it.z - p.z), 0] : localOf(p, it.x, it.z);
        const hx = p.shape === 'cyl' ? p.r : p.sx / 2, hz = p.shape === 'cyl' ? p.r : p.sz / 2;
        if (Math.abs(lx) <= hx && Math.abs(lz) <= hz && it.y >= p.top && it.y <= p.top + 2.5) out.push(j);
      }
    });
    return out;
  }
  moveSel(dx, dy, dz) {
    const it = this.item;
    if (!it) return;
    this.edit(() => {
      for (const j of [this.sel, ...this.attachedTo(this.sel)]) {
        const o = this.doc.items[j];
        o.x += dx; o.y += dy; o.z += dz;
        sanitizeItemPos(o);
      }
      if (KINDS[it.k].cat === 'haz') this.sitOnHost(it);
    });
  }
  // مانع روی سکوی زیرش می‌نشیند
  sitOnHost(it) {
    const host = findHost(this.L, it.x, it.y, it.z, Infinity);
    if (host) it.y = host.top;
  }
  rotateSel(dir) {
    const it = this.item;
    if (!it || KINDS[it.k].noRot) return;
    const ref = this.L.editor.itemRef[this.sel];
    const center = ref.plat !== undefined ? this.L.platforms[ref.plat] : it;
    const att = this.attachedTo(this.sel);
    this.edit(() => {
      it.r = (((it.r || 0) + dir) % 24 + 24) % 24;
      if (!it.r) delete it.r;
      // چیزهای روی سکو هم دور مرکزش بچرخند
      const a = dir * ROT, c = Math.cos(a), s = Math.sin(a);
      for (const j of att) {
        const o = this.doc.items[j], dx = o.x - center.x, dz = o.z - center.z;
        o.x = center.x + c * dx + s * dz;
        o.z = center.z - s * dx + c * dz;
        if (o.k === 'coins') { o.r = (((o.r || 0) + dir) % 24 + 24) % 24; if (!o.r) delete o.r; }
        sanitizeItemPos(o);
      }
    });
  }
  cycleOpt(key) {
    const it = this.item, o = it && KINDS[it.k].opts.find((x) => x.k === key);
    if (!o) return;
    this.edit(() => {
      const v = ((it[key] | 0) + 1) % o.vals.length;
      if (v) it[key] = v; else delete it[key];
    });
  }
  reorder(dir) {
    const i = this.sel, j = i + dir, n = this.doc.items.length;
    if (i <= 0 || i >= n - 1 || j <= 0 || j >= n - 1) return;
    this.edit(() => {
      const a = this.doc.items;
      [a[i], a[j]] = [a[j], a[i]];
      this.sel = j;
    }, true);
  }
  removeSel() {
    const it = this.item;
    if (!it || KINDS[it.k].fixed) return;
    const i = this.sel;
    this.edit(() => {
      this.doc.items.splice(i, 1);
      let p = i - 1;
      while (p > 0 && !isRoute(this.doc.items[p].k)) p--;
      this.sel = p;
    }, true);
  }
  duplicateSel() {
    const it = this.item;
    if (!it || KINDS[it.k].fixed) return;
    if (this.full()) return;
    if (isRoute(it.k)) {
      const s = suggestPlacement(this.doc, this.L, this.sel, it.k);
      for (const o of KINDS[it.k].opts) if (it[o.k]) s.item[o.k] = it[o.k];
      this.insert(s);
      return;
    }
    const c = clone(it);
    const ref = this.L.editor.itemRef[this.sel] || {};
    if (ref.haz !== undefined && ref.haz >= 0) {
      const h = this.L.hazards[ref.haz], p = this.L.platforms[h.p];
      const lz = h.lz + 2 <= p.sz / 2 - 0.6 ? h.lz + 2 : h.lz - 2;
      Object.assign(c, worldOf(p, 0, lz));
    } else { c.x += 1.5; }
    this.insert({ item: sanitizeItemPos(c), at: this.sel + 1 });
  }
  full() {
    if (this.doc.items.length < MAX_ITEMS) return false;
    this.g.audio.error();
    this.ui.toast(`حداکثر ${fa(MAX_ITEMS)} قطعه در هر مرحله`);
    return true;
  }
  insert(s) {
    this.edit(() => {
      this.doc.items.splice(s.at, 0, s.item);
      if (s.finish) this.doc.items[this.doc.items.length - 1] = s.finish;
      this.sel = s.at;
    }, true);
    const b = this.view.boxes[this.sel];
    if (b) this.view.focus(b.x, this.refY(), b.z);
  }
  // ارتفاع صفحهٔ کار: سکوی انتخابی یا آخرین قطعهٔ مسیر
  refY() {
    const E = this.L.editor;
    let i = this.sel;
    if (i < 0 || this.doc.items[i].k === 'finish') i = E.seq[E.seq.length - 2];
    const it = this.doc.items[i], ref = E.itemRef[i] || {};
    if (ref.grab !== undefined) {
      const g = this.L.grabs[ref.grab];
      return g.type === 'bar' ? g.y - 3.2 : g.type === 'zip' ? g.b.y - 3 : g.y - 6;
    }
    return KINDS[it.k].cat === 'free' ? it.y - 1 : it.y;
  }
  // گذاشتن قطعهٔ آماده در نقطهٔ لمس‌شده (hit = قطعه‌ای که زیر انگشت بود)
  placeAt(k, pt, hit) {
    if (this.full()) return;
    const cat = KINDS[k].cat, E = this.L.editor;
    const it = { k, x: pt.x, y: this.refY(), z: pt.z };
    const hitRef = hit ? E.itemRef[hit.i] || {} : {};
    const hitP = hitRef.plat !== undefined ? this.L.platforms[hitRef.plat] : null;
    if (cat === 'haz' || cat === 'free') {
      if (hitP) { it.x = hit.point.x; it.z = hit.point.z; it.y = hitP.top; }
      if (cat === 'free') it.y += k === 'pu' ? 1.2 : 1;
    } else if (cat === 'grab') it.y += k === 'swing' ? 3.2 : k === 'zip' ? 3 : 6;
    // جهت: از قطعهٔ قبلی رو به جای تازه
    const fin = this.doc.items.length - 1;
    let prev = this.sel >= 0 && this.sel < fin && isRoute(this.doc.items[this.sel].k) ? this.sel : E.seq[E.seq.length - 2];
    const pv = this.doc.items[prev];
    if (!KINDS[k].noRot && Math.hypot(it.x - pv.x, it.z - pv.z) > 0.5) {
      const r = snapYawSteps(Math.atan2(it.x - pv.x, it.z - pv.z));
      if (r) it.r = r;
    }
    this.disarm();
    this.insert({ item: sanitizeItemPos(it), at: isRoute(k) ? prev + 1 : fin });
  }
  arm(k) {
    if (this.armed === k) { this.placeNext(); return; }
    this.armed = k;
    this.renderPalette();
    this.renderHint();
  }
  disarm() {
    this.armed = null;
    this.renderPalette();
    this.renderHint();
  }
  placeNext() {
    const k = this.armed;
    if (!k || this.full()) return;
    this.disarm();
    this.insert(suggestPlacement(this.doc, this.L, this.sel, k));
  }

  // =================== ورودی: لمس، موس، کیبورد ===================
  bindInput() {
    const c = this.g.canvas;
    c.addEventListener('pointerdown', (e) => this.active && this.onDown(e));
    addEventListener('pointermove', (e) => this.active && this.onMove(e));
    addEventListener('pointerup', (e) => this.active && this.onUp(e));
    addEventListener('pointercancel', (e) => this.active && this.onUp(e, true));
    c.addEventListener('wheel', (e) => { if (!this.active) return; e.preventDefault(); this.view.zoom(Math.exp(e.deltaY * 0.0012)); }, { passive: false });
    c.addEventListener('contextmenu', (e) => this.active && e.preventDefault());
    // در فاز capture تا کلیدهای بازی (چت، توقف، پرش) داخل ویرایشگر کار نکنند
    addEventListener('keydown', (e) => this.active && this.onKey(e), true);
  }
  onDown(e) {
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 1) {
      const mouseCam = e.pointerType === 'mouse' && (e.button === 1 || e.button === 2);
      this.gesture = { type: mouseCam ? (e.button === 2 ? 'orbit' : 'pan') : 'pending', id: e.pointerId, sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, hit: mouseCam ? null : this.view.pick(e.clientX, e.clientY) };
      if (this.gesture.type === 'pan') this.beginPan(e.clientX, e.clientY);
    } else if (this.pointers.size === 2) {
      if (this.gesture && this.gesture.type === 'drag') this.endDrag();
      const [a, b] = [...this.pointers.values()];
      this.gesture = { type: 'multi', dist: Math.hypot(a.x - b.x, a.y - b.y), ang: Math.atan2(b.y - a.y, b.x - a.x) };
      this.beginPan((a.x + b.x) / 2, (a.y + b.y) / 2);
    } else this.gesture = { type: 'none' };
  }
  beginPan(x, y) {
    this.panY = this.view.cam.target.y;
    this.panFrom = this.view.planeHit(x, y, this.panY);
  }
  panTo(x, y) {
    if (!this.panFrom) { this.beginPan(x, y); return; }
    const h = this.view.planeHit(x, y, this.panY);
    if (h) this.view.pan(this.panFrom, h);
  }
  onMove(e) {
    const p = this.pointers.get(e.pointerId);
    const G = this.gesture;
    if (!p || !G) return;
    p.x = e.clientX; p.y = e.clientY;
    if (G.type === 'pending' && e.pointerId === G.id && Math.hypot(p.x - G.sx, p.y - G.sy) > 7) {
      if (G.hit) this.beginDrag(G.hit);
      else { G.type = 'pan'; this.beginPan(G.sx, G.sy); }
    }
    if (G.type === 'drag') this.dragTo(p.x, p.y);
    else if (G.type === 'pan') this.panTo(p.x, p.y);
    else if (G.type === 'orbit') { this.view.orbit(-(p.x - G.lx) * 0.006, (p.y - G.ly) * 0.005); G.lx = p.x; G.ly = p.y; }
    else if (G.type === 'multi' && this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y), ang = Math.atan2(b.y - a.y, b.x - a.x);
      if (dist > 10 && G.dist > 10) this.view.zoom(G.dist / dist);
      let da = ang - G.ang;
      if (da > Math.PI) da -= Math.PI * 2;
      if (da < -Math.PI) da += Math.PI * 2;
      this.view.orbit(da, 0);
      G.dist = dist; G.ang = ang;
      this.beginPan((a.x + b.x) / 2, (a.y + b.y) / 2);
    }
  }
  onUp(e, cancel = false) {
    if (!this.pointers.has(e.pointerId)) return;
    const G = this.gesture;
    this.pointers.delete(e.pointerId);
    if (G && G.type === 'pending' && e.pointerId === G.id && !cancel) this.onTap(G.sx, G.sy, G.hit);
    if (G && G.type === 'drag') this.endDrag();
    if (!this.pointers.size) this.endGesture();
    else if (G && G.type === 'multi') this.gesture = { type: 'none' };
  }
  endGesture() {
    if (this.gesture && this.gesture.type === 'drag') this.endDrag();
    this.pointers.clear();
    this.gesture = null;
    this.panFrom = null;
  }
  onTap(x, y, hit) {
    const k = this.armed;
    if (k) {
      const cat = KINDS[k].cat;
      const onPlat = hit && this.L.editor.itemRef[hit.i] && this.L.editor.itemRef[hit.i].plat !== undefined;
      if (hit && !(onPlat && (cat === 'haz' || cat === 'free'))) { this.select(hit.i); return; }
      const pt = hit ? hit.point : this.view.planeHit(x, y, this.refY());
      if (pt) this.placeAt(k, pt, hit);
      return;
    }
    this.select(hit ? hit.i : -1);
  }
  beginDrag(hit) {
    const i = hit.i, it = this.doc.items[i];
    this.select(i);
    const h = this.view.planeHit(this.gesture.sx, this.gesture.sy, it.y);
    if (!h) { this.gesture.type = 'pan'; this.beginPan(this.gesture.sx, this.gesture.sy); return; }
    this.pushUndo();
    const att = this.attachedTo(i).map((j) => ({ j, x: this.doc.items[j].x, z: this.doc.items[j].z }));
    Object.assign(this.gesture, { type: 'drag', i, ox: it.x - h.x, oz: it.z - h.z, x0: it.x, z0: it.z, y0: it.y, bx: it.x, bz: it.z, by: it.y, att, moved: false });
  }
  dragTo(x, y) {
    const G = this.gesture, it = this.doc.items[G.i];
    const h = this.view.planeHit(x, y, G.y0);
    if (!h) return;
    const nx = h.x + G.ox, nz = h.z + G.oz;
    const before = it.x + ',' + it.z;
    it.x = nx; it.z = nz;
    sanitizeItemPos(it);
    if (KINDS[it.k].cat === 'haz') this.sitOnHost(it);
    if (before === it.x + ',' + it.z && !G.moved) return;
    G.moved = true;
    for (const a of G.att) {
      const o = this.doc.items[a.j];
      o.x = a.x + it.x - G.x0; o.z = a.z + it.z - G.z0;
      sanitizeItemPos(o);
    }
    this.dragOff = { x: it.x - G.bx, y: it.y - G.by, z: it.z - G.bz };
    this.view.setSelection(G.i, this.dragOff);
    this.view.setGrid(it.x, this.refY(), it.z);
    this.scheduleRebuild(220);
  }
  endDrag() {
    const G = this.gesture;
    G.type = 'none';
    if (!G.moved) { this.undoS.pop(); return; }
    this.changed();
  }
  onKey(e) {
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (!$('modal').hidden) return;
    e.stopPropagation();
    if (!this.dlg.hidden) { if (e.key === 'Escape') this.closeDialog(); return; }
    const ctrl = e.ctrlKey || e.metaKey, code = e.code;
    let done = true;
    if (ctrl && code === 'KeyZ') this.undo(e.shiftKey);
    else if (ctrl && code === 'KeyY') this.undo(true);
    else if (ctrl && code === 'KeyD') this.duplicateSel();
    else if (ctrl && code === 'KeyS') this.saveLevel();
    else if (e.key === 'Delete' || e.key === 'Backspace') this.removeSel();
    else if (e.key === 'Escape') { if (this.armed) this.disarm(); else this.select(-1); }
    else if (e.key.startsWith('Arrow') && this.item) {
      // جهت‌ها نسبت به دوربین، روی محور نزدیک‌تر شبکه
      const step = e.shiftKey ? 2 : 0.5, yaw = this.view.cam.yaw;
      let fx = Math.sin(yaw), fz = Math.cos(yaw);
      if (Math.abs(fx) > Math.abs(fz)) { fx = Math.sign(fx); fz = 0; } else { fz = Math.sign(fz); fx = 0; }
      const [dx, dz] = { ArrowUp: [fx, fz], ArrowDown: [-fx, -fz], ArrowLeft: [fz, -fx], ArrowRight: [-fz, fx] }[e.key];
      this.moveSel(dx * step, 0, dz * step);
    } else if (code === 'KeyQ') this.rotateSel(1);
    else if (code === 'KeyE') this.rotateSel(-1);
    else if (code === 'PageUp' || code === 'KeyR') this.moveSel(0, 0.5, 0);
    else if (code === 'PageDown' || code === 'KeyF') this.moveSel(0, -0.5, 0);
    else done = false;
    if (done) e.preventDefault();
  }

  // =================== رابط کاربری ویرایشگر ===================
  buildEditorUI() {
    const root = (this.root = el('section', 'screen'));
    root.id = 'editorScreen';
    this.lblLayer = el('div', 'editor-labels');
    const top = el('div', 'editor-top editor-bar');
    const g1 = el('div', 'editor-grp'), g2 = el('div', 'editor-grp');
    this.nameBtn = btn('editor-name', '', 'نام، محیط و سختی مرحله', () => { this.ui.click(); this.settingsDialog(); });
    this.nameBtn.id = 'editorName';
    this.statusBtn = btn('editor-status', '', 'وضعیت قابل رد شدن', () => { this.ui.click(); this.toggleIssues(); });
    this.statusBtn.id = 'editorStatus';
    g1.append(
      Object.assign(btn('editor-ib', '✕', 'خروج از سازنده', () => { this.ui.click(); this.requestExit(); }), { id: 'editorExit' }),
      this.nameBtn, this.statusBtn,
    );
    this.undoBtn = Object.assign(btn('editor-ib', '↶', 'برگرداندن (Ctrl+Z)', () => { this.ui.click(); this.undo(); }), { id: 'editorUndo' });
    this.redoBtn = Object.assign(btn('editor-ib', '↷', 'دوباره (Ctrl+Y)', () => { this.ui.click(); this.undo(true); }), { id: 'editorRedo' });
    g2.append(
      this.undoBtn, this.redoBtn,
      Object.assign(btn('editor-ib', '🎥', 'زاویهٔ دوربین (بالا / کج)', () => { this.ui.click(); this.cyclePitch(); }), { id: 'editorCam' }),
      Object.assign(btn('btn small primary editor-act', '▶ تست', 'امتحان مرحله', () => { this.ui.click(); this.test(); }), { id: 'editorTest' }),
      Object.assign(btn('btn small editor-act', '💾 ذخیره', 'ذخیره در مراحل من', () => { this.ui.click(); this.saveLevel(); }), { id: 'editorSave' }),
      Object.assign(btn('btn small editor-act', '🔗 اشتراک', 'کد متنی برای دوستان', () => { this.ui.click(); this.shareCurrent(); }), { id: 'editorShare' }),
    );
    top.append(g1, g2);
    this.issEl = el('div', 'editor-issues editor-bar');
    this.issEl.id = 'editorIssues';
    this.issEl.hidden = true;
    this.inspEl = el('div', 'editor-insp editor-bar');
    this.inspEl.id = 'editorInsp';
    this.inspEl.hidden = true;
    this.hintEl = el('div', 'editor-hint editor-bar');
    this.hintEl.id = 'editorHint';
    this.hintEl.hidden = true;
    this.palEl = el('div', 'editor-pal editor-bar');
    this.palEl.id = 'editorPal';
    this.palEl.setAttribute('role', 'toolbar');
    this.palEl.setAttribute('aria-label', 'قطعه‌ها');
    for (const k of PALETTE) {
      const K = KINDS[k];
      const b = btn('editor-pbtn', `<span aria-hidden="true">${K.icon}</span><small>${K.name}</small>`, `گذاشتن ${K.name}`, () => { this.ui.click(); this.arm(k); });
      b.dataset.k = k;
      this.palEl.appendChild(b);
    }
    root.append(this.lblLayer, top, this.issEl, this.inspEl, this.hintEl, this.palEl);
    $('screens').appendChild(root);
    this.labels = [];
  }
  renderAll() {
    this.renderTop();
    this.renderStatus();
    this.renderPalette();
    this.renderHint();
    this.renderSelection();
  }
  renderTop() {
    if (!this.root) return;
    this.nameBtn.textContent = `✎ ${this.doc.name}`;
    this.undoBtn.disabled = !this.undoS.length;
    this.redoBtn.disabled = !this.redoS.length;
  }
  renderStatus() {
    if (!this.root) return;
    const s = this.checkState, b = this.statusBtn;
    b.className = `editor-status ${s === 'ok' ? 'ok' : s === 'bad' ? 'bad' : ''}`;
    b.textContent = s === 'ok' ? '✓ قابل رد شدن' : s === 'bad' ? `⚠ ${fa(this.issues.length)} مشکل` : '⏳ بررسی…';
  }
  toggleIssues(force) {
    const show = force ?? this.issEl.hidden;
    this.issEl.hidden = !show;
    if (show) this.renderIssues();
  }
  renderIssues() {
    const box = this.issEl;
    box.innerHTML = '';
    if (!this.issues.length) {
      box.appendChild(btn('ok', this.checkState === 'ok' ? '✓ همهٔ پرش‌ها با فیزیک واقعی بازیکن امتحان شدند و قابل رد شدن‌اند.' : '⏳ در حال بررسی پرش‌ها…', '', () => this.toggleIssues(false)));
      return;
    }
    for (const is of this.issues.slice(0, 30)) {
      const b = btn('', `⚠ ${escapeHtml(is.msg)}`, '', () => {
        const i = is.items[0];
        if (i === undefined || i >= this.doc.items.length) return;
        this.select(i);
        const bx = this.view.boxes[i];
        if (bx) this.view.focus(bx.x, bx.y, bx.z);
      });
      box.appendChild(b);
    }
  }
  renderErrors() {
    const set = new Set();
    for (const is of this.issues || []) for (const i of is.items.slice(0, 2)) if (i < this.doc.items.length) set.add(i);
    this.errSet = set;
    this.view.setErrors([...set]);
    this.syncLabels();
  }
  renderPalette() {
    if (!this.root) return;
    for (const b of this.palEl.children) b.classList.toggle('armed', b.dataset.k === this.armed);
  }
  renderHint() {
    const h = this.hintEl, k = this.armed;
    if (!k) { if (!this.tip) h.hidden = true; return; }
    this.tip = null;
    const K = KINDS[k], cat = K.cat;
    const where = cat === 'haz' ? 'روی یک سکوی چهارگوش بزن' : cat === 'free' ? 'روی یک سکو یا هر جای صحنه بزن' : 'روی صحنه بزن تا همان‌جا گذاشته شود';
    h.innerHTML = '';
    h.append(
      el('span', '', `${K.icon} <b>${K.name}</b>: ${where}`),
      btn('btn small primary', '➕ بعد از قطعهٔ انتخابی', 'گذاشتن بعد از قطعهٔ انتخابی', () => { this.ui.click(); this.placeNext(); }),
      btn('btn small ghost', '✕', 'لغو', () => { this.ui.click(); this.disarm(); }),
    );
    h.hidden = false;
  }
  showTip(text) {
    this.tip = text;
    const h = this.hintEl;
    h.innerHTML = '';
    h.append(el('span', '', `💡 ${text}`), btn('btn small ghost', '✕', 'بستن راهنما', () => { this.tip = null; h.hidden = true; }));
    h.hidden = false;
  }
  renderSelection() {
    if (!this.root || !this.view) return;
    const it = this.item, insp = this.inspEl;
    this.view.setSelection(this.sel, this.dragOff && this.gesture && this.gesture.type === 'drag' ? this.dragOff : null);
    const gp = it ? this.view.boxes[this.sel] : null;
    if (gp) this.view.setGrid(gp.x, this.refY(), gp.z);
    else { const st = this.L.platforms[this.L.platforms.length - 2] || this.L.platforms[0]; this.view.setGrid(st.x, st.top, st.z); }
    if (!it) { insp.hidden = true; return; }
    const K = KINDS[it.k], E = this.L.editor;
    const q = E.seq.indexOf(this.sel);
    const n = this.doc.items.length;
    insp.innerHTML = '';
    const head = el('div', 'editor-insp-head');
    head.innerHTML = `${K.icon} ${K.name}${q > 0 && q < E.seq.length - 1 ? ` <span>«${fa(q)}»</span>` : ''}<small>ارتفاع ${fnum(it.y)} متر</small>`;
    insp.appendChild(head);
    const ib = (txt, label, fn, dis = false) => { const b = btn('editor-ib', txt, label, () => { this.ui.click(); fn(); }); b.disabled = dis; insp.appendChild(b); return b; };
    const onHost = K.cat === 'haz';
    ib('⬆', 'بالاتر (نیم متر)', () => this.moveSel(0, 0.5, 0), onHost);
    ib('⬇', 'پایین‌تر (نیم متر)', () => this.moveSel(0, -0.5, 0), onHost);
    ib('⟲', 'چرخش ۱۵ درجه', () => this.rotateSel(1), !!K.noRot);
    ib('⟳', 'چرخش ۱۵ درجه برعکس', () => this.rotateSel(-1), !!K.noRot);
    ib('▶', 'یک قدم زودتر در مسیر', () => this.reorder(-1), K.fixed || this.sel <= 1);
    ib('◀', 'یک قدم دیرتر در مسیر', () => this.reorder(1), K.fixed || this.sel >= n - 2);
    ib('⧉', 'کپی (Ctrl+D)', () => this.duplicateSel(), !!K.fixed);
    ib('🗑', 'حذف (Delete)', () => this.removeSel(), !!K.fixed);
    for (const o of K.opts) {
      const chip = btn('editor-chip', `${o.label}: <b>${o.names[it[o.k] | 0]}</b>`, `${o.label} (بزن تا عوض شود)`, () => { this.ui.click(); this.cycleOpt(o.k); });
      insp.appendChild(chip);
    }
    insp.hidden = false;
  }
  cyclePitch() {
    const c = this.view.cam;
    let k = PITCHES.findIndex((p) => Math.abs(p - c.pitch) < 0.05);
    k = (k + 1) % PITCHES.length;
    c.pitch = PITCHES[k];
    this.view.apply();
  }
  settingsDialog() {
    const doc = this.doc;
    const name = el('input');
    name.type = 'text';
    name.maxLength = NAME_MAX;
    name.value = doc.name;
    name.setAttribute('aria-label', 'نام مرحله');
    name.placeholder = 'نام مرحله';
    let theme = doc.theme, d = doc.d;
    const themes = el('div', 'editor-themes');
    const drawThemes = () => {
      themes.innerHTML = '';
      for (const t of THEMES) themes.appendChild(btn(t.id === theme ? 'on' : '', escapeHtml(t.name), t.name, () => { theme = t.id; drawThemes(); }));
    };
    drawThemes();
    const lbl = el('label');
    const rng = el('input');
    rng.type = 'range'; rng.min = '0'; rng.max = '1'; rng.step = '0.05'; rng.value = String(d);
    rng.setAttribute('aria-label', 'سختی رقبا');
    const showD = () => { lbl.textContent = `سرعت و مهارت رقبا: ${fa(Math.round(d * 100))}٪`; };
    rng.oninput = () => { d = +rng.value; showD(); };
    showD();
    this.dialog('نام، محیط و سختی', [name, el('label', '', 'محیط'), themes, lbl, rng], [
      { label: 'تأیید', cls: 'primary', onClick: () => {
        const nm = cleanName(name.value) || doc.name;
        if (nm === doc.name && theme === doc.theme && d === doc.d) return;
        this.edit(() => { doc.name = nm; doc.theme = theme; doc.d = d; });
      } },
      { label: 'بی‌خیال', cls: 'ghost' },
    ]);
  }

  // ---------- برچسب شمارهٔ قطعه‌ها روی صحنه ----------
  syncLabels() {
    if (!this.root || !this.L) return;
    const E = this.L.editor, want = [];
    E.seq.forEach((i, q) => want.push({ i, text: q === 0 ? 'شروع' : q === E.seq.length - 1 ? 'پایان' : fa(q), edge: q === 0 || q === E.seq.length - 1 }));
    for (const i of this.errSet || []) if (E.seq.indexOf(i) < 0) want.push({ i, text: '!' });
    while (this.labels.length > want.length) this.labels.pop().el.remove();
    while (this.labels.length < want.length) { const e = el('div', 'editor-lbl'); this.lblLayer.appendChild(e); this.labels.push({ el: e }); }
    want.forEach((w, k) => {
      const L = this.labels[k];
      L.i = w.i;
      if (L.text !== w.text) { L.el.textContent = w.text; L.text = w.text; }
      L.edge = w.edge;
    });
    this.renderLabelsClass();
  }
  renderLabelsClass() {
    for (const L of this.labels || []) {
      const cls = `editor-lbl${L.edge ? ' edge' : ''}${this.errSet && this.errSet.has(L.i) ? ' bad' : ''}${L.i === this.sel ? ' sel' : ''}`;
      if (L.el.className !== cls) L.el.className = cls;
    }
  }
  placeLabels() {
    const out = this._lp || (this._lp = {});
    const drag = this.gesture && this.gesture.type === 'drag' ? this.gesture.i : -1;
    for (const L of this.labels) {
      const b = this.view.boxes[L.i];
      if (!b) continue;
      const off = L.i === drag && this.dragOff ? this.dragOff : null;
      this.view.project(b.x + (off ? off.x : 0), b.y + b.sy / 2 + 0.9 + (off ? off.y : 0), b.z + (off ? off.z : 0), out);
      const tr = out.vis ? `translate(${out.x.toFixed(1)}px,${out.y.toFixed(1)}px) translate(-50%,-100%)` : '';
      if (L.tr !== tr) {
        L.tr = tr;
        L.el.style.display = out.vis ? '' : 'none';
        if (out.vis) L.el.style.transform = tr;
      }
    }
  }
}

function newId() {
  return 'L' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
}
function dateFa(t) {
  if (!t) return '';
  try { return new Date(t).toLocaleDateString('fa-IR'); } catch (e) { return ''; }
}
