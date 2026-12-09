import { THREE, G, rand, randi, pick, clamp, damp, PI, faNum, faTime, shuffle } from './core.js';
import { Transport, SeatSeq, makePassengerLook } from './vehicles.js';
import { Worker } from './npc.js';
import { ZONES } from './zones.js';
import { LANE_Z } from './zonekit.js';
import { Audio } from './audio.js';
import { UI } from './ui.js';

// vehicles come out of the west tunnel and drive into the east one (never popping up in view)
const START_X = -312, END_X = 322, STOP_X = 0, TRAVEL_TIME = 15;
const _v = new THREE.Vector3();

// The worker transport: arrives after a section is finished, drops off and picks up coworkers,
// waits at the stop, and takes the player to another zone if they sit down.
export class Trip {
  constructor(game) {
    this.game = game; this.state = 'none'; this.veh = null; this.callT = 0;
  }
  get playerAboard() { const p = G.player; return !!(this.veh && (p.seated || (p.seq && p.seq.v === this.veh))); }
  get playerInside() { const p = G.player; return !!(this.veh && (this.playerAboard || this.veh.contains(p.pos, 0.1))); }
  call(delay = 20) {
    if (this.state !== 'none') return;
    this.state = 'called'; this.callT = delay;
    UI.callHint(false);
  }
  // the player radios for the transport (the truck button): one pulling away without them stops
  // and backs up to the stop, one already here waits for them, otherwise a new one comes at once
  recall() {
    const v = this.veh, say = (t, k = 'radio') => { Audio.play('radio'); UI.toast(t, k, 'بی‌سیم', 4200); };
    if (G.state !== 'play') return;
    UI.callHint(false);
    switch (this.state) {
      case 'none': this.state = 'called'; this.callT = 2.5; say('درخواست ماشین اعزام ثبت شد! چند ثانیه دیگر به ایستگاه کنار جاده می‌رسد.', 'good'); return;
      case 'called': this.callT = Math.min(this.callT, 2.5); say('ماشین اعزام در راه است؛ به ایستگاه کنار جاده برو.'); return;
      case 'arriving': this.retarget(); say('ماشین اعزام دارد به ایستگاه می‌رسد. برو کنار جاده!'); return;
      case 'unload':
        if (this.mode === 'drop') { this.recallQ = true; say('راننده صبر می‌کند تا کارگرها پیاده شوند؛ بعد می‌توانی دوباره سوار شوی.'); }
        else { this.retarget(); say('ماشین اعزام در ایستگاه است. سوار شو!'); }
        return;
      case 'boarding':
        this.reopen();
        say(this.wasDeclined ? 'راننده منتظرت می‌ماند. سوار شو و روی صندلی بنشین!' : 'ماشین اعزام در ایستگاه منتظر است. سوار شو!', 'good');
        return;
      case 'closing':
        if (this.withPlayer) return;
        v.doorTarget = 1; Audio.play('door');
        this.reopen();
        say('راننده در را دوباره باز کرد. زود سوار شو!', 'good');
        return;
      case 'leaving':
        if (this.withPlayer) return;
        if (v.group.position.x > 140) { this.finish(); this.state = 'called'; this.callT = 2.5; say('ماشین قبلی دور شده بود؛ یک ماشین تازه فرستادیم. چند ثانیه دیگر می‌رسد.', 'good'); return; }
        this.state = 'returning'; this.beepT = 0; Audio.play('horn');
        say('راننده صدایت را شنید! دارد دنده‌عقب به ایستگاه برمی‌گردد.', 'good');
        return;
      case 'returning': say('ماشین اعزام دارد دنده‌عقب برمی‌گردد...'); return;
      default: return; // already on the road
    }
  }
  // back to waiting at the stop for the player; a vehicle that brought them here gets a new destination
  reopen() {
    const v = this.veh;
    this.wasDeclined = !!this.declined;
    this.state = 'boarding'; this.declined = false; this.warned = false; this.recallQ = false;
    this.boardT = Math.max(this.boardT || 0, 60);
    if (this.dest === G.zoneIndex || this.mode !== 'pickup') { this.dest = this.pickDest(); v.setDest(ZONES[this.dest].short); this.mode = 'pickup'; }
    else this.retarget();
  }
  // the player picked another destination on the map after this vehicle was sent
  retarget() {
    const nd = G.save.nextDest, v = this.veh;
    if (!v || this.mode !== 'pickup' || nd == null || nd === G.zoneIndex || nd === this.dest) return;
    this.dest = nd; v.setDest(ZONES[nd].short);
  }
  pickDest() {
    const cur = G.zoneIndex;
    if (G.save.nextDest != null && G.save.nextDest !== cur) return G.save.nextDest;
    const others = ZONES.map((_, i) => i).filter((i) => i !== cur);
    const fresh = others.filter((i) => !G.save.visited.includes(i));
    return pick(fresh.length ? fresh : others);
  }
  // ---------------------------------------------------------------- spawn
  spawn(mode) {
    const type = Math.random() < 0.55 ? 'bus' : 'truck';
    this.dest = this.pickDest();
    const v = new Transport(type, ZONES[this.dest].short);
    this.veh = v; G.vehicle = v;
    v.group.position.set(START_X, 0, LANE_Z); v.group.rotation.y = PI / 2;
    G.scene.add(v.group);
    v.speed = 18;
    this.mode = mode;
    // passengers already riding: some stay on, some start working here
    const free = shuffle(v.seats.slice());
    const nTravel = randi(3, type === 'bus' ? 7 : 5);
    // workers who get off here: a few, but the zone never gets crowded however often it is called
    const onFoot = G.npcs.filter((w) => !w.vehicle).length;
    const nb = clamp(Math.min(4, Math.round(onFoot * 0.5), 12 - onFoot), 0, 4);
    this.exits = [];
    if (mode === 'pickup') {
      for (let i = 0; i < nTravel + nb && free.length; i++) {
        const w = new Worker(this.game.nextNpcId(), null, ZONES[G.zoneIndex].color);
        this.seatDirect(w, v, free.pop());
        if (i < nb) this.exits.push(w); else w.setTask('در راه ' + ZONES[this.dest].short);
      }
    }
    return v;
  }
  seatDirect(w, v, seat) {
    v.group.add(w.root);
    w.root.position.set(seat.x, seat.y, seat.z);
    w.facing = seat.yaw; w.root.rotation.set(0, seat.yaw, 0);
    w.seatSit = 1; w.seated = seat; seat.occupant = w; w.vehicle = v; w.state = 'seated';
    w.setTask('مسافر');
    v.passengers.push(w); G.npcs.push(w);
  }
  // ---------------------------------------------------------------- controls
  decline() {
    if (this.state !== 'boarding') return;
    this.declined = true; UI.vehPrompt(null);
    UI.toast('باشه! همین‌جا می‌مانی. ماشین بعدی بعد از چند کار دیگر می‌آید.', '', null, 3500);
  }
  skip() { if (this.state === 'travel') this.travelT = Math.max(this.travelT, TRAVEL_TIME - 0.01); }
  // ---------------------------------------------------------------- main update
  update(dt) {
    const v = this.veh, p = G.player;
    switch (this.state) {
      case 'none': return;
      case 'called':
        this.callT -= dt;
        if (this.callT <= 0) {
          this.spawn('pickup');
          this.state = 'arriving';
          Audio.play('radio');
          UI.toast((v ? '' : '') + 'ماشین اعزام به ایستگاه نزدیک می‌شود. به ایستگاه کنار جاده برو!', 'radio', 'بی‌سیم', 6000);
        }
        return;
      case 'arriving': {
        const d = STOP_X - v.group.position.x;
        let target = Math.min(18, Math.sqrt(2 * 1.9 * Math.max(0, d)) + 0.15);
        if (this.blocked()) target = 0;
        v.speed = Math.min(target, damp(v.speed, target, 2, dt));
        v.group.position.x += v.speed * dt;
        if (!this.honked && d < 45) { this.honked = true; Audio.play('horn'); }
        Audio.engine(true, Math.min(1, v.speed / 13));
        if (d <= 0.02) {
          v.group.position.x = STOP_X; v.speed = 0; v.park(); v.doorTarget = 1; Audio.play('door'); Audio.engine(true, 0);
          this.honked = false; this.t = 0; this.exitI = 0;
          if (this.mode === 'drop') {
            // everyone from the old zone gets off here
            this.exits = v.passengers.filter((w) => w.fromZone != null);
            UI.vehPrompt('رسیدیم به ' + ZONES[G.zoneIndex].name + '!', 'دکمه «بلند شدن» را بزن و از ماشین پیاده شو.', false);
            Audio.play('radio');
          }
          this.state = 'unload';
        }
        break;
      }
      case 'unload': {
        this.t += dt;
        // one by one through the door
        if (this.exitI < this.exits.length && this.t > 1.2 + this.exitI * 1.6) {
          const w = this.exits[this.exitI++];
          w.exitVehicle(v.entry.slice().reverse());
          w.fromZone = null;
        }
        const allOut = this.exits.every((w) => !w.vehicle);
        if (allOut && this.exitI >= this.exits.length) {
          for (const w of this.exits) this.game.assignJob(w);
          if (this.mode === 'drop') {
            if (!this.playerInside) {
              if (this.recallQ) this.reopen();
              else { this.mode = 'empty'; this.state = 'boarding'; this.boardT = 6; UI.vehPrompt(null); this.declined = true; }
            }
          } else {
            this.state = 'boarding'; this.boardT = 90; this.declined = false;
            this.callBoarders();
          }
        }
        break;
      }
      case 'boarding': {
        this.boardT -= dt;
        if (this.boardQueue) for (const q of this.boardQueue) { if (q.t > 0 && (q.t -= dt) <= 0 && !q.w.vehicle && !q.w.seq) { q.w.fromZone = G.zoneIndex; q.w.board(v); } }
        const boardersDone = !(this.boardQueue || []).some((q) => q.t > 0) && (this.boarders || []).every((w) => w.seated || !w.vehicle);
        if (!this.declined) {
          const inside = this.playerInside, seated = !!p.seated;
          // far from the stop or at the wheel: a small note at the top instead of the whole card
          const far = !inside && (!!p.drive || Math.hypot(p.pos.x - v.group.position.x, p.pos.z - v.group.position.z) > 28);
          UI.vehPrompt((v.type === 'bus' ? 'اتوبوس' : 'کامیون') + ' اعزام به «' + ZONES[this.dest].name + '»',
            far ? 'منتظر توست تا ' + faTime(this.boardT) + ' · ایستگاه کنار جاده' : seated ? 'روی صندلی نشستی. منتظر بقیه کارگرها...' : inside ? 'نزدیک یک صندلی برو و دکمه «نشستن» را بزن.' : 'برای رفتن، سوار شو و بنشین. حرکت تا ' + faTime(this.boardT) + (this.boarders ? ' · سوار شده: ' + faNum(this.boarders.filter((w) => w.seated).length) + ' کارگر' : ''), true, far);
          if (seated && boardersDone) this.boardT = Math.min(this.boardT, 2.5);
          if (this.boardT <= 0) {
            if (seated) this.depart();
            else if (inside) { if (!this.warned) { this.warned = true; UI.toast('برای حرکت روی یک صندلی بنشین یا پیاده شو.', 'radio', 'راننده'); } this.boardT = 0; }
            else this.depart();
          }
        } else if (p.seated) { this.reopen(); } // said no, then got on and sat down after all
        else if (this.boardT <= 0 && (boardersDone || this.boardT < -40) && !this.playerInside) this.depart();
        break;
      }
      case 'returning': {
        // brake, then back up to the stop (stopping for anyone standing behind)
        if (v.speed > 0) { v.speed = Math.max(0, v.speed - 9 * dt); v.group.position.x += v.speed * dt; }
        else {
          const d = v.group.position.x - STOP_X;
          let want = -Math.min(7, Math.sqrt(2 * 1.6 * Math.max(0, d)) + 0.12);
          if (this.blocked(-1)) want = 0;
          v.speed = want < v.speed ? Math.max(want, v.speed - 2.4 * dt) : Math.min(want, v.speed + 6 * dt);
          v.group.position.x += v.speed * dt;
          this.beepT -= dt;
          if (this.beepT <= 0 && v.speed < -0.2) { this.beepT = 0.75; Audio.near('beep', v.group.position.x, v.group.position.z, 45); }
          if (v.group.position.x <= STOP_X + 0.02) {
            v.group.position.x = STOP_X; v.speed = 0; v.park(); v.doorTarget = 1; Audio.play('door'); Audio.engine(true, 0);
            this.boardT = 0; this.reopen();
          }
        }
        Audio.engine(true, Math.abs(v.speed) / 13);
        break;
      }
      case 'travelFade':
        v.group.position.x += v.speed * dt;
        break;
      case 'closing':
        this.t += dt;
        if (this.t > 1.5) { v.unpark(); this.state = 'leaving'; Audio.play('horn'); }
        break;
      case 'leaving':
        v.speed = this.blocked() ? damp(v.speed, 0, 4, dt) : Math.min(17, v.speed + 2.4 * dt);
        v.group.position.x += v.speed * dt;
        Audio.engine(true, v.speed / 17);
        if (this.withPlayer && v.group.position.x > 26) this.beginTravel();
        else if (!this.withPlayer && v.group.position.x > END_X) this.finish();
        break;
      case 'travel': {
        this.travelT += dt;
        const k = clamp(this.travelT / TRAVEL_TIME, 0, 1);
        v.speed = 23;
        this.game.highway.update(dt, v.speed);
        UI.travel(true, 'در مسیر ' + ZONES[this.dest].name, 'زمان رسیدن: ' + faTime(TRAVEL_TIME - this.travelT), k);
        if (k >= 1 && !this.arriving) this.arrive();
        break;
      }
    }
    if (v) v.update(dt);
  }
  // someone standing in front of the moving vehicle
  blocked(dir = 1) {
    const v = this.veh, p = G.player;
    if (this.playerAboard) return false;
    const check = (pos) => { const lz = (pos.x - v.group.position.x) * dir, lx = -(pos.z - v.group.position.z); return lz > v.len / 2 - 0.5 && lz < v.len / 2 + (dir > 0 ? 9 : 6) && Math.abs(lx) < v.halfW + 0.7; };
    if (check(p.pos)) { if (G.t > (this.hornT || 0)) { this.hornT = G.t + 2.5; Audio.play('horn'); } return true; }
    return false;
  }
  callBoarders() {
    const v = this.veh;
    const cand = shuffle(G.npcs.filter((w) => !w.vehicle && !w.seq && !w.seated && !w.fixed && this.exits.indexOf(w) < 0));
    const n = Math.min(v.freeSeats().length - 1, Math.max(2, Math.round(cand.length * 0.6)));
    this.boarders = cand.slice(0, n);
    this.boardQueue = this.boarders.map((w, i) => ({ w, t: i * 0.9 + rand(0, 0.6) }));
  }
  depart() {
    const v = this.veh;
    UI.vehPrompt(null);
    v.doorTarget = 0; Audio.play('door');
    this.withPlayer = !!G.player.seated;
    // workers still walking to the door give up
    for (const w of G.npcs) if (w.vehicle === v && !w.seated && !w.seq) { w.vehicle = null; w.state = 'idle'; w.timer = 1; w.setJob(w.job); w.fromZone = null; }
    this.state = 'closing'; this.t = 0;
    if (!this.withPlayer && this.mode === 'pickup') {
      UI.callHint(true);
      setTimeout(() => { if (this.state === 'closing' || this.state === 'leaving') UI.toast('ماشین اعزام بدون تو رفت! اگر می‌خواهی برگردد، دکمهٔ کامیون (بالای صفحه) را بزن.', 'radio', 'بی‌سیم', 6500); }, 1800);
    }
    if (!this.withPlayer) {
      const zp = G.save.zp;
      if (zp && zp.completed && zp.zone === G.zoneIndex && this.mode === 'pickup') { zp.completed = false; zp.need = zp.done + 2; UI.zoneProgress(zp); }
    }
  }
  // remove the vehicle and everyone in it
  finish() {
    const v = this.veh;
    for (const w of v.passengers.slice()) { const i = G.npcs.indexOf(w); if (i >= 0) G.npcs.splice(i, 1); w.dispose(); }
    v.passengers.length = 0;
    v.dispose();
    this.veh = null; G.vehicle = null; this.state = 'none';
    Audio.engine(false);
    UI.vehPrompt(null);
    this.boarders = null; this.boardQueue = null; this.exits = []; this.warned = false; this.withPlayer = false; this.recallQ = false;
  }
  // ---------------------------------------------------------------- travel between zones
  beginTravel() {
    this.state = 'travelFade';
    this.game.fade(true, () => {
      const v = this.veh;
      this.game.leaveZone();
      this.game.highway.show(true, ZONES[this.dest].name);
      v.group.position.set(-3.7, 0, 0); v.group.rotation.y = 0;
      this.travelT = 0; this.arriving = false; this.state = 'travel';
      this.game.cam.travelMode = 0;
      Audio.ambient('travel');
      G.save.stats.trips = (G.save.stats.trips || 0) + 1;
      this.game.fade(false);
    });
  }
  arrive() {
    this.arriving = true;
    this.game.fade(true, () => {
      const v = this.veh;
      this.game.highway.show(false);
      UI.travel(false);
      this.game.enterZone(this.dest, { arriving: true });
      v.group.position.set(START_X + 40, 0, LANE_Z); v.group.rotation.y = PI / 2; v.speed = 13;
      this.mode = 'drop'; this.state = 'arriving'; this.withPlayer = false;
      this.game.fade(false);
    });
  }
}
