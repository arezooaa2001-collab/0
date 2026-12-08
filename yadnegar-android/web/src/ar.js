// ===================== ar.js: AR doodle — draw 3D tubes in the room around you =====================
//
// Two modes, like the Android app:
//  - full AR (WebXR, Chrome on Android with Google Play Services for AR): the phone knows where it
//    is in the room, lines stay pinned in space and you can walk around them. New lines start on
//    the real surface under the finger when one is found.
//  - simple AR (any phone): the camera picture plus the phone's rotation sensor. Lines stay where
//    they were drawn while the phone turns; two fingers turn the drawing to see its other sides.

const penDiameterDp = (size) => 5 + size * 31;

/** Stroke logic shared by both modes (port of GlDoodleEngine.kt). Positions are in buffer pixels. */
class DoodleEngine {
  constructor(gl) {
    this.gl = gl;
    this.tubes = new TubeRenderer(gl);
    this.strokes = [];
    this.active = null;
    this.groups = 0;
    this.events = [];
    this.fingerDown = false;
    this.fingerX = 0;
    this.fingerY = 0;
    this.activeDepth = 0;
    this.lastDepth = -1;
    this.global = M4.identity();
    this.globalScale = 1;
    this.viewM = M4.identity();
    this.projM = M4.identity();
    this.vp = M4.identity();
    this.invVp = M4.identity();
    this.invView = M4.identity();
    this.camPos = new Float32Array(3);
    this.viewW = 1;
    this.viewH = 1;
    this.pxPerDp = 1;
    this.worldUp = new Float32Array([0, 0, 1]);
    this.defaultDepth = 1;
    this.key = new Float32Array([0, 0, 1]);
    this.color = [1, 1, 1];
    this.style = "neon";
    this.size = 0.35;
    /** (x, y, attempt) -> depth in metres, null when unknown, undefined to wait one more frame. */
    this.surfaceDepth = null;
    this.onFirstStroke = null;
    this.firstStrokeDone = false;
    this.lineCount = 0;
    this.frames = 0;
  }

  // ---------- input (any thread of control: queued for the next frame) ----------
  down(x, y) { this.events.push({ t: "down", x, y, attempt: 0 }); }
  move(x, y) { this.events.push({ t: "move", x, y }); }
  up() { this.events.push({ t: "up" }); }
  multi() { this.events.push({ t: "multi" }); }
  two(dx, dy, ratio) { this.events.push({ t: "two", dx, dy, ratio }); }

  undo() {
    this.endStroke();
    const last = this.strokes[this.strokes.length - 1];
    if (last) this.removeGroup(last.group);
  }

  clear() {
    this.endStroke();
    this.events.length = 0;
    for (const s of this.strokes) this.tubes.release(s);
    this.strokes = [];
    this.global = M4.identity();
    this.globalScale = 1;
    this.lineCount = 0;
    this.lastDepth = -1;
  }

  // ---------- frame ----------
  /** Called every frame once the camera pose is known. Draws into the bound framebuffer. */
  frame(viewM, projM, w, h) {
    this.frames++;
    this.viewM.set(viewM);
    this.projM.set(projM);
    this.viewW = w;
    this.viewH = h;
    M4.multiply(this.vp, this.projM, this.viewM);
    M4.invert(this.invVp, this.vp);
    M4.invert(this.invView, this.viewM);
    this.camPos[0] = this.invView[12];
    this.camPos[1] = this.invView[13];
    this.camPos[2] = this.invView[14];
    this.handleEvents();
    if (this.fingerDown) this.extend(this.fingerX, this.fingerY);
    const minK = (MIN_DIAMETER_DP / 2) * this.pxPerDp / this.focalPx();
    this.tubes.draw(this.strokes, this.global, this.globalScale, this.viewM, this.projM,
      this.camPos, this.key, this.worldUp, minK);
  }

  /** Pose unknown (tracking lost): finish the current line. */
  lost() {
    this.events.length = 0;
    this.endStroke();
  }

  handleEvents() {
    while (this.events.length) {
      const e = this.events[0];
      if (e.t === "down") {
        const depth = this.pickDepth(e.x, e.y, e.attempt++);
        if (depth === undefined) return; // waiting for the surface under the finger
        this.events.shift();
        this.startStroke(e.x, e.y, depth);
        continue;
      }
      this.events.shift();
      if (e.t === "move") {
        if (this.fingerDown) {
          this.fingerX += (e.x - this.fingerX) * 0.6;
          this.fingerY += (e.y - this.fingerY) * 0.6;
          this.extend(this.fingerX, this.fingerY);
        }
      } else if (e.t === "up") this.endStroke();
      else if (e.t === "multi") {
        // a second finger came down: this is a turn/zoom, not a line
        const s = this.active;
        if (s && performance.now() - s.startedAt < 350) this.removeGroup(s.group);
        this.endStroke();
      } else if (e.t === "two") this.turnAndZoom(e.dx, e.dy, e.ratio);
    }
  }

  focalPx() {
    return (this.projM[5] * this.viewH) / 2;
  }

  startStroke(x, y, depth) {
    this.lastDepth = depth;
    this.activeDepth = depth;
    this.fingerX = x;
    this.fingerY = y;
    this.fingerDown = true;
    // the line is exactly as thick on screen as the pen size shows, wherever it is drawn
    const radiusPx = (penDiameterDp(this.size) * this.pxPerDp) / 2;
    const radius = (radiusPx * depth) / this.focalPx();
    const s = new Stroke3D(++this.groups, this.color.slice(), this.style, radius / this.globalScale);
    this.strokes.push(s);
    this.active = s;
    this.countLines();
    this.extend(x, y);
  }

  endStroke() {
    const s = this.active;
    this.fingerDown = false;
    this.active = null;
    if (s && !this.firstStrokeDone) {
      this.firstStrokeDone = true;
      this.onFirstStroke && setTimeout(this.onFirstStroke, 0);
    }
  }

  extend(x, y) {
    let s = this.active;
    if (!s) return;
    const world = this.pointAt(x, y, this.activeDepth);
    const inv = M4.invert(new Float32Array(16), this.global);
    const p = M4.transform(inv, world[0], world[1], world[2]);
    const step = s.radius * 0.45;
    if (!s.extendTo(p[0], p[1], p[2], Math.max(step, MIN_STEP / this.globalScale), s.radius * 0.9)) return;
    if (s.isFull) {
      // long line: continue in a new piece that starts where this one ends
      const n = s.count - 1;
      const next = new Stroke3D(s.group, s.color, s.style, s.radius, s.length);
      next.add(s.x(n), s.y(n), s.z(n));
      this.strokes.push(next);
      this.active = next;
    }
  }

  removeGroup(group) {
    this.strokes = this.strokes.filter((s) => {
      if (s.group !== group) return true;
      this.tubes.release(s);
      return false;
    });
    if (this.active && this.active.group === group) this.active = null;
    this.countLines();
  }

  countLines() {
    this.lineCount = new Set(this.strokes.map((s) => s.group)).size;
  }

  /** Point in the room behind buffer pixel (x, y), depth metres in front of the camera. */
  pointAt(x, y, depth) {
    const nx = (2 * x) / this.viewW - 1;
    const ny = 1 - (2 * y) / this.viewH;
    const near = this.unproject(nx, ny, -1);
    const far = this.unproject(nx, ny, 1);
    const d = normalize3([far[0] - near[0], far[1] - near[1], far[2] - near[2]]);
    const iv = this.invView;
    const along = Math.max(-(d[0] * iv[8] + d[1] * iv[9] + d[2] * iv[10]), 0.2);
    const t = depth / along;
    return [this.camPos[0] + d[0] * t, this.camPos[1] + d[1] * t, this.camPos[2] + d[2] * t];
  }

  unproject(x, y, z) {
    const r = M4.transform(this.invVp, x, y, z, 1);
    const w = r[3] || 1;
    return [r[0] / w, r[1] / w, r[2] / w];
  }

  pickDepth(x, y, attempt) {
    const near = this.nearbyLineDepth(x, y);
    if (near != null) return near;
    if (this.surfaceDepth) {
      const d = this.surfaceDepth(x, y, attempt);
      if (d === undefined && attempt < 4) return undefined;
      if (d != null && d >= MIN_DEPTH && d <= MAX_DEPTH) return d;
    }
    return this.lastDepth > 0 && this.strokes.length ? this.lastDepth : this.defaultDepth;
  }

  /** Camera distance of the existing line closest to (x, y) on screen, if one is close. */
  nearbyLineDepth(x, y) {
    const limit = NEAR_LINE_DP * this.pxPerDp;
    let best = limit * limit;
    let depth = null;
    const m = M4.multiply(new Float32Array(16), this.vp, this.global);
    for (const s of this.strokes) {
      for (let i = 0; i < s.count; i++) {
        const px = s.x(i), py = s.y(i), pz = s.z(i);
        const cw = m[3] * px + m[7] * py + m[11] * pz + m[15];
        if (cw < 0.05) continue;
        const cx = m[0] * px + m[4] * py + m[8] * pz + m[12];
        const cy = m[1] * px + m[5] * py + m[9] * pz + m[13];
        const sx = (cx / cw * 0.5 + 0.5) * this.viewW;
        const sy = (0.5 - cy / cw * 0.5) * this.viewH;
        const d = (sx - x) * (sx - x) + (sy - y) * (sy - y);
        if (d < best) {
          best = d;
          depth = cw;
        }
      }
    }
    return depth;
  }

  /** Turns the drawing around its centre (drag) and scales it (pinch). */
  turnAndZoom(dx, dy, ratio) {
    if (!this.strokes.length) return;
    let cx = 0, cy = 0, cz = 0, n = 0;
    for (const s of this.strokes) {
      if (!s.count) continue;
      const c = M4.transform(this.global, s.sum[0] / s.count, s.sum[1] / s.count, s.sum[2] / s.count);
      cx += c[0] * s.count;
      cy += c[1] * s.count;
      cz += c[2] * s.count;
      n += s.count;
    }
    if (!n) return;
    cx /= n; cy /= n; cz /= n;
    const newScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, this.globalScale * ratio));
    const k = newScale / this.globalScale;
    this.globalScale = newScale;
    const yaw = (dx / this.viewW) * 180;
    const pitch = (dy / this.viewH) * 180;
    const up = this.worldUp;
    const iv = this.invView;
    let m = M4.translation(cx, cy, cz);
    m = M4.multiply(m, m, M4.rotation(yaw, up[0], up[1], up[2]));
    m = M4.multiply(m, m, M4.rotation(pitch, iv[0], iv[1], iv[2]));
    m = M4.multiply(m, m, M4.scaling(k));
    m = M4.multiply(m, m, M4.translation(-cx, -cy, -cz));
    this.global = M4.multiply(new Float32Array(16), m, this.global);
  }
}

const MIN_STEP = 0.0015;
const MIN_DEPTH = 0.2;
const MAX_DEPTH = 3;
const NEAR_LINE_DP = 40;
const MIN_DIAMETER_DP = 4;
const MIN_SCALE = 0.2;
const MAX_SCALE = 6;

/** Back camera picture drawn full screen into WebGL with the crop the user sees. */
class CameraBackground {
  constructor(gl) {
    this.gl = gl;
    this.program = glProgram(gl, `
      attribute vec2 a_Pos;
      attribute vec2 a_Tex;
      varying vec2 v_Tex;
      void main() { gl_Position = vec4(a_Pos, 0.0, 1.0); v_Tex = a_Tex; }`, `
      precision mediump float;
      uniform sampler2D u_Tex;
      varying vec2 v_Tex;
      void main() { gl_FragColor = vec4(texture2D(u_Tex, v_Tex).rgb, 1.0); }`);
    this.aPos = gl.getAttribLocation(this.program, "a_Pos");
    this.aTex = gl.getAttribLocation(this.program, "a_Tex");
    this.quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.uv = gl.createBuffer();
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this.hasFrame = false;
  }

  /** Copies the newest video frame into the texture. */
  update(video) {
    if (video.readyState < 2 || !video.videoWidth) return;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video);
    this.hasFrame = true;
  }

  /** [scale, fx, fy]: screen pixels per picture pixel and the visible part of the picture. */
  layout(w, h, iw, ih) {
    const scale = Math.max(w / iw, h / ih);
    return [scale, w / (iw * scale), h / (ih * scale)];
  }

  draw(w, h, iw, ih) {
    if (!this.hasFrame) return;
    const gl = this.gl;
    const [, fx, fy] = this.layout(w, h, iw, ih);
    const uv = [];
    for (const [sx, sy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      uv.push(0.5 + (sx - 0.5) * fx, 0.5 - (sy - 0.5) * fy);
    }
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.BLEND);
    gl.useProgram(this.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.vertexAttribPointer(this.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(this.aPos);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.uv);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(uv), gl.DYNAMIC_DRAW);
    gl.vertexAttribPointer(this.aTex, 2, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(this.aTex);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disableVertexAttribArray(this.aPos);
    gl.disableVertexAttribArray(this.aTex);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.depthMask(true);
  }
}

/** Phone rotation from the motion sensors: 3x3 row-major, phone -> world (world Z is up). */
class Orientation {
  constructor() {
    // until the sensor reports: a phone held upright, looking at the horizon
    this.rot = [1, 0, 0, 0, 0, -1, 0, 1, 0];
    this.live = false;
    this.sensor = null;
    this.onEvent = (e) => this.fromEuler(e);
  }

  start() {
    this.stop();
    let usedSensor = false;
    try {
      if ("RelativeOrientationSensor" in window) {
        const s = new RelativeOrientationSensor({ frequency: 60, referenceFrame: "screen" });
        s.addEventListener("reading", () => {
          if (s.quaternion) this.fromQuaternion(s.quaternion);
        });
        s.addEventListener("error", () => {
          this.sensor = null;
          window.addEventListener("deviceorientation", this.onEvent);
        });
        s.start();
        this.sensor = s;
        usedSensor = true;
      }
    } catch (_) {
      usedSensor = false;
    }
    if (!usedSensor) window.addEventListener("deviceorientation", this.onEvent);
  }

  stop() {
    if (this.sensor) {
      try { this.sensor.stop(); } catch (_) { /* already stopped */ }
      this.sensor = null;
    }
    window.removeEventListener("deviceorientation", this.onEvent);
  }

  fromQuaternion([x, y, z, w]) {
    this.rot = [
      1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
      2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
      2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y),
    ];
    this.live = true;
  }

  fromEuler(e) {
    if (e.alpha == null && e.beta == null) return;
    const rad = Math.PI / 180;
    const a = (e.alpha || 0) * rad, b = (e.beta || 0) * rad, g = (e.gamma || 0) * rad;
    const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    const cg = Math.cos(g), sg = Math.sin(g);
    // R = Rz(alpha) * Rx(beta) * Ry(gamma)
    const r = [
      ca * cg - sa * sb * sg, -sa * cb, ca * sg + sa * sb * cg,
      sa * cg + ca * sb * sg, ca * cb, sa * sg - ca * sb * cg,
      -cb * sg, sb, cb * cg,
    ];
    // turn into screen axes when the screen is rotated (landscape)
    const angle = (screen.orientation ? screen.orientation.angle : window.orientation || 0) * rad;
    if (angle) {
      const c = Math.cos(-angle), s = Math.sin(-angle);
      for (let row = 0; row < 3; row++) {
        const x = r[row * 3], y = r[row * 3 + 1];
        r[row * 3] = x * c + y * s;
        r[row * 3 + 1] = -x * s + y * c;
      }
    }
    this.rot = r;
    this.live = true;
  }
}

const AR = (() => {
  const FOV_LONG = (70 * Math.PI) / 180; // typical main camera, along the long side
  const NEAR = 0.05;
  const FAR = 60;

  let canvas, gl, engine, background;
  let mode = null; // "simple" | "xr"
  let running = false;
  let raf = 0;
  let noteId = null;
  let video = null;
  let stream = null;
  let orientation = null;
  let xr = null; // { session, refSpace, hitSource, layer }
  let xrSupported = false;
  let captureCb = null;
  let hintText = "";
  let tipTimer = 0;
  let color = AR_COLORS[0];
  let style = "neon";
  let size = 0.35;
  const test = { fixedRotation: null };

  function setHint(text) {
    hintText = text;
    if (!tipTimer) $("arHint").textContent = text;
  }

  function showTip(text) {
    clearTimeout(tipTimer);
    $("arHint").textContent = text;
    tipTimer = setTimeout(() => {
      tipTimer = 0;
      $("arHint").textContent = hintText;
    }, 7000);
  }

  function ensureGl() {
    if (gl) return true;
    canvas = $("arCanvas");
    const attrs = { alpha: false, antialias: true, depth: true, preserveDrawingBuffer: false, xrCompatible: true };
    gl = canvas.getContext("webgl", attrs) || canvas.getContext("experimental-webgl", attrs);
    if (!gl) return false;
    engine = new DoodleEngine(gl);
    background = new CameraBackground(gl);
    engine.onFirstStroke = () =>
      showTip(mode === "xr"
        ? "دور نقاشی راه برو تا از هر طرف ببینی‌اش؛ با دو انگشت هم می‌چرخد و بزرگ و کوچک می‌شود"
        : "با دو انگشت نقاشی را بچرخان تا سه‌بعدی ببینی‌اش؛ با باز و بسته کردن انگشت‌ها بزرگ و کوچک می‌شود");
    applyPen();
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      toast("صفحه نمایش AR از دست رفت؛ دوباره باز کن");
      close();
    });
    return true;
  }

  function applyPen() {
    if (!engine) return;
    engine.color = hexToRgb(color);
    engine.style = style;
    engine.size = size;
    const dot = $("arSizeDot");
    dot.style.setProperty("--d", Math.min(32, penDiameterDp(size)) + "px");
    dot.style.setProperty("--c", color);
  }

  // ---------- open / close ----------

  async function open(id) {
    noteId = id || null;
    $("arStart").hidden = false;
    $("arStartErr").hidden = true;
    $("arMode").textContent = "";
    $("arThumb").hidden = true;
    setHint("");
    xrSupported = false;
    if (navigator.xr && navigator.xr.isSessionSupported) {
      navigator.xr.isSessionSupported("immersive-ar").then((ok) => (xrSupported = ok), () => {});
    }
  }

  function startError(text) {
    const e = $("arStartErr");
    e.textContent = text;
    e.hidden = false;
    $("arStart").hidden = false;
  }

  /** Runs on the "allow" tap (a user gesture, needed for the camera, sensors and WebXR). */
  async function start() {
    if (!ensureGl()) {
      startError("این مرورگر از WebGL پشتیبانی نمی‌کند؛ AR در دسترس نیست.");
      return;
    }
    // motion sensors on iPhone need their own permission, asked during the same tap
    let motionAsk = null;
    if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === "function") {
      motionAsk = DeviceOrientationEvent.requestPermission().catch(() => "denied");
    }
    if (xrSupported) {
      try {
        await startXr();
        return;
      } catch (e) {
        console.warn("WebXR AR failed, using simple AR", e);
      }
    }
    await startSimple(motionAsk);
  }

  async function startSimple(motionAsk) {
    if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      startError("مرورگر اجازه دوربین را فقط به صفحه‌های امن (https) می‌دهد. این فایل را از یک آدرس https یا با Chrome باز کن.");
      return;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 960 } },
      });
    } catch (e) {
      console.warn("camera", e);
      startError(e && e.name === "NotAllowedError"
        ? "بدون اجازه دوربین، حالت AR فعال نمی‌شود. اجازه دوربین را از تنظیمات مرورگر برای این صفحه روشن کن."
        : "دوربین در دسترس نیست. برنامه‌های دیگری که از دوربین استفاده می‌کنند را ببند.");
      return;
    }
    if (motionAsk) await motionAsk;
    video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.setAttribute("playsinline", "");
    video.srcObject = stream;
    try {
      await video.play();
    } catch (_) { /* starts on the next frame */ }
    orientation = new Orientation();
    orientation.start();
    mode = "simple";
    engine.worldUp = new Float32Array([0, 0, 1]);
    engine.defaultDepth = 1;
    engine.key = normalize3(new Float32Array([0.35, -0.4, 1]));
    engine.surfaceDepth = null;
    $("arStart").hidden = true;
    $("arMode").textContent = "AR ساده";
    setHint("بکش؛ برای خط سه‌بعدی انگشت را نگه دار و گوشی را بچرخان");
    setTimeout(() => {
      if (mode === "simple" && !orientation.live && !test.fixedRotation) {
        setHint("سنسور چرخش پیدا نشد؛ بکش و با دو انگشت (یا Shift و موس) نقاشی را بچرخان");
      }
    }, 2500);
    running = true;
    raf = requestAnimationFrame(simpleFrame);
  }

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }

  function simpleFrame() {
    if (!running || mode !== "simple") return;
    raf = requestAnimationFrame(simpleFrame);
    resizeCanvas();
    const w = canvas.width, h = canvas.height;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    background.update(video);
    let iw = video.videoWidth, ih = video.videoHeight;
    if (!iw || !ih) {
      iw = 3;
      ih = 4;
    }
    background.draw(w, h, iw, ih);
    // view: the phone's own axes are the camera axes, so view = transpose(phone rotation)
    const r = test.fixedRotation || orientation.rot;
    const view = M4.identity();
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) view[j * 4 + i] = r[j * 3 + i];
    // projection that matches the lens and the crop shown on screen
    const scale = Math.max(w / iw, h / ih);
    const f = (Math.max(iw, ih) / 2 / Math.tan(FOV_LONG / 2)) * scale;
    const proj = new Float32Array(16);
    proj[0] = (2 * f) / w;
    proj[5] = (2 * f) / h;
    proj[10] = -(FAR + NEAR) / (FAR - NEAR);
    proj[11] = -1;
    proj[14] = (-2 * FAR * NEAR) / (FAR - NEAR);
    engine.pxPerDp = w / canvas.clientWidth;
    if (background.hasFrame) engine.frame(view, proj, w, h);
    if (captureCb) finishCapture(w, h, null);
  }

  // ---------- full AR (WebXR) ----------

  async function startXr() {
    const session = await navigator.xr.requestSession("immersive-ar", {
      requiredFeatures: ["local", "dom-overlay"],
      optionalFeatures: ["hit-test"],
      domOverlay: { root: $("arUi") },
    });
    try {
      await gl.makeXRCompatible();
      const layer = new XRWebGLLayer(session, gl, { alpha: true, antialias: true, depth: true });
      session.updateRenderState({ baseLayer: layer });
      const refSpace = await session.requestReferenceSpace("local");
      xr = { session, refSpace, layer, hitSource: null, hit: null, frame: 0 };
      if (session.requestHitTestSourceForTransientInput) {
        session.requestHitTestSourceForTransientInput({ profile: "generic-touchscreen" })
          .then((s) => xr && (xr.hitSource = s), () => {});
      }
    } catch (e) {
      session.end().catch(() => {});
      throw e;
    }
    session.addEventListener("end", () => {
      if (mode === "xr") {
        xr = null;
        mode = null;
        if (running) {
          running = false;
          App.back();
        }
      }
    });
    // keep taps on buttons for the page, not for the AR scene
    for (const el of document.querySelectorAll("#arUi button, #arUi input")) {
      el.addEventListener("beforexrselect", (e) => e.preventDefault());
    }
    mode = "xr";
    document.documentElement.classList.add("xr-active");
    engine.worldUp = new Float32Array([0, 1, 0]);
    engine.defaultDepth = 0.75;
    engine.key = normalize3(new Float32Array([0.3, 1, 0.45]));
    engine.surfaceDepth = xrSurfaceDepth;
    $("arStart").hidden = true;
    $("arMode").textContent = "AR کامل";
    setHint("گوشی را آرام به اطراف حرکت بده تا فضا شناسایی شود…");
    running = true;
    session.requestAnimationFrame(xrFrame);
  }

  /** Distance to the real surface under the finger, from WebXR hit tests (waits a few frames). */
  function xrSurfaceDepth(x, y, attempt) {
    if (xr && xr.hit && xr.frame - xr.hit.frame <= 2) return xr.hit.depth;
    return attempt < 3 && xr && xr.hitSource ? undefined : null;
  }

  function xrFrame(time, frame) {
    if (!xr || !running) return;
    const session = frame.session;
    session.requestAnimationFrame(xrFrame);
    xr.frame++;
    const layer = session.renderState.baseLayer;
    gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const pose = frame.getViewerPose(xr.refSpace);
    if (!pose || pose.emulatedPosition) {
      setHint("گوشی را آرام به اطراف حرکت بده تا فضا شناسایی شود…");
      engine.lost();
      return;
    }
    if (hintText !== "بکش؛ برای خط سه‌بعدی انگشت را نگه دار و گوشی را جابه‌جا کن") {
      setHint("بکش؛ برای خط سه‌بعدی انگشت را نگه دار و گوشی را جابه‌جا کن");
    }
    const view = pose.views[0];
    const vp = layer.getViewport(view);
    gl.viewport(vp.x, vp.y, vp.width, vp.height);
    const viewM = view.transform.inverse.matrix;
    if (xr.hitSource) {
      const results = frame.getHitTestResultsForTransientInput(xr.hitSource);
      for (const r of results) {
        if (!r.results.length) continue;
        const p = r.results[0].getPose(xr.refSpace);
        if (!p) continue;
        const t = p.transform.position;
        const eyeZ = viewM[2] * t.x + viewM[6] * t.y + viewM[10] * t.z + viewM[14];
        xr.hit = { depth: -eyeZ, frame: xr.frame };
        break;
      }
    }
    engine.pxPerDp = vp.width / window.innerWidth;
    engine.frame(viewM, view.projectionMatrix, vp.width, vp.height);
    if (captureCb) finishCapture(vp.width, vp.height, { viewM, proj: view.projectionMatrix });
  }

  // ---------- photo ----------

  function capture() {
    if (!running) return;
    captureCb = savePhoto;
    const f = $("arFlash");
    f.classList.add("on");
    setTimeout(() => f.classList.remove("on"), 60);
  }

  /**
   * Reads the picture just drawn. In full AR the camera image belongs to the system, so the photo
   * shows the drawing on a dark background.
   */
  function finishCapture(w, h, xrView) {
    const cb = captureCb;
    captureCb = null;
    let fbo = null, rb = null, tex = null;
    try {
      if (xrView) {
        // draw the lines again into our own picture
        tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        rb = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
        fbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
        gl.viewport(0, 0, w, h);
        gl.clearColor(0.08, 0.07, 0.13, 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        const minK = (MIN_DIAMETER_DP / 2) * engine.pxPerDp / engine.focalPx();
        engine.tubes.draw(engine.strokes, engine.global, engine.globalScale, engine.viewM,
          engine.projM, engine.camPos, engine.key, engine.worldUp, minK);
      }
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const ctx = c.getContext("2d");
      const img = ctx.createImageData(w, h);
      const row = w * 4;
      for (let y = 0; y < h; y++) img.data.set(px.subarray((h - 1 - y) * row, (h - y) * row), y * row);
      for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
      ctx.putImageData(img, 0, 0);
      cb(c, !!xrView);
    } catch (e) {
      console.warn("capture", e);
      toast("گرفتن عکس انجام نشد");
    } finally {
      if (fbo) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, xr ? xr.layer.framebuffer : null);
        gl.deleteFramebuffer(fbo);
        gl.deleteRenderbuffer(rb);
        gl.deleteTexture(tex);
      }
    }
  }

  async function savePhoto(c, noCamera) {
    try {
      const blob = await canvasToBlob(c, "image/jpeg", 0.92);
      let note = noteId && Store.get(noteId);
      if (!note) {
        note = Store.create("نقاشی AR");
        await Store.save(note);
        noteId = note.id;
      }
      await Store.addImage(note, blob);
      const thumb = $("arThumb");
      thumb.src = await Store.imageUrl(note.images[note.images.length - 1]);
      thumb.hidden = false;
      const id = note.id;
      toast(noCamera ? "عکس نقاشی ذخیره شد (در AR کامل، تصویر دوربین در عکس نمی‌آید)" : "عکس در یادداشت‌ها ذخیره شد",
        "باز کردن یادداشت", () => App.openNoteFromAr(id));
    } catch (e) {
      console.warn("save photo", e);
      toast("گرفتن عکس انجام نشد");
    }
  }

  // ---------- touch ----------

  const pointers = new Map();
  let multi = false;
  let lastC = [0, 0];
  let lastSpan = 0;

  function toBuffer(x, y) {
    if (mode === "xr" && xr) {
      // the DOM overlay covers the whole screen, like the AR view
      return [(x / window.innerWidth) * engine.viewW, (y / window.innerHeight) * engine.viewH];
    }
    const r = canvas.getBoundingClientRect();
    return [((x - r.left) / r.width) * canvas.width, ((y - r.top) / r.height) * canvas.height];
  }

  function measure() {
    let sx = 0, sy = 0;
    const pts = [...pointers.values()];
    for (const p of pts) {
      sx += p.x;
      sy += p.y;
    }
    const n = pts.length;
    if (!n) return;
    const cx = sx / n, cy = sy / n;
    let spread = 0;
    for (const p of pts) spread += Math.hypot(p.x - cx, p.y - cy);
    lastC = [cx, cy];
    lastSpan = n >= 2 ? (spread / n) * 2 : 0;
  }

  function bindTouch() {
    const layer = $("arTouch");
    layer.addEventListener("pointerdown", (e) => {
      if (!running) return;
      layer.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      // mouse: Shift-drag turns the drawing, like two fingers
      const mouseTurn = e.pointerType === "mouse" && (e.shiftKey || e.button === 2);
      if (pointers.size === 1 && !mouseTurn) {
        multi = false;
        const [x, y] = toBuffer(e.clientX, e.clientY);
        engine.down(x, y);
      } else {
        if (!multi) {
          multi = true;
          engine.multi();
        }
        measure();
      }
    });
    layer.addEventListener("pointermove", (e) => {
      if (!running || !pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const k = mode === "xr" ? engine.viewW / window.innerWidth : canvas.width / canvas.clientWidth;
      if (multi) {
        const span0 = lastSpan, c0 = lastC;
        measure();
        const ratio = span0 > 20 && lastSpan > 20 ? lastSpan / span0 : 1;
        engine.two((lastC[0] - c0[0]) * k, (lastC[1] - c0[1]) * k, ratio);
      } else {
        const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
        for (const ce of list.length ? list : [e]) {
          const [x, y] = toBuffer(ce.clientX, ce.clientY);
          engine.move(x, y);
        }
      }
    });
    const end = (e) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.delete(e.pointerId);
      if (pointers.size === 0) {
        engine.up();
        multi = false;
      } else measure();
    };
    layer.addEventListener("pointerup", end);
    layer.addEventListener("pointercancel", end);
    layer.addEventListener("contextmenu", (e) => e.preventDefault());
    layer.addEventListener("wheel", (e) => {
      if (!running) return;
      e.preventDefault();
      engine.two(0, 0, Math.exp(-e.deltaY / 500));
    }, { passive: false });
  }

  function close() {
    running = false;
    cancelAnimationFrame(raf);
    clearTimeout(tipTimer);
    tipTimer = 0;
    captureCb = null;
    pointers.clear();
    if (xr) {
      const s = xr.session;
      xr = null;
      s.end().catch(() => {});
    }
    document.documentElement.classList.remove("xr-active");
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null;
    if (video) video.srcObject = null;
    video = null;
    if (orientation) orientation.stop();
    orientation = null;
    if (engine) engine.clear();
    if (background) background.hasFrame = false;
    mode = null;
  }

  function init() {
    bindTouch();
    $("arAllow").onclick = () => start();
    $("arCancel").onclick = () => App.back();
    $("arClose").onclick = () => App.back();
    $("arUndo").onclick = () => engine && engine.undo();
    $("arClear").onclick = async () => {
      if (!engine || !engine.lineCount) return;
      if (await confirmDialog("همه نقاشی پاک شود؟", "", "پاک کردن همه", true)) engine.clear();
    };
    $("arShutter").onclick = () => capture();
    $("arThumb").onclick = () => noteId && App.openNoteFromAr(noteId);
    colorDots($("arColors"), AR_COLORS, color, (c) => {
      color = c;
      applyPen();
    });
    for (const b of document.querySelectorAll("#arSide [data-style]")) {
      b.onclick = () => {
        style = b.dataset.style;
        document.querySelectorAll("#arSide [data-style]").forEach((x) => x.classList.toggle("on", x === b));
        applyPen();
      };
    }
    $("arSize").oninput = (e) => {
      size = e.target.value / 100;
      applyPen();
    };
    const dot = $("arSizeDot");
    dot.style.setProperty("--d", penDiameterDp(size) + "px");
    dot.style.setProperty("--c", color);
  }

  return {
    init, open, close, start,
    /** For automated tests. */
    test,
    get engine() { return engine; },
    get mode() { return mode; },
    get cameraLive() { return !!(background && background.hasFrame); },
  };
})();
