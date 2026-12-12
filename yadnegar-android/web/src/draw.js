// ===================== draw.js: drawing screen (pen, marker, neon, eraser) =====================

const Draw = (() => {
  let stage, canvas, ctx;
  let ink, inkCtx; // the drawing itself, at picture resolution
  let base = null; // picture being drawn on (editing an existing image)
  let imgW = 1, imgH = 1;
  let strokes = [];
  let redo = [];
  let current = null;
  let tool = "pen";
  let color = DRAW_COLORS[0];
  let brush = 6; // screen px (dp)
  let dirty = false;
  let noteId = null;
  let imageId = null;
  // picture -> screen (CSS px): screen = picture * s + (ox, oy)
  let s = 1, ox = 0, oy = 0;
  let fitS = 1;
  let rafPending = false;
  const pointers = new Map();
  let pinch = null;

  function init() {
    stage = $("drawStage");
    canvas = $("drawCanvas");
    ctx = canvas.getContext("2d");
    ink = document.createElement("canvas");
    inkCtx = ink.getContext("2d");
    for (const b of document.querySelectorAll("#dTools [data-tool]")) {
      b.onclick = () => {
        tool = b.dataset.tool;
        document.querySelectorAll("#dTools [data-tool]").forEach((x) => x.classList.toggle("on", x === b));
        sizeDot();
      };
    }
    colorDots($("dColors"), DRAW_COLORS, color, (c) => {
      color = c;
      if (tool === "eraser") {
        tool = "pen";
        document.querySelectorAll("#dTools [data-tool]").forEach((x) => x.classList.toggle("on", x.dataset.tool === "pen"));
      }
      sizeDot();
    });
    $("dSize").oninput = (e) => {
      brush = +e.target.value;
      sizeDot();
    };
    $("dUndo").onclick = undo;
    $("dRedo").onclick = redoStep;
    $("dClear").onclick = async () => {
      if (!strokes.length || strokes[strokes.length - 1].tool === "clear") return;
      if (await confirmDialog("همه نقاشی پاک شود؟", "", "پاک کردن همه", true)) {
        strokes.push({ tool: "clear" });
        redo = [];
        dirty = true;
        rebuild();
      }
    };
    $("dSave").onclick = () => save().then((ok) => ok && App.back());
    stage.addEventListener("pointerdown", down);
    stage.addEventListener("pointermove", move);
    stage.addEventListener("pointerup", up);
    stage.addEventListener("pointercancel", up);
    stage.addEventListener("wheel", (e) => {
      e.preventDefault();
      zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY / 400));
    }, { passive: false });
    window.addEventListener("resize", () => {
      if (!$("draw").hidden) layout(false);
    });
    sizeDot();
  }

  function sizeDot() {
    const d = $("dSizeDot");
    d.style.setProperty("--d", Math.min(32, Math.max(3, brush * (tool === "marker" ? 2.6 : tool === "eraser" ? 3 : 1))) + "px");
    d.style.setProperty("--c", tool === "eraser" ? "#fff" : color);
    updateButtons();
  }

  function updateButtons() {
    $("dUndo").disabled = !strokes.length;
    $("dRedo").disabled = !redo.length;
  }

  /** Opens the editor for note noteId; with imgId, draws on top of that picture. */
  async function open(nId, imgId) {
    noteId = nId;
    imageId = imgId || null;
    strokes = [];
    redo = [];
    current = null;
    dirty = false;
    base = null;
    pointers.clear();
    pinch = null;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (imageId) {
      try {
        base = await loadImage(await Store.imageUrl(imageId));
        imgW = base.naturalWidth;
        imgH = base.naturalHeight;
      } catch (_) {
        base = null;
      }
    }
    if (!base) {
      imageId = null;
      imgW = Math.min(2048, Math.round(stage.clientWidth * dpr)) || 1080;
      imgH = Math.min(2048, Math.round(stage.clientHeight * dpr)) || 1920;
    }
    ink.width = imgW;
    ink.height = imgH;
    inkCtx.clearRect(0, 0, imgW, imgH);
    layout(true);
    updateButtons();
  }

  /** Fits the picture on screen (fit=true resets any zoom). */
  function layout(fit) {
    const dpr = window.devicePixelRatio || 1;
    const W = stage.clientWidth, H = stage.clientHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + "px";
    canvas.style.height = H + "px";
    const top = 64, bottom = $("drawPanel").offsetHeight + 20;
    const availH = Math.max(100, H - top - bottom);
    // a picture fits between the bars; blank paper is the size of the screen
    fitS = base ? Math.min(W / imgW, availH / imgH) : Math.min(W / imgW, H / imgH);
    if (fit) {
      s = fitS;
      ox = (W - imgW * s) / 2;
      oy = base ? top + (availH - imgH * s) / 2 : (H - imgH * s) / 2;
    }
    render();
  }

  function render() {
    rafPending = false;
    const dpr = canvas.width / (canvas.clientWidth || 1);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * ox, dpr * oy);
    ctx.shadowColor = "rgba(0,0,0,.45)";
    ctx.shadowBlur = 24;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, imgW, imgH);
    ctx.shadowBlur = 0;
    ctx.shadowColor = "transparent";
    if (base) ctx.drawImage(base, 0, 0);
    ctx.drawImage(ink, 0, 0);
    if (current && current.tool !== "eraser") paint(ctx, current);
  }

  function requestRender() {
    if (!rafPending) {
      rafPending = true;
      requestAnimationFrame(render);
    }
  }

  // ---------- strokes ----------

  function path(c, pts) {
    c.beginPath();
    if (pts.length === 1) {
      c.moveTo(pts[0][0], pts[0][1]);
      c.lineTo(pts[0][0] + 0.01, pts[0][1]);
      return;
    }
    c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2;
      const my = (pts[i][1] + pts[i + 1][1]) / 2;
      c.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    const l = pts[pts.length - 1];
    c.lineTo(l[0], l[1]);
  }

  function paint(c, st) {
    if (st.tool === "clear") {
      c.clearRect(0, 0, imgW, imgH);
      return;
    }
    c.save();
    c.lineCap = "round";
    c.lineJoin = "round";
    path(c, st.pts);
    const w = st.width;
    if (st.tool === "pen") {
      c.strokeStyle = st.color;
      c.lineWidth = w;
      c.stroke();
    } else if (st.tool === "marker") {
      c.globalAlpha = 110 / 255;
      c.strokeStyle = st.color;
      c.lineWidth = w * 2.6;
      c.stroke();
    } else if (st.tool === "neon") {
      c.shadowColor = st.color;
      c.shadowBlur = w * 2.8;
      c.strokeStyle = st.color;
      c.lineWidth = w * 2.2;
      c.stroke();
      c.shadowBlur = 0;
      c.strokeStyle = mix(st.color, "#ffffff", 0.25);
      c.lineWidth = w * 1.1;
      c.stroke();
      c.strokeStyle = "#ffffff";
      c.lineWidth = w * 0.45;
      c.stroke();
    } else if (st.tool === "eraser") {
      c.globalCompositeOperation = "destination-out";
      c.strokeStyle = "#000";
      c.lineWidth = w * 3;
      c.stroke();
    }
    c.restore();
  }

  function mix(a, b, t) {
    const x = hexToRgb(a), y = hexToRgb(b);
    const h = (v) => Math.round(v * 255).toString(16).padStart(2, "0");
    return "#" + [0, 1, 2].map((i) => h(x[i] + (y[i] - x[i]) * t)).join("");
  }

  function rebuild() {
    inkCtx.clearRect(0, 0, imgW, imgH);
    for (const st of strokes) paint(inkCtx, st);
    updateButtons();
    requestRender();
  }

  function undo() {
    if (!strokes.length) return;
    redo.push(strokes.pop());
    dirty = true;
    rebuild();
  }

  function redoStep() {
    if (!redo.length) return;
    strokes.push(redo.pop());
    dirty = true;
    rebuild();
  }

  // ---------- touch ----------

  const toPicture = (x, y) => {
    const r = stage.getBoundingClientRect();
    return [(x - r.left - ox) / s, (y - r.top - oy) / s];
  };

  function down(e) {
    stage.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 1 && !(e.pointerType === "mouse" && e.button !== 0)) {
      current = { tool, color, width: brush / s, pts: [toPicture(e.clientX, e.clientY)], t: performance.now() };
      if (tool === "eraser") eraseLive();
      requestRender();
    } else if (pointers.size === 2) {
      // two fingers: zoom / move the page; a line just started is dropped
      if (current && (performance.now() - current.t < 300 || current.pts.length < 6)) {
        if (current.tool === "eraser") rebuild();
        current = null;
      } else if (current) commit();
      pinch = gesture();
      requestRender();
    }
  }

  function move(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch && pointers.size >= 2) {
      const g = gesture();
      zoomAt(g.cx, g.cy, g.span / pinch.span, g.cx - pinch.cx, g.cy - pinch.cy);
      pinch = g;
      return;
    }
    if (!current) return;
    const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    for (const ce of list.length ? list : [e]) {
      const p = toPicture(ce.clientX, ce.clientY);
      const l = current.pts[current.pts.length - 1];
      if (Math.hypot(p[0] - l[0], p[1] - l[1]) * s >= 1.5) current.pts.push(p);
    }
    if (current.tool === "eraser") eraseLive();
    requestRender();
  }

  function up(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (pointers.size === 0 && current) commit();
  }

  function commit() {
    const st = current;
    current = null;
    strokes.push(st);
    redo = [];
    dirty = true;
    if (st.tool === "eraser") rebuild();
    else {
      paint(inkCtx, st);
      updateButtons();
      requestRender();
    }
  }

  /** The eraser works on the drawing as you move. */
  function eraseLive() {
    inkCtx.clearRect(0, 0, imgW, imgH);
    for (const st of strokes) paint(inkCtx, st);
    paint(inkCtx, current);
  }

  function gesture() {
    const pts = [...pointers.values()];
    const cx = (pts[0][0] + pts[1][0]) / 2, cy = (pts[0][1] + pts[1][1]) / 2;
    return { cx, cy, span: Math.max(10, Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1])) };
  }

  function zoomAt(x, y, k, dx = 0, dy = 0) {
    const r = stage.getBoundingClientRect();
    const px = x - r.left, py = y - r.top;
    const ns = Math.min(fitS * 8, Math.max(fitS * 0.5, s * k));
    const kk = ns / s;
    ox = px - (px - ox) * kk + dx;
    oy = py - (py - oy) * kk + dy;
    s = ns;
    requestRender();
  }

  // ---------- save ----------

  async function save() {
    try {
      const out = document.createElement("canvas");
      out.width = imgW;
      out.height = imgH;
      const c = out.getContext("2d");
      c.fillStyle = "#fff";
      c.fillRect(0, 0, imgW, imgH);
      if (base) c.drawImage(base, 0, 0);
      c.drawImage(ink, 0, 0);
      const blob = await canvasToBlob(out, "image/png");
      let note = noteId && Store.get(noteId);
      if (!note) {
        note = Store.create("");
        noteId = note.id;
      }
      if (imageId && note.images.includes(imageId)) await Store.replaceImage(note, imageId, blob);
      else imageId = await Store.addImage(note, blob);
      dirty = false;
      toast("نقاشی ذخیره شد");
      return true;
    } catch (e) {
      console.warn("save drawing", e);
      toast("ذخیره انجام نشد");
      return false;
    }
  }

  /** Called before leaving the screen: false keeps the user here. */
  async function leave() {
    if (!dirty || !strokes.length) return true;
    const v = await dialog("تغییرات ذخیره نشده‌اند", "قبل از خروج، نقاشی ذخیره شود؟", [
      { text: "انصراف", value: "cancel" },
      { text: "ذخیره نکن", value: "discard", cls: "danger" },
      { text: "ذخیره", value: "save", cls: "primary" },
    ]);
    if (v === "save") return save();
    return v === "discard";
  }

  return {
    init, open, leave,
    get noteId() { return noteId; },
    get strokeCount() { return strokes.length; },
  };
})();
