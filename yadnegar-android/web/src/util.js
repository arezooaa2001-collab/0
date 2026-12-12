// ===================== util.js: small helpers shared by every screen =====================

const $ = (id) => document.getElementById(id);

const NOTE_COLORS = 10;
const DRAW_COLORS = [
  "#1C1B1F", "#FFFFFF", "#8E8E93", "#F44336", "#FF9800", "#FFEB3B", "#8BC34A", "#4CAF50",
  "#009688", "#00BCD4", "#2196F3", "#3F51B5", "#9C27B0", "#E91E63", "#795548",
];
const AR_COLORS = [
  "#FFFFFF", "#FFEB3B", "#FF9800", "#FF3B30", "#FF2D95", "#AF52DE", "#5856D6", "#0A84FF",
  "#32D7F0", "#34C759", "#1C1B1F",
];

const faNum = (n) => Number(n).toLocaleString("fa-IR");

function formatDate(ms) {
  const d = new Date(ms);
  const now = new Date();
  const time = d.toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === now.toDateString()) return time;
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return "دیروز " + time;
  const opts = { day: "numeric", month: "long" };
  if (d.getFullYear() !== now.getFullYear()) opts.year = "numeric";
  return d.toLocaleDateString("fa-IR", opts);
}

/** Row of round colour buttons; calls pick(color) when one is tapped. */
function colorDots(container, colors, selected, pick, labels) {
  container.textContent = "";
  colors.forEach((c, i) => {
    const b = document.createElement("button");
    b.className = "dot" + (c === selected ? " on" : "");
    b.style.background = c;
    b.setAttribute("aria-label", labels ? labels[i] : c);
    b.dataset.color = c;
    b.addEventListener("click", () => {
      container.querySelectorAll(".dot").forEach((d) => d.classList.toggle("on", d === b));
      pick(c, i);
    });
    container.appendChild(b);
  });
}

// ---------- toast ----------
let toastTimer = 0;
function toast(text, action, onAction) {
  const t = $("toast");
  $("toastText").textContent = text;
  const btn = $("toastAction");
  btn.hidden = !action;
  btn.textContent = action || "";
  btn.onclick = () => {
    t.hidden = true;
    onAction && onAction();
  };
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), action ? 5000 : 2800);
}

// ---------- dialog ----------
/** Shows a dialog; resolves with the value of the button pressed (or null when dismissed). */
function dialog(title, text, buttons) {
  return new Promise((resolve) => {
    const bg = $("dialogBg");
    $("dlgTitle").textContent = title;
    $("dlgText").textContent = text || "";
    $("dlgText").hidden = !text;
    const box = $("dlgActions");
    box.textContent = "";
    const done = (v) => {
      bg.hidden = true;
      bg.onclick = null;
      resolve(v);
    };
    for (const b of buttons) {
      const el = document.createElement("button");
      el.className = "btn " + (b.cls || "text");
      el.textContent = b.text;
      el.onclick = (e) => {
        e.stopPropagation();
        done(b.value);
      };
      box.appendChild(el);
    }
    bg.onclick = (e) => e.target === bg && done(null);
    bg.hidden = false;
  });
}

const confirmDialog = (title, text, okText, danger) =>
  dialog(title, text, [
    { text: "انصراف", value: false },
    { text: okText, value: true, cls: danger ? "danger" : "primary" },
  ]);

// ---------- popup (menu / colour picker) next to a button ----------
function popup(anchor, fill) {
  const bg = $("sheetBg");
  const p = $("popup");
  p.textContent = "";
  const close = () => {
    p.hidden = true;
    bg.hidden = true;
  };
  fill(p, close);
  p.hidden = false;
  bg.hidden = false;
  bg.onclick = close;
  const r = anchor.getBoundingClientRect();
  const w = p.offsetWidth;
  let left = r.left + r.width / 2 - w / 2;
  left = Math.max(8, Math.min(window.innerWidth - w - 8, left));
  p.style.left = left + "px";
  p.style.top = r.bottom + 4 + "px";
  return close;
}

// ---------- blobs ----------
const canvasToBlob = (canvas, type = "image/png", q) =>
  new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), type, q));

function downloadBlob(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 20000);
}

function blobToDataUrl(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
}

async function dataUrlToBlob(url) {
  return (await fetch(url)).blob();
}

function loadImage(src) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = src;
  });
}

// ---------- 4x4 matrices (column major, like WebGL) ----------
const M4 = {
  identity(out = new Float32Array(16)) {
    out.fill(0);
    out[0] = out[5] = out[10] = out[15] = 1;
    return out;
  },
  multiply(out, a, b) {
    const r = new Float32Array(16);
    for (let c = 0; c < 4; c++)
      for (let rr = 0; rr < 4; rr++) {
        let s = 0;
        for (let k = 0; k < 4; k++) s += a[k * 4 + rr] * b[c * 4 + k];
        r[c * 4 + rr] = s;
      }
    out.set(r);
    return out;
  },
  invert(out, m) {
    const inv = new Float32Array(16);
    inv[0] = m[5] * m[10] * m[15] - m[5] * m[11] * m[14] - m[9] * m[6] * m[15] + m[9] * m[7] * m[14] + m[13] * m[6] * m[11] - m[13] * m[7] * m[10];
    inv[4] = -m[4] * m[10] * m[15] + m[4] * m[11] * m[14] + m[8] * m[6] * m[15] - m[8] * m[7] * m[14] - m[12] * m[6] * m[11] + m[12] * m[7] * m[10];
    inv[8] = m[4] * m[9] * m[15] - m[4] * m[11] * m[13] - m[8] * m[5] * m[15] + m[8] * m[7] * m[13] + m[12] * m[5] * m[11] - m[12] * m[7] * m[9];
    inv[12] = -m[4] * m[9] * m[14] + m[4] * m[10] * m[13] + m[8] * m[5] * m[14] - m[8] * m[6] * m[13] - m[12] * m[5] * m[10] + m[12] * m[6] * m[9];
    inv[1] = -m[1] * m[10] * m[15] + m[1] * m[11] * m[14] + m[9] * m[2] * m[15] - m[9] * m[3] * m[14] - m[13] * m[2] * m[11] + m[13] * m[3] * m[10];
    inv[5] = m[0] * m[10] * m[15] - m[0] * m[11] * m[14] - m[8] * m[2] * m[15] + m[8] * m[3] * m[14] + m[12] * m[2] * m[11] - m[12] * m[3] * m[10];
    inv[9] = -m[0] * m[9] * m[15] + m[0] * m[11] * m[13] + m[8] * m[1] * m[15] - m[8] * m[3] * m[13] - m[12] * m[1] * m[11] + m[12] * m[3] * m[9];
    inv[13] = m[0] * m[9] * m[14] - m[0] * m[10] * m[13] - m[8] * m[1] * m[14] + m[8] * m[2] * m[13] + m[12] * m[1] * m[10] - m[12] * m[2] * m[9];
    inv[2] = m[1] * m[6] * m[15] - m[1] * m[7] * m[14] - m[5] * m[2] * m[15] + m[5] * m[3] * m[14] + m[13] * m[2] * m[7] - m[13] * m[3] * m[6];
    inv[6] = -m[0] * m[6] * m[15] + m[0] * m[7] * m[14] + m[4] * m[2] * m[15] - m[4] * m[3] * m[14] - m[12] * m[2] * m[7] + m[12] * m[3] * m[6];
    inv[10] = m[0] * m[5] * m[15] - m[0] * m[7] * m[13] - m[4] * m[1] * m[15] + m[4] * m[3] * m[13] + m[12] * m[1] * m[7] - m[12] * m[3] * m[5];
    inv[14] = -m[0] * m[5] * m[14] + m[0] * m[6] * m[13] + m[4] * m[1] * m[14] - m[4] * m[2] * m[13] - m[12] * m[1] * m[6] + m[12] * m[2] * m[5];
    inv[3] = -m[1] * m[6] * m[11] + m[1] * m[7] * m[10] + m[5] * m[2] * m[11] - m[5] * m[3] * m[10] - m[9] * m[2] * m[7] + m[9] * m[3] * m[6];
    inv[7] = m[0] * m[6] * m[11] - m[0] * m[7] * m[10] - m[4] * m[2] * m[11] + m[4] * m[3] * m[10] + m[8] * m[2] * m[7] - m[8] * m[3] * m[6];
    inv[11] = -m[0] * m[5] * m[11] + m[0] * m[7] * m[9] + m[4] * m[1] * m[11] - m[4] * m[3] * m[9] - m[8] * m[1] * m[7] + m[8] * m[3] * m[5];
    inv[15] = m[0] * m[5] * m[10] - m[0] * m[6] * m[9] - m[4] * m[1] * m[10] + m[4] * m[2] * m[9] + m[8] * m[1] * m[6] - m[8] * m[2] * m[5];
    let det = m[0] * inv[0] + m[1] * inv[4] + m[2] * inv[8] + m[3] * inv[12];
    if (Math.abs(det) < 1e-12) return M4.identity(out);
    det = 1 / det;
    for (let i = 0; i < 16; i++) out[i] = inv[i] * det;
    return out;
  },
  /** out = m * (x, y, z, w) */
  transform(m, x, y, z, w = 1) {
    return [
      m[0] * x + m[4] * y + m[8] * z + m[12] * w,
      m[1] * x + m[5] * y + m[9] * z + m[13] * w,
      m[2] * x + m[6] * y + m[10] * z + m[14] * w,
      m[3] * x + m[7] * y + m[11] * z + m[15] * w,
    ];
  },
  translation(x, y, z) {
    const m = M4.identity();
    m[12] = x;
    m[13] = y;
    m[14] = z;
    return m;
  },
  scaling(k) {
    const m = M4.identity();
    m[0] = m[5] = m[10] = k;
    return m;
  },
  /** Rotation by deg degrees around axis (x, y, z). */
  rotation(deg, x, y, z) {
    const m = M4.identity();
    const len = Math.hypot(x, y, z);
    if (len < 1e-9) return m;
    x /= len;
    y /= len;
    z /= len;
    const a = (deg * Math.PI) / 180;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const t = 1 - c;
    m[0] = x * x * t + c;
    m[1] = y * x * t + z * s;
    m[2] = x * z * t - y * s;
    m[4] = x * y * t - z * s;
    m[5] = y * y * t + c;
    m[6] = y * z * t + x * s;
    m[8] = x * z * t + y * s;
    m[9] = y * z * t - x * s;
    m[10] = z * z * t + c;
    return m;
  },
};

function normalize3(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  v[0] /= l;
  v[1] /= l;
  v[2] /= l;
  return v;
}

function hsvToRgb(h, s, v) {
  h = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [r + m, g + m, b + m];
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
