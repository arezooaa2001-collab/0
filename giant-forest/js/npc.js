'use strict';
/* ---------- the other people in the forest: their looks, their lives, their jobs ---------- */
const CAST = [
  { id: 'sohrab', name: 'بابا سهراب', job: 'هیزم‌شکن پیر', best: 'chop', pitch: .62, look: { style: 'short', hat: 'straw', beard: '#f1ece0', hair: '#d8d2c4', skin: '#e8b088', shirt: '#c94f3a', shirt2: '#a83a28', vest: '#7a4a26', pants: '#5b4a3a', wide: 1.12 }, tool: 'axe', persona: 'پیرمرد هیزم‌شکنِ مهربان و آرام، ۷۲ ساله. ضرب‌المثل می‌گوید، از قدیم‌های جنگل خاطره دارد، به همه «باباجان» می‌گوید. عاشق چای آتیشی است.' },
  { id: 'nila', name: 'نیلا', job: 'نجّار و سازنده', best: 'build', pitch: 1.2, look: { style: 'bun', hair: '#2a1a12', shirt: '#ffb52e', shirt2: '#e8932a', apron: '#3f8f8a', pants: '#3b5b86' }, tool: 'hammer', persona: 'نجّار جوان و پرانرژی؛ تند و کوتاه حرف می‌زند، عاشق اندازه‌گیری و نقشه کشیدن است، از کار شلخته بدش می‌آید و به کلبه‌هایش افتخار می‌کند.' },
  { id: 'kaveh', name: 'کاوه', job: 'نگهبان', best: 'guard', pitch: .72, look: { style: 'short', hat: 'helmet', hatc: '#4a86c8', hair: '#1d1d28', shirt: '#3f6fa8', shirt2: '#2f5585', vest: '#ffb52e', pants: '#2f3f5b', wide: 1.1 }, tool: 'lantern', persona: 'نگهبان سابقِ همان پایگاهی که غول از آن فرار کرد. وانمود می‌کند خیلی شجاع است ولی از صدای پای غول می‌لرزد. حرف‌هایش رسمی و کمی اغراق‌آمیز و بامزه است.' },
  { id: 'golnaz', name: 'گلناز', job: 'گیاه‌شناس', best: 'plant', pitch: 1.1, look: { style: 'veil', veil: '#e8609a', veil2: '#b83a78', hair: '#3a2314', skirt: '#5b8f3a', shirt: '#8fce58', shirt2: '#6fae3a', sleeve: 1 }, persona: 'گیاه‌شناسِ مهربان و کنجکاو. اسم همه‌ی گل‌ها و درخت‌ها را بلد است، با گیاه‌ها حرف می‌زند، از قطعِ بی‌دلیل درخت ناراحت می‌شود و دوست دارد به جایش گل کاشته شود.' },
  { id: 'pouya', name: 'پویا', job: 'دیده‌بانِ تیزپا', best: 'scout', pitch: 1.45, look: { style: 'spiky', hair: '#1d1d28', h: .82, shirt: '#53c26b', shirt2: '#2f9a48', pack: 1, scarf: '#e0442f', pants: '#6a4a8f' }, persona: 'نوجوانِ شیطون و سریع، پر از شوخی و هیجان. همه چیز را مثل بازی می‌بیند، زود جوش می‌آورد، و مدام از سرعت دویدنش تعریف می‌کند.' },
  { id: 'jamshid', name: 'استاد جمشید', job: 'مخترع', best: 'build', pitch: .8, look: { style: 'curly', hair: '#8d8a88', skin: '#c98f62', glasses: 1, shirt: '#f3ede0', shirt2: '#d9d0bd', vest: '#7a55a6', pants: '#4a4a5a' }, tool: 'hammer', persona: 'مخترعِ حواس‌پرت و باهوش. راز غول را می‌داند: غول بدجنس نیست، فقط تنها و گرسنه‌ی کیک است؛ اگر قفس غول‌گیر با کیک ساخته شود گیر می‌افتد. وسط حرفش ایده‌ی تازه به سرش می‌زند.' },
  { id: 'mahtab', name: 'مهتاب', job: 'قصه‌گو و نوازنده', best: 'emote', pitch: 1.05, look: { style: 'long', hair: '#7a2f1a', shirt: '#6a6ad8', shirt2: '#4a4ab0', skirt: '#3a3a8f', scarf: '#ffd23f' }, persona: 'قصه‌گو و نوازنده؛ شاعرانه و آرام حرف می‌زند، گاهی یک بیت کوتاه یا لالایی می‌سازد، از رقص و آواز خوشش می‌آید و دلِ آدم‌ها را گرم می‌کند.' },
  { id: 'shirin', name: 'شیرین‌خانم', job: 'تاجر چوب', best: 'trade', pitch: .98, look: { style: 'veil', veil: '#ffb52e', veil2: '#d98a1a', hair: '#1d1410', skin: '#d9a070', shirt: '#c23a5a', shirt2: '#8f2442', skirt: '#7a2038', sleeve: 1, wide: 1.1 }, persona: 'تاجرِ زبر و زرنگ و خوش‌صحبت. عاشق چانه زدن است، ولی منصف است. چوب می‌خرد و می‌فروشد و همیشه یک تعارف شیرین دارد.' }
];
const SPOTS = { lake: { x: 62, z: 42, name: 'دریاچه' }, camp: { x: 3, z: 5, name: 'اردوگاه' }, base: { x: 40, z: -292, name: 'پایگاه' } };
const EMOTES = { dance: 'رقص', wave: 'دست تکان دادن', jump: 'پریدن', spin: 'چرخیدن', sit: 'نشستن', sleep: 'چُرت زدن', cheer: 'هورا کشیدن', sing: 'آواز' };

const People = (() => {
  const list = [], tmp = { x: 0, y: 0, z: 0 };
  class Person {
    constructor(d, home) { Object.assign(this, { d, id: d.id, name: d.name, home, pos: new THREE.Vector3(home.x, 0, home.z), yaw: rnd(TAU), speed: 0, queue: [], step: null, hist: [], friend: 50, act: null, actT: 0, idleT: rnd(4), mood: 'happy', say: '', sayT: 0, form: 'human', alive: true, stuck: 0, hearts: 2 }); this.pos.y = groundY(home.x, home.z); this.body = Chars.human(d.look); this.tool = d.tool && (d.tool === 'axe' ? Tools.axe(0) : Tools[d.tool]()); if (this.tool) Chars.hold(this.body, this.tool); scene.add(this.body.root); }
    talk(t, sec = 4) { this.say = t; this.sayT = sec; }
    equip(t) { if (this.eq === t) return; this.eq = t; const m = t === 'axe' ? Tools.axe(Math.min(1, G.axe)) : t === 'hammer' ? Tools.hammer() : this.tool; Chars.hold(this.body, m || null); }
    /** walk toward a point around trunks and walls; true once there */
    go(x, z, speed, dt, near = 1) {
      const dx = x - this.pos.x, dz = z - this.pos.z, d = Math.hypot(dx, dz); if (d < near) { this.speed = damp(this.speed, 0, 12, dt); return true; }
      let a = Math.atan2(dx, dz); if (this.side) { a += this.side; if ((this.sideT -= dt) < 0) this.side = 0; }
      else { const ax = Math.sin(a), az = Math.cos(a); let best = 9, turn = 0; World.eachTree(this.pos.x + ax * 1.6, this.pos.z + az * 1.6, 2.3, t => { if (t.cut) return; const ex = t.x - this.pos.x, ez = t.z - this.pos.z, f = ex * ax + ez * az, s = ex * az - ez * ax; if (f > 0 && f < Math.min(best, d) && Math.abs(s) < t.r + .5) { best = f; turn = s > 0 ? -.75 : .75; } }); a += turn; }
      this.yaw = dampAng(this.yaw, a, 9, dt); this.speed = damp(this.speed, speed, 6, dt); const ox = this.pos.x, oz = this.pos.z; this.pos.x += Math.sin(this.yaw) * this.speed * dt; this.pos.z += Math.cos(this.yaw) * this.speed * dt; this.push();
      const moved = Math.hypot(this.pos.x - ox, this.pos.z - oz); this.stuck = moved < this.speed * dt * .35 ? this.stuck + dt : 0; if (this.stuck > .6) { this.side = pick([-1.3, 1.3]); this.sideT = rnd(.6, 1.5); this.stuck = 0; } return false;
    }
    push() { World.eachTree(this.pos.x, this.pos.z, 2.6, t => { if (t.cut) return; const dx = this.pos.x - t.x, dz = this.pos.z - t.z, d = Math.hypot(dx, dz) || .01, r = t.r + .3; if (d < r) { this.pos.x += dx / d * (r - d); this.pos.z += dz / d * (r - d); } }); Build.collide(this.pos, .32, this.pos.y); const l = HALF - 70; this.pos.x = clamp(this.pos.x, -l, l); this.pos.z = clamp(this.pos.z, -l, l); }
    gather(n) { this.got = (this.got || 0) + n; }

    /* ----- jobs ----- */
    hire(steps) { this.queue.push(...steps.map(s => ({ ...s }))); }
    get busy() { return !!(this.step || this.queue.length); }
    label() { const s = this.step || this.queue[0]; return s ? Jobs.text(s) : ''; }
    next() { this.step = this.queue.shift() || null; this.st = {}; if (this.step) this.t0 = G.t; }
    done(msg) { this.step = null; this.act = null; this.equip(null); if (!this.queue.length) { Snd.pop(this.pos); this.talk(msg || pick(['تموم شد!', 'این هم از این!', 'کار انجام شد.', 'حله!']), 5); UI.toast(`${this.name} کارش را تمام کرد`, 'ok'); } }
    work(dt) {
      const s = this.step, st = this.st, P = G.player.pos;
      switch (s.do) {
        case 'chop': {
          this.equip('axe'); if (st.n === undefined) st.n = 0;
          if (st.wait > 0) { this.act = null; this.speed = damp(this.speed, 0, 9, dt); st.wait -= dt; if (st.wait <= 0) { if (this.got) { G.addWood(this.got); UI.float({ x: this.pos.x, y: this.pos.y + 2, z: this.pos.z }, `+${fa(this.got)}`, 'wood'); UI.toast(`${this.name} ${fa(this.got)} چوب برایت آورد`, 'wood'); this.got = 0; } st.tree = null; if (++st.n >= s.n) this.done(); } break; }
          if (!st.tree || st.tree.cut) { st.tree = World.nearestTree(this.pos.x, this.pos.z, 70, t => !list.some(o => o !== this && o.st?.tree === t) && dist2(t, P) > 4); if (!st.tree) { this.done('این‌جا دیگه درختی نمونده!'); break; } }
          const t = st.tree; if (this.go(t.x, t.z, 3.6, dt, t.r + 1.15)) { this.yaw = dampAng(this.yaw, Math.atan2(t.x - this.pos.x, t.z - this.pos.z), 10, dt); this.act = 'chop'; const o = st.u || 0; st.u = o + dt / .85; if (o < .54 && st.u >= .54) Fell.hit(t, this.pos, 1.5, this); if (st.u >= 1) st.u = 0; this.u = st.u; if (t.cut) { st.wait = 7.5; st.u = 0; if (Math.random() < .5) this.talk(pick(['بیا که اومد!', 'مواظب باش، افتاد!', 'یکی دیگه!']), 3); } } else { this.act = null; st.u = 0; } break; }
        case 'build': {
          this.equip('hammer'); if (!st.spot) { const c = s.at === 'player' || !SPOTS[s.at] ? P : SPOTS[s.at]; st.spot = Build.spot(s.item, c.x, c.z); if (!st.spot) { G.wood += Build.DEFS[s.item].w; G.addCoins(Math.round(Build.DEFS[s.item].c)); this.done('جای خالی پیدا نکردم؛ موادش رو بهت برگردوندم.'); break; } st.need = 3 + Math.sqrt(Build.DEFS[s.item].w) * 1.1; st.t = 0; }
          const q = st.spot, d = Build.DEFS[s.item], r = d.r + .7, a = Math.atan2(P.x - q.x, P.z - q.z); if (this.go(q.x + Math.sin(a) * r, q.z + Math.cos(a) * r, 4, dt, 1.1)) { this.yaw = dampAng(this.yaw, Math.atan2(q.x - this.pos.x, q.z - this.pos.z), 10, dt); this.act = 'hammer'; const o = st.t; st.t += dt; if (Math.floor(o * 2.2) !== Math.floor(st.t * 2.2)) { Snd.hammer(q); Fx.chips({ x: q.x + rnd(-1, 1), y: groundY(q.x, q.z) + 1, z: q.z + rnd(-1, 1) }, { x: rnd(-1, 1), z: rnd(-1, 1) }, 3); Fx.dust({ x: q.x, y: groundY(q.x, q.z), z: q.z }, d.r, 2); } if (st.t > st.need) { const w = Build.why(d, q.x, q.z, q.r); if (w) { const n = Build.spot(s.item, q.x, q.z); if (n) { st.spot = n; st.t = st.need * .6; break; } } Build.add(s.item, q.x, q.z, q.r); this.done(`${d.name} آماده‌ست!`); } } else this.act = null; break; }
        case 'follow': case 'guard': { st.t = (st.t || 0) + dt; const d = dist2(this.pos, P), a = Math.atan2(this.pos.x - P.x, this.pos.z - P.z); if (d > 70) { this.pos.x = P.x + Math.sin(a) * 45; this.pos.z = P.z + Math.cos(a) * 45; } this.go(P.x + Math.sin(a) * 2.6, P.z + Math.cos(a) * 2.6, d > 9 ? 7.4 : 4.4, dt, 1); this.act = null; if (s.do === 'guard') { const g = dist2(Giant.pos, P); if (g < 75 && (st.warn || 0) < G.t) { st.warn = G.t + 14; this.talk(`غول ${fa(g)} قدمی ماست! قایم شو!`, 5); UI.toast(`${this.name}: غول ${fa(g)} قدمی توست!`, 'no'); Snd.alert(); Giant.reveal = 14; } this.look = Math.atan2(Giant.pos.x - this.pos.x, Giant.pos.z - this.pos.z); } if (st.t > s.sec) this.done('وقتم تموم شد، مراقب خودت باش.'); break; }
        case 'stay': st.t = (st.t || 0) + dt; this.speed = damp(this.speed, 0, 9, dt); this.act = null; if (st.t > s.sec) this.done('خسته شدم از وایسادن!'); break;
        case 'goto': { const q = s.at === 'player' ? P : SPOTS[s.at] || P; if (this.go(q.x, q.z, 4.6, dt, 2.6)) this.done(); break; }
        case 'distract': { if (Giant.state === 'away') { this.done('غول الان خوابه، کسی این دور و بر نیست!'); break; } st.t = (st.t || 0) + dt; const g = Giant.pos, d = dist2(this.pos, g); if (!st.on) { if (this.go(g.x, g.z, 6.6, dt, 19) || st.t > 40) { st.on = 1; st.t = 0; this.talk('آهااای غولِ گنده! من این‌جام!', 5); Snd.squeak(this.pos); st.a = Math.atan2(this.pos.x - P.x, this.pos.z - P.z); } } else { Giant.lure(this.pos, 1.5); if (d < 15) { this.act = 'panic'; this.go(this.pos.x + Math.sin(st.a) * 20 + (this.pos.x - g.x), this.pos.z + Math.cos(st.a) * 20 + (this.pos.z - g.z), 7.6, dt); } else { this.act = 'jump'; this.speed = 0; this.yaw = Math.atan2(g.x - this.pos.x, g.z - this.pos.z); } if (st.t > s.sec) this.done('هاها! گمش کرد. حسابی دورش کردم!'); } break; }
        case 'scout': { if (Giant.state === 'away') { this.done('همه‌جا رو گشتم؛ غول الان خوابه!'); break; } st.t = (st.t || 0) + dt; if (!st.back) { const a = Math.atan2(Giant.pos.x - this.pos.x, Giant.pos.z - this.pos.z); this.act = null; this.go(this.pos.x + Math.sin(a) * 9, this.pos.z + Math.cos(a) * 9, 7.4, dt); if (st.t > 9 || dist2(this.pos, Giant.pos) < 32) st.back = 1; } else { Giant.reveal = 90; if (dist2(this.pos, P) > 60) { const a = Math.atan2(this.pos.x - P.x, this.pos.z - P.z); this.pos.x = P.x + Math.sin(a) * 40; this.pos.z = P.z + Math.cos(a) * 40; } if (this.go(P.x, P.z, 7.4, dt, 3)) this.done(`دیدمش! غول ${fa(dist2(Giant.pos, P))} قدم اون طرف‌تره، روی نقشه‌ت علامت زدم.`); } break; }
        case 'emote': { st.t = (st.t || 0) + dt; this.speed = damp(this.speed, 0, 9, dt); this.act = s.kind === 'sing' ? 'talk' : s.kind; if (s.kind === 'sing' || s.kind === 'dance') { if ((st.n || 0) < st.t) { st.n = st.t + .3; Snd.talk(this.d.pitch * pick([1, 1.25, 1.5, 1.88])); if (Math.random() < .3) Fx.stars({ x: this.pos.x, y: this.pos.y + 1.9, z: this.pos.z }, 1, .1); } } if (st.t > (s.sec || 5)) { this.step = null; this.act = null; } break; }
        case 'plant': { this.equip(null); if (!st.spot) st.spot = Build.spot('flowers', (st.n ? this.pos : P).x, (st.n ? this.pos : P).z); if (!st.spot) { this.done('جا برای گل نیست!'); break; } const q = st.spot; if (this.go(q.x, q.z, 4, dt, 1.4)) { this.act = 'hammer'; st.t = (st.t || 0) + dt; if (st.t > 1.8) { Build.add('flowers', q.x, q.z, rnd(TAU)); st.t = 0; st.spot = null; st.n = (st.n || 0) + 1; if (st.n >= s.n) this.done('ببین چه قشنگ شد!'); } } else this.act = null; break; }
        case 'repair': { this.equip('hammer'); const b = st.b && Build.list.includes(st.b) && st.b.hp < st.b.d.hp ? st.b : st.b = Build.list.find(x => x.hp < x.d.hp); if (!b) { this.done('همه چی مثل روز اولش شد!'); break; } if (this.go(b.x, b.z, 4.4, dt, b.d.r + 1)) { this.act = 'hammer'; st.t = (st.t || 0) + dt; if (st.t > .5) { st.t = 0; b.hp++; Snd.hammer(b); } } else this.act = null; break; }
        default: this.step = null;
      }
    }
    idle(dt) {
      this.idleT -= dt; const h = this.home, chatting = G.chatWith === this; if (chatting) { this.act = this.thinking ? 'think' : this.sayT > 0 ? 'talk' : null; this.speed = damp(this.speed, 0, 12, dt); this.yaw = dampAng(this.yaw, Math.atan2(G.player.pos.x - this.pos.x, G.player.pos.z - this.pos.z), 8, dt); return; }
      if (this.idleT < 0) { const night = G.night > .6; this.idleT = rnd(4, 10); this.tgt = Math.random() < .55 ? { x: h.x + rnd(-6, 6), z: h.z + rnd(-6, 6) } : null; this.act = this.tgt ? null : night ? pick(['sit', 'sit', 'sleep']) : pick([null, 'sit', 'talk', 'wave', null, this.d.best === 'emote' ? 'dance' : null]); }
      if (this.tgt) { if (this.go(this.tgt.x, this.tgt.z, 1.7, dt, .7)) this.tgt = null; } else this.speed = damp(this.speed, 0, 9, dt);
      if (!this.tgt && dist2(this.pos, G.player.pos) < 5 && this.act !== 'sleep') { this.look = Math.atan2(G.player.pos.x - this.pos.x, G.player.pos.z - this.pos.z); if (!this.hi && this.act !== 'sit') { this.hi = 1; this.act = 'wave'; this.idleT = 2.5; this.talk(pick(['سلام!', 'سلام، خوش اومدی!', 'هی، بیا یه کم حرف بزنیم!']), 3); } }
    }
    hideFrom(dt, g, d) { if (d < 24) { this.act = 'panic'; const a = Math.atan2(this.pos.x - g.x, this.pos.z - g.z); this.go(this.pos.x + Math.sin(a) * 9, this.pos.z + Math.cos(a) * 9, 7.2, dt); } else { this.act = 'scared'; this.speed = damp(this.speed, 0, 10, dt); } if (!this.sc || this.sc < G.t) { this.sc = G.t + 9; this.talk(pick(['غول داره میاد!', 'هیس! قایم شو!', 'وای مامان جان!', 'تکون نخور...']), 3); } }

    /* ----- while the player is a monster everyone runs ----- */
    flee(dt) {
      const m = G.player.pos, d = dist2(this.pos, m); this.fT = (this.fT || 0) - dt; if (this.jelly > 0) { this.jelly -= dt; this.act = 'held'; this.speed = 0; if (this.jelly <= 0 && this.bub) this.bub.visible = false; return; }
      if (d < 17 && this.fT <= 0) { this.fT = rnd(3.5, 6.5); this.run = 1; Snd.squeak(this.pos); this.talk(pick(['کمک!', 'فرااار!', 'نه نه نه!', 'منو نگیر!', 'اومد اومد!']), 2.5); }
      if (this.fT > 0 && this.run) { const a = Math.atan2(this.pos.x - m.x, this.pos.z - m.z) + Math.sin(G.t * .9 + this.idleT) * .7; this.act = 'panic'; this.go(this.pos.x + Math.sin(a) * 9, this.pos.z + Math.cos(a) * 9, lerp(4, 6.1, clamp(this.fT / 2.5)), dt); } else { this.run = 0; if (!this.tgt || this.go(this.tgt.x, this.tgt.z, 2.6, dt, 1)) { if (d > 30 && Math.random() < dt * .25) this.tgt = { x: this.pos.x + rnd(-14, 14), z: this.pos.z + rnd(-14, 14) }; else { this.tgt = null; this.act = 'scared'; this.speed = damp(this.speed, 0, 9, dt); } } else this.act = null; }
    }
    transform() { this.form = 'monster'; this.act = 'cheer'; this.idleT = 3; if (this.bub) this.bub.visible = false; Fx.poof({ x: this.pos.x, y: this.pos.y + 1, z: this.pos.z }); Snd.poof(this.pos); this.body.root.visible = false; this.breed = pick(Chars.CUTE); this.dress(); this.talk(pick(['عه! من هم هیولا شدم؟!', 'چه بامزه‌ام!', 'بووو! ترسیدی؟', 'دُم دارم!']), 4); }
    /** put on the monster body, in whichever look is chosen */
    dress() { if (this.mon) Chars.free(this.mon); this.mon = Chars.monster({ ...this.breed, h: 1.35 }); scene.add(this.mon.root); }
    restore() { if (this.mon) { Chars.free(this.mon); this.mon = null; } if (this.bub) this.bub.visible = false; this.form = 'human'; this.body.root.visible = true; this.hearts = 2; this.jelly = 0; this.act = null; this.tgt = null; this.step = null; this.queue = []; this.pos.set(this.home.x, 0, this.home.z); this.say = ''; }

    update(dt) {
      this.look = undefined; this.u = 0; if (this.sayT > 0 && (this.sayT -= dt) <= 0) this.say = '';
      if (this.form === 'monster') { this.idleT -= dt; const P = G.player.pos; if (this.idleT < 0) { this.act = null; const a = this.d.i * 1.1; if (this.go(P.x + Math.sin(a) * 5, P.z + Math.cos(a) * 5, 5.5, dt, 2.4) && Math.random() < dt * .4) { this.act = 'dance'; this.idleT = 3; } } else this.speed = 0; }
      else if (G.mode === 'monster') this.flee(dt);
      else if (G.mode === 'play') {
        const g = Giant.pos, d = dist2(this.pos, g), brave = this.step && ['distract', 'scout', 'guard', 'follow'].includes(this.step.do);
        if (d < 40 && !brave && G.chatWith !== this && Giant.state !== 'stun') this.hideFrom(dt, g, d); else if (G.chatWith === this && this.step?.do !== 'follow') this.idle(dt); else if (this.step) this.work(dt); else if (this.queue.length) this.next(); else this.idle(dt);
      }
      this.pos.y = Math.max(groundY(this.pos.x, this.pos.z), -.5); const c = this.mon || this.body, far = dist2(this.pos, G.cam.position) > World.radius; c.root.visible = !far; if (far) return; c.root.position.copy(this.pos); c.root.rotation.y = this.yaw;
      Chars.anim(c, dt, { speed: this.speed, run: this.speed > 4.5, act: this.act, u: this.u, mood: this.mood, lookY: this.look === undefined ? undefined : angDiff(this.yaw, this.look) });
    }
  }
  /* ----- the campsite everyone lives in ----- */
  function camp() {
    const { W1, W2, W3 } = Build.planks, p = [], g = new THREE.Group(), y0 = groundY(0, 0);
    [['#e0442f', '#ff8a6a', 7, -6.5, .75], ['#3f8f8a', '#7fd0c4', -7.6, -5, -.95], ['#ffb52e', '#ffe08a', -8.6, 5.2, -2.1], ['#7a55d6', '#b9a0ff', 8.4, 5.4, 2.1]].forEach(([a, b, x, z, r]) => { const t = new THREE.BufferGeometry(), P = [-1.5, 0, -1.6, 0, 2.2, -1.6, 0, 2.2, 1.6, -1.5, 0, -1.6, 0, 2.2, 1.6, -1.5, 0, 1.6, 1.5, 0, -1.6, 0, 2.2, 1.6, 0, 2.2, -1.6, 1.5, 0, -1.6, 1.5, 0, 1.6, 0, 2.2, 1.6, -1.5, 0, -1.6, 1.5, 0, -1.6, 0, 2.2, -1.6, -1.5, 0, 1.6, 0, 2.2, 1.6, -.45, 0, 1.6, 1.5, 0, 1.6, .45, 0, 1.6, 0, 2.2, 1.6]; t.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); t.computeVertexNormals(); p.push(paint(t, [a, b], { r: [0, -r, 0], p: [x, 0, z] }), paint(Box(2.6, .08, 2.9), W3, { r: [0, -r, 0], p: [x, .02, z] })); });
    for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + .3; p.push(...Build.logH(1.7, .24, .24, Math.sin(a) * 2.7, Math.cos(a) * 2.7, a, i % 2 ? W1 : W2)); }
    p.push(...Build.crate(5.2, -8.6, .8), ...Build.crate(6.1, -8.9, .6), ...Build.crate(5.4, -8.7, .5, .8), ...Build.logH(2, .2, .2, -4, -8.6), ...Build.logH(2, .2, .2, -4, -8.15), ...Build.logH(2, .2, .54, -4, -8.4), paint(Cyl(.09, .11, 3, 8), W1, { p: [3.2, 1.5, 9.6] }), Build.box(1.7, .5, .1, 3.5, 2.5, 9.6, W3, [0, 0, .05]), Build.box(1.5, .45, .1, 3, 1.85, 9.6, W2, [0, .5, -.06]));
    for (let i = 0; i < 7; i++) p.push(paint(blob(.24, 1, i), ['#6f7568', '#b9bfae'], { p: [Math.cos(i * .898) * .85, .06, Math.sin(i * .898) * .85] })); for (let i = 0; i < 3; i++) p.push(...Build.logH(1.25, .1, .16, 0, 0, i * 1.05));
    const m = mesh(p); g.add(m); const f = Build.flame(.15, 1.35); g.add(f); g.position.y = y0; scene.add(g); return f;
  }
  let fire; const extras = [['آرش', { style: 'short', hat: 'cap', hatc: '#e0442f', shirt: '#4a86c8' }], ['سارا', { style: 'long', hair: '#1d1410', shirt: '#ff7fb0', shirt2: '#d8508a' }], ['بهرام', { style: 'curly', hair: '#2a1a12', shirt: '#ffcf4a', wide: 1.15 }], ['لیلا', { style: 'veil', veil: '#4a86c8', veil2: '#2f5f9a', shirt: '#8ad0f0', skirt: '#2f5f9a', hair: '#1d1410', sleeve: 1 }]];
  return {
    list, get all() { return list; }, fire: () => fire,
    init() { fire = camp(); CAST.forEach((d, i) => { d.i = i; const a = i / CAST.length * TAU + .2, r = 5.4 + (i % 3) * 2; list.push(new Person(d, { x: Math.sin(a) * r, z: Math.cos(a) * r })); }); },
    find: id => list.find(p => p.id === id), nearest(p, r) { let b = null; for (const n of list) { if (n.form !== 'human') continue; const d = dist2(n.pos, p); if (d < r) { r = d; b = n; } } return b; },
    update(dt) { for (const p of list) p.update(dt); fire.scale.y = 1.35 + Math.sin(G.t * 13) * .2; fire.rotation.y += dt * 2; },
    startHunt() { extras.forEach(([name, look], i) => { const p = new Person({ id: 'x' + i, name, look, pitch: 1, i: 8 + i }, { x: 0, z: 0 }); p.extra = 1; list.push(p); }); const c = G.player.pos; list.forEach((p, i) => { p.step = null; p.queue = []; p.hearts = 2; p.act = null; p.tgt = null; if (p.extra || dist2(p.pos, c) < 26) { const a = i / list.length * TAU + rnd(.4), r = rnd(34, 105); p.pos.set(clamp(c.x + Math.sin(a) * r, -1900, 1900), 0, clamp(c.z + Math.cos(a) * r, -1900, 1900)); if (groundY(p.pos.x, p.pos.z) < .6) p.pos.set(rnd(-10, 10), 0, rnd(-10, 10)); } }); },
    endHunt() { for (let i = list.length - 1; i >= 0; i--) { const p = list[i]; p.restore(); if (p.extra) { scene.remove(p.body.root); UI.dropTag?.(p); list.splice(i, 1); } } }
  };
})();

/* ---------- jobs: what they are called and what they cost ---------- */
const Jobs = {
  clean(raw) {
    const out = []; for (const s of Array.isArray(raw) ? raw.slice(0, 6) : []) {
      if (!s || typeof s !== 'object') continue; const n = clamp(Math.round(+s.n) || 1, 1, 20), sec = clamp(Math.round(+s.sec) || 60, 5, 600), at = s.at in SPOTS ? s.at : 'player';
      if (s.do === 'chop') out.push({ do: 'chop', n }); else if (s.do === 'build' && Build.DEFS[s.item] && Build.DEFS[s.item].cat !== 'gear') { for (let i = 0; i < Math.min(8, +s.n || 1); i++) out.push({ do: 'build', item: s.item, at }); }
      else if (['follow', 'guard', 'stay'].includes(s.do)) out.push({ do: s.do, sec }); else if (s.do === 'distract') out.push({ do: 'distract', sec: clamp(sec, 15, 120) }); else if (s.do === 'scout' || s.do === 'repair') out.push({ do: s.do }); else if (s.do === 'goto') out.push({ do: 'goto', at }); else if (s.do === 'plant') out.push({ do: 'plant', n: Math.min(n, 10) }); else if (s.do === 'emote' && EMOTES[s.kind]) out.push({ do: 'emote', kind: s.kind, sec: clamp(+s.sec || 6, 3, 20) }); else if ((s.do === 'buy_wood' || s.do === 'sell_wood')) out.push({ do: s.do, n: clamp(Math.round(+s.n) || 10, 1, 500) });
    } return out.slice(0, 10);
  },
  text(s) { const m = s.sec >= 60 ? `${fa(s.sec / 60)} دقیقه` : `${fa(s.sec || 0)} ثانیه`; return { chop: () => `بریدن ${fa(s.n)} درخت`, build: () => `ساختن ${Build.DEFS[s.item].name}${SPOTS[s.at] ? ' کنار ' + SPOTS[s.at].name : ''}`, follow: () => `همراهی به مدت ${m}`, guard: () => `نگهبانی به مدت ${m}`, stay: () => `ایستادن به مدت ${m}`, distract: () => `پرت کردن حواس غول، ${m}`, scout: () => 'پیدا کردن جای غول', repair: () => 'تعمیر ساختمان‌ها', goto: () => s.at === 'player' ? 'آمدن پیش تو' : `رفتن به ${SPOTS[s.at].name}`, plant: () => `کاشتن ${fa(s.n)} باغچه گل`, emote: () => EMOTES[s.kind], buy_wood: () => `خریدن ${fa(s.n)} چوب از تو`, sell_wood: () => `فروختن ${fa(s.n)} چوب به تو` }[s.do](); },
  /** price grows with the size of the work; a specialist and a friend ask for less */
  price(steps, p, haggle = 0) {
    let c = 0, w = 0, fixed = 0; for (const s of steps) { const k = p.d.best === s.do ? .8 : 1; switch (s.do) { case 'chop': c += 3 * s.n * k; w += s.n * k; break; case 'build': { const d = Build.DEFS[s.item]; c += d.c * 1.08 + (d.w * .3 + 2) * k; fixed += d.w; break; } case 'follow': c += s.sec / 60 * 4; break; case 'guard': c += s.sec / 60 * 5 * k; w += s.sec / 60 * 2 * k; break; case 'distract': c += s.sec / 30 * 9 * k; w += s.sec / 30 * 3 * k; break; case 'scout': c += 6 * k; w += 1; break; case 'repair': c += 6 * k; w += 6; break; case 'goto': c += s.at === 'player' ? 0 : 1; break; case 'plant': c += 2 * s.n * k; w += s.n; break; case 'sell_wood': c += s.n * 1.3 * k; break; } }
    const f = (1 + clamp(haggle, -30, 30) / 100) * (1 - (p.friend - 50) / 260); return { c: c ? Math.max(1, Math.round(c * f)) : 0, w: Math.round(w * f) + fixed };
  },
  isFree: steps => steps.every(s => s.do === 'emote' || s.do === 'stay' || (s.do === 'goto' && s.at === 'player')),
  /** hand over the pay and start; returns an error text or '' */
  accept(p, steps, price) {
    const sell = steps.filter(s => s.do === 'buy_wood').reduce((a, s) => a + s.n, 0); if (G.coins < price.c) return `${fa(price.c - G.coins)} سکه کم داری`; if (G.wood < price.w + sell) return `${fa(price.w + sell - G.wood)} چوب کم داری`;
    G.addCoins(-price.c); G.wood -= price.w; if (price.c || price.w) { Snd.coin(); G.stats.hired++; p.friend = Math.min(100, p.friend + 2); }
    for (const s of steps) { if (s.do === 'buy_wood') { G.wood -= s.n; const c = Math.max(1, Math.round(s.n * (p.d.best === 'trade' ? .75 : .55))); G.addCoins(c); UI.toast(`${fa(s.n)} چوب فروختی و ${fa(c)} سکه گرفتی`, 'coin'); } if (s.do === 'sell_wood') { G.addWood(s.n); UI.toast(`${fa(s.n)} چوب خریدی`, 'wood'); } }
    p.hire(steps.filter(s => s.do !== 'buy_wood' && s.do !== 'sell_wood')); G.onHired?.(p, steps); return '';
  }
};
