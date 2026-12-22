import { THREE, G, PI, clamp, damp, dampAngle, angDiff, rand, smooth, lerp } from './core.js';
import { moveBody, groundHeight, isFree } from './physics.js';
import { flat } from './materials.js';
import { Audio } from './audio.js';
import { FX, emit } from './particles.js';
import { Shape } from './beasts.js';

// ---------------------------------------------------------------------------------------------
// Papi, a golden dog bought in the tool shop. He trots after you, sits and then lies down when you
// stand still, wags his tail, barks, fetches a thrown ball, loves being petted, rides next to you
// in the helicopter, waits outside cars and catches up through tunnels and across zones.
// ---------------------------------------------------------------------------------------------
const GOLD = 0xb98a52, CREAM = 0xe9d8b8, DARK = 0x1b1410;
const BODY_Y = 0.47;

function part(geo, mat, x, y, z, parent, cast = true) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = false; parent.add(m); return m;
}

function buildDog() {
  // one soft coat: every joint carries a smooth piece that slides into its neighbour
  const fur = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }), pink = flat(0xe86a7a, 0.6), red = flat(0xd0262a, 0.5), tagM = flat(0xffc21a, 0.3, 0.8);
  const GOLD2 = 0x94683a, root = new THREE.Group(); root.name = 'dog';
  const put = (sh, p) => part(sh.geo(), fur, 0, 0, 0, p);
  // the body pivots around the hind hips, so sitting tips it back on them
  const body = new THREE.Group(); body.position.set(0, BODY_Y, -0.24); root.add(body);
  put(new Shape().loft([[0.08, -0.12, 0.07, 0.085], [0.055, -0.01, 0.13, 0.145], [0.05, 0.14, 0.128, 0.132], [0.025, 0.32, 0.142, 0.17], [0.03, 0.45, 0.138, 0.175], [0.09, 0.57, 0.085, 0.12]], (x, y, z) => (y < 0 ? [GOLD, CREAM, -y * 14] : y > 0.13 ? [GOLD, GOLD2, (y - 0.13) * 9] : z > 0.5 ? CREAM : GOLD), { seg: 18, sub: 5, lump: 0.12 }), body);
  // neck and head
  const neck = new THREE.Group(); neck.position.set(0, 0.14, 0.52); body.add(neck);
  put(new Shape().loft([[-0.03, -0.09, 0.105, 0.14], [0.07, 0.01, 0.088, 0.108], [0.17, 0.075, 0.074, 0.085]], (x, y, z) => (z - y * 0.6 > 0.02 ? CREAM : GOLD), { seg: 14, lump: 0.1 }), neck);
  const collar = part(new THREE.TorusGeometry(0.09, 0.018, 8, 22), red, 0, 0.055, 0.03, neck); collar.rotation.x = PI / 2 + 0.6; collar.scale.set(1, 1.12, 1);
  part(new THREE.CylinderGeometry(0.025, 0.025, 0.01, 14), tagM, 0, -0.02, 0.125, neck).rotation.x = PI / 2 - 0.3;
  const head = new THREE.Group(); head.position.set(0, 0.17, 0.09); neck.add(head);
  const H = new Shape().loft([[0.02, -0.1, 0.062, 0.065], [0.045, -0.03, 0.1, 0.092], [0.035, 0.045, 0.093, 0.082], [0.002, 0.11, 0.058, 0.055], [-0.012, 0.18, 0.05, 0.044], [-0.012, 0.225, 0.034, 0.03]], (x, y, z) => (z > 0.07 && y < 0.01 ? CREAM : Math.abs(x) < 0.018 && z > 0.02 && y > 0.05 ? CREAM : GOLD), { seg: 18, sub: 5 });
  H.loft([[-0.045, 0.06, 0.04, 0.018], [-0.055, 0.14, 0.036, 0.016], [-0.052, 0.2, 0.024, 0.012]], CREAM, { seg: 10 }); H.both((k) => H.ball(k * 0.05, 0.088, 0.066, 0.02, GOLD2, 1.2, 0.5, 0.8)); put(H, head);
  const wetS = new Shape().ball(0, 0.012, 0.236, 0.024, DARK, 1.15, 0.85, 0.75); wetS.both((k) => { wetS.ball(k * 0.058, 0.058, 0.083, 0.0185, 0x2a1408, 0.9, 1, 0.75); wetS.ball(k * 0.062, 0.066, 0.098, 0.005, 0xffffff, 1, 1, 0.6, 6); }); part(wetS.geo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.16 }), 0, 0, 0, head);
  const ears = [];
  for (const sx of [-1, 1]) {
    const e = new THREE.Group(); e.position.set(sx * 0.082, 0.095, -0.015); head.add(e);
    put(new Shape().tube([new THREE.Vector3(-sx * 0.02, 0.0, 0), new THREE.Vector3(sx * 0.014, -0.03, 0.004), new THREE.Vector3(sx * 0.022, -0.1, 0.014), new THREE.Vector3(sx * 0.014, -0.165, 0.022)], [0.03, 0.044, 0.05, 0.016], [GOLD2, 0x70481f, 0.4], { seg: 10, flat: 0.3 }), e); e.rotation.z = sx * 0.25; ears.push(e);
  }
  const tongue = part(new THREE.SphereGeometry(1, 12, 8), pink, 0, -0.066, 0.18, head); tongue.scale.set(0.024, 0.007, 0.05); tongue.visible = false;
  // tail in two pieces, feathered below
  const tail = new THREE.Group(); tail.position.set(0, 0.14, -0.1); body.add(tail);
  put(new Shape().loft([[-0.02, 0.05, 0.045, 0.045], [0, -0.06, 0.036, 0.04], [-0.005, -0.2, 0.036, 0.048]], GOLD, { seg: 10 }), tail);
  const tail2 = new THREE.Group(); tail2.position.set(0, 0, -0.2); tail.add(tail2);
  put(new Shape().loft([[-0.004, 0.02, 0.035, 0.046], [-0.018, -0.1, 0.038, 0.066], [-0.01, -0.2, 0.026, 0.05], [0.01, -0.28, 0.008, 0.012]], (x, y) => (y < -0.02 ? CREAM : 0xc79a62), { seg: 10, lump: 0.25 }), tail2);
  // legs: hip, then a lower piece that folds at the knee or wrist
  const legs = [], v3 = (x, y, z) => new THREE.Vector3(x, y, z);
  for (const [x, z, front] of [[-0.085, 0.42, 1], [0.085, 0.42, 1], [-0.09, 0.02, 0], [0.09, 0.02, 0]]) {
    const hip = new THREE.Group(); hip.position.set(x, -0.02, z); body.add(hip); const kz = front ? 0 : -0.02;
    put(new Shape().tube([v3(0, 0.07, front ? -0.01 : 0.01), v3(0, 0, 0.005), v3(0, -0.12, front ? 0 : 0.015), v3(0, -0.22, kz)], front ? [0.05, 0.056, 0.043, 0.035] : [0.07, 0.082, 0.062, 0.036], GOLD, { seg: 12, sub: 3 }), hip);
    const knee = new THREE.Group(); knee.position.set(0, -0.22, kz); hip.add(knee);
    const Lo = new Shape().tube([v3(0, 0.012, 0), v3(0, -0.05, front ? 0 : -0.008), v3(0, -0.14, 0), v3(0, -0.2, 0.002)], [0.036, 0.034, 0.027, 0.032], front ? (x, y) => [GOLD, CREAM, -y * 9] : GOLD, { seg: 10 });
    Lo.loft([[-0.205, -0.03, 0.034, 0.026], [-0.21, 0.03, 0.043, 0.027], [-0.218, 0.072, 0.036, 0.02]], CREAM, { seg: 12 }); for (const q of [-0.024, 0, 0.024]) Lo.ball(q, -0.224, 0.086 - Math.abs(q) * 0.25, 0.013, 0x3a2a20, 0.6, 0.7, 1, 6); put(Lo, knee);
    legs.push({ hip, knee, front, ph: 0 });
  }
  root.traverse((o) => { if (o.geometry) o.geometry.userData.shared = true; });   // never freed with a zone it rides through
  return { root, body, neck, head, ears, tongue, tail, tail2, legs };
}

export class Dog {
  constructor(scene) {
    this.scene = scene; this.m = buildDog(); scene.add(this.m.root);
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.r = 0.26; this.h = 0.7; this.grounded = true; this.visY = 0;
    this.facing = 0; this.state = 'follow'; this.ph = 0; this.idleT = 0; this.sitK = 0; this.lieK = 0; this.happyT = 0;
    this.barkT = rand(4, 9); this.path = null; this.pi = 0; this.pathT = 0; this.stuckT = 0; this.pant = 0; this.spinK = 0;
    this.ride = null; this.hidden = false; this.on = false; this.zone = null; this.speed = 0; this.lastP = new THREE.Vector3();
    this.ball = null;
    this.m.root.visible = false;
  }
  get owned() { return (G.save.tools.dog || 0) > 0; }
  // set down beside the player (spawning, out of a car, after a trip)
  place(p, side = 1) {
    const f = p.facing, ox = Math.cos(f) * 1.1 * side - Math.sin(f) * 0.8, oz = -Math.sin(f) * 1.1 * side - Math.cos(f) * 0.8;
    let x = p.pos.x + ox, z = p.pos.z + oz;
    if (!isFree(x, z, 0.35)) { x = p.pos.x - Math.sin(f) * 1.2; z = p.pos.z - Math.cos(f) * 1.2; }
    if (!isFree(x, z, 0.3)) { x = p.pos.x; z = p.pos.z; }
    const y = groundHeight(x, p.pos.y + 0.6, z, 0.2);
    this.pos.set(x, Number.isFinite(y) ? y : p.pos.y, z); this.vel.set(0, 0, 0); this.visY = this.pos.y;
    this.facing = f; this.path = null; this.stuckT = 0;
    if (this.m.root.parent !== this.scene) this.scene.add(this.m.root);
    this.m.root.position.copy(this.pos); this.m.root.rotation.set(0, f, 0);
  }
  spawn() {
    const p = G.player; if (!p) return;
    this.on = true; this.place(p); this.m.root.visible = true; this.zone = G.zone;
    emit.confetti(this.pos.x, this.pos.y + 0.8, this.pos.z);
    Audio.play('bark'); this.happyT = 1.6;
  }
  // the emote menu: whistle him over
  call() {
    const p = G.player; if (!this.on || !p) return;
    Audio.play('whistle');
    if (this.ride || this.hidden) return;
    if (this.ball) this.dropBall(false);
    if (this.pos.distanceTo(p.pos) > 18) this.place(p);
    this.state = 'follow'; this.idleT = 0; this.barkT = 0.4; this.happyT = 0.8;
  }
  // the emote menu: throw a ball the way the camera looks; he runs, picks it up and brings it back
  throwBall(yaw) {
    const p = G.player; if (!this.on || !p || this.ride || this.hidden || p.drive || p.seated || p.seq) return false;
    if (!this.ball) {
      const g = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 10), flat(0xc8f02a, 0.7));
      g.castShadow = true; const seam = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.008, 4, 18), flat(0xffffff, 0.6)); g.add(seam);
      this.ball = { g, pos: new THREE.Vector3(), vel: new THREE.Vector3(), r: 0.08, h: 0.15, grounded: false, held: false, t: 0 };
    }
    const b = this.ball, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    b.pos.set(p.pos.x + fx * 0.5, p.pos.y + 1.6, p.pos.z + fz * 0.5);
    b.vel.set(fx * 12.5, 6.5, fz * 12.5); b.held = false; b.t = 0; b.grounded = false; b.rest = 0;
    if (b.g.parent !== this.scene) this.scene.add(b.g);
    b.g.position.copy(b.pos); b.g.visible = true;
    p.doEmote('cheer'); p.emoteT = 0.7;
    Audio.play('whoosh', 0.35); this.barkT = 0.3;
    this.state = 'fetch'; this.fetchT = 0; this.path = null; this.idleT = 0;
    return true;
  }
  dropBall(good) {
    const b = this.ball; if (!b) return;
    b.held = false; b.g.visible = false; if (b.g.parent) b.g.parent.remove(b.g);
    if (good) {
      const p = G.player; Audio.play('bark'); this.happyT = 1.4;
      G.save.stats.fetches = (G.save.stats.fetches || 0) + 1;
      if (G.game && G.game.achieve) G.game.achieve('fetch');
      if (p) for (let i = 0; i < 8; i++) FX.add.spawn(this.pos.x, this.pos.y + 0.9, this.pos.z, rand(-0.6, 0.6), rand(1.2, 2.2), rand(-0.6, 0.6), rand(0.7, 1.1), 0.16, 0.08, 1, 0.35, 0.55, 0.9, 0.6, -0.5);
    }
    this.state = 'follow';
  }
  // close by and turned towards him
  canPet(p) {
    if (!this.on || this.ride || this.hidden || this.state !== 'follow') return false;
    const dx = this.pos.x - p.pos.x, dz = this.pos.z - p.pos.z, d = Math.hypot(dx, dz);
    return d < 2.4 && Math.abs(p.pos.y - this.pos.y) < 0.8 && (d < 0.8 || Math.abs(angDiff(p.facing, Math.atan2(dx, dz))) < 1.1);
  }
  pet() {
    const p = G.player; if (!p) return;
    this.happyT = 2.2; this.state = 'follow'; this.idleT = 0; this.spinK = 1;
    Audio.play('yip'); setTimeout(() => Audio.play('bark', 0.8), 380);
    p.emote = null; p.doEmote('wave'); p.emoteT = 1.2;
    this.facing = Math.atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z);
    for (let i = 0; i < 10; i++) FX.add.spawn(this.pos.x + rand(-0.2, 0.2), this.pos.y + 0.9, this.pos.z + rand(-0.2, 0.2), rand(-0.5, 0.5), rand(1, 2.2), rand(-0.5, 0.5), rand(0.8, 1.3), 0.2, 0.1, 1, 0.3, 0.5, 0.95, 0.4, -0.6);
    G.save.stats.pets = (G.save.stats.pets || 0) + 1;
    if (G.game && G.game.achieve) G.game.achieve('dog');
  }
  // ------------------------------------------------------------------------------- every frame
  update(dt, p) {
    if (!this.on) { if (this.owned && p && G.state === 'play' && G.zone) this.spawn(); return; }
    if (!this.owned) { this.on = false; this.m.root.visible = false; return; }
    const root = this.m.root;
    // ---- inside vehicles: next to you in the helicopter, waiting unseen while you drive or ride
    const V = p.drive;
    if (V && V.kind === 'heli' && V.tilt) {
      if (this.ride !== V) {
        this.ride = V; this.hidden = false; if (this.ball) this.dropBall(false);
        V.tilt.add(root); root.position.set(0.38, 1.06 - 1.4, 0.7); root.rotation.set(0, 0, 0); root.visible = true;
        Audio.play('yip', 0.7);
      }
      this.sitK = damp(this.sitK, 1, 6, dt); this.lieK = damp(this.lieK, 0, 6, dt);
      this.pose(dt, 0, true);
      this.m.head.rotation.y = Math.sin(G.t * 0.4) * 0.5;
      return;
    }
    if (this.ride) { this.ride = null; this.place(p, -1); root.visible = true; this.barkT = 0.5; }
    const away = !!(V || p.seated || p.seq || (p.perch && (p.perch.train || p.perch.hideDog)) || (G.trip && G.trip.state === 'travel'));
    if (away) { if (!this.hidden) { this.hidden = true; root.visible = false; if (this.ball) this.dropBall(false); } return; }
    if (this.hidden) { this.hidden = false; root.visible = true; this.place(p); this.happyT = 1; this.barkT = 0.6; }
    if (G.zone !== this.zone) { this.zone = G.zone; this.place(p); }
    // ---- the ball flying, bouncing and rolling
    const b = this.ball;
    if (b && !b.held && b.g.visible) {
      const vy0 = b.vel.y;
      moveBody(b, dt);
      if (b.grounded) {
        if (vy0 < -2.5) { b.vel.y = -vy0 * 0.45; b.grounded = false; Audio.near('drop', b.pos.x, b.pos.z, 14); }
        b.vel.x = damp(b.vel.x, 0, 1.8, dt); b.vel.z = damp(b.vel.z, 0, 1.8, dt);
      }
      b.g.position.copy(b.pos); b.g.position.y += 0.075;
      b.g.rotation.x += b.vel.z * dt * 12; b.g.rotation.z -= b.vel.x * dt * 12;
      b.t += dt;
      if (b.pos.y < -20) this.dropBall(false);
    }
    // ---- where to go
    const dxp = p.pos.x - this.pos.x, dzp = p.pos.z - this.pos.z, dP = Math.hypot(dxp, dzp);
    let tx = this.pos.x, tz = this.pos.z, want = 0;
    if (this.state === 'fetch' && b) {
      this.fetchT += dt;
      tx = b.pos.x; tz = b.pos.z;
      const d = Math.hypot(tx - this.pos.x, tz - this.pos.z);
      want = d > 0.6 ? 8.5 : 2;
      if (d < 0.55 && Math.abs(b.pos.y - this.pos.y) < 0.6 && b.t > 0.25) { b.held = true; this.state = 'return'; Audio.play('yip', 0.6); this.path = null; }
      if (this.fetchT > 14 || (b.t > 3 && Math.abs(b.pos.y - this.pos.y) > 2.5 && Math.hypot(b.vel.x, b.vel.z) < 0.2)) {   // out of reach
        this.dropBall(false); this.barkT = 0.2;
        G.ui && G.ui.toast('پاپی به توپ نرسید! جای دیگری پرت کن.', '', null, 2200);
      }
    } else if (this.state === 'return' && b) {
      tx = p.pos.x; tz = p.pos.z; want = dP > 1.2 ? 7 : 0;
      if (dP < 1.25) this.dropBall(true);
    } else {
      // follow: a spot a little behind and to the side of you
      const f = p.facing, sx = this.side || (this.side = Math.random() < 0.5 ? -1 : 1);
      const gx = p.pos.x + Math.cos(f) * 0.9 * sx - Math.sin(f) * 0.9, gz = p.pos.z - Math.sin(f) * 0.9 * sx - Math.cos(f) * 0.9;
      const dg = Math.hypot(gx - this.pos.x, gz - this.pos.z);
      const pMove = Math.hypot(p.vel.x, p.vel.z);
      if (dg > (this.idleT > 0 ? 1.7 : 1.15) || (pMove > 0.5 && dg > 0.7)) { tx = gx; tz = gz; want = clamp(dg * 1.6, 1.5, dP > 8 ? 10 : Math.max(pMove * 1.15, 3.2)); }
      if (dP < 0.9) { tx = this.pos.x - dxp; tz = this.pos.z - dzp; want = 1.5; }   // too close: make room
    }
    // ---- around walls: a path from the navigation grid when the straight line is blocked
    const dT = Math.hypot(tx - this.pos.x, tz - this.pos.z);
    if (want > 0 && G.nav && dT > 2.5) {
      this.pathT -= dt;
      if (this.pathT <= 0) { this.pathT = 0.6; const los = G.nav.los(this.pos.x, this.pos.z, tx, tz); this.path = los ? null : G.nav.path(this.pos.x, this.pos.z, tx, tz); this.pi = 0; }
      if (this.path && this.path.length) {
        let w = this.path[this.pi];
        while (w && Math.hypot(w[0] - this.pos.x, w[1] - this.pos.z) < 0.7 && this.pi < this.path.length - 1) w = this.path[++this.pi];
        if (w) { tx = w[0]; tz = w[1]; }
      }
    } else this.path = null;
    let wx = tx - this.pos.x, wz = tz - this.pos.z; const wl = Math.hypot(wx, wz);
    if (wl > 1e-3) { wx /= wl; wz /= wl; } else want = 0;
    if (wl < 0.15) want = 0;
    // a short dash of happiness right after a pat
    if (this.happyT > 0) { this.happyT -= dt; if (this.state === 'follow' && dP < 2.4) want = 0; }
    this.vel.x = damp(this.vel.x, wx * want, 7, dt); this.vel.z = damp(this.vel.z, wz * want, 7, dt);
    // hop when the ground ahead steps up
    if (this.grounded && want > 1.5) {
      const ax = this.pos.x + wx * 0.5, az = this.pos.z + wz * 0.5, gy = groundHeight(ax, this.pos.y + 1.3, az, 0.15);
      if (gy > this.pos.y + 0.42 && gy < this.pos.y + 1.25) { this.vel.y = 6.2; this.grounded = false; }
    }
    moveBody(this, dt);
    if (this.pos.y < -15) this.place(p);
    if (this.grounded && Math.abs(this.pos.y - this.visY) < 0.5) this.visY = damp(this.visY, this.pos.y, 16, dt); else this.visY = this.pos.y;
    const hs = Math.hypot(this.vel.x, this.vel.z);
    this.speed = hs;
    // stuck or left far behind: catch up
    const moved = Math.hypot(this.pos.x - this.lastP.x, this.pos.z - this.lastP.z); this.lastP.copy(this.pos);
    if (want > 2 && moved < want * dt * 0.2) this.stuckT += dt; else this.stuckT = Math.max(0, this.stuckT - dt);
    if (dP > 30 || this.stuckT > 3.5 || (Math.abs(p.pos.y - this.pos.y) > 12 && p.grounded && dP < 30 && this.state === 'follow' && (this.upT = (this.upT || 0) + dt) > 6)) {
      this.upT = 0; this.stuckT = 0; if (this.state !== 'follow' && this.ball) this.dropBall(false);
      emit.dust(this.pos.x, this.pos.y, this.pos.z, 6, 0.6); this.place(p); emit.dust(this.pos.x, this.pos.y, this.pos.z, 8, 0.7);
    }
    if (hs > 0.3) this.facing = dampAngle(this.facing, Math.atan2(this.vel.x, this.vel.z), 9, dt);
    else if (this.happyT > 0 || dP < 4) this.facing = dampAngle(this.facing, Math.atan2(dxp, dzp), this.happyT > 0 ? 6 : 1.5, dt);
    // idle: sit after a while, lie down after a long while
    if (hs < 0.4 && this.state === 'follow' && this.happyT <= 0) this.idleT += dt; else this.idleT = 0;
    this.sitK = damp(this.sitK, this.idleT > 1.6 && this.idleT < 16 ? 1 : 0, 5, dt);
    this.lieK = damp(this.lieK, this.idleT >= 16 ? 1 : 0, 2.5, dt);
    this.pant = damp(this.pant, hs > 4 ? 1 : this.idleT > 0.5 && this.idleT < 25 ? 0.7 : 0, 1.5, dt);
    // barks: now and then, more when you are far or did something exciting
    this.barkT -= dt;
    if (this.barkT <= 0) {
      this.barkT = rand(10, 24);
      if (this.lieK < 0.5) Audio.near(Math.random() < 0.35 ? 'yip' : 'bark', this.pos.x, this.pos.z, 22);
    }
    root.position.set(this.pos.x, this.visY, this.pos.z);
    root.rotation.set(0, this.facing, 0);
    this.pose(dt, hs, false);
    // the ball in his mouth
    if (b && b.held) { this.m.head.updateWorldMatrix(true, false); b.g.position.set(0, -0.07, 0.2).applyMatrix4(this.m.head.matrixWorld); b.pos.copy(b.g.position); }
    // looking at you when resting
    const look = (this.sitK > 0.5 || this.lieK > 0.5 || this.happyT > 0) && dP < 8 ? clamp(angDiff(this.facing, Math.atan2(dxp, dzp)), -0.9, 0.9) : 0;
    this.m.head.rotation.y = damp(this.m.head.rotation.y, look, 4, dt);
    // dust puffs when running
    if (hs > 6 && this.grounded && Math.random() < dt * 8) FX.smoke.spawn(this.pos.x, this.pos.y + 0.05, this.pos.z, rand(-0.3, 0.3), rand(0.1, 0.4), rand(-0.3, 0.3), rand(0.6, 1), 0.2, 0.7, 0.62, 0.56, 0.48, 0.3, 1.5, 0);
  }
  // legs, body, tail, ears and tongue for a speed and the sit/lie weights
  pose(dt, hs, seated) {
    const m = this.m, sit = this.sitK * (1 - this.lieK), lie = this.lieK;
    const gallop = smooth(clamp((hs - 5) / 2.5, 0, 1)), amp = clamp(hs / 3, 0, 1) * (1 - sit) * (1 - lie);
    this.ph += dt * (hs < 0.2 ? 0 : 4.2 + hs * 1.25);
    const ph = this.ph;
    // body: tipped back on the hips to sit, flat down to lie, bouncing when galloping
    const bounce = Math.abs(Math.sin(ph)) * (0.02 + gallop * 0.05) * amp;
    m.body.position.y = BODY_Y - sit * 0.2 - lie * 0.29 + bounce;
    m.body.rotation.x = -sit * 0.62 + Math.sin(ph) * gallop * 0.12 * amp + lie * 0.03;
    m.body.rotation.z = lie * Math.sin(G.t * 0.25) * 0.02;
    // happy: a little hop and spin
    if (this.spinK > 0 && dt) { this.spinK = Math.max(0, this.spinK - dt * 1.1); m.body.position.y += Math.abs(Math.sin(this.spinK * PI * 3)) * 0.12; }
    for (let i = 0; i < 4; i++) {
      const L = m.legs[i], fr = L.front;
      // trot: diagonal pairs; gallop: front pair then hind pair, slightly offset
      const off = gallop > 0.5 ? (fr ? 0 : PI) + (i % 2) * 0.35 : (i === 0 || i === 3 ? 0 : PI);
      const s = Math.sin(ph + off), c = Math.cos(ph + off);
      let hip = s * (0.5 + gallop * 0.35) * amp, knee = (fr ? 1 : -1) * Math.max(0, c) * 0.9 * amp;
      if (fr) { hip += sit * 0.62 - lie * 1.35; knee += lie * 0.2; }
      else { hip += -sit * 1.05 - lie * 1.2; knee += sit * 2.3 + lie * 1.9; }
      L.hip.rotation.x = hip; L.knee.rotation.x = knee;
    }
    // head and neck: up when sitting, resting on the paws when lying
    m.neck.rotation.x = sit * 0.55 + lie * 0.35 - gallop * 0.25 * amp;
    m.head.rotation.x = -sit * 0.1 + lie * 0.35 + Math.sin(ph * 2) * 0.05 * amp;
    // tail: wagging hard when happy, gently otherwise, still when asleep
    const happy = this.happyT > 0 ? 1 : 0;
    const wag = (0.35 + happy * 0.55 + amp * 0.2) * (1 - lie * 0.7), wf = 9 + happy * 9;
    m.tail.rotation.y = Math.sin(G.t * wf) * wag;
    m.tail.rotation.x = -0.75 + lie * 0.6 - sit * 0.3 + amp * 0.2;
    m.tail2.rotation.y = Math.sin(G.t * wf - 0.8) * wag * 0.6;
    m.tail2.rotation.x = 0.3;
    // ears flop with each stride; tongue out panting
    for (let k = 0; k < 2; k++) { const sx = k ? 1 : -1; m.ears[k].rotation.z = sx * (0.22 + Math.sin(ph * 2 + k) * 0.18 * amp); m.ears[k].rotation.x = -gallop * 0.5 * amp; }
    m.tongue.visible = this.pant > 0.35;
    if (m.tongue.visible) m.tongue.position.y = -0.062 - Math.abs(Math.sin(G.t * 9)) * 0.012;
  }
}
