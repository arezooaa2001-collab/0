// ===================== app.js: screens and navigation =====================

const App = (() => {
  const screens = ["main", "editor", "draw", "ar"];
  let route = { name: "main" };
  let note = null; // note open in the editor
  let saveTimer = 0;
  let viewerImage = null;

  // ---------- navigation (the phone's back button works through the browser history) ----------

  function parse(hash) {
    const p = (hash || "").replace(/^#\/?/, "").split("/").map(decodeURIComponent);
    switch (p[0]) {
      case "note": return { name: "editor", id: p[1] };
      case "view": return { name: "editor", id: p[1], image: p[2] };
      case "draw": return { name: "draw", id: p[1] || null, image: p[2] || null };
      case "ar": return { name: "ar", id: p[1] || null };
      default: return { name: "main" };
    }
  }

  function hashOf(r) {
    if (r.name === "editor") return r.image ? `#/view/${r.id}/${r.image}` : `#/note/${r.id}`;
    if (r.name === "draw") return `#/draw/${r.id || ""}${r.image ? "/" + r.image : ""}`;
    if (r.name === "ar") return `#/ar/${r.id || ""}`;
    return "#/";
  }

  /** Asks the screen being left whether it may go (unsaved drawing, …). */
  async function leaving(from, to) {
    if (from.name === "draw" && to.name !== "draw") return Draw.leave();
    if (from.name === "editor" && !(to.name === "editor" && to.id === from.id)) await closeEditor();
    if (from.name === "ar" && to.name !== "ar") AR.close();
    return true;
  }

  async function go(hash, replace = false) {
    const to = parse(hash);
    if (!(await leaving(route, to))) return;
    if (replace) history.replaceState(null, "", hash);
    else history.pushState(null, "", hash);
    show(to);
  }

  function back() {
    if (history.state === "root" || route.name === "main") return;
    history.back();
  }

  window.addEventListener("popstate", async () => {
    const to = parse(location.hash);
    const from = route;
    if (!(await leaving(from, to))) {
      history.pushState(null, "", hashOf(from)); // stay
      return;
    }
    show(to);
  });

  function show(r) {
    if (r.name === "draw" && r.image && Store.isVideo(r.image)) {
      // a video cannot be drawn on: show it instead
      r = { name: "editor", id: r.id, image: r.image };
      history.replaceState(null, "", hashOf(r));
    }
    if (r.name !== route.name && !$("toastAction").hidden) $("toast").hidden = true;
    route = r;
    for (const s of screens) $(s).hidden = s !== r.name;
    $("viewer").hidden = !(r.name === "editor" && r.image);
    if ($("viewer").hidden) stopViewerVideo();
    document.querySelector('meta[name="theme-color"]').content =
      r.name === "ar" ? "#000000" : r.name === "draw" ? "#2A2833" : "#5B47E0";
    if (r.name === "main") renderMain();
    else if (r.name === "editor") {
      if (!note || note.id !== r.id) openEditor(r.id);
      if (r.image) openViewer(r.image);
      else renderImages();
    } else if (r.name === "draw") Draw.open(r.id, r.image);
    else if (r.name === "ar") AR.open(r.id);
  }

  // ---------- notes list ----------

  function renderMain() {
    const q = $("search").value;
    const list = Store.list(q);
    const pinned = list.filter((n) => n.pinned);
    const others = list.filter((n) => !n.pinned);
    fillGrid($("pinnedGrid"), pinned);
    fillGrid($("notesGrid"), others);
    $("pinnedTitle").hidden = !pinned.length;
    $("othersTitle").hidden = !pinned.length || !others.length;
    const total = Store.list().length;
    $("empty").hidden = total > 0;
    $("noResults").hidden = !(total > 0 && list.length === 0);
  }

  function fillGrid(grid, notes) {
    grid.textContent = "";
    for (const n of notes) {
      const card = document.createElement("button");
      card.className = "card";
      card.style.background = `var(--note-${n.color})`;
      card.dataset.id = n.id;
      if (n.images.length) {
        const img = document.createElement("img");
        img.className = "thumb-img";
        img.alt = "";
        img.loading = "lazy";
        Store.thumbUrl(n.images[n.images.length - 1]).then((u) => u && (img.src = u));
        card.appendChild(img);
      }
      const body = document.createElement("span");
      body.className = "card-body";
      const title = n.title.trim();
      const text = n.body.trim();
      if (title || !text) {
        const b = document.createElement("b");
        b.textContent = title || (n.images.length ? "🎨 نقاشی" : "بدون عنوان");
        body.appendChild(b);
      }
      if (text) {
        const p = document.createElement("p");
        p.textContent = text.length > 400 ? text.slice(0, 400) + "…" : text;
        p.dir = "auto";
        body.appendChild(p);
      }
      const meta = document.createElement("small");
      if (n.pinned) meta.innerHTML = '<svg class="i"><use href="#i-pin"/></svg>';
      meta.append(formatDate(n.updated) + (n.images.length > 1 ? ` · ${faNum(n.images.length)} تصویر` : ""));
      body.appendChild(meta);
      card.appendChild(body);
      card.onclick = () => go(`#/note/${n.id}`);
      grid.appendChild(card);
    }
  }

  function newNote() {
    const n = Store.create("");
    go(`#/note/${n.id}`);
    setTimeout(() => $("edBody").focus(), 50);
  }

  // ---------- editor ----------

  function openEditor(id) {
    note = Store.get(id) || null;
    if (!note) {
      go("#/", true);
      return;
    }
    $("edTitle").value = note.title;
    $("edBody").value = note.body;
    applyNoteColor();
    $("edPin").classList.toggle("on", note.pinned);
    renderImages();
    autosize();
    footer();
    $("edScroll").scrollTop = 0;
  }

  function applyNoteColor() {
    $("editor").style.setProperty("--note-bg", note.color ? `var(--note-${note.color})` : "var(--bg)");
  }

  function autosize() {
    const t = $("edBody");
    t.style.height = "auto";
    t.style.height = t.scrollHeight + 4 + "px";
  }

  function footer() {
    const text = note.body;
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    $("edFoot").textContent =
      `ویرایش: ${formatDate(note.updated)} · ${faNum(text.length)} نویسه · ${faNum(words)} کلمه`;
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 400);
  }

  async function flush() {
    clearTimeout(saveTimer);
    saveTimer = 0;
    if (!note || !Store.get(note.id)) return;
    const title = $("edTitle").value;
    const body = $("edBody").value;
    const changed = title !== note.title || body !== note.body;
    note.title = title;
    note.body = body;
    if (changed && !Store.isEmpty(note)) {
      try {
        await Store.save(note);
      } catch (e) {
        console.warn("save", e);
        toast("ذخیره انجام نشد");
      }
    }
    footer();
  }

  async function closeEditor() {
    if (!note) return;
    await flush();
    if (Store.get(note.id) && Store.isEmpty(note)) await Store.remove(note.id);
    note = null;
  }

  function renderImages() {
    const box = $("edImages");
    if (!note) return;
    box.textContent = "";
    const noteId = note.id;
    for (const id of note.images) {
      const b = document.createElement("button");
      const img = document.createElement("img");
      img.alt = "";
      b.appendChild(img);
      if (Store.isVideo(id)) {
        b.classList.add("video");
        b.setAttribute("aria-label", "ویدیو");
        b.insertAdjacentHTML("beforeend", '<span class="play-badge"><svg class="i"><use href="#i-play"/></svg></span>');
      }
      b.onclick = () => go(`#/view/${noteId}/${id}`);
      box.appendChild(b);
      Store.thumbUrl(id).then((u) => u && (img.src = u));
    }
  }

  async function openViewer(id) {
    viewerImage = id;
    const video = Store.isVideo(id);
    const v = $("viewerVideo"), img = $("viewerImg");
    v.hidden = !video;
    img.hidden = video;
    $("vEdit").hidden = video;
    $("vSave").title = video ? "دانلود ویدیو" : "ذخیره در گالری";
    $("vSave").setAttribute("aria-label", $("vSave").title);
    if (video) {
      img.removeAttribute("src");
      v.poster = await Store.thumbUrl(id);
      v.src = await Store.imageUrl(id);
      v.play().catch(() => {});
    } else {
      stopViewerVideo();
      img.src = await Store.imageUrl(id);
    }
  }

  function stopViewerVideo() {
    const v = $("viewerVideo");
    if (!v.getAttribute("src")) return;
    v.pause();
    v.removeAttribute("src");
    v.removeAttribute("poster");
    v.load();
  }

  function bindEditor() {
    $("edTitle").addEventListener("input", scheduleSave);
    $("edBody").addEventListener("input", () => {
      autosize();
      scheduleSave();
    });
    $("edPin").onclick = async () => {
      note.pinned = !note.pinned;
      $("edPin").classList.toggle("on", note.pinned);
      await flush();
      await Store.save(note);
      toast(note.pinned ? "سنجاق شد" : "سنجاق برداشته شد");
    };
    $("edColor").onclick = (e) =>
      popup(e.currentTarget, (p, close) => {
        const box = document.createElement("div");
        box.className = "colors";
        p.appendChild(box);
        const colors = Array.from({ length: NOTE_COLORS }, (_, i) =>
          getComputedStyle(document.documentElement).getPropertyValue(`--note-${i}`).trim());
        colorDots(box, colors, colors[note.color], async (_, i) => {
          note.color = i;
          applyNoteColor();
          close();
          await flush();
          await Store.save(note);
        });
      });
    $("edDraw").onclick = async () => {
      await flush();
      go(`#/draw/${note.id}`);
    };
    $("edAr").onclick = async () => {
      await flush();
      go(`#/ar/${note.id}`);
    };
    $("edShare").onclick = async () => {
      await flush();
      const text = [note.title, note.body].filter((s) => s.trim()).join("\n\n");
      if (navigator.share) {
        try {
          await navigator.share({ title: note.title || "یادنگار", text });
          return;
        } catch (e) {
          if (e && e.name === "AbortError") return;
        }
      }
      try {
        await navigator.clipboard.writeText(text);
        toast("متن یادداشت کپی شد");
      } catch (_) {
        toast("اشتراک‌گذاری در این مرورگر ممکن نیست");
      }
    };
    $("edDelete").onclick = async () => {
      if (!(await confirmDialog("این یادداشت حذف شود؟", "متن و همه نقاشی‌های داخلش برای همیشه پاک می‌شوند.", "حذف", true))) return;
      const id = note.id;
      clearTimeout(saveTimer);
      note = null;
      await Store.remove(id);
      back();
      toast("یادداشت حذف شد");
    };

    // viewer
    $("vClose").onclick = back;
    $("vEdit").onclick = () => go(`#/draw/${route.id}/${viewerImage}`, true);
    $("vSave").onclick = async () => {
      const b = await Store.imageBlob(viewerImage);
      if (!b) return;
      const ext = fileExt(b.type);
      downloadBlob(b, `yadnegar-${new Date().toISOString().slice(0, 10)}-${Date.now() % 100000}.${ext}`);
      toast(Store.isVideo(viewerImage) ? "ویدیو دانلود شد" : "تصویر دانلود شد");
    };
    $("vShare").onclick = async () => {
      const b = await Store.imageBlob(viewerImage);
      if (!b) return;
      const file = new File([b], "yadnegar." + fileExt(b.type), { type: b.type });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file] });
        } catch (_) { /* cancelled */ }
      } else {
        downloadBlob(b, file.name);
      }
    };
    $("vDelete").onclick = async () => {
      const what = Store.isVideo(viewerImage) ? "این ویدیو" : "این تصویر";
      if (!(await confirmDialog(what + " حذف شود؟", "", "حذف", true))) return;
      const n = Store.get(route.id);
      if (n) await Store.removeImage(n, viewerImage);
      back();
    };
  }

  function fileExt(type) {
    return { "image/jpeg": "jpg", "video/mp4": "mp4", "video/webm": "webm" }[type] || "png";
  }

  // ---------- menu: backup, restore, about ----------

  function menu(anchor) {
    popup(anchor, (p, close) => {
      const item = (text, fn) => {
        const b = document.createElement("button");
        b.className = "menu-item";
        b.textContent = text;
        b.onclick = () => {
          close();
          fn();
        };
        p.appendChild(b);
      };
      item("پشتیبان‌گیری (ذخیره در فایل)", backup);
      item("بازیابی از فایل پشتیبان", () => $("restoreFile").click());
      item("درباره برنامه", about);
    });
  }

  async function backup() {
    try {
      const blob = await Store.exportAll();
      downloadBlob(blob, `yadnegar-backup-${new Date().toISOString().slice(0, 10)}.json`);
      toast(`پشتیبان ذخیره شد (${faNum(Store.list().length)} یادداشت)`);
    } catch (e) {
      console.warn(e);
      toast("ذخیره پشتیبان انجام نشد");
    }
  }

  async function restore(file) {
    try {
      const n = await Store.importAll(await file.text());
      renderMain();
      toast(`${faNum(n)} یادداشت بازیابی شد`);
    } catch (e) {
      console.warn(e);
      toast("این فایل، پشتیبان یادنگار نیست");
    }
  }

  function about() {
    dialog("یادنگار",
      "یادنگار — دفترچه یادداشت، نقاشی و AR دودل.\n\n" +
      "همه یادداشت‌ها و نقاشی‌ها فقط در همین مرورگر روی همین دستگاه ذخیره می‌شوند و با بستن صفحه پاک نمی‌شوند. " +
      "پاک کردن اطلاعات مرورگر، آن‌ها را هم پاک می‌کند؛ برای انتقال به دستگاه دیگر از «پشتیبان‌گیری» استفاده کن.\n\n" +
      "فونت: وزیرمتن (مجوز OFL)",
      [{ text: "باشه", value: true, cls: "primary" }]);
  }

  // ---------- start ----------

  async function start() {
    const ok = await Store.init();
    bindEditor();
    Draw.init();
    AR.init();
    $("newNote").onclick = newNote;
    $("newDrawing").onclick = () => go("#/draw/");
    $("arCard").onclick = () => go("#/ar/");
    $("menuBtn").onclick = (e) => menu(e.currentTarget);
    $("search").addEventListener("input", renderMain);
    $("restoreFile").onchange = (e) => {
      const f = e.target.files[0];
      e.target.value = "";
      if (f) restore(f);
    };
    // save the open note when the page is hidden or closed
    document.addEventListener("visibilitychange", () => document.hidden && flush());
    window.addEventListener("pagehide", () => flush());
    // always start at the list, so "back" from any screen returns to it
    const initial = parse(location.hash);
    history.replaceState("root", "", "#/");
    show({ name: "main" });
    if (initial.name === "editor" && Store.get(initial.id)) go(hashOf({ name: "editor", id: initial.id }));
    if (!ok) toast("این مرورگر اجازه ذخیره‌سازی نمی‌دهد؛ یادداشت‌ها با بستن صفحه پاک می‌شوند");
  }

  return {
    start, go, back,
    /** From the AR screen's "open note" button. */
    openNoteFromAr(id) {
      go(`#/note/${id}`, true);
    },
    get route() { return route; },
  };
})();

App.start();
