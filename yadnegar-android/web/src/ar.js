// ===================== ar.js: AR doodle — draw 3D tubes in the room around you =====================
//
// Two modes, like the Android app:
//  - simple AR (any phone, the usual way): the camera picture plus the phone's rotation sensor.
//    Lines stay in the room where they were drawn, like real things: a shaking hand moves them
//    only as much as the picture moves, turning far away takes them out of the picture, and
//    turning back brings them back. Two fingers turn the drawing to see its other sides.
//  - full AR (WebXR, Chrome on Android with Google Play Services for AR): the phone also knows
//    where it is in the room, so you can walk around the drawing. New lines start on the real
//    surface under the finger when one is found. A jump in the phone's position (lost tracking)
//    is not followed, so the drawing never flies away.
//  - fixed in the frame (a choice): the drawing stays on the screen however the phone moves.

const penDiameterDp = (size) => 5 + size * 31;

/** Stroke logic shared by both modes (port of GlDoodleEngine.kt). Positions are in buffer pixels. */
class DoodleEngine {
  constructor(gl) {
    this.gl = gl;
    this.tubes = new TubeRenderer(gl);
    this.strokes = [];
    /** Closed shapes, filled into 3D solids. */
    this.solids = [];
    /** Fill closed shapes (a circle becomes a ball). */
    this.fill = true;
    /** The picture is shown like a mirror (front camera). */
    this.mirrored = false;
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
    this.style = "normal";
    this.size = 0.45;
    /** (x, y, attempt) -> depth in metres, null when unknown, undefined to wait one more frame. */
    this.surfaceDepth = null;
    this.onFirstStroke = null;
    this.firstStrokeDone = false;
    this.lineCount = 0;
    this.frames = 0;
    /** (on, angle) when the whole drawing leaves the picture or comes back; angle 0 = right, 90 = down. */
    this.onOffscreen = null;
    this.offscreen = false;
    this.offscreenAngle = 0;
    this.hiddenSince = 0;
    this.lastOffscreenCheck = 0;
    this.glide = null;
  }

  // ---------- input (any thread of control: queued for the next frame) ----------
  down(x, y) { this.events.push({ t: "down", x, y, attempt: 0 }); }
  move(x, y) { this.events.push({ t: "move", x, y }); }
  up() { this.events.push({ t: "up" }); }
  multi() { this.events.push({ t: "multi" }); }
  two(dx, dy, ratio) { this.events.push({ t: "two", dx, dy, ratio }); }

  undo() {
    this.endStroke();
    let last = 0;
    for (const s of this.strokes) last = Math.max(last, s.group);
    for (const s of this.solids) last = Math.max(last, s.group);
    if (last) this.removeGroup(last);
  }

  clear() {
    this.endStroke();
    this.events.length = 0;
    for (const s of this.strokes) this.tubes.release(s);
    for (const s of this.solids) this.tubes.release(s);
    this.strokes = [];
    this.solids = [];
    this.global = M4.identity();
    this.globalScale = 1;
    this.lineCount = 0;
    this.lastDepth = -1;
    this.glide = null;
  }

  /** Brings the whole drawing back in front of the camera with a short glide. */
  recenter() {
    this.endStroke();
    const c = this.drawingCenter();
    if (!c) return;
    const cam = this.camPos;
    let dx = c[0] - cam[0], dy = c[1] - cam[1], dz = c[2] - cam[2];
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 1e-4) return;
    dx /= dist; dy /= dist; dz /= dist;
    // the camera looks along its -Z axis
    const iv = this.invView;
    const fx = -iv[8], fy = -iv[9], fz = -iv[10];
    let ax = dy * fz - dz * fy, ay = dz * fx - dx * fz, az = dx * fy - dy * fx;
    const sin = Math.hypot(ax, ay, az);
    const cos = dx * fx + dy * fy + dz * fz;
    if (sin < 1e-5) [ax, ay, az] = this.worldUp;
    // keep its distance, but where it can be seen well, and far enough to fit in the picture
    const front = this.mirrored;
    const halfView = Math.atan(1 / Math.max(Math.abs(this.projM[0]), Math.abs(this.projM[5])));
    const fit = (this.drawingRadius(c) * 1.35) / Math.sin(halfView);
    const target = Math.max(Math.min(front ? 1.2 : 2.5, Math.max(front ? 0.25 : 0.35, dist)),
      Math.min(fit, front ? 1.5 : 4));
    const shift = target - dist;
    this.glide = {
      from: Float32Array.from(this.global),
      axis: [ax, ay, az],
      angle: (Math.atan2(sin, cos) * 180) / Math.PI,
      pivot: [cam[0], cam[1], cam[2]],
      shift: [fx * shift, fy * shift, fz * shift],
      start: performance.now(),
    };
    this.hiddenSince = 0;
    this.setOffscreen(false, this.offscreenAngle);
  }

  animateGlide() {
    const g = this.glide;
    if (!g) return;
    const t = Math.min(1, Math.max(0, (performance.now() - g.start) / RECENTER_MS));
    const e = 1 - (1 - t) * (1 - t) * (1 - t);
    const p = g.pivot, sh = g.shift;
    let m = M4.translation(p[0] + sh[0] * e, p[1] + sh[1] * e, p[2] + sh[2] * e);
    if (g.angle > 1e-3) m = M4.multiply(m, m, M4.rotation(g.angle * e, g.axis[0], g.axis[1], g.axis[2]));
    m = M4.multiply(m, m, M4.translation(-p[0], -p[1], -p[2]));
    this.global = M4.multiply(new Float32Array(16), m, g.from);
    if (t >= 1) this.glide = null;
  }

  /** Centre of the whole drawing in world space (lines weighted by length), or null. */
  drawingCenter() {
    let cx = 0, cy = 0, cz = 0, n = 0;
    for (const s of this.solids) {
      const c = M4.transform(this.global, s.center[0], s.center[1], s.center[2]);
      cx += c[0] * 60;
      cy += c[1] * 60;
      cz += c[2] * 60;
      n += 60;
    }
    for (const s of this.strokes) {
      if (!s.count) continue;
      const c = M4.transform(this.global, s.sum[0] / s.count, s.sum[1] / s.count, s.sum[2] / s.count);
      cx += c[0] * s.count;
      cy += c[1] * s.count;
      cz += c[2] * s.count;
      n += s.count;
    }
    return n ? [cx / n, cy / n, cz / n] : null;
  }

  /** How far the drawing reaches from c (world space), from a sample of its points. */
  drawingRadius(c) {
    const m = this.global;
    let r2 = 0;
    const reach = (x, y, z) => {
      const dx = m[0] * x + m[4] * y + m[8] * z + m[12] - c[0];
      const dy = m[1] * x + m[5] * y + m[9] * z + m[13] - c[1];
      const dz = m[2] * x + m[6] * y + m[10] * z + m[14] - c[2];
      r2 = Math.max(r2, dx * dx + dy * dy + dz * dz);
    };
    for (const s of this.strokes) {
      if (!s.count) continue;
      const step = Math.max(1, Math.floor(s.count / 16));
      for (let i = 0; i < s.count; i += step) reach(s.x(i), s.y(i), s.z(i));
      reach(s.x(s.count - 1), s.y(s.count - 1), s.z(s.count - 1));
    }
    for (const s of this.solids) {
      const step = Math.max(1, Math.floor(s.count / 24));
      for (let i = 0; i < s.count; i += step) reach(s.x(i), s.y(i), s.z(i));
    }
    return Math.sqrt(r2);
  }

  /** Is any of the drawing in the picture? Null when there is no drawing. */
  drawingOnScreen() {
    if (!this.strokes.length && !this.solids.length) return null;
    const m = M4.multiply(new Float32Array(16), this.vp, this.global);
    const seen = (x, y, z) => {
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (w < 0.02) return false;
      return Math.abs((m[0] * x + m[4] * y + m[8] * z + m[12]) / w) <= 1 &&
        Math.abs((m[1] * x + m[5] * y + m[9] * z + m[13]) / w) <= 1;
    };
    for (const s of this.strokes) {
      if (!s.count) continue;
      const step = Math.max(1, Math.floor(s.count / 8));
      for (let i = 0; i < s.count; i += step) if (seen(s.x(i), s.y(i), s.z(i))) return true;
      const l = s.count - 1;
      if (seen(s.x(l), s.y(l), s.z(l))) return true;
    }
    for (const s of this.solids) {
      if (seen(s.center[0], s.center[1], s.center[2])) return true;
      const step = Math.max(1, Math.floor(s.count / 12));
      for (let i = 0; i < s.count; i += step) if (seen(s.x(i), s.y(i), s.z(i))) return true;
    }
    return false;
  }

  /** Tells the screen when the whole drawing has left the picture, and which way it went. */
  watchOffscreen() {
    const now = performance.now();
    if (now - this.lastOffscreenCheck < 150) return;
    this.lastOffscreenCheck = now;
    const visible = this.drawingOnScreen();
    if (visible !== false) {
      this.hiddenSince = 0;
      this.setOffscreen(false, this.offscreenAngle);
      return;
    }
    if (!this.hiddenSince) this.hiddenSince = now;
    const c = this.drawingCenter();
    if (!c) return;
    // the centre in camera space, turned into a direction on the screen (x right, y down)
    const v = this.viewM;
    const qx = v[0] * c[0] + v[4] * c[1] + v[8] * c[2] + v[12];
    const qy = v[1] * c[0] + v[5] * c[1] + v[9] * c[2] + v[13];
    let sx = this.projM[0] * qx * this.viewW;
    let sy = -this.projM[5] * qy * this.viewH;
    if (Math.abs(sx) + Math.abs(sy) < 1e-6) { sx = 0; sy = 1; }
    // a quick glance away is not worth a sign
    if (now - this.hiddenSince >= 400) this.setOffscreen(true, (Math.atan2(sy, sx) * 180) / Math.PI);
  }

  setOffscreen(on, angle) {
    if (on === this.offscreen) {
      if (!on) return;
      let d = Math.abs(angle - this.offscreenAngle) % 360;
      if (d > 180) d = 360 - d;
      if (d < 6) return;
    }
    this.offscreen = on;
    this.offscreenAngle = angle;
    if (this.onOffscreen) this.onOffscreen(on, angle);
  }

  // ---------- frame ----------
  /**
   * Called every frame once the camera pose is known. Draws into the bound framebuffer. Drawing
   * goes on even while only the phone's turning is followed (WebXR lost the room for a moment).
   */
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
    this.animateGlide();
    this.handleEvents();
    if (this.fingerDown) this.extend(this.fingerX, this.fingerY);
    const minK = (MIN_DIAMETER_DP / 2) * this.pxPerDp / this.focalPx();
    this.tubes.draw(this.strokes, this.solids, this.global, this.globalScale, this.viewM, this.projM,
      this.camPos, this.key, this.worldUp, minK, this.mirrored);
    this.watchOffscreen();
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
    if (s && this.fill) this.fillGroup(s.group);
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

  /** A line that ends where it started becomes a filled 3D shape. */
  fillGroup(group) {
    const pieces = this.strokes.filter((s) => s.group === group);
    if (!pieces.length) return;
    let n = 0;
    for (const p of pieces) n += p.count;
    const pts = new Float32Array(n * 3);
    let k = 0;
    pieces.forEach((p, i) => {
      // later pieces start with the last point of the one before
      for (let j = i ? 1 : 0; j < p.count; j++) {
        pts[k++] = p.x(j);
        pts[k++] = p.y(j);
        pts[k++] = p.z(j);
      }
    });
    const inv = M4.invert(new Float32Array(16), this.global);
    const eye = M4.transform(inv, this.camPos[0], this.camPos[1], this.camPos[2]);
    const first = pieces[0];
    const mesh = buildSolid(pts, k / 3, eye, first.radius, first.color, first.style);
    if (!mesh) return;
    for (const p of pieces) this.tubes.release(p);
    this.strokes = this.strokes.filter((s) => s.group !== group);
    this.solids.push(new Solid3D(group, mesh, first.style, first.color));
    this.countLines();
  }

  removeGroup(group) {
    this.strokes = this.strokes.filter((s) => {
      if (s.group !== group) return true;
      this.tubes.release(s);
      return false;
    });
    this.solids = this.solids.filter((s) => {
      if (s.group !== group) return true;
      this.tubes.release(s);
      return false;
    });
    if (this.active && this.active.group === group) this.active = null;
    this.countLines();
  }

  countLines() {
    this.lineCount = new Set([...this.strokes, ...this.solids].map((s) => s.group)).size;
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
    for (const s of [...this.strokes, ...this.solids]) {
      for (let i = 0; i < s.count; i += s instanceof Solid3D ? 3 : 1) {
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
    const c = this.drawingCenter();
    if (!c) return;
    this.glide = null;
    const [cx, cy, cz] = c;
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
const RECENTER_MS = 450;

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

  /**
   * Draws the picture cropped to the screen. zoom crops further around the centre (digital
   * zoom); mirror flips it left-right like a mirror (front camera).
   */
  draw(w, h, iw, ih, zoom = 1, mirror = false) {
    if (!this.hasFrame) return;
    const gl = this.gl;
    const scale = Math.max(w / iw, h / ih);
    const fx = w / (iw * scale) / zoom;
    const fy = h / (ih * scale) / zoom;
    const uv = [];
    for (const [sx, sy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const u = 0.5 + (sx - 0.5) * fx;
      uv.push(mirror ? 1 - u : u, 0.5 - (sy - 0.5) * fy);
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
  const NEAR = 0.05;
  const FAR = 60;
  /** Typical lenses, along the long side of the picture. */
  const FOV_BACK = (70 * Math.PI) / 180;
  const FOV_FRONT = (78 * Math.PI) / 180;
  const ZOOMS = { environment: [1, 2, 3, 5], user: [1, 1.5, 2] };
  const HINT_FIXED = "بکش؛ نقاشی در کادر ثابت می‌ماند و با تکان گوشی جابه‌جا نمی‌شود. شکل بسته (مثل دایره) خودش حجم می‌گیرد";
  const HINT_SIMPLE = "بکش؛ برای خط سه‌بعدی انگشت را نگه دار و گوشی را بچرخان. شکل بسته (مثل دایره) خودش حجم می‌گیرد";
  const HINT_FRONT = "دور خودت نقاشی کن؛ شکل بسته (مثل قلب) خودش حجم سه‌بعدی می‌گیرد";
  const HINT_XR = "بکش؛ برای خط سه‌بعدی انگشت را نگه دار و گوشی را جابه‌جا کن";
  const HINT_SCAN = "گوشی را آرام به اطراف حرکت بده تا فضا شناسایی شود…";
  const HINT_SHAKE = "گوشی را آهسته‌تر حرکت بده؛ نقاشی سر جایش می‌ماند";
  /** Faster than this (metres a second) a phone in the hand does not move: WebXR jumped. */
  const XR_MAX_SPEED = 2.5;

  let canvas, gl, engine, background;
  let mode = null; // "simple" | "xr"
  let facing = "environment";
  /**
   * The drawing stays in the room where it was drawn (the usual way, both cameras: rotation
   * sensor, or WebXR). Off: it stays fixed in the frame however the phone moves.
   */
  let anchored = true;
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
  let style = "normal";
  let size = 0.45;
  let fill = true;
  let zoom = 1;
  let zoomTarget = 1;
  let captureMode = "photo";
  let rec = null; // { recorder, chunks, started, timer }
  let mic = null; // microphone track for videos (if allowed)
  let askedMic = false;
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

  // ---------- the drawing out of the picture ----------

  let offscreenShown = false;

  /** An arrow on the screen's edge points to the drawing, and a button brings it back. */
  function showOffscreen(on, angle) {
    if (on) placeOffscreenSigns(angle);
    if (on === offscreenShown) return;
    offscreenShown = on;
    $("arArrow").classList.toggle("show", on);
    $("arRecenter").classList.toggle("show", on);
  }

  function placeOffscreenSigns(angle) {
    const ui = $("arUi").getBoundingClientRect();
    const w = ui.width, h = ui.height;
    if (!w || !h) return;
    const half = 23, gap = 14;
    const topBar = document.querySelector("#arUi .ar-top").getBoundingClientRect();
    const bottom = $("arBottom").getBoundingClientRect();
    let left = gap + half, right = w - gap - half;
    const top = topBar.bottom - ui.top + gap + half;
    const bot = bottom.top - ui.top - gap - half;
    if (right <= left || bot <= top) return;
    const cx = (left + right) / 2, cy = (top + bot) / 2;
    const a = (angle * Math.PI) / 180;
    const dx = Math.cos(a), dy = Math.sin(a);
    let t = Infinity;
    if (dx > 1e-4) t = Math.min(t, (right - cx) / dx);
    if (dx < -1e-4) t = Math.min(t, (left - cx) / dx);
    if (dy > 1e-4) t = Math.min(t, (bot - cy) / dy);
    if (dy < -1e-4) t = Math.min(t, (top - cy) / dy);
    if (!isFinite(t)) t = 0;
    let px = cx + t * dx;
    const py = cy + t * dy;
    // keep clear of the tool column on the side
    const side = $("arSide").getBoundingClientRect();
    const sTop = side.top - ui.top, sBottom = side.bottom - ui.top;
    const sLeft = side.left - ui.left, sRight = side.right - ui.left;
    if (side.width && py + half > sTop && py - half < sBottom) {
      if (sLeft > w / 2) px = Math.min(px, sLeft - gap - half);
      else px = Math.max(px, sRight + gap + half);
    }
    const arrow = $("arArrow");
    arrow.style.left = px - half + "px";
    arrow.style.top = py - half + "px";
    arrow.style.setProperty("--turn", angle + "deg");
    $("arRecenter").style.top = cy + "px";
  }

  function ensureGl() {
    if (gl) return true;
    canvas = $("arCanvas");
    const attrs = { alpha: false, antialias: true, depth: true, preserveDrawingBuffer: false, xrCompatible: true };
    gl = canvas.getContext("webgl", attrs) || canvas.getContext("experimental-webgl", attrs);
    if (!gl) return false;
    engine = new DoodleEngine(gl);
    engine.onOffscreen = showOffscreen;
    background = new CameraBackground(gl);
    engine.onFirstStroke = () =>
      showTip(mode === "xr"
        ? "دور نقاشی راه برو تا از هر طرف ببینی‌اش؛ با دو انگشت هم می‌چرخد و بزرگ و کوچک می‌شود"
        : "با دو انگشت نقاشی را بچرخان تا سه‌بعدی ببینی‌اش؛ با باز و بسته کردن انگشت‌ها بزرگ و کوچک می‌شود");
    applyPen();
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      toast("صفحه نمایش AR از دست رفت؛ دوباره باز کن");
      App.back();
    });
    return true;
  }

  function applyPen() {
    const dot = $("arSizeDot");
    dot.style.setProperty("--d", Math.min(32, penDiameterDp(size)) + "px");
    dot.style.setProperty("--c", color);
    if (!engine) return;
    engine.color = hexToRgb(color);
    engine.style = style;
    engine.size = size;
    engine.fill = fill;
  }

  // ---------- open / close ----------

  function open(id) {
    noteId = id || null;
    facing = "environment";
    $("arStart").hidden = false;
    $("arStartErr").hidden = true;
    $("arMode").textContent = "";
    $("arThumb").hidden = true;
    setCaptureMode("photo");
    setHint("");
    xrSupported = false;
    if (navigator.xr && navigator.xr.isSessionSupported) {
      navigator.xr.isSessionSupported("immersive-ar").then((ok) => {
        xrSupported = ok;
        updateModeChip();
      }, () => {});
    }
  }

  function startError(text) {
    const e = $("arStartErr");
    e.textContent = text;
    e.hidden = false;
    $("arStart").hidden = false;
  }

  /** Runs on the "allow" tap (a user gesture, needed for the camera and the motion sensors). */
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
    await startSimple(motionAsk);
  }

  async function startSimple(motionAsk) {
    if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      startError("مرورگر اجازه دوربین را فقط به صفحه‌های امن (https) می‌دهد. این فایل را از یک آدرس https یا با Chrome باز کن.");
      return false;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: facing }, width: { ideal: 1440 }, height: { ideal: 1080 } },
      });
    } catch (e) {
      console.warn("camera", e);
      startError(e && e.name === "NotAllowedError"
        ? "بدون اجازه دوربین، حالت AR فعال نمی‌شود. اجازه دوربین را از تنظیمات مرورگر برای این صفحه روشن کن."
        : "دوربین در دسترس نیست. برنامه‌های دیگری که از دوربین استفاده می‌کنند را ببند.");
      return false;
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
    if (!orientation) {
      orientation = new Orientation();
      orientation.start();
    }
    mode = "simple";
    zoom = zoomTarget = 1;
    buildZoomChips();
    $("arStart").hidden = true;
    applySimpleMode();
    setTimeout(() => {
      if (mode === "simple" && anchored && orientation && !orientation.live && !test.fixedRotation) {
        setHint("سنسور چرخش پیدا نشد؛ بکش و با دو انگشت (یا Shift و موس) نقاشی را بچرخان");
      }
    }, 2500);
    running = true;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(simpleFrame);
    return true;
  }

  function stopCamera() {
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null;
    if (video) video.srcObject = null;
    video = null;
    if (background) background.hasFrame = false;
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
    // smooth zoom, like a camera lens
    zoom += (zoomTarget - zoom) * 0.22;
    if (Math.abs(zoomTarget - zoom) < 0.004) zoom = zoomTarget;
    const front = facing === "user";
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (video) background.update(video);
    let iw = video && video.videoWidth, ih = video && video.videoHeight;
    if (!iw || !ih) {
      iw = 3;
      ih = 4;
    }
    background.draw(w, h, iw, ih, zoom, front);
    // in the room: the camera's axes from the phone's. The back camera looks out of the back
    // (-z), the front camera out of the screen (+z), with its right towards the phone's left.
    // Fixed in the frame, the drawing lives in the camera's own space: nothing the phone does moves it
    const view = M4.identity();
    if (anchored) {
      const r = test.fixedRotation || orientation.rot;
      const sx = front ? -1 : 1;
      for (let j = 0; j < 3; j++) {
        view[j * 4] = sx * r[j * 3];
        view[j * 4 + 1] = r[j * 3 + 1];
        view[j * 4 + 2] = sx * r[j * 3 + 2];
      }
    }
    // projection matching the lens, the crop on screen and the zoom; mirrored for the front camera
    const scale = Math.max(w / iw, h / ih);
    const f = (Math.max(iw, ih) / 2 / Math.tan((front ? FOV_FRONT : FOV_BACK) / 2)) * scale * zoom;
    const proj = new Float32Array(16);
    proj[0] = ((front ? -2 : 2) * f) / w;
    proj[5] = (2 * f) / h;
    proj[10] = -(FAR + NEAR) / (FAR - NEAR);
    proj[11] = -1;
    proj[14] = (-2 * FAR * NEAR) / (FAR - NEAR);
    engine.pxPerDp = w / canvas.clientWidth;
    if (background.hasFrame) engine.frame(view, proj, w, h);
    if (captureCb) finishCapture(w, h, null);
  }

  // ---------- zoom ----------

  function buildZoomChips() {
    const box = $("arZoom");
    box.textContent = "";
    box.hidden = mode === "xr";
    for (const z of ZOOMS[facing]) {
      const b = document.createElement("button");
      b.className = "zoom-chip" + (z === zoomTarget ? " on" : "");
      b.textContent = faNum(z) + "×";
      b.dataset.zoom = z;
      b.setAttribute("aria-label", "زوم " + faNum(z));
      b.onclick = () => setZoom(z);
      box.appendChild(b);
    }
  }

  function setZoom(z) {
    zoomTarget = z;
    for (const b of $("arZoom").children) b.classList.toggle("on", +b.dataset.zoom === z);
  }

  // ---------- front / back camera ----------

  async function flip() {
    if (!running || rec) return;
    if (engine.lineCount && !(await confirmDialog("دوربین عوض شود؟", "نقاشی فعلی پاک می‌شود.", "عوض کن", false))) return;
    engine.clear();
    if (mode === "xr") endXr();
    running = false;
    stopCamera();
    facing = facing === "user" ? "environment" : "user";
    const ok = await startSimple(null);
    if (!ok) {
      // this phone has only one camera: go back to it
      facing = facing === "user" ? "environment" : "user";
      $("arStart").hidden = true;
      await startSimple(null);
      toast("دوربین دیگری پیدا نشد");
    }
  }

  // ---------- full AR (WebXR) ----------

  /** Camera picture + drawing: in the room (turned by the rotation sensor), or fixed in the frame. */
  function applySimpleMode() {
    const front = facing === "user";
    const fixed = !anchored;
    engine.worldUp = new Float32Array(fixed ? [0, 1, 0] : [0, 0, 1]);
    engine.defaultDepth = front ? 0.45 : 1;
    engine.key = normalize3(new Float32Array(fixed ? [-0.35, 0.8, 0.5] : [0.35, -0.4, 1]));
    engine.surfaceDepth = null;
    engine.mirrored = front;
    updateModeChip();
    setHint(fixed ? HINT_FIXED : front ? HINT_FRONT : HINT_SIMPLE);
  }

  /** In the room (back camera: full WebXR AR where the browser has it) <-> fixed in the frame. */
  async function toggleAnchored() {
    if (!running || rec) return;
    const on = !anchored;
    if (engine.lineCount &&
      !(await confirmDialog(on ? "نقاشی به فضا بچسبد؟" : "نقاشی در کادر ثابت بماند؟", "نقاشی فعلی پاک می‌شود.", "عوض کن", false))) return;
    anchored = on;
    if (on && xrSupported && mode === "simple" && facing === "environment") {
      await enterXr(true);
      return;
    }
    if (!on && mode === "xr") {
      endXr();
      engine.clear();
      await startSimple(null);
    } else {
      engine.clear();
      applySimpleMode();
    }
    toast(on
      ? "نقاشی مثل یک چیز واقعی در فضا سر جایش می‌ماند"
      : "نقاشی در کادر ثابت می‌ماند و با تکان گوشی جابه‌جا نمی‌شود");
  }

  function updateModeChip() {
    const chip = $("arMode");
    if (!mode) {
      chip.textContent = "";
      return;
    }
    if (mode === "xr") chip.textContent = "چسبیده به فضا ▾";
    else if (!anchored) chip.textContent = "ثابت در کادر ▾";
    else if (facing === "user") chip.textContent = "AR سلفی ▾";
    else chip.textContent = "چسبیده به فضا (ساده) ▾";
    chip.classList.add("tap");
  }

  async function enterXr(confirmed = false) {
    if (mode !== "simple" || !xrSupported || facing !== "environment" || rec) return;
    if (!confirmed && engine.lineCount && !(await confirmDialog("رفتن به AR کامل؟", "نقاشی فعلی پاک می‌شود.", "برو", false))) return;
    try {
      const session = await navigator.xr.requestSession("immersive-ar", {
        requiredFeatures: ["local", "dom-overlay"],
        optionalFeatures: ["hit-test"],
        domOverlay: { root: $("arUi") },
      });
      running = false;
      cancelAnimationFrame(raf);
      stopCamera();
      engine.clear();
      await gl.makeXRCompatible();
      const layer = new XRWebGLLayer(session, gl, { alpha: true, antialias: true, depth: true });
      session.updateRenderState({ baseLayer: layer });
      const refSpace = await session.requestReferenceSpace("local");
      // offset: the drawing's room -> WebXR's (moved by jumps in the phone's position, see xrFrame)
      xr = { session, refSpace, layer, hitSource: null, hit: null, frame: 0, offset: [0, 0, 0], lastPos: null, lastTime: 0 };
      if (session.requestHitTestSourceForTransientInput) {
        session.requestHitTestSourceForTransientInput({ profile: "generic-touchscreen" })
          .then((s) => xr && (xr.hitSource = s), () => {});
      }
      session.addEventListener("end", () => {
        if (mode !== "xr") return;
        // back from full AR (system back button): continue in the room with the rotation sensor
        xr = null;
        document.documentElement.classList.remove("xr-active");
        engine.clear();
        if ($("ar").hidden) return;
        startSimple(null);
      });
      for (const el of document.querySelectorAll("#arUi button, #arUi input")) {
        el.addEventListener("beforexrselect", (e) => e.preventDefault());
      }
      mode = "xr";
      document.documentElement.classList.add("xr-active");
      engine.worldUp = new Float32Array([0, 1, 0]);
      engine.defaultDepth = 0.75;
      engine.key = normalize3(new Float32Array([0.3, 1, 0.45]));
      engine.surfaceDepth = xrSurfaceDepth;
      engine.mirrored = false;
      zoom = zoomTarget = 1;
      buildZoomChips();
      updateModeChip();
      setHint(HINT_SCAN);
      running = true;
      session.requestAnimationFrame(xrFrame);
    } catch (e) {
      console.warn("WebXR AR failed", e);
      toast("AR کامل روی این گوشی باز نشد؛ AR ساده ادامه دارد");
      if (mode !== "simple") startSimple(null);
      else {
        engine.clear();
        applySimpleMode();
      }
    }
  }

  function endXr() {
    if (!xr) return;
    const s = xr.session;
    xr = null;
    mode = null;
    document.documentElement.classList.remove("xr-active");
    s.end().catch(() => {});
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
    const sure = !!pose && !pose.emulatedPosition;
    let viewM, projM, vp;
    let xrView = null;
    if (pose && (sure || xr.last)) {
      // while only the turning is followed (a shake), the drawing is still shown where it was
      const view = pose.views[0];
      const v = layer.getViewport(view);
      vp = { x: v.x, y: v.y, width: v.width, height: v.height };
      xrView = view.transform.inverse.matrix;
      if (sure) {
        // a phone in the hand does not move this fast: WebXR lost the room and found it again
        // somewhere else. Moves like that are not followed, so the drawing never flies away.
        const p = view.transform.position;
        if (xr.lastPos) {
          const dt = Math.min(Math.max((time - xr.lastTime) / 1000, 0.005), 0.1);
          const dx = p.x - xr.lastPos[0], dy = p.y - xr.lastPos[1], dz = p.z - xr.lastPos[2];
          if (Math.hypot(dx, dy, dz) > XR_MAX_SPEED * dt + 0.015) {
            xr.offset[0] += dx;
            xr.offset[1] += dy;
            xr.offset[2] += dz;
          }
        }
        xr.lastPos = [p.x, p.y, p.z];
        xr.lastTime = time;
      }
      viewM = M4.multiply(new Float32Array(16), xrView, M4.translation(xr.offset[0], xr.offset[1], xr.offset[2]));
      projM = view.projectionMatrix;
      xr.last = { viewM: Float32Array.from(viewM), projM: Float32Array.from(projM), vp };
    } else if (!pose && xr.last) {
      // no pose at all for a moment: keep the last picture of the drawing rather than none
      ({ viewM, projM, vp } = xr.last);
    } else {
      setHint(HINT_SCAN);
      engine.lost();
      return;
    }
    if (sure) {
      if (hintText !== HINT_XR) setHint(HINT_XR);
    } else if (hintText !== HINT_SHAKE) setHint(HINT_SHAKE);
    gl.viewport(vp.x, vp.y, vp.width, vp.height);
    if (sure && xr.hitSource) {
      for (const r of frame.getHitTestResultsForTransientInput(xr.hitSource)) {
        if (!r.results.length) continue;
        const p = r.results[0].getPose(xr.refSpace);
        if (!p) continue;
        const t = p.transform.position;
        const eyeZ = xrView[2] * t.x + xrView[6] * t.y + xrView[10] * t.z + xrView[14];
        xr.hit = { depth: -eyeZ, frame: xr.frame };
        break;
      }
    }
    engine.pxPerDp = vp.width / window.innerWidth;
    engine.frame(viewM, projM, vp.width, vp.height);
    if (captureCb) finishCapture(vp.width, vp.height, true);
  }

  // ---------- photo ----------

  function capture(cb) {
    if (!running) return;
    captureCb = cb;
  }

  function takePhoto() {
    capture(savePhoto);
    const f = $("arFlash");
    f.classList.add("on");
    setTimeout(() => f.classList.remove("on"), 60);
  }

  /**
   * Reads the picture just drawn. In full AR the camera image belongs to the system, so the photo
   * shows the drawing on a dark background.
   */
  function finishCapture(w, h, inXr) {
    const cb = captureCb;
    captureCb = null;
    let fbo = null, rb = null, tex = null;
    try {
      if (inXr) {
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
        engine.tubes.draw(engine.strokes, engine.solids, engine.global, engine.globalScale, engine.viewM,
          engine.projM, engine.camPos, engine.key, engine.worldUp, minK, false);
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
      cb(c, !!inXr);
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

  async function targetNote() {
    let note = noteId && Store.get(noteId);
    if (!note) {
      note = Store.create("نقاشی AR");
      await Store.save(note);
      noteId = note.id;
    }
    return note;
  }

  async function showThumb(id) {
    const thumb = $("arThumb");
    thumb.src = await Store.thumbUrl(id);
    thumb.hidden = false;
  }

  async function savePhoto(c, noCamera) {
    try {
      const blob = await canvasToBlob(c, "image/jpeg", 0.92);
      const note = await targetNote();
      const id = await Store.addImage(note, blob);
      await showThumb(id);
      const nid = note.id;
      toast(noCamera ? "عکس نقاشی ذخیره شد (در AR کامل، تصویر دوربین در عکس نمی‌آید)" : "عکس در یادداشت‌ها ذخیره شد",
        "باز کردن یادداشت", () => App.openNoteFromAr(nid));
    } catch (e) {
      console.warn("save photo", e);
      toast("گرفتن عکس انجام نشد");
    }
  }

  // ---------- video ----------

  function videoType() {
    const types = ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
    for (const t of types) if (window.MediaRecorder && MediaRecorder.isTypeSupported(t)) return t;
    return "";
  }

  async function startRecording() {
    if (!running || rec) return;
    if (mode === "xr") {
      toast("در AR کامل ضبط ویدیو ممکن نیست؛ از ضبط صفحهٔ گوشی استفاده کن یا به AR ساده برگرد");
      return;
    }
    if (!window.MediaRecorder || !canvas.captureStream) {
      toast("این مرورگر ضبط ویدیو ندارد");
      return;
    }
    // sound from the microphone, if allowed (asked once)
    if (!askedMic) {
      askedMic = true;
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        mic = s.getAudioTracks()[0] || null;
      } catch (_) {
        mic = null;
      }
    }
    const out = canvas.captureStream(30);
    if (mic && mic.readyState === "live") out.addTrack(mic);
    const type = videoType();
    let recorder;
    try {
      recorder = new MediaRecorder(out, { mimeType: type || undefined, videoBitsPerSecond: 8_000_000 });
    } catch (e) {
      console.warn("recorder", e);
      toast("ضبط ویدیو شروع نشد");
      return;
    }
    const chunks = [];
    recorder.ondataavailable = (e) => e.data && e.data.size && chunks.push(e.data);
    recorder.start(500);
    const started = performance.now();
    const chip = $("arRec");
    const tick = () => {
      const s = Math.floor((performance.now() - started) / 1000);
      chip.textContent = "● " + faNum(String(Math.floor(s / 60)).padStart(2, "0")) + ":" + faNum(String(s % 60).padStart(2, "0"));
    };
    tick();
    rec = { recorder, chunks, type, started, poster: null, timer: setInterval(tick, 500) };
    chip.hidden = false;
    $("arShutter").classList.add("recording");
    $("arShutter").setAttribute("aria-label", "پایان ضبط");
    $("arUi").classList.add("recording");
  }

  /** Stops the video; it is saved into the note, with its last frame as the cover picture. */
  function stopRecording() {
    if (!rec) return;
    const r = rec;
    rec = null;
    clearInterval(r.timer);
    $("arRec").hidden = true;
    $("arShutter").classList.remove("recording");
    $("arShutter").setAttribute("aria-label", "شروع ضبط ویدیو");
    $("arUi").classList.remove("recording");
    let done = false;
    const stop = () => {
      if (done) return;
      done = true;
      try {
        r.recorder.stop();
      } catch (_) { /* already stopped */ }
    };
    r.recorder.onstop = async () => {
      const type = (r.recorder.mimeType || r.type || "video/webm").split(";")[0];
      await saveVideo(new Blob(r.chunks, { type }), r.poster || null);
    };
    if (running) {
      capture((c) => {
        r.poster = c;
        stop();
      });
      setTimeout(stop, 400); // no frame came (screen hidden)
    } else stop();
  }

  async function saveVideo(blob, posterCanvas) {
    try {
      if (!blob.size) throw new Error("empty video");
      const poster = posterCanvas ? await canvasToBlob(posterCanvas, "image/jpeg", 0.85) : null;
      const note = await targetNote();
      const id = await Store.addVideo(note, blob, poster);
      if (!$("ar").hidden) await showThumb(id);
      const nid = note.id;
      toast("ویدیو در یادداشت‌ها ذخیره شد", "باز کردن یادداشت", () => App.openNoteFromAr(nid));
    } catch (e) {
      console.warn("save video", e);
      toast("ذخیره ویدیو انجام نشد");
    }
  }

  function setCaptureMode(m) {
    if (rec) return;
    captureMode = m;
    for (const b of document.querySelectorAll("#arCapMode button")) b.classList.toggle("on", b.dataset.mode === m);
    const sh = $("arShutter");
    sh.classList.toggle("video", m === "video");
    sh.setAttribute("aria-label", m === "video" ? "شروع ضبط ویدیو" : "عکس گرفتن");
  }

  function shutter() {
    if (captureMode === "photo") takePhoto();
    else if (rec) stopRecording();
    else startRecording();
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
        // in a mirror, dragging right turns the drawing the way it looks
        const dx = (lastC[0] - c0[0]) * k * (engine.mirrored ? -1 : 1);
        engine.two(dx, (lastC[1] - c0[1]) * k, ratio);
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
    if (rec) stopRecording();
    running = false;
    cancelAnimationFrame(raf);
    clearTimeout(tipTimer);
    tipTimer = 0;
    captureCb = null;
    pointers.clear();
    endXr();
    stopCamera();
    if (mic) mic.stop();
    mic = null;
    askedMic = false;
    if (orientation) orientation.stop();
    orientation = null;
    if (engine) engine.clear();
    showOffscreen(false, 0);
    mode = null;
    anchored = true;
  }

  function init() {
    bindTouch();
    $("arAllow").onclick = () => start();
    $("arCancel").onclick = () => App.back();
    $("arClose").onclick = () => App.back();
    $("arFlip").onclick = () => flip();
    $("arMode").onclick = () => toggleAnchored();
    $("arUndo").onclick = () => engine && engine.undo();
    $("arRecenter").onclick = () => engine && engine.recenter();
    $("arArrow").onclick = () => engine && engine.recenter();
    $("arClear").onclick = async () => {
      if (!engine || !engine.lineCount) return;
      if (await confirmDialog("همه نقاشی پاک شود؟", "", "پاک کردن همه", true)) engine.clear();
    };
    $("arShutter").onclick = shutter;
    for (const b of document.querySelectorAll("#arCapMode button")) b.onclick = () => setCaptureMode(b.dataset.mode);
    $("arThumb").onclick = () => noteId && App.openNoteFromAr(noteId);
    colorDots($("arColors"), AR_COLORS, color, (c) => {
      color = c;
      applyPen();
    });
    const styleButtons = document.querySelectorAll("#arSide [data-style]");
    for (const b of styleButtons) {
      b.classList.toggle("on", b.dataset.style === style);
      b.onclick = () => {
        style = b.dataset.style;
        styleButtons.forEach((x) => x.classList.toggle("on", x === b));
        applyPen();
      };
    }
    $("arFill").classList.toggle("on", fill);
    $("arFill").onclick = () => {
      fill = !fill;
      $("arFill").classList.toggle("on", fill);
      applyPen();
      toast(fill ? "شکل‌های بسته حجم سه‌بعدی می‌گیرند" : "شکل‌های بسته فقط خط دور می‌مانند");
    };
    $("arSize").value = Math.round(size * 100);
    $("arSize").oninput = (e) => {
      size = e.target.value / 100;
      applyPen();
    };
    applyPen();
  }

  return {
    init, open, close, start,
    /** For automated tests. */
    test,
    get engine() { return engine; },
    get mode() { return mode; },
    get facing() { return facing; },
    get anchored() { return anchored; },
    get zoom() { return zoom; },
    get recording() { return !!rec; },
    get cameraLive() { return !!(background && background.hasFrame); },
    get offscreen() { return !!(engine && engine.offscreen); },
  };
})();
