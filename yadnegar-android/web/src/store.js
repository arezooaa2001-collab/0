// ===================== store.js: notes and pictures, kept in the browser (IndexedDB) =====================
//
// Notes are small records; their pictures (drawings, AR photos) are stored as separate blobs.
// Everything stays on this device and survives closing the browser.

const Store = (() => {
  let db = null;
  /** Fallback when the browser does not allow storage (private mode in some browsers). */
  let memoryOnly = false;
  const memImages = new Map();
  const notes = new Map();
  const urls = new Map();

  function req(r) {
    return new Promise((res, rej) => {
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }

  function tx(stores, mode = "readonly") {
    const t = db.transaction(stores, mode);
    const done = new Promise((res, rej) => {
      t.oncomplete = () => res();
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
    return { t, done };
  }

  async function init() {
    try {
      db = await new Promise((res, rej) => {
        const r = indexedDB.open("yadnegar", 1);
        r.onupgradeneeded = () => {
          const d = r.result;
          if (!d.objectStoreNames.contains("notes")) d.createObjectStore("notes", { keyPath: "id" });
          if (!d.objectStoreNames.contains("images")) d.createObjectStore("images");
        };
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
        r.onblocked = () => rej(new Error("blocked"));
      });
      const { t } = tx(["notes"]);
      const all = await req(t.objectStore("notes").getAll());
      for (const n of all) notes.set(n.id, n);
      // ask the browser not to clear our data when space runs low
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    } catch (e) {
      console.warn("storage unavailable", e);
      memoryOnly = true;
    }
    return !memoryOnly;
  }

  const newId = () =>
    Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);

  function create(title = "") {
    const now = Date.now();
    const n = { id: newId(), title, body: "", color: 0, pinned: false, created: now, updated: now, images: [] };
    notes.set(n.id, n);
    return n;
  }

  async function save(n, touch = true) {
    if (touch) n.updated = Date.now();
    notes.set(n.id, n);
    if (memoryOnly) return;
    const { t, done } = tx(["notes"], "readwrite");
    t.objectStore("notes").put(n);
    await done;
  }

  async function remove(id) {
    const n = notes.get(id);
    if (!n) return;
    notes.delete(id);
    for (const img of n.images) dropUrl(img);
    if (memoryOnly) {
      n.images.forEach((i) => memImages.delete(i));
      return;
    }
    const { t, done } = tx(["notes", "images"], "readwrite");
    t.objectStore("notes").delete(id);
    for (const img of n.images) t.objectStore("images").delete(img);
    await done;
  }

  const isEmpty = (n) => !n.title.trim() && !n.body.trim() && n.images.length === 0;

  async function putImage(id, blob) {
    if (memoryOnly) {
      memImages.set(id, blob);
      return;
    }
    const { t, done } = tx(["images"], "readwrite");
    t.objectStore("images").put(blob, id);
    await done;
  }

  async function addImage(note, blob) {
    const id = "img-" + newId();
    await putImage(id, blob);
    note.images.push(id);
    await save(note);
    return id;
  }

  async function replaceImage(note, id, blob) {
    await putImage(id, blob);
    dropUrl(id);
    await save(note);
  }

  async function removeImage(note, id) {
    note.images = note.images.filter((i) => i !== id);
    dropUrl(id);
    if (memoryOnly) memImages.delete(id);
    else {
      const { t, done } = tx(["images"], "readwrite");
      t.objectStore("images").delete(id);
      await done;
    }
    await save(note);
  }

  async function imageBlob(id) {
    if (memoryOnly) return memImages.get(id) || null;
    const { t } = tx(["images"]);
    return (await req(t.objectStore("images").get(id))) || null;
  }

  /** Object URL for a picture (cached). */
  async function imageUrl(id) {
    if (urls.has(id)) return urls.get(id);
    const b = await imageBlob(id);
    if (!b) return "";
    const u = URL.createObjectURL(b);
    urls.set(id, u);
    return u;
  }

  function dropUrl(id) {
    const u = urls.get(id);
    if (u) URL.revokeObjectURL(u);
    urls.delete(id);
  }

  /** Notes, pinned first, newest first. */
  function list(query = "") {
    const q = query.trim().toLowerCase();
    return [...notes.values()]
      .filter((n) => !q || n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q))
      .sort((a, b) => (b.pinned - a.pinned) || (b.updated - a.updated));
  }

  // ---------- backup ----------
  async function exportAll() {
    const out = { app: "yadnegar-web", version: 1, created: Date.now(), notes: [] };
    for (const n of notes.values()) {
      const images = [];
      for (const id of n.images) {
        const b = await imageBlob(id);
        if (b) images.push({ id, data: await blobToDataUrl(b) });
      }
      out.notes.push({ ...n, images });
    }
    return new Blob([JSON.stringify(out)], { type: "application/json" });
  }

  async function importAll(text) {
    const data = JSON.parse(text);
    if (!data || data.app !== "yadnegar-web" || !Array.isArray(data.notes)) throw new Error("not a backup");
    let count = 0;
    for (const raw of data.notes) {
      if (!raw || typeof raw.id !== "string") continue;
      const n = {
        id: raw.id,
        title: String(raw.title || ""),
        body: String(raw.body || ""),
        color: Math.min(Math.max(raw.color | 0, 0), NOTE_COLORS - 1),
        pinned: !!raw.pinned,
        created: +raw.created || Date.now(),
        updated: +raw.updated || Date.now(),
        images: [],
      };
      const old = notes.get(n.id);
      if (old) for (const i of old.images) dropUrl(i);
      for (const img of raw.images || []) {
        if (!img || typeof img.data !== "string" || !img.data.startsWith("data:image/")) continue;
        const id = typeof img.id === "string" ? img.id : "img-" + newId();
        await putImage(id, await dataUrlToBlob(img.data));
        n.images.push(id);
      }
      await save(n, false);
      count++;
    }
    return count;
  }

  return {
    init, create, save, remove, isEmpty, addImage, replaceImage, removeImage,
    imageBlob, imageUrl, list, exportAll, importAll,
    get: (id) => notes.get(id),
    get memoryOnly() { return memoryOnly; },
  };
})();
