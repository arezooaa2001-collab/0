import { THREE, G, rand, randi, pick, clamp, damp, PI, faNum, faTime, shuffle } from './core.js';
import { Transport, SeatSeq, makePassengerLook } from './vehicles.js';
import { Worker } from './npc.js';
import { ZONES } from './zones.js';
import { LANE_Z } from './zonekit.js';
import { Audio } from './audio.js';
import { UI } from './ui.js';

const START_X = -175, STOP_X = 0, TRAVEL_TIME = 15;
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
    v.speed = 13;
    this.mode = mode;
    // passengers already riding: some stay on, some start working here
    const free = shuffle(v.seats.slice());
    const nTravel = randi(3, type === 'bus' ? 7 : 5);
    const nb = Math.min(4, Math.round(G.npcs.length * 0.5));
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
        let target = Math.min(13, Math.sqrt(2 * 1.9 * Math.max(0, d)) + 0.15);
        if (this.blocked()) target = 0;
        v.speed = Math.min(target, damp(v.speed, target, 2, dt));
        v.group.position.x += v.speed * dt;
        if (!this.honked && d < 45) { this.honked = true; Audio.play('horn'); }
        Audio.engine(true, v.speed / 13);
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
            if (!this.playerInside) { this.mode = 'empty'; this.state = 'boarding'; this.boardT = 6; UI.vehPrompt(null); this.declined = true; }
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
          UI.vehPrompt((v.type === 'bus' ? 'اتوبوس' : 'کامیون') + ' اعزام به «' + ZONES[this.dest].name + '»',
            seated ? 'روی صندلی نشستی. منتظر بقیه کارگرها...' : inside ? 'نزدیک یک صندلی برو و دکمه «نشستن» را بزن.' : 'برای رفتن، سوار شو و بنشین. حرکت تا ' + faTime(this.boardT) + (this.boarders ? ' · سوار شده: ' + faNum(this.boarders.filter((w) => w.seated).length) + ' کارگر' : ''));
          if (seated && boardersDone) this.boardT = Math.min(this.boardT, 2.5);
          if (this.boardT <= 0) {
            if (seated) this.depart();
            else if (inside) { if (!this.warned) { this.warned = true; UI.toast('برای حرکت روی یک صندلی بنشین یا پیاده شو.', 'radio', 'راننده'); } this.boardT = 0; }
            else this.depart();
          }
        } else if (this.boardT <= 0 && (boardersDone || this.boardT < -40) && !this.playerInside) this.depart();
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
        else if (!this.withPlayer && v.group.position.x > 180) this.finish();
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
  blocked() {
    const v = this.veh, p = G.player;
    if (this.playerAboard) return false;
    const check = (pos) => { const lz = pos.x - v.group.position.x, lx = -(pos.z - v.group.position.z); return lz > v.len / 2 - 0.5 && lz < v.len / 2 + 9 && Math.abs(lx) < v.halfW + 0.7; };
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
    this.boarders = null; this.boardQueue = null; this.exits = []; this.warned = false; this.withPlayer = false;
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
