'use strict';
/* ---------- the frightening look: a gaunt forest beast with a horned skull and burning eyes.
   Same joints as Chars.monster, so every animation works on both. No blood, no wounds. ---------- */
const Dread = (() => {
  const UP = new THREE.Vector3(0, 1, 0), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
  const mix = (a, b, k) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString();
  /** a tapering piece from point a to point b */
  function seg(a, b, r0, r1, col, n = 7) { _a.set(...a); _b.set(...b).sub(_a); const l = _b.length(); _q.setFromUnitVectors(UP, _b.normalize()); _e.setFromQuaternion(_q); return paint(Cyl(r1, r0, l, n), col, { r: [_e.x, _e.y, _e.z], p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2] }); }
  function chain(pts, r0, r1, col, n) { const out = []; for (let i = 1; i < pts.length; i++) { const f = (i - 1) / (pts.length - 1), g = i / (pts.length - 1); out.push(seg(pts[i - 1], pts[i], lerp(r0, r1, f), lerp(r0, r1, g), col, n)); } return out; }
  let glowTex = null;
  function halo(col, s) { if (!glowTex) { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#ffffffff'); g.addColorStop(.25, '#ffffff88'); g.addColorStop(1, '#ffffff00'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); glowTex = new THREE.CanvasTexture(c); } const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: col, transparent: true, opacity: .6, blending: THREE.AdditiveBlending, depthWrite: false })); m.scale.setScalar(s); return m; }

  function make(o, joint, add) {
    const hide = [mix(o.dark, '#08070c', .9), mix(o.body, '#16131c', .86)], tip = [mix(o.body, '#110f16', .92), mix(o.body, '#4a4552', .8)], bone = ['#a89c84', '#ddd3bb'], old = ['#6f6555', '#b8ad95'], pit = '#07050a', glow = o.glow || '#ff3b1f', W = o.det;
    const root = new THREE.Group(), rig = joint(root, 0, 0, 0), hips = joint(rig, 0, .33, 0), torso = joint(hips, 0, 0, 0), head = joint(torso, 0, .41, .09);
    /** ragged spikes of fur over an ellipsoid */
    const mane = (list, [cx, cy, cz], [rx, ry, rz], n, r, len, drop = .7, skip = () => false) => { n = Math.round(n); for (let i = 0; i < n; i++) { const v = 1 - 2 * (i + .5) / n, a = i * 2.39996, q = Math.sqrt(1 - v * v), x = Math.cos(a) * q, z = Math.sin(a) * q; if (skip(x, v, z)) continue; const l = len * (.7 + .6 * hash(i, n, 5)); _b.set(x, v * .5 - drop, z - .25).normalize(); const p = [cx + x * rx * .94, cy + v * ry * .94, cz + z * rz * .94]; list.push(seg(p, [p[0] + _b.x * l, p[1] + _b.y * l, p[2] + _b.z * l], r, .001, tip, 4)); } };

    // body: narrow waist, heavy shoulders, bare ribs, thorns down the back
    const B = [paint(Ball(.13, 16, 12), hide, { p: [0, .02, 0], s: [1.1, .85, .85] }), paint(Ball(.115, 16, 12), hide, { p: [0, .14, 0], s: [1, 1.35, .85] }), paint(Ball(.2, 20, 14), hide, { p: [0, .3, 0], s: [1.18, .92, .92], r: [.25, 0, 0] })];
    for (let i = 0; i < 4; i++) { const y = .33 - i * .052, w = .182 - i * .017; for (const s of [-1, 1]) B.push(...chain([[s * .014, y - .014, .212 - i * .016], [s * w * .66, y + .002, .184 - i * .016], [s * w * 1.12, y + .022, .098 - i * .01], [s * w * 1.24, y + .035, -.02]], .0145, .009, old, 6)); } B.push(...chain([[0, .385, .17], [0, .3, .214], [0, .2, .19], [0, .13, .13]], .017, .009, old, 6));
    mane(B, [0, .34, -.02], [.25, .14, .2], 120 * W, .024, .15, .75, (x, y, z) => z > .45 || y < -.55); mane(B, [0, .02, 0], [.15, .1, .115], 46 * W, .019, .1, 1);
    for (let i = 0; i < 6; i++) { const y = .44 - i * .078, z = -.17 + Math.abs(i - 1) * .022; B.push(seg([0, y, z], [0, y + .055, z - .13 + i * .013], .026, .001, old, 5)); }
    B.push(...chain([[0, .02, -.08], [0, -.05, -.24], [0, -.06, -.4], [0, .03, -.55]], .04, .01, hide)); for (let i = 0; i < 4; i++) B.push(seg([0, -.01 - i * .015, -.2 - i * .09], [0, .055 - i * .01, -.26 - i * .09], .014, .001, old, 4)); add(torso, B);

    // head: a long bare skull
    const H = [paint(Ball(.125, 20, 14), bone, { p: [0, .145, -.01], s: [1.02, .92, 1.1] }), paint(Ball(.085, 18, 12), bone, { p: [0, .085, .14], s: [.88, .72, 1.75] }), paint(Ball(.05, 12, 10), bone, { p: [0, .062, .27], s: [.95, .72, .8] })];
    for (const s of [-1, 1]) {
      H.push(paint(Ball(.042, 12, 8), bone, { p: [s * .1, .08, .075], s: [.75, .6, 1.7], r: [0, s * -.22, 0] }), paint(Ball(.014, 8, 6), pit, { p: [s * .019, .085, .303], s: [.9, 1.5, .8], r: [0, 0, s * .5] }));
      H.push(...chain([[s * .018, .158, .142], [s * .068, .19, .125], [s * .122, .222, .07], [s * .138, .226, .02]], .017, .007, bone, 10), paint(Ball(.018, 10, 8), bone, { p: [s * .018, .158, .142] })); // the angry brow
      // antlers sweep out, up and back
      const c = [[s * .07, .24, -.03], [s * .17, .335, -.06], [s * .29, .39, -.085], [s * .35, .5, -.06], [s * .325, .62, -.02]]; H.push(...chain(c, .03, .006, old, 7)); for (const [f, t, r] of [[c[1], [s * .15, .47, .03], .015], [c[2], [s * .43, .4, .01], .014], [c[2], [s * .245, .53, -.03], .014], [c[3], [s * .43, .57, -.03], .01]]) H.push(seg(f, t, r, .002, old, 6));
      for (let i = 0; i < 6; i++) { const z = .285 - i * .033, l = i === 1 ? .075 : .034 + .012 * (i % 2); H.push(seg([s * (.03 + i * .0085), .045, z], [s * (.031 + i * .0085), .045 - l, z + .006], .0105, .001, '#efe6cc', 5)); }
      H.push(seg([s * .05, .235, .045], [s * .068, .185, .085], .003, .002, pit, 4), seg([s * .068, .185, .085], [s * .045, .16, .112], .002, .003, pit, 4));
    }
    H.push(paint(Ball(.06, 12, 8), '#1d0508', { p: [0, .03, .11], s: [.95, .5, 1.9] })); mane(H, [0, .1, -.06], [.12, .13, .1], 80 * W, .021, .15, .55, (x, y, z) => z > .1); add(head, H);

    // eyes burn deep in black sockets
    const E = o.eyes === 1 ? [[0, .165, .108, .05]] : o.eyes === 3 ? [[-.068, .142, .098, .036], [.068, .142, .098, .036], [0, .205, .088, .026]] : [[-.068, .142, .098, .038], [.068, .142, .098, .038]], eyes = [], halos = [];
    add(head, E.map(([x, y, z, r]) => paint(Ball(r * 1.15, 14, 10), pit, { p: [x, y, z], s: [1.05, .95, .62] })));
    for (const [x, y, z, r] of E) { const e = joint(head, x, y, z), pu = joint(e, 0, 0, 0), lid = joint(e, 0, 0, 0); add(pu, [paint(Ball(r * .5, 12, 10), [glow, '#ffd27a'], { p: [0, 0, r * .52], s: [1.15, .85, .6] })], glowMat).castShadow = false; add(pu, [paint(Ball(r * .2, 8, 8), '#160203', { p: [0, 0, r * .8], s: [.42, 1.7, .4] })]); const h = halo(glow, r * 5.2); h.position.set(0, 0, r * 1.3); pu.add(h); halos.push(h); add(lid, [paint(new THREE.SphereGeometry(r * 1.02, 14, 8, 0, TAU, 0, 1.4), old, { s: [1, 1, .84] })]); lid.rotation.x = -1.5; eyes.push({ e, pu, lid }); }

    // the lower jaw swings on its own hinge, driven by the same number that opens the cartoon mouth
    const mouth = joint(head, 0, .015, .2), jaw = joint(head, 0, .045, .02), J = [paint(Ball(.066, 16, 10), bone, { p: [0, -.036, .12], s: [.92, .36, 2] })]; for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const z = .232 - i * .034, l = i === 0 ? .062 : .03 + .01 * (i % 2); J.push(seg([s * (.022 + i * .009), -.026, z], [s * (.023 + i * .009), -.026 + l, z + .004], .0095, .001, '#efe6cc', 5)); } add(jaw, J); const teeth = joint(head, 0, 0, 0);

    // thin arms that nearly reach the ground, each finger a hooked claw
    const arm = s => {
      const sh = joint(torso, s * .225, .33, 0), el = joint(sh, 0, -.2, 0), hand = joint(el, 0, -.2, 0), A = [paint(Ball(.07, 12, 10), hide, {}), seg([0, 0, 0], [0, -.2, 0], .052, .036, hide, 9), seg([0, -.19, -.01], [0, -.17, -.12], .02, .001, old, 5)]; mane(A, [0, -.05, 0], [.07, .11, .07], 34 * W, .018, .1, .9); add(sh, A);
      const F = [paint(Ball(.038, 10, 8), hide, {}), seg([0, 0, 0], [0, -.19, 0], .036, .028, hide, 9), paint(Ball(.045, 12, 9), hide, { p: [0, -.205, .008], s: [1.15, .9, .7] })]; mane(F, [0, -.07, 0], [.034, .09, .034], 18 * W, .013, .07, 1); for (const q of [-1.5, -.5, .5, 1.5]) F.push(...chain([[q * .023, -.225, .012], [q * .034, -.285, .035], [q * .036, -.34, .03]], .0135, .01, hide, 6), ...chain([[q * .036, -.335, .031], [q * .037, -.39, .018], [q * .034, -.43, -.018]], .0125, .001, old, 6)); F.push(...chain([[-s * .045, -.2, .02], [-s * .085, -.245, .045], [-s * .075, -.31, .05]], .013, .001, old, 6)); add(el, F); return { sh, el, hand };
    };
    const leg = s => { const hp = joint(hips, s * .1, 0, 0), kn = joint(hp, 0, -.15, .02), T = [paint(Ball(.07, 12, 10), hide, { p: [0, -.02, 0], s: [.95, 1.2, 1] }), seg([0, -.02, 0], [0, -.15, .02], .06, .038, hide, 9)]; mane(T, [0, -.04, 0], [.062, .08, .062], 24 * W, .016, .08, 1); add(hp, T); const K = [seg([0, 0, 0], [0, -.09, -.045], .036, .024, hide, 8), seg([0, -.085, -.045], [0, -.155, .0], .026, .03, hide, 8), paint(Ball(.045, 12, 8), hide, { p: [0, -.158, .03], s: [1.1, .5, 1.5] })]; for (const q of [-1, 0, 1]) K.push(...chain([[q * .03, -.155, .07], [q * .042, -.15, .115], [q * .045, -.175, .15]], .015, .001, old, 6)); add(kn, K); return { hp, kn }; };
    const L = arm(1), R = arm(-1), LL = leg(1), RL = leg(-1); root.scale.setScalar(o.h);
    return { kind: 'monster', dread: true, root, rig, hips, torso, head, eyes, halos, mouth, jaw, teeth, L, R, LL, RL, o, ph: 0, blink: 2, held: null, scale: o.h, tall: o.h * 1.2, lx: 0, ly: 0 };
  }
  return { make };
})();
