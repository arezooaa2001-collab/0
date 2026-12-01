// حالت داستانی «سرزمین اوج»: پنج فصل در پنج شهر خیالی ایرانی، هر فصل پنج مرحله و یک رویارویی پایانی،
// میان‌پردهٔ سینمایی پیش از هر فصل و پیش و پس از رویارویی، و جایزهٔ پایان فصل (سکه، لباس، آیتم).
// API: game.story = { open(), play(ci, li, withCine), progress(), chapters, cutscene }
// پیشرفت: save.data.story = { chapter, level, done: ['ch1:0', …], stars: { 'ch1:0': 2 }, rewarded: ['ch1'] }
// موسیقی: محیط‌هایی که music دارند (شهرهای ایرانی و محیط‌های فصل) تم «persia» را می‌گیرند (روکش audio.setTheme).
import { THEMES, EVENT_THEMES, OUTFITS } from './config.js';
import { STORY_CHAPTERS } from './story-data.js';
import { storyLevelDef, makeStoryLevel, levelKey, BOSS, LEVELS_PER_CHAPTER } from './story-levels.js';
import { StoryBoss } from './story-boss.js';
import { Cutscene, storyCard } from './story-cutscene.js';
import { grantReward } from './progression-logic.js';
import { fa, faNum, escapeHtml } from './util.js';

const $ = (id) => document.getElementById(id);
const THEME_BY_ID = Object.fromEntries(THEMES.map((t) => [t.id, t]));
const MUSIC = Object.fromEntries([...THEMES, ...EVENT_THEMES].filter((t) => t.music).map((t) => [t.id, t.music]));
const N = STORY_CHAPTERS.length;
const MAX_STARS = N * LEVELS_PER_CHAPTER * 3;

export function install(game) {
  const st = new Story(game);
  game.story = {
    open: () => st.open(),
    play: (ci, li, withCine = true) => st.play(ci, li, withCine),
    progress: () => st.prog,
    chapters: STORY_CHAPTERS,
    get cutscene() { return st.cine && st.cine.active ? st.cine : null; },
  };
}

class Story {
  constructor(game) {
    this.g = game;
    this.cur = null; // { ci, li } مرحلهٔ داستانیِ در حال اجرا
    this.boss = null;
    this.cine = null;
    this.card = null;
    const a = game.audio;
    if (a && a.setTheme) {
      const set = a.setTheme.bind(a);
      a.setTheme = (id) => set(MUSIC[id] || id);
    }
    const st = document.createElement('style');
    st.id = 'story-style';
    st.textContent = CSS;
    document.head.appendChild(st);
    this.body = game.ui.addScreen('story', '📜 داستان', { wide: true });
    this.btn = game.ui.menuButton('btnStory', '📜 داستان', () => this.open());
    game.on('prepare', (L, extra) => { this.cur = extra && extra.kind === 'story' && extra.story ? extra.story : null; this.justDone = null; });
    game.on('levelLoaded', (L) => this.onLevelLoaded(L));
    game.on('raceStart', () => this.onRaceStart());
    game.on('finishing', (ctx) => this.onFinishing(ctx));
    game.on('finish', (ctx) => this.onFinish(ctx));
    game.on('results', (ctx, res) => this.onResults(ctx, res));
    game.on('leave', () => { this.cur = null; this.closeCard(); });
    const back = game.onBack.bind(game);
    game.onBack = () => {
      if (this.cine && this.cine.active) { this.cine.finish(); return true; }
      if (this.card) { this.closeCard(); return true; }
      return back();
    };
  }
  get save() { return this.g.save; }
  // save.data با بازنشانی یا وارد کردن کد عوض می‌شود؛ هر بار با پیش‌فرض‌ها خوانده می‌شود
  get prog() {
    const d = this.save.data;
    const s = d.story && typeof d.story === 'object' ? d.story : (d.story = {});
    if (!Array.isArray(s.done)) s.done = [];
    if (!s.stars || typeof s.stars !== 'object') s.stars = {};
    if (!Array.isArray(s.rewarded)) s.rewarded = [];
    s.chapter = Math.min(N - 1, Math.max(0, s.chapter | 0));
    s.level = Math.min(BOSS, Math.max(0, s.level | 0));
    return s;
  }
  done(ci, li) { return this.prog.done.includes(levelKey(ci, li)); }
  chapterDone(ci) { return this.done(ci, BOSS); }
  chapterOpen(ci) { return ci === 0 || this.chapterDone(ci - 1); }
  unlocked(ci, li) { return this.chapterOpen(ci) && (li === 0 || this.done(ci, li - 1)); }
  // اولین مرحلهٔ انجام‌نشدهٔ فصل (یا مرحلهٔ اول اگر همه انجام شده)
  resumeLevel(ci) {
    for (let li = 0; li < LEVELS_PER_CHAPTER; li++) if (!this.done(ci, li)) return li;
    return 0;
  }
  stars(ci, li) { return this.prog.stars[levelKey(ci, li)] || 0; }
  chapterStars(ci) { let n = 0; for (let li = 0; li < LEVELS_PER_CHAPTER; li++) n += this.stars(ci, li); return n; }

  // ---------- شروع مرحله ----------
  play(ci, li, withCine = true) {
    const g = this.g, ch = STORY_CHAPTERS[ci];
    if (!ch || !this.unlocked(ci, li)) return false;
    const def = storyLevelDef(ci, li), p = this.prog;
    p.chapter = ci;
    p.level = li;
    this.save.save();
    this.closeCard();
    const lab = this.save.data.settings.lab;
    const flags = { moves: lab.moves !== false, shortcuts: lab.shortcuts !== false, powerups: lab.powerups !== false, mechanics: lab.mechanics !== false };
    g.startLevel(def.level, {
      kind: 'story', noProgress: true, mode: def.mode, story: { ci, li },
      makeL: () => makeStoryLevel(ci, li, flags),
      modeLabel: `📜 ${def.name}`,
      hudLabel: `${ch.cityName} · ${li === BOSS ? '⚔️' : `${fa(li + 1)} از ${fa(BOSS)}`}`,
      next: () => this.next(),
    });
    const lines = li === 0 ? ch.intro : li === BOSS ? ch.boss.intro : null;
    if (withCine && lines) {
      const boss = li === BOSS ? ch.boss : null;
      this.cutscene({
        title: boss ? `${boss.icon} ${boss.name}` : ch.title,
        subtitle: boss ? 'رویارویی پایانی' : `${ch.icon} ${ch.cityName}`,
        lines, boss: boss && this.boss,
      });
    }
    return true;
  }
  next() {
    const c = this.cur;
    if (!c) return this.g.toMenu();
    if (c.li < BOSS) return this.play(c.ci, c.li + 1);
    if (c.ci + 1 < N) return this.play(c.ci + 1, 0);
    this.g.toMenu();
    this.open();
  }
  cutscene(opts) {
    if (this.cine && this.cine.active) this.cine.finish();
    this.cine = new Cutscene(this.g, opts).start();
    return this.cine;
  }

  // ---------- رویارویی پایانی ----------
  // Extras برای هر L.boss ربات معمولی می‌سازد؛ در داستان، نسخهٔ همان فصل جایش می‌نشیند و تا شروع مسابقه کنار می‌ماند
  // (تا پیام عمومی ربات در go() نیاید؛ پیام خودش را در start() می‌دهد)
  onLevelLoaded(L) {
    const g = this.g;
    if (this.boss && !this.boss.disposed && g.extras.boss !== this.boss) this.boss.dispose();
    this.boss = null;
    const ex = g.levelExtra;
    if (!L.boss || !ex || ex.kind !== 'story' || !g.extras.boss) return;
    g.extras.boss.dispose();
    g.extras.boss = null;
    this.boss = new StoryBoss(g, L);
  }
  onRaceStart() {
    if (!this.boss || this.boss.disposed || !this.cur) return;
    this.g.extras.boss = this.boss;
    this.boss.start();
  }

  // ---------- پایان مرحله ----------
  onFinishing(ctx) {
    if (ctx.kind !== 'story' || !this.cur) return;
    const { ci, li } = this.cur, ch = STORY_CHAPTERS[ci], p = this.prog;
    ctx.modeLabel = `📜 ${ch.cityName}`;
    if (ctx.lose) return;
    const key = levelKey(ci, li);
    const first = !p.done.includes(key);
    if (first) p.done.push(key);
    this.justDone = { ci, li, first, reward: null };
    if (li === BOSS) {
      ctx.title = ch.boss.type === 'collapse' ? '🌉 پل سرپا ماند!' : `${ch.boss.icon} ${ch.boss.name} آرام گرفت!`;
      if (!p.rewarded.includes(ch.id)) this.justDone.reward = this.grantChapter(ci);
      ctx.lines.push(`✨ اخگر ${['یکم', 'دوم', 'سوم', 'چهارم', 'پنجم'][ci]} روشن شد!`);
    } else ctx.title = `گامی به سوی اخگر (${fa(li + 1)} از ${fa(BOSS)})`;
    const nx = li < BOSS ? storyLevelDef(ci, li + 1).name : ci + 1 < N ? STORY_CHAPTERS[ci + 1].cityName : null;
    if (nx) ctx.lines.push(`📜 بعدی: «${escapeHtml(nx)}»${li === BOSS - 1 ? ' — رویارویی پایانی!' : ''}`);
    else { ctx.lines.push('🏆 داستان سرزمین اوج را تمام کردی!'); ctx.noNext = true; }
    p.chapter = li < BOSS ? ci : Math.min(N - 1, ci + 1);
    p.level = li < BOSS ? li + 1 : 0;
    this.save.save();
  }
  onFinish(ctx) {
    if (ctx.kind !== 'story' || !this.cur || ctx.lose || !ctx.summary) return;
    const key = levelKey(this.cur.ci, this.cur.li), p = this.prog;
    const n = (ctx.summary.stars || []).filter(Boolean).length;
    if (n > (p.stars[key] || 0)) { p.stars[key] = n; this.save.save(); }
  }
  onResults(ctx, res) {
    if (ctx.kind !== 'story' || !this.cur) return;
    const { ci, li } = this.cur, ch = STORY_CHAPTERS[ci], ui = this.g.ui;
    const lv = $('resLevel');
    if (lv) lv.textContent = `${ch.title} · ${storyLevelDef(ci, li).name}`;
    ui.resultButton('📜 داستان', () => { this.g.toMenu(); this.open(); });
    const jd = this.justDone;
    if (!jd || jd.li !== BOSS) return;
    const outro = () => this.cutscene({ title: `✨ ${ch.cityName} دوباره روشن شد`, subtitle: ch.title, lines: ch.outro, onDone: jd.reward ? () => this.chapterCard(ci, jd.reward) : null });
    if (jd.reward) outro();
    else ui.resultButton('🎬 پایان فصل', outro);
  }

  // جایزهٔ پایان فصل (فقط بار اول): سکه و آیتم از grantReward، لباس انحصاری به owned.outfits
  grantChapter(ci) {
    const ch = STORY_CHAPTERS[ci], r = ch.reward, d = this.save.data, p = this.prog;
    p.rewarded.push(ch.id);
    const text = grantReward(this.g, { coins: r.coins, cosmetic: r.cosmetic, dupCoins: 200 });
    const own = (d.owned.outfits = Array.isArray(d.owned.outfits) ? d.owned.outfits : ['default']);
    const outfit = OUTFITS.find((o) => o.id === r.outfit);
    if (outfit && !own.includes(outfit.id)) own.push(outfit.id);
    this.save.stat('storyChapters', 1);
    this.save.save();
    if (this.g.cosmetics && this.g.cosmetics.refresh) this.g.cosmetics.refresh();
    return { text, outfit, title: r.title };
  }
  chapterCard(ci, rw) {
    const ch = STORY_CHAPTERS[ci], g = this.g, last = ci + 1 >= N;
    const lines = [`🎁 ${escapeHtml(rw.text)}`];
    if (rw.outfit) lines.push(`👕 لباس انحصاری «${escapeHtml(rw.outfit.name)}» <span class="story-sw">${['shirt', 'pants', 'accent'].map((k) => `<i style="background:${rw.outfit.colors[k]}"></i>`).join('')}</span>`);
    lines.push(`🏅 لقب تازه: «${escapeHtml(rw.title)}»`);
    const buttons = [];
    if (rw.outfit) buttons.push({ label: '👕 همین حالا بپوش', keep: true, onClick: (b) => { this.save.s.outfit = rw.outfit.id; this.save.save(); g.applyOutfit(); b.disabled = true; b.textContent = 'پوشیدی ✔'; } });
    if (!last) buttons.push({ label: `▶ فصل بعد: ${STORY_CHAPTERS[ci + 1].cityName}`, primary: true, onClick: () => this.play(ci + 1, 0) });
    buttons.push({ label: 'ادامه', onClick: () => (this.card = null) });
    g.audio.levelUp && g.audio.levelUp();
    this.card = storyCard(g, { title: last ? '🏆 داستان تمام شد!' : `🎉 ${ch.title.split(':')[0]} تمام شد`, sub: last ? 'هر پنج اخگر روشن شد و چراغ بزرگ اوج دوباره کامل است.' : `${ch.cityName} دوباره می‌درخشد.`, lines, buttons });
  }
  closeCard() {
    if (this.card) { this.card.close(); this.card = null; }
  }

  // ---------- صفحهٔ داستان ----------
  open() {
    this.render();
    this.g.ui.show('story');
  }
  render() {
    const p = this.prog;
    let stars = 0, chapters = 0;
    for (let ci = 0; ci < N; ci++) { stars += this.chapterStars(ci); if (this.chapterDone(ci)) chapters++; }
    const b = this.body;
    b.innerHTML = `<p class="note">پنج شهر خیالی، پنج اخگر خاموش. از روی بام‌ها، بادگیرها، بازارها، پل‌ها و باغ‌ها بدو تا نور را به سرزمین اوج برگردانی. هر فصل پنج مرحله و یک رویارویی پایانی دارد.</p>
      <div class="pills story-pills"><span class="pill">📜 <b>${fa(chapters)}</b><small>از ${fa(N)} فصل</small></span><span class="pill">⭐ <b>${fa(stars)}</b><small>از ${fa(MAX_STARS)}</small></span></div>
      <div class="story-chapters"></div>`;
    const list = b.querySelector('.story-chapters');
    STORY_CHAPTERS.forEach((ch, ci) => list.appendChild(this.chapterEl(ch, ci, p)));
  }
  chapterEl(ch, ci, p) {
    const open = this.chapterOpen(ci), done = this.chapterDone(ci), th = THEME_BY_ID[ch.themeId];
    const [num, name] = ch.title.split(':');
    const el = document.createElement('article');
    el.className = `story-ch${open ? '' : ' locked'}${done ? ' done' : ''}`;
    el.style.setProperty('--sky1', th.sky.top);
    el.style.setProperty('--sky2', th.sky.horizon);
    const outfit = OUTFITS.find((o) => o.id === ch.reward.outfit);
    const rw = [`🪙 ${faNum(ch.reward.coins)}`, outfit ? `👕 ${outfit.name}` : '', ch.reward.cosmetic && this.g.cosmetics && this.g.cosmetics.looks && this.g.cosmetics.looks.byId[ch.reward.cosmetic] ? `🎁 ${this.g.cosmetics.looks.byId[ch.reward.cosmetic].name}` : ''].filter(Boolean).join(' · ');
    el.innerHTML = `<header class="story-ch-head"><span class="story-ch-ico" aria-hidden="true">${open ? ch.icon : '🔒'}</span><div><small>${escapeHtml(num)}</small><h3>${escapeHtml(ch.cityName)}</h3><p>${escapeHtml(name.trim())}</p></div><span class="story-ch-stars">${done ? '✅ ' : ''}⭐ ${fa(this.chapterStars(ci))}/${fa(LEVELS_PER_CHAPTER * 3)}</span></header>
      <div class="story-ch-body"><p class="story-ch-blurb">${escapeHtml(open ? ch.blurb : 'بعد از تمام کردن فصل قبل باز می‌شود.')}</p><div class="story-lv-row"></div>
      <div class="story-ch-foot"><span class="story-rw">${p.rewarded.includes(ch.id) ? '✔ جایزه گرفته شد' : `جایزه: ${escapeHtml(rw)}`}</span><span class="story-acts"></span></div></div>`;
    const row = el.querySelector('.story-lv-row');
    const resume = this.resumeLevel(ci);
    for (let li = 0; li < LEVELS_PER_CHAPTER; li++) {
      const def = storyLevelDef(ci, li), ok = this.unlocked(ci, li), d = this.done(ci, li), s = this.stars(ci, li);
      const bt = document.createElement('button');
      bt.type = 'button';
      bt.className = `story-lv${d ? ' done' : ''}${ok && li === resume && !done ? ' cur' : ''}${li === BOSS ? ' boss' : ''}`;
      bt.disabled = !ok;
      bt.innerHTML = `${li === BOSS ? ch.boss.icon : fa(li + 1)}${d ? `<i aria-hidden="true">${'★'.repeat(s)}${'☆'.repeat(3 - s)}</i>` : ''}`;
      bt.title = def.name;
      bt.setAttribute('aria-label', `${li === BOSS ? 'رویارویی پایانی' : `مرحلهٔ ${fa(li + 1)}`}: ${def.name}${ok ? '' : ' (قفل)'}${d ? ` · ${fa(s)} ستاره` : ''}`);
      bt.onclick = () => { this.g.ui.click(); this.play(ci, li); };
      row.appendChild(bt);
    }
    const acts = el.querySelector('.story-acts');
    if (open) {
      const go = document.createElement('button');
      go.type = 'button';
      go.className = 'btn small primary';
      go.textContent = done ? '↻ از اول' : this.done(ci, 0) ? '▶ ادامه' : '▶ شروع';
      go.onclick = () => { this.g.ui.click(); this.play(ci, done ? 0 : resume); };
      acts.appendChild(go);
    }
    return el;
  }
}

const CSS = `
.story-cine{position:absolute;inset:0;opacity:0;transition:opacity .35s;user-select:none;-webkit-user-select:none;touch-action:none;cursor:pointer}
.story-cine.on{opacity:1}
.story-bar{position:absolute;left:0;right:0;height:0;background:#000;transition:height .6s cubic-bezier(.2,.8,.2,1);pointer-events:none}
.story-bar.top{top:0}.story-bar.bot{bottom:0}
.story-cine.on .story-bar{height:9vh}
.story-title{position:absolute;inset:0;display:grid;place-content:center;text-align:center;gap:8px;padding:0 16px;text-shadow:0 4px 24px rgba(0,0,0,.7);animation:story-fade 3.2s ease both;pointer-events:none}
.story-title small{font-size:17px;color:var(--gold);font-weight:800}
.story-title b{font-size:clamp(26px,5.4vw,46px);font-weight:900;line-height:1.4}
.story-orn{color:var(--gold);letter-spacing:10px;opacity:.85}
.story-box{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(9vh + 12px);width:min(760px,calc(100% - 32px));box-sizing:border-box;display:flex;gap:14px;align-items:flex-start;padding:14px 16px 18px;background:linear-gradient(180deg,rgba(16,13,38,.88),rgba(8,7,20,.94));border:1px solid rgba(255,201,61,.38);border-radius:18px;box-shadow:0 18px 50px rgba(0,0,0,.5)}
.story-box.story-in{animation:story-up .35s ease both}
.story-face{flex:none;width:58px;height:58px;border-radius:50%;display:grid;place-items:center;font-size:30px;background:radial-gradient(circle at 35% 30%,rgba(255,255,255,.55),transparent 58%),var(--c,#ffc94a);box-shadow:0 0 0 3px rgba(255,255,255,.16),0 0 20px var(--c,#ffc94a)}
.story-say{flex:1;min-width:0}
.story-who{display:block;font-size:15px;font-weight:900;margin-bottom:4px}
.story-text{margin:0;font-size:16px;line-height:1.95;min-height:3.9em}
.story-more{position:absolute;left:14px;bottom:8px;color:var(--gold);opacity:0;pointer-events:none}
.story-box.done .story-more{animation:story-blink 1s infinite}
.story-skip{position:absolute;top:calc(9vh + 10px);left:max(16px,env(safe-area-inset-left));min-height:40px}
.story-count{position:absolute;top:calc(9vh + 20px);right:max(16px,env(safe-area-inset-right));color:var(--ink-2);font-size:13px;font-weight:800;pointer-events:none}
body.story-cine-on #hud,body.story-cine-on #touch,body.story-cine-on #skipBtn,body.story-cine-on #results,body.story-cine-on #toasts,body.story-cine-on #hint{visibility:hidden}
@keyframes story-up{from{opacity:0;transform:translate(-50%,14px)}to{opacity:1;transform:translate(-50%,0)}}
@keyframes story-fade{0%{opacity:0;transform:scale(.96)}18%{opacity:1;transform:none}82%{opacity:1}100%{opacity:0}}
@keyframes story-blink{50%{opacity:.2}0%,100%{opacity:1}}
@media (max-width:560px){.story-face{width:46px;height:46px;font-size:24px}.story-text{font-size:15px}.story-box{padding:12px 12px 16px;gap:10px}}
.story-card-wrap{background:rgba(4,3,12,.5)}
.story-card{text-align:center;border-color:rgba(255,201,61,.4)}
.story-card-orn{font-size:34px;color:var(--gold);text-shadow:0 0 24px var(--gold)}
.story-card-sub{font-size:14px}
.story-card-list{list-style:none;margin:4px 0;padding:0;display:grid;gap:8px;text-align:right}
.story-card-list li{background:rgba(255,255,255,.05);border:1px solid var(--line);border-radius:12px;padding:9px 12px;font-weight:700;font-size:14px;line-height:1.7}
.story-sw{display:inline-flex;gap:3px;vertical-align:middle;margin-inline-start:6px}.story-sw i{width:14px;height:14px;border-radius:4px;display:inline-block}
.story-card-btns{display:grid;gap:8px}
.story-pills{justify-content:center}
.story-chapters{display:grid;gap:12px}
.story-ch{border:1px solid var(--line);border-radius:18px;overflow:hidden;background:rgba(255,255,255,.035)}
.story-ch.done{border-color:rgba(77,255,138,.35)}
.story-ch.locked{opacity:.6}
.story-ch.locked .story-ch-head{filter:grayscale(.7)}
.story-ch-head{display:flex;gap:12px;align-items:center;padding:14px;background:linear-gradient(135deg,var(--sky1),var(--sky2));text-shadow:0 2px 8px rgba(0,0,0,.5)}
.story-ch-ico{font-size:34px;flex:none}
.story-ch-head small{font-size:12px;font-weight:800;opacity:.92}
.story-ch-head h3{margin:0;font-size:19px;font-weight:900}
.story-ch-head p{margin:0;font-size:13px;opacity:.92}
.story-ch-stars{margin-inline-start:auto;flex:none;background:rgba(0,0,0,.35);border-radius:999px;padding:5px 10px;font-size:13px;font-weight:800;white-space:nowrap}
.story-ch-body{padding:12px 14px 14px;display:grid;gap:10px}
.story-ch-blurb{margin:0;color:var(--ink-2);font-size:13.5px;line-height:1.8}
.story-lv-row{display:flex;gap:8px}
.story-lv{flex:1 1 0;min-width:0;max-width:56px;height:48px;border-radius:14px;border:1px solid var(--line);background:rgba(255,255,255,.05);font-weight:900;font-size:17px;position:relative;font-variant-numeric:tabular-nums}
.story-lv:hover:not(:disabled){background:rgba(255,255,255,.12)}
.story-lv.done{border-color:rgba(77,255,138,.5);background:rgba(77,255,138,.1)}
.story-lv.cur{border-color:var(--peak-a);box-shadow:inset 0 0 0 1px var(--peak-a),0 0 14px rgba(255,122,61,.35)}
.story-lv.boss{font-size:21px}
.story-lv:disabled{opacity:.35}
.story-lv i{position:absolute;bottom:1px;left:0;right:0;font-size:8px;line-height:1;color:var(--gold);font-style:normal;letter-spacing:-1px}
.story-ch-foot{display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:space-between}
.story-rw{font-size:12.5px;color:var(--ink-2);line-height:1.7}
.story-acts{display:flex;gap:6px}
.story-acts .btn{min-height:40px}
`;
