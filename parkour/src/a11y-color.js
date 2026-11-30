// حالت کوررنگی: رنگ نشانه‌های بازی (لیزر، پرچم، سکوی پرشی، سکوی فروریز، دید دونده، مدال‌ها) با رنگ‌های امن
// برای همان نوع کوررنگی عوض می‌شود و نشانهٔ شکلی هم اضافه می‌شود: لیزر خط‌چین، تیک روی پرچمِ گرفته‌شده،
// فلش رو به بالا روی سکوی پرشی، و حرف اول نام + شکل جدا برای هر رقیب در نوار مسابقه.
// فیلتر اختیاری «اصلاح رنگ کل صفحه» یک ماتریس رنگ SVG (دالتونیزه) روی بوم بازی است.
// course.js دست نمی‌خورد: رنگ مواد همان مسیر زنده بعد از levelLoaded عوض می‌شود و رنگ اصلی هر ماده نگه داشته می‌شود.
import * as THREE from 'three';
import { MEDAL_COLORS } from './solver.js';

export const CB_MODES = ['none', 'protan', 'deutan', 'tritan'];
// رنگ‌ها از پالت Okabe–Ito و هم‌خانواده‌هایش؛ k = ضریب درخشش (HDR برای bloom)
const RED_GREEN = {
  laser: '#ffb000', sweeper: '#ffb000', cpIdle: '#3d8bff', cpOn: '#ffd23d', bounce: '#3de1ff', crumble: '#ff9d00', vision: '#4dc3ff',
  medals: ['#a8642c', '#e6edf5', '#ffd400', '#4da6ff', '#d77bff'],
};
const PALETTES = {
  protan: RED_GREEN,
  deutan: RED_GREEN,
  tritan: {
    laser: '#ff2a3d', sweeper: '#ff2a3d', cpIdle: '#3de1ff', cpOn: '#ff3d8b', bounce: '#ff8a3d', crumble: '#ff4a1a', vision: '#ff2a3d',
    medals: ['#c0603a', '#e6edf5', '#ff5c8a', '#3de1ff', '#9d6bff'],
  },
};
// ماتریس دالتونیزه (Machado ۲۰۰۹ + انتقال خطا)، ردیف‌های ۳×۳ در فضای خطی RGB
const DALTON = {
  protan: [0, 0, 0, 0.7, 1, 0, 0.7, 0, 1],
  deutan: [0, 0, 0, 0.7, 1, 0, 0.7, 0, 1],
  tritan: [1, 0, 0.7, 0, 1, 0.7, 0, 0, 0],
};
const SIM = {
  protan: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deutan: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  tritan: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
};
// M = I + E·(I − S)
function daltonMatrix(mode) {
  const S = SIM[mode], E = DALTON[mode], M = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      let v = r === c ? 1 : 0;
      for (let k = 0; k < 3; k++) v += E[r * 3 + k] * ((k === c ? 1 : 0) - S[k * 3 + c]);
      M.push(+v.toFixed(4));
    }
  }
  return M;
}

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function installColor(game) {
  const s = game.save.s;
  const orig = new WeakMap(); // ماده → { color, emissive, map, emissiveMap, uColor }
  const medal0 = MEDAL_COLORS.slice();
  let tex = null;
  const mode = () => (PALETTES[s.colorblind] ? s.colorblind : 'none');
  const textures = () => tex || (tex = {
    // لیزر خط‌چین (در امتداد پرتو)
    dash: (() => { const t = canvasTex(4, 32, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h * 0.62); g.fillStyle = '#222'; g.fillRect(0, h * 0.62, w, h); }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 9); return t; })(),
    // تیک روی پرچم گرفته‌شده
    check: canvasTex(128, 80, (g, w, h) => {
      g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#10131c'; g.lineWidth = 15; g.lineCap = g.lineJoin = 'round';
      g.beginPath(); g.moveTo(34, 42); g.lineTo(56, 62); g.lineTo(96, 18); g.stroke();
    }),
    // فلش دوتایی رو به بالا و حلقه روی سکوی پرشی
    chevron: canvasTex(128, 128, (g, w) => {
      g.fillStyle = '#fff'; g.fillRect(0, 0, w, w);
      g.strokeStyle = '#1a1d28'; g.lineWidth = 9; g.lineCap = g.lineJoin = 'round';
      g.beginPath(); g.arc(64, 64, 50, 0, Math.PI * 2); g.stroke();
      for (const y of [44, 72]) { g.beginPath(); g.moveTo(38, y + 14); g.lineTo(64, y - 8); g.lineTo(90, y + 14); g.stroke(); }
    }),
  });

  // رنگ یک ماده با نگه داشتن رنگ اصلی؛ hex = null یعنی برگرداندن
  const paint = (m, hex, k = 1, opts = {}) => {
    if (!m) return;
    let o = orig.get(m);
    if (!o) {
      o = { color: m.color && m.color.clone(), emissive: m.emissive && m.emissive.clone(), map: m.map || null, emissiveMap: m.emissiveMap || null, uColor: m.uniforms && m.uniforms.uColor && m.uniforms.uColor.value.clone() };
      orig.set(m, o);
    }
    const setMaps = (map, emap) => {
      if (m.map !== map || ('emissiveMap' in m && m.emissiveMap !== emap)) {
        m.map = map;
        if ('emissiveMap' in m) m.emissiveMap = emap;
        m.needsUpdate = true;
      }
    };
    if (!hex) {
      if (o.color) m.color.copy(o.color);
      if (o.emissive) m.emissive.copy(o.emissive);
      if (o.uColor) m.uniforms.uColor.value.copy(o.uColor);
      setMaps(o.map, o.emissiveMap);
      return;
    }
    if (m.color && !m.uniforms) m.color.set(hex).multiplyScalar(k);
    if (m.emissive && opts.emissive !== false) m.emissive.set(hex);
    if (m.uniforms && m.uniforms.uColor) m.uniforms.uColor.value.set(hex);
    if (opts.map !== undefined) setMaps(opts.map, opts.emissiveMap !== undefined ? opts.emissiveMap : o.emissiveMap);
  };

  // همهٔ نشانه‌های مسیر زنده
  const applyCourse = () => {
    const C = game.course;
    if (!C) return;
    const P = PALETTES[mode()];
    const T = P ? textures() : null;
    for (const H of C.hazards || []) {
      if (H.type === 'laser') {
        for (const b of H.beams || []) {
          paint(b.material, P && P.laser, 4, { map: T ? T.dash : undefined });
          if (b.children[0]) paint(b.children[0].material, P && P.laser, 4, { map: T ? T.dash : undefined });
        }
      } else if (H.type === 'sweeper' && H.arm) {
        for (const tip of H.arm.children) if (tip.material && tip.material.isMeshBasicMaterial) paint(tip.material, P && P.sweeper, 3);
      }
    }
    for (const id of Object.keys(C.checkpointVis || {})) paintCheckpoint(id);
    const M = C.mats || {};
    paint(M.bounce, P && P.bounce, 1, { map: T ? T.chevron : undefined, emissiveMap: T ? T.chevron : undefined });
    for (const a of C.animated || []) {
      if (a.type !== 'bounce') continue;
      if (a.ring) paint(a.ring.material, P && P.bounce, 3);
      const glow = a.pad && a.pad.parent && a.pad.parent.children.find((x) => x.isSprite);
      if (glow) paint(glow.material, P && P.bounce, 1.5);
    }
    if (M.crumble) paint(M.crumble, P && P.crumble, 1, { emissive: true });
    for (const d of C.dynamic || []) {
      if (!d.p || d.p.kind !== 'crumble') continue;
      for (const tm of d.mesh.children) if (tm.material && tm.material.isMeshBasicMaterial) paint(tm.material, P && P.crumble, 2);
    }
    // دید دونده (هدف بعدی)
    const X = game.extras;
    if (X && X.hl) {
      for (const box of X.hl) {
        paint(box.material, P && P.vision, 2.2);
        if (box.children[0]) paint(box.children[0].material, P && P.vision, 3);
      }
      if (X.dots) paint(X.dots.material, P && P.vision, 2.5);
    }
  };
  const paintCheckpoint = (id) => {
    const v = game.course && game.course.checkpointVis && game.course.checkpointVis[id];
    if (!v) return;
    const P = PALETTES[mode()];
    if (!P) { // بدون حالت کوررنگی فقط تیک برداشته می‌شود؛ رنگ فعال/غیرفعال را خود course.js می‌گذارد
      for (const m of [v.flagMat]) { const o = orig.get(m); if (o) { m.map = o.map; m.emissiveMap = o.emissiveMap; m.needsUpdate = true; orig.delete(m); } }
      if (!v.active) for (const m of [v.ringMat, v.beamMat, v.flagMat]) paint(m, null);
      return;
    }
    const hex = v.active ? P.cpOn : P.cpIdle;
    paint(v.ringMat, hex, 3);
    paint(v.beamMat, hex);
    const T = textures();
    paint(v.flagMat, hex, 1, { map: v.active ? T.check : null, emissiveMap: v.active ? T.check : null });
  };

  // نوار مسابقه: حرف اول نام و شکل جدا برای هر رقیب
  const decorateDots = () => {
    const bar = document.getElementById('raceBar');
    if (!bar || !game.bots) return;
    const dots = bar.querySelectorAll('.race-dot:not(.me)');
    const bots = game.bots.active || [];
    const en = s.lang === 'en';
    dots.forEach((d, i) => {
      const b = bots[i];
      const name = b ? (en && b.persona && b.persona.tag) || b.name || '' : '';
      d.dataset.l = name ? name.trim()[0] : String(i + 1);
      d.dataset.s = String(i % 6);
    });
  };

  // فیلتر SVG دالتونیزه روی بوم بازی (اختیاری)
  const applyFilter = () => {
    const m = mode();
    const on = m !== 'none' && !!s.cbFilter;
    let svg = document.getElementById('a11yDaltonSvg');
    if (on && !svg) {
      svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.id = 'a11yDaltonSvg';
      svg.setAttribute('aria-hidden', 'true');
      svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
      svg.innerHTML = '<filter id="a11yDalton" color-interpolation-filters="linearRGB"><feColorMatrix type="matrix" values=""/></filter>';
      document.body.appendChild(svg);
    }
    if (on) {
      const M = daltonMatrix(m);
      svg.querySelector('feColorMatrix').setAttribute('values', `${M.slice(0, 3).join(' ')} 0 0 ${M.slice(3, 6).join(' ')} 0 0 ${M.slice(6, 9).join(' ')} 0 0 0 0 0 1 0`);
    }
    if (game.canvas) game.canvas.style.filter = on ? 'url(#a11yDalton)' : '';
  };

  const apply = () => {
    const m = mode();
    document.body.classList.toggle('a11y-cb', m !== 'none');
    const P = PALETTES[m];
    MEDAL_COLORS.splice(0, MEDAL_COLORS.length, ...(P ? P.medals : medal0));
    applyCourse();
    decorateDots();
    applyFilter();
  };
  game.on('levelLoaded', () => { if (mode() !== 'none') applyCourse(); });
  // course.js پرچم را بعد از این رویداد سبز می‌کند؛ رنگ امن بعد از آن (همان فریم) گذاشته می‌شود
  game.on('checkpoint', (p) => { if (mode() !== 'none') queueMicrotask(() => paintCheckpoint(p.id)); });
  game.on('prepare', () => queueMicrotask(decorateDots));
  game.on('raceStart', decorateDots);
  return { apply, decorateDots, daltonMatrix };
}
