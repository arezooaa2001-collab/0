// End-to-end test of release/Yadnegar.html in Chromium on an emulated Android phone with a fake
// camera. Run: node web/test/web-test.js [screenshot-dir]
const { chromium, devices } = require("playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "../..");
const FILE = path.join(ROOT, "release/Yadnegar.html");
const SHOTS = process.argv[2] || path.join(ROOT, "web/test/shots");

function serve() {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(fs.readFileSync(FILE));
  });
  return new Promise((r) => server.listen(0, "127.0.0.1", () => r(server)));
}

function assert(cond, msg) {
  if (!cond) throw new Error("FAILED: " + msg);
  console.log("ok -", msg);
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const server = await serve();
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch({
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--enable-unsafe-swiftshader"],
  });
  const context = await browser.newContext({ ...devices["Pixel 7"], locale: "fa-IR", acceptDownloads: true });
  await context.grantPermissions(["camera", "microphone"], { origin: url });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const cdp = await context.newCDPSession(page);
  const shot = (name) => page.screenshot({ path: path.join(SHOTS, name + ".png") });
  const wait = (ms) => page.waitForTimeout(ms);

  async function touch(type, points) {
    await cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: points.map(([x, y], i) => ({ x, y, id: i, radiusX: 4, radiusY: 4, force: 1 })),
    });
  }
  async function drag(points, hold = 0) {
    await touch("touchStart", [points[0]]);
    for (const p of points.slice(1)) {
      await touch("touchMove", [p]);
      await wait(8);
    }
    if (hold) await wait(hold);
    await touch("touchEnd", []);
    await wait(150);
  }
  async function twoFingers(cx, cy, dx, dy, zoom = 1, steps = 16) {
    const span = 70;
    const at = (t) => {
      const s = span * (1 + (zoom - 1) * t);
      return [[cx + dx * t - s, cy + dy * t], [cx + dx * t + s, cy + dy * t]];
    };
    await touch("touchStart", at(0));
    for (let i = 1; i <= steps; i++) {
      await touch("touchMove", at(i / steps));
      await wait(16);
    }
    await touch("touchEnd", []);
    await wait(300);
  }
  const circle = (cx, cy, r, n = 48) =>
    Array.from({ length: n + 1 }, (_, i) => [cx + r * Math.cos((i / n) * 2 * Math.PI), cy + r * Math.sin((i / n) * 2 * Math.PI)]);
  const wave = (x0, y0, w, a, n = 40) =>
    Array.from({ length: n + 1 }, (_, i) => [x0 + (w * i) / n, y0 + a * Math.sin((i / n) * 4 * Math.PI)]);
  const spiral = (cx, cy, r, n = 60) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n;
      return [cx + r * t * Math.cos(t * 5 * Math.PI), cy + r * t * Math.sin(t * 5 * Math.PI)];
    });

  // ---------- notes ----------
  await page.goto(url);
  await page.waitForSelector("#main:not([hidden])");
  assert(await page.isVisible("#empty"), "empty list on first start");
  await shot("web_1_empty");

  await page.click("#newNote");
  await page.waitForSelector("#editor:not([hidden])");
  const longText = Array.from({ length: 3000 }, (_, i) => `خط ${i + 1}: هر چقدر بخواهی می‌توانی بنویسی.`).join("\n");
  await page.fill("#edTitle", "یادداشت بلند");
  await page.fill("#edBody", longText);
  await wait(700);
  await page.goBack();
  await page.waitForSelector("#main:not([hidden])");
  assert((await page.locator("#notesGrid .card").count()) === 1, "note appears in the list");

  // empty notes are not kept
  await page.click("#newNote");
  await page.waitForSelector("#editor:not([hidden])");
  await page.goBack();
  await page.waitForSelector("#main:not([hidden])");
  assert((await page.locator(".card").count()) === 1, "empty note is not kept");

  // second note: pinned and coloured
  await page.click("#newNote");
  await page.fill("#edTitle", "خرید");
  await page.fill("#edBody", "نان\nشیر\nمیوه");
  await page.click("#edPin");
  await page.click("#edColor");
  await page.click("#popup .dot:nth-child(2)");
  await wait(500);
  await page.goBack();
  await page.waitForSelector("#main:not([hidden])");

  await page.reload();
  await page.waitForSelector("#main:not([hidden])");
  assert((await page.locator(".card").count()) === 2, "both notes are still there after reopening");
  assert((await page.locator("#pinnedGrid .card").count()) === 1, "pinned note is in the pinned section");
  await page.click("#notesGrid .card");
  await page.waitForSelector("#editor:not([hidden])");
  assert((await page.inputValue("#edBody")) === longText, `long text kept exactly (${longText.length} chars)`);

  // ---------- drawing ----------
  await page.click("#edDraw");
  await page.waitForSelector("#draw:not([hidden])");
  await wait(300);
  const vw = 412, vh = 915;
  await page.click("#dColors .dot:nth-child(11)"); // blue
  await drag(circle(206, 330, 110));
  await page.click('#dTools [data-tool="neon"]');
  await page.click("#dColors .dot:nth-child(14)"); // pink
  await drag(wave(60, 520, 290, 50));
  await page.click('#dTools [data-tool="marker"]');
  await page.click("#dColors .dot:nth-child(6)"); // yellow
  await drag(wave(70, 200, 270, 20, 20));
  await page.click('#dTools [data-tool="pen"]');
  await page.click("#dColors .dot:nth-child(1)");
  await drag(spiral(206, 330, 60));
  assert((await page.evaluate(() => Draw.strokeCount)) === 4, "four strokes drawn");
  await page.click("#dUndo");
  await page.click("#dRedo");
  await shot("web_2_drawing");
  await page.click("#dSave");
  await page.waitForSelector("#editor:not([hidden])");
  await page.waitForSelector("#edImages img");
  assert((await page.locator("#edImages img").count()) === 1, "drawing saved into the note");

  // ---------- AR ----------
  await page.click("#edAr");
  await page.waitForSelector("#ar:not([hidden])");
  await shot("web_3_ar_permission");
  await page.click("#arAllow");
  await page.waitForFunction(() => AR.cameraLive, null, { timeout: 30000 });
  // hold the "phone" still, upright, looking at the horizon
  await page.evaluate(() => {
    window.pose = (yaw, pitch) => {
      const a = (yaw * Math.PI) / 180, b = ((90 + pitch) * Math.PI) / 180;
      const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      // Rz(yaw) * Rx(90 + pitch), row-major
      return [ca, -sa * cb, sa * sb, sa, ca * cb, -ca * sb, 0, sb, cb];
    };
    AR.test.fixedRotation = window.pose(0, 0);
  });
  assert(await page.evaluate(() => AR.anchored) && (await page.textContent("#arMode")).includes("چسبیده به فضا"),
    "the back camera starts with the drawing in the room, like a real thing");
  await wait(500);
  const empty = await page.screenshot();
  await page.click("#arSide [data-style=normal]");
  await page.click("#arColors .dot:nth-child(4)"); // red
  await drag(circle(150, 300, 75));
  await page.click("#arSide [data-style=neon]");
  await page.click("#arColors .dot:nth-child(9)"); // cyan
  await drag(wave(90, 480, 280, 40));
  await page.click("#arSide [data-style=rainbow]");
  await drag(spiral(285, 280, 65));
  // a line drawn in depth: the finger stays still while the phone turns
  await page.click("#arSide [data-style=normal]");
  await page.click("#arColors .dot:nth-child(2)"); // yellow
  await touch("touchStart", [[206, 560]]);
  for (let i = 1; i <= 24; i++) {
    await page.evaluate((i) => (AR.test.fixedRotation = window.pose(-i * 1.5, i * 0.6)), i);
    await wait(40);
  }
  await touch("touchEnd", []);
  await wait(200);
  await page.evaluate(() => (AR.test.fixedRotation = window.pose(-14, 5)));
  await wait(400);
  await shot("web_4_ar_front");
  const lines = await page.evaluate(() => AR.engine.lineCount);
  assert(lines === 4, `four 3D lines (${lines}, frames ${await page.evaluate(() => AR.engine.frames)})`);
  // the closed circle became a solid: as thick as a real object, not a flat disc
  const solid = await page.evaluate(() => {
    const e = AR.engine;
    if (e.solids.length !== 1) return { n: e.solids.length };
    const s = e.solids[0];
    let lo = 1e9, hi = -1e9;
    for (let i = 0; i < s.count; i++) {
      const d = (s.x(i) - s.center[0]) * s.normal[0] + (s.y(i) - s.center[1]) * s.normal[1] + (s.z(i) - s.center[2]) * s.normal[2];
      lo = Math.min(lo, d);
      hi = Math.max(hi, d);
    }
    return { n: 1, thick: (hi - lo) / s.size, tris: s.idx.length / 3, tubes: e.strokes.length };
  });
  assert(solid.n === 1 && solid.thick > 0.35,
    `closed shape became a 3D solid (thickness ${solid.thick && solid.thick.toFixed(2)} of its width, ${solid.tris} triangles)`);
  const front = await page.screenshot();

  await twoFingers(206, 450, 170, 0);
  await shot("web_5_ar_side");
  await twoFingers(206, 450, -80, 90);
  await shot("web_6_ar_tilted");
  await twoFingers(206, 450, 0, 0, 1.6);
  await shot("web_7_ar_zoomed");
  assert((await page.evaluate(() => AR.engine.lineCount)) === 4, "two-finger gestures draw nothing");

  await page.click("#arShutter");
  await page.waitForFunction(() => Store.list().some((n) => n.images.length === 2), null, { timeout: 15000 });
  assert(true, "AR photo saved into the note");
  await page.click("#arUndo");
  assert((await page.evaluate(() => AR.engine.lineCount)) === 3, "undo removes the last line");

  // ---------- zoom ----------
  const zoomChips = await page.locator("#arZoom .zoom-chip").count();
  assert(zoomChips === 4, "back camera zoom: 1×, 2×, 3×, 5×");
  const f1 = await page.evaluate(() => AR.engine.projM[5]);
  await page.click("#arZoom .zoom-chip:nth-child(4)");
  await page.waitForFunction(() => AR.zoom === 5, null, { timeout: 5000 });
  await wait(200);
  const f5 = await page.evaluate(() => AR.engine.projM[5]);
  await shot("web_11_ar_zoom5");
  assert(Math.abs(f5 / f1 - 5) < 0.05, `5× zoom enlarges camera and drawing together (${(f5 / f1).toFixed(2)}×)`);
  await page.click("#arZoom .zoom-chip:nth-child(2)");
  await page.waitForFunction(() => AR.zoom === 2, null, { timeout: 5000 });
  await drag(wave(110, 420, 200, 30));
  assert((await page.evaluate(() => AR.engine.lineCount)) === 4, "drawing while zoomed in");
  await page.click("#arZoom .zoom-chip:nth-child(1)");
  await page.waitForFunction(() => AR.zoom === 1, null, { timeout: 5000 });

  // ---------- a shake: the drawing leaves the picture, one tap brings it back ----------
  await page.evaluate(() => (AR.test.fixedRotation = window.pose(0, 0)));
  await wait(400);
  assert(!(await page.evaluate(() => AR.offscreen)) && !(await page.locator("#arRecenter.show").count()),
    "drawing in the picture, no arrow");
  // the hand shakes: the phone ends up turned far to the left
  await page.evaluate(() => (AR.test.fixedRotation = window.pose(110, -10)));
  await page.waitForFunction(() => AR.offscreen, null, { timeout: 5000 });
  await page.waitForSelector("#arArrow.show", { state: "visible", timeout: 5000 });
  await page.waitForSelector("#arRecenter.show", { state: "visible", timeout: 5000 });
  await wait(300);
  const arrowTurn = () => page.evaluate(() => parseFloat($("arArrow").style.getPropertyValue("--turn")));
  let turn = await arrowTurn();
  assert(Math.cos((turn * Math.PI) / 180) > 0.5,
    `drawing out of the picture: an arrow points to it (to the right, ${turn.toFixed(0)}°) with a button`);
  await shot("web_16_ar_shaken_out");
  // ...or pointing at the floor: the drawing is up
  await page.evaluate(() => (AR.test.fixedRotation = window.pose(0, -75)));
  await page.waitForFunction(() => {
    const t = (parseFloat($("arArrow").style.getPropertyValue("--turn")) * Math.PI) / 180;
    return Math.sin(t) < -0.7;
  }, null, { timeout: 5000 });
  turn = await arrowTurn();
  assert(await page.evaluate(() => AR.offscreen), `phone tilted down: the arrow points up (${turn.toFixed(0)}°)`);
  await page.click("#arRecenter");
  await page.waitForFunction(() => !AR.offscreen, null, { timeout: 5000 });
  await wait(700);
  const back = await page.evaluate(() => AR.engine.drawingOnScreen());
  assert(back === true && !(await page.locator("#arRecenter.show").count()) && !(await page.locator("#arArrow.show").count()),
    "one tap glides the drawing back into the picture");
  await shot("web_17_ar_back_in_frame");
  assert((await page.evaluate(() => AR.engine.lineCount)) === 4, "bringing it back draws nothing");
  // looking ahead again: the drawing is now below; a tap on the arrow brings it back too
  await page.evaluate(() => (AR.test.fixedRotation = window.pose(0, 0)));
  await page.waitForSelector("#arArrow.show", { state: "visible", timeout: 5000 });
  await page.click("#arArrow");
  await page.waitForFunction(() => !AR.offscreen, null, { timeout: 5000 });
  await wait(700);
  assert(await page.evaluate(() => AR.engine.drawingOnScreen()), "the arrow brings it back as well");

  // ---------- in the room: a trembling hand barely moves it, turning away takes it out ----------
  /** Where the last line's start, middle and end are on the screen (-1..1). */
  const where = () => page.evaluate(() => {
    const e = AR.engine;
    const s = e.strokes[e.strokes.length - 1];
    const m = M4.multiply(new Float32Array(16), e.vp, e.global);
    return [0, s.count >> 1, s.count - 1].map((i) => {
      const p = M4.transform(m, s.x(i), s.y(i), s.z(i));
      return [p[0] / p[3], p[1] / p[3]];
    });
  });
  const movedFrom = (a, b) => Math.max(...a.map((p, i) => Math.hypot(p[0] - b[i][0], p[1] - b[i][1])));
  await page.click("#arSide [data-style=neon]");
  await page.click("#arColors .dot:nth-child(9)"); // cyan
  await drag(wave(90, 260, 240, 30));
  await wait(300);
  const held = await where();
  let most = 0;
  for (let i = 0; i < 14; i++) {
    await page.evaluate((i) => (AR.test.fixedRotation = window.pose(i % 2 ? 0.4 : -0.35, i % 3 ? 0.3 : -0.25)), i);
    await wait(50);
    most = Math.max(most, movedFrom(held, await where()));
  }
  // a tremble of 0.4 degrees moves the camera picture about 1-2 % of the screen: the drawing as much
  assert(most < 0.05 && !(await page.evaluate(() => AR.offscreen)),
    `in the room: a trembling hand moves the drawing only as much as the picture (at most ${(most * 50).toFixed(1)} % of the screen)`);
  await page.evaluate(() => (AR.test.fixedRotation = window.pose(60, 0)));
  await page.waitForFunction(() => AR.offscreen, null, { timeout: 5000 });
  assert(true, "in the room: turned far away, the drawing leaves the picture like a real thing");
  await page.evaluate(() => (AR.test.fixedRotation = window.pose(0, 0)));
  await page.waitForFunction(() => !AR.offscreen, null, { timeout: 5000 });
  const again = movedFrom(held, await where());
  assert(again < 1e-4, `in the room: turned back, it is exactly where it was (moved ${again.toExponential(1)})`);
  await shot("web_18_ar_hand_trembles");

  // ---------- fixed in the frame (a choice): a shaking phone moves nothing ----------
  await page.click("#arMode");
  await page.waitForSelector("#dialogBg:not([hidden])");
  await page.click("#dlgActions .btn:last-child");
  await page.waitForFunction(() => !AR.anchored && AR.engine.lineCount === 0, null, { timeout: 5000 });
  assert((await page.textContent("#arMode")).includes("ثابت در کادر"), "the mode chip keeps the drawing fixed in the frame (drawing cleared)");
  await page.click("#arSide [data-style=neon]");
  await page.click("#arColors .dot:nth-child(9)"); // cyan
  await drag(wave(90, 330, 240, 35));
  await wait(300);
  const placed = await where();
  for (let i = 0; i < 14; i++) {
    await page.evaluate((i) => (AR.test.fixedRotation = window.pose(i % 2 ? 45 : -40, i % 3 ? 25 : -30)), i);
    await wait(50);
  }
  await wait(300);
  const moved = movedFrom(placed, await where());
  assert(moved < 1e-4 && !(await page.evaluate(() => AR.offscreen)),
    `fixed in the frame: shaking the phone does not move the drawing (moved ${moved.toExponential(1)})`);
  await page.click("#arColors .dot:nth-child(4)"); // red
  await page.click("#arSide [data-style=normal]");
  await drag(circle(206, 520, 55));
  await wait(400);
  assert((await page.evaluate(() => AR.engine.lineCount)) === 2, "after the shake, lines are drawn as usual");
  await shot("web_19_ar_fixed_in_the_frame");

  // ---------- video ----------
  await page.click("#arCapMode [data-mode=video]");
  await page.click("#arShutter");
  await page.waitForFunction(() => AR.recording, null, { timeout: 5000 });
  await drag(circle(210, 330, 60));
  await page.evaluate(() => (AR.test.fixedRotation = window.pose(-4, 2)));
  await wait(600);
  await shot("web_12_ar_recording");
  await twoFingers(206, 400, 120, 0);
  await page.click("#arShutter");
  await page.waitForFunction(() => Store.list().some((n) => n.images.some((i) => i.startsWith("vid-"))), null, { timeout: 15000 });
  const vid = await page.evaluate(async () => {
    const n = Store.list().find((x) => x.images.some((i) => i.startsWith("vid-")));
    const id = n.images.find((i) => i.startsWith("vid-"));
    const b = await Store.imageBlob(id);
    const p = await Store.imageBlob(id + ":poster");
    return { size: b.size, type: b.type, poster: p ? p.size : 0, count: n.images.length };
  });
  assert(vid.size > 5000 && vid.type.startsWith("video/") && vid.poster > 0,
    `AR video saved into the note (${vid.type}, ${(vid.size / 1024).toFixed(0)} KB, with cover)`);
  await page.click("#arCapMode [data-mode=photo]");

  // ---------- front camera ----------
  await page.click("#arFlip");
  await page.waitForSelector("#dialogBg:not([hidden])");
  await page.click("#dlgActions .btn:last-child");
  await page.waitForFunction(() => AR.facing === "user" && AR.cameraLive, null, { timeout: 15000 });
  await page.evaluate(() => (AR.test.fixedRotation = window.pose(0, 0)));
  assert((await page.locator("#arZoom .zoom-chip").count()) === 3, "front camera zoom: 1×, 1.5×, 2×");
  assert(await page.evaluate(() => AR.engine.mirrored && AR.engine.lineCount === 0), "front camera is mirrored, drawing cleared");
  // the choice made with the back camera stays; the selfie drawing can stay in the room too
  assert((await page.textContent("#arMode")).includes("ثابت در کادر"), "front camera: still fixed in the frame, as chosen");
  await page.click("#arMode");
  await page.waitForFunction(() => AR.anchored, null, { timeout: 5000 });
  assert((await page.textContent("#arMode")).includes("AR سلفی"), "front camera: the drawing in the room");
  const heart = Array.from({ length: 61 }, (_, i) => {
    const t = (i / 60) * 2 * Math.PI;
    return [206 + 4.2 * 16 * Math.pow(Math.sin(t), 3),
      300 - 4.2 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))];
  });
  await page.click("#arColors .dot:nth-child(4)"); // red
  await drag(heart);
  await page.click("#arSide [data-style=rainbow]");
  await drag(wave(90, 470, 230, 30));
  await wait(400);
  await shot("web_13_ar_selfie");
  assert(await page.evaluate(() => AR.engine.solids.length === 1 && AR.engine.lineCount === 2), "front camera: 3D heart and a 3D line");
  const selfie = await where();
  await page.evaluate(() => (AR.test.fixedRotation = window.pose(0.4, -0.3)));
  await wait(100);
  const selfieShake = movedFrom(selfie, await where());
  await page.evaluate(() => (AR.test.fixedRotation = window.pose(-60, 0)));
  await page.waitForFunction(() => AR.offscreen, null, { timeout: 5000 });
  await page.evaluate(() => (AR.test.fixedRotation = window.pose(0, 0)));
  await page.waitForFunction(() => !AR.offscreen, null, { timeout: 5000 });
  assert(selfieShake < 0.05 && movedFrom(selfie, await where()) < 1e-4,
    "front camera: a tremble barely moves it, turning away takes it out, turning back brings it back");
  await page.click("#arZoom .zoom-chip:nth-child(3)");
  await page.waitForFunction(() => AR.zoom === 2, null, { timeout: 5000 });
  await twoFingers(206, 400, 150, 0);
  await shot("web_14_ar_selfie_zoom_turned");

  await page.click("#arClose");
  await page.waitForSelector("#editor:not([hidden])");
  await page.waitForFunction(() => document.querySelectorAll("#edImages img[src^=blob]").length === 3, null, { timeout: 5000 })
    .catch(() => {});
  assert((await page.locator("#edImages img").count()) === 3, "editor shows drawing, AR photo and AR video");
  assert((await page.locator("#edImages button.video .play-badge").count()) === 1, "the video has a play badge");
  // the photo, as stored
  const photo = await page.evaluate(async () => {
    const n = Store.list().find((x) => x.images.length === 3);
    const b = await Store.imageBlob(n.images[1]);
    const d = await blobToDataUrl(b);
    return d;
  });
  fs.writeFileSync(path.join(SHOTS, "web_8_ar_photo.jpg"), Buffer.from(photo.split(",")[1], "base64"));
  await page.click("#edImages button:nth-child(2)");
  await page.waitForSelector("#viewer:not([hidden])");
  await wait(300);
  await shot("web_9_viewer");
  await page.goBack();
  await page.click("#edImages button:nth-child(3)");
  await page.waitForSelector("#viewerVideo:not([hidden])");
  const playing = await page.waitForFunction(() => {
    const v = $("viewerVideo");
    return v.readyState >= 2 && v.currentTime > 0;
  }, null, { timeout: 10000 }).then(() => true, () => false);
  await shot("web_15_video_viewer");
  assert(playing && (await page.locator("#vEdit").isHidden()), "the video plays in the viewer");
  await page.goBack();
  await page.goBack();
  await page.waitForSelector("#main:not([hidden])");
  await wait(400);
  await shot("web_10_list");

  // ---------- backup / restore ----------
  await page.click("#menuBtn");
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#popup .menu-item:nth-child(1)")]);
  const backupFile = path.join(SHOTS, "backup.json");
  await download.saveAs(backupFile);
  const backup = JSON.parse(fs.readFileSync(backupFile, "utf8"));
  assert(backup.notes.length === 2 && backup.notes.some((n) => n.images.length === 3 && n.images[2].poster),
    "backup has both notes, pictures and the video");
  await page.evaluate(async () => {
    for (const n of Store.list()) await Store.remove(n.id);
  });
  await page.reload();
  await page.waitForSelector("#empty:not([hidden])");
  await page.setInputFiles("#restoreFile", backupFile);
  await page.waitForFunction(() => document.querySelectorAll(".card").length === 2);
  assert(true, "restore brings the notes back");
  await page.reload();
  await page.waitForSelector("#main:not([hidden])");
  await wait(500);
  assert((await page.locator(".card img").count()) === 1, "pictures are stored again after restore");
  assert(await page.evaluate(async () => {
    const n = Store.list().find((x) => x.images.length === 3);
    const b = n && (await Store.imageBlob(n.images[2]));
    return !!(b && b.type.startsWith("video/") && (await Store.imageBlob(n.images[2] + ":poster")));
  }), "the video comes back after restore");

  // ---------- coverage of the AR shots ----------
  const coverage = await page.evaluate(async ([a, b]) => {
    const load = (src) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = src; });
    const [ia, ib] = await Promise.all([load(a), load(b)]);
    const c = document.createElement("canvas");
    c.width = ia.width; c.height = ia.height;
    const x = c.getContext("2d");
    x.drawImage(ia, 0, 0); const da = x.getImageData(0, 0, c.width, c.height).data;
    x.drawImage(ib, 0, 0); const db = x.getImageData(0, 0, c.width, c.height).data;
    let diff = 0, n = 0;
    for (let i = 0; i < da.length; i += 16) {
      n++;
      if (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) > 90) diff++;
    }
    return diff / n;
  }, ["data:image/png;base64," + empty.toString("base64"), "data:image/png;base64," + front.toString("base64")]);
  assert(coverage > 0.02, `AR lines are big enough to see (${(coverage * 100).toFixed(1)}% of the screen)`);

  assert(errors.length === 0, "no errors in the page: " + errors.join(" | "));
  await browser.close();
  server.close();
  console.log("ALL PASSED");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
