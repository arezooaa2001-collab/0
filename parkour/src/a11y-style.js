// استایل ماژول دسترسی‌پذیری (ویرایشگر چیدمان دکمه‌ها، نشانه‌های کوررنگی، چینش چپ‌به‌راست انگلیسی)
// دکمهٔ شکلک ماژول social روی صفحهٔ باریک (همان media query خود social) بالای دکمهٔ قلاب می‌نشیند و با --tb جابه‌جا می‌شود
export const A11Y_CSS = `
.a11y-head{margin:8px 0 0;font-size:15px;font-weight:900;color:var(--sky)}
.a11y-ctl{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end}
.a11y-val{font-variant-numeric:tabular-nums;font-weight:800;min-width:3.2em;text-align:center;color:var(--ink-2)}
.a11y-lay{position:absolute;inset:0;z-index:30;background:rgba(7,6,15,.93);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);touch-action:none;user-select:none;-webkit-user-select:none}
.a11y-lay-band{position:absolute;left:0;right:0;top:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:env(safe-area-inset-top) 12px 0;box-sizing:border-box;background:repeating-linear-gradient(135deg,rgba(255,255,255,.07) 0 10px,transparent 10px 20px);border-bottom:1px dashed rgba(255,255,255,.4)}
.a11y-lay-bar{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}
.a11y-lay-band-l{font-size:11px;color:var(--ink-3);text-align:center}
.a11y-lay-tip{position:absolute;top:42%;left:50%;transform:translate(-50%,-50%);width:min(440px,84vw);margin:0;text-align:center;color:var(--ink-2);font-size:13px;line-height:1.8;pointer-events:none}
.a11y-lay-btn{cursor:grab;outline:2px dashed rgba(255,255,255,.55);outline-offset:3px;transition:none}
.a11y-lay-emote{position:absolute;font-size:21px}
.a11y-lay-btn.pressed{cursor:grabbing;transform:none;outline-color:var(--sky)}
@media (max-width:560px){
html body #hud .social-emo-btn{right:calc(max(28px, env(safe-area-inset-right)) + 96px * var(--tb, 1));bottom:calc(max(28px, env(safe-area-inset-bottom)) + 152px * var(--tb, 1) + 10px)}
html body.lefty #hud .social-emo-btn{right:auto;left:calc(max(28px, env(safe-area-inset-left)) + 96px * var(--tb, 1))}
}
body.a11y-cb .race-dot:not(.me){width:16px;height:16px;top:5px;display:grid;place-items:center}
body.a11y-cb .race-dot:not(.me)::after{content:attr(data-l);font-family:var(--font);font-weight:900;font-size:9px;line-height:1;color:#fff;text-shadow:0 0 2px #000,0 0 3px #000}
body.a11y-cb .race-dot[data-s="1"]{border-radius:3px}
body.a11y-cb .race-dot[data-s="2"]{border-radius:50% 0}
body.a11y-cb .race-dot[data-s="3"]{border-radius:0 50%}
body.a11y-cb .race-dot[data-s="4"]{border-radius:50% 50% 0 50%}
body.a11y-cb .race-dot[data-s="5"]{border-radius:50% 0 50% 50%}
body.a11y-cb .race-cp{width:3px;background:#fff;opacity:.85}
html.i18n-en body{direction:ltr}
html.i18n-en #ui{font-feature-settings:normal}
html.i18n-en .btn.big,html.i18n-en .medal-info,html.i18n-en .tag .bub,html.i18n-en .sugg-list button{text-align:left}
html.i18n-en .race-bar{transform:scaleX(-1)}
html.i18n-en .race-flag,html.i18n-en .race-dot::after{transform:scaleX(-1)}
`;
