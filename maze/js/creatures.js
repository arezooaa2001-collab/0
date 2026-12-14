// creatures.js — friendly toy-like creature models, their behaviour, projectiles, and sparkle particles
'use strict';

const GEO = {}, MAT = {};
const geo = (k, f) => GEO[k] || (GEO[k] = f());
function mat(c, o) {
  const k = c + (o ? JSON.stringify(o) : '');
  if (!MAT[k]) { const m = new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.45, emissive: c, emissiveIntensity: 0.12 }, o || {})); MAT[k] = m; }
  return MAT[k];
}
function mesh(p, g, m, x, y, z, sx, sy, sz) { const o = new THREE.Mesh(g, m); o.position.set(x || 0, y || 0, z || 0); if (sx !== undefined) o.scale.set(sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz); p.add(o); return o; }
const SPH = (r, w, h) => geo('s' + r + (w || ''), () => new THREE.SphereGeometry(r, w || 18, h || 12));
function cuteEyes(p, y, z, s, spread, x0) {
  const out = [];
  for (const side of [-1, 1]) {
    const e = new THREE.Group(); e.position.set((x0 || 0) + side * spread, y, z); p.add(e);
    mesh(e, SPH(1), mat('#ffffff', { emissiveIntensity: 0.35, roughness: 0.2 }), 0, 0, 0, s);
    mesh(e, SPH(1), mat('#1b1530', { emissiveIntensity: 0, roughness: 0.1 }), 0, 0, s * 0.55, s * 0.58, s * 0.62, s * 0.5);
    mesh(e, SPH(1), mat('#ffffff', { emissiveIntensity: 1 }), s * 0.2, s * 0.25, s * 0.92, s * 0.18);
    out.push(e);
  }
  return out;
}
function smile(p, y, z, w) { const o = mesh(p, geo('smile', () => new THREE.TorusGeometry(1, 0.16, 6, 16, Math.PI)), mat('#3a1f2a', { emissiveIntensity: 0 }), 0, y, z, w); o.rotation.z = Math.PI; return o; }
function blush(p, y, z, spread, r) { for (const s of [-1, 1]) mesh(p, SPH(1, 10, 8), mat('#ff8fb0', { transparent: true, opacity: 0.6, emissiveIntensity: 0.2 }), s * spread, y, z, r, r * 0.6, r * 0.3); }
let stripeTex = null;

const MODELS = {
  slime(c) {
    const b = c.body;
    mesh(b, SPH(0.5, 24, 16), mat(c.col, { transparent: true, opacity: 0.85, roughness: 0.12, emissiveIntensity: 0.2 }), 0, 0.41, 0, 1, 0.82, 1);
    mesh(b, SPH(0.3), mat(shadeHex(c.col, -0.3), { emissiveIntensity: 0.1 }), 0, 0.36, 0, 1, 0.8, 1);
    mesh(b, SPH(0.08), mat('#ffffff', { transparent: true, opacity: 0.7, emissiveIntensity: 0.6 }), -0.2, 0.68, 0.22);
    cuteEyes(b, 0.52, 0.36, 0.085, 0.15); smile(b, 0.38, 0.44, 0.06); blush(b, 0.42, 0.42, 0.25, 0.06);
    return (dt, t) => { const s = c.squash; b.scale.set(1 + s * 0.25, 1 - s * 0.35, 1 + s * 0.25); };
  },
  beetle(c) {
    const b = c.body, dark = mat('#2a2530', { emissiveIntensity: 0.05 });
    const shell = mesh(b, geo('shell', () => new THREE.SphereGeometry(0.42, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2)), mat(c.col, { roughness: 0.22, metalness: 0.2 }), 0, 0.16, -0.02, 1, 0.75, 1.2);
    mesh(b, SPH(0.36), dark, 0, 0.16, 0, 1.05, 0.35, 1.25);
    for (const [x, z] of [[-0.18, 0.05], [0.18, 0.05], [-0.14, -0.25], [0.14, -0.25]]) mesh(b, SPH(0.07, 10, 8), dark, x, 0.42, z, 1, 0.4, 1);
    mesh(b, geo('bk', () => new THREE.BoxGeometry(0.02, 0.02, 0.85)), dark, 0, 0.47, -0.03);
    mesh(b, SPH(0.2), mat(shadeHex(c.col, -0.45)), 0, 0.24, 0.5);
    cuteEyes(b, 0.3, 0.64, 0.07, 0.085);
    for (const s of [-1, 1]) { const a = mesh(b, geo('ant', () => new THREE.CylinderGeometry(0.012, 0.012, 0.3, 5)), dark, s * 0.08, 0.5, 0.6); a.rotation.set(0.6, 0, -s * 0.5); mesh(b, SPH(0.035, 8, 6), mat(c.col), s * 0.16, 0.62, 0.7); }
    const legs = [];
    for (const s of [-1, 1]) for (const z of [-0.22, 0.02, 0.26]) { const pv = new THREE.Group(); pv.position.set(s * 0.3, 0.14, z); b.add(pv); const l = mesh(pv, geo('leg', () => new THREE.CylinderGeometry(0.022, 0.018, 0.3, 5)), dark, s * 0.1, -0.06, 0); l.rotation.z = s * 1.1; legs.push([pv, s, z]); }
    return (dt, t) => { const w = c.moveAmt; legs.forEach(([pv, s, z], i) => { pv.rotation.y = Math.sin(t * 22 + i * 2.1) * 0.5 * w; pv.rotation.z = Math.cos(t * 22 + i * 2.1) * 0.15 * w; }); b.position.y = Math.abs(Math.sin(t * 22)) * 0.02 * w; };
  },
  mushroom(c) {
    const b = c.body, cream = mat('#f3ead2', { emissiveIntensity: 0.1 });
    mesh(b, geo('stem', () => new THREE.CylinderGeometry(0.24, 0.3, 0.55, 16)), cream, 0, 0.32, 0);
    mesh(b, geo('capu', () => new THREE.CylinderGeometry(0.5, 0.42, 0.05, 20)), mat('#e8d9b8'), 0, 0.6, 0);
    const cap = mesh(b, geo('mcap', () => new THREE.SphereGeometry(0.56, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2)), mat(c.col, { roughness: 0.35 }), 0, 0.58, 0, 1, 0.72, 1);
    for (let i = 0; i < 7; i++) { const a = i * 2.4, e = i === 0 ? 0 : 0.75; const x = Math.sin(e) * Math.cos(a) * 0.56, z = Math.sin(e) * Math.sin(a) * 0.56, y = Math.cos(e) * 0.56 * 0.72; const d = mesh(b, SPH(0.09, 10, 8), mat('#ffffff', { emissiveIntensity: 0.3 }), x, 0.58 + y, z, 1, 0.35, 1); d.lookAt(x * 3, 0.58 + y * 3 + 0.5, z * 3); }
    cuteEyes(b, 0.4, 0.25, 0.07, 0.09); smile(b, 0.27, 0.285, 0.045); blush(b, 0.32, 0.27, 0.17, 0.05);
    const feet = [-1, 1].map(s => mesh(b, SPH(0.1, 10, 8), cream, s * 0.13, 0.06, 0.06, 1, 0.6, 1.3));
    return (dt, t) => { const w = c.moveAmt; b.rotation.z = Math.sin(t * 9) * 0.12 * w; feet.forEach((f, i) => f.position.z = 0.06 + Math.sin(t * 9 + i * Math.PI) * 0.1 * w); cap.scale.y = 0.72 + c.squash * 0.15; };
  },
  bee(c) {
    const b = c.body;
    if (!stripeTex) { const a = canv(32, 64), x = a.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 32, 64); x.fillStyle = '#2a2230'; for (const y of [22, 36]) x.fillRect(0, y, 32, 8); stripeTex = new THREE.CanvasTexture(a); stripeTex.encoding = THREE.sRGBEncoding; }
    const bod = mesh(b, SPH(0.34, 22, 16), new THREE.MeshStandardMaterial({ color: c.col, map: stripeTex, roughness: 0.5, emissive: c.col, emissiveIntensity: 0.12 }), 0, 0, -0.05, 0.9, 1.2, 0.85); bod.rotation.x = Math.PI / 2;
    mesh(b, SPH(0.25), mat(c.col), 0, 0.06, 0.36); cuteEyes(b, 0.12, 0.54, 0.075, 0.1); smile(b, 0.0, 0.58, 0.04); blush(b, 0.04, 0.55, 0.15, 0.04);
    mesh(b, geo('sting', () => new THREE.ConeGeometry(0.05, 0.14, 8)), mat('#2a2230'), 0, -0.02, -0.5).rotation.x = -Math.PI / 2;
    for (const s of [-1, 1]) { const a = mesh(b, geo('ant', () => new THREE.CylinderGeometry(0.012, 0.012, 0.3, 5)), mat('#2a2230'), s * 0.08, 0.3, 0.42); a.rotation.set(0.5, 0, -s * 0.4); }
    const wings = [-1, 1].map(s => { const pv = new THREE.Group(); pv.position.set(s * 0.12, 0.26, -0.02); b.add(pv); const w = mesh(pv, geo('wing', () => new THREE.CircleGeometry(0.26, 16)), mat('#eaf6ff', { transparent: true, opacity: 0.55, side: THREE.DoubleSide, emissiveIntensity: 0.4 }), s * 0.18, 0.06, 0, 0.6, 1, 1); w.rotation.set(-Math.PI / 2, 0, s * 0.3); return [pv, s]; });
    return (dt, t) => { wings.forEach(([pv, s]) => pv.rotation.z = s * (0.35 + Math.sin(t * 45) * 0.45)); b.rotation.x = Math.sin(t * 3) * 0.1; };
  },
  frog(c) {
    const b = c.body, light = mat('#f4f1c8');
    mesh(b, SPH(0.42), mat(c.col), 0, 0.3, 0, 1.05, 0.72, 1); mesh(b, SPH(0.36), light, 0, 0.24, 0.1, 0.9, 0.62, 0.8);
    for (const s of [-1, 1]) { mesh(b, SPH(0.14), mat(c.col), s * 0.17, 0.53, 0.16); mesh(b, SPH(0.17), mat(c.col), s * 0.3, 0.12, -0.12, 1, 0.6, 1.4); mesh(b, SPH(0.08), mat(c.col), s * 0.2, 0.05, 0.28, 1, 0.6, 1.3); }
    cuteEyes(b, 0.56, 0.24, 0.095, 0.17); smile(b, 0.3, 0.38, 0.1); blush(b, 0.35, 0.33, 0.27, 0.06);
    return (dt, t) => { const s = c.squash; b.scale.set(1 + s * 0.2, 1 - s * 0.3 + (c.air ? 0.15 : 0), 1 + s * 0.1 + (c.air ? 0.15 : 0)); };
  },
  crab(c) {
    const b = c.body, cm = mat(c.col);
    mesh(b, SPH(0.5), cm, 0, 0.38, 0, 1.1, 0.55, 0.8);
    for (const s of [-1, 1]) {
      mesh(b, geo('stalk', () => new THREE.CylinderGeometry(0.03, 0.035, 0.24, 6)), cm, s * 0.15, 0.62, 0.22);
    }
    cuteEyes(b, 0.76, 0.24, 0.085, 0.15); smile(b, 0.38, 0.4, 0.07); blush(b, 0.45, 0.36, 0.3, 0.06);
    const claws = [-1, 1].map(s => { const pv = new THREE.Group(); pv.position.set(s * 0.5, 0.4, 0.15); b.add(pv); const arm = mesh(pv, geo('carm', () => new THREE.CylinderGeometry(0.05, 0.05, 0.3, 6)), cm, s * 0.1, 0, 0.1); arm.rotation.set(Math.PI / 2, 0, s * 0.8);
      mesh(pv, SPH(0.17), cm, s * 0.2, 0.05, 0.3, 1, 0.8, 1.2); const top = mesh(pv, SPH(0.1), cm, s * 0.2, 0.15, 0.46, 0.8, 0.5, 1.2); return [pv, top, s]; });
    const legs = []; for (const s of [-1, 1]) for (const z of [-0.2, 0, 0.2]) { const pv = new THREE.Group(); pv.position.set(s * 0.45, 0.3, z - 0.05); b.add(pv); const l = mesh(pv, geo('cleg', () => new THREE.CylinderGeometry(0.03, 0.022, 0.4, 5)), cm, s * 0.12, -0.12, 0); l.rotation.z = s * 0.9; legs.push(pv); }
    return (dt, t) => { const w = c.moveAmt + (c.windup ? 1 : 0); legs.forEach((pv, i) => pv.rotation.x = Math.sin(t * 20 + i * 1.7) * 0.4 * w); claws.forEach(([pv, top, s]) => { pv.rotation.x = Math.sin(t * 4 + s) * 0.15 - (c.windup ? 0.5 : 0); top.position.y = 0.15 + Math.abs(Math.sin(t * 6)) * 0.06; }); b.position.x = c.windup ? Math.sin(t * 60) * 0.03 : 0; };
  },
  hedgehog(c) {
    const b = c.body, roll = new THREE.Group(); roll.position.y = 0.42; b.add(roll);
    mesh(roll, SPH(0.42), mat(c.col), 0, 0, 0); mesh(roll, SPH(0.3), mat('#ecd0a8'), 0, -0.05, 0.22, 1, 0.9, 0.9);
    mesh(roll, SPH(0.1), mat('#ecd0a8'), 0, -0.07, 0.45, 1, 0.8, 1.3); mesh(roll, SPH(0.045, 8, 6), mat('#2a1f1a'), 0, -0.05, 0.58);
    cuteEyes(roll, 0.04, 0.42, 0.06, 0.11); blush(roll, -0.08, 0.44, 0.17, 0.045);
    const spikes = new THREE.InstancedMesh(geo('spk', () => { const g = new THREE.ConeGeometry(0.07, 0.3, 6); g.translate(0, 0.15, 0); return g; }), mat(shadeHex(c.col, -0.35)), 40);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new V3(0, 1, 0); let k = 0;
    for (let i = 0; i < 400 && k < 40; i++) { const u = Math.random() * 2 - 1, a = Math.random() * 6.283, r = Math.sqrt(1 - u * u); const d = new V3(r * Math.cos(a), u, r * Math.sin(a)); if (d.z > 0.35 || d.y < -0.25) continue; q.setFromUnitVectors(up, d); m4.compose(d.clone().multiplyScalar(0.36), q, new V3(1, 1, 1)); spikes.setMatrixAt(k++, m4); }
    spikes.count = k; roll.add(spikes);
    const feet = []; for (const s of [-1, 1]) for (const z of [-0.15, 0.15]) feet.push(mesh(b, SPH(0.08, 8, 6), mat('#ecd0a8'), s * 0.2, 0.06, z));
    return (dt, t) => { if (c.dashing) { roll.rotation.x += dt * 18; feet.forEach(f => f.visible = false); } else { roll.rotation.x = damp(roll.rotation.x % 6.283, c.windup ? 0.6 : 0, 8, dt); feet.forEach((f, i) => { f.visible = true; f.position.y = 0.06 + Math.abs(Math.sin(t * 12 + i)) * 0.05 * c.moveAmt; }); } };
  },
  cloud(c) {
    const b = c.body, m = mat(c.col, { roughness: 0.95, emissiveIntensity: 0.28 });
    for (const [x, y, z, r] of [[0, 0, 0, 0.42], [-0.36, -0.05, -0.05, 0.3], [0.36, -0.05, -0.05, 0.3], [-0.2, 0.22, -0.08, 0.3], [0.22, 0.24, -0.06, 0.28], [0, -0.16, 0.05, 0.3]]) mesh(b, SPH(r), m, x, y, z);
    cuteEyes(b, 0.06, 0.37, 0.075, 0.13); smile(b, -0.08, 0.42, 0.06); blush(b, -0.04, 0.38, 0.24, 0.055);
    return (dt, t) => { b.scale.setScalar(1 + Math.sin(t * 2.4) * 0.04); b.rotation.z = Math.sin(t * 1.3) * 0.08; };
  },
  cactus(c) {
    const b = c.body, cm = mat(c.col, { roughness: 0.6 });
    mesh(b, geo('pot', () => new THREE.CylinderGeometry(0.3, 0.22, 0.36, 16)), mat('#c8693c'), 0, 0.18, 0); mesh(b, geo('rim', () => new THREE.CylinderGeometry(0.34, 0.34, 0.08, 16)), mat('#d87b4a'), 0, 0.37, 0);
    mesh(b, geo('cbody', () => new THREE.CapsuleGeometry(0.23, 0.45, 6, 14)), cm, 0, 0.8, 0);
    for (const s of [-1, 1]) { const a = mesh(b, geo('carm2', () => new THREE.CapsuleGeometry(0.09, 0.2, 4, 10)), cm, s * 0.3, 0.88, 0); a.rotation.z = -s * 0.5; }
    for (let i = 0; i < 5; i++) mesh(b, SPH(0.06, 8, 6), mat('#ff8fc0', { emissiveIntensity: 0.3 }), Math.cos(i * 1.26) * 0.08, 1.27, Math.sin(i * 1.26) * 0.08);
    mesh(b, SPH(0.05, 8, 6), mat('#ffe36b', { emissiveIntensity: 0.4 }), 0, 1.3, 0);
    cuteEyes(b, 0.92, 0.2, 0.065, 0.09); smile(b, 0.8, 0.225, 0.045); blush(b, 0.84, 0.2, 0.15, 0.045);
    return (dt, t) => { const s = c.squash; b.scale.set(1 + s * 0.15, 1 - s * 0.2, 1 + s * 0.15); b.rotation.z = Math.sin(t * 5) * 0.05 * c.moveAmt; };
  },
  snowman(c) {
    const b = c.body, w = mat('#f4fbff', { roughness: 0.8, emissiveIntensity: 0.2 });
    mesh(b, SPH(0.45), w, 0, 0.42, 0); mesh(b, SPH(0.33), w, 0, 0.98, 0); const head = new THREE.Group(); head.position.y = 1.42; b.add(head); mesh(head, SPH(0.26), w, 0, 0, 0);
    cuteEyes(head, 0.05, 0.2, 0.06, 0.09); const n = mesh(head, geo('carrot', () => new THREE.ConeGeometry(0.045, 0.22, 8)), mat('#ff8a2a'), 0, -0.02, 0.33); n.rotation.x = Math.PI / 2; blush(head, -0.05, 0.21, 0.16, 0.045); smile(head, -0.1, 0.235, 0.04);
    mesh(head, geo('beanie', () => new THREE.SphereGeometry(0.27, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2)), mat('#e0404a'), 0, 0.06, 0); mesh(head, SPH(0.08), mat('#ffffff'), 0, 0.34, 0);
    const sc = mesh(b, geo('scarf', () => new THREE.TorusGeometry(0.25, 0.07, 8, 18)), mat('#e0404a'), 0, 1.22, 0); sc.rotation.x = Math.PI / 2;
    for (const y of [0.88, 1.0, 1.12]) mesh(b, SPH(0.035, 8, 6), mat('#2a2a30'), 0, y, 0.32);
    const arms = [-1, 1].map(s => { const a = mesh(b, geo('stick', () => new THREE.CylinderGeometry(0.025, 0.02, 0.5, 5)), mat('#6a4428'), s * 0.48, 1.08, 0); a.rotation.z = s * 1.0; return a; });
    return (dt, t) => { const m = c.moveAmt; b.rotation.z = Math.sin(t * 6) * 0.06 * m; head.rotation.y = Math.sin(t * 1.5) * 0.2; arms.forEach((a, i) => a.rotation.z = (i ? 1 : -1) * (1.0 + Math.sin(t * 4 + i) * 0.25) + (c.attackAnim > 0 && i ? -1.2 * c.attackAnim : 0)); };
  },
  robot(c) {
    const b = c.body, cm = mat(c.col, { metalness: 0.4, roughness: 0.35 }), dk = mat('#2c3338', { metalness: 0.5 });
    mesh(b, geo('rbody', () => new THREE.BoxGeometry(0.6, 0.5, 0.45)), cm, 0, 0.6, 0); mesh(b, geo('rplate', () => new THREE.BoxGeometry(0.36, 0.22, 0.04)), dk, 0, 0.62, 0.23);
    const light = mesh(b, SPH(0.04, 8, 6), mat('#7fffb0', { emissiveIntensity: 1.5 }), 0.1, 0.62, 0.26);
    const head = new THREE.Group(); head.position.y = 1.08; b.add(head);
    mesh(head, SPH(0.27), mat('#e6edf2', { metalness: 0.2, roughness: 0.3 }), 0, 0, 0); mesh(head, geo('screen', () => new THREE.BoxGeometry(0.36, 0.2, 0.06)), mat('#111820', { emissiveIntensity: 0 }), 0, 0, 0.23);
    for (const s of [-1, 1]) mesh(head, geo('reye', () => new THREE.CapsuleGeometry(0.03, 0.05, 4, 8)), mat('#6ff0ff', { emissiveIntensity: 2 }), s * 0.08, 0.01, 0.265);
    mesh(head, geo('rant', () => new THREE.CylinderGeometry(0.015, 0.015, 0.2, 5)), dk, 0, 0.33, 0); const bulb = mesh(head, SPH(0.05, 10, 8), mat('#ff6a8a', { emissiveIntensity: 1.5 }), 0, 0.45, 0);
    const wheel = mesh(b, geo('wheel', () => new THREE.CylinderGeometry(0.2, 0.2, 0.18, 16)), dk, 0, 0.2, 0); wheel.rotation.z = Math.PI / 2;
    const arms = [-1, 1].map(s => { const pv = new THREE.Group(); pv.position.set(s * 0.34, 0.75, 0); b.add(pv); mesh(pv, geo('rarm', () => new THREE.CylinderGeometry(0.04, 0.04, 0.32, 6)), dk, 0, -0.15, 0); mesh(pv, SPH(0.07, 10, 8), cm, 0, -0.33, 0); return pv; });
    return (dt, t) => { wheel.rotation.x += c.moveAmt * dt * 10; head.rotation.y = Math.sin(t * 1.2) * 0.3; bulb.visible = Math.sin(t * 6) > -0.3; arms.forEach((a, i) => a.rotation.x = Math.sin(t * 5 + i * 3) * 0.4 * c.moveAmt - (c.attackAnim > 0 ? 1.3 * c.attackAnim : 0)); b.rotation.x = c.moveAmt * 0.08; light.visible = Math.sin(t * 3) > 0; };
  },
  firefly(c) {
    const b = c.body;
    mesh(b, SPH(0.2), mat('#5a4a8a'), 0, 0, 0.05); mesh(b, SPH(0.18), mat(c.col, { emissiveIntensity: 2.2 }), 0, -0.04, -0.2, 1, 0.9, 1.2);
    cuteEyes(b, 0.06, 0.2, 0.065, 0.08); blush(b, -0.03, 0.21, 0.12, 0.035);
    for (const s of [-1, 1]) { const a = mesh(b, geo('ant', () => new THREE.CylinderGeometry(0.012, 0.012, 0.3, 5)), mat('#2a2230'), s * 0.06, 0.24, 0.12); a.rotation.set(0.4, 0, -s * 0.4); }
    const wings = [-1, 1].map(s => { const pv = new THREE.Group(); pv.position.set(s * 0.08, 0.15, -0.02); b.add(pv); const w = mesh(pv, geo('wing2', () => new THREE.CircleGeometry(0.18, 12)), mat('#eaf6ff', { transparent: true, opacity: 0.5, side: THREE.DoubleSide, emissiveIntensity: 0.5 }), s * 0.14, 0.03, 0, 0.6, 1, 1); w.rotation.set(-Math.PI / 2, 0, s * 0.3); return [pv, s]; });
    return (dt, t) => wings.forEach(([pv, s]) => pv.rotation.z = s * (0.3 + Math.sin(t * 50) * 0.5));
  },
  golem(c) {
    const b = c.body, st = mat(c.col, { flatShading: true, roughness: 0.85, emissiveIntensity: 0.08 }), moss = mat('#5f9a45', { roughness: 0.9 });
    const torso = new THREE.Group(); torso.position.y = 0.95; b.add(torso);
    mesh(torso, geo('gb', () => new THREE.IcosahedronGeometry(0.55, 0)), st, 0, 0, 0, 1, 1.1, 0.85);
    const head = new THREE.Group(); head.position.y = 0.68; torso.add(head);
    mesh(head, geo('gh', () => new THREE.IcosahedronGeometry(0.3, 0)), st, 0, 0, 0); mesh(head, SPH(0.24), moss, 0, 0.18, -0.02, 1.1, 0.45, 1.1);
    for (let i = 0; i < 3; i++) mesh(head, SPH(0.04, 8, 6), mat(['#ff8fb8', '#ffffff', '#ffd36b'][i], { emissiveIntensity: 0.4 }), Math.cos(i * 2) * 0.15, 0.28, Math.sin(i * 2) * 0.12);
    for (const s of [-1, 1]) mesh(head, SPH(0.055, 10, 8), mat('#7ff6ff', { emissiveIntensity: 2 }), s * 0.1, 0.02, 0.26);
    smile(head, -0.1, 0.26, 0.05);
    const arms = [-1, 1].map(s => { const pv = new THREE.Group(); pv.position.set(s * 0.6, 0.25, 0); torso.add(pv); mesh(pv, geo('ga', () => new THREE.IcosahedronGeometry(0.22, 0)), st, 0, -0.1, 0); mesh(pv, geo('gf', () => new THREE.IcosahedronGeometry(0.21, 0)), st, s * 0.05, -0.52, 0.06); return pv; });
    const legs = [-1, 1].map(s => mesh(b, geo('gl', () => new THREE.IcosahedronGeometry(0.24, 0)), st, s * 0.25, 0.28, 0));
    return (dt, t) => { const w = c.moveAmt; torso.position.y = 0.95 + Math.abs(Math.sin(t * 4)) * 0.06 * w; torso.rotation.z = Math.sin(t * 4) * 0.05 * w; arms.forEach((a, i) => a.rotation.x = Math.sin(t * 4 + i * Math.PI) * 0.5 * w - (c.attackAnim > 0 ? 1.5 * c.attackAnim : 0)); legs.forEach((l, i) => l.position.z = Math.sin(t * 4 + i * Math.PI) * 0.18 * w); head.rotation.y = Math.sin(t * 0.8) * 0.25; };
  }
};

// ---------------------------------------------------------------- v7: creatures that live only in the new modes
let _glowT = null;
const glowSpr = (p, col, sz, x, y, z) => { if (!_glowT) _glowT = radialTex('rgba(255,255,255,1)', 'rgba(255,255,255,0)');
  const k = 'spr' + col; if (!MAT[k]) MAT[k] = new THREE.SpriteMaterial({ map: _glowT, color: col, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 });
  const sp = new THREE.Sprite(MAT[k]); sp.scale.setScalar(sz); sp.position.set(x, y, z); p.add(sp); return sp; };
const bulbMat = col => { const k = 'bulb' + col; return MAT[k] || (MAT[k] = new THREE.MeshBasicMaterial({ color: col })); };
Object.assign(MODELS, {
  lantern(c) { // a round fish that floats through the dark with a little lamp on a stalk
    const b = c.body, cm = mat(c.col, { roughness: 0.3, emissiveIntensity: 0.25 });
    mesh(b, SPH(0.34, 22, 16), cm, 0, 0, 0, 1, 0.95, 1.1); mesh(b, SPH(0.28), mat(shadeHex(c.col, 0.45)), 0, -0.07, 0.08, 0.95, 0.7, 0.9);
    const tail = new THREE.Group(); tail.position.set(0, 0, -0.34); b.add(tail); mesh(tail, geo('fTail', () => new THREE.ConeGeometry(0.2, 0.3, 4)), cm, 0, 0, -0.1, 0.25, 1, 1).rotation.x = Math.PI / 2;
    const fins = [-1, 1].map(s => { const f = mesh(b, geo('fFin', () => new THREE.CircleGeometry(0.14, 12)), mat(shadeHex(c.col, 0.2), { side: THREE.DoubleSide, transparent: true, opacity: 0.8 }), s * 0.33, -0.04, 0.02, 0.6, 1, 1); f.rotation.y = s * 1.2; return [f, s]; });
    const stalk = mesh(b, geo('fStalk', () => new THREE.TorusGeometry(0.22, 0.018, 6, 12, Math.PI * 0.7)), cm, 0, 0.3, 0.06); stalk.rotation.set(0, Math.PI / 2, 0.3);
    const bulb = mesh(b, SPH(0.075), bulbMat('#fff2b0'), 0, 0.42, 0.3); const halo = glowSpr(b, '#ffe08a', 0.9, 0, 0.42, 0.3);
    cuteEyes(b, 0.08, 0.3, 0.08, 0.13); smile(b, -0.08, 0.36, 0.05); blush(b, -0.02, 0.34, 0.22, 0.05);
    return (dt, t) => { tail.rotation.y = Math.sin(t * 6) * 0.5; fins.forEach(([f, s]) => f.rotation.z = Math.sin(t * 7 + s) * 0.4); const k = 0.8 + Math.sin(t * 3) * 0.2; halo.scale.setScalar(0.9 * k); bulb.position.y = 0.42 + Math.sin(t * 2.4) * 0.02; };
  },
  owl(c) { // a sleepy owl that swoops down when it spots you
    const b = c.body, cm = mat(c.col), face = mat(shadeHex(c.col, 0.55));
    mesh(b, SPH(0.36, 22, 16), cm, 0, 0, 0, 1, 1.12, 0.92); mesh(b, SPH(0.28), face, 0, -0.06, 0.12, 0.9, 1.0, 0.8);
    mesh(b, SPH(0.24), face, 0, 0.17, 0.2, 1.15, 0.8, 0.55);
    cuteEyes(b, 0.2, 0.34, 0.1, 0.12); mesh(b, geo('beak', () => new THREE.ConeGeometry(0.04, 0.1, 6)), mat('#ffb040'), 0, 0.1, 0.38).rotation.x = Math.PI / 2 + 0.4;
    for (const s of [-1, 1]) mesh(b, geo('tuft', () => new THREE.ConeGeometry(0.07, 0.2, 6)), cm, s * 0.2, 0.42, 0.02).rotation.z = -s * 0.4;
    const wings = [-1, 1].map(s => { const pv = new THREE.Group(); pv.position.set(s * 0.32, 0.1, -0.02); b.add(pv); mesh(pv, SPH(0.2), mat(shadeHex(c.col, -0.2)), s * 0.12, -0.08, 0, 0.45, 1, 0.9); return [pv, s]; });
    for (const s of [-1, 1]) mesh(b, SPH(0.06, 10, 8), mat('#ffb040'), s * 0.1, -0.4, 0.06, 1.2, 0.5, 1.4);
    return (dt, t) => { const fl = c.diving > 0 ? 1.2 : 0.55; wings.forEach(([pv, s]) => pv.rotation.z = s * (0.3 + Math.sin(t * 14) * fl)); b.rotation.x = c.diving > 0 ? 0.5 : Math.sin(t * 2) * 0.06; };
  },
  fluff(c) { // a fuzzy little shadow ball on tiny feet
    const b = c.body, cm = mat(c.col, { roughness: 0.95 });
    mesh(b, SPH(0.26, 20, 14), cm, 0, 0.3, 0);
    for (let i = 0; i < 14; i++) { const u = (i * 0.618) % 1, a = i * 2.4, y = u * 2 - 1, r = Math.sqrt(1 - y * y); mesh(b, SPH(0.09, 8, 6), cm, Math.cos(a) * r * 0.25, 0.3 + y * 0.25, Math.sin(a) * r * 0.25 - 0.02); }
    cuteEyes(b, 0.34, 0.22, 0.08, 0.1); smile(b, 0.25, 0.27, 0.04);
    const feet = [-1, 1].map(s => mesh(b, SPH(0.06, 8, 6), mat(shadeHex(c.col, -0.35)), s * 0.1, 0.05, 0.04, 1, 0.6, 1.4));
    return (dt, t) => { const w = c.moveAmt; feet.forEach((f, i) => f.position.y = 0.05 + Math.max(0, Math.sin(t * 16 + i * Math.PI)) * 0.06 * w); b.rotation.z = Math.sin(t * 16) * 0.08 * w; };
  },
  mole(c) { // digs through crystal caves with big pink paws; a crystal grows on its back
    const b = c.body, cm = mat(c.col, { roughness: 0.8 }), pink = mat('#ff9ab8');
    mesh(b, SPH(0.4, 22, 16), cm, 0, 0.3, 0, 1, 0.72, 1.15); mesh(b, SPH(0.1), pink, 0, 0.32, 0.47);
    cuteEyes(b, 0.44, 0.36, 0.055, 0.12); smile(b, 0.25, 0.43, 0.05); blush(b, 0.3, 0.4, 0.22, 0.05);
    const paws = [-1, 1].map(s => mesh(b, SPH(0.13, 12, 8), pink, s * 0.3, 0.16, 0.3, 1, 0.45, 1.1));
    const cr = mesh(b, geo('crys', () => new THREE.OctahedronGeometry(0.16, 0)), mat('#7ae8ff', { roughness: 0.1, metalness: 0.2, emissiveIntensity: 0.7, transparent: true, opacity: 0.9 }), 0.05, 0.62, -0.1, 0.8, 1.4, 0.8); cr.rotation.z = 0.25;
    mesh(b, geo('crys', () => new THREE.OctahedronGeometry(0.16, 0)), mat('#b48aff', { roughness: 0.1, emissiveIntensity: 0.7 }), -0.14, 0.55, -0.2, 0.5, 0.9, 0.5).rotation.z = -0.4;
    return (dt, t) => { const w = Math.max(c.moveAmt, c.dashing > 0 ? 1 : 0); paws.forEach((p, i) => p.rotation.x = Math.sin(t * 14 + i * Math.PI) * 0.7 * w); b.rotation.x = c.windup > 0 ? -0.2 : c.dashing > 0 ? 0.25 : 0; };
  },
  bat(c) { // a fluffy bat with big ears and round wings
    const b = c.body, cm = mat(c.col, { roughness: 0.9 }), wm = mat(shadeHex(c.col, -0.3), { side: THREE.DoubleSide, roughness: 0.7 });
    mesh(b, SPH(0.25, 18, 14), cm, 0, 0, 0, 1, 1.05, 0.95);
    for (const s of [-1, 1]) { mesh(b, geo('batEar', () => new THREE.ConeGeometry(0.08, 0.2, 6)), cm, s * 0.13, 0.26, 0).rotation.z = -s * 0.3; mesh(b, geo('fang', () => new THREE.ConeGeometry(0.016, 0.05, 5)), mat('#ffffff'), s * 0.04, -0.07, 0.23).rotation.x = Math.PI; }
    cuteEyes(b, 0.06, 0.2, 0.075, 0.09); blush(b, -0.02, 0.21, 0.16, 0.04);
    const wings = [-1, 1].map(s => { const pv = new THREE.Group(); pv.position.set(s * 0.2, 0.04, 0); b.add(pv); const w = mesh(pv, geo('batW', () => new THREE.CircleGeometry(0.3, 14, 0, Math.PI)), wm, s * 0.28, 0, 0, 1, 0.7, 1); w.rotation.set(-Math.PI / 2, 0, s > 0 ? -Math.PI / 2 : Math.PI / 2); return [pv, s]; });
    return (dt, t) => { wings.forEach(([pv, s]) => pv.rotation.z = s * Math.sin(t * 22) * 0.7); b.position.y = Math.sin(t * 22) * 0.02; };
  },
  dragon(c) { // a baby dragon: puffs little fireballs and flaps tiny wings
    const b = c.body, cm = mat(c.col), belly = mat('#ffe8b0'), horn = mat('#fff4d8');
    mesh(b, SPH(0.4, 22, 16), cm, 0, 0.38, -0.05, 1, 0.95, 1.1); mesh(b, SPH(0.32), belly, 0, 0.34, 0.1, 0.9, 0.85, 0.8);
    const head = new THREE.Group(); head.position.set(0, 0.8, 0.18); b.add(head);
    mesh(head, SPH(0.28), cm, 0, 0, 0); mesh(head, SPH(0.16), cm, 0, -0.06, 0.22, 1.1, 0.8, 1); for (const s of [-1, 1]) { mesh(head, SPH(0.025, 6, 5), mat('#3a2020'), s * 0.06, -0.02, 0.37); mesh(head, geo('horn', () => new THREE.ConeGeometry(0.05, 0.16, 6)), horn, s * 0.14, 0.24, -0.05).rotation.z = -s * 0.3; }
    cuteEyes(head, 0.07, 0.2, 0.08, 0.12); smile(head, -0.1, 0.33, 0.05); blush(head, -0.04, 0.26, 0.2, 0.05);
    const wings = [-1, 1].map(s => { const pv = new THREE.Group(); pv.position.set(s * 0.25, 0.6, -0.2); b.add(pv); const w = mesh(pv, geo('dWing', () => new THREE.CircleGeometry(0.28, 3)), mat(shadeHex(c.col, -0.25), { side: THREE.DoubleSide }), s * 0.2, 0.1, 0, 1, 0.8, 1); w.rotation.y = s * 0.5; return [pv, s]; });
    for (let i = 0; i < 4; i++) mesh(b, geo('spk', () => new THREE.ConeGeometry(0.05, 0.12, 5)), horn, 0, 0.75 - i * 0.1, -0.15 - i * 0.12).rotation.x = -0.5 - i * 0.2;
    const tail = mesh(b, geo('dTail', () => new THREE.ConeGeometry(0.13, 0.55, 8)), cm, 0, 0.22, -0.55); tail.rotation.x = -Math.PI / 2 - 0.3;
    const legs = [-1, 1].map(s => mesh(b, SPH(0.12, 10, 8), cm, s * 0.2, 0.08, 0.05, 1, 0.8, 1.2));
    return (dt, t) => { wings.forEach(([pv, s]) => pv.rotation.z = s * (0.2 + Math.sin(t * 6) * 0.35)); tail.rotation.y = Math.sin(t * 3) * 0.3; head.rotation.x = -c.attackAnim * 0.4;
      legs.forEach((l, i) => l.position.y = 0.08 + Math.max(0, Math.sin(t * 9 + i * Math.PI)) * 0.06 * c.moveAmt); };
  },
  turtle(c) { // an armoured turtle that pulls in its head and charges
    const b = c.body, skin = mat('#a8d88a'), shell = mat(c.col, { roughness: 0.5 }), sp = mat(shadeHex(c.col, -0.3));
    mesh(b, geo('shellG', () => new THREE.SphereGeometry(0.55, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2)), shell, 0, 0.22, 0, 1, 0.85, 1.1);
    for (let i = 0; i < 7; i++) { const a = i / 6 * 6.283, r = i ? 0.3 : 0; mesh(b, geo('scute', () => new THREE.CylinderGeometry(0.13, 0.15, 0.06, 6)), sp, Math.cos(a) * r, i ? 0.55 : 0.68, Math.sin(a) * r * 1.1).rotation.set(Math.sin(a) * 0.5 * (i ? 1 : 0), 0, -Math.cos(a) * 0.5 * (i ? 1 : 0)); }
    mesh(b, SPH(0.52, 22, 10), mat('#e8d890'), 0, 0.2, 0, 1, 0.25, 1.1);
    const head = new THREE.Group(); head.position.set(0, 0.32, 0.55); b.add(head); mesh(head, SPH(0.2), skin, 0, 0, 0.06, 1, 0.9, 1.1);
    cuteEyes(head, 0.06, 0.2, 0.06, 0.09); smile(head, -0.05, 0.25, 0.04); blush(head, -0.02, 0.23, 0.14, 0.04);
    const legs = [[-0.38, 0.32], [0.38, 0.32], [-0.38, -0.32], [0.38, -0.32]].map(([x, z]) => mesh(b, SPH(0.13, 10, 8), skin, x, 0.08, z, 1, 0.7, 1.2));
    return (dt, t) => { const hide = c.dashing > 0 || c.windup > 0 ? 1 : 0; head.position.z = damp(head.position.z, hide ? 0.4 : 0.55, 10, dt || 0.016);
      legs.forEach((l, i) => l.position.y = 0.08 + Math.max(0, Math.sin(t * 7 + i * 1.6)) * 0.05 * c.moveAmt); };
  },
  spider(c) { // a fuzzy spider with eight bendy legs; spits sticky threads
    const b = c.body, cm = mat(c.col, { roughness: 0.95 });
    mesh(b, SPH(0.24, 18, 14), cm, 0, 0.32, -0.12, 1, 0.9, 1.15); mesh(b, SPH(0.17), cm, 0, 0.3, 0.16);
    cuteEyes(b, 0.36, 0.29, 0.065, 0.07); for (const s of [-1, 1]) mesh(b, SPH(0.03, 8, 6), mat('#1b1530'), s * 0.13, 0.42, 0.26);
    mesh(b, geo('fangS', () => new THREE.ConeGeometry(0.02, 0.06, 5)), mat('#ffffff'), 0, 0.22, 0.3).rotation.x = Math.PI;
    const legs = []; for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const pv = new THREE.Group(); pv.position.set(s * 0.14, 0.32, 0.12 - i * 0.12); b.add(pv);
      const up = mesh(pv, geo('legU', () => new THREE.CylinderGeometry(0.025, 0.025, 0.28, 5)), cm, s * 0.12, 0.06, 0); up.rotation.z = -s * 1.1; const lo = mesh(pv, geo('legL', () => new THREE.CylinderGeometry(0.022, 0.014, 0.32, 5)), cm, s * 0.28, -0.12, 0); lo.rotation.z = s * 0.35;
      pv.rotation.y = -s * (i - 1.5) * 0.35; legs.push(pv); }
    return (dt, t) => { const w = c.moveAmt; legs.forEach((l, i) => l.rotation.x = Math.sin(t * 18 + i * 1.3) * 0.35 * w); b.position.y = Math.abs(Math.sin(t * 18)) * 0.02 * w; };
  },
  snake(c) { // a springy snake that bounces along in coils
    const b = c.body, cm = mat(c.col), st = mat(shadeHex(c.col, -0.3));
    const coils = [0, 1, 2].map(i => { const m = mesh(b, geo('coil', () => new THREE.TorusGeometry(0.22, 0.09, 10, 20)), i % 2 ? st : cm, 0, 0.1 + i * 0.15, 0, 1 - i * 0.18); m.rotation.x = Math.PI / 2; return m; });
    const head = new THREE.Group(); head.position.set(0, 0.6, 0.04); b.add(head); mesh(head, SPH(0.17), cm, 0, 0, 0, 1, 0.85, 1.15);
    cuteEyes(head, 0.06, 0.13, 0.06, 0.08); smile(head, -0.04, 0.18, 0.035);
    const tongue = mesh(head, geo('tng', () => new THREE.BoxGeometry(0.02, 0.01, 0.12)), mat('#ff4a6a'), 0, -0.05, 0.2);
    return (dt, t) => { const s = c.squash; coils.forEach((m, i) => m.position.y = (0.1 + i * 0.15) * (1 - s * 0.45)); head.position.y = 0.6 * (1 - s * 0.4) + (c.air ? 0.05 : 0); head.rotation.y = Math.sin(t * 2.5) * 0.3; tongue.scale.z = 0.5 + Math.max(0, Math.sin(t * 8)) * 0.9; };
  },
  penguin(c) { // a penguin that belly-slides into you
    const b = c.body, cm = mat(c.col), white = mat('#f8f8ff'), orange = mat('#ffa040');
    mesh(b, SPH(0.36, 22, 16), cm, 0, 0.45, 0, 1, 1.25, 0.95); mesh(b, SPH(0.3), white, 0, 0.42, 0.1, 0.9, 1.15, 0.8);
    mesh(b, SPH(0.2), white, 0, 0.78, 0.14, 1.1, 0.9, 0.7); cuteEyes(b, 0.82, 0.28, 0.065, 0.1); blush(b, 0.74, 0.3, 0.17, 0.045);
    mesh(b, geo('pBeak', () => new THREE.ConeGeometry(0.05, 0.12, 6)), orange, 0, 0.73, 0.38).rotation.x = Math.PI / 2;
    const flips = [-1, 1].map(s => { const f = mesh(b, SPH(0.16, 10, 8), cm, s * 0.36, 0.45, 0, 0.3, 1, 0.7); return [f, s]; });
    for (const s of [-1, 1]) mesh(b, SPH(0.08, 10, 6), orange, s * 0.13, 0.03, 0.1, 1, 0.35, 1.5);
    return (dt, t) => { const sl = c.dashing > 0 ? 1 : 0; b.rotation.x = damp(b.rotation.x, sl * 1.25, 8, dt || 0.016); b.position.y = -sl * 0.25; b.rotation.z = sl ? 0 : Math.sin(t * 9) * 0.12 * c.moveAmt;
      flips.forEach(([f, s]) => f.rotation.z = s * (0.2 + (sl ? 1 : Math.sin(t * 9) * 0.3 * c.moveAmt))); };
  },
  bunny(c) { // a snow bunny: long ears, a puff of a tail, big hops
    const b = c.body, cm = mat(c.col, { roughness: 0.9 }), pink = mat('#ffb0c8');
    mesh(b, SPH(0.26, 18, 14), cm, 0, 0.26, -0.04, 1, 0.95, 1.1); mesh(b, SPH(0.2), cm, 0, 0.5, 0.14);
    const ears = [-1, 1].map(s => { const pv = new THREE.Group(); pv.position.set(s * 0.08, 0.66, 0.1); b.add(pv); mesh(pv, SPH(0.07, 10, 8), cm, 0, 0.16, 0, 0.7, 2.4, 0.5); mesh(pv, SPH(0.05, 8, 6), pink, 0, 0.16, 0.025, 0.5, 2.0, 0.3); return [pv, s]; });
    mesh(b, SPH(0.09, 10, 8), mat('#ffffff', { roughness: 1 }), 0, 0.25, -0.3); mesh(b, SPH(0.03, 8, 6), pink, 0, 0.48, 0.33);
    cuteEyes(b, 0.55, 0.28, 0.06, 0.09); blush(b, 0.47, 0.3, 0.14, 0.04);
    for (const s of [-1, 1]) mesh(b, SPH(0.08, 8, 6), cm, s * 0.12, 0.05, 0.12, 1, 0.6, 1.5);
    return (dt, t) => { const s = c.squash; b.scale.set(1 + s * 0.2, 1 - s * 0.3 + (c.air ? 0.1 : 0), 1); ears.forEach(([pv, k]) => pv.rotation.x = -0.2 + Math.sin(t * 5 + k) * 0.15 + (c.air ? -0.4 : 0)); };
  }
});

// ---- v6 creatures
Object.assign(MODELS, {
  zippy(c) { // a tiny fluffball on quick little feet
    const b = c.body, fur = mat(c.col, { roughness: 0.8, emissiveIntensity: 0.16 });
    const ball = new THREE.Group(); ball.position.y = 0.26; b.add(ball);
    mesh(ball, SPH(0.24, 20, 14), fur, 0, 0, 0);
    for (let i = 0; i < 3; i++) mesh(ball, SPH(0.07, 10, 8), fur, (i - 1) * 0.07, 0.21 + (i === 1 ? 0.05 : 0), -0.03);
    cuteEyes(ball, 0.06, 0.19, 0.078, 0.09); blush(ball, -0.02, 0.2, 0.15, 0.035); smile(ball, -0.06, 0.22, 0.035);
    const feet = [-1, 1].map(s => mesh(b, SPH(0.075, 10, 8), mat(shadeHex(c.col, -0.35)), s * 0.12, 0.05, 0.04, 1, 0.6, 1.4));
    return (dt, t) => { const w = c.moveAmt; ball.position.y = 0.26 + Math.abs(Math.sin(t * 22)) * 0.07 * w; ball.rotation.x = 0.18 * w; feet.forEach((f, i) => { f.position.z = 0.04 + Math.sin(t * 22 + i * Math.PI) * 0.1 * w; f.position.y = 0.05 + Math.max(0, Math.cos(t * 22 + i * Math.PI)) * 0.05 * w; }); };
  },
  splitter(c) { // two jelly halves stuck together, ready to go their own ways
    const b = c.body, gel = o => mat(o, { transparent: true, opacity: 0.86, roughness: 0.12, emissiveIntensity: 0.2 });
    const L = new THREE.Group(), Rr = new THREE.Group(); b.add(L, Rr); L.position.x = -0.17; Rr.position.x = 0.17;
    mesh(L, SPH(0.36, 20, 14), gel(c.col), 0, 0.33, 0, 1, 0.9, 1); mesh(Rr, SPH(0.36, 20, 14), gel(shadeHex(c.col, 0.22)), 0, 0.33, 0, 1, 0.9, 1);
    mesh(b, SPH(0.05, 8, 6), mat('#ffffff', { transparent: true, opacity: 0.7, emissiveIntensity: 0.6 }), -0.28, 0.56, 0.2);
    cuteEyes(b, 0.44, 0.3, 0.085, 0.17); smile(b, 0.31, 0.37, 0.055); blush(b, 0.36, 0.34, 0.3, 0.05);
    return (dt, t) => { const s = c.squash; b.scale.set(1 + s * 0.25, 1 - s * 0.35, 1 + s * 0.25); L.scale.y = 1 + Math.sin(t * 6) * 0.05; Rr.scale.y = 1 - Math.sin(t * 6) * 0.05; };
  },
  birdie(c) { // a round puffy bird that swoops down for a peck
    const b = c.body, feather = mat(c.col, { roughness: 0.7 }), belly = mat(shadeHex(c.col, 0.38), { roughness: 0.7 }), orange = mat('#ff9a3c');
    mesh(b, SPH(0.27, 20, 14), feather, 0, 0, 0, 1, 0.95, 1.05); mesh(b, SPH(0.2, 16, 12), belly, 0, -0.07, 0.11, 1, 0.9, 0.9);
    mesh(b, geo('beak', () => { const g = new THREE.ConeGeometry(0.06, 0.13, 10); g.rotateX(Math.PI / 2); return g; }), orange, 0, -0.01, 0.3);
    cuteEyes(b, 0.08, 0.2, 0.072, 0.1); blush(b, -0.01, 0.22, 0.17, 0.036);
    for (let i = 0; i < 3; i++) { const f = mesh(b, geo('tailf', () => new THREE.ConeGeometry(0.045, 0.17, 6)), feather, (i - 1) * 0.06, 0.04, -0.3); f.rotation.set(-1.9, 0, (i - 1) * 0.35); }
    mesh(b, SPH(0.05, 8, 6), feather, 0, 0.29, 0.04, 0.6, 1.5, 0.6);
    for (const s of [-1, 1]) mesh(b, SPH(0.04, 8, 6), orange, s * 0.08, -0.27, 0.03, 1, 0.5, 1.5);
    const wings = [-1, 1].map(s => { const pv = new THREE.Group(); pv.position.set(s * 0.22, 0.04, 0); b.add(pv); mesh(pv, SPH(0.15, 12, 8), feather, s * 0.12, 0, -0.02, 1, 0.3, 0.7); return [pv, s]; });
    return (dt, t) => { const dv = c.diving > 0; wings.forEach(([pv, s]) => pv.rotation.z = s * (Math.sin(t * (dv ? 9 : 18)) * 0.7 + (dv ? -0.7 : 0))); b.rotation.x = dv ? 0.55 : 0.05; };
  },
  chub(c) { // a big round bear: slow, strong, and its stomp sends a ring along the floor (jump over it)
    const b = c.body, fur = mat(c.col, { roughness: 0.85, emissiveIntensity: 0.08 }), light = mat(shadeHex(c.col, 0.3), { roughness: 0.85 }), dark = mat('#3a2a2a', { emissiveIntensity: 0 });
    const torso = new THREE.Group(); torso.position.y = 0.66; b.add(torso);
    mesh(torso, SPH(0.62, 24, 16), fur, 0, 0, 0, 1, 1.02, 0.92); mesh(torso, SPH(0.42, 18, 12), light, 0, -0.08, 0.32, 1, 1, 0.55);
    const head = new THREE.Group(); head.position.set(0, 0.62, 0.05); torso.add(head);
    mesh(head, SPH(0.36, 20, 14), fur, 0, 0, 0);
    for (const s of [-1, 1]) { mesh(head, SPH(0.12, 12, 10), fur, s * 0.26, 0.26, -0.02); mesh(head, SPH(0.07, 10, 8), mat('#ffb0c4'), s * 0.26, 0.26, 0.05, 1, 1, 0.5); }
    mesh(head, SPH(0.15, 14, 10), light, 0, -0.08, 0.28, 1, 0.8, 0.8); mesh(head, SPH(0.05, 10, 8), dark, 0, -0.03, 0.41);
    cuteEyes(head, 0.08, 0.29, 0.07, 0.13); blush(head, -0.04, 0.3, 0.22, 0.045); smile(head, -0.15, 0.37, 0.04);
    const arms = [-1, 1].map(s => { const pv = new THREE.Group(); pv.position.set(s * 0.55, 0.12, 0.1); torso.add(pv); mesh(pv, SPH(0.17, 12, 10), fur, 0, -0.14, 0.04, 1, 1.3, 1); return pv; });
    const legs = [-1, 1].map(s => mesh(b, SPH(0.2, 12, 10), fur, s * 0.3, 0.14, 0.05, 1, 0.8, 1.2));
    return (dt, t) => { const w = c.moveAmt, st = c.windup > 0 ? 1 : 0; torso.rotation.z = Math.sin(t * 3.2) * 0.09 * w; torso.position.y = 0.66 + Math.abs(Math.sin(t * 3.2)) * 0.05 * w + st * 0.14;
      arms.forEach((a, i) => { a.rotation.x = st ? -2.5 : Math.sin(t * 3.2 + i * Math.PI) * 0.4 * w; a.rotation.z = (i ? -1 : 1) * (st ? 0.3 : 0.15); }); legs.forEach((l, i) => l.position.z = 0.05 + Math.sin(t * 3.2 + i * Math.PI) * 0.12 * w); head.rotation.y = Math.sin(t * 0.7) * 0.2; };
  },
  ghosty(c) { // a shy chameleon that blends in: mostly you see its shadow, and it shows itself when hit or lit up
    const b = c.body, fm = c.fadeMats = [];
    const M2 = (col, o) => { const m = new THREE.MeshStandardMaterial(Object.assign({ color: col, roughness: 0.4, emissive: col, emissiveIntensity: 0.2, transparent: true, opacity: 0.1 }, o || {})); fm.push(m); return m; };
    const skin = M2(c.col), belly = M2(shadeHex(c.col, 0.3)), white = M2('#ffffff', { emissiveIntensity: 0.45 }), pupil = M2('#1b1530', { emissiveIntensity: 0 }), cheek = M2('#ff8fb0', { emissiveIntensity: 0.3 });
    const torso = new THREE.Group(); torso.position.y = 0.32; b.add(torso);
    mesh(torso, SPH(0.26, 18, 12), skin, 0, 0, 0, 0.9, 0.85, 1.35); mesh(torso, SPH(0.2, 14, 10), belly, 0, -0.08, 0.05, 0.8, 0.6, 1.2);
    const head = new THREE.Group(); head.position.set(0, 0.08, 0.36); torso.add(head);
    mesh(head, SPH(0.17, 16, 12), skin, 0, 0, 0, 0.95, 0.9, 1.15);
    mesh(head, geo('crest', () => new THREE.ConeGeometry(0.08, 0.16, 8)), skin, 0, 0.16, -0.04).rotation.x = -0.5;
    for (const s of [-1, 1]) mesh(head, SPH(0.035, 8, 6), cheek, s * 0.11, -0.05, 0.13, 1, 0.6, 0.4);
    const eyes = [-1, 1].map(s => { const e = new THREE.Group(); e.position.set(s * 0.13, 0.06, 0.04); head.add(e); mesh(e, SPH(0.08, 14, 10), skin, 0, 0, 0); mesh(e, SPH(0.055, 12, 8), white, 0, 0, 0.04); mesh(e, SPH(0.03, 10, 8), pupil, 0, 0, 0.088); return e; });
    const tail = mesh(torso, geo('ctail', () => new THREE.TorusGeometry(0.1, 0.035, 8, 20, Math.PI * 1.6)), skin, 0, -0.05, -0.42); tail.rotation.y = Math.PI / 2;
    const legs = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([s, f]) => mesh(b, SPH(0.06, 8, 6), skin, s * 0.17, 0.08, f * 0.18, 1, 1.4, 1));
    return (dt, t) => { const w = c.moveAmt; legs.forEach((l, i) => l.position.y = 0.08 + Math.max(0, Math.sin(t * 9 + i * 1.6)) * 0.06 * w); tail.rotation.z = Math.sin(t * 2) * 0.2;
      eyes.forEach((e, i) => { e.rotation.y = Math.sin(t * (1.3 + i) + i) * 0.6; }); const o = c.vis; for (const m of fm) { m.opacity = o; m.depthWrite = o > 0.5; } };
  }
});
let blobMat = null;
function blobShadow() {
  if (!blobMat) blobMat = new THREE.MeshBasicMaterial({ map: radialTex('rgba(0,0,0,0.85)', 'rgba(0,0,0,0)'), transparent: true, depthWrite: false, opacity: 0.75 });
  const m = new THREE.Mesh(geo('blob', () => { const g = new THREE.CircleGeometry(1, 24); g.rotateX(-Math.PI / 2); return g; }), blobMat); m.renderOrder = 1; return m;
}
// v7: a soft contact shadow under everyone, so creatures sit on the floor (and flyers show where they are)
let softMat = null;
function softShadow() { const m = blobShadow(); if (!softMat) softMat = new THREE.MeshBasicMaterial({ map: blobMat.map, transparent: true, depthWrite: false, opacity: 0.5 }); m.material = softMat; m.castShadow = false; return m; }

class Creature {
  constructor(type, pos, cfg, rng, boss, golden) {
    const d = this.def = CREATURES[type]; this.type = type; this.boss = !!boss; this.golden = !!golden; this.cfg = cfg;
    this.col = golden ? '#ffc93a' : R.pick(rng, d.cols); if (!golden && cfg.theme.id === 'ice' && type === 'slime') this.col = '#8fd8ff';
    const giant = boss && cfg.giant; this.giant = giant;
    const sc = this.scale = boss ? (giant ? 2.75 : 2.1) : golden ? 1.05 : R.range(rng, 0.92, 1.08);
    this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body); this.root.scale.setScalar(sc);
    this.anim = MODELS[type](this);
    if (boss) { const crown = new THREE.Group(); crown.position.y = d.h * 0.93; crown.scale.setScalar(0.8); this.root.add(crown); mesh(crown, geo('crown', () => new THREE.CylinderGeometry(0.2, 0.17, 0.14, 8, 1, true)), mat('#ffd34a', { metalness: 0.7, roughness: 0.25, side: THREE.DoubleSide, emissiveIntensity: 0.3 }), 0, 0, 0); for (let i = 0; i < 8; i++) mesh(crown, SPH(0.035, 8, 6), mat('#ffd34a', { emissiveIntensity: 0.4 }), Math.cos(i * 0.785) * 0.2, 0.09, Math.sin(i * 0.785) * 0.2); this.crown = crown; }
    this.pos = pos.clone(); this.home = pos.clone(); this.vel = new V3(); this.yaw = rng() * 6.28; this.y = 0; this.vy = 0;
    this.r = d.r * sc; this.h = d.h * sc;
    this.maxHp = this.hp = d.hp * cfg.hpMul * (boss ? (giant ? 12 : 9) : 1);
    this.speed = d.speed * cfg.spdMul * (boss ? 0.85 : 1) * R.range(rng, 0.92, 1.08); this.dmg = d.dmg * cfg.dmgMul * (boss ? 1.5 : 1);
    this.t = rng() * 10; this.jumpT = rng(); this.cool = 0; this.shotCd = 1 + rng() * 2; this.moveAmt = 0; this.squash = 0; this.air = false;
    this.aggro = false; this.windup = 0; this.dashing = 0; this.rest = 0; this.attackAnim = 0; this.hitT = 0; this.wanderT = 0; this.wander = new V3();
    this.fly = d.fly || 0; this.pop = 0; this.frozen = 0; this.ice = null;
    this.bossT = 2.5; this.cast = null; this.slam = null; this.ring2 = 0;
    // v6: soaked, chilled, dizzy, defeat animation, and the little tactics: surround, ambush from corners, duck behind walls
    this.wet = 0; this.chill = 0; this.dizzy = 0; this.dieT = 0; this.rolling = 0; this.diving = 0; this.diveCd = 1 + rng() * 2; this.vis = 1;
    this.slotT = 0; this.slotA = 0; this.ambusher = !boss && !golden && !d.ranged && !d.fly && rng() < 0.3; this.ambushT = 0; this.pounce = 0; this.coverT = 0; this.cover = null; this.alerted = false;
    if (!d.invis) { const sh = softShadow(); sh.scale.setScalar(d.r * 1.15); sh.position.y = 0.02; this.root.add(sh); this.shadow = sh; }
    if (d.invis) { this.vis = 0.06; const sh = blobShadow(); sh.scale.setScalar(d.r * 1.25); sh.position.y = 0.025; this.root.add(sh); }
    if (d.heavy) this.heavy = true;
    this.root.traverse(o => { if (o.isMesh && !(o.material && o.material.isMeshBasicMaterial)) o.castShadow = true; });
    if (golden) { // a shiny, shy treasure creature: never attacks, runs away, and is worth a lot
      this.maxHp = this.hp = d.hp * cfg.hpMul * 1.4; this.speed = Math.min(6.2, Math.max(3.6, d.speed * 1.25) * cfg.spdMul); this.dmg = 0; this.spooked = false; this.escT = 30;
      const halo = new THREE.Mesh(geo('gHalo', () => { const r = new THREE.RingGeometry(0.55, 0.75, 32); r.rotateX(-Math.PI / 2); return r; }),
        new THREE.MeshBasicMaterial({ color: '#ffd34a', transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
      halo.position.y = 0.03; this.root.add(halo); this.halo = halo;
    }
    this.bar = makeBar(); this.bar.position.y = d.h + (boss ? 0.45 : 0.35); this.root.add(this.bar); this.bar.visible = false;
  }
}
function makeBar() {
  const g = new THREE.Group();
  const bg = new THREE.Mesh(geo('barbg', () => new THREE.PlaneGeometry(0.9, 0.11)), new THREE.MeshBasicMaterial({ color: '#1a1420', transparent: true, opacity: 0.75, depthWrite: false }));
  const fg = new THREE.Mesh(geo('barfg', () => { const p = new THREE.PlaneGeometry(0.84, 0.06); p.translate(0.42, 0, 0); return p; }), new THREE.MeshBasicMaterial({ color: '#7dff8a', depthWrite: false, transparent: true }));
  fg.position.set(-0.42, 0, 0.002); g.add(bg, fg); g.userData.fg = fg; g.renderOrder = 5; return g;
}

// ---------------------------------------------------------------- particles
class Sparkles {
  constructor(scene, max) {
    this.max = max; this.n = 0; this.p = []; const g = this.g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 3); this.siz = new Float32Array(max); this.alp = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.col, 3)); g.setAttribute('size', new THREE.BufferAttribute(this.siz, 1)); g.setAttribute('alpha', new THREE.BufferAttribute(this.alp, 1));
    this.uni = { scale: { value: 600 } };
    this.pts = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true,
      vertexShader: 'attribute float size; attribute float alpha; varying vec3 vC; varying float vA; uniform float scale; void main(){ vC=color; vA=alpha; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=size*scale/max(-mv.z,0.1); gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'varying vec3 vC; varying float vA; void main(){ vec2 p=gl_PointCoord*2.0-1.0; float d=length(p); float s=max(0.0,1.0-d); float star=max(0.0,1.0-abs(p.x*p.y)*30.0)*s; float a=(pow(s,2.0)+star*0.6)*vA; if(a<0.01) discard; gl_FragColor=vec4(vC*a+vec3(a*a*0.5),1.0); }' }));
    this.pts.frustumCulled = false; scene.add(this.pts);
  }
  emit(x, y, z, vx, vy, vz, color, size, life, grav) {
    if (this.p.length >= this.max) this.p.shift();
    const c = new THREE.Color(color); this.p.push({ x, y, z, vx, vy, vz, r: c.r, g: c.g, b: c.b, size, life, max: life, grav: grav || 0 });
  }
  burst(pos, color, n, speed, size, life) {
    for (let i = 0; i < n; i++) { const u = Math.random() * 2 - 1, a = Math.random() * 6.283, r = Math.sqrt(1 - u * u), s = speed * (0.4 + Math.random() * 0.6);
      this.emit(pos.x, pos.y, pos.z, r * Math.cos(a) * s, u * s + speed * 0.3, r * Math.sin(a) * s, i % 3 === 0 ? '#ffffff' : color, size * (0.6 + Math.random() * 0.7), life * (0.6 + Math.random() * 0.6), -6); }
  }
  update(dt) {
    const P = this.p; let k = 0;
    for (let i = 0; i < P.length; i++) { const q = P[i]; q.life -= dt; if (q.life <= 0) continue; q.vy += q.grav * dt; const dr = Math.exp(-2.2 * dt); q.vx *= dr; q.vz *= dr; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; if (q.y < 0.03) { q.y = 0.03; q.vy *= -0.3; } P[k++] = q; }
    P.length = k;
    for (let i = 0; i < k; i++) { const q = P[i], f = q.life / q.max; this.pos[i * 3] = q.x; this.pos[i * 3 + 1] = q.y; this.pos[i * 3 + 2] = q.z; this.col[i * 3] = q.r; this.col[i * 3 + 1] = q.g; this.col[i * 3 + 2] = q.b; this.siz[i] = q.size * (0.4 + 0.6 * f); this.alp[i] = Math.min(1, f * 2); }
    this.g.setDrawRange(0, k); for (const a of ['position', 'color', 'size', 'alpha']) this.g.attributes[a].needsUpdate = true;
  }
  clear() { this.p.length = 0; this.g.setDrawRange(0, 0); }
}

// ---------------------------------------------------------------- the herd: spawning, thinking, moving
const bossType = (rng, types) => { const ok = types.filter(t => { const d = CREATURES[t]; return !d.tiny && !d.invis && !d.split; }); return ok.length ? R.pick(rng, ok) : 'slime'; };
const wrapA = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const _cv = new V3(), _cv2 = new V3();
const Herd = {
  list: [], shots: [], waves: [], scene: null, cfg: null,
  spawn(cfg, scene) {
    this.clear(); this.scene = scene; this.cfg = cfg; const rng = mulberry32(cfg.seed + 99), W = World.W, d = World.spawnDist;
    const tiles = []; for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const k = d[j * W + i]; if (k >= 5 && !(i === World.exitTile[0] && j === World.exitTile[1])) tiles.push([i, j, k]); }
    R.shuffle(rng, tiles); tiles.sort((a, b) => (b[2] > 8) - (a[2] > 8));
    const n = cfg.count + (cfg.boss ? 0 : 0);
    for (let k = 0; k < n; k++) {
      const [i, j] = tiles[k % tiles.length] || [World.exitTile[0], World.exitTile[1]]; const off = k >= tiles.length ? 1.2 : 0;
      const type = k < cfg.newest.length ? cfg.newest[k] : R.pick(rng, cfg.types);
      this.add(new Creature(type, new V3(i * T + R.range(rng, -1, 1) * (0.6 + off), 0, j * T + R.range(rng, -1, 1) * (0.6 + off)), cfg, rng, false));
    }
    if (cfg.boss) { const [i, j] = World.exitTile; const exitD = World.spawnDist[j * W + i]; let best = null; for (const t of tiles) if (t[2] >= exitD * 0.6 && (!best || Math.abs(t[2] - exitD * 0.8) < Math.abs(best[2] - exitD * 0.8))) best = t;
      best = best || tiles[0]; const b = new Creature(cfg.bossType || bossType(rng, cfg.types), new V3(best[0] * T, 0, best[1] * T), cfg, rng, true); this.add(b); this.boss = b; } else this.boss = null;
  },
  add(c) { this.list.push(c); this.scene.add(c.root); c.root.position.copy(c.pos); return c; },
  clear() { for (const c of this.list) if (c.root.parent) c.root.parent.remove(c.root); for (const s of this.shots) if (s.m.parent) s.m.parent.remove(s.m); for (const w of this.waves) { this.scene && this.scene.remove(w.m); w.m.material.dispose(); } this.list = []; this.shots = []; this.waves = []; this.boss = null; },
  alive() { let n = 0; for (const c of this.list) if (c.hp > 0 && !c.golden) n++; return n; },
  prune() { this.list = this.list.filter(c => { if (c.hp > 0 || c.dieT > 0) return true; if (c.root.parent) c.root.parent.remove(c.root); return false; }); if (this.boss && this.boss.hp <= 0) this.boss = null; },
  total() { let n = 0; for (const c of this.list) if (!c.golden) n++; return n; },
  // the golden creature: far from where you start, somewhere the maze lets it run
  addGolden(cfg, near) {
    const W = World.W, d = near || World.spawnDist, tiles = [];
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const k = d[j * W + i]; if (k >= 5 && !(i === World.exitTile[0] && j === World.exitTile[1])) tiles.push([i, j]); }
    if (!tiles.length) return null;
    const [i, j] = R.pick(Math.random, tiles), type = R.pick(Math.random, cfg.types.filter(t => !CREATURES[t].fly).concat(['slime']));
    return this.add(new Creature(type, new V3(i * T, 0, j * T), cfg, Math.random, false, true));
  },
  // a creature arriving mid-fight (arena waves, boss helpers): already looking for you
  addAt(type, pos, cfg, boss) { const c = this.add(new Creature(type, pos, cfg, Math.random, boss)); c.aggro = true; if (boss) this.boss = c; return c; },
  freeze(c, t) {
    if (c.hp <= 0) return; c.frozen = Math.max(c.frozen, t); c.vel.set(0, 0, 0); c.cast = null; c.windup = 0; c.dashing = 0; c.rolling = 0; c.diving = 0; c.dizzy = 0; c.body.rotation.x = 0; c.root.rotation.z = 0;
    if (!c.ice) { c.ice = buildIce(); const d = c.def, r = Math.max(d.r * 1.35, d.h * 0.62); c.ice.scale.set(r, d.h * 0.66 + 0.15, r); c.ice.position.y = (c.fly ? 0 : d.h * 0.5); c.ice.rotation.set(0.3, Math.random() * 3, 0.2); c.root.add(c.ice); }
    c.ice.visible = true;
  },
  clearShots(p, r) { let k = 0, n = 0; for (const s of this.shots) { if (s.m.position.distanceTo(p) < r) { this.scene.remove(s.m); s.m.material.dispose(); s.m.children[0].material.dispose(); n++; } else this.shots[k++] = s; } this.shots.length = k; return n; },

  update(dt, time, ctx) {
    this.tick = (this.tick || 0) + 1; // frame counter (split halves are safe during the frame they appear)
    const P = ctx.player, flow = ctx.flow, W = World.W, cfg = ctx.cfg, py = ctx.playerY || 0;
    // surround: creatures closing in spread out around you instead of queueing up in one line
    const ring = [];
    for (const c of this.list) if (c.hp > 0 && c.aggro && !c.golden && !c.boss && !c.def.ranged && !c.fly && c.frozen <= 0 && c.dizzy <= 0) { const dx = c.pos.x - P.x, dz = c.pos.z - P.z, d = Math.hypot(dx, dz); if (d < 9 && d > 0.5) ring.push({ c, a: Math.atan2(dx, dz) }); }
    if (ring.length >= 2) {
      let sx = 0, sz = 0; for (const r of ring) { sx += Math.sin(r.a); sz += Math.cos(r.a); } const mean = Math.atan2(sx, sz);
      for (const r of ring) r.rel = wrapA(r.a - mean); ring.sort((a, b) => a.rel - b.rel);
      const n = ring.length, spread = Math.min(Math.PI * 2 / n, 1.25); ring.forEach((r, i) => { r.c.slotA = mean + (i - (n - 1) / 2) * spread; r.c.slotT = 0.25; });
    }
    for (const c of this.list) {
      if (c.hp <= 0) { if (c.dieT > 0) this.dying(c, dt, ctx); continue; }
      c.t += dt; c.cool -= dt; c.shotCd -= dt; c.attackAnim = Math.max(0, c.attackAnim - dt * 3); c.hitT -= dt; c.slotT -= dt; c.wet = Math.max(0, c.wet - dt); c.chill = Math.max(0, c.chill - dt * 0.22); c.diveCd -= dt; c.coverT -= dt;
      const dx = P.x - c.pos.x, dz = P.z - c.pos.z, dist = Math.hypot(dx, dz);
      const far = !ctx.wide && dist > 46; c.root.visible = !far; if (far && !c.aggro && !c.spooked) continue;
      if (c.def.invis) { // the shy chameleon: faint unless hit, very close, lit by the strong flashlight, or frozen
        let want = 0.06; if (c.hitT > 1.4) want = 0.95; else if (c.frozen > 0) want = 0.9; else if (dist < 2.8) want = 0.5; if (ctx.lit && ctx.lit(c)) want = Math.max(want, 0.8);
        c.vis = damp(c.vis, want, want > c.vis ? 10 : 2.5, dt); if (c.vis < 0.3 && Math.random() < dt * 3) ctx.sparkles.emit(c.pos.x + (Math.random() - 0.5) * 0.5, c.y + Math.random() * c.h, c.pos.z + (Math.random() - 0.5) * 0.5, 0, 0.3, 0, '#e8fff0', 0.1, 0.5, 0);
      }
      if (c.frozen > 0) { // stuck in a block of ice: no moving, no throwing
        c.frozen -= dt; c.pop = damp(c.pop, 0, 10, dt); c.root.position.set(c.pos.x, c.y, c.pos.z); c.root.scale.setScalar(c.scale * (1 + c.pop)); this.barFace(c, dt, ctx); if (c.def.invis) c.anim(0, c.t);
        if (c.frozen <= 0) { c.ice.visible = false; c.vel.set(0, 0, 0); ctx.sparkles.burst(new V3(c.pos.x, c.y + c.h * 0.5, c.pos.z), '#bfefff', 18, 4, 0.2, 0.6); }
        continue;
      }
      if (c.dizzy > 0) { // seeing stars after bumping into a wall (or your shockwave): a free moment to hit back
        c.dizzy -= dt; c.vel.multiplyScalar(Math.exp(-6 * dt)); c.pos.x += c.vel.x * dt; c.pos.z += c.vel.z * dt; World.collide(c.pos, c.r * 0.8);
        if (c.fly) c.y = damp(c.y, Math.max(1, c.fly * 0.6), 3, dt); else if (c.y > 0) { c.vy -= 16 * dt; c.y = Math.max(0, c.y + c.vy * dt); }
        if (Math.random() < dt * 14) { const a = c.t * 7 + Math.random() * 0.5; ctx.sparkles.emit(c.pos.x + Math.cos(a) * c.r * 0.8, c.y + c.h + 0.12, c.pos.z + Math.sin(a) * c.r * 0.8, -Math.sin(a) * 0.8, 0.1, Math.cos(a) * 0.8, '#ffe68a', 0.17, 0.45, 0); }
        c.root.position.set(c.pos.x, c.y, c.pos.z); c.root.rotation.z = Math.sin(c.t * 9) * 0.14; c.root.scale.setScalar(c.scale * (1 + c.pop)); c.pop = damp(c.pop, 0, 10, dt); c.anim(dt * 0.3, c.t); this.barFace(c, dt, ctx);
        if (c.dizzy <= 0) { c.root.rotation.z = 0; c.body.rotation.x = 0; }
        continue;
      }
      const [ti, tj] = World.tileOf(c.pos.x, c.pos.z); const fd = flow[tj * W + ti];
      if (!c.golden && !c.aggro && ((fd >= 0 && fd <= cfg.aggro) || c.hitT > 0)) c.aggro = true;
      if (!ctx.playerAlive) c.aggro = false;
      if (c.aggro && !c.alerted) { c.alerted = true; ctx.alert && ctx.alert(c); }
      // desired direction
      let gx = 0, gz = 0, seesPlayer = dist < 20 && World.los(c.pos, P);
      if (c.golden) {
        if (!c.spooked && ((dist < 13 && seesPlayer) || c.hitT > 0)) { c.spooked = true; ctx.goldenSeen && ctx.goldenSeen(c); }
        if (c.spooked) {
          c.escT -= dt;
          if (c.escT <= 0) { c.hp = 0; c.root.visible = false; ctx.sparkles.burst(new V3(c.pos.x, c.y + 0.5, c.pos.z), '#ffd34a', 50, 6, 0.3, 1); ctx.goldenEscaped && ctx.goldenEscaped(c); continue; }
          // run along the maze toward wherever is farthest from you
          let best = fd, bi = ti, bj = tj; for (const [a, b] of DIRS) { const v = flow[(tj + b) * W + ti + a]; if (!World.isWall(ti + a, tj + b) && v > best) { best = v; bi = ti + a; bj = tj + b; } }
          if (bi !== ti || bj !== tj) { const tx = bi * T - c.pos.x, tz = bj * T - c.pos.z, L = Math.hypot(tx, tz) || 1; gx = tx / L; gz = tz / L; }
          else if (dist < 4) { gx = -dx / (dist || 1); gz = -dz / (dist || 1); }
        } else { c.wanderT -= dt; if (c.wanderT <= 0) { c.wanderT = 2 + Math.random() * 3; c.wander.set(c.home.x + (Math.random() - 0.5) * 3, 0, c.home.z + (Math.random() - 0.5) * 3); } const tx = c.wander.x - c.pos.x, tz = c.wander.z - c.pos.z, L = Math.hypot(tx, tz); if (L > 0.3) { gx = tx / L * 0.35; gz = tz / L * 0.35; } }
        if (Math.random() < dt * 14) ctx.sparkles.emit(c.pos.x + (Math.random() - 0.5) * 0.7, c.y + Math.random() * c.h, c.pos.z + (Math.random() - 0.5) * 0.7, 0, 0.6, 0, Math.random() < 0.5 ? '#ffe68a' : '#ffffff', 0.16, 0.7, 0);
        c.halo.material.opacity = 0.35 + 0.25 * Math.sin(c.t * 6);
      } else if (c.aggro) {
        const ranged = !!c.def.ranged && !c.boss;
        const flowStep = () => { let best = fd, bi = ti, bj = tj; for (const [a, b] of DIRS) { const v = flow[(tj + b) * W + ti + a]; if (!World.isWall(ti + a, tj + b) && v >= 0 && (best < 0 || v < best)) { best = v; bi = ti + a; bj = tj + b; } }
          const tx = bi * T - c.pos.x, tz = bj * T - c.pos.z, L = Math.hypot(tx, tz) || 1; gx = tx / L; gz = tz / L; };
        if (ranged && c.coverT > 0 && c.cover) { // duck behind the nearest wall after throwing, then peek out again
          const tx = c.cover.x - c.pos.x, tz = c.cover.z - c.pos.z, L = Math.hypot(tx, tz); if (L > 0.4) { gx = tx / L; gz = tz / L; }
        } else if (ranged && seesPlayer && dist < 5.5) { gx = -dx / dist; gz = -dz / dist; } // keep a little distance
        else if (ranged && seesPlayer && dist < 15) { gx = 0; gz = 0; }
        else if (c.ambusher && !seesPlayer && fd >= 1 && fd <= 2 && dist < 11 && c.ambushT < 4.5 && c.pounce <= 0) { c.ambushT += dt; c.waiting = true; c.squash = damp(c.squash, 0.35, 6, dt); } // wait around the corner…
        else if (seesPlayer && dist < 7) {
          if (c.waiting) { c.waiting = false; c.pounce = 1.1; c.ambushT = 5; ctx.alert && ctx.alert(c, true); } // …and pounce
          gx = dx / dist; gz = dz / dist;
          if (c.slotT > 0 && dist > 1.9) { const tx = P.x + Math.sin(c.slotA) * 1.5 - c.pos.x, tz = P.z + Math.cos(c.slotA) * 1.5 - c.pos.z, L = Math.hypot(tx, tz) || 1; if (!World.wallAt(P.x + Math.sin(c.slotA) * 1.5, P.z + Math.cos(c.slotA) * 1.5)) { gx = tx / L; gz = tz / L; } }
          if (c.def.tiny && dist > 1.5) { const w = Math.sin(c.t * 7) * 0.55; const ox = gx; gx += -gz * w; gz += ox * w; const L = Math.hypot(gx, gz) || 1; gx /= L; gz /= L; } // zig-zag
        } else { c.waiting = false; flowStep(); }
      } else {
        c.wanderT -= dt; if (c.wanderT <= 0) { c.wanderT = 2 + Math.random() * 3; c.wander.set(c.home.x + (Math.random() - 0.5) * 3, 0, c.home.z + (Math.random() - 0.5) * 3); }
        const tx = c.wander.x - c.pos.x, tz = c.wander.z - c.pos.z, L = Math.hypot(tx, tz); if (L > 0.3) { gx = tx / L * 0.35; gz = tz / L * 0.35; }
      }
      const d = c.def; let sp = c.speed * (c.wet > 0 ? 0.6 : 1) * (c.pounce > 0 ? 1.9 : 1) * (1 - 0.35 * Math.min(1, c.chill)); c.pounce -= dt;
      let moving = Math.hypot(gx, gz) > 0.01;
      const hold = c.boss && this.bossThink(c, dt, ctx, dist, seesPlayer);
      // ranged attack, then look for cover
      if (!hold && d.ranged && c.aggro && seesPlayer && dist < 17 && c.shotCd <= 0 && ctx.playerAlive) {
        c.shotCd = d.ranged.cd / cfg.rangedMul * (0.8 + Math.random() * 0.5); c.attackAnim = 1; c.rest = 0.45; this.fire(c, P, cfg, py);
        if (!c.boss && Math.random() < 0.7) { c.cover = this.findCover(ti, tj, P); if (c.cover) c.coverT = 1.1 + Math.random() * 0.9; }
      }
      // movement styles
      if (c.slam) { // boss leap: up, then down onto the floor with a shockwave
        c.vel.multiplyScalar(Math.exp(-6 * dt)); c.vy -= 24 * dt; c.y += c.vy * dt; c.squash = damp(c.squash, -0.2, 8, dt);
        if (c.y <= 0 && c.vy < 0) { c.y = 0; c.slam = null; c.squash = 0.9; c.rest = 0.7; c.air = false; this.shockwave(c, ctx); }
      } else if (c.rolling > 0) { // giant boss roll: rushes in a straight line until it bonks a wall and gets dizzy
        c.rolling -= dt; const rs = c.speed * 3.3; c.vel.set(c.rollDir.x * rs, 0, c.rollDir.z * rs); c.body.rotation.x += dt * 12;
        if (Math.random() < dt * 30) ctx.sparkles.emit(c.pos.x, 0.15, c.pos.z, (Math.random() - 0.5) * 2, 1, (Math.random() - 0.5) * 2, '#ffe0a0', 0.25, 0.5, 0);
        if (c.rolling <= 0) c.body.rotation.x = 0;
      } else if (hold) { c.vel.multiplyScalar(Math.exp(-10 * dt)); if (c.fly) c.y = damp(c.y, c.fly, 3, dt); else if (c.air) { c.vy -= 16 * dt; c.y = Math.max(0, c.y + c.vy * dt); if (c.y <= 0) c.air = false; } }
      else if (d.move === 'hop') {
        c.jumpT -= dt;
        if (!c.air) { c.vel.multiplyScalar(Math.exp(-10 * dt)); c.squash = damp(c.squash, c.jumpT < 0.25 && moving ? 0.6 : 0, 14, dt);
          if (c.jumpT <= 0 && moving && c.rest <= 0) { c.air = true; c.vy = d.speed > 4 ? 6.5 : 5; c.vel.set(gx * sp * 1.25, 0, gz * sp * 1.25); c.jumpT = (c.aggro ? 0.45 : 1.6) + Math.random() * 0.4; c.squash = -0.3; } }
        else { c.vy -= 16 * dt; c.y += c.vy * dt; c.squash = damp(c.squash, -0.15, 8, dt); if (c.y <= 0) { c.y = 0; c.air = false; c.squash = 0.7; } }
      } else if (d.move === 'charge') {
        if (c.dashing > 0) { c.dashing -= dt; sp = c.speed * 3.4; if (c.dashing <= 0) c.rest = 0.9; c.vel.set(c.dashDir.x * sp, 0, c.dashDir.z * sp); }
        else if (c.windup > 0) { c.windup -= dt; c.vel.multiplyScalar(Math.exp(-12 * dt)); if (c.windup <= 0) { c.dashing = 0.6; c.dashDir = new V3(dx / (dist || 1), 0, dz / (dist || 1)); } }
        else { if (c.aggro && seesPlayer && dist < 7.5 && c.rest <= 0 && c.cool <= 0) { c.windup = 0.55; } c.vel.x = damp(c.vel.x, gx * sp, 6, dt); c.vel.z = damp(c.vel.z, gz * sp, 6, dt); }
      } else if (d.stomp && c.windup > 0) { // the bear rears up… and stomps
        c.windup -= dt; c.vel.multiplyScalar(Math.exp(-12 * dt));
        if (c.windup <= 0) { c.cool = 2.4; c.rest = 0.7; c.squash = 0.6; this.shockwave(c, ctx, 3.6, 7, 0.75); }
      } else if (d.dive && c.diving > 0) { // the bird swoops down at you, then climbs back up
        c.diving -= dt; const tx = c.diveTo.x - c.pos.x, tz = c.diveTo.z - c.pos.z, L = Math.hypot(tx, tz) || 1; const ds = c.speed * 2.3;
        c.vel.x = damp(c.vel.x, tx / L * ds, 8, dt); c.vel.z = damp(c.vel.z, tz / L * ds, 8, dt); c.y = damp(c.y, 0.75 + py, 7, dt);
        if (c.diving <= 0) c.rest = 0.5;
      } else { // walk & fly
        if (d.stomp && c.aggro && dist < 2.7 && c.cool <= 0 && c.rest <= 0 && ctx.playerAlive) { c.windup = 0.75; }
        if (d.dive && c.aggro && seesPlayer && dist < 7.5 && dist > 1.5 && c.diveCd <= 0 && c.rest <= 0 && ctx.playerAlive) { c.diving = 0.8; c.diveCd = 2.4 + Math.random(); c.diveTo = new V3(P.x, 0, P.z); }
        const k = c.rest > 0 ? 0 : 1; c.vel.x = damp(c.vel.x, gx * sp * k, d.tiny ? 9 : 5, dt); c.vel.z = damp(c.vel.z, gz * sp * k, d.tiny ? 9 : 5, dt);
        if (c.fly) { const swoop = c.aggro && dist < 3.5 && c.type === 'bee' ? -0.6 : 0; c.y = damp(c.y, c.fly + swoop + Math.sin(c.t * 2.2) * 0.18, 3, dt); }
      }
      c.rest -= dt;
      c.pos.x += c.vel.x * dt; c.pos.z += c.vel.z * dt;
      const bump = World.collide(c.pos, c.r * 0.8);
      if (bump && c.dashing > 0) { c.dashing = 0; c.rest = 0.8; c.squash = 0.6; }
      if (bump && c.rolling > 0) { c.rolling = 0; c.body.rotation.x = 0; c.dizzy = 1.7; c.vel.multiplyScalar(-0.3); Sound.slam(); Sound.dizzy(); ctx.quake && ctx.quake(c); ctx.sparkles.burst(new V3(c.pos.x, c.h * 0.6, c.pos.z), '#ffe68a', 30, 5, 0.3, 0.7); }
      // keep a little space between friends
      for (const o of this.list) { if (o === c || o.hp <= 0) continue; const ox = c.pos.x - o.pos.x, oz = c.pos.z - o.pos.z, dd = ox * ox + oz * oz, rr = (c.r + o.r) * 0.9; if (dd < rr * rr && dd > 1e-6) { const k2 = (rr - Math.sqrt(dd)) * 0.5 / Math.sqrt(dd) * (o.heavy && !c.heavy ? 1.6 : c.heavy && !o.heavy ? 0.4 : 1); c.pos.x += ox * k2; c.pos.z += oz * k2; } }
      // touch damage
      if (!c.golden && ctx.playerAlive && dist < c.r + 0.45 && Math.abs((c.y + c.h * 0.5) - (0.9 + py)) < 1.6 && c.cool <= 0) { c.cool = 1.1; c.attackAnim = 1; ctx.hurt(c.dmg * (c.rolling > 0 ? 1.4 : 1), c.pos); if (c.dashing > 0) { c.dashing = 0; c.rest = 0.8; } if (c.diving > 0) { c.diving = 0; c.rest = 0.6; } }
      // face where we go
      const face = c.rolling > 0 ? Math.atan2(c.rollDir.x, c.rollDir.z) : c.aggro && (seesPlayer || c.windup > 0) ? Math.atan2(dx, dz) : (Math.hypot(c.vel.x, c.vel.z) > 0.2 ? Math.atan2(c.vel.x, c.vel.z) : c.yaw);
      c.yaw = dampAngle(c.yaw, face, 8, dt);
      c.moveAmt = damp(c.moveAmt, clamp(Math.hypot(c.vel.x, c.vel.z) / 2, 0, 1), 8, dt);
      c.pop = damp(c.pop, 0, 10, dt);
      c.root.position.set(c.pos.x, c.y, c.pos.z); c.root.rotation.y = c.yaw; c.root.scale.setScalar(c.scale * (1 + c.pop));
      c.lod = !c.lod; if (dist < 26 || c.lod || c.boss) c.anim(dist < 26 ? dt : dt * 2, c.t);
      this.barFace(c, dt, ctx);
      if (c.def.move === 'fly' && c.type === 'firefly' && Math.random() < dt * 8) ctx.sparkles.emit(c.pos.x, c.y + 0.1, c.pos.z, 0, -0.3, 0, c.col, 0.12, 0.6, 0);
      if (c.wet > 0 && Math.random() < dt * 10) ctx.sparkles.emit(c.pos.x + (Math.random() - 0.5) * c.r, c.y + c.h * 0.7, c.pos.z + (Math.random() - 0.5) * c.r, 0, -1.5, 0, '#8fd8ff', 0.12, 0.5, -4);
      if (c.chill > 0.3 && Math.random() < dt * 8) ctx.sparkles.emit(c.pos.x + (Math.random() - 0.5) * c.r, c.y + Math.random() * c.h, c.pos.z + (Math.random() - 0.5) * c.r, 0, 0.3, 0, '#dff8ff', 0.14, 0.5, 0);
    }
    this.updateShots(dt, ctx); this.updateWaves(dt, ctx);
  },
  // a spot next to this one that you cannot see from where you stand
  findCover(ti, tj, P) {
    let best = null, bd = 1e9;
    for (const [a, b] of [[0, 0], ...DIRS]) { const i = ti + a, j = tj + b; if (World.isWall(i, j)) continue; _cv.set(i * T, 0.8, j * T); if (World.los(_cv, P)) continue; const d = Math.abs(a) + Math.abs(b); if (d < bd) { bd = d; best = new V3(i * T, 0, j * T); } }
    return best;
  },
  // cartoon defeat: a spin and a pop, a pancake squish, or a dizzy topple, then a puff of cloud and confetti
  dying(c, dt, ctx) {
    c.dieT -= dt; const f = 1 - Math.max(0, c.dieT) / c.dieMax, k = c.dieKind;
    if (k === 0) { c.vy -= 16 * dt; c.y = Math.max(0, c.y + c.vy * dt); c.root.rotation.y += dt * 17; c.root.scale.setScalar(c.scale * (1 + 0.25 * Math.sin(f * 3.1)) * (f > 0.72 ? Math.max(0.01, (1 - f) / 0.28) : 1)); }
    else if (k === 1) { const q = Math.min(1, f * 3.2); c.root.scale.set(c.scale * (1 + 0.6 * q), c.scale * Math.max(0.12, 1 - 0.88 * q), c.scale * (1 + 0.6 * q)); if (f > 0.72) c.root.scale.multiplyScalar(Math.max(0.01, (1 - f) / 0.28)); if (c.y > 0) c.y = Math.max(0, c.y - dt * 6); }
    else { c.root.rotation.z = Math.min(1, f * 2.2) * 1.45; if (c.y > 0) c.y = Math.max(0, c.y - dt * 5); if (Math.random() < dt * 26) { const a = c.t * 8 + f * 20; ctx.sparkles.emit(c.pos.x + Math.cos(a) * 0.35 * c.scale, c.y + c.h * 0.8, c.pos.z + Math.sin(a) * 0.35 * c.scale, 0, 0.3, 0, '#ffe68a', 0.16, 0.35, 0); } if (f > 0.78) c.root.scale.setScalar(c.scale * Math.max(0.01, (1 - f) / 0.22)); }
    c.t += dt; c.root.position.set(c.pos.x, c.y, c.pos.z);
    if (c.dieT <= 0) { c.root.visible = false; ctx.puff && ctx.puff(new V3(c.pos.x, c.y + c.h * 0.45, c.pos.z), c.col, c.boss ? 2.4 : Math.max(0.6, c.h * c.scale)); }
  },
  barFace(c, dt, ctx) { if (c.shadow) { const s = c.scale * (1 + c.pop), h = Math.max(0, c.y); c.shadow.position.y = (0.02 - c.y) / s; c.shadow.scale.setScalar(c.def.r * 1.15 * clamp(1 - h / 5, 0.45, 1)); }
    if (c.bar.visible) { c.bar.quaternion.copy(ctx.camera.quaternion); c.bar.quaternion.premultiply(_q1.copy(c.root.quaternion).invert()); c.barT -= dt; if (c.barT < 0 && !c.boss) c.bar.visible = false; } },

  // ---------------------------------------------------------------- bosses: a crowned creature with three moves
  // ring: a slow circle of soft orbs to weave through; slam: a leap that sends a shockwave along the floor (dash through it);
  // helpers: twice in the fight it calls friends. Below half health it gets energized: faster, more orbs.
  bossThink(c, dt, ctx, dist, sees) {
    if (!c.aggro || !ctx.playerAlive) return false;
    if (!c.intro) { c.intro = true; ctx.bossIntro && ctx.bossIntro(c); }
    const f = c.hp / c.maxHp;
    if (!c.energized && f < 0.5) { c.energized = true; c.speed *= 1.25; ctx.bossPhase && ctx.bossPhase(c); ctx.sparkles.burst(new V3(c.pos.x, c.h * 0.6, c.pos.z), '#ffd34a', 60, 7, 0.35, 1.1); }
    for (const [k, th] of [['s1', 0.7], ['s2', 0.35]]) if (f < th && !c[k]) { c[k] = true; this.summon(c, ctx); }
    if (c.ring2 > 0) { c.ring2 -= dt; if (c.ring2 <= 0) this.ring(c, ctx, Math.PI / (c.energized ? 18 : 12)); }
    if (c.slam || c.rolling > 0) return true;
    if (c.cast) { // wind-up: glows and swells so you can see what is coming
      c.cast.t -= dt; c.pop = Math.max(c.pop, 0.06 + 0.06 * Math.sin(c.t * 30));
      if (Math.random() < dt * 30) { const a = Math.random() * 6.283; ctx.sparkles.emit(c.pos.x + Math.cos(a) * c.r * 1.6, c.y + Math.random() * c.h, c.pos.z + Math.sin(a) * c.r * 1.6, -Math.cos(a) * 1.5, 0.5, -Math.sin(a) * 1.5, c.cast.kind === 'slam' ? '#ffb04a' : '#ffe68a', 0.2, 0.5, 0); }
      if (c.cast.t <= 0) { const k = c.cast.kind; c.cast = null; if (k === 'ring') { this.ring(c, ctx, 0); if (c.energized) c.ring2 = 0.4; } else if (k === 'roll') { const P = ctx.player, L = Math.hypot(P.x - c.pos.x, P.z - c.pos.z) || 1; c.rollDir = new V3((P.x - c.pos.x) / L, 0, (P.z - c.pos.z) / L); c.rolling = 1.8; Sound.roll(); } else { c.slam = true; c.vy = 9.5; c.air = true; Sound.dash(); } }
      return true;
    }
    c.bossT -= dt;
    if (c.bossT <= 0 && dist < 24 && (sees || dist < 9)) {
      c.bossT = (c.energized ? 3.0 : 4.4) + Math.random() * 1.2; const r = Math.random(), canRoll = sees && dist > 4;
      // giants (story bosses) also roll at you like a big ball, and bonk dizzy into walls
      const kind = c.giant && canRoll && r < 0.38 ? 'roll' : dist < 7 ? (Math.random() < 0.7 ? 'slam' : 'ring') : (Math.random() < 0.7 ? 'ring' : 'slam');
      c.cast = { kind, t: kind === 'roll' ? 0.9 : 0.75 }; Sound.bossCharge();
      return true;
    }
    return false;
  },
  ring(c, ctx, off) {
    const n = c.energized ? 18 : 12, col = (c.def.ranged && c.def.ranged.col) || '#ffd36b', dmg = c.dmg * 0.45;
    for (let k = 0; k < n; k++) { const a = off + k / n * Math.PI * 2, dir = new V3(Math.sin(a), 0, Math.cos(a)); this.shot(new V3(c.pos.x + dir.x * c.r, 1.0, c.pos.z + dir.z * c.r), dir.multiplyScalar(c.energized ? 7.5 : 6.5), dmg, col, 0.2, 0, 4); }
    c.attackAnim = 1; Sound.enemyShot(); Sound.summon();
  },
  shockwave(c, ctx, max, sp, dk) {
    const m = new THREE.Mesh(geo('swave', () => { const r = new THREE.RingGeometry(0.82, 1, 48); r.rotateX(-Math.PI / 2); return r; }),
      new THREE.MeshBasicMaterial({ color: '#ffc04a', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.position.set(c.pos.x, 0.08, c.pos.z); this.scene.add(m);
    this.waves.push({ x: c.pos.x, z: c.pos.z, r: c.r, max: max || (c.energized ? 11 : 9), sp: sp || (c.energized ? 9.5 : 8), dmg: c.dmg * (dk || 0.7), hit: false, m });
    ctx.sparkles.burst(new V3(c.pos.x, 0.3, c.pos.z), '#ffd9a0', 50, 7, 0.32, 0.8); Sound.slam(); ctx.quake && ctx.quake(c);
  },
  updateWaves(dt, ctx) {
    const P = ctx.player; let k = 0;
    for (const w of this.waves) {
      w.r += w.sp * dt; w.m.scale.setScalar(w.r); w.m.material.opacity = 0.9 * (1 - w.r / w.max);
      const d = Math.hypot(P.x - w.x, P.z - w.z);
      if (!w.hit && ctx.playerAlive && (ctx.playerY || 0) < 0.35 && Math.abs(d - w.r) < 0.6 && World.los(new V3(w.x, 0, w.z), P)) { w.hit = true; ctx.hurt(w.dmg, { x: w.x, z: w.z }); }
      if (Math.random() < dt * 40) { const a = Math.random() * 6.283; ctx.sparkles.emit(w.x + Math.cos(a) * w.r, 0.15, w.z + Math.sin(a) * w.r, 0, 1, 0, '#ffc04a', 0.2, 0.4, 0); }
      if (w.r >= w.max) { this.scene.remove(w.m); w.m.material.dispose(); } else this.waves[k++] = w;
    }
    this.waves.length = k;
  },
  summon(c, ctx) {
    const cfg = this.cfg, n = c.energized ? 3 : 2, types = cfg.types;
    for (let k = 0; k < n; k++) {
      const a = c.yaw + Math.PI + (k - (n - 1) / 2) * 1.1, p = new V3(c.pos.x + Math.sin(a) * 2.2, 0, c.pos.z + Math.cos(a) * 2.2); World.collide(p, 0.6);
      const m = this.addAt(R.pick(Math.random, types), p, cfg, false); m.scale *= 0.85; m.pop = 0.6; this.boss = c;
      ctx.sparkles.burst(new V3(p.x, 0.6, p.z), '#ffffff', 22, 4, 0.25, 0.7);
    }
    Sound.summon(); ctx.summoned && ctx.summoned(n);
  },
  damage(c, amount, ctx, from) {
    if (c.hp <= 0 || (c.bornTick !== undefined && c.bornTick === this.tick)) return 0; // a jelly half can't be caught by the same blast that split its parent
    if (c.frozen > 0) amount *= 1.5;
    c.hp -= amount; c.hitT = 3; if (!c.golden) c.aggro = true; c.pop = 0.18; c.bar.visible = true; c.barT = 3;
    const f = Math.max(0, c.hp / c.maxHp); c.bar.userData.fg.scale.x = Math.max(0.001, f); c.bar.userData.fg.material.color.set(f > 0.5 ? '#7dff8a' : f > 0.25 ? '#ffd35a' : '#ff7a6a');
    if (from && !c.boss && c.frozen <= 0) { const k = 2.2 / Math.max(1, c.scale); c.vel.x += from.x * k; c.vel.z += from.z * k; }
    if (c.hp <= 0) {
      const p = new V3(c.pos.x, c.y + c.h * 0.5, c.pos.z); c.bar.visible = false;
      ctx.sparkles.burst(p, c.col, c.boss ? 50 : 16, c.boss ? 8 : 5, c.boss ? 0.45 : 0.28, 0.8);
      if (c.frozen > 0) { c.root.visible = false; ctx.sparkles.burst(p, '#dff8ff', 30, 6, 0.3, 0.9); ctx.puff && ctx.puff(p, '#bfefff', Math.max(0.6, c.h)); }
      else { c.dieT = c.dieMax = c.boss ? 1.1 : 0.55; c.dieKind = c.boss ? 0 : Math.floor(Math.random() * 3); c.vy = c.fly ? 2 : 4.5; c.rolling = 0; c.diving = 0; c.body.rotation.x = 0; }
      if (c.def.split && !c.child && !c.golden && !c.boss) this.split(c);
      ctx.killed(c);
    }
    return amount;
  },
  // the twin jelly pops into two smaller jellies that hop away from each other
  split(c) {
    for (const s of [-1, 1]) {
      const a = c.yaw + Math.PI / 2, p = new V3(c.pos.x + Math.sin(a) * 0.45 * s, 0, c.pos.z + Math.cos(a) * 0.45 * s); World.collide(p, 0.3);
      const k = this.addAt(c.type, p, this.cfg || c.cfg, false); k.child = true; k.scale *= 0.62; k.r *= 0.62; k.h *= 0.62; k.maxHp = k.hp = c.maxHp * 0.4; k.speed *= 1.15; k.dmg *= 0.6;
      k.bornTick = this.tick || 0; k.pop = 0.8; k.air = true; k.vy = 5; k.vel.set(Math.sin(a) * 3 * s, 0, Math.cos(a) * 3 * s); k.col = c.col; k.alerted = true; k.bar.position.y = c.def.h + 0.35;
    }
  },
  // the frost gun: a few hits chill a creature solid
  chillHit(c, amt) { if (c.hp <= 0 || c.frozen > 0) return false; c.chill += amt * (c.boss ? 0.35 : 1); if (c.chill >= 1) { c.chill = 0; this.freeze(c, c.boss ? 1.3 : 3.2); return true; } return false; },
  stun(c, t) { if (c.hp <= 0 || c.frozen > 0 || c.golden) return; c.dizzy = Math.max(c.dizzy, c.boss ? t * 0.4 : t); c.cast = null; c.windup = 0; c.dashing = 0; c.diving = 0; c.rolling = 0; c.slam = null; c.body.rotation.x = 0; },
  shot(from, v, dmg, col, size, grav, life) {
    const m = new THREE.Mesh(geo('shot' + size, () => new THREE.SphereGeometry(size, 12, 8)), new THREE.MeshBasicMaterial({ color: col, toneMapped: false }));
    m.add(new THREE.Mesh(geo('shotg' + size, () => new THREE.SphereGeometry(size * 2, 12, 8)), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false })));
    m.position.copy(from); this.scene.add(m); this.shots.push({ m, v, dmg, life: life || 3, grav: grav || 0, col });
  },
  fire(c, P, cfg, py) {
    const r = c.def.ranged, from = new V3(c.pos.x, c.y + c.h * 0.6, c.pos.z), to = new V3(P.x, 1.0 + (py || 0) * 0.5, P.z);
    const dir = to.clone().sub(from); const L = dir.length(); dir.normalize();
    const m = new THREE.Mesh(geo('shot' + r.size, () => new THREE.SphereGeometry(r.size, 12, 8)), new THREE.MeshBasicMaterial({ color: r.col, toneMapped: false }));
    const glow = new THREE.Mesh(geo('shotg' + r.size, () => new THREE.SphereGeometry(r.size * 2, 12, 8)), new THREE.MeshBasicMaterial({ color: r.col, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.add(glow); m.position.copy(from); this.scene.add(m);
    const arc = c.type === 'snowman'; const v = dir.multiplyScalar(r.speed);
    if (arc) v.y += 0.5 * 9.8 * (L / r.speed);
    this.shots.push({ m, v, dmg: r.dmg * cfg.dmgMul * (c.boss ? 1.5 : 1), life: 3, grav: arc ? 9.8 : 0, col: r.col }); Sound.enemyShot();
  },
  updateShots(dt, ctx) {
    const P = ctx.player; let k = 0;
    for (const s of this.shots) {
      s.life -= dt; s.v.y -= s.grav * dt; s.m.position.addScaledVector(s.v, dt); const p = s.m.position;
      let dead = s.life <= 0 || p.y < 0 || p.y > WALL_H || World.wallAt(p.x, p.z);
      const py = ctx.playerY || 0;
      if (!dead && ctx.playerAlive && Math.hypot(p.x - P.x, p.z - P.z) < 0.5 && p.y > 0.1 + py && p.y < 1.9 + py) { dead = true; ctx.hurt(s.dmg, p); }
      if (dead) { ctx.sparkles.burst(p, s.col, 8, 3, 0.18, 0.4); this.scene.remove(s.m); s.m.material.dispose(); s.m.children[0].material.dispose(); } else this.shots[k++] = s;
    }
    this.shots.length = k;
  }
};
