// عروسک: یک Character را با فریم‌های ضبط‌شده می‌گرداند (روح، بازپخش بازیکن و رقبا)
import { Character } from './character.js';
import { TRICK_TIME } from './player.js';
import { F, EV, TRICK_KINDS, sampleTrack } from './replay-codec.js';
import { clamp, damp, wrapAngle } from './util.js';

export class Puppet {
  constructor(char) {
    this.char = char;
    this.s = {};
    // یک شیء ژست ثابت (بدون ساخت شیء در هر فریم)
    this.S = { speed: 0, maxSpeed: 7.4, grounded: true, vy: 0, slide: false, wall: 0, mantle: -1, knock: false, cele: false, bank: 0, lean: 0, hang: false, shimmy: 0, swing: null, zip: false, grapple: false, vault: -1, roll: -1, jet: false };
    this.track = null;
    this.events = null;
  }
  bind(track, events = null) {
    this.track = track;
    this.events = events && events.length ? events : null;
    this.S.maxSpeed = track.maxSpeed || 7.4;
    this.end = Math.max(0, (track.n - 1) * track.dt);
    this.reset(0);
  }
  // پرش زمانی (عقب‌گرد یا شروع دوباره): رویدادها از این‌جا به بعد
  reset(t) {
    this.lastT = t;
    this.bank = 0;
    this.prevYaw = null;
    this.ev = 0;
    const ev = this.events, dt = this.track.dt;
    if (ev) while (this.ev < ev.length && ev[this.ev].i * dt <= t) this.ev++;
    sampleTrack(this.track, t, this.s);
    this.prevGround = !!(this.s.flags & F.GROUND);
    this.airVy = 0;
  }
  // ژست را چند گام کوتاه جلو ببر تا بعد از پرش زمانی درست دیده شود
  settle(t, celeAtEnd = false) {
    this.reset(t);
    for (let k = 0; k < 8; k++) this.apply(t, 1 / 30, celeAtEnd, null);
  }
  // t: زمان مسابقه، dt: گام انیمیشن (۰ = ایست). onEvent(type, v, s) برای افکت‌های پرچم و سقوط
  apply(t, dt, celeAtEnd, onEvent) {
    const s = this.s, S = this.S, ch = this.char;
    if (!this.track || !sampleTrack(this.track, t, s)) return;
    const f = s.flags;
    const r = ch.root;
    r.position.set(s.x, s.y, s.z);
    r.rotation.set(0, s.yaw, 0);
    r.visible = !(f & F.HIDDEN);
    const fwd = t >= this.lastT && t - this.lastT < 0.5;
    // رویدادها (فقط وقتی رو به جلو پخش می‌شود)
    const ev = this.events;
    if (ev) {
      if (!fwd) this.reset(t);
      else {
        const dtT = this.track.dt;
        while (this.ev < ev.length && ev[this.ev].i * dtT <= t) {
          const e = ev[this.ev++];
          if (e.type <= EV.SIDE) ch.trick(TRICK_KINDS[e.type], TRICK_TIME);
          else if (e.type === EV.FLIP) ch.triggerFlip();
          if (onEvent) onEvent(e.type, e.v, s);
        }
      }
    }
    const ground = !!(f & F.GROUND);
    if (!ground) this.airVy = s.vy;
    else if (!this.prevGround && fwd && dt > 0 && this.airVy < -2) ch.triggerLand(clamp((-this.airVy - 4) / 18, 0.2, 1));
    this.prevGround = ground;
    // کج شدن در پیچ‌ها مثل بازیکن
    if (dt > 0 && this.prevYaw !== null) {
      const rate = wrapAngle(s.yaw - this.prevYaw) / dt;
      this.bank = damp(this.bank, clamp(-rate * s.spd * 0.012, -0.35, 0.35) * (ground ? 1 : 0.4), 10, dt);
    }
    this.prevYaw = s.yaw;
    const ex = s.ex / 255;
    S.speed = s.spd;
    S.grounded = ground;
    S.vy = ground ? 0 : s.vy;
    S.slide = !!(f & F.SLIDE);
    S.wall = f & F.WALL_L ? 1 : f & F.WALL_R ? -1 : 0;
    S.knock = !!(f & F.KNOCK);
    S.cele = !!(f & F.CELE) || (celeAtEnd && t >= this.end);
    S.bank = this.bank;
    S.lean = f & F.LEAN ? 0.12 : 0;
    S.hang = !!(f & F.HANG);
    S.shimmy = S.hang ? ex : 0;
    S.swing = f & F.SWING && !S.hang ? (s.ex - 128) / 66 : null;
    S.zip = !!(f & F.ZIP);
    S.grapple = !!(f & F.GRAPPLE);
    const taken = f & (F.HANG | F.SWING);
    S.vault = f & F.VAULT ? (taken ? 0 : ex) : -1;
    S.roll = f & F.ROLL ? (taken || f & F.VAULT ? 0 : ex) : -1;
    S.mantle = f & F.MANTLE ? (taken || f & (F.VAULT | F.ROLL) ? 0 : ex) : -1;
    S.jet = !!(f & F.JET);
    ch.update(dt, S);
    this.lastT = t;
  }
}

// شخصیت نیمه‌شفاف رنگی برای روح
export function makeGhostChar(look, tint) {
  const ch = new Character(look, { scarf: false });
  ch.setGhost(0.35);
  ch.mat.color.set(tint);
  ch.mat.emissive.set(tint).multiplyScalar(0.35);
  ch.glowMat.color.set(tint).multiplyScalar(2.4);
  ch.body.receiveShadow = false;
  ch.root.visible = false;
  return ch;
}
export function setGhostAlpha(ch, a) {
  ch.mat.opacity = a;
  ch.glowMat.opacity = Math.min(1, a * 1.6);
}

// عکس فوری از وضعیت یک شخصیت و برگرداندن دقیق آن (بعد از بازپخش یا ژست عکاسی)
export function snapChar(ch) {
  const jb = ch.jointBones, b = new Float32Array(jb.length * 3 + 2);
  jb.forEach((bone, j) => { b[j * 3] = bone.rotation.x; b[j * 3 + 1] = bone.rotation.y; b[j * 3 + 2] = bone.rotation.z; });
  b[jb.length * 3] = jb[0].position.y;
  b[jb.length * 3 + 1] = jb[0].position.z;
  return {
    p: ch.root.position.clone(), q: ch.root.quaternion.clone(), vis: ch.root.visible, b,
    cur: ch.cur.slice(), w: { ...ch.w }, st: [ch.emoteT, ch.trickT, ch.flipT, ch.landT, ch.waveT, ch.t, ch.phase],
  };
}
export function restoreChar(ch, s) {
  ch.root.position.copy(s.p);
  ch.root.quaternion.copy(s.q);
  ch.root.visible = s.vis;
  const jb = ch.jointBones;
  jb.forEach((bone, j) => bone.rotation.set(s.b[j * 3], s.b[j * 3 + 1], s.b[j * 3 + 2]));
  jb[0].position.y = s.b[jb.length * 3];
  jb[0].position.z = s.b[jb.length * 3 + 1];
  ch.cur.set(s.cur);
  Object.assign(ch.w, s.w);
  [ch.emoteT, ch.trickT, ch.flipT, ch.landT, ch.waveT, ch.t, ch.phase] = s.st;
}
