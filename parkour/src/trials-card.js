// کارت اشتراک عمودی ۹:۱۶ (۱۰۸۰×۱۹۲۰): نام بازی، عنوان چالش، نتیجه و عکسی از دونده در همان لحظه.
// ذخیره با saveDataUrl و اشتراک با navigator.share (فایل) یا متن؛ «🎬 بازپخش» همان بازپخش اجرای آخر است.
import { saveDataUrl, shareText } from './codes.js';

const W = 1080, H = 1920;
const CSS = `
.tcard-ov .card{width:min(440px,100%);justify-items:center;text-align:center}
.tcard-ov img{display:block;height:min(56vh,560px);aspect-ratio:9/16;border-radius:16px;box-shadow:0 12px 40px rgba(0,0,0,.5);background:#111}
.tcard-ov .res-buttons{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;width:100%}
.tcard-ov .res-buttons .btn{flex:1 1 40%;min-height:44px}
@media (orientation:landscape) and (max-height:540px){
.tcard-ov .card{width:min(640px,100%);grid-template-columns:auto 1fr;grid-template-areas:"img head" "img btns";align-items:center;padding:14px}
.tcard-ov img{grid-area:img;height:min(calc(100vh - 64px),420px)}
.tcard-ov h3{grid-area:head;align-self:end}
.tcard-ov .res-buttons{grid-area:btns;align-self:start}
}
`;
let cssDone = false;

// عکس صحنه از دید فعلی دوربین (بافر رسم نگه داشته نمی‌شود؛ رندر و خواندن در همان لحظه)
function snap(g) {
  try {
    g.render(0);
    const src = g.renderer.domElement;
    const c = document.createElement('canvas');
    c.width = src.width;
    c.height = src.height;
    c.getContext('2d').drawImage(src, 0, 0);
    return c;
  } catch (e) {
    return null;
  }
}
function roundRect(x, X, Y, w, h, r) {
  x.beginPath();
  x.moveTo(X + r, Y);
  x.arcTo(X + w, Y, X + w, Y + h, r);
  x.arcTo(X + w, Y + h, X, Y + h, r);
  x.arcTo(X, Y + h, X, Y, r);
  x.arcTo(X, Y, X + w, Y, r);
  x.closePath();
}
// متن در عرض محدود: اگر جا نشد کوچک‌تر
function fitText(x, text, cx, y, maxW, size, weight = 900) {
  let s = size;
  do { x.font = `${weight} ${s}px Vazirmatn, Vazir, Tahoma, sans-serif`; s -= 4; } while (x.measureText(text).width > maxW && s > 20);
  x.fillText(text, cx, y);
}

// info: { kicker, icon, title, result, sub, ok }؛ خروجی: dataURL تصویر PNG
export function drawCard(g, info, shot) {
  const t = (s) => (g.i18n ? g.i18n.t(s) : s);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d');
  const bg = x.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, info.ok ? '#2a1252' : '#151a3a');
  bg.addColorStop(0.55, info.ok ? '#7a2a7c' : '#3a1a4a');
  bg.addColorStop(1, info.ok ? '#ff7a3d' : '#b02a4a');
  x.fillStyle = bg;
  x.fillRect(0, 0, W, H);
  // نوارهای مورب تزئینی
  x.globalAlpha = 0.08;
  x.fillStyle = '#ffffff';
  for (let i = -4; i < 12; i++) { x.beginPath(); x.moveTo(i * 180, 0); x.lineTo(i * 180 + 90, 0); x.lineTo(i * 180 + 90 - 600, H); x.lineTo(i * 180 - 600, H); x.fill(); }
  x.globalAlpha = 1;
  x.textAlign = 'center';
  x.direction = g.i18n && g.i18n.lang === 'en' ? 'ltr' : 'rtl';
  x.textBaseline = 'alphabetic';
  x.fillStyle = '#ffffff';
  x.shadowColor = 'rgba(0,0,0,.45)';
  x.shadowBlur = 18;
  fitText(x, t('پارکور اوج'), W / 2, 150, W - 160, 96);
  x.fillStyle = '#ffd27a';
  fitText(x, t(info.kicker || ''), W / 2, 230, W - 160, 50, 800);
  // عکس دونده (برش وسط، پر کردن قاب)
  const fx = 90, fy = 290, fw = W - 180, fh = 1040;
  x.shadowBlur = 40;
  x.fillStyle = 'rgba(0,0,0,.35)';
  roundRect(x, fx, fy, fw, fh, 48);
  x.fill();
  x.shadowBlur = 0;
  if (shot && shot.width > 0 && shot.height > 0) {
    x.save();
    roundRect(x, fx, fy, fw, fh, 48);
    x.clip();
    const k = Math.max(fw / shot.width, fh / shot.height);
    const sw = fw / k, sh = fh / k;
    x.drawImage(shot, (shot.width - sw) / 2, (shot.height - sh) / 2, sw, sh, fx, fy, fw, fh);
    x.restore();
  }
  x.lineWidth = 8;
  x.strokeStyle = 'rgba(255,255,255,.75)';
  roundRect(x, fx, fy, fw, fh, 48);
  x.stroke();
  // عنوان و نتیجه
  x.shadowBlur = 18;
  x.fillStyle = '#ffffff';
  fitText(x, `${info.icon || ''} ${t(info.title || '')}`.trim(), W / 2, 1450, W - 120, 80);
  x.fillStyle = info.ok ? '#7dffa0' : '#ffb0c0';
  fitText(x, t(info.result || ''), W / 2, 1570, W - 120, 104);
  x.fillStyle = '#ffffff';
  fitText(x, t(info.sub || ''), W / 2, 1665, W - 140, 54, 700);
  // پایین کارت
  x.shadowBlur = 0;
  x.fillStyle = 'rgba(0,0,0,.28)';
  x.fillRect(0, H - 170, W, 170);
  x.fillStyle = '#ffffff';
  fitText(x, t('تو هم امتحان کن! · #پارکور_اوج'), W / 2, H - 70, W - 120, 52, 800);
  return c.toDataURL('image/png');
}

// پنجرهٔ پیش‌نمایش کارت با ذخیره، اشتراک و بازپخش
export function openShareCard(g, info) {
  if (!cssDone) { const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st); cssDone = true; }
  let url;
  try { url = drawCard(g, info, snap(g)); } catch (e) { g.save.logError && g.save.logError(`card: ${e && e.message}`); g.ui.toast('ساختن کارت ممکن نشد.'); return null; }
  const ov = document.createElement('div');
  ov.className = 'overlay tcard-ov';
  ov.innerHTML = '<div class="card"><h3>🖼️ کارت اشتراک</h3><img alt="کارت نتیجه"><div class="res-buttons"></div></div>';
  ov.querySelector('img').src = url;
  const row = ov.querySelector('.res-buttons');
  const add = (label, cls, fn) => { const b = document.createElement('button'); b.className = `btn ${cls}`; b.innerHTML = label; b.onclick = () => { g.ui.click(); fn(b); }; row.appendChild(b); return b; };
  const close = () => ov.remove();
  add('💾 ذخیره', 'primary', async () => {
    const where = await saveDataUrl(url, info.fileName || 'parkour-ouj.png');
    g.ui.toast(where === 'android' ? '🖼️ کارت در گالری ذخیره شد' : where ? '🖼️ کارت ذخیره شد' : 'ذخیره ممکن نشد.', where ? 'good' : '');
  });
  add('📤 اشتراک', '', async () => {
    const text = (info.share || []).filter(Boolean).map((x) => (g.i18n ? g.i18n.t(x) : x)).join(' ');
    try {
      const blob = await (await fetch(url)).blob();
      const file = new File([blob], info.fileName || 'parkour-ouj.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    const ok = await shareText(text);
    g.ui.toast(ok ? '📤 متن نتیجه آماده شد؛ کارت را هم ذخیره کن و بفرست.' : 'اشتراک ممکن نشد.', ok ? 'good' : '');
  });
  if (g.replay && g.replay.lastRun) add('🎬 بازپخش', '', () => { close(); g.replay.openReplay(); });
  add('بستن', 'ghost', close);
  ov.onclick = (e) => { if (e.target === ov) close(); };
  document.getElementById('ui').appendChild(ov);
  return { el: ov, url };
}
