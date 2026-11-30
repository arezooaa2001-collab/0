// آزمون بدون مرورگر شخصیت: هندسهٔ مشترک و اندیس‌دار، حالت چهره، نگاه، جای پا روی لبه، رویدادهای حرکتی، کوله و آزادسازی
// اجرا: node tests/cosmetics-character.mjs
import { Character } from '../src/character.js';
import { BOT_LOOKS } from '../src/config.js';
import { COSMETICS } from '../src/progression-data.js';

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('✗ ' + m); } else console.log('✓ ' + m); };
const S = (o = {}) => ({ speed: 0, maxSpeed: 7.4, grounded: true, vy: 0, mantle: -1, vault: -1, roll: -1, ...o });
const run = (c, n, s) => { for (let i = 0; i < n; i++) c.update(1 / 60, s); };

// هندسه: اندیس‌دار، با uv اطلس، و مشترک بین شخصیت‌های هم‌ظاهر
const a = new Character(BOT_LOOKS[0]), b = new Character(BOT_LOOKS[0]), c = new Character(BOT_LOOKS[1]);
const g = a.body.geometry;
ok(g.index && g.attributes.uv && g.attributes.skinIndex, 'indexed body geometry with atlas uv');
ok(g.attributes.position.count < 8000 && g.index.count / 3 < 9500, `vertex/triangle budget (${g.attributes.position.count} v, ${g.index.count / 3} t)`);
ok(a.body.geometry === b.body.geometry && a.body.geometry !== c.body.geometry, 'geometry shared per look');
ok(a.mat !== b.mat, 'materials stay per character (ghost tint safe)');
let uvOk = true;
for (let i = 0; i < g.attributes.uv.count; i++) { const u = g.attributes.uv.getX(i), v = g.attributes.uv.getY(i); if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) uvOk = false; }
ok(uvOk, 'uv inside atlas');

// چهره
a.setExpression('smile', 1);
run(a, 30, S());
ok(a.expression === 'smile' && a.face[0] > 0.9, 'smile expression shows');
run(a, 50, S());
ok(a.expression === 'neutral' && a.face[2] > 0.5, 'expression times out to neutral');
a.setExpression('surprise', 0);
run(a, 200, S());
ok(a.expression === 'surprise' && a.face[3] > 0.9 && a.faceBones[0].scale.x > 1.15, 'surprise: open mouth + wide eyes (sticky)');
a.setExpression('nope', 1);
ok(a.expression === 'neutral', 'unknown expression → neutral');
const k = new Character(BOT_LOOKS[2]);
run(k, 5, S({ knock: true }));
ok(k.expression === 'surprise', 'knock → automatic surprise');
const e = new Character(BOT_LOOKS[2]);
e.emote('cry', 1);
ok(e.expression === 'sad', 'cry emote → sad face');

// نگاه محدود و نرم
a.lookAt(3, -3);
ok(a.gaze.ty === 0.75 && a.gaze.tp === -0.5, 'gaze clamped');
run(a, 120, S());
ok(Math.abs(a.gaze.yaw - 0.75) < 0.01, 'gaze eases to target');

// جای پا: بازیکن نزدیک لبهٔ راست سکو → بدن کمی به داخل، پا جمع
const f = new Character(BOT_LOOKS[3]);
f.root.position.set(0.95, 0, 0);
f.setGround({ solid: true, cx: 0, cz: 0, hx: 1, hz: 3, cos: 1, sin: 0 });
run(f, 90, S());
ok(f.foot[0] < -0.04 && f.jointBones[0].position.x < -0.04, `stance pulled inward at edge (shift ${f.foot[0].toFixed(3)})`);
f.root.position.set(0, 0, 0);
run(f, 90, S());
ok(Math.abs(f.foot[0]) < 0.005, 'no correction in the middle of a platform');
f.root.position.set(0.95, 0, 0);
run(f, 90, S({ grounded: false, vy: 2 }));
ok(Math.abs(f.jointBones[0].position.x) < 0.01, 'no correction in the air');
f.setGround({ solid: true, shape: 'cyl', cx: 0, cz: 1.0, r: 1.0 });
f.root.position.set(0, 0, -0.06);
run(f, 90, S());
ok(f.foot[1] > 0.02, 'cylinder platform: pulled toward centre');

// رویدادهای حرکتی برای افکت‌ها
const got = [];
const m = new Character(BOT_LOOKS[4]);
m.actionCb = (kind, v) => got.push(kind);
run(m, 2, S());
m.update(1 / 60, S({ grounded: false, vy: 8 }));
m.triggerFlip();
m.trick('front');
m.triggerLand(0.8);
ok(got.join(',') === 'jump,flip,trick,land', 'action callbacks: ' + got.join(','));

// کولهٔ پیش‌فرض و آزادسازی
m.setPack(false);
ok(m.bone('pack').scale.x < 0.01, 'default backpack can be hidden');
m.setPack(true);
const geo = m.body.geometry;
m.dispose();
m.dispose();
ok(m.geo.refs === 0, 'dispose releases shared geometry once');
const m2 = new Character(BOT_LOOKS[4]);
ok(m2.body.geometry === geo && m2.geo.refs === 1, 'cached geometry reused after dispose');

// زمان به‌روزرسانی (بدون ساختن شیء در هر فریم)
const t0 = performance.now();
run(a, 3000, S({ speed: 6, grounded: true }));
const us = ((performance.now() - t0) / 3000) * 1000;
ok(us < 120, `update cost ${us.toFixed(0)} µs`);

// داده‌ها: شناسه‌ها یکتا، قیمت آیتم‌های فروشگاه در محدودهٔ اقتصاد
const all = Object.values(COSMETICS).flat();
ok(new Set(all.map((x) => x.id)).size === all.length, 'cosmetic ids unique');
const shop = all.filter((x) => x.source === 'shop');
ok(shop.every((x) => x.price >= 100 && x.price <= 3500), 'shop prices within economy range');
ok(all.filter((x) => x.source !== 'shop' && x.source !== 'default').every((x) => x.price === 0), 'reward-only items cost nothing');

if (fails) { console.log(`\n${fails} check(s) failed`); process.exit(1); }
console.log('\nall character checks passed');
