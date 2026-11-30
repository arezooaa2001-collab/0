// مربی پارکور: اجرای بازیکن را بخش‌به‌بخش با مسیر حل‌کننده مقایسه می‌کند و بعد از مسابقه نکتهٔ مشخص می‌دهد.
// آفلاین: نکته‌های آمادهٔ COACH_TIPS با عدد واقعی؛ با Claude: ۲ تا ۳ جملهٔ فارسی از روی آمار فشرده (حداکثر ۱۲ ثانیه، بعد نسخهٔ آفلاین).
import { analyzeRun, coachPayload, coachPrompt, tidyTip } from './social-logic.js';

const IDLE_SPEED = 1.2; // سرعت افقی کمتر از این روی زمین = ایستادن

export function setupCoach(S) {
  const { game, save, h } = S;
  const R = { arrive: null, idle: null, falls: null, late: null, early: null, n: 0, maxSeg: 0, wasG: true, gCol: null, walkT: -9, walkSeg: 0, tricks: 0, wallruns: 0, prevBest: 0, token: 0 };

  game.on('prepare', (L) => {
    const n = L.segments.length + 2;
    R.n = n;
    R.arrive = new Float32Array(n).fill(-1);
    R.arrive[0] = 0;
    R.idle = new Float32Array(n);
    R.falls = new Float32Array(n);
    R.late = new Float32Array(n);
    R.early = new Float32Array(n);
    R.maxSeg = 0;
    R.wasG = true;
    R.gCol = null;
    R.walkT = -9;
    R.tricks = R.wallruns = 0;
    const md = save.data.medals && save.data.medals[`${game.mode}:${L.level}`];
    R.prevBest = (!game.noProgress && md && md.best) || 0;
    R.token++;
  });
  save.onStat((key, value, delta) => {
    if (game.state !== 'play') return;
    if (key === 'tricks') R.tricks += delta;
    else if (key === 'wallruns') R.wallruns += delta;
  });

  // ---------- ردگیری حین مسابقه (بدون ساختن شیء) ----------
  game.on('frame', (dt, realDt, st) => {
    if (st !== 'play' || !R.arrive || game.finished) return;
    const pl = game.player, t = game.raceTime;
    const lg = pl.lastGround, p = lg && lg.p;
    const seg = p ? Math.min(R.n - 1, p.seg) : 0;
    // اولین رسیدن به هر بخش (برگشت به پرچم بعد از افتادن حسابش نمی‌کند)
    if (p && seg > R.maxSeg) {
      R.arrive[seg] = t; // بخش‌هایی که با میانبر جا افتادند −۱ می‌مانند و با بعدی یکی می‌شوند
      R.maxSeg = seg;
    }
    const hs = Math.hypot(pl.vel.x, pl.vel.z);
    if (pl.grounded && !pl.frozen && hs < IDLE_SPEED) R.idle[seg] += dt;
    if (R.wasG && !pl.grounded && R.gCol) {
      if (pl.vel.y > 2) {
        // پرش از زمین: فاصله تا لبهٔ جلوی سکو
        const c = R.gCol;
        if (c.shape === 'box' && c.hz > 2) {
          const lz = pl.localOf(c, pl.pos.x, pl.pos.z)[1];
          if (c.hz - lz > 2.4 && c.p && c.p.kind !== 'start' && c.p.kind !== 'checkpoint') R.early[seg]++;
        }
      } else {
        R.walkT = t;
        R.walkSeg = seg;
      }
    }
    // پرش «دیر»: اول از لبه افتاده، بعد (در فرصت کوتاه) پریده
    if (!pl.grounded && R.walkT > 0 && t - R.walkT < 0.3 && pl.vel.y > 4) {
      R.late[R.walkSeg]++;
      R.walkT = -9;
    }
    R.wasG = pl.grounded;
    if (pl.grounded) R.gCol = pl.groundCol;
  });
  game.on('fall', () => {
    if (!R.arrive) return;
    const p = game.player.lastGround && game.player.lastGround.p;
    R.falls[p ? Math.min(R.n - 1, p.seg) : 0]++;
  });

  // ---------- نتیجه ----------
  game.on('results', (ctx, res) => {
    if (!save.lab('coach') || !R.arrive || game.tutorial || !game.L.segments.length) return;
    const L = game.L;
    const run = { arrive: R.arrive, idle: R.idle, falls: R.falls, late: R.late, early: R.early, time: ctx.time, tricks: R.tricks, wallruns: R.wallruns, devTime: L.devTime, prevBest: R.prevBest, newRecord: !!(res.summary && res.summary.newRecord) };
    const { spans, tips } = analyzeRun(L, run);
    const offline = tips.join(' ');
    const line = h('p', { class: 'res-line social-coach' }, '<span class="ic">🧑‍🏫</span><span class="tx"></span>');
    const tx = line.querySelector('.tx');
    document.getElementById('resLines').appendChild(line);
    const token = R.token;
    if (!game.ai.source()) { tx.textContent = offline; return; }
    tx.textContent = 'مربی داره اجرات رو با مسیر حل‌کننده مقایسه می‌کنه';
    tx.classList.add('social-typing');
    const payload = coachPayload(L, run, spans, { rank: ctx.rank, racers: res.total, falls: ctx.falls, coins: `${game.pickedCount || 0}/${L.coins.length}` });
    game.ai.ask(coachPrompt(payload), { timeoutMs: 12000, maxTokens: 1200 })
      .then((text) => tidyTip(text) || offline, () => offline)
      .then((text) => {
        if (token !== R.token || !line.isConnected) return; // نتیجهٔ مسابقهٔ دیگری روی صفحه است
        tx.classList.remove('social-typing');
        tx.textContent = text;
        if (text !== offline) tx.appendChild(h('small', { class: 'social-src' }, 'نکتهٔ Claude'));
      });
  });
}
