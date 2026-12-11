// ===================== tubes.js: lines drawn in the air as solid 3D tubes =====================
// Same geometry and shading as the Android app (Stroke3D.kt / TubeRenderer.kt).

const SIDES = 12;
const CAP = 4;
const FLOATS = 9;
const MAX_POINTS = 600;
const MAX_RINGS = MAX_POINTS + 2 * CAP;
const RAINBOW_RADII = 70;
const COS = Array.from({ length: SIDES }, (_, i) => Math.cos((2 * Math.PI * i) / SIDES));
const SIN = Array.from({ length: SIDES }, (_, i) => Math.sin((2 * Math.PI * i) / SIDES));

/**
 * One piece of a line drawn in the air. Long lines are split into pieces of the same group so
 * each mesh stays small (16-bit indices).
 */
class Stroke3D {
  constructor(group, color, style, radius, lengthOffset = 0) {
    this.group = group;
    this.color = color;
    this.style = style;
    this.radius = radius;
    this.pts = new Float32Array(64 * 3);
    this.lens = new Float32Array(64);
    this.count = 0;
    this.length = lengthOffset;
    this.startedAt = performance.now();
    this.sum = [0, 0, 0];
    this.vbo = null;
    this.ringCount = 0;
    this.dirty = true;
  }

  get isFull() {
    return this.count >= MAX_POINTS;
  }

  x(i) { return this.pts[i * 3]; }
  y(i) { return this.pts[i * 3 + 1]; }
  z(i) { return this.pts[i * 3 + 2]; }

  add(x, y, z) {
    if (this.count === this.lens.length) {
      const p = new Float32Array(this.pts.length * 2);
      p.set(this.pts);
      this.pts = p;
      const l = new Float32Array(this.lens.length * 2);
      l.set(this.lens);
      this.lens = l;
    }
    const pts = this.pts;
    if (this.count > 0) {
      const i = (this.count - 1) * 3;
      this.length += Math.hypot(x - pts[i], y - pts[i + 1], z - pts[i + 2]);
    }
    const o = this.count * 3;
    pts[o] = x;
    pts[o + 1] = y;
    pts[o + 2] = z;
    this.lens[this.count] = this.length;
    this.count++;
    this.sum[0] += x;
    this.sum[1] += y;
    this.sum[2] += z;
    this.dirty = true;
  }

  /** Adds a point at least minStep from the last one, filling gaps longer than maxStep. */
  extendTo(x, y, z, minStep, maxStep) {
    if (this.count === 0) {
      this.add(x, y, z);
      return true;
    }
    const i = (this.count - 1) * 3;
    const lx = this.pts[i], ly = this.pts[i + 1], lz = this.pts[i + 2];
    const dx = x - lx, dy = y - ly, dz = z - lz;
    const d = Math.hypot(dx, dy, dz);
    if (d < minStep) return false;
    const steps = Math.min(Math.floor(d / maxStep), 64);
    for (let k = 1; k <= steps; k++) {
      if (this.isFull) return true;
      const f = k / (steps + 1);
      this.add(lx + dx * f, ly + dy * f, lz + dz * f);
    }
    if (!this.isFull) this.add(x, y, z);
    return true;
  }

  /**
   * Rings of SIDES vertices around each point plus a half-sphere cap at each end. Each vertex is
   * centre (3), outward normal (3) and colour (3); the shader puts it at centre + normal * radius.
   */
  buildMesh() {
    const n = this.count;
    const pts = this.pts;
    const rings = n + 2 * CAP;
    this.ringCount = rings;
    const out = new Float32Array(rings * SIDES * FLOATS);
    if (n === 0) return out;
    const tan = new Float32Array(n * 3);
    const nor = new Float32Array(n * 3);
    const bin = new Float32Array(n * 3);

    let px = 1, py = 0, pz = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.max(i - 1, 0) * 3;
      const c = Math.min(i + 1, n - 1) * 3;
      let tx = pts[c] - pts[a], ty = pts[c + 1] - pts[a + 1], tz = pts[c + 2] - pts[a + 2];
      const len = Math.hypot(tx, ty, tz);
      if (len > 1e-7) {
        tx /= len; ty /= len; tz /= len;
      } else {
        tx = px; ty = py; tz = pz;
      }
      tan[i * 3] = tx; tan[i * 3 + 1] = ty; tan[i * 3 + 2] = tz;
      px = tx; py = ty; pz = tz;
    }

    // rotation-minimising frames, so the tube does not twist
    for (let i = 0; i < n; i++) {
      const o = i * 3;
      const tx = tan[o], ty = tan[o + 1], tz = tan[o + 2];
      let nx, ny, nz;
      if (i === 0) {
        if (Math.abs(tx) < 0.9) { nx = 1; ny = 0; nz = 0; } else { nx = 0; ny = 1; nz = 0; }
      } else {
        nx = nor[o - 3]; ny = nor[o - 2]; nz = nor[o - 1];
      }
      let dot = nx * tx + ny * ty + nz * tz;
      nx -= tx * dot; ny -= ty * dot; nz -= tz * dot;
      let len = Math.hypot(nx, ny, nz);
      if (len < 1e-4) {
        if (Math.abs(tx) < 0.9) { nx = 1; ny = 0; nz = 0; } else { nx = 0; ny = 1; nz = 0; }
        dot = nx * tx + ny * ty + nz * tz;
        nx -= tx * dot; ny -= ty * dot; nz -= tz * dot;
        len = Math.hypot(nx, ny, nz);
      }
      nx /= len; ny /= len; nz /= len;
      nor[o] = nx; nor[o + 1] = ny; nor[o + 2] = nz;
      bin[o] = ty * nz - tz * ny;
      bin[o + 1] = tz * nx - tx * nz;
      bin[o + 2] = tx * ny - ty * nx;
    }

    const base = this.color;
    const rainbow = this.style === "rainbow";
    let w = 0;
    const ring = (i, axial, radial) => {
      const o = i * 3;
      let col = base;
      if (rainbow) col = hsvToRgb((this.lens[i] / (this.radius * RAINBOW_RADII)) * 360, 0.85, 1);
      for (let k = 0; k < SIDES; k++) {
        const ca = COS[k] * radial;
        const sa = SIN[k] * radial;
        out[w++] = pts[o];
        out[w++] = pts[o + 1];
        out[w++] = pts[o + 2];
        out[w++] = nor[o] * ca + bin[o] * sa + tan[o] * axial;
        out[w++] = nor[o + 1] * ca + bin[o + 1] * sa + tan[o + 1] * axial;
        out[w++] = nor[o + 2] * ca + bin[o + 2] * sa + tan[o + 2] * axial;
        out[w++] = col[0];
        out[w++] = col[1];
        out[w++] = col[2];
      }
    };
    for (let j = 0; j < CAP; j++) {
      const phi = (j * (Math.PI / 2)) / CAP;
      ring(0, -Math.cos(phi), Math.sin(phi));
    }
    for (let i = 0; i < n; i++) ring(i, 0, 1);
    for (let j = CAP - 1; j >= 0; j--) {
      const phi = (j * (Math.PI / 2)) / CAP;
      ring(n - 1, Math.cos(phi), Math.sin(phi));
    }
    return out;
  }
}

function glProgram(gl, vs, fs) {
  const sh = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}

/** Draws the tubes: glossy lit paint, or a white-hot core in a soft glow for neon. */
class TubeRenderer {
  constructor(gl) {
    this.gl = gl;
    const p = (this.program = glProgram(gl, TubeRenderer.VS, TubeRenderer.FS));
    this.a = {};
    for (const n of ["a_Center", "a_Normal", "a_Color"]) this.a[n] = gl.getAttribLocation(p, n);
    this.u = {};
    for (const n of ["u_Model", "u_View", "u_Proj", "u_Radius", "u_MinK", "u_Inflate", "u_Mode",
      "u_Glow", "u_GlowPow", "u_CamPos", "u_Key", "u_Up"]) this.u[n] = gl.getUniformLocation(p, n);
    const idx = new Uint16Array((MAX_RINGS - 1) * SIDES * 6);
    let o = 0;
    for (let i = 0; i < MAX_RINGS - 1; i++)
      for (let k = 0; k < SIDES; k++) {
        const a = i * SIDES + k;
        const b = i * SIDES + ((k + 1) % SIDES);
        const c = (i + 1) * SIDES + k;
        const d = (i + 1) * SIDES + ((k + 1) % SIDES);
        idx[o++] = a; idx[o++] = b; idx[o++] = c;
        idx[o++] = c; idx[o++] = b; idx[o++] = d;
      }
    this.ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
  }

  /**
   * Draws tubes and filled shapes. mirrored: the picture is flipped like a mirror (front
   * camera), which turns the triangles around on screen.
   */
  draw(strokes, solids, model, scale, view, proj, camPos, key, up, minK, mirrored = false) {
    if (!strokes.length && !solids.length) return;
    const gl = this.gl;
    const u = this.u;
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.frontFace(mirrored ? gl.CW : gl.CCW);
    gl.disable(gl.BLEND);
    gl.useProgram(this.program);
    gl.uniformMatrix4fv(u.u_View, false, view);
    gl.uniformMatrix4fv(u.u_Proj, false, proj);
    gl.uniform3fv(u.u_CamPos, camPos);
    gl.uniform3fv(u.u_Key, key);
    gl.uniform3fv(u.u_Up, up);
    const a = this.a;
    gl.enableVertexAttribArray(a.a_Center);
    gl.enableVertexAttribArray(a.a_Normal);
    gl.enableVertexAttribArray(a.a_Color);

    // solid paint (and the bright core of neon)
    gl.uniformMatrix4fv(u.u_Model, false, model);
    gl.uniform1f(u.u_MinK, minK);
    gl.uniform1f(u.u_Inflate, 1);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    for (const s of strokes) {
      if (!this.prepare(s, scale)) continue;
      gl.uniform1f(u.u_Mode, s.style === "neon" ? 1 : 0);
      this.elements(s);
    }
    gl.uniform1f(u.u_MinK, 0);
    gl.uniform1f(u.u_Radius, 0);
    for (const s of solids) {
      this.prepareSolid(s, model);
      gl.uniform1f(u.u_Mode, s.style === "neon" ? 1 : 0);
      gl.drawElements(gl.TRIANGLES, s.idx.length, gl.UNSIGNED_SHORT, 0);
    }

    // neon glow: two soft shells added on top of the picture (alpha untouched)
    if (strokes.some((s) => s.style === "neon") || solids.some((s) => s.style === "neon")) {
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
      gl.uniform1f(u.u_Mode, 2);
      const shells = (draw) => {
        gl.uniform1f(u.u_Inflate, 2.1);
        gl.uniform1f(u.u_Glow, 0.55);
        gl.uniform1f(u.u_GlowPow, 1.4);
        draw();
        gl.uniform1f(u.u_Inflate, 3.7);
        gl.uniform1f(u.u_Glow, 0.22);
        gl.uniform1f(u.u_GlowPow, 2.2);
        draw();
      };
      gl.uniformMatrix4fv(u.u_Model, false, model);
      gl.uniform1f(u.u_MinK, minK);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
      for (const s of strokes) {
        if (s.style === "neon" && this.prepare(s, scale)) shells(() => this.elements(s));
      }
      gl.uniform1f(u.u_MinK, 0);
      for (const s of solids) {
        if (s.style !== "neon") continue;
        this.prepareSolid(s, model);
        gl.uniform1f(u.u_Radius, s.size * 0.05 * scale);
        shells(() => gl.drawElements(gl.TRIANGLES, s.idx.length, gl.UNSIGNED_SHORT, 0));
      }
    }
    gl.disableVertexAttribArray(a.a_Center);
    gl.disableVertexAttribArray(a.a_Normal);
    gl.disableVertexAttribArray(a.a_Color);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.frontFace(gl.CCW);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.DEPTH_TEST);
  }

  prepare(s, scale) {
    if (s.count === 0) return false;
    const gl = this.gl;
    if (!s.vbo) s.vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, s.vbo);
    if (s.dirty) {
      gl.bufferData(gl.ARRAY_BUFFER, s.buildMesh(), gl.DYNAMIC_DRAW);
      s.dirty = false;
    }
    gl.uniform1f(this.u.u_Radius, s.radius * scale);
    this.pointers();
    return true;
  }

  /** Binds a filled shape; while it puffs up it is squashed towards its flat outline. */
  prepareSolid(s, model) {
    const gl = this.gl;
    if (!s.vbo) {
      s.vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, s.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, s.verts, gl.STATIC_DRAW);
      s.ibo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, s.ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, s.idx, gl.STATIC_DRAW);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, s.vbo);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, s.ibo);
    const g = s.growth;
    if (g < 1) {
      // M = T(c) (I + (g - 1) n n^T) T(-c)
      const n = s.normal, c = s.center, k = g - 1;
      const sq = M4.identity();
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) sq[j * 4 + i] += k * n[i] * n[j];
      const dot = n[0] * c[0] + n[1] * c[1] + n[2] * c[2];
      for (let i = 0; i < 3; i++) sq[12 + i] = -k * n[i] * dot;
      gl.uniformMatrix4fv(this.u.u_Model, false, M4.multiply(new Float32Array(16), model, sq));
    } else gl.uniformMatrix4fv(this.u.u_Model, false, model);
    this.pointers();
  }

  pointers() {
    const gl = this.gl;
    const stride = FLOATS * 4;
    gl.vertexAttribPointer(this.a.a_Center, 3, gl.FLOAT, false, stride, 0);
    gl.vertexAttribPointer(this.a.a_Normal, 3, gl.FLOAT, false, stride, 12);
    gl.vertexAttribPointer(this.a.a_Color, 3, gl.FLOAT, false, stride, 24);
  }

  elements(s) {
    const n = (s.ringCount - 1) * SIDES * 6;
    if (n > 0) this.gl.drawElements(this.gl.TRIANGLES, n, this.gl.UNSIGNED_SHORT, 0);
  }

  release(s) {
    if (s.vbo) this.gl.deleteBuffer(s.vbo);
    if (s.ibo) this.gl.deleteBuffer(s.ibo);
    s.vbo = null;
    s.ibo = null;
  }
}

TubeRenderer.VS = `
uniform mat4 u_Model;
uniform mat4 u_View;
uniform mat4 u_Proj;
uniform float u_Radius;
uniform float u_MinK;
uniform float u_Inflate;
attribute vec3 a_Center;
attribute vec3 a_Normal;
attribute vec3 a_Color;
varying vec3 v_N;
varying vec3 v_W;
varying vec3 v_Color;
void main() {
  vec4 c = u_Model * vec4(a_Center, 1.0);
  vec3 n = normalize((u_Model * vec4(a_Normal, 0.0)).xyz);
  float depth = max(-(u_View * c).z, 0.001);
  float r = max(u_Radius, u_MinK * depth) * u_Inflate;
  vec3 w = c.xyz + n * r;
  v_N = n;
  v_W = w;
  v_Color = a_Color;
  gl_Position = u_Proj * (u_View * vec4(w, 1.0));
}`;

TubeRenderer.FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform float u_Mode;
uniform float u_Glow;
uniform float u_GlowPow;
uniform vec3 u_CamPos;
uniform vec3 u_Key;
uniform vec3 u_Up;
varying vec3 v_N;
varying vec3 v_W;
varying vec3 v_Color;
void main() {
  vec3 N = normalize(v_N);
  vec3 V = normalize(u_CamPos - v_W);
  float facing = clamp(dot(N, V), 0.0, 1.0);
  if (u_Mode > 1.5) {
    float g = pow(facing, u_GlowPow) * u_Glow;
    gl_FragColor = vec4(v_Color * g, 0.0);
    return;
  }
  if (u_Mode > 0.5) {
    // neon: a glowing glass tube, white-hot in the middle, deep colour at the sides
    float core = pow(facing, 2.5);
    vec3 c = mix(v_Color * 0.8, vec3(1.0), 0.12 + 0.78 * core);
    vec3 H = normalize(u_Key + V);
    float spec = pow(max(dot(N, H), 0.0), 60.0) * 0.55;
    c = c * (0.78 + 0.22 * max(dot(N, u_Key), 0.0)) + vec3(spec);
    gl_FragColor = vec4(c, 1.0);
    return;
  }
  vec3 albedo = v_Color * v_Color;
  float hemi = dot(N, u_Up) * 0.5 + 0.5;
  vec3 ambient = mix(vec3(0.10, 0.10, 0.11), vec3(0.38, 0.40, 0.44), hemi);
  float diff = max(dot(N, u_Key), 0.0);
  vec3 H = normalize(u_Key + V);
  float spec = pow(max(dot(N, H), 0.0), 70.0) * 0.75;
  float sheen = pow(facing, 14.0) * 0.12;
  float rim = pow(1.0 - facing, 3.0) * 0.30;
  vec3 lit = albedo * (ambient + diff * 0.95 + facing * 0.28)
      + vec3(spec + sheen) + rim * (albedo * 0.7 + 0.06);
  lit = lit * 1.3 / (1.0 + lit * 0.3);
  gl_FragColor = vec4(sqrt(lit), 1.0);
}`;
