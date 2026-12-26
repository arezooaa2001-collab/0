'use strict';
/* ---------- people, monsters and the things they hold ---------- */
const Tools = (() => {
  const steel = [['#6d7780', '#b9c4cc'], ['#8fa6bd', '#f4faff'], ['#d98a10', '#ffd457'], ['#2fb8e8', '#c8f6ff']];
  const handle = (l, c = ['#7a4a26', '#b57a45']) => paint(Cyl(.028, .036, l, 8), c, { p: [0, l / 2 - .12, 0] });
  /** tools point up (+y) from the grip, the working side faces +z */
  return {
    axe(lv = 0) {
      const blade = new THREE.Shape(), w = .27 + lv * .018, t = .2 + lv * .016; blade.moveTo(0, .1); blade.quadraticCurveTo(.16, .11, w, t); blade.quadraticCurveTo(w + .08, .0, w, -t); blade.quadraticCurveTo(.16, -.09, 0, -.08);
      const b = new THREE.ExtrudeGeometry(blade, { depth: .035, bevelEnabled: true, bevelSize: .014, bevelThickness: .02, bevelSegments: 2, curveSegments: 10 }); b.translate(0, 0, -.0175); b.rotateY(-Math.PI / 2);
      const c = steel[lv], grip = ['#c94f3a', '#2f6fb0', '#b0322a', '#e9f6ff'][lv], m = mesh([handle(.86, lv > 2 ? ['#2f4a7a', '#7fa8e0'] : lv > 1 ? ['#5a2f1a', '#96592f'] : undefined), paint(Cyl(.042, .042, .05, 8), grip, { p: [0, .5, 0] }), paint(Cyl(.041, .041, .16, 8), grip, { p: [0, .06, 0] }), paint(Ball(.045, 8, 6), grip, { p: [0, -.13, 0] })]);
      const hd = [paint(b, (q, x, y, z) => q.set(c[0]).lerp(_moon.set(c[1]), clamp(z * 3.4)), { p: [0, .64, 0] }), paint(Box(.085, .19, .15), c[0], { p: [0, .65, -.04] })]; if (lv > 1) hd.push(paint(Cone(.05, .16, 8), c[1], { r: [-Math.PI / 2, 0, 0], p: [0, .66, -.19] }));
      m.add(mesh(hd, lv > 2 ? gemMat : lv ? metalMat : rockMat)); if (lv > 1) m.add(mesh([paint(new THREE.OctahedronGeometry(.032), lv > 2 ? '#ffe58a' : '#ff5a6a', { p: [.05, .65, -.03] }), paint(new THREE.OctahedronGeometry(.032), lv > 2 ? '#ffe58a' : '#ff5a6a', { p: [-.05, .65, -.03] })], gemMat, false)); return m;
    },
    /** pickaxe: stone, iron, diamond */
    pick(lv = 0) {
      const c = [steel[0], steel[1], steel[3]][lv], m = mesh([handle(.86), paint(Cyl(.041, .041, .16, 8), ['#7a8a3a', '#2f6fb0', '#e9f6ff'][lv], { p: [0, .06, 0] })]), P = []; for (const s of [-1, 1]) { let y = .67, z = 0; for (let i = 0; i < 4; i++) { const a = s * (1.42 + i * .2), l = .125, r = .048 - i * .011, y1 = y + Math.cos(a) * l, z1 = z + Math.sin(a) * l; P.push(paint(Cyl(Math.max(.004, r - .011), r, l * 1.12, 6), i > 2 ? c[1] : c[0], { r: [a, 0, 0], p: [0, (y + y1) / 2, (z + z1) / 2] })); y = y1; z = z1; } }
      P.push(paint(Box(.1, .13, .12), c[0], { p: [0, .67, 0] })); m.add(mesh(P, lv > 1 ? gemMat : lv ? metalMat : rockMat)); return m;
    },
    hammer() { return mesh([handle(.62), paint(Box(.13, .15, .34), ['#8d6a42', '#d6a868'], { p: [0, .5, 0] }), paint(Box(.145, .165, .06), '#8d97a3', { p: [0, .5, .15] }), paint(Box(.145, .165, .06), '#8d97a3', { p: [0, .5, -.15] })]); },
    lantern() { const m = mesh([paint(Cyl(.11, .13, .05, 10), '#5b3a22', { p: [0, -.36, 0] }), paint(Cyl(.03, .12, .07, 10), '#5b3a22', { p: [0, -.08, 0] }), paint(new THREE.TorusGeometry(.07, .012, 6, 12), '#8d97a3', { p: [0, -.02, 0] }), ...[0, 1, 2, 3].map(i => paint(Cyl(.01, .01, .24, 5), '#5b3a22', { p: [Math.cos(i * 1.57) * .1, -.22, Math.sin(i * 1.57) * .1] }))]); m.add(new THREE.Mesh(paint(Ball(.085, 10, 8), ['#ffd35a', '#fff6c8'], { p: [0, -.23, 0] }), glowMat)); return m; },
    blaster() { const tank = new THREE.Mesh(paint(Caps(.1, .13), ['#46d96a', '#c6ffb0'], { r: [.0, 0, 0], p: [0, .21, .02] }), glowMat); const m = mesh([paint(Box(.11, .14, .42), ['#e0562f', '#ff9a4a'], { p: [0, .06, .08] }), paint(Cyl(.05, .06, .3, 10), '#ffd23f', { r: [Math.PI / 2, 0, 0], p: [0, .07, .42] }), paint(new THREE.TorusGeometry(.075, .028, 8, 14), '#ffffff', { p: [0, .07, .57] }), paint(Box(.07, .2, .09), '#6a3b8f', { r: [-.25, 0, 0], p: [0, -.08, -.04] }), paint(Box(.05, .06, .1), '#ffffff', { p: [0, .15, -.1] })]); m.add(tank); return m; }
  };
})();
const _moon = new THREE.Color();

const Chars = (() => {
  const joint = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
  const add = (g, parts, mat) => { const m = mesh(parts, mat); g.add(m); return m; };
  const smile = (r, tube, c, o) => paint(new THREE.TorusGeometry(r, tube, 5, 12, Math.PI), c, { r: [0, 0, Math.PI], ...o });

  /* ----- a person, about 1.7 m, big head, facing +z ----- */
  function human(o) {
    o = { skin: '#f2c39b', hair: '#4a2c1a', style: 'short', shirt: '#e2573b', shirt2: '#c94326', pants: '#3b5b86', shoes: '#5b3a22', h: 1, ...o };
    const root = new THREE.Group(), rig = joint(root, 0, 0, 0), hips = joint(rig, 0, .7, 0), torso = joint(hips, 0, 0, 0), head = joint(torso, 0, .6, 0), wide = o.wide || 1;
    const t = [paint(Caps(.185, .27, 12), [o.shirt2, o.shirt], { p: [0, .3, 0], s: [1.12 * wide, 1, .88 * wide] }), paint(Cyl(.2 * wide, .21 * wide, .1, 12), o.pants, { p: [0, .06, 0] }), paint(Cyl(.215 * wide, .215 * wide, .045, 12), '#4a2f1c', { p: [0, .115, 0] }), paint(Box(.07, .055, .03), '#ffd23f', { p: [0, .115, .205 * wide] }), paint(Cyl(.075, .085, .1, 8), o.skin, { p: [0, .58, 0] })];
    if (o.vest) t.push(paint(Caps(.197, .2, 12), o.vest, { p: [0, .32, -.018], s: [1.13 * wide, 1, .9 * wide] }), paint(Box(.16, .36, .05), o.shirt, { p: [0, .33, .165] }));
    if (o.apron) t.push(paint(Box(.27, .4, .03), o.apron, { p: [0, .2, .175] }), paint(Box(.14, .1, .03), o.shirt2, { p: [0, .15, .19] }));
    if (o.skirt) t.push(paint(Cyl(.2, .37, .42, 14), [o.skirt, o.shirt], { p: [0, -.12, 0] }));
    if (o.scarf) t.push(paint(new THREE.TorusGeometry(.12, .05, 8, 14), o.scarf, { r: [Math.PI / 2, 0, 0], p: [0, .56, .01] }));
    if (o.pack) t.push(paint(Box(.3, .36, .17), ['#7a4a26', '#b57a45'], { p: [0, .34, -.24] }), paint(Caps(.075, .24), '#e8c48a', { r: [0, 0, Math.PI / 2], p: [0, .56, -.24] }));
    add(torso, t);
    const H = [paint(Ball(.25, 18, 14), o.skin, { p: [0, .21, 0], s: [1, .98, .95] }), paint(Ball(.05, 8, 6), o.skin, { p: [.245, .19, 0] }), paint(Ball(.05, 8, 6), o.skin, { p: [-.245, .19, 0] }), paint(Ball(.04, 8, 6), new THREE.Color(o.skin).multiplyScalar(.88), { p: [0, .17, .245] }), smile(.065, .013, '#8f3b2c', { p: [0, .125, .222] }), paint(Ball(.045, 8, 6), '#ff9a8a', { p: [.14, .135, .185], s: [1, .6, .4] }), paint(Ball(.045, 8, 6), '#ff9a8a', { p: [-.14, .135, .185], s: [1, .6, .4] })];
    const hr = o.hair, cap = (k = 1.08, y = .235, th = 1.55) => paint(new THREE.SphereGeometry(.254, 28, 16, 0, TAU, 0, th), [hr, new THREE.Color(hr).multiplyScalar(1.35)], { r: [-.28, 0, 0], p: [0, y, -.012], s: k });
    if (o.style === 'short') H.push(cap(), paint(Ball(.09, 8, 6), hr, { p: [.09, .44, .13], s: [1.3, .6, 1] }), paint(Ball(.09, 8, 6), hr, { p: [-.07, .45, .13], s: [1.3, .6, 1] }));
    if (o.style === 'spiky') { H.push(cap()); for (let i = 0; i < 9; i++) { const a = i * 2.4; H.push(paint(Cone(.07, .2, 5), hr, { r: [Math.cos(a) * .6, 0, -Math.sin(a) * .6], p: [Math.sin(a) * .13, .46, Math.cos(a) * .13 - .03] })); } }
    if (o.style === 'long') H.push(cap(1.12, .23, 1.7), paint(Caps(.17, .3, 10), hr, { p: [0, .02, -.16], s: [1.25, 1, .6] }), paint(Ball(.1, 8, 6), hr, { p: [.13, .41, .14], s: [1.3, .55, 1] }), paint(Ball(.1, 8, 6), hr, { p: [-.1, .42, .15], s: [1.3, .55, 1] }));
    if (o.style === 'bun') H.push(cap(1.1, .23, 1.65), paint(Ball(.12, 10, 8), hr, { p: [0, .5, -.12] }), paint(new THREE.TorusGeometry(.08, .025, 6, 12), '#ff7fb0', { r: [1.2, 0, 0], p: [0, .44, -.1] }));
    if (o.style === 'curly') for (let i = 0; i < 16; i++) { const a = i * 2.4, y = .2 + .28 * Math.sqrt(i / 16), r = .24 * Math.sqrt(1 - (i / 17) ** 3); H.push(paint(Ball(.095, 8, 6), hr, { p: [Math.sin(a) * r, .28 + (y - .2) * .8, Math.cos(a) * r * .9 - .05 - (Math.cos(a) > .5 && y < .33 ? .12 : 0)] })); }
    if (o.style === 'veil') H.push(paint(new THREE.SphereGeometry(.285, 18, 14, 0, TAU, 0, 2.0), [o.veil, o.veil2 || o.veil], { r: [-.52, 0, 0], p: [0, .205, -.02] }), paint(Cone(.25, .36, 14), [o.veil2 || o.veil, o.veil], { p: [0, -.02, -.06] }), paint(Ball(.1, 8, 6), hr, { p: [0, .405, .15], s: [1.5, .45, .8] }));
    if (o.beard) H.push(paint(Ball(.17, 12, 8), o.beard, { p: [0, .06, .12], s: [1.12, 1.15, .75] }), paint(Ball(.06, 8, 6), o.beard, { p: [.05, .145, .235], s: [1.4, .6, .7] }), paint(Ball(.06, 8, 6), o.beard, { p: [-.05, .145, .235], s: [1.4, .6, .7] }));
    if (o.hat === 'straw') H.push(paint(Cyl(.42, .43, .03, 20), ['#d9a941', '#f3d27a'], { p: [0, .36, -.03], r: [-.12, 0, 0] }), paint(Cyl(.19, .25, .17, 16), '#f3d27a', { p: [0, .45, -.04], r: [-.12, 0, 0] }), paint(Cyl(.252, .257, .05, 16), '#c94f3a', { p: [0, .39, -.035], r: [-.12, 0, 0] }));
    if (o.hat === 'beanie') H.push(paint(new THREE.SphereGeometry(.272, 16, 10, 0, TAU, 0, 1.45), o.hatc, { r: [-.22, 0, 0], p: [0, .24, -.01] }), paint(new THREE.TorusGeometry(.262, .035, 8, 18), '#fff4df', { r: [Math.PI / 2 - .22, 0, 0], p: [0, .265, -.015] }), paint(Ball(.075, 10, 8), '#fff4df', { p: [0, .53, -.07] }));
    if (o.hat === 'helmet') H.push(paint(new THREE.SphereGeometry(.285, 18, 10, 0, TAU, 0, 1.5), [o.hatc, '#fff3b0'], { r: [-.1, 0, 0], p: [0, .24, -.01] }), paint(Cyl(.31, .32, .03, 18), o.hatc, { r: [-.05, 0, 0], p: [0, .27, .03] }), paint(Box(.05, .04, .5), '#fff', { p: [0, .52, -.02] }));
    if (o.hat === 'cap') H.push(paint(new THREE.SphereGeometry(.27, 16, 10, 0, TAU, 0, 1.5), o.hatc, { r: [-.15, 0, 0], p: [0, .245, -.01] }), paint(Cyl(.17, .17, .025, 14), o.hatc, { p: [0, .3, .24], r: [.12, 0, 0], s: [1.1, 1, 1.1] }));
    if (o.glasses) for (const s of [-1, 1]) H.push(paint(new THREE.TorusGeometry(.073, .013, 6, 16), '#2b2b33', { p: [s * .095, .225, .245] }), paint(Box(.12, .015, .015), '#2b2b33', { p: [s * .19, .235, .2], r: [0, s * 1.15, 0] }));
    add(head, H);
    const eyes = joint(head, 0, .225, .205), browL = joint(head, .095, .315, .222), browR = joint(head, -.095, .315, .222); const E = [];
    for (const s of [-1, 1]) E.push(paint(Ball(.056, 10, 8), '#fff', { p: [s * .095, 0, 0], s: [1, 1.15, .55] }), paint(Ball(.036, 10, 8), '#2b1a10', { p: [s * .09, -.004, .024], s: [1, 1.15, .5] }), paint(Ball(.012, 6, 5), '#fff', { p: [s * .09 + .012, .018, .043] }));
    add(eyes, E); const bc = o.beard && o.beard !== o.hair ? o.beard : new THREE.Color(hr).multiplyScalar(.8); add(browL, [paint(Caps(.013, .065, 6), bc, { r: [0, 0, 1.45] })]); add(browR, [paint(Caps(.013, .065, 6), bc, { r: [0, 0, -1.45] })]);
    const arm = s => { const sh = joint(torso, s * .245 * wide, .48, 0), el = joint(sh, 0, -.25, 0), hand = joint(el, 0, -.25, 0); add(sh, [paint(Caps(.068, .2, 8), o.shirt, { p: [0, -.12, 0] })]); add(el, [paint(Caps(.056, .17, 8), o.sleeve ? o.shirt : o.skin, { p: [0, -.11, 0] }), paint(Ball(.073, 10, 8), o.gloves || o.skin, { p: [0, -.25, .01] })]); return { sh, el, hand }; };
    const leg = s => { const hp = joint(hips, s * .105 * wide, .02, 0), kn = joint(hp, 0, -.33, 0); add(hp, [paint(Caps(.09, .22, 8), o.pants, { p: [0, -.16, 0] })]); add(kn, [paint(Caps(.075, .2, 8), o.pants, { p: [0, -.13, 0] }), paint(Ball(.1, 10, 8), o.shoes, { p: [0, -.31, .045], s: [.95, .7, 1.45] })]); return { hp, kn }; };
    const L = arm(1), R = arm(-1), LL = leg(1), RL = leg(-1); root.scale.setScalar(o.h);
    return { kind: 'human', root, rig, hips, torso, head, eyes, browL, browR, L, R, LL, RL, o, ph: rnd(TAU), blink: rnd(3), held: null, scale: o.h, tall: 1.72 * o.h };
  }
  function hold(c, m) { if (c.held) c.R.hand.remove(c.held); c.held = m; if (m) { m.rotation.set(Math.PI / 2, 0, 0); m.position.set(0, -.02, .03); c.R.hand.add(m); } }

  /* pose tables: target joint angles. sx/sz = shoulder pitch/roll, e = elbow */
  const swingK = u => u < .42 ? -smooth(u / .42) : u < .56 ? lerp(-1, 1, ((u - .42) / .14) ** 1.6) : u < .72 ? 1 : lerp(1, 0, smooth((u - .72) / .28));
  /** st: {speed, run, crouch, act, u (0..1 inside an action), look, mood, aim, air} */
  function animHuman(c, dt, st) {
    const sp = st.speed || 0, mv = clamp(sp / 1.2), run = clamp((sp - 3.6) / 3); c.ph += dt * (sp > .1 ? 3.6 + sp * 1.55 : 0); const s = Math.sin(c.ph), co = Math.cos(c.ph), T = G.t + c.blink * 7; const A = mv * lerp(.55, 1, run), cr = c.cr = damp(c.cr || 0, st.crouch ? 1 : 0, 10, dt);
    const p = { ty: 0, tx: .05 * mv + .22 * run + cr * .55, tz: 0, hx: -cr * .4 - .1 * run, hy: 0, hz: 0, Lx: -s * A * .8, Lz: .1 + .06 * run, Le: -.18 - run * 1.2 - mv * .15, Rx: s * A * .8, Rz: -.1 - .06 * run, Re: -.18 - run * 1.2 - mv * .15, l1: s * A * .85, k1: Math.max(0, -co) * A * 1.25 + .05, l2: -s * A * .85, k2: Math.max(0, co) * A * 1.25 + .05, y: Math.abs(co) * .05 * A + Math.sin(T * 2) * .006, x: 0, z: 0, yaw: 0, roll: 0 };
    if (c.held && !st.act) { p.Rx = lerp(p.Rx, -.35, .6); p.Re = -.75; }
    if (cr > .01) { p.l1 = lerp(p.l1, p.l1 * .5 - .95, cr); p.l2 = lerp(p.l2, p.l2 * .5 - .75, cr); p.k1 += 1.5 * cr; p.k2 += 1.35 * cr; p.y -= .27 * cr; }
    if (st.air) { p.l1 = -.7; p.k1 = 1.1; p.l2 = .25; p.k2 = .7; p.Lz = .9; p.Rz = -.8; }
    const u = st.u || 0;
    switch (st.act) {
      case 'chop': { const k = swingK(u); p.ty = lerp(-.95, .75, (k + 1) / 2) * (Math.abs(k) > .01 ? 1 : 0) + 0; p.Rx = lerp(-1.75, -1.35, (k + 1) / 2); p.Rz = lerp(-1.05, .55, (k + 1) / 2); p.Re = lerp(-1.25, -.12, (k + 1) / 2); p.Lx = lerp(-1.5, -1.3, (k + 1) / 2); p.Lz = lerp(-.7, .15, (k + 1) / 2); p.Le = -.75; p.tx = .16; if (mv < .2) { p.l1 = -.3; p.l2 = .35; p.k1 = .35; p.k2 = .2; p.y = -.05; } break; }
      case 'hammer': { const k = Math.sin(T * 11); p.Rx = -1.5 - k * .7; p.Re = -.7 + k * .3; p.Lx = -1; p.Le = -.5; p.tx = .3; break; }
      case 'claw': { const k = swingK(u); p.ty = lerp(-.8, .8, (k + 1) / 2); p.Rx = -1.9; p.Rz = lerp(-1.1, .6, (k + 1) / 2); p.Re = -.35; break; }
      case 'aim': p.Rx = -1.5 - (st.pitch || 0); p.Re = -.05; p.Rz = .1; p.Lx = -1.25 - (st.pitch || 0); p.Lz = -.35; p.Le = -.55; break;
      case 'wave': p.Lx = -2.7; p.Lz = .5 + Math.sin(T * 9) * .3; p.Le = -.4; break;
      case 'talk': p.Lx = -.7 + Math.sin(T * 3.1) * .25; p.Le = -1.1 + Math.sin(T * 4.3) * .3; p.Rx = -.5 + Math.sin(T * 2.7) * .2; p.hx = Math.sin(T * 5) * .05; break;
      case 'dance': p.y = Math.abs(Math.sin(T * 6)) * .14; p.ty = Math.sin(T * 3) * .6; p.Lx = -2.4 + Math.sin(T * 6) * .5; p.Rx = -2.4 - Math.sin(T * 6) * .5; p.Le = p.Re = -.7; p.l1 = -.3 + Math.sin(T * 6) * .4; p.l2 = -.3 - Math.sin(T * 6) * .4; p.k1 = p.k2 = .5; p.roll = Math.sin(T * 6) * .12; p.hz = Math.sin(T * 6) * .2; break;
      case 'spin': p.yaw = T * 9; p.Lz = 1.5; p.Rz = -1.5; p.Lx = p.Rx = 0; break;
      case 'jump': p.y = Math.abs(Math.sin(T * 6)) * .45; p.Lx = p.Rx = -2.7; p.Lz = .3; p.Rz = -.3; break;
      case 'sit': p.y = -.42; p.l1 = p.l2 = -1.5; p.k1 = p.k2 = 1.35; p.Lx = p.Rx = -.65; p.Le = p.Re = -.7; break;
      case 'sleep': p.y = -.5; p.roll = 1.45; p.z = 0; p.Lx = -.5; p.Rx = -.5; p.hz = .2; break;
      case 'scared': p.Lx = p.Rx = -2.5; p.Lz = -.35; p.Rz = .35; p.Le = p.Re = -1.35; p.x = Math.sin(T * 40) * .012; p.tx += .15; break;
      case 'panic': p.Lx = -2.8 + Math.sin(T * 19) * .35; p.Rx = -2.8 - Math.sin(T * 19) * .35; p.Le = p.Re = -.3; break;
      case 'point': p.Rx = -1.55; p.Re = 0; p.Rz = -.05; break;
      case 'think': p.Rx = -1.15; p.Re = -2.1; p.Rz = .3; p.Lx = -.75; p.Le = -1.5; p.Lz = -.5; p.hz = .13; p.hx = -.12; break;
      case 'held': p.Lx = p.Rx = -2.5; p.Le = p.Re = -.3; p.l1 = Math.sin(T * 14) * .7; p.l2 = -p.l1; p.k1 = p.k2 = .5; p.roll = Math.sin(T * 5) * .15; break;
      case 'climb': { const q = Math.sin(u); p.Lx = -2.35 - q * .45; p.Rx = -2.35 + q * .45; p.Le = p.Re = -.55; p.l1 = -.75 + q * .5; p.l2 = -.75 - q * .5; p.k1 = p.k2 = 1.1; p.tx = .05; p.hx = -.3; break; }
      case 'glide': p.Lx = p.Rx = -2.75; p.Lz = .45; p.Rz = -.45; p.Le = p.Re = -.1; p.tx = .35; p.l1 = .35 + Math.sin(T * 2) * .15; p.l2 = .5 - Math.sin(T * 2) * .15; p.k1 = p.k2 = .5; break;
      case 'pain': p.tx = .75 + Math.sin(T * 23) * .05; p.Lx = p.Rx = -1.2; p.Lz = -.5; p.Rz = .5; p.Le = p.Re = -1.5; p.hx = .35; p.l1 = -.6; p.k1 = 1; p.l2 = -.2; p.k2 = .7; p.y = -.12; p.x = Math.sin(T * 38) * .02; break;
      case 'cheer': p.Lx = p.Rx = -2.8; p.Le = p.Re = -.2; p.y = Math.abs(Math.sin(T * 7)) * .2; break;
    }
    if (st.hunch) { const h = st.hunch; p.tx += .42 * h; p.hx -= .34 * h; p.Lz += .22 * h; p.Rz -= .22 * h; p.Lx -= .22 * h; p.Rx -= .1 * h; p.l1 -= .2 * h; p.l2 -= .2 * h; p.k1 += .35 * h; p.k2 += .35 * h; p.y -= .06 * h; p.hz += Math.sin(T * 1.7) * .1 * h; }
    if (st.lookY !== undefined) p.hy = clamp(st.lookY, -.9, .9); if (st.lookX !== undefined) p.hx += clamp(st.lookX, -.5, .6);
    const k = st.act === 'chop' || st.act === 'claw' ? 38 : 15, d = (o, a, v) => o[a] = damp(o[a], v, k, dt);
    d(c.torso.rotation, 'y', p.ty); d(c.torso.rotation, 'x', p.tx); d(c.head.rotation, 'x', p.hx - p.tx * .4); d(c.head.rotation, 'y', p.hy - p.ty * .7); d(c.head.rotation, 'z', p.hz);
    d(c.L.sh.rotation, 'x', p.Lx); d(c.L.sh.rotation, 'z', p.Lz); d(c.L.el.rotation, 'x', p.Le); d(c.R.sh.rotation, 'x', p.Rx); d(c.R.sh.rotation, 'z', p.Rz); d(c.R.el.rotation, 'x', p.Re);
    d(c.LL.hp.rotation, 'x', p.l1); d(c.LL.kn.rotation, 'x', p.k1); d(c.RL.hp.rotation, 'x', p.l2); d(c.RL.kn.rotation, 'x', p.k2); d(c.hips.position, 'y', .7 + p.y); c.rig.position.x = p.x; c.rig.rotation.y = p.yaw; d(c.rig.rotation, 'z', p.roll);
    const m = st.mood, br = m === 'angry' ? .45 : m === 'sad' || m === 'scared' || st.act === 'scared' || st.act === 'panic' ? -.4 : 0, by = m === 'happy' || m === 'scared' || st.act === 'panic' ? .345 : .315; d(c.browL.rotation, 'z', br); d(c.browR.rotation, 'z', -br); d(c.browL.position, 'y', by); d(c.browR.position, 'y', by);
    if ((c.blink -= dt) < 0) c.blink = rnd(1.5, 4.5); c.eyes.scale.y = c.blink < .12 || st.act === 'sleep' ? .12 : st.act === 'panic' || st.act === 'held' ? 1.25 : 1;
  }

  /* ----- cuddly cartoon monster; the giant and every little helper share it ----- */
  function monster(o, scary = G.scary) {
    o = { body: '#7a55d6', dark: '#4b2f9c', belly: '#d9c8ff', horn: '#ffcf4a', h: 1, eyes: 2, spots: '#9d7bf0', nose: '#ff8fb0', det: 1, ...o }; if (scary) return Beast.make(o);
    const root = new THREE.Group(), rig = joint(root, 0, 0, 0), hips = joint(rig, 0, .26, 0), torso = joint(hips, 0, 0, 0), head = joint(torso, 0, .42, .02), W = o.det;
    const fur = (list, cx, cy, cz, rx, ry, rz, n, sz, y0 = -1, skip = () => false) => { for (let i = 0; i < n; i++) { const v = 1 - 2 * (i + .5) / n, a = i * 2.39996, r = Math.sqrt(1 - v * v), x = Math.cos(a) * r, z = Math.sin(a) * r; if (v < y0 || skip(x, v, z)) continue; _q.setFromUnitVectors(UP, _v.set(x, v * .5 - .55, z).normalize()); _e.setFromQuaternion(_q); list.push(paint(Cone(sz, sz * 2.6, 4), [o.body, o.dark], { r: [_e.x, _e.y, _e.z], p: [cx + x * rx * .97, cy + v * ry * .97, cz + z * rz * .97] })); } };
    const B = [paint(Ball(.27, 22, 16), [o.dark, o.body], { p: [0, .16, 0], s: [1.05, 1.02, .95] }), paint(Ball(.2, 18, 12), [o.belly, '#ffffff'], { p: [0, .135, .095], s: [1, 1.08, .95] })];
    fur(B, 0, .16, 0, .283, .275, .256, 90 * W, .026, -.8, (x, y, z) => z > .45 && Math.abs(x) < .75); B.push(paint(Caps(.035, .12, 8), [o.body, o.dark], { r: [-1.9, 0, 0], p: [0, .02, -.3] }), paint(Ball(.055, 10, 8), o.horn, { p: [0, .07, -.38] })); add(torso, B);
    const H = [paint(Ball(.21, 22, 16), o.body, { p: [0, .1, 0], s: [1.12, .95, .98] }), paint(Ball(.12, 14, 10), o.belly, { p: [0, .035, .12], s: [1.35, .72, .85] }), paint(Ball(.036, 10, 8), o.nose, { p: [0, .085, .222], s: [1.3, .9, .8] })];
    fur(H, 0, .1, 0, .24, .205, .21, 64 * W, .021, -.5, (x, y, z) => z > .25 && y < .75);
    for (const s of [-1, 1]) { H.push(paint(Cone(.045, .17, 10), ['#fff3c4', o.horn], { r: [0, 0, -s * .55], p: [s * .16, .315, 0] }), paint(Ball(.06, 10, 8), o.body, { p: [s * .235, .17, 0], s: [.7, 1.1, .5] }), paint(Ball(.036, 8, 6), o.nose, { p: [s * .245, .17, .018], s: [.7, 1.1, .5] }), paint(Ball(.026, 8, 6), '#ff9ab8', { p: [s * .165, .055, .155], s: [1.2, .7, .5] })); }
    for (const [a, e, r] of [[2.6, .5, .04], [3.6, .75, .05], [3.1, .1, .045], [2.2, .2, .03], [4, .15, .032]]) H.push(paint(Ball(r, 14, 10), o.spots, { p: [Math.sin(a) * .238 * Math.cos(e), .1 + Math.sin(e) * .203, Math.cos(a) * .209 * Math.cos(e)], s: [1, 1, .8], r: [0, a, 0] })); add(head, H);
    // eyes, lids, mouth
    const eyes = [], E = o.eyes === 1 ? [[0, .175, .165, .088]] : o.eyes === 3 ? [[-.1, .165, .17, .055], [.1, .165, .17, .055], [0, .25, .13, .05]] : [[-.078, .17, .165, .07], [.078, .17, .165, .078]];
    for (const [x, y, z, r] of E) { const e = joint(head, x, y, z), pu = joint(e, 0, 0, 0), lid = joint(e, 0, 0, 0); add(e, [paint(Ball(r, 16, 12), '#fff', { s: [1, 1, .72] })]); add(pu, [paint(Ball(r * .55, 12, 10), o.iris || '#2aa876', { p: [0, 0, r * .42], s: [1, 1, .55] }), paint(Ball(r * .36, 12, 10), '#1c1326', { p: [0, 0, r * .54], s: [1, 1, .55] }), paint(Ball(r * .13, 8, 6), '#fff', { p: [r * .16, r * .18, r * .72] })]); add(lid, [paint(new THREE.SphereGeometry(r * 1.1, 18, 10, 0, TAU, 0, 1.5), o.body, { s: [1, 1, .84] })]); lid.rotation.x = -1.15; eyes.push({ e, pu, lid }); }
    const mouth = joint(head, 0, .015, .205); add(mouth, [paint(Ball(.075, 16, 10), '#6b1f3a', { s: [1.25, .55, .5] }), paint(Ball(.045, 10, 8), '#ff7a93', { p: [0, -.02, .018], s: [1.1, .45, .5] })]); const teeth = joint(head, 0, .03, .235); add(teeth, [-1, 1].map(s => paint(Box(.03, .034, .016), '#fffbe8', { p: [s * .034, 0, 0] })));
    const arm = s => { const sh = joint(torso, s * .245, .3, 0), el = joint(sh, 0, -.17, 0), hand = joint(el, 0, -.17, 0), A = [paint(Caps(.062, .13, 10), o.body, { p: [0, -.08, 0] })]; fur(A, 0, -.08, 0, .066, .13, .066, 22 * W, .017); add(sh, A); const F = [paint(Caps(.055, .12, 10), [o.dark, o.body], { p: [0, -.08, 0] }), paint(Ball(.085, 14, 10), o.body, { p: [0, -.185, .01] })]; fur(F, 0, -.08, 0, .06, .11, .06, 18 * W, .016); for (const q of [-1, 0, 1]) F.push(paint(Caps(.027, .045, 8), o.body, { p: [q * .05, -.26, .02], r: [-.15, 0, q * .18] }), paint(Cone(.017, .055, 6), '#fff3d0', { p: [q * .06, -.315, .028], r: [Math.PI - .2, 0, 0] })); F.push(paint(Caps(.025, .035, 8), o.body, { p: [-s * .08, -.18, .04], r: [0, 0, -s * .9] })); add(el, F); return { sh, el, hand }; };
    const leg = s => { const hp = joint(hips, s * .135, 0, 0), kn = joint(hp, 0, -.11, 0); add(hp, [paint(Caps(.085, .06, 10), o.dark, { p: [0, -.05, 0] })]); const K = [paint(Ball(.1, 14, 10), [o.dark, o.body], { p: [0, -.1, .04], s: [1, .62, 1.35] })]; for (const q of [-1, 0, 1]) K.push(paint(Ball(.027, 8, 6), '#fff3d0', { p: [q * .055, -.12, .165] })); add(kn, K); return { hp, kn }; };
    const L = arm(1), R = arm(-1), LL = leg(1), RL = leg(-1); root.scale.setScalar(o.h); // unit model is about 1 tall
    return { kind: 'monster', root, rig, hips, torso, head, eyes, mouth, teeth, L, R, LL, RL, o, ph: 0, blink: 2, held: null, scale: o.h, tall: o.h * 1.06, lx: 0, ly: 0 };
  }
  function animMonster(c, dt, st) {
    const sp = (st.speed || 0) / Math.sqrt(c.scale), mv = clamp(sp * 1.1), T = G.t + c.blink; const rate = c.scale > 4 ? (st.speed || 0) * .92 : (st.speed || 0) * 2.1; const old = c.ph; c.ph += dt * rate; c.stepped = Math.floor(old / Math.PI) !== Math.floor(c.ph / Math.PI) && mv > .1; const s = Math.sin(c.ph), co = Math.cos(c.ph), u = st.u || 0;
    const p = { ty: s * .14 * mv, tx: .1 * mv, hx: 0, hy: 0, hz: -s * .05 * mv, Lx: -s * .75 * mv, Lz: .32, Le: -.35, Rx: s * .75 * mv, Rz: -.32, Re: -.35, l1: s * .75 * mv, l2: -s * .75 * mv, k1: Math.max(0, -co) * .6 * mv, k2: Math.max(0, co) * .6 * mv, y: Math.abs(co) * .035 * mv + Math.sin(T * 1.7) * .006, roll: s * .07 * mv, mo: .55 + .1 * Math.sin(T * 2), lid: -1.15, x: 0, yaw: 0 };
    switch (st.act) {
      case 'caged': p.Lx = p.Rx = -1.5 + Math.sin(T * 1.3) * .08; p.Lz = .25; p.Rz = -.25; p.Le = p.Re = -.35; p.hz = Math.sin(T * .9) * .12; p.mo = .28; p.lid = -.55; p.hx = .12; break;
      case 'shake': p.Lx = p.Rx = -1.5; p.Le = p.Re = -.35 + Math.sin(T * 26) * .3; p.x = Math.sin(T * 24) * .02; p.lid = -.7; p.mo = .9; p.tx = Math.sin(T * 26) * .12; break;
      case 'roar': p.Lx = p.Rx = -2.35; p.Lz = .75; p.Rz = -.75; p.Le = p.Re = -.55; p.mo = 2.3 + Math.sin(T * 30) * .16; p.hx = -.3; p.tx = -.18; p.lid = -1.3; p.x = Math.sin(T * 40) * .008; break;
      case 'stare': p.Rx = -2.5; p.Re = -.3; p.Rz = -.35 + Math.sin(T * 7) * .35 * u; p.hz = u * .45; p.mo = .4 + u * .8; break; // he waves, caught in the act
      case 'peek': p.y = -.12; p.l1 = p.l2 = -1.2; p.k1 = p.k2 = 1.1; p.Lx = p.Rx = -.9; p.Le = p.Re = -.5; p.hz = u * .4; p.hx = -.15; p.mo = .35; p.lid = -1.3; break;
      case 'creep': p.Lx = -1.2 + s * .3; p.Rx = -1.2 - s * .3; p.Le = p.Re = -1.1; p.tx = .3; p.y -= .03; p.mo = .3; p.hz = Math.sin(T * 3) * .1; break;
      case 'chase': p.Lx = -1.45 + s * .22; p.Rx = -1.45 - s * .22; p.Lz = .1; p.Rz = -.1; p.Le = p.Re = -.3; p.mo = 1.3; p.tx = .22; p.lid = -.95; break;
      case 'look': p.hy = Math.sin(T * 1.4) * .8; p.ty = Math.sin(T * 1.4) * .3; p.Rx = -2.3; p.Re = -1.35; p.Rz = .25; p.mo = .4; break;
      case 'grab': p.tx = .75 * (1 - u); p.Rx = lerp(-1.1, -2.3, smooth(u)); p.Re = lerp(-.1, -.5, u); p.Rz = 0; p.hx = lerp(.35, -.12, u); p.mo = 1.2; break;
      case 'bite': { const q = u < .45 ? 0 : u < .62 ? (u - .45) / .17 : u < .8 ? 1 : 1 - (u - .8) / .2; p.tx = q * .35; p.hx = lerp(-.25, .3, q); p.Rx = -2.1; p.Re = -.75 - q * .3; p.Rz = .1; p.mo = u < .56 ? lerp(1, 2.6, clamp(u / .4)) : .35; p.lid = -1.2; break; }
      case 'slip': p.y = -.14; p.tx = -1; p.l1 = -1.5; p.l2 = -1.3; p.Lx = p.Rx = -.6; p.Lz = 1.3; p.Rz = -1.3; p.mo = 2; p.lid = -1.3; break;
      case 'dizzy': p.hz = Math.sin(T * 5) * .35; p.hx = Math.cos(T * 5) * .2; p.roll = Math.sin(T * 2.5) * .12; p.y = -.09; p.l1 = -.9; p.l2 = -.9; p.k1 = p.k2 = .5; p.lid = -.45; p.mo = .8; p.Lx = p.Rx = -.2; p.Lz = .7; p.Rz = -.7; break;
      case 'claw': { const k = swingK(u); p.ty = lerp(-1, 1, (k + 1) / 2); p.Lx = -2 + k * .7; p.Lz = lerp(1.2, -.6, (k + 1) / 2); p.Le = -.2; p.Rx = -1.3; p.mo = 1.6; break; }
      case 'aim': p.Rx = -1.5 - (st.pitch || 0); p.Re = -.05; p.Rz = .05; p.Lx = -1.2; p.Le = -.7; p.Lz = -.35; break;
      case 'dance': case 'cheer': p.y = Math.abs(Math.sin(T * 6)) * .1; p.Lx = p.Rx = -2.6; p.Le = -.4 + Math.sin(T * 6) * .3; p.Re = -.4 - Math.sin(T * 6) * .3; p.hz = Math.sin(T * 6) * .25; p.roll = Math.sin(T * 6) * .12; p.mo = 1.5; break;
      case 'sleep': p.y = -.13; p.l1 = p.l2 = -1.3; p.hx = .45; p.lid = .3; p.mo = .3 + .2 * Math.sin(T); p.Lx = p.Rx = -.4; break;
      case 'talk': p.mo = .7 + Math.abs(Math.sin(T * 9)) * .7; p.Lx = -.9 + Math.sin(T * 3) * .3; p.Le = -.9; break;
    }
    if (st.air) { p.Lz = 1.1; p.Rz = -1.1; p.l1 = -.5; p.l2 = .3; } if (st.lookY !== undefined) p.hy = clamp(st.lookY, -1, 1); if (st.lookX !== undefined) p.hx += clamp(st.lookX, -.4, .75);
    const k = st.act === 'claw' ? 34 : st.act === 'shake' ? 40 : 11, d = (o, a, v) => o[a] = damp(o[a], v, k, dt);
    d(c.torso.rotation, 'y', p.ty); d(c.torso.rotation, 'x', p.tx); d(c.head.rotation, 'x', p.hx); d(c.head.rotation, 'y', p.hy); d(c.head.rotation, 'z', p.hz); d(c.L.sh.rotation, 'x', p.Lx); d(c.L.sh.rotation, 'z', p.Lz); d(c.L.el.rotation, 'x', p.Le); d(c.R.sh.rotation, 'x', p.Rx); d(c.R.sh.rotation, 'z', p.Rz); d(c.R.el.rotation, 'x', p.Re);
    d(c.LL.hp.rotation, 'x', p.l1); d(c.LL.kn.rotation, 'x', p.k1); d(c.RL.hp.rotation, 'x', p.l2); d(c.RL.kn.rotation, 'x', p.k2); d(c.hips.position, 'y', .26 + p.y); d(c.rig.rotation, 'z', p.roll); c.rig.position.x = p.x; d(c.mouth.scale, 'y', p.mo);
    if ((c.blink -= dt) < 0) c.blink = rnd(1.2, 4); const bl = c.blink < .13 ? .35 : p.lid; c.lx = damp(c.lx, st.eyeX || 0, 8, dt); c.ly = damp(c.ly, st.eyeY || 0, 8, dt); for (const e of c.eyes) { e.lid.rotation.x = damp(e.lid.rotation.x, bl, 26, dt); e.pu.rotation.set(c.ly * .5, c.lx * .6, 0); }
  }
  const anim = (c, dt, st) => c.kind === 'human' ? animHuman(c, dt, st) : c.kind === 'beast' ? Beast.anim(c, dt, st) : animMonster(c, dt, st);
  const free = c => { scene.remove(c.root); if (c.kind === 'beast') { c.mat.dispose(); return; } c.root.traverse(m => m.geometry?.dispose()); };
  const GIANT = { h: 9.2, det: 1.5 };
  const CUTE = [{ body: '#ff8a3d', dark: '#d65a1c', belly: '#ffe3bd', horn: '#7ee0c0', spots: '#ffb27a', eyes: 2 }, { body: '#3fbfae', dark: '#1f8a80', belly: '#d8fff2', horn: '#ffcf4a', spots: '#7ae6d2', eyes: 1 }, { body: '#f06aa8', dark: '#bf3d7c', belly: '#ffe0ef', horn: '#ffffff', spots: '#ff9fc9', eyes: 3 }, { body: '#5aa7f0', dark: '#2f72bd', belly: '#e0f1ff', horn: '#ff9a4a', spots: '#8ac6ff', eyes: 2 }, { body: '#a6d13c', dark: '#6f9a1e', belly: '#f6ffd0', horn: '#ff7fb0', spots: '#c7ea6a', eyes: 1 }];
  return { human, monster, anim, hold, free, swingK, GIANT, CUTE };
})();
