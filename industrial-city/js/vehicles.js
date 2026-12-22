import { THREE, G, PI, rand, clamp, damp, dampAngle, angDiff, easeInOut, smooth, lerp } from './core.js';
import { M, paint, flat } from './materials.js';
import { T, ledTexture, plateTexture, signTexture } from './textures.js';
import { Batch, box, boxR, cyl, pipe, GEO, colBox, addGlow } from './build.js';
import { tree, mountains } from './nature.js';
import { Humanoid, randomLook } from './character.js';
import { Audio } from './audio.js';
import { emit } from './particles.js';
import { MovingCar } from './cars.js';
import { Kit, truckCabKit, steeringWheel, wheelMesh } from './kit.js';

// ---------------------------------------------------------------------------------------------
// Transport vehicles: a big city bus (2+2 seats, front door) or a worker truck (side benches,
// rear steps). Everything is built in local space: forward is +Z, the door side (right) is -X.
// ---------------------------------------------------------------------------------------------
export class Transport {
  constructor(type, destName) {
    this.type = type;
    this.group = new THREE.Group(); this.group.name = type;
    this.body = new THREE.Group(); this.group.add(this.body);
    this.roof = new THREE.Group(); this.body.add(this.roof);
    this.wheels = []; this.seats = []; this.local = []; this.world = [];
    this.doorOpen = 0; this.doorTarget = 0; this.speed = 0; this.parked = false;
    this.passengers = [];
    if (type === 'bus') this.buildBus(destName); else this.buildTruck(destName);
    this.group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  }
  lc(x, z, hx, hz, y0, y1) { this.local.push({ x, z, hx, hz, y0, y1 }); }
  // repaint the destination sign (a vehicle sent on to somewhere else)
  setDest(destName) {
    const m = this.destMat; if (!m) return;
    if (m.map) m.map.dispose();
    m.map = this.type === 'bus' ? ledTexture('اعزام به ' + destName) : signTexture(['اعزام به ' + destName], { bg: '#0b4d2c', w: 512, h: 108 });
    m.needsUpdate = true;
  }

  // ------------------------------------------------------------------ bus
  buildBus(dest) {
    const B = new Batch(), R = new Batch();
    const L = 12.4, W = 2.55, hl = L / 2, hw = W / 2, floor = 0.36;
    this.floor = floor; this.len = L; this.halfW = hw;
    const body = paint(0xf4f2ec, 0.32, 0.45), stripe = paint(0xff6a00, 0.35, 0.4), stripe2 = paint(0x1d4ea8, 0.35, 0.4), dark = M.black;
    const doorZ0 = 4.15, doorZ1 = 5.25;
    // floor and underbody
    const WZ = [3.2, -3.6], RA = 0.57, cut = (z0, z1, h) => { let out = [[z0, z1]]; for (const c of WZ) out = out.flatMap(([p, q]) => (c + h <= p || c - h >= q ? [[p, q]] : [[p, c - h], [c + h, q]].filter(([m, n]) => n - m > 0.02))); return out; };
    box(B, M.darkSteel, W - 0.9, floor - 0.22, L - 0.2, 0, 0.22, 0); box(B, M.rubber, W - 0.88, 0.02, L - 0.3, 0, floor - 0.01, 0, 0, { cast: false });
    for (const [p, q] of cut(-hl + 0.1, hl - 0.1, RA)) for (const sx of [1, -1]) { box(B, M.darkSteel, 0.4, floor - 0.22, q - p, sx * (hw - 0.25), 0.22, (p + q) / 2); box(B, M.rubber, 0.38, 0.02, q - p, sx * (hw - 0.26), floor - 0.01, (p + q) / 2, 0, { cast: false }); }
    box(B, M.lineYellow, 1.1, 0.025, 0.08, -0.6, floor + 0.005, doorZ0 - 0.1, 0, { cast: false });
    // lower walls
    // the skirts are cut out round the wheels
    const skirt = (z0, z1, sx) => {
      const S = new THREE.Shape(); S.moveTo(z0, 1.1); S.lineTo(z0, 0.28); const y0 = 0.28 - 0.5, hx = Math.sqrt(RA * RA - y0 * y0), a0 = Math.atan2(y0, hx);
      for (const c of [...WZ].sort((m, n) => m - n)) if (c - RA > z0 && c + RA < z1) { S.lineTo(c - hx, 0.28); S.absarc(c, 0.5, RA, PI - a0, a0, true); }
      S.lineTo(z1, 0.28); S.lineTo(z1, 1.1); S.closePath();
      const g = new THREE.ExtrudeGeometry(S, { depth: 0.06, bevelEnabled: false, curveSegments: 18 }); g.rotateY(-PI / 2); g.translate(sx > 0 ? hw : -hw + 0.06, 0, 0); B.addGeo(g, body);
    };
    skirt(-hl, hl, 1); skirt(-hl, doorZ0, -1); skirt(doorZ1, hl, -1);
    for (const sx of [1, -1]) {
      for (const [p, q] of cut(-hl, hl, 0.35)) box(B, stripe, 0.07, 0.12, q - p, sx * (hw - 0.03), 0.95, (p + q) / 2);
      for (const [p, q] of cut(-hl, hl, 0.45)) box(B, stripe2, 0.07, 0.05, q - p, sx * (hw - 0.03), 0.86, (p + q) / 2);
      // a black lip round each arch and darkness behind the wheel
      for (const c of WZ) { const lip = new THREE.TorusGeometry(RA, 0.03, 6, 24, PI * 1.24); lip.rotateZ(-PI * 0.12); lip.rotateY(PI / 2); lip.translate(sx * (hw - 0.005), 0.5, c); B.addGeo(lip, dark); const ring = new THREE.CylinderGeometry(RA + 0.02, RA + 0.02, 0.02, 24, 1); ring.rotateZ(PI / 2); ring.translate(sx * (hw - 0.36), 0.5, c); B.addGeo(ring, dark); }
    }
    // window band: pillars + glass
    for (const sx of [1, -1]) {
      for (let z = -hl + 0.05; z <= hl; z += 1.45) {
        if (sx < 0 && z > doorZ0 - 0.05 && z < doorZ1 + 0.05) continue;
        box(B, dark, 0.08, 1.4, 0.1, sx * (hw - 0.03), 1.1, z);
      }
      if (sx > 0) box(B, M.glass, 0.03, 1.4, L - 0.2, sx * (hw - 0.03), 1.1, 0, 0, { cast: false });
      else { box(B, M.glass, 0.03, 1.4, doorZ0 + hl - 0.1, -hw + 0.03, 1.1, (doorZ0 - hl) / 2, 0, { cast: false }); box(B, M.glass, 0.03, 1.4, hl - doorZ1 - 0.1, -hw + 0.03, 1.1, (doorZ1 + hl) / 2, 0, { cast: false }); }
      box(B, body, 0.06, 0.5, L, sx * (hw - 0.03), 2.5, 0);
    }
    box(B, body, 0.06, 0.5, doorZ1 - doorZ0, -hw + 0.03, 2.5, (doorZ0 + doorZ1) / 2);
    // front: lower panel, windshield, destination sign
    box(B, body, W, 0.75, 0.08, 0, 0.28, hl - 0.04);
    box(B, M.glass, W - 0.1, 1.6, 0.04, 0, 1.03, hl - 0.06, 0, { cast: false });
    box(B, dark, W, 0.08, 0.1, 0, 1.0, hl - 0.04); box(B, dark, 0.1, 1.7, 0.1, hw - 0.05, 1.0, hl - 0.04); box(B, dark, 0.1, 1.7, 0.1, -hw + 0.05, 1.0, hl - 0.04);
    box(B, body, W, 0.45, 0.08, 0, 2.62, hl - 0.04);
    box(B, dark, W + 0.04, 0.3, 0.2, 0, 0.22, hl + 0.02);
    for (const sx of [-0.95, 0.95]) { box(B, M.lamp, 0.36, 0.16, 0.05, sx, 0.62, hl + 0.01, 0, { cast: false }); box(B, M.amberLight, 0.14, 0.1, 0.05, sx * 0.7, 0.62, hl + 0.01, 0, { cast: false }); }
    // rear
    box(B, body, W, 2.72, 0.08, 0, 0.28, -hl + 0.04);
    box(B, M.glass, W - 0.5, 0.9, 0.04, 0, 1.5, -hl + 0.02, 0, { cast: false });
    box(B, dark, W + 0.04, 0.3, 0.2, 0, 0.22, -hl - 0.02);
    for (const sx of [-1.0, 1.0]) box(B, M.redLight, 0.18, 0.55, 0.05, sx, 0.75, -hl - 0.01, 0, { cast: false });
    box(B, paint(0x30353c, 0.6, 0.3), 1.4, 0.6, 0.03, 0, 0.6, -hl - 0.02);
    // mirrors
    for (const sx of [1, -1]) { pipe(B, dark, sx * hw, 2.3, hl - 0.3, sx * (hw + 0.35), 2.2, hl + 0.2, 0.025, 5); box(B, dark, 0.08, 0.45, 0.25, sx * (hw + 0.38), 1.75, hl + 0.2); }
    // interior: seats
    const seatX = [0.515, 0.945, -0.515, -0.945], rows = [3.0, 2.1, 1.2, 0.3, -0.6, -1.5, -2.4, -3.3, -4.2, -5.1];
    const frame = M.steel, pole = paint(0xf2b705, 0.4, 0.5);
    for (const rz of rows) {
      for (const side of [1, -1]) this.lc(side * 0.73, rz - 0.03, 0.42, 0.25, 0, floor + 1.05);
      for (const sx of seatX) {
        box(B, M.fabric, 0.42, 0.11, 0.44, sx, floor + 0.36, rz);
        boxR(B, M.fabric, 0.42, 0.62, 0.09, sx, floor + 0.78, rz - 0.24, -0.12, 0, 0);
        box(B, M.fabric, 0.3, 0.14, 0.08, sx, floor + 1.12, rz - 0.28);
        pipe(B, frame, sx, floor, rz, sx, floor + 0.36, rz, 0.025, 5);
        this.seats.push({ id: this.seats.length, x: sx, z: rz + 0.4, yaw: 0, y: floor, aisle: [0, rz + 0.4], occupant: null, seatZ: rz });
      }
      for (const side of [1, -1]) pipe(B, pole, side * 0.32, floor + 1.0, rz - 0.27, side * 0.32, floor + 1.12, rz - 0.27, 0.025, 5);
    }
    for (const z of [3.6, 0.75, -2.0]) for (const side of [1, -1]) pipe(B, pole, side * 0.33, floor, z, side * 0.33, 2.62, z, 0.022, 6);
    for (const side of [1, -1]) pipe(B, M.chrome, side * 0.42, 2.3, -5.6, side * 0.42, 2.3, 3.8, 0.02, 5, { cast: false });
    // driver cabin
    box(B, paint(0x30353c, 0.6, 0.3), 2.3, 0.9, 0.4, 0, floor, hl - 0.5);
    box(B, M.screen, 0.4, 0.2, 0.02, 0.6, floor + 0.85, hl - 0.6, 0, { cast: false });
    box(B, paint(0x30353c, 0.6, 0.3), 0.06, 1.2, 1.4, 0.24, floor, 4.6);
    box(B, M.fabric, 0.5, 0.12, 0.5, 0.7, floor + 0.36, 4.75);
    boxR(B, M.fabric, 0.5, 0.7, 0.1, 0.7, floor + 0.82, 4.48, -0.15, 0, 0);
    const wheel = steeringWheel(0.22, 0.028); wheel.position.set(0.7, floor + 1.02, 5.45); wheel.rotation.x = -0.9; this.body.add(wheel); this.steerW = wheel;
    pipe(B, dark, 0.7, floor + 0.55, 5.62, 0.7, floor + 0.95, 5.5, 0.03, 6);
    // pedals (clutch, brake, gas) and the gear lever on a console at the driver's right
    for (const [px, w, h] of [[0.88, 0.08, 0.12], [0.73, 0.1, 0.12], [0.55, 0.07, 0.18]]) boxR(B, M.darkSteel, w, h, 0.025, px, floor + 0.04, 5.38, -0.6, 0, 0);
    box(B, paint(0x30353c, 0.6, 0.3), 0.2, 0.42, 0.5, 0.36, floor, 5.05);
    pipe(B, M.chrome, 0.36, floor + 0.42, 5.1, 0.38, floor + 0.86, 5.0, 0.014, 6);
    B.add(GEO.sph, dark, 0.38, floor + 0.88, 5.0, 0, 0, 0, 0.045, 0.045, 0.045);
    this.lc(0.71, 4.975, 0.47, 0.975, 0, 2.5);
    // ceiling (hidden with the roof)
    box(R, paint(0xe8e6e0, 0.8, 0), W - 0.12, 0.05, L - 0.2, 0, 2.63, 0, 0, { cast: false });
    for (let z = -5; z <= 4; z += 2.2) box(R, M.lamp, 0.25, 0.03, 1.6, 0, 2.6, z, 0, { cast: false });
    box(R, body, W, 0.16, L, 0, 3.0, 0);
    box(R, paint(0xd8d8d4, 0.5, 0.3), 1.6, 0.35, 3.0, 0, 3.15, -3.5);
    box(R, paint(0xd8d8d4, 0.5, 0.3), 1.2, 0.2, 1.4, 0, 3.15, 2.5);
    // LED sign
    const led = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.3), new THREE.MeshBasicMaterial({ map: ledTexture('اعزام به ' + dest) })); led.material.userData.own = true;
    led.position.set(0, 2.86, hl + 0.005); this.body.add(led); this.led = led; this.destMat = led.material;
    const side = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.22), led.material); side.position.set(-hw - 0.005, 2.72, 3.0); side.rotation.y = -PI / 2; this.body.add(side);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.13), new THREE.MeshBasicMaterial({ map: plateTexture('۱۲ ع ۳۴۵ - ۱۱') })); plate.material.userData.own = true; plate.position.set(0, 0.5, -hl - 0.04); plate.rotation.y = PI; this.body.add(plate);
    this.lights = [[-0.95, 0.62, hl + 0.1], [0.95, 0.62, hl + 0.1]];
    B.build(this.body); R.build(this.roof);
    // door leaves (fold outward)
    this.doors = [];
    for (const [z0, dir] of [[doorZ0, 1], [doorZ1, -1]]) {
      const piv = new THREE.Group(); piv.position.set(-hw + 0.02, floor, z0); this.body.add(piv);
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.04, 2.2, 0.55), M.glass); leaf.position.set(0, 1.1, dir * 0.275); piv.add(leaf);
      const fr = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.2, 0.05), M.black); fr.position.set(0, 1.1, dir * 0.53); piv.add(fr);
      const fr2 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.55), M.black); fr2.position.set(0, 0.04, dir * 0.275); piv.add(fr2);
      piv.userData.dir = dir; this.doors.push(piv);
    }
    // wheels
    for (const z of WZ) for (const sx of [1, -1]) this.addWheel(sx * (hw - 0.17), 0.5, z, 0.5, 0.3);
    // colliders
    this.lc(0, 0, hw, hl, 0, floor);
    this.lc(hw - 0.03, 0, 0.09, hl, 0, 3.2);
    this.lc(-hw + 0.03, (doorZ0 - hl) / 2, 0.09, (doorZ0 + hl) / 2, 0, 3.2);
    this.lc(-hw + 0.03, (doorZ1 + hl) / 2, 0.09, (hl - doorZ1) / 2, 0, 3.2);
    this.lc(0, hl - 0.38, hw, 0.4, 0, 3.2);
    this.lc(0, -hl + 0.12, hw, 0.14, 0, 3.2);
    this.lc(0, 0, hw, hl, 2.65, 3.3);
    // paths (local): outside door -> inside -> aisle start
    this.entry = [[-2.3, 0, 4.7], [-1.55, 0, 4.7], [-0.8, floor, 4.6], [-0.05, floor, 3.75]];
    this.aisleX = 0;
    this.driver = new Humanoid(Object.assign(randomLook(), { helmet: '#f4f4f0', vest: '#1d4ea8' }));
    this.driver.root.position.set(0.7, floor, 4.75 + 0.4 - 0.43 + 0.03);
    this.driver.root.position.z = 4.75 + 0.42;
    this.body.add(this.driver.root);
    this.inside = { x0: -hw, x1: hw, z0: -hl, z1: hl, y0: 0, y1: 2.65 };
  }

  // ------------------------------------------------------------------ truck
  buildTruck(dest) {
    const B = new Batch(), R = new Batch();
    const floor = 1.25, hw = 1.25, zb0 = -5.7, zb1 = 1.6;
    this.floor = floor; this.halfW = hw; this.len = 11.4;
    const cabM = paint(0x2c6e49, 0.35, 0.45), dark = M.black, boards = M.wood;
    // chassis + bed
    box(B, M.darkSteel, 1.0, 0.35, 10.6, 0, 0.6, -0.6);
    box(B, M.plate, 2.5, 0.25, zb1 - zb0, 0, floor - 0.25, (zb0 + zb1) / 2);
    box(B, M.wood, 2.38, 0.02, zb1 - zb0 - 0.1, 0, floor, (zb0 + zb1) / 2, 0, { cast: false });
    for (const sx of [1, -1]) {
      box(B, boards, 0.08, 0.65, zb1 - zb0, sx * (hw - 0.04), floor, (zb0 + zb1) / 2);
      for (let z = zb0 + 0.3; z < zb1; z += 1.2) box(B, M.darkSteel, 0.1, 0.7, 0.08, sx * (hw - 0.02), floor, z);
    }
    box(B, boards, 2.5, 1.4, 0.1, 0, floor, zb1 + 0.05);
    // tailgate hanging down + steps
    boxR(B, boards, 2.3, 0.6, 0.06, 0, floor - 0.32, zb0 - 0.05, 0.1, 0, 0);
    box(B, M.plate, 1.2, 0.05, 0.4, 0, 0.37, -6.3); box(B, M.plate, 1.2, 0.05, 0.4, 0, 0.79, -5.9);
    for (const sx of [-0.6, 0.6]) pipe(B, M.darkSteel, sx, 0.3, -6.5, sx, floor, -5.7, 0.03, 5);
    for (const sx of [-0.55, 0.55]) pipe(B, M.steel, sx, floor, zb0 + 0.02, sx, floor + 1.4, zb0 + 0.02, 0.025, 5);
    // benches with legs, facing inward
    for (const sx of [1, -1]) {
      box(B, M.wood, 0.42, 0.06, zb1 - zb0 - 0.6, sx * 0.975, floor + 0.42, (zb0 + zb1) / 2 + 0.1);
      for (let z = zb0 + 0.6; z < zb1 - 0.2; z += 1.4) pipe(B, M.darkSteel, sx * 0.975, floor, z, sx * 0.975, floor + 0.42, z, 0.025, 5);
      this.lc(sx * 0.975, (zb0 + zb1) / 2 + 0.1, 0.22, (zb1 - zb0 - 0.6) / 2, 0, floor + 0.46);
      for (let i = 0; i < 10; i++) {
        const z = -4.8 + i * 0.62;
        this.seats.push({ id: this.seats.length, x: sx * (0.975 - 0.43), z, yaw: sx > 0 ? -PI / 2 : PI / 2, y: floor, aisle: [0, z], occupant: null, bench: true });
      }
    }
    // tarp: vertical sides + arch
    for (const sx of [1, -1]) B.add(GEO.plane || (GEO.plane = new THREE.PlaneGeometry(1, 1)), M.tarp, sx * hw, floor + 1.3, (zb0 + zb1) / 2, 0, sx > 0 ? -PI / 2 : PI / 2, 0, zb1 - zb0, 1.3, 1, { cast: true });
    const arch = new THREE.CylinderGeometry(hw, hw, zb1 - zb0, 18, 1, true, PI / 2, PI);
    R.add(arch, M.tarp, 0, floor + 1.95, (zb0 + zb1) / 2, PI / 2, 0, 0, 1, 1, 0.55);
    arch.dispose();
    const hoop = new THREE.TorusGeometry(hw, 0.03, 4, 14, PI);
    for (let z = zb0 + 0.3; z < zb1; z += 1.4) R.add(hoop, M.darkSteel, 0, floor + 1.95, z, 0, 0, 0, 1, 0.55, 1);
    hoop.dispose();
    box(R, M.tarp, 2.5, 0.08, 0.6, 0, floor + 2.6, zb0 + 0.3, 0);
    // cab: glazed cab-over with seats, dashboard, steering wheel, gear lever and pedals
    const ck = new Kit(), cab = truckCabKit(ck, 0x2c6e49, 1.95, 4.75, { hw, wz: 3.4, wr: 0.55 });
    ck.toBatch(B, 0, 0, 0, 0);
    B.add(GEO.cyl(14), M.chrome, 1.05, 0.75, 1.0, PI / 2, 0, 0, 0.3, 1.1, 0.3);
    pipe(B, M.chrome, -hw - 0.12, 1.2, 1.85, -hw - 0.12, 3.6, 1.85, 0.07, 8);
    for (const sx of [-1.0, 1.0]) box(B, M.redLight, 0.2, 0.15, 0.05, sx, 0.75, -6.05, 0, { cast: false });
    // side sign
    const sg = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.55), new THREE.MeshStandardMaterial({ map: signTexture(['اعزام به ' + dest], { bg: '#0b4d2c', w: 512, h: 108 }) })); sg.material.userData.own = true;
    sg.position.set(-hw - 0.01, floor + 1.0, -2.2); sg.rotation.y = -PI / 2; this.body.add(sg); this.destMat = sg.material;
    const sg2 = sg.clone(); sg2.position.x = hw + 0.01; sg2.rotation.y = PI / 2; this.body.add(sg2);
    this.lights = [[-0.9, 0.95, 4.85], [0.9, 0.95, 4.85]];
    B.build(this.body); R.build(this.roof);
    this.doors = [];
    for (const z of [3.4]) for (const sx of [1, -1]) this.addWheel(sx * 1.05, 0.55, z, 0.55, 0.36);
    for (const z of [-3.4, -4.6]) for (const sx of [1, -1]) this.addWheel(sx * 1.0, 0.55, z, 0.55, 0.5);
    // colliders
    this.lc(0, (zb0 + zb1) / 2, hw, (zb1 - zb0) / 2, 0, floor);
    this.lc(0, -6.3, 0.6, 0.2, 0, 0.42);
    this.lc(0, -5.9, 0.6, 0.2, 0, 0.84);
    this.lc(hw - 0.02, (zb0 + zb1) / 2, 0.08, (zb1 - zb0) / 2, 0, floor + 2.5);
    this.lc(-hw + 0.02, (zb0 + zb1) / 2, 0.08, (zb1 - zb0) / 2, 0, floor + 2.5);
    this.lc(0, zb1 + 0.08, hw, 0.1, 0, floor + 2.5);
    this.lc(0, 3.33, hw, 1.42, 0, 3.15);
    this.lc(0, (zb0 + zb1) / 2, hw, (zb1 - zb0) / 2, floor + 2.25, floor + 2.7);
    this.entry = [[0, 0, -7.6], [0, 0.42, -6.3], [0, 0.84, -5.9], [0, floor, -5.3]];
    this.aisleX = 0;
    this.driver = new Humanoid(Object.assign(randomLook(), { helmet: '#f4f4f0', vest: '#2c6e49' }));
    this.driver.root.position.set(cab.driver.x, cab.driver.y, cab.driver.z);
    this.body.add(this.driver.root);
    this.steerW = steeringWheel(cab.steer.r, 0.025); this.steerW.position.set(cab.steer.x, cab.steer.y, cab.steer.z); this.steerW.rotation.x = cab.steer.rx; this.body.add(this.steerW);
    this.inside = { x0: -hw, x1: hw, z0: zb0, z1: zb1, y0: 0.9, y1: floor + 2.25 };
  }

  addWheel(x, y, z, r, w) {
    const g = wheelMesh(r, w); g.position.set(x, y, z);
    this.body.add(g); this.wheels.push({ g, r });
  }

  // world transform helpers
  toWorld(lx, ly, lz, out = new THREE.Vector3()) { out.set(lx, ly, lz); return this.group.localToWorld(out); }
  park() {
    this.group.updateMatrixWorld(true);
    this.unpark();
    const yaw = this.group.rotation.y, c = Math.cos(yaw), s = Math.sin(yaw), px = this.group.position.x, pz = this.group.position.z;
    for (const l of this.local) {
      const wx = px + l.x * c + l.z * s, wz = pz - l.x * s + l.z * c;
      const col = colBox(wx, wz, l.hx, l.hz, l.y0, l.y1, yaw, G.colliders, 'veh');
      this.world.push(col);
    }
    this.parked = true;
  }
  unpark() {
    for (const c of this.world) { const i = G.colliders.indexOf(c); if (i >= 0) G.colliders.splice(i, 1); }
    this.world.length = 0; this.parked = false;
  }
  // is a world point inside the passenger space
  contains(p, pad = 0) {
    const v = this.group.worldToLocal(_v.copy(p));
    const b = this.inside;
    return v.x > b.x0 - pad && v.x < b.x1 + pad && v.z > b.z0 - pad && v.z < b.z1 + pad && v.y > b.y0 - 0.5 && v.y < b.y1 + 0.5;
  }
  freeSeats() { return this.seats.filter((s) => !s.occupant && !s.reserved); }
  nearestSeat(worldPos, maxD = 1.3) {
    const v = this.group.worldToLocal(_v.copy(worldPos));
    let best = null, bd = maxD;
    for (const s of this.seats) {
      if (s.occupant || s.reserved) continue;
      const d = Math.min(Math.hypot(v.x - s.aisle[0], v.z - s.aisle[1]), Math.hypot(v.x - s.x, v.z - s.z));
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }
  update(dt) {
    this.doorOpen = damp(this.doorOpen, this.doorTarget, 5, dt);
    for (const d of this.doors) d.rotation.y = -d.userData.dir * this.doorOpen * 1.45;
    const spin = (this.speed * dt);
    for (const w of this.wheels) w.g.rotation.x += spin / w.r;
    // body sway from acceleration
    const acc = (this.speed - (this.lastSpeed || 0)) / Math.max(dt, 1e-3); this.lastSpeed = this.speed;
    this.body.rotation.x = damp(this.body.rotation.x, clamp(-acc * 0.004, -0.03, 0.03), 4, dt);
    const sp = Math.abs(this.speed);
    this.body.position.y = Math.sin(G.t * 9) * 0.008 * Math.min(1, sp / 5);
    this.body.rotation.z = Math.sin(G.t * 1.3) * 0.006 * Math.min(1, sp / 5);
    if (this.steerW) this.steerW.rotation.z = Math.sin(G.t * 0.6) * 0.35 * Math.min(1, sp / 4);
    this.driver.update(dt, { sit: 1, drive: true, grounded: true });
    for (const p of this.passengers) if (p.seated) p.sway = this.body.rotation.x * 10 + this.body.rotation.z * 20;
  }
  dispose() {
    this.unpark();
    this.driver.dispose();
    this.group.traverse((o) => {
      if (!o.isMesh) return;
      if (!o.geometry.userData.shared) o.geometry.dispose();
      if (o.material.userData && o.material.userData.own) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); }
    });
    if (this.group.parent) this.group.parent.remove(this.group);
  }
}
const _v = new THREE.Vector3();

// ---------------------------------------------------------------------------------------------
// Seat sequences: walk to the row, step in, turn round with the seat behind, lower down with
// knees and hips bending (feet stay planted), and the reverse for standing up.
// actor: { hum, facing, seqSpeed, seatSit }
// ---------------------------------------------------------------------------------------------
export class SeatSeq {
  constructor(actor, veh, seat, mode, extra = []) {
    this.a = actor; this.v = veh; this.seat = seat; this.mode = mode; this.done = false;
    const r = actor.hum.root;
    if (r.parent !== veh.group) {
      veh.group.attach(r);
      r.rotation.set(0, actor.facing - veh.group.rotation.y, 0);
      actor.facing = r.rotation.y;
    }
    this.steps = [];
    const st = [seat.x, seat.y, seat.z], ai = [seat.aisle[0], seat.y, seat.aisle[1]];
    if (mode === 'sit') {
      for (const p of extra) this.steps.push({ t: 'walk', p });
      // along the aisle to the row, then into the legroom
      if (Math.hypot(r.position.x - ai[0], r.position.z - ai[2]) > 0.15) this.steps.push({ t: 'walk', p: ai });
      this.steps.push({ t: 'walk', p: st, slow: true });
      this.steps.push({ t: 'turn', yaw: seat.yaw });
      this.steps.push({ t: 'sit', d: 1.25 });
      seat.reserved = true;
    } else {
      this.steps.push({ t: 'stand', d: 1.0 });
      this.steps.push({ t: 'walk', p: ai, slow: true });
      for (const p of extra) this.steps.push({ t: 'walk', p });
    }
    this.i = 0; this.k = 0;
    actor.seatSit = mode === 'sit' ? 0 : 1;
    if (mode === 'sit') actor.seatSit = 0;
  }
  update(dt) {
    if (this.done) return true;
    const a = this.a, r = a.hum.root, s = this.steps[this.i];
    if (!s) { this.done = true; return true; }
    a.seqSpeed = 0;
    if (s.t === 'walk') {
      const dx = s.p[0] - r.position.x, dz = s.p[2] - r.position.z, d = Math.hypot(dx, dz);
      const sp = s.slow ? 0.9 : 1.45;
      if (d < 0.04) { r.position.x = s.p[0]; r.position.z = s.p[2]; r.position.y = s.p[1]; this.i++; return false; }
      const step = Math.min(d, sp * dt);
      r.position.x += (dx / d) * step; r.position.z += (dz / d) * step;
      r.position.y = damp(r.position.y, s.p[1], 10, dt);
      const want = Math.atan2(dx, dz);
      // short sideways shuffles keep the current heading
      if (!(s.slow && d < 0.55 && Math.abs(angDiff(a.facing, want)) > 1.2)) a.facing = dampAngle(a.facing, want, 10, dt);
      a.seqSpeed = sp;
    } else if (s.t === 'turn') {
      const diff = angDiff(a.facing, s.yaw);
      a.facing = dampAngle(a.facing, s.yaw, 7, dt);
      a.seqSpeed = Math.min(0.7, Math.abs(diff) * 1.5);
      if (Math.abs(diff) < 0.03) { a.facing = s.yaw; this.i++; }
    } else if (s.t === 'sit' || s.t === 'stand') {
      this.k += dt / s.d;
      const k = Math.min(1, this.k);
      // slow, controlled descent: ease in-out with extra settle at the end
      const e = s.t === 'sit' ? easeInOut(k) : 1 - easeInOut(k);
      a.seatSit = e;
      if (k >= 1) {
        this.i++; this.k = 0;
        if (s.t === 'sit') { this.seat.occupant = a; this.seat.reserved = false; Audio.play('sit'); }
        else { this.seat.occupant = null; }
      }
    }
    r.rotation.y = a.facing;
    return false;
  }
}

// ---------------------------------------------------------------------------------------------
// Highway shown while travelling between zones (scenery scrolls past the vehicle).
// ---------------------------------------------------------------------------------------------
export class Highway {
  constructor(scene) {
    this.group = new THREE.Group(); this.group.visible = false; scene.add(this.group);
    const B = new Batch();
    B.add(GEO.plane || (GEO.plane = new THREE.PlaneGeometry(1, 1)), M.grass, 0, -0.03, 0, -PI / 2, 0, 0, 900, 900, 1, { cast: false });
    mountains({ group: this.group }, Array.from({ length: 30 }, (_, i) => { const a = (i / 30) * PI * 2, r = rand(320, 450); return [Math.cos(a) * r, Math.sin(a) * r, rand(80, 140), rand(70, 170), rand(0.7, 1), rand(0, 3)]; }),
      (x) => { const t = Math.max(0, Math.min(1, (Math.abs(x) - 60) / 90)); return t * t * (3 - 2 * t); }, M.mountain, 600, false);
    B.build(this.group);
    this.scroll = new THREE.Group(); this.group.add(this.scroll);
    const S = new Batch(), SEG = 100;
    this.SEG = SEG;
    for (let k = -3; k <= 4; k++) {
      const z0 = k * SEG;
      S.add(GEO.plane, M.asphalt, 0, 0.02, z0 + SEG / 2, -PI / 2, 0, 0, 16, SEG, 1, { cast: false });
      S.add(GEO.plane, M.gravel, 0, 0.01, z0 + SEG / 2, -PI / 2, 0, 0, 24, SEG, 1, { cast: false });
      for (let z = 0; z < SEG; z += 8) S.add(GEO.plane, M.lineWhite, 0, 0.04, z0 + z + 2, -PI / 2, 0, 0, 0.15, 4, 1, { cast: false });
      for (const sx of [-7.4, 7.4]) S.add(GEO.plane, M.lineWhite, sx, 0.04, z0 + SEG / 2, -PI / 2, 0, 0, 0.15, SEG, 1, { cast: false });
      for (const sx of [-8.6, 8.6]) {
        box(S, M.steel, 0.08, 0.3, SEG, sx, 0.5, z0 + SEG / 2);
        for (let z = 0; z < SEG; z += 4) box(S, M.darkSteel, 0.1, 0.7, 0.1, sx, 0, z0 + z);
      }
      for (let z = 10; z < SEG; z += 50) { const sx = 9.4; cyl(S, M.darkSteel, 0.1, 8, sx, 0, z0 + z, 8); pipe(S, M.darkSteel, sx, 8, z0 + z, sx - 2.5, 8.2, z0 + z, 0.06, 6); box(S, M.lamp, 0.6, 0.1, 0.3, sx - 2.6, 8.1, z0 + z, 0, { cast: false }); }
      const rr = (a) => ((Math.sin(a * 91.7 + 3.1) * 43758.5) % 1 + 1) % 1;
      for (let i = 0; i < 16; i++) { const side = i % 2 ? 1 : -1; tree(S, side * (14 + rr(i) * 30), z0 + rr(i + 5) * SEG, 0.9 + rr(i + 9) * 0.8); }
      for (let i = 0; i < 3; i++) { const side = i % 2 ? 1 : -1; S.add(GEO.cyl(8), M.darkSteel, side * 30, 9, z0 + 20 + i * 30, 0, 0, 0, 0.25, 18, 0.25); }
    }
    S.build(this.scroll);
    // highway sign
    this.sign = new THREE.Mesh(new THREE.PlaneGeometry(7, 2.2), new THREE.MeshStandardMaterial({ map: signTexture(['صنعت‌شهر'], { bg: '#0b6a3a', w: 512, h: 160 }) }));
    this.sign.position.set(0, 0, 0); this.sign.rotation.y = PI;
    this.signG = new THREE.Group(); this.signG.position.set(-10.5, 0, 300); this.group.add(this.signG);
    this.sign.position.y = 5.6; this.signG.add(this.sign);
    for (const sx of [-2.8, 2.8]) { const post = new THREE.Mesh(GEO.cyl(8), M.darkSteel); post.scale.set(0.12, 6.7, 0.12); post.position.set(sx, 3.35, 0.05); post.castShadow = true; this.signG.add(post); }
    const back = new THREE.Mesh(GEO.box, M.darkSteel); back.scale.set(7.1, 2.3, 0.06); back.position.set(0, 5.6, 0.05); this.signG.add(back);
    pipe(S, M.darkSteel, 0, 0, 0, 0, 0.01, 0, 0.01, 3);
    // oncoming traffic: real cars with an interior and a driver
    this.cars = [];
    for (let i = 0; i < 5; i++) {
      const car = new MovingCar(this.group, [0xb3261e, 0xe8e8e8, 0x1f5f9e, 0x2b2b2b, 0xf2b705][i]);
      car.group.position.set(3.7 + (i % 2) * 3, 0, -200 + i * 90); car.group.rotation.y = PI;
      this.cars.push(car);
    }
    this.grassTex = M.grass;
  }
  show(on, destName) {
    this.group.visible = on; if (G.env) G.env.map.mute(on);
    if (on && destName) { this.sign.material.map.dispose(); this.sign.material.map = signTexture([destName, '۲ کیلومتر'], { bg: '#0b6a3a', w: 512, h: 160 }); this.sign.material.needsUpdate = true; this.signG.position.z = 240; this.signG.visible = true; }
  }
  update(dt, speed) {
    this.scroll.position.z -= speed * dt;
    if (this.scroll.position.z < -this.SEG) this.scroll.position.z += this.SEG;
    for (const c of this.cars) { const g = c.group; g.position.z -= (speed + 18) * dt; if (g.position.z < -250) g.position.z += 470; if (Math.abs(g.position.z) < 90) c.update(dt, 18, 0); }
    if (this.signG.visible) { this.signG.position.z -= speed * dt; if (this.signG.position.z < -40) this.signG.visible = false; }
  }
}

export function makePassengerLook() { return randomLook(); }
