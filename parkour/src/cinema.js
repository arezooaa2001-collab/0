// 🎬🎵🌦️ سینما (۵.۰): دوربین سینمایی (cinema-cam.js، آزمایشگاه cinemaCam، پیش‌فرض خاموش)، موسیقی پویا
// (cinema-music.js، dynMusic) و آب‌وهوای اثرگذار (cinema-weather.js + cinema-wx.js، weatherFx).
// game.cinema = { cam, music, weather }؛ یک دکمه در صفحهٔ توقف برای روشن/خاموش کردن دوربین سینمایی.
import { CineCam } from './cinema-cam.js';
import { DynMusic } from './cinema-music.js';
import { WeatherFx } from './cinema-weather.js';

const CSS = `
.cinema-bars{position:fixed;inset:0;pointer-events:none}
.cinema-bars::before,.cinema-bars::after{content:'';position:absolute;left:0;right:0;height:0;background:#000;transition:height .35s ease}
.cinema-bars::before{top:0}.cinema-bars::after{bottom:0}
.cinema-bars.on::before,.cinema-bars.on::after{height:clamp(16px,7vh,60px)}
.cinema-vig{position:fixed;inset:0;pointer-events:none;opacity:0;transition:opacity .4s;background:radial-gradient(ellipse at center,transparent 52%,rgba(0,0,0,.5) 100%)}
.cinema-vig.on{opacity:1}
.cinema-wx-chip{flex-wrap:wrap;justify-content:flex-end;max-width:170px;row-gap:0;line-height:1.25}
.cinema-wx-chip b{flex-basis:100%;text-align:start;font-size:13px}
.cinema-wx-chip small{font-size:10.5px;font-weight:700;color:var(--ink-2)}
.cinema-wx-chip em{font-style:normal;font-size:10.5px;color:#ffd23d}
.cinema-gust{position:absolute;top:27%;left:50%;transform:translate(-50%,-6px);display:flex;align-items:center;gap:8px;padding:5px 14px;border-radius:14px;background:rgba(10,30,60,.62);border:1px solid rgba(160,220,255,.55);color:#e8f6ff;font-weight:800;font-size:15px;opacity:0;transition:opacity .2s,transform .2s;pointer-events:none}
.cinema-gust.on{opacity:1;transform:translate(-50%,0)}
.cinema-gust b{display:inline-block;font-size:20px;animation:cinema-push .5s ease-in-out infinite alternate}
.cinema-gust.left b{transform:scaleX(-1);animation-name:cinema-push-l}
@keyframes cinema-push{from{transform:translateX(-4px)}to{transform:translateX(4px)}}
@keyframes cinema-push-l{from{transform:scaleX(-1) translateX(-4px)}to{transform:scaleX(-1) translateX(4px)}}
/* گوشی افقی: ستون نوارها تا دکمه‌های لمسی می‌رسد، پس چیپ یک‌خطی کنار بالای ستون می‌نشیند؛ هشدار زیر دونده (بالا جای اعلان‌هاست) */
@media (max-height:520px){.cinema-gust{top:64%}.cinema-wx-chip{position:absolute;top:8px;right:calc(100% + 8px);flex-wrap:nowrap;white-space:nowrap;max-width:none}.cinema-wx-chip b{flex-basis:auto}.cinema-wx-chip small{display:none}}
`;

export function install(game) {
  const st = document.createElement('style');
  st.id = 'cinema-css';
  st.textContent = CSS;
  document.head.appendChild(st);
  const cam = new CineCam(game), music = new DynMusic(game), weather = new WeatherFx(game);
  game.cinema = { cam, music, weather };
  // روشن/خاموش کردن دوربین سینمایی وسط مسابقه (همان کلید آزمایشگاه)
  const ui = game.ui;
  const label = () => (cam.enabled ? '🎬 دوربین سینمایی: روشن' : '🎬 دوربین سینمایی: خاموش');
  const btn = ui.pauseButton('pCinema', label(), () => { cam.enabled = !cam.enabled; btn.innerHTML = label(); });
  const showPause = ui.showPause.bind(ui);
  ui.showPause = (on) => { if (on) btn.innerHTML = label(); showPause(on); };
}
