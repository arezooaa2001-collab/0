// ظاهر سازندهٔ مرحله و «مراحل من» (یک <style>، همهٔ کلاس‌ها با پیشوند editor-)
const CSS = `
#editorScreen{pointer-events:none;padding:max(8px,env(safe-area-inset-top)) max(8px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(8px,env(safe-area-inset-left))}
#editorScreen.show{display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-rows:auto auto minmax(0,1fr) auto auto;grid-template-areas:"top top" "iss iss" "space insp" "hint hint" "pal pal";column-gap:8px}
#editorScreen .editor-bar{pointer-events:auto}
.editor-labels{position:absolute;inset:0;pointer-events:none;overflow:hidden}
.editor-lbl{position:absolute;left:0;top:0;min-width:22px;padding:1px 7px;border-radius:9px;background:rgba(10,9,24,.78);border:1px solid rgba(255,255,255,.18);font-size:12px;font-weight:800;line-height:1.6;text-align:center;white-space:nowrap;color:#fff;will-change:transform}
.editor-lbl.edge{background:rgba(61,123,255,.85)}
.editor-lbl.bad{background:var(--bad);border-color:#fff}
.editor-lbl.sel{background:var(--sky);color:#04202a;border-color:#fff}
.editor-top{grid-area:top;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px}
.editor-grp{display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-width:0}
.editor-ib{width:40px;height:40px;border-radius:12px;border:1px solid var(--line);background:var(--glass);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);font-size:17px;display:grid;place-items:center;flex:none;padding:0}
.editor-ib:disabled{opacity:.35;cursor:default}
.editor-ib.on{border-color:var(--sky);box-shadow:inset 0 0 0 1px var(--sky)}
.editor-name{height:40px;max-width:min(46vw,260px);border-radius:12px;border:1px solid var(--line);background:var(--glass);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);padding:0 12px;font-size:14px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.editor-status{height:34px;border-radius:999px;border:1px solid var(--line);background:var(--glass);padding:0 12px;font-size:13px;font-weight:800;white-space:nowrap}
.editor-status.ok{border-color:rgba(77,255,138,.7);color:var(--ok)}
.editor-status.bad{border-color:rgba(255,77,94,.8);color:#ff8a95}
.editor-act{min-height:40px;padding:6px 12px;white-space:nowrap}
.editor-issues{grid-area:iss;margin-bottom:6px;max-height:30vh;overflow-y:auto;touch-action:pan-y;background:var(--glass);border:1px solid rgba(255,77,94,.45);border-radius:14px;padding:6px;display:grid;gap:4px;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px)}
.editor-issues button{text-align:right;border:0;border-radius:10px;background:rgba(255,77,94,.12);padding:7px 10px;font-size:13px;line-height:1.7;min-height:36px}
.editor-issues button.ok{background:rgba(77,255,138,.12)}
.editor-insp{grid-area:insp;align-self:end;display:flex;flex-wrap:wrap;gap:4px;width:148px;max-height:100%;overflow-y:auto;touch-action:pan-y;background:var(--glass);border:1px solid var(--line);border-radius:14px;padding:4px;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px)}
.editor-insp-head{flex:1 1 100%;font-size:13px;font-weight:800;padding:3px 4px;line-height:1.6}
.editor-insp-head small{display:block;color:var(--ink-2);font-weight:600;font-size:12px}
.editor-insp .editor-ib{width:44px;height:40px;background:rgba(255,255,255,.05);backdrop-filter:none;-webkit-backdrop-filter:none}
.editor-chip{flex:1 1 100%;min-height:36px;border-radius:10px;border:1px solid var(--line);background:rgba(255,255,255,.07);font-size:12.5px;font-weight:700;padding:4px 8px;text-align:right;line-height:1.5}
.editor-chip b{color:var(--sky)}
.editor-hint{grid-area:hint;margin-top:6px;display:flex;flex-wrap:wrap;align-items:center;gap:6px;background:var(--glass-2);border:1px solid rgba(255,122,61,.55);border-radius:14px;padding:6px 10px;font-size:13px;font-weight:700;line-height:1.7;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px)}
.editor-hint span{flex:1 1 180px}
.editor-pal{grid-area:pal;margin-top:6px;display:flex;gap:4px;overflow-x:auto;touch-action:pan-x;scrollbar-width:none;background:var(--glass);border:1px solid var(--line);border-radius:16px;padding:4px;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px)}
.editor-pal::-webkit-scrollbar{display:none}
.editor-pbtn{flex:none;width:60px;height:54px;border-radius:12px;border:1px solid transparent;background:rgba(255,255,255,.05);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;font-size:20px;line-height:1.1;padding:0}
.editor-pbtn small{font-size:11px;font-weight:700;color:var(--ink-2);white-space:nowrap}
.editor-pbtn.armed{border-color:var(--peak-a);background:rgba(255,122,61,.28)}
.editor-pbtn.armed small{color:#fff}
@media (orientation:portrait),(max-width:620px){
#editorScreen.show{grid-template-columns:minmax(0,1fr);grid-template-rows:auto auto minmax(0,1fr) auto auto auto;grid-template-areas:"top" "iss" "space" "hint" "insp" "pal"}
.editor-insp{width:auto;margin-top:6px;align-self:stretch;max-height:40vh}
.editor-insp-head{flex:1 1 140px}
.editor-chip{flex:1 1 130px}
}
.card.editor-dlg{width:min(460px,100%)}
.editor-dlg-body{display:grid;gap:10px}
.editor-dlg textarea,.editor-dlg input[type=text]{width:100%;background:rgba(255,255,255,.06);border:1px solid var(--line);color:var(--ink);border-radius:12px;padding:10px 12px;font-size:14px;font-family:var(--font)}
.editor-dlg textarea{min-height:110px;direction:ltr;text-align:left;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;resize:vertical;touch-action:pan-y;word-break:break-all}
.editor-dlg input[type=range]{width:100%;height:36px;margin:0;accent-color:var(--peak-a)}
.editor-dlg label{font-size:13px;font-weight:700;color:var(--ink-2)}
.editor-themes{display:flex;flex-wrap:wrap;gap:6px}
.editor-themes button{border:1px solid var(--line);background:rgba(255,255,255,.05);border-radius:10px;padding:6px 10px;font-size:13px;min-height:36px}
.editor-themes button.on{border-color:var(--peak-a);background:rgba(255,122,61,.25)}
.editor-msg{min-height:1.6em;font-size:13px;color:#ff8a95;margin:0}
.editor-lv-actions{display:flex;flex-wrap:wrap;gap:8px}
.editor-lv-actions .btn{flex:1 1 180px}
.editor-lv-card p b.ok{color:var(--ok)}
.editor-lv-card p b.draft{color:var(--gold)}
.editor-lv-card h4 span:last-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.editor-lv-btns{display:flex;flex-wrap:wrap;gap:6px}
.editor-lv-btns .btn{flex:1 1 auto}
.editor-empty{text-align:center;padding:22px 10px;color:var(--ink-2);line-height:1.9}
@media (max-height:420px){.editor-pbtn{height:46px;width:56px;font-size:18px}.editor-pbtn small{font-size:10.5px}.editor-top{margin-bottom:4px}
.card.editor-dlg{width:min(720px,100%)}.editor-dlg-body{gap:6px}.editor-dlg textarea{min-height:70px}.editor-themes button{min-height:34px;padding:4px 9px}}
`;
export function injectEditorStyle() {
  if (document.getElementById('editorStyle')) return;
  const st = document.createElement('style');
  st.id = 'editorStyle';
  st.textContent = CSS;
  document.head.appendChild(st);
}
