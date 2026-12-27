// Zoomed photos from the camera's full-resolution still (Android app).
// The video stream the page sees is about 2 MP; the camera's still is its full sensor (e.g.
// 16 MP on a Galaxy A71), so the zoomed part of the picture has several times more real pixels.
// The still is taken a moment after the shutter press, so the zoomed spot is found in it again by
// matching the area the camera saw at the press (normalized cross-correlation), which also
// catches any small turn of the phone in between.

// `still`: ImageBitmap in the sensor's orientation; `rot`: clockwise turn that makes it upright;
// `front`: front camera (the still may be mirrored compared with the stream);
// `cx`: { canvas, rect, crop, vw, vh, hw } — the stream area around the zoomed part at the press.
// Returns { rot, flip, rect } (rect = the zoomed part in upright still pixels) or null.
export function alignStill(still, rot, front, cx) {
  const T = grayOf(cx.canvas, cx.canvas.width, cx.canvas.height);
  if (!T) return null;
  const textured = std(T.g) > 6;
  const pyramid = buildPyramid(still);
  const cands = [];
  for (const dr of [0, 180, 90, 270]) for (const flip of front ? [false, true] : [false]) cands.push({ rot: (rot + dr) % 360, flip, prior: dr === 0 && !flip });
  let best = null;
  let prior = null;
  const T2 = halfGray(T);
  for (const c of cands) {
    const scales = c.prior ? [1, 0.95, 1.05, 0.9, 1.1] : [1];
    for (const k of scales) {
      const r = matchCandidate(pyramid, still, c, k, cx, T, T2);
      if (!r) continue;
      if (c.prior && k === 1) prior = r;
      if (!best || r.score > best.score) best = r;
    }
  }
  if (!best) return null;
  // Keep the expected orientation unless another one is clearly better.
  if (prior && best !== prior && !(best.c.prior) && best.score < prior.score + 0.1) best = prior;
  if (best.score < 0.5) {
    // A plain, textureless view cannot be matched: trust the expected position then.
    if (!textured && prior) best = { ...prior, ctx: prior.expected };
    else return null;
  }
  const { ctx } = best;
  const cr = cx.crop;
  const rect = {
    x: ctx.x + ((cr.x - cx.rect.x) / cx.rect.w) * ctx.w,
    y: ctx.y + ((cr.y - cx.rect.y) / cx.rect.h) * ctx.h,
    w: (cr.w / cx.rect.w) * ctx.w,
    h: (cr.h / cx.rect.h) * ctx.h,
  };
  return { rot: best.c.rot, flip: best.c.flip, rect, score: best.score };
}

// The given part (upright still pixels) of the still, upright, at the still's full resolution.
export function cropRotated(still, rot, flip, rect, scale = 1) {
  const c = document.createElement('canvas');
  c.width = Math.max(2, Math.round(rect.w * scale));
  c.height = Math.max(2, Math.round(rect.h * scale));
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  placeUpright(ctx, still, rot, flip, rect.x, rect.y, scale);
  return c;
}

// Draw `img` (sensor orientation) so that upright still point (x0, y0) lands at (0, 0), scaled.
// `srcScale`: `img` is a copy that many times smaller than the still (a pyramid level).
function placeUpright(ctx, img, rot, flip, x0, y0, scale, srcScale = 1) {
  const bw = img.width * srcScale;
  const bh = img.height * srcScale;
  const swap = rot % 180 !== 0;
  const W = swap ? bh : bw;
  const H = swap ? bw : bh;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.scale(scale, scale);
  ctx.translate(-x0 + W / 2, -y0 + H / 2);
  if (flip) ctx.scale(-1, 1);
  ctx.rotate((rot * Math.PI) / 180);
  ctx.drawImage(img, 0, 0, img.width, img.height, -bw / 2, -bh / 2, bw, bh);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

function buildPyramid(img) {
  // Halved copies, so a small extract is filtered instead of skipping pixels.
  const levels = [{ img, f: 1 }];
  let cur = img;
  let f = 1;
  while (Math.max(cur.width, cur.height) > 400) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(cur.width / 2));
    c.height = Math.max(1, Math.round(cur.height / 2));
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(cur, 0, 0, c.width, c.height);
    f *= 2;
    levels.push({ img: c, f });
    cur = c;
  }
  return levels;
}

function matchCandidate(pyramid, still, c, k, cx, T, T2) {
  const swap = c.rot % 180 !== 0;
  const SW = swap ? still.height : still.width;
  const SH = swap ? still.width : still.height;
  // The stream is the centred part of the still at the stream's aspect, narrower with zoom.
  const ar = cx.vw / cx.vh;
  let aw = SW;
  let ah = SW / ar;
  if (ah > SH) { ah = SH; aw = SH * ar; }
  aw /= cx.hw || 1;
  ah /= cx.hw || 1;
  const ax = (SW - aw) / 2;
  const ay = (SH - ah) / 2;
  const pr = { x: ax + cx.rect.x * aw, y: ay + cx.rect.y * ah, w: cx.rect.w * aw * k, h: cx.rect.h * ah * k };
  pr.x -= (pr.w - cx.rect.w * aw) / 2;
  pr.y -= (pr.h - cx.rect.h * ah) / 2;
  const s = T.w / pr.w; // template pixels per still pixel
  const mx = 0.4 * pr.w;
  const my = 0.4 * pr.h;
  const area = { x: pr.x - mx, y: pr.y - my, w: pr.w + 2 * mx, h: pr.h + 2 * my };
  // Use the pyramid level whose pixels are just finer than the extract's.
  let lvl = pyramid[0];
  for (const l of pyramid) if (s * l.f <= 1.0) lvl = l;
  const ew = Math.max(T.w + 2, Math.round(area.w * s));
  const eh = Math.max(T.h + 2, Math.round(area.h * s));
  const e = document.createElement('canvas');
  e.width = ew;
  e.height = eh;
  const ectx = e.getContext('2d', { willReadFrequently: true });
  ectx.fillStyle = '#000';
  ectx.fillRect(0, 0, ew, eh);
  ectx.imageSmoothingQuality = 'high';
  placeUpright(ectx, lvl.img, c.rot, c.flip, area.x, area.y, s, lvl.f);
  const I = grayOf(e, ew, eh);
  if (!I) return null;
  // Coarse search at half resolution, then refine at full resolution around the best spot.
  const I2 = halfGray(I);
  const coarse = searchNcc(I2, T2, 0, 0, I2.w - T2.w, I2.h - T2.h, 1);
  if (!coarse) return null;
  const fine = searchNcc(I, T, Math.max(0, coarse.x * 2 - 2), Math.max(0, coarse.y * 2 - 2),
    Math.min(I.w - T.w, coarse.x * 2 + 2), Math.min(I.h - T.h, coarse.y * 2 + 2), 1);
  if (!fine) return null;
  const ctx = { x: area.x + fine.x / s, y: area.y + fine.y / s, w: T.w / s, h: T.h / s };
  const expected = { x: pr.x, y: pr.y, w: pr.w, h: pr.h };
  return { c, k, score: fine.score, ctx, expected };
}

function grayOf(canvas, w, h) {
  let d;
  try { d = canvas.getContext('2d').getImageData(0, 0, w, h).data; } catch { return null; }
  const g = new Float32Array(w * h);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = d[j] * 0.3 + d[j + 1] * 0.59 + d[j + 2] * 0.11;
  return { g, w, h };
}

function halfGray(src) {
  const w = src.w >> 1;
  const h = src.h >> 1;
  const g = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * 2 * src.w + x * 2;
      g[y * w + x] = (src.g[i] + src.g[i + 1] + src.g[i + src.w] + src.g[i + src.w + 1]) * 0.25;
    }
  }
  return { g, w, h };
}

function std(g) {
  let m = 0;
  for (const v of g) m += v;
  m /= g.length;
  let v2 = 0;
  for (const v of g) v2 += (v - m) * (v - m);
  return Math.sqrt(v2 / g.length);
}

// Best normalized cross-correlation of template T inside image I over positions [x0..x1]x[y0..y1].
function searchNcc(I, T, x0, y0, x1, y1, step) {
  if (x1 < x0 || y1 < y0) return null;
  const n = T.w * T.h;
  let tm = 0;
  for (const v of T.g) tm += v;
  tm /= n;
  const tz = new Float32Array(n);
  let tv = 0;
  for (let i = 0; i < n; i++) { tz[i] = T.g[i] - tm; tv += tz[i] * tz[i]; }
  if (tv <= 1e-6) return null;
  let best = null;
  for (let y = y0; y <= y1; y += step) {
    for (let x = x0; x <= x1; x += step) {
      let sum = 0;
      let sum2 = 0;
      let cross = 0;
      for (let ty = 0; ty < T.h; ty++) {
        const row = (y + ty) * I.w + x;
        const trow = ty * T.w;
        for (let tx = 0; tx < T.w; tx++) {
          const v = I.g[row + tx];
          sum += v;
          sum2 += v * v;
          cross += v * tz[trow + tx];
        }
      }
      const iv = sum2 - (sum * sum) / n;
      if (iv <= 1e-6) continue;
      const score = cross / Math.sqrt(iv * tv);
      if (!best || score > best.score) best = { x, y, score };
    }
  }
  return best;
}
