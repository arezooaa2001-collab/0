// Camera — uses the real camera of this phone/tablet through the browser.
// Live preview, zoom up to 15x (back) / 6x (front), photo, video with optional microphone,
// fast (time-lapse) and slow-motion video, in-app gallery and photo enhancement.
import { Renderer } from './renderer.js';
import { store } from './storage.js';
import { createMp4Writer, webCodecsSupported } from './encoder.js';
import { initEnhancer, loadFile as loadIntoEnhancer } from './enhancer.js';
import { FaceTracker, Segmenter, superResolve } from './ai.js';
import { Stabilizer, MotionCalibrator, DEFAULT_LAG_MS } from './stabilizer.js';
import { alignStill, cropRotated } from './still.js';
import {
  $, toast, showBusy, hideBusy, fmtTime, fmtBytes, fileNameFor, downloadBlob, shareBlob,
  canvasToBlob, thumbFromSource, thumbFromVideoBlob, thumbFromImageBlob, clamp, faNum, ltr, inApp,
} from './ui.js';

const MAX_ZOOM = { environment: 15, user: 6 };
const PRESETS = { environment: [1, 2, 5, 10, 15], user: [1, 2, 3, 6] };
// Photo resolution by zoom: back camera 8K up to 5x, 4K up to 15x; front camera 8K up to 3x, 5K up to 6x.
const PHOTO_RES = {
  '8K': { long: 7680, short: 4320 },
  '5K': { long: 5120, short: 2880 },
  '4K': { long: 3840, short: 2160 },
};
const QUALITIES = {
  '4k': { label: '4K', long: 3840, short: 2160 },
  1080: { label: '1080p', long: 1920, short: 1080 },
  720: { label: '720p', long: 1280, short: 720 },
};
const TL_INTERVALS = [0.5, 1, 2, 5, 10];
const SLOW_FACTORS = [2, 4, 8];
const OUT_FPS = 30;
const MODE_LABEL = { ultrawide: 'اولترا واید', night: 'شب', photo: 'عکس', portrait: 'پرتره', video: 'ویدیو', cinema: 'سینمایی', fast: 'سریع', slow: 'آهسته', enhanced: 'HD' };
// Portrait and cinematic modes have their own zoom steps; values below 1x are ultra-wide and
// appear wherever the phone's camera can actually go that wide.
const MODE_ZOOM = {
  portrait: { environment: [1, 2, 3, 4, 5], user: [1, 2] },
  night: { environment: [1, 2, 2.5, 5], user: [1, 2, 2.5] },
  cinema: { environment: [1, 2], user: [1, 2] },
};
const WIDE_STEPS = [0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
const isPhotoMode = (m = state.mode) => m === 'photo' || m === 'portrait' || m === 'night';
const isMovieMode = (m = state.mode) => m === 'video' || m === 'cinema';
const usesSegmentation = (m = state.mode) => m === 'portrait' || (m === 'cinema' && state.cinemaBlur);

const video = $('video');
const stage = $('stage');
const minimap = $('minimap');
const minimapCtx = minimap.getContext('2d');
let renderer = null;
let canvas = $('view');

const saved = loadSettings();
const state = {
  facing: saved.facing === 'user' ? 'user' : 'environment',
  mode: ['photo', 'portrait', 'night', 'video', 'cinema', 'fast', 'slow'].includes(saved.mode) ? saved.mode : 'video',
  quality: '4k',
  tlInterval: TL_INTERVALS.includes(saved.tlInterval) ? saved.tlInterval : 1,
  slowFactor: SLOW_FACTORS.includes(saved.slowFactor) ? saved.slowFactor : 4,
  micWanted: !!saved.mic,
  beauty: { on: false, smooth: 60, foundation: 45, nose: 40, eyes: 35, iris: '', ...(saved.beauty || {}) },
  aiZoom: saved.aiZoom !== false,
  // 'off' | 'strong' | 'lock' (horizon lock: level at any roll angle)
  stabMode: ['off', 'strong', 'lock'].includes(saved.stabMode) ? saved.stabMode : (saved.stab === false ? 'off' : 'strong'),
  cinemaBlur: saved.cinemaBlur !== false,
  stream: null,
  track: null,
  profile: null,
  audioStream: null,
  micOn: false,
  zoom: 1,
  hw: { supported: false, min: 1, max: 1, step: 0.1, applied: 1, wanted: 1, busy: false },
  panX: 0.5,
  panY: 0.5,
  crop: { x: 0, y: 0, w: 1, h: 1 },
  digital: 1,
  out: { w: 0, h: 0 },
  photoRequest: null,
  torch: false,
  torchSupported: false,
  focusSupported: false,
  cameraCount: -1,
  // Ultra-wide: either the main camera's own zoom goes below 1x, or it is a separate camera.
  ultraId: null,     // deviceId of a separate ultra-wide camera, when the phone names one
  backIds: [],       // all back cameras, for the manual lens switch when none is named
  lens: 'main',      // 'main' | 'ultra'
  deviceId: null,    // the camera opened explicitly (ultra-wide or a chosen lens)
  nativeUW: false,   // a native lens (ultra-wide or macro) is streaming into the page
  nativeKind: null,  // which one: 'ultra' | 'macro'
  macro: false,      // macro on: the real macro lens, or the camera's closest focus where there is none
  frameLag: DEFAULT_LAG_MS, // how long ago the frame being drawn was captured (ms)
  lagSource: 'default',     // where that comes from: 'sensor' | 'capture' | 'default'
  stillSource: null, // full-resolution ultra-wide still for the next photo
  trackFps: 30,
  rec: null,
  locked: null,
  screen: 'permScreen',
  opening: null,
  busy: false,
};

// ---------------------------------------------------------------- settings
function loadSettings() {
  try { return JSON.parse(localStorage.getItem('camera.settings') || '{}') || {}; } catch { return {}; }
}
function saveSettings() {
  try {
    localStorage.setItem('camera.settings', JSON.stringify({
      quality: state.quality, facing: state.facing, mode: state.mode,
      tlInterval: state.tlInterval, slowFactor: state.slowFactor, mic: state.micOn,
      beauty: state.beauty, aiZoom: state.aiZoom, stabMode: state.stabMode, cinemaBlur: state.cinemaBlur,
    }));
  } catch { /* storage may be blocked */ }
}

// ---------------------------------------------------------------- screens
const SCREENS = ['permScreen', 'camScreen', 'galleryScreen', 'viewerScreen', 'enhanceScreen'];
const navStack = [];

function show(name) {
  const prev = state.screen;
  for (const s of SCREENS) $(s).hidden = s !== name;
  state.screen = name;
  if (prev === 'viewerScreen' && name !== 'viewerScreen') closeViewer();
  if (prev === 'galleryScreen' && name !== 'galleryScreen' && name !== 'viewerScreen') releaseGalleryUrls();
  if (name === 'camScreen') { measureStage(); resumeCamera(); } else pauseCamera();
  if (name === 'galleryScreen') renderGallery();
  if (name === 'viewerScreen') renderViewer();
}

function openPage(name) {
  if (state.rec) { toast('اول ضبط را متوقف کن.'); return; }
  navStack.push(state.screen);
  try { history.pushState({ page: name }, ''); } catch { /* ignore */ }
  show(name);
}

function goBack() {
  if (navStack.length) history.back();
  else show(state.track ? 'camScreen' : 'permScreen');
}

window.addEventListener('popstate', () => {
  const prev = navStack.pop();
  if (prev) show(prev);
});

// ---------------------------------------------------------------- camera
function profileFor(mode) { return mode === 'slow' ? 'slow' : mode === 'night' ? 'night' : 'normal'; }

function cameraErrorText(err) {
  const n = err && err.name;
  if (err && err.message === 'insecure') return 'برای دسترسی به دوربین، این صفحه باید با آدرس امن (https) باز شود.';
  if ((n === 'NotAllowedError' || n === 'SecurityError') && inApp()) {
    return 'اجازه دوربین داده نشد. دکمه بالا را بزن و «اجازه» را انتخاب کن. اگر دیگر پرسیده نشد: تنظیمات تبلت ← برنامه‌ها ← Camera ← مجوزها ← دوربین را روشن کن.';
  }
  if (n === 'NotAllowedError' || n === 'SecurityError' || n === 'PermissionDeniedError') {
    return 'اجازه دوربین داده نشد. از تنظیمات مرورگر (آیکون قفل/دوربین کنار نوار آدرس، یا تنظیمات سایت) دسترسی «دوربین» را برای این سایت روی «مجاز» بگذار و دوباره دکمه بالا را بزن.';
  }
  if (n === 'NotFoundError' || n === 'DevicesNotFoundError' || n === 'OverconstrainedError') return 'دوربینی روی این دستگاه پیدا نشد.';
  if (n === 'NotReadableError' || n === 'TrackStartError' || n === 'AbortError') {
    return 'دوربین در اختیار برنامه دیگری است (مثلاً برنامه دوربین یا تماس تصویری). آن را ببند و دوباره امتحان کن.';
  }
  return `باز کردن دوربین ناموفق بود (${(err && (err.message || n)) || 'نامشخص'}).`;
}

const FATAL = new Set(['NotAllowedError', 'SecurityError', 'PermissionDeniedError', 'NotReadableError', 'TrackStartError']);

async function getStream(attempts) {
  let lastErr = null;
  for (const videoConstraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: false });
    } catch (err) {
      lastErr = err;
      if (err && FATAL.has(err.name)) throw err;
    }
  }
  throw lastErr || new Error('camera');
}

function stopVideoStream() {
  if (state.stream) for (const t of state.stream.getTracks()) { try { t.stop(); } catch { /* ignore */ } }
  state.stream = null;
  state.track = null;
}

function waitForVideo(timeout = 6000) {
  if (video.readyState >= 2 && video.videoWidth) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      video.removeEventListener('loadeddata', done);
      video.removeEventListener('playing', done);
      resolve();
    };
    const timer = setTimeout(done, timeout);
    video.addEventListener('loadeddata', done);
    video.addEventListener('playing', done);
  });
}

function openCamera() {
  if (state.opening) return state.opening;
  state.opening = (async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('insecure');
    const profile = profileFor(state.mode);
    const q = QUALITIES[state.quality];
    const low = profile === 'slow' || perf.level >= 1;
    const long = low ? Math.min(1920, q.long) : q.long;
    const short = low ? Math.min(1080, q.short) : q.short;
    const base = {
      ...(state.deviceId ? { deviceId: { exact: state.deviceId } } : { facingMode: { ideal: state.facing } }),
      width: { ideal: long },
      height: { ideal: short },
      // 30 fps is all a camera app needs; more only heats the phone (slow motion asks for the most).
      // Night: fewer frames per second leave the camera time for longer, brighter exposures.
      frameRate: profile === 'slow' ? { ideal: 240 } : profile === 'night' ? { ideal: 15, max: 30 } : { ideal: 30, max: 30 },
    };
    stopVideoStream();
    let stream;
    if (state.deviceId) {
      try {
        stream = await getStream([base]);
      } catch (err) {
        if (err && FATAL.has(err.name) && err.name !== 'NotReadableError') throw err;
        // That lens could not be opened: go back to the normal camera.
        state.deviceId = null;
        state.lens = 'main';
        delete base.deviceId;
        base.facingMode = { ideal: state.facing };
      }
    }
    if (!stream) stream = await getStream([
      { ...base, zoom: true },
      base,
      { facingMode: { ideal: state.facing }, width: { ideal: long } },
      { facingMode: { ideal: state.facing } },
      true,
    ]);
    state.stream = stream;
    state.track = stream.getVideoTracks()[0];
    state.profile = profile;
    state.track.addEventListener('ended', onTrackEnded);
    video.srcObject = stream;
    try { await video.play(); } catch { /* autoplay of a muted inline video is allowed; ignore */ }
    await waitForVideo();
    await maximizeResolution(profile, long, short);
    readCapabilities();
    if (profile === 'night') await brightenExposure();
    if (state.macro && !macroNative()) await applyMacroFocus(true);
    countCameras();
    updateMirror();
    updateTopbar();
    buildZoomPresets();
    setZoom(state.zoom);
    startLoop();
  })();
  const opening = state.opening;
  const done = () => { state.opening = null; };
  opening.then(done, done);
  return opening;
}

// Some phones (and Android WebView) start at a low resolution even when asked for 4K:
// read what the camera really supports and ask for the largest size up to 4K.
async function maximizeResolution(profile, long, short) {
  const t = state.track;
  if (!t || !t.getCapabilities || !t.applyConstraints) return;
  try {
    const caps = t.getCapabilities();
    const s = t.getSettings();
    if (!caps.width || !caps.height || !caps.width.max || !caps.height.max) return;
    const portrait = (s.height || 0) > (s.width || 0);
    const capLong = Math.max(caps.width.max, caps.height.max);
    const capShort = Math.min(caps.width.max, caps.height.max);
    const wantLong = Math.min(long, capLong);
    const wantShort = Math.min(short, capShort);
    const curLong = Math.max(s.width || 0, s.height || 0);
    if (curLong >= wantLong - 8) return;
    const w = portrait ? wantShort : wantLong;
    const h = portrait ? wantLong : wantShort;
    const fps = profile === 'slow' ? { ideal: 240 } : profile === 'night' ? { ideal: 15, max: 30 } : { ideal: 30, max: 30 };
    for (const c of [{ width: { exact: w }, height: { exact: h }, frameRate: fps }, { width: { ideal: w }, height: { ideal: h }, frameRate: fps }]) {
      try {
        await t.applyConstraints(c);
        const now = t.getSettings();
        if (Math.max(now.width || 0, now.height || 0) > curLong) break;
      } catch { /* try the next form */ }
    }
    await new Promise((r) => setTimeout(r, 150));
  } catch { /* keep what we have */ }
}

function readCapabilities() {
  const t = state.track;
  let caps = {};
  let s = {};
  try { caps = (t.getCapabilities && t.getCapabilities()) || {}; } catch { caps = {}; }
  try { s = (t.getSettings && t.getSettings()) || {}; } catch { s = {}; }
  if (s.facingMode === 'user' || s.facingMode === 'environment') state.facing = s.facingMode;
  const z = caps.zoom;
  if (z && typeof z.max === 'number' && z.max > (z.min || 1) + 0.01) {
    state.hw = {
      supported: true, min: z.min || 1, max: z.max, step: z.step || 0.1,
      applied: typeof s.zoom === 'number' ? s.zoom : (z.min || 1), wanted: 1, busy: false,
    };
  } else {
    state.hw = { supported: false, min: 1, max: 1, step: 0.1, applied: 1, wanted: 1, busy: false };
  }
  state.torchSupported = caps.torch === true || (Array.isArray(caps.torch) && caps.torch.includes(true));
  state.torch = false;
  state.focusSupported = Array.isArray(caps.focusMode) && (caps.focusMode.includes('single-shot') || caps.focusMode.includes('continuous'));
  state.trackFps = s.frameRate || 30;
}

async function countCameras() {
  try {
    const list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
    state.cameraCount = list.length;
    const back = list.filter((d) => /back|rear|environment|عقب|پشت/i.test(d.label) && !/front|user|جلو/i.test(d.label));
    state.backIds = back.map((d) => d.deviceId).filter(Boolean);
    const ultra = back.find((d) => /ultra[\s-]?wide|ultrawide|\buw\b|0[.,]5x?/i.test(d.label) && !/dual|triple/i.test(d.label));
    state.ultraId = ultra ? ultra.deviceId : null;
  } catch {
    state.cameraCount = -1;
  }
  $('flipBtn').hidden = state.cameraCount === 1;
  buildZoomPresets();
  updateLensButton();
}

// Without a named ultra-wide (common on Android), the back lenses can be switched by hand.
function updateLensButton() {
  const manual = state.facing === 'environment' && !state.ultraId && !(state.hw.supported && state.hw.min < 1) && state.backIds.length > 1;
  $('lensBtn').hidden = !manual;
  if (manual) {
    const i = state.deviceId ? state.backIds.indexOf(state.deviceId) : 0;
    $('lensBtn').textContent = `لنز ${faNum(Math.max(0, i) + 1)}/${faNum(state.backIds.length)}`;
  }
}

async function cycleLens() {
  if (state.rec || state.busy || state.backIds.length < 2) return;
  const i = state.deviceId ? state.backIds.indexOf(state.deviceId) : 0;
  const next = (Math.max(0, i) + 1) % state.backIds.length;
  state.deviceId = next === 0 ? null : state.backIds[next];
  state.lens = 'main';
  state.zoom = 1;
  state.busy = true;
  try { await reopenCamera(); } finally { state.busy = false; }
  toast(`لنز ${faNum(next + 1)} از ${faNum(state.backIds.length)} (اگر تصویر بازتر شد، این لنز اولترا واید است)`, 3500);
}

const lensFactor = () => (state.lens === 'ultra' ? 0.5
  : state.lens === 'native' && state.nativeKind === 'ultra' ? Math.max(0.3, (getNativeUltra() || { min: 0.55 }).min) : 1);
const hasSeparateUltra = () => state.facing === 'environment' && !!state.ultraId && !(state.hw.supported && state.hw.min < 1);

let lensTimer = 0;
function syncLens() {
  if (state.rec) return;
  // Native lenses (Android app): the real macro lens while macro is on, the ultra-wide below 1x.
  const want = wantedNativeLens();
  const have = state.nativeUW ? state.nativeKind : null;
  if (want || have) {
    clearTimeout(lensTimer);
    if (want !== have) {
      lensTimer = setTimeout(() => {
        if (state.rec) return;
        const w = wantedNativeLens();
        if (w === (state.nativeUW ? state.nativeKind : null)) return;
        if (w) enterNativeLens(w); else leaveNativeUltra(true);
      }, 200);
    }
    return;
  }
  if (!hasSeparateUltra()) return;
  const lens = state.zoom < 0.999 && !state.macro ? 'ultra' : 'main';
  if (lens === state.lens) return;
  clearTimeout(lensTimer);
  // Wait until the pinch settles, then open the other lens.
  lensTimer = setTimeout(async () => {
    if (state.rec || state.busy) return;
    const now = state.zoom < 0.999 && !state.macro ? 'ultra' : 'main';
    if (now === state.lens) return;
    state.lens = now;
    state.deviceId = now === 'ultra' ? state.ultraId : null;
    state.busy = true;
    try { await reopenCamera(); } finally { state.busy = false; }
  }, 250);
}

function onTrackEnded() {
  if (state.rec) stopRecording('ended');
  if (!document.hidden && state.screen === 'camScreen') {
    setTimeout(() => reopenCamera(), 400);
  }
}

async function reopenCamera() {
  try {
    await openCamera();
    return true;
  } catch (err) {
    console.error(err);
    if (err && FATAL.has(err.name)) showPermissionError(err);
    else toast(cameraErrorText(err), 5000);
    return false;
  }
}

// Android app only: the phone's real lenses, found natively from their optics (Camera2), incl.
// the ultra-wide and macro lenses the WebView cannot open itself (e.g. Galaxy A71), and the main
// and front cameras' real field of view (for the stabilizer).
let lensInfo;
function getLensInfo() {
  if (lensInfo === undefined) {
    lensInfo = {};
    try {
      const b = window.CameraBridge;
      if (b && b.lenses) lensInfo = JSON.parse(b.lenses() || '{}') || {};
      else if (b && b.ultraWide) {
        const raw = b.ultraWide();
        if (raw) lensInfo.ultra = JSON.parse(raw);
      }
    } catch { lensInfo = {}; }
  }
  return lensInfo;
}
const getNativeUltra = () => getLensInfo().ultra || null;
const getNativeMacro = () => getLensInfo().macro || null;
const useNativeUltra = () => state.facing === 'environment' && !(state.hw.supported && state.hw.min < 1) && !state.ultraId && !!getNativeUltra();
const macroNative = () => state.macro && state.facing === 'environment' && !!getNativeMacro();
// The native lens that should be streaming now, or null for the normal camera.
function wantedNativeLens() {
  if (macroNative()) return 'macro';
  if (!state.macro && useNativeUltra() && state.zoom < 0.999) return 'ultra';
  return null;
}

function zoomMin() {
  if (state.macro || state.facing !== 'environment') return 1;
  if (state.hw.supported && state.hw.min < 1) return state.hw.min;
  if (state.ultraId) return 0.5;
  return useNativeUltra() ? Math.max(0.3, getNativeUltra().min) : 1;
}

// Photos/videos from the native ultra-wide screen wait in the app's private inbox folder; they
// move into the in-app gallery and the inbox copy is deleted only once it is safely stored.
let importing = false;
async function importInbox() {
  const bridge = window.CameraBridge;
  if (importing || !bridge || !bridge.listInbox) return;
  importing = true;
  try {
    const names = JSON.parse(bridge.listInbox() || '[]');
    for (const name of names) {
      try {
        const res = await fetch(`inbox/${encodeURIComponent(name)}`);
        if (!res.ok) continue;
        const blob = await res.blob();
        const video = /\.mp4$/i.test(name);
        const thumb = await (video ? thumbFromVideoBlob(blob) : thumbFromImageBlob(blob)).catch(() => null);
        const m = name.match(/_(\d{8})_(\d{6})/);
        const created = m ? new Date(`${m[1].slice(0, 4)}-${m[1].slice(4, 6)}-${m[1].slice(6)}T${m[2].slice(0, 2)}:${m[2].slice(2, 4)}:${m[2].slice(4)}`).getTime() || Date.now() : Date.now();
        await store.addMedia({
          id: `uw-${name}`, kind: video ? 'video' : 'photo', mode: 'ultrawide', mime: blob.type || (video ? 'video/mp4' : 'image/jpeg'),
          blob, thumb, created, size: blob.size,
        });
        bridge.deleteInbox(name);
      } catch (err) {
        console.warn('inbox import failed; kept for next time', name, err);
      }
    }
    if (names.length) { refreshGalleryThumb(); if (state.screen === 'galleryScreen') renderGallery(); }
  } catch (err) {
    console.warn(err);
  } finally {
    importing = false;
  }
}

// The native ultra-wide lens streams its frames into the page (Android app, when the WebView
// cannot open that lens itself). The frames go through the same pipeline as every camera, so
// all modes, effects, the stabilizer and recording work with it.
const uwCanvas = document.createElement('canvas');
const uwCtx = uwCanvas.getContext('2d');
let uwGen = 0;
let uwHasFrame = false;
let uwFrameTs = ''; // sensor timestamp (ns since boot) of the latest native frame

// The current camera frame: the camera video, or the latest ultra-wide frame.
function frameSource() {
  if (state.nativeUW) return uwHasFrame ? { el: uwCanvas, w: uwCanvas.width, h: uwCanvas.height } : null;
  if (!video.videoWidth || video.readyState < 2) return null;
  return { el: video, w: video.videoWidth, h: video.videoHeight };
}

// Native frames come in the sensor's orientation: turn them upright for the current screen.
function uwRotation(sensor) {
  const a = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
  return (((sensor - a) % 360) + 360) % 360;
}

function drawRotated(target, bmp, rot) {
  const swap = rot % 180 !== 0;
  const W = swap ? bmp.height : bmp.width;
  const H = swap ? bmp.width : bmp.height;
  if (target.width !== W || target.height !== H) { target.width = W; target.height = H; }
  const ctx = target === uwCanvas ? uwCtx : target.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, W / 2, H / 2);
  ctx.rotate((rot * Math.PI) / 180);
  ctx.drawImage(bmp, -bmp.width / 2, -bmp.height / 2);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

async function uwPump(gen) {
  let seq = 0;
  let fails = 0;
  while (state.nativeUW && gen === uwGen) {
    let res;
    try {
      res = await fetch(`uw/frame?after=${seq}`, { cache: 'no-store' });
    } catch {
      if (++fails > 50) break;
      await new Promise((r) => setTimeout(r, 100));
      continue;
    }
    if (gen !== uwGen) break;
    if (res.status !== 200) continue;
    seq = Number(res.headers.get('X-Seq')) || seq + 1;
    state.uwSensor = Number(res.headers.get('X-Orientation')) || 90;
    const ts = res.headers.get('X-Timestamp');
    let bmp;
    try { bmp = await createImageBitmap(await res.blob()); } catch { continue; }
    if (gen !== uwGen) { bmp.close(); break; }
    drawRotated(uwCanvas, bmp, uwRotation(state.uwSensor));
    bmp.close();
    uwHasFrame = true;
    uwFrameTs = ts || '';
    if (state.screen === 'camScreen' && !document.hidden) tick(performance.now(), null);
  }
}

// A full-resolution still from the ultra-wide lens, turned like the stream frames.
async function fetchUltraStill() {
  try {
    const res = await fetch('uw/still', { cache: 'no-store' });
    if (res.status !== 200) return null;
    const bmp = await createImageBitmap(await res.blob(), { imageOrientation: 'none' });
    const c = document.createElement('canvas');
    drawRotated(c, bmp, uwRotation(state.uwSensor || 90));
    bmp.close();
    return c;
  } catch {
    return null;
  }
}

function enterNativeLens(kind) {
  if (state.nativeUW && state.nativeKind === kind) return;
  const switching = state.nativeUW;
  if (!switching) {
    stopLoop();
    stopVideoStream();
  }
  state.nativeUW = true;
  state.nativeKind = kind;
  state.lens = 'native';
  uwHasFrame = false;
  const b = window.CameraBridge;
  if (b.lensStart) b.lensStart(kind, state.mode === 'night');
  else b.ultraStart(state.mode === 'night');
  if (!switching) uwPump(++uwGen);
  buildZoomPresets();
  updateZoomUI();
  syncCalibration();
}

function leaveNativeUltra(reopen = true) {
  if (!state.nativeUW) return;
  state.nativeUW = false;
  state.nativeKind = null;
  state.lens = 'main';
  uwGen++;
  uwHasFrame = false;
  try { window.CameraBridge.ultraStop(); } catch { /* gone */ }
  if (reopen && state.screen === 'camScreen') reopenCamera();
}

// Events from the native ultra-wide camera.
window.__ultraEvent = (type, message) => {
  if (type === 'error') {
    if (state.rec) stopRecording('error');
    // A macro lens that cannot be used: macro goes on with the main camera's closest focus.
    const wasMacro = state.nativeKind === 'macro';
    if (wasMacro) delete getLensInfo().macro;
    state.zoom = wasMacro ? 2 : 1;
    leaveNativeUltra(true);
    buildZoomPresets();
    updateZoomUI();
    toast(wasMacro ? `${message}؛ ماکرو با نزدیک‌ترین فوکوس دوربین اصلی ادامه دارد.` : message, 5000);
  } else if (type === 'stopped') {
    // The app went to the background: the native camera closed itself (reopened on return).
    state.nativeUW = false;
    state.nativeKind = null;
    state.lens = 'main';
    uwGen++;
    uwHasFrame = false;
  }
};
const MACRO_STEPS = [1, 2, 3, 4];
function zoomMax() {
  if (state.macro) return MACRO_STEPS[MACRO_STEPS.length - 1];
  const steps = MODE_ZOOM[state.mode];
  return steps ? steps[state.facing][steps[state.facing].length - 1] : MAX_ZOOM[state.facing] || 15;
}

function updateMirror() {
  const mirror = state.facing === 'user';
  canvas.classList.toggle('mirror', mirror);
  minimap.classList.toggle('mirror', mirror);
  minimap.style.transform = mirror ? 'scaleX(-1)' : '';
}

// ---------------------------------------------------------------- zoom
function hwPart(z) { return state.hw.supported && state.lens === 'main' ? clamp(z, state.hw.min, state.hw.max) : 1; }

function setZoom(z) {
  state.zoom = clamp(z, zoomMin(), zoomMax());
  // While recording the lens cannot change: stay within the open lens's range.
  if (state.rec && (hasSeparateUltra() || useNativeUltra())) {
    state.zoom = state.lens === 'main' ? Math.max(state.zoom, 1) : Math.min(state.zoom, 0.999);
  }
  syncLens();
  requestHardwareZoom(hwPart(state.zoom));
  updateZoomUI();
}

// applyConstraints is slow, so requests are coalesced: only the latest wanted value is applied.
function requestHardwareZoom(v) {
  const hw = state.hw;
  if (!hw.supported || !state.track) return;
  hw.wanted = v;
  hw.seq = (hw.seq || 0) + 1;
  if (!hw.busy) runHardwareZoom(hw, state.track);
}

async function runHardwareZoom(hw, track) {
  hw.busy = true;
  let handled = -1;
  try {
    while (handled !== hw.seq) {
      handled = hw.seq;
      const step = hw.step > 0 ? hw.step : 0.1;
      const target = clamp(hw.min + Math.round((hw.wanted - hw.min) / step) * step, hw.min, hw.max);
      if (Math.abs(target - hw.applied) < step / 2) continue;
      await track.applyConstraints({ advanced: [{ zoom: target }] });
      if (track !== state.track) return;
      const s = track.getSettings();
      hw.applied = typeof s.zoom === 'number' ? s.zoom : target;
    }
  } catch (err) {
    console.warn('hardware zoom failed, using digital zoom only', err);
    if (track === state.track) { hw.supported = false; hw.applied = 1; }
  } finally {
    hw.busy = false;
    if (hw === state.hw) updateZoomUI();
  }
}

const fmtZoom = (z) => (z < 10 ? z.toFixed(1) : String(Math.round(z)));

function zoomToSlider(z) {
  const a = zoomMin();
  const b = zoomMax();
  return Math.round((1000 * Math.log(z / a)) / Math.log(b / a));
}
function sliderToZoom(v) {
  const a = zoomMin();
  const b = zoomMax();
  return a * Math.pow(b / a, v / 1000);
}

function buildZoomPresets() {
  const box = $('zoomPresets');
  box.textContent = '';
  const steps = state.macro ? MACRO_STEPS : MODE_ZOOM[state.mode] ? MODE_ZOOM[state.mode][state.facing] : PRESETS[state.facing];
  const list = steps.filter((p) => p <= zoomMax());
  // Ultra-wide steps, as wide as this camera really goes.
  const min = zoomMin();
  if (min < 1) {
    const wide = WIDE_STEPS.filter((z) => z >= min - 0.001);
    if (!wide.length || wide[0] > min + 0.05) wide.unshift(Math.round(min * 10) / 10);
    list.unshift(...wide);
  }
  for (const p of list) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.z = p;
    b.textContent = `${p}×`;
    box.appendChild(b);
  }
}

function updateZoomUI() {
  const z = state.zoom;
  $('zoomValue').textContent = `${fmtZoom(z)}×`;
  if (isPhotoMode()) $('resBtn').textContent = photoTier();
  const slider = $('zoomSlider');
  if (document.activeElement !== slider) slider.value = zoomToSlider(z);
  for (const b of $('zoomPresets').children) b.classList.toggle('active', Math.abs(Number(b.dataset.z) - z) / z < 0.03);
  updateZoomInfo();
}

function updateZoomInfo() {
  const hw = state.hw;
  const digital = Math.max(1, state.zoom / ((hw.supported && state.lens === 'main' ? hw.applied : 1) * lensFactor()));
  const parts = [];
  if (hw.supported) parts.push(`زوم سخت‌افزاری دوربین ${ltr(`${fmtZoom(hw.applied)}×`)}`);
  parts.push(`زوم دیجیتال ${ltr(`${fmtZoom(digital)}×`)}`);
  if (!hw.supported) parts.push('(این دوربین در مرورگر زوم سخت‌افزاری ندارد)');
  const fs = frameSource();
  const vw = fs ? fs.w : 0;
  const vh = fs ? fs.h : 0;
  if (digital > 1.05 && vw) {
    // How many real camera pixels end up on screen (the honest detail level at this zoom).
    const out = state.out.w ? state.out : { w: vw, h: vh };
    const srcA = vw / vh;
    const outA = out.w / out.h;
    const bw = srcA > outA ? outA / srcA : 1;
    const bh = srcA < outA ? srcA / outA : 1;
    parts.push(`جزئیات واقعی از دوربین: ${ltr(`${Math.max(1, Math.round((bw / digital) * vw))}×${Math.max(1, Math.round((bh / digital) * vh))}`)} پیکسل`);
  }
  $('zoomInfo').textContent = parts.join(' · ');
}

// ---------------------------------------------------------------- rendering
const even = (n) => Math.max(2, Math.floor(n / 2) * 2);

function fitBox(vw, vh, box) {
  const landscape = vw >= vh;
  const s = Math.min((landscape ? box.long : box.short) / vw, (landscape ? box.short : box.long) / vh);
  return { w: even(vw * s), h: even(vh * s) };
}

function photoTier() {
  if (state.facing === 'user') return state.zoom <= 3.001 ? '8K' : '5K';
  return state.zoom <= 5.001 ? '8K' : '4K';
}

function photoSize(vw, vh) { return fitBox(vw, vh, PHOTO_RES[photoTier()]); }

// Video resolution: 4K, or 1080p for slow motion and on phones that cannot keep up with 4K.
function videoSize(vw, vh) {
  const box = state.mode === 'slow' || perf.level >= 1 ? QUALITIES[1080] : QUALITIES['4k'];
  if (state.mode === 'cinema') {
    // Cinemascope 2.39:1 frame.
    const long = box.long;
    const short = even(long / 2.39);
    return vw >= vh ? { w: long, h: short } : { w: short, h: long };
  }
  return fitBox(vw, vh, box);
}

function computeCrop(vw, vh, W, H, digital, offX = 0, offY = 0) {
  const srcA = vw / vh;
  const outA = W / H;
  let bw = 1;
  let bh = 1;
  if (srcA > outA + 1e-6) bw = outA / srcA;
  else if (srcA < outA - 1e-6) bh = srcA / outA;
  const w = bw / digital;
  const h = bh / digital;
  state.panX = clamp(state.panX, w / 2, 1 - w / 2);
  state.panY = clamp(state.panY, h / 2, 1 - h / 2);
  // The stabilizer's offset moves only this frame's crop, never the user's own framing.
  const cx = clamp(state.panX + offX, w / 2, 1 - w / 2);
  const cy = clamp(state.panY + offY, h / 2, 1 - h / 2);
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

function sharpFor(mag) {
  if (mag <= 1.05) return 0.12;
  return Math.min(0.75, 0.12 + (mag - 1) * 0.3);
}

const loop = { running: false, mode: 'raf', handle: 0, lastCb: 0, gen: 0, frames: 0, errors: 0 };

function startLoop() {
  stopLoop();
  loop.running = true;
  loop.mode = 'requestVideoFrameCallback' in HTMLVideoElement.prototype ? 'rvfc' : 'raf';
  loop.lastCb = performance.now();
  schedule(++loop.gen);
}

function stopLoop() {
  loop.running = false;
  loop.gen++;
  try {
    if (loop.mode === 'rvfc' && video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(loop.handle);
    else cancelAnimationFrame(loop.handle);
  } catch { /* ignore */ }
}

function schedule(gen) {
  if (!loop.running || gen !== loop.gen) return;
  if (loop.mode === 'rvfc') {
    loop.handle = video.requestVideoFrameCallback((now, meta) => {
      if (gen !== loop.gen) return;
      loop.lastCb = performance.now();
      tick(now, meta);
      schedule(gen);
    });
  } else {
    loop.handle = requestAnimationFrame((now) => {
      if (gen !== loop.gen) return;
      loop.lastCb = performance.now();
      tick(now, null);
      schedule(gen);
    });
  }
}

// Some browsers never fire requestVideoFrameCallback for a hidden source video: fall back.
setInterval(() => {
  if (loop.running && loop.mode === 'rvfc' && !document.hidden && video.readyState >= 2
    && performance.now() - loop.lastCb > 1200) {
    try { video.cancelVideoFrameCallback(loop.handle); } catch { /* ignore */ }
    loop.mode = 'raf';
    schedule(++loop.gen);
  }
}, 700);

function tick(now, meta) {
  try {
    processFrame(now, meta);
    loop.errors = 0;
  } catch (err) {
    if (loop.errors++ < 3) console.error(err);
    if (state.rec && state.rec.kind !== 'video' && loop.errors > 30) stopRecording('error');
  }
}

// The live preview is rendered at screen resolution; the full output resolution (up to 4K)
// is used for the photo itself and for the whole duration of a recording.
let stageSize = { w: 0, h: 0 };
function measureStage() {
  const r = stage.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, perf.level >= 2 ? 1 : 2);
  // A hidden stage measures 0x0: never keep that, measure again on the next frame.
  stageSize = r.width > 0 && r.height > 0 ? { w: r.width * dpr, h: r.height * dpr } : { w: 0, h: 0 };
}
window.addEventListener('resize', measureStage);
window.addEventListener('orientationchange', () => setTimeout(measureStage, 300));

// The preview is drawn at the screen's own pixel resolution: a phone screen cannot show more,
// so it looks the same as 4K/8K while costing a fraction of the work. Photos and recordings
// switch the canvas to their full resolution only for that photo or recording.
//
// Performance ladder, so the app never stays laggy or overheats a phone:
//   level 0: 4K camera stream, preview at up to 2x device pixels
//   level 1: 1080p camera stream and 1080p video
//   level 2: also a 1x-density preview and slower face tracking
// A level is chosen when the frame rate stays low, and is remembered for 3 days so a slower
// phone starts smooth next time.
const PERF_KEY = 'camera.perf';
const perf = { frames: 0, since: 0, slowRuns: 0, level: 0, downAfterRec: false };
try {
  const p = JSON.parse(localStorage.getItem(PERF_KEY) || 'null');
  if (p && Date.now() - p.at < 3 * 864e5) perf.level = Math.min(2, Math.max(0, p.level | 0));
} catch { /* no saved level */ }
// Builds made for a mid-range phone (e.g. Camera-A71.apk) start in the lighter level right away.
if (window.__CAMERA_PROFILE === 'a71') perf.level = Math.max(perf.level, 1);

function stepDown() {
  if (perf.level >= 2) return;
  perf.level++;
  try { localStorage.setItem(PERF_KEY, JSON.stringify({ level: perf.level, at: Date.now() })); } catch { /* ignore */ }
  measureStage();
  if (perf.level === 1 && !state.busy && !state.rec) reopenCamera();
  updateTopbar();
}

function checkSpeed(now) {
  if (document.hidden || state.mode === 'slow' || perf.level >= 2) { perf.since = 0; return; }
  if (!perf.since) { perf.since = now; perf.frames = 0; return; }
  perf.frames++;
  const elapsed = now - perf.since;
  if (elapsed < 2500) return;
  const fps = (perf.frames * 1000) / elapsed;
  perf.slowRuns = fps < Math.min(24, (state.trackFps || 30) * 0.8) ? perf.slowRuns + 1 : 0;
  perf.since = now;
  perf.frames = 0;
  if (perf.slowRuns >= 2) {
    perf.slowRuns = 0;
    // Never change resolution in the middle of a recording: do it when it stops.
    if (state.rec) perf.downAfterRec = true;
    else stepDown();
  }
}

function previewSize(out) {
  if (!stageSize.w) measureStage();
  if (!stageSize.w) return out;
  const s = Math.min(1, stageSize.w / out.w, stageSize.h / out.h);
  return { w: even(out.w * s), h: even(out.h * s) };
}

function drawCurrent() {
  const vw = renderer.sourceW;
  const vh = renderer.sourceH;
  if (!vw || !vh) return null;
  const hwApplied = state.hw.supported && state.lens === 'main' ? state.hw.applied : 1;
  state.digital = Math.max(1, state.zoom / (hwApplied * lensFactor()));
  const st = stabOffset(vw, vh, hwApplied);
  // The stabilizer needs room around the picture to move it: a zoomed picture already has it,
  // so only an unzoomed one is cropped tighter.
  const scale = st ? Math.max(state.digital, stabMargin()) : state.digital;
  const crop = computeCrop(vw, vh, canvas.width, canvas.height, scale, st ? st.x : 0, st ? st.y : 0);
  renderer.roll = st ? st.roll : 0;
  state.crop = crop;
  let sharp = sharpFor(canvas.width / (crop.w * vw));
  if (state.photoRequest && state.photoRequest.fusion) sharp = Math.min(1.1, sharp * 1.6 + 0.15);
  applyBeauty();
  return { crop, sharp };
}

function processFrame(now, meta) {
  const src = frameSource();
  if (!src) return;
  let el = src.el;
  let vw = src.w;
  let vh = src.h;
  // A full-resolution ultra-wide still replaces the stream frame for the photo itself.
  if (state.photoRequest && state.stillSource) {
    el = state.stillSource;
    vw = el.width;
    vh = el.height;
  }
  const out = videoSize(vw, vh);
  if (out.w !== state.out.w || out.h !== state.out.h) {
    state.out = out;
    updateTopbar();
  }
  if (night.pending && !state.photoRequest) { state.photoRequest = night.pending; night.pending = null; }
  let target = state.locked || (state.photoRequest ? photoSize(vw, vh) : previewSize(out));
  if (target.w !== canvas.width || target.h !== canvas.height) {
    // A phone whose GPU cannot hold an 8K/5K picture gets the photo in 4K instead.
    if (!renderer.setSize(target.w, target.h) && state.photoRequest) {
      target = fitBox(vw, vh, PHOTO_RES['4K']);
      renderer.setSize(target.w, target.h);
    }
  }
  if (!renderer.upload(el, vw, vh)) return;
  measureFrameLag(meta);
  if (calib.active && stabilizer.on && !state.photoRequest && !night.cap) calibrateFrame(el, vw, vh);
  if (night.cap && !state.photoRequest) nightFrame(vw, vh);
  renderer.nightGain = state.mode === 'night' ? night.gain : 0;
  const { crop, sharp } = drawCurrent();
  const rec = state.rec;
  if (rec && rec.kind === 'slow') slowFrame(rec, now, meta, crop, sharp);
  // Night preview: also average with the previous frame for a calmer, less noisy picture.
  renderer.draw({ crop, sharp, blend: state.mode === 'night' && !state.photoRequest ? 0.4 : 0 });
  if (rec && rec.kind === 'fast') fastFrame(rec, now);
  if (state.photoRequest) {
    const req = state.photoRequest;
    state.photoRequest = null;
    const W = canvas.width;
    const H = canvas.height;
    // Both read the canvas synchronously, before the next (preview-sized) frame.
    let raw = null;
    if (req.raw) {
      // The camera's own pixels of the zoomed area, for the AI to upscale afterwards.
      const sx = crop.x * vw;
      const sy = crop.y * vh;
      const sw = crop.w * vw;
      const sh = crop.h * vh;
      if (sw >= 8 && sh >= 8) {
        raw = document.createElement('canvas');
        raw.width = Math.round(sw);
        raw.height = Math.round(sh);
        raw.getContext('2d').drawImage(el, sx, sy, sw, sh, 0, 0, raw.width, raw.height);
      }
    }
    // For a full-resolution still taken right after (zoomed photos): the area around the
    // zoomed part as the camera saw it now, to find the same spot in the still.
    let context = null;
    if (req.context) {
      const cw = Math.min(1, crop.w * 2);
      const ch = Math.min(1, crop.h * 2);
      const rect = { x: clamp(crop.x + crop.w / 2 - cw / 2, 0, 1 - cw), y: clamp(crop.y + crop.h / 2 - ch / 2, 0, 1 - ch), w: cw, h: ch };
      const k = Math.min(1, 128 / Math.max(cw * vw, ch * vh));
      const c = document.createElement('canvas');
      c.width = Math.max(16, Math.round(cw * vw * k));
      c.height = Math.max(16, Math.round(ch * vh * k));
      c.getContext('2d').drawImage(el, rect.x * vw, rect.y * vh, cw * vw, ch * vh, 0, 0, c.width, c.height);
      context = { canvas: c, rect, crop: { ...crop }, vw, vh, hw: state.hw.supported && state.lens === 'main' ? state.hw.applied : 1, roll: renderer.roll || 0 };
    }
    req.resolve({ W, H, raw, context, blob: canvasToBlob(canvas, 'image/jpeg', 0.95), thumb: thumbFromSource(canvas, W, H).catch(() => null) });
    renderer.useAccum = false;
    state.stillSource = null;
  }
  if (!glChecked && renderer.kind === 'webgl' && ++glCheckFrames >= 30) checkGlPicture(el, vw, vh);
  if (++loop.frames % 10 === 0) {
    drawMinimap(src.el, src.w, src.h, crop);
    if (state.mode === 'night') updateNightGain();
  }
  checkSpeed(now);
}

// Some older engines upload camera video to WebGL as a black picture. Compare the drawn picture
// with the camera's own: if only ours is black, draw with plain 2D canvas instead.
let glChecked = false;
let glCheckFrames = 0;
const probe = document.createElement('canvas');
probe.width = 8;
probe.height = 8;
function checkGlPicture(el, vw, vh) {
  glChecked = true;
  if (!renderer.looksBlack()) return;
  let max = 0;
  try {
    const ctx = probe.getContext('2d');
    ctx.drawImage(el, 0, 0, vw, vh, 0, 0, 8, 8);
    const d = ctx.getImageData(0, 0, 8, 8).data;
    for (let i = 0; i < d.length; i += 4) max = Math.max(max, d[i], d[i + 1], d[i + 2]);
  } catch { return; }
  if (max < 12) return; // the camera itself sees darkness
  console.warn('WebGL shows black: switching to 2D drawing');
  renderer.fallback2D();
  canvas = renderer.canvas;
  updateMirror();
}

function drawMinimap(el, vw, vh, crop) {
  const visible = state.digital > 1.05 && state.screen === 'camScreen';
  minimap.hidden = !visible;
  // Night mode also reads the scene's brightness from this small picture.
  if (!visible && state.mode !== 'night') return;
  const w = 160;
  const h = Math.max(40, Math.round((w * vh) / vw));
  if (minimap.width !== w || minimap.height !== h) { minimap.width = w; minimap.height = h; }
  minimapCtx.drawImage(el, 0, 0, w, h);
  minimapCtx.strokeStyle = '#ffcc33';
  minimapCtx.lineWidth = 2;
  const rw = Math.max(3, crop.w * w);
  const rh = Math.max(3, crop.h * h);
  minimapCtx.strokeRect(crop.x * w + crop.w * w / 2 - rw / 2, crop.y * h + crop.h * h / 2 - rh / 2, rw, rh);
}

function resumeCamera() {
  acquireWakeLock();
  if (state.beauty.on) startTracker();
  syncSegmenter();
  syncStabilizer();
  const lens = wantedNativeLens();
  if (lens) {
    if (!state.nativeUW || state.nativeKind !== lens) enterNativeLens(lens);
    return;
  }
  if (state.track && state.track.readyState === 'live') {
    if (!loop.running) startLoop();
  } else if (state.stream || state.screen === 'camScreen') {
    reopenCamera();
  }
}

function pauseCamera() {
  stopLoop();
  leaveNativeUltra(false);
  stopTracker();
  if (segmenter) segmenter.stop();
  stabilizer.stop();
  releaseWakeLock();
  if (state.torch) setTorch(false);
}

// ---------------------------------------------------------------- wake lock
let wakeLock = null;
async function acquireWakeLock() {
  if (wakeLock || document.hidden || !('wakeLock' in navigator)) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => { wakeLock = null; });
  } catch { wakeLock = null; }
}
function releaseWakeLock() {
  if (wakeLock && !state.rec) { wakeLock.release().catch(() => {}); wakeLock = null; }
}

// ---------------------------------------------------------------- gestures
const pointers = new Map();
let gesture = null;

function displayedRect() {
  const r = stage.getBoundingClientRect();
  const a = canvas.width / canvas.height || 16 / 9;
  let w = r.width;
  let h = r.width / a;
  if (h > r.height) { h = r.height; w = r.height * a; }
  return { x: r.left + (r.width - w) / 2, y: r.top + (r.height - h) / 2, w, h };
}

function pinchDistance() {
  const p = [...pointers.values()];
  return Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1;
}

function beginPan(x, y) {
  gesture = { type: 'pan', x0: x, y0: y, px: state.panX, py: state.panY, t0: performance.now(), moved: false };
}

stage.addEventListener('pointerdown', (e) => {
  try { stage.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) gesture = { type: 'pinch', d0: pinchDistance(), z0: state.zoom };
  else if (pointers.size === 1) beginPan(e.clientX, e.clientY);
});

stage.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId) || !gesture) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (gesture.type === 'pinch' && pointers.size >= 2) {
    setZoom(gesture.z0 * (pinchDistance() / gesture.d0));
  } else if (gesture.type === 'pan') {
    const dxp = e.clientX - gesture.x0;
    const dyp = e.clientY - gesture.y0;
    if (Math.hypot(dxp, dyp) > 8) gesture.moved = true;
    if (state.digital > 1.001 && gesture.moved) {
      const r = displayedRect();
      let dx = dxp / r.w;
      const dy = dyp / r.h;
      if (state.facing === 'user') dx = -dx;
      state.panX = gesture.px - dx * state.crop.w;
      state.panY = gesture.py - dy * state.crop.h;
    }
  }
});

function endPointer(e) {
  if (!pointers.has(e.pointerId)) return;
  pointers.delete(e.pointerId);
  if (gesture && gesture.type === 'pan' && !gesture.moved && performance.now() - gesture.t0 < 350 && e.type === 'pointerup') {
    tapToFocus(e.clientX, e.clientY);
  }
  if (pointers.size === 1) {
    const p = [...pointers.values()][0];
    beginPan(p.x, p.y);
    gesture.moved = true;
  } else if (pointers.size === 0) {
    gesture = null;
  }
}
stage.addEventListener('pointerup', endPointer);
stage.addEventListener('pointercancel', endPointer);

stage.addEventListener('wheel', (e) => {
  e.preventDefault();
  setZoom(state.zoom * Math.exp(-e.deltaY * 0.0015));
}, { passive: false });

async function tapToFocus(x, y) {
  if (!state.focusSupported || !state.track) return;
  const r = displayedRect();
  let u = (x - r.x) / r.w;
  const v = (y - r.y) / r.h;
  if (u < 0 || u > 1 || v < 0 || v > 1) return;
  if (state.facing === 'user') u = 1 - u;
  const c = state.crop;
  const point = { x: clamp(c.x + u * c.w, 0, 1), y: clamp(c.y + v * c.h, 0, 1) };
  const ring = $('focusRing');
  ring.hidden = true;
  ring.style.left = `${x - stage.getBoundingClientRect().left}px`;
  ring.style.top = `${y - stage.getBoundingClientRect().top}px`;
  void ring.offsetWidth;
  ring.hidden = false;
  clearTimeout(tapToFocus.t);
  tapToFocus.t = setTimeout(() => { ring.hidden = true; }, 1200);
  try {
    await state.track.applyConstraints({ advanced: [{ pointsOfInterest: [point], focusMode: 'single-shot' }] });
  } catch {
    try { await state.track.applyConstraints({ advanced: [{ pointsOfInterest: [point] }] }); } catch { /* unsupported */ }
  }
}

// ---------------------------------------------------------------- top bar / modes
function qualityLabel(w, h) {
  const m = Math.max(w, h);
  if (m >= 3800) return '4K';
  if (m >= 2500) return '2.5K';
  if (m >= 1900) return '1080p';
  if (m >= 1260) return '720p';
  return `${Math.min(w, h)}p`;
}

function updateTopbar() {
  $('resBtn').textContent = isPhotoMode() ? photoTier() : (state.out.w > 2 ? qualityLabel(state.out.w, state.out.h) : '4K');
  $('torchBtn').hidden = !state.torchSupported;
  $('torchBtn').classList.toggle('on', state.torch);
  $('micBtn').classList.toggle('on', state.micOn);
  $('micBtn').setAttribute('aria-pressed', String(state.micOn));
  const fps = $('fpsInfo');
  fps.hidden = state.mode !== 'slow';
  fps.textContent = `${Math.round(state.trackFps)} fps`;
}

function renderModeOptions() {
  const box = $('modeOptions');
  box.textContent = '';
  const add = (html) => { const s = document.createElement('span'); s.textContent = html; box.appendChild(s); };
  const btn = (label, active, onClick) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.classList.toggle('active', active);
    b.addEventListener('click', onClick);
    box.appendChild(b);
  };
  if (state.mode === 'fast') {
    add('هر');
    for (const i of TL_INTERVALS) {
      btn(`${faNum(i)} ثانیه`, i === state.tlInterval, () => { state.tlInterval = i; saveSettings(); renderModeOptions(); });
    }
    add(`یک فریم ← ${faNum(Math.round(state.tlInterval * OUT_FPS))} برابر سریع‌تر · بدون صدا`);
  } else if (state.mode === 'slow') {
    for (const f of SLOW_FACTORS) {
      btn(`${faNum(f)}× آهسته`, f === state.slowFactor, () => { state.slowFactor = f; saveSettings(); renderModeOptions(); });
    }
    add('بدون صدا');
  } else if (state.mode === 'cinema') {
    btn(state.cinemaBlur ? 'پس‌زمینه تار (پرتره): روشن' : 'پس‌زمینه تار (پرتره): خاموش', state.cinemaBlur, () => {
      if (state.rec) return;
      state.cinemaBlur = !state.cinemaBlur;
      saveSettings();
      renderModeOptions();
      syncSegmenter();
    });
  } else if (state.mode === 'video' && !state.micOn) {
    add('🎤 صدا خاموش است؛ برای ضبط صدا دکمه میکروفون بالا را بزن');
  }
  // Macro: photo, portrait, night, video, cinematic and fast video.
  if (state.mode !== 'slow') {
    btn(state.macro ? '🌸 ماکرو: روشن' : '🌸 ماکرو', state.macro, () => setMacro(!state.macro));
  }
}

function updateModeUI() {
  for (const b of $('modes').children) b.classList.toggle('active', b.dataset.mode === state.mode);
  const sh = $('shutterBtn');
  sh.className = `shutter ${isPhotoMode() ? '' : state.mode === 'cinema' ? 'video' : state.mode}`.trim();
  sh.setAttribute('aria-label', isPhotoMode() ? 'گرفتن عکس' : 'شروع ضبط');
  renderModeOptions();
  updateTopbar();
}

async function setMode(mode) {
  if (state.rec || state.busy || mode === state.mode) return;
  if ((mode === 'fast' || mode === 'slow') && !webCodecsSupported()) {
    toast('این مرورگر از ساخت ویدیوی سریع/آهسته پشتیبانی نمی‌کند. لطفاً Chrome یا Safari به‌روز را استفاده کن.', 5000);
    return;
  }
  const before = profileFor(state.mode);
  if (mode === 'slow' && state.macro) setMacro(false, true);
  state.mode = mode;
  saveSettings();
  updateModeUI();
  buildZoomPresets();
  setZoom(state.zoom);
  syncSegmenter();
  if (state.nativeUW) { try { window.CameraBridge.ultraNight(mode === 'night'); } catch { /* older app */ } }
  if (profileFor(mode) !== before && state.track) {
    state.busy = true;
    try { await reopenCamera(); } finally { state.busy = false; updateTopbar(); }
    if (mode === 'slow' && state.trackFps <= 31) {
      toast(`دوربین این دستگاه در مرورگر حداکثر ${faNum(Math.round(state.trackFps))} فریم در ثانیه می‌دهد؛ فریم‌های بین آن‌ها ساخته می‌شود تا حرکت نرم بماند.`, 6000);
    }
  }
}

// ---------------------------------------------------------------- mic / torch / flip / quality
async function ensureMic() {
  const t = state.audioStream && state.audioStream.getAudioTracks()[0];
  if (t && t.readyState === 'live') return t;
  try {
    state.audioStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true },
      video: false,
    });
    return state.audioStream.getAudioTracks()[0] || null;
  } catch (err) {
    console.warn('microphone', err);
    return null;
  }
}

function releaseMic() {
  if (state.audioStream) for (const t of state.audioStream.getTracks()) t.stop();
  state.audioStream = null;
}

async function toggleMic() {
  if (state.rec) return;
  if (state.micOn) {
    state.micOn = false;
    releaseMic();
    toast('میکروفون خاموش شد.');
  } else {
    const t = await ensureMic();
    if (t) { state.micOn = true; toast('میکروفون روشن شد؛ ویدیوها با صدا ضبط می‌شوند.'); }
    else toast('اجازه میکروفون داده نشد. از تنظیمات سایت در مرورگر، «میکروفون» را مجاز کن.', 5000);
  }
  saveSettings();
  updateTopbar();
  renderModeOptions();
}

async function setTorch(on) {
  if (!state.track || !state.torchSupported) return;
  try {
    await state.track.applyConstraints({ advanced: [{ torch: on }] });
    state.torch = on;
  } catch {
    state.torch = false;
  }
  updateTopbar();
}

async function flipCamera() {
  if (state.busy || (state.rec && state.rec.kind !== 'video')) return;
  if (state.nativeUW) leaveNativeUltra(false);
  state.busy = true;
  const old = state.facing;
  state.facing = old === 'user' ? 'environment' : 'user';
  state.deviceId = null;
  state.lens = 'main';
  state.zoom = 1;
  state.panX = 0.5;
  state.panY = 0.5;
  try {
    const ok = await reopenCamera();
    if (!ok && !state.track) {
      state.facing = old;
      await reopenCamera();
    }
    if (state.macro) {
      buildZoomPresets();
      if (macroNative()) syncLens();
      else setZoom(2);
    }
  } finally {
    state.busy = false;
    saveSettings();
  }
}

// ---------------------------------------------------------------- macro
// The real macro lens where the phone has one (opened natively, like the ultra-wide); otherwise
// (front cameras, phones without a macro lens) the camera's own closest focus plus a 2x close-up.
async function applyMacroFocus(on) {
  const t = state.track;
  if (!t || !t.applyConstraints) return null;
  let caps = {};
  try { caps = (t.getCapabilities && t.getCapabilities()) || {}; } catch { caps = {}; }
  const modes = Array.isArray(caps.focusMode) ? caps.focusMode : [];
  const fd = caps.focusDistance;
  try {
    if (on && fd && typeof fd.min === 'number' && fd.min > 0 && modes.includes('manual')) {
      await t.applyConstraints({ advanced: [{ focusMode: 'manual', focusDistance: fd.min }] });
      return fd.min;
    }
    if (!on && modes.includes('continuous')) await t.applyConstraints({ advanced: [{ focusMode: 'continuous' }] });
  } catch { /* the camera keeps focusing on its own */ }
  return null;
}

async function setMacro(on, quiet = false) {
  if (state.rec || on === state.macro) return;
  state.macro = on;
  state.panX = 0.5;
  state.panY = 0.5;
  renderModeOptions();
  if (on && macroNative()) {
    state.zoom = 1;
    buildZoomPresets();
    enterNativeLens('macro');
    updateZoomUI();
    const m = getNativeMacro();
    if (!quiet) toast(`🌸 ماکرو با لنز ماکروی واقعی این گوشی${m && m.cm ? ` · گوشی را حدود ${faNum(Math.round(m.cm))} سانتی‌متر از سوژه نگه دار` : ''}`, 4000);
    return;
  }
  if (on) {
    if (state.nativeUW) leaveNativeUltra(true);
    if (state.opening) { try { await state.opening; } catch { /* reopened below */ } }
    buildZoomPresets();
    setZoom(2);
    const dist = await applyMacroFocus(true);
    if (!quiet) {
      toast(`🌸 این دوربین لنز ماکرو ندارد؛ ماکرو با نزدیک‌ترین فوکوس خودِ دوربین${dist ? ` (حدود ${faNum(Math.round(dist * 100))} سانتی‌متر)` : ''} و نمای نزدیک ۲× انجام می‌شود.`, 5000);
    }
    return;
  }
  if (state.nativeUW && state.nativeKind === 'macro') leaveNativeUltra(true);
  else applyMacroFocus(false);
  buildZoomPresets();
  setZoom(1);
}

function showQualityInfo() {
  const back = 'دوربین عقب: تا ۵× عکس 8K، تا ۱۵× عکس 4K';
  const front = 'دوربین جلو: تا ۳× عکس 8K، تا ۶× عکس 5K';
  const vid = perf.level >= 1 ? 'ویدیو: 1080p (برای روان ماندن این گوشی)' : 'ویدیو: 4K';
  toast(`${state.facing === 'user' ? front : back} · ${vid}`, 4500);
}

// ---------------------------------------------------------------- capture
function bitrateFor(W, H) {
  const px = W * H;
  if (px >= 3840 * 2160 * 0.9) return 40e6;
  if (px >= 2560 * 1440 * 0.9) return 24e6;
  if (px >= 1920 * 1080 * 0.9) return 14e6;
  if (px >= 1280 * 720 * 0.9) return 7e6;
  return 4e6;
}

function pickMime(withAudio) {
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) return '';
  const list = withAudio
    ? ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4;codecs=avc1,opus', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
    : ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  return list.find((t) => { try { return MediaRecorder.isTypeSupported(t); } catch { return false; } }) || '';
}

function flash() {
  const f = $('flash');
  f.classList.remove('go');
  void f.offsetWidth;
  f.classList.add('go');
}

// Photos are saved the instant the shutter is pressed: the current frame, rendered at the
// full output resolution (4K). With AI on and digital zoom in use, the camera pixels of that
// same instant are then upscaled by the on-device AI in the background and replace the photo.
let photoRenderer = null;
let aiQueue = Promise.resolve();

function fitCanvas(src, W, H, sharp = 0.35) {
  if (src.width >= W) {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, W, H);
    return c;
  }
  if (!photoRenderer) photoRenderer = new Renderer(document.createElement('canvas'));
  if (photoRenderer.kind === 'webgl') {
    photoRenderer.setSize(W, H);
    if (photoRenderer.upload(src, src.width, src.height)) {
      photoRenderer.draw({ crop: { x: 0, y: 0, w: 1, h: 1 }, sharp });
      // Copied at once: the next photo reuses the same GPU canvas.
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      c.getContext('2d').drawImage(photoRenderer.canvas, 0, 0);
      return c;
    }
  }
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, W, H);
  return c;
}

// Which AI model and scale suit a zoomed part of `rw` x `rh` real camera pixels for a W x H
// photo: the larger, finer "medium" model for the small parts of high zoom, the fast one for
// larger parts; null when the part already has (nearly) the photo's resolution.
function aiPlan(rw, rh, W, H) {
  const need = Math.max(W / rw, H / rh);
  if (need < 1.6) return null;
  const px = rw * rh;
  const plans = need >= 3
    ? [{ scale: 4, size: 'medium', cap: 0.12e6 }, { scale: 4, size: 'slim', cap: 0.3e6 }, { scale: 2, size: 'slim', cap: 1.0e6 }]
    : [{ scale: 2, size: 'medium', cap: 0.3e6 }, { scale: 2, size: 'slim', cap: 1.0e6 }];
  // A plan that must first shrink the part so much that its result is hardly larger is no gain.
  return plans.find((p) => px <= p.cap) || plans.find((p) => Math.sqrt(p.cap / px) * p.scale >= 1.3) || null;
}

async function aiUpgradePhoto(item, raw, W, H) {
  try {
    const plan = aiPlan(raw.width, raw.height, W, H);
    if (!plan) return;
    const { scale, cap } = plan;
    let src = raw;
    if (raw.width * raw.height > cap) {
      const k = Math.sqrt(cap / (raw.width * raw.height));
      src = document.createElement('canvas');
      src.width = Math.round(raw.width * k);
      src.height = Math.round(raw.height * k);
      const ctx = src.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(raw, 0, 0, src.width, src.height);
    }
    // Wait while recording, and give the preview room between AI tiles.
    while (state.rec) await new Promise((r) => setTimeout(r, 500));
    const up = await superResolve(src, src.width, src.height, { scale, size: plan.size, pace: perf.level ? 80 : 40 });
    const final = fitCanvas(up, W, H, 0.25);
    const thumb = await thumbFromSource(final, W, H).catch(() => item.thumb);
    const blob = await canvasToBlob(final, 'image/jpeg', 0.95);
    Object.assign(item, { blob, thumb, size: blob.size, ai: true });
    await store.addMedia(item);
    setGalleryThumb(thumb);
    toast('✨ عکس زوم‌شده با هوش مصنوعی واضح‌تر شد.', 2200);
  } catch (err) {
    console.warn('AI zoom unavailable', err);
    toast('هوش مصنوعی آماده نبود؛ همان عکس معمولی ذخیره ماند.', 3000);
  }
}

// The camera's own full-resolution still is used for zoomed photos in the Android app.
const canTakeStill = () => !!(window.CameraBridge && window.CameraBridge.lenses)
  && !!(state.facing === 'user' ? getLensInfo().front : getLensInfo().main);
const screenAngle = () => (screen.orientation && screen.orientation.angle) || window.orientation || 0;

async function takePhoto() {
  if (!frameSource() || !(loop.running || state.nativeUW)) return;
  flash();
  try {
    const wantAI = state.aiZoom && state.mode === 'photo' && state.digital > 1.3 && !beautyActive();
    // Zoomed photo: the zoomed part comes from the camera's full-resolution still, taken right
    // after this instant photo (which is saved at once and kept if the still is not possible).
    const still = state.mode === 'photo' && !state.nativeUW && !state.macro && state.zoom >= 1.5 && !beautyActive() && canTakeStill()
      && Math.abs(renderer.roll || 0) < 0.03;
    // Ultra-wide / macro (native lens): the photo comes from that lens's full-resolution still.
    if (state.nativeUW && (state.mode === 'photo' || state.mode === 'portrait')) state.stillSource = await fetchUltraStill();
    const fusion = state.mode === 'photo' && !still && !state.stillSource && state.digital >= 1.8 && renderer.kind === 'webgl';
    const shot = state.mode === 'night' && renderer.kind === 'webgl' ? await takeStackedPhoto(NIGHT_FRAMES, 'night')
      : fusion ? await takeStackedPhoto(ZOOM_FUSION_FRAMES, 'zoom') : await new Promise((resolve, reject) => {
      state.photoRequest = { resolve, raw: wantAI, context: still };
      setTimeout(() => {
        if (state.photoRequest) { state.photoRequest = null; reject(new Error('no-frame')); }
      }, 5000);
    });
    const { W, H } = shot;
    const [blob, thumb] = await Promise.all([shot.blob, shot.thumb]);
    const item = await saveMedia({ kind: 'photo', mode: state.mode, mime: 'image/jpeg', blob, thumb, width: W, height: H });
    if (shot.context) {
      const hi = await captureZoomStill(shot.context);
      if (hi) {
        const final = fitCanvas(hi, W, H, sharpFor(Math.max(W / hi.width, H / hi.height)));
        const [b2, t2] = await Promise.all([canvasToBlob(final, 'image/jpeg', 0.95), thumbFromSource(final, W, H).catch(() => item.thumb)]);
        Object.assign(item, { blob: b2, thumb: t2, size: b2.size, full: true });
        await store.addMedia(item);
        setGalleryThumb(t2);
        const ai = state.aiZoom && aiPlan(hi.width, hi.height, W, H);
        toast(`عکس با پیکسل‌های واقعی حسگر ذخیره شد (${ltr(`${hi.width}×${hi.height}`)} پیکسل واقعی ← ${ltr(`${W}×${H}`)})${ai ? ' · هوش مصنوعی در حال واضح‌کردن…' : ''}`, 3000);
        if (ai) aiQueue = aiQueue.then(() => aiUpgradePhoto(item, hi, W, H));
        return;
      }
      toast('عکس ذخیره شد (عکس کامل حسگر این بار ممکن نشد).', 2000);
    }
    if (shot.raw) {
      toast('عکس ذخیره شد · هوش مصنوعی در حال واضح‌کردن آن…', 2000);
      const raw = shot.raw;
      aiQueue = aiQueue.then(() => aiUpgradePhoto(item, raw, W, H));
    } else if (!shot.context) {
      const long = Math.max(W, H);
      const tier = long >= 5700 ? '8K' : long >= 5000 ? '5K' : qualityLabel(W, H);
      toast(`عکس ذخیره شد (${ltr(`${tier} · ${W}×${H}`)})`, 1500);
    }
  } catch (err) {
    console.error(err);
    toast('گرفتن عکس ناموفق بود.');
  }
}

// Releases the camera for a moment, takes the camera's own full-resolution still natively and
// returns the zoomed part of it (upright canvas, real sensor pixels), or null.
async function captureZoomStill(cx) {
  const facing = state.facing;
  toast('📷 عکس با وضوح کامل حسگر دوربین… گوشی را ثابت نگه دار', 2500);
  state.busy = true;
  stopLoop();
  stopVideoStream();
  let got = null;
  try {
    await new Promise((r) => setTimeout(r, 150));
    const res = await fetch(`shot?facing=${facing === 'user' ? 'front' : 'back'}`, { cache: 'no-store' });
    if (res.status === 200) got = { blob: await res.blob(), so: Number(res.headers.get('X-Orientation')) || (facing === 'user' ? 270 : 90) };
  } catch (err) {
    console.warn('still', err);
  } finally {
    state.busy = false;
    if (state.screen === 'camScreen' && !document.hidden && facing === state.facing) {
      setTimeout(async () => { if (!(await reopenCamera())) setTimeout(reopenCamera, 800); }, 120);
    }
  }
  if (!got) return null;
  let bmp;
  try {
    bmp = await createImageBitmap(got.blob, { imageOrientation: 'none' });
  } catch {
    try { bmp = await createImageBitmap(got.blob); } catch { return null; }
  }
  try {
    const a = screenAngle();
    const rot = facing === 'user' ? (got.so + a) % 360 : (((got.so - a) % 360) + 360) % 360;
    const hit = alignStill(bmp, rot, facing === 'user', cx);
    if (!hit) return null;
    const swap = hit.rot % 180 !== 0;
    const SW = swap ? bmp.height : bmp.width;
    const SH = swap ? bmp.width : bmp.height;
    const r = hit.rect;
    if (r.w < 16 || r.h < 16 || r.x < -r.w * 0.05 || r.y < -r.h * 0.05 || r.x + r.w > SW * 1.05 || r.y + r.h > SH * 1.05) return null;
    return cropRotated(bmp, hit.rot, hit.flip, r);
  } finally {
    bmp.close();
  }
}

async function startRecording() {
  const cameraLive = state.nativeUW ? uwHasFrame : state.track && state.track.readyState === 'live';
  if (!cameraLive || state.out.w < 4 || !renderer.sourceW) { toast('دوربین آماده نیست.'); return; }
  state.busy = true;
  const id = `rec-${Date.now()}`;
  // Switch the canvas to the full output resolution before any recorder looks at it.
  const W = state.out.w;
  const H = state.out.h;
  state.locked = { w: W, h: H };
  renderer.setSize(W, H);
  const first = drawCurrent();
  if (first) renderer.draw(first);
  const thumb = await thumbFromSource(canvas, W, H).catch(() => null);
  try {
    if (isMovieMode()) await startVideoRecording(id, thumb, W, H);
    else await startFrameRecording(state.mode, id, thumb, W, H);
    enterRecordingUI();
  } catch (err) {
    console.error(err);
    state.rec = null;
    state.locked = null;
    const msg = err && err.message;
    if (msg === 'codec-unsupported' || msg === 'webcodecs-unsupported') toast('این مرورگر نمی‌تواند این نوع ویدیو را بسازد. Chrome یا Safari به‌روز را امتحان کن.', 5000);
    else if (msg === 'recorder-unsupported') toast('ضبط ویدیو در این مرورگر پشتیبانی نمی‌شود. Chrome یا Safari به‌روز را امتحان کن.', 5000);
    else toast('شروع ضبط ناموفق بود.');
  } finally {
    state.busy = false;
  }
}

async function startVideoRecording(id, thumb, W, H) {
  if (typeof MediaRecorder === 'undefined' || !canvas.captureStream) throw new Error('recorder-unsupported');
  let audioTrack = null;
  if (state.micOn) {
    audioTrack = await ensureMic();
    if (!audioTrack) toast('میکروفون در دسترس نیست؛ ویدیو بدون صدا ضبط می‌شود.');
  }
  // Cinematic video is 24 frames per second, like film.
  const fps = state.mode === 'cinema' ? 24 : clamp(Math.round(state.trackFps || 30), 15, 60);
  const vStream = canvas.captureStream(fps);
  const tracks = vStream.getVideoTracks();
  if (audioTrack) tracks.push(audioTrack);
  const mixed = new MediaStream(tracks);
  const mime = pickMime(!!audioTrack);
  const opts = { videoBitsPerSecond: bitrateFor(W, H) };
  if (mime) opts.mimeType = mime;
  if (audioTrack) opts.audioBitsPerSecond = 160000;
  let mr;
  try { mr = new MediaRecorder(mixed, opts); } catch { mr = new MediaRecorder(mixed); }
  const rec = {
    kind: 'video', id, mr, mime: mime || 'video/webm', chunks: [], index: 0,
    start: performance.now(), W, H, thumb, vStream, audio: !!audioTrack, writes: Promise.resolve(),
  };
  rec.stopped = new Promise((resolve) => { mr.onstop = resolve; });
  mr.ondataavailable = (e) => {
    if (!e.data || !e.data.size) return;
    rec.chunks.push(e.data);
    const i = rec.index++;
    rec.writes = rec.writes.then(() => store.addChunk(id, i, e.data)).catch(() => {});
  };
  mr.onerror = (e) => {
    console.error('MediaRecorder error', e.error || e);
    toast('خطا در ضبط؛ بخش ضبط‌شده ذخیره می‌شود.');
    stopRecording('error');
  };
  mr.start(1000);
  rec.mime = mr.mimeType || mime || 'video/webm';
  rec.mode = state.mode;
  rec.writes = store.beginRecording({ id, mime: rec.mime, created: Date.now(), mode: state.mode, width: W, height: H, thumb });
  state.rec = rec;
}

async function startFrameRecording(kind, id, thumb, W, H) {
  const bitrate = bitrateFor(W, H) * (kind === 'slow' ? 1.2 : 1);
  const writer = await createMp4Writer({ width: W, height: H, fps: OUT_FPS, bitrate });
  if (state.micOn) toast(kind === 'fast' ? 'ویدیوی سریع بدون صدا ساخته می‌شود.' : 'ویدیوی آهسته بدون صدا ساخته می‌شود.', 2500);
  state.rec = {
    kind, id, writer, W, H, thumb, start: performance.now(), n: 0,
    // time-lapse
    interval: state.tlInterval * 1000, last: -Infinity,
    // slow motion
    factor: state.slowFactor, t0: null, lastReal: 0, prevT: 0, next: 0, clock: null, lastMedia: -1, stall: 0,
  };
}

function fastFrame(rec, now) {
  if (now - rec.last < rec.interval) return;
  if (rec.writer.addFrame(canvas, (rec.n * 1e6) / OUT_FPS, 1e6 / OUT_FPS)) {
    rec.n++;
    rec.last = now;
  }
}

// Slow motion: every camera frame is placed `factor` times further apart in time; the gaps
// are filled at 30 fps by blending neighbouring frames so motion stays smooth.
function slowFrame(rec, now, meta, crop, sharp) {
  if (rec.clock === null) rec.clock = meta && meta.mediaTime > 0 ? 'media' : 'now';
  let t = now;
  if (rec.clock === 'media') {
    const m = meta && meta.mediaTime;
    if (!(m > rec.lastMedia)) {
      if (++rec.stall > 10) rec.clock = 'now';
      return;
    }
    rec.stall = 0;
    rec.lastMedia = m;
    t = m * 1000;
  }
  const dur = 1 / OUT_FPS;
  if (rec.t0 === null) {
    rec.t0 = t;
    rec.lastReal = t;
    renderer.draw({ crop, sharp });
    if (rec.writer.addFrame(canvas, 0, dur * 1e6)) rec.n++;
    rec.prevT = 0;
    rec.next = dur;
    return;
  }
  if (t - rec.lastReal > 500) rec.t0 += t - rec.lastReal - 1000 / 30; // pause (e.g. app switch): skip the gap
  rec.lastReal = t;
  const T = ((t - rec.t0) / 1000) * rec.factor;
  const span = T - rec.prevT;
  if (span <= 0) return;
  let emitted = 0;
  while (rec.next <= T + 1e-9 && emitted < 16) {
    const alpha = (rec.next - rec.prevT) / span;
    renderer.draw({ crop, sharp, blend: clamp(1 - alpha, 0, 1) });
    if (rec.writer.addFrame(canvas, rec.next * 1e6, dur * 1e6)) rec.n++;
    rec.next += dur;
    emitted++;
  }
  if (rec.next <= T) rec.next = T + dur;
  rec.prevT = T;
}

let recTimer = 0;
function enterRecordingUI() {
  $('shutterBtn').classList.add('recording');
  $('shutterBtn').setAttribute('aria-label', 'توقف ضبط');
  $('modes').classList.add('locked');
  for (const id of ['galleryBtn', 'enhanceBtn', 'resBtn', 'micBtn']) $(id).disabled = true;
  $('flipBtn').disabled = state.rec.kind !== 'video';
  $('recBadge').hidden = false;
  $('blackoutBtn').hidden = false;
  acquireWakeLock();
  updateRecBadge();
  clearInterval(recTimer);
  recTimer = setInterval(updateRecBadge, 250);
}

function exitRecordingUI() {
  clearInterval(recTimer);
  $('shutterBtn').classList.remove('recording');
  $('shutterBtn').setAttribute('aria-label', 'شروع ضبط');
  $('modes').classList.remove('locked');
  for (const id of ['galleryBtn', 'enhanceBtn', 'resBtn', 'micBtn', 'flipBtn']) $(id).disabled = false;
  $('recBadge').hidden = true;
  $('blackoutBtn').hidden = true;
  exitBlackout();
}

function updateRecBadge() {
  const rec = state.rec;
  if (!rec) return;
  const secs = (performance.now() - rec.start) / 1000;
  $('recTime').textContent = fmtTime(secs);
  let info = '';
  if (rec.kind === 'video') info = rec.audio ? '🎤' : '🔇';
  if (rec.kind === 'fast') info = `${faNum(rec.n)} فریم · خروجی ${fmtTime(rec.n / OUT_FPS)}`;
  if (rec.kind === 'slow') info = `${rec.factor}× آهسته · خروجی ${fmtTime(rec.n / OUT_FPS)}`;
  $('recInfo').textContent = info;
}

let stoppedWhileHidden = false;

async function stopRecording(reason = 'user') {
  const rec = state.rec;
  if (!rec || rec.stopping) return;
  rec.stopping = true;
  state.rec = null;
  exitRecordingUI();
  if (reason === 'hidden') stoppedWhileHidden = true;
  if (rec.kind !== 'video') showBusy('در حال ساخت ویدیو…');
  try {
    if (rec.kind === 'video') {
      if (rec.mr.state !== 'inactive') rec.mr.stop();
      await Promise.race([rec.stopped, new Promise((r) => setTimeout(r, 6000))]);
      for (const t of rec.vStream.getTracks()) t.stop();
      await rec.writes;
      const blob = new Blob(rec.chunks, { type: rec.mime });
      if (!blob.size) throw new Error('no-frames');
      await saveMedia({
        id: rec.id, kind: 'video', mode: rec.mode || 'video', mime: rec.mime, blob, thumb: rec.thumb,
        width: rec.W, height: rec.H, duration: (performance.now() - rec.start) / 1000,
      });
      await store.endRecording(rec.id);
    } else {
      const blob = await rec.writer.finish();
      await saveMedia({
        id: rec.id, kind: 'video', mode: rec.kind, mime: 'video/mp4', blob, thumb: rec.thumb,
        width: rec.writer.width, height: rec.writer.height, duration: (rec.writer.lastTs + 1e6 / OUT_FPS) / 1e6,
      });
    }
    if (reason === 'hidden') toast('صفحه خاموش/قفل شد؛ ضبط متوقف و ذخیره شد.', 5000);
    else toast('ویدیو در گالری برنامه ذخیره شد.');
  } catch (err) {
    console.error(err);
    if (rec.writer) rec.writer.abort();
    toast(err && err.message === 'no-frames' ? 'ویدیو خیلی کوتاه بود و ذخیره نشد.' : 'ذخیره ویدیو ناموفق بود.');
  } finally {
    hideBusy();
    state.locked = null;
    if (perf.downAfterRec) { perf.downAfterRec = false; stepDown(); }
    releaseWakeLock();
    if (state.screen === 'camScreen') acquireWakeLock();
  }
}

async function onShutter() {
  if (state.busy) return;
  if (state.rec) { await stopRecording('user'); return; }
  if (isPhotoMode()) { await takePhoto(); return; }
  await startRecording();
}

// ---------------------------------------------------------------- black screen while recording
let lastBlackTap = 0;
let blackDimTimer = 0;
function enterBlackout() {
  const b = $('blackout');
  b.hidden = false;
  b.classList.remove('dim');
  clearTimeout(blackDimTimer);
  blackDimTimer = setTimeout(() => b.classList.add('dim'), 3000);
  // Fullscreen also hides the status and navigation bars. The request resolves later, so if
  // the black screen was already closed by then, leave fullscreen again.
  try {
    const req = document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
    if (req && req.then) {
      req.then(() => { if (b.hidden && document.fullscreenElement) document.exitFullscreen().catch(() => {}); }).catch(() => {});
    }
  } catch { /* optional */ }
}
function exitBlackout() {
  const b = $('blackout');
  if (b.hidden) return;
  b.hidden = true;
  clearTimeout(blackDimTimer);
  try { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); } catch { /* optional */ }
}
$('blackout').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  const now = e.timeStamp || performance.now();
  if (now - lastBlackTap < 450) exitBlackout();
  else {
    $('blackout').classList.remove('dim');
    clearTimeout(blackDimTimer);
    blackDimTimer = setTimeout(() => $('blackout').classList.add('dim'), 2000);
  }
  lastBlackTap = now;
});

// ---------------------------------------------------------------- gallery
const galleryUrls = [];
let viewerItem = null;
let viewerUrl = '';

async function saveMedia(item) {
  item.id = item.id || `${item.kind}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  item.created = item.created || Date.now();
  item.size = item.blob.size;
  try {
    await store.addMedia(item);
  } catch (err) {
    console.warn(err);
    toast('حافظه برنامه پر است؛ این مورد فقط تا بسته شدن برنامه نگه داشته می‌شود. آن را از گالری «ذخیره در دستگاه» کن.', 6000);
  }
  setGalleryThumb(item.thumb);
  // Photos and videos stay in the app (IndexedDB, kept across crashes and restarts) until
  // "Save to device" is pressed in the gallery.
  return item;
}

let thumbUrl = '';
function setGalleryThumb(blob) {
  const img = $('galleryThumb');
  if (thumbUrl) URL.revokeObjectURL(thumbUrl);
  thumbUrl = '';
  if (blob) {
    thumbUrl = URL.createObjectURL(blob);
    img.src = thumbUrl;
    img.hidden = false;
  } else {
    img.hidden = true;
  }
}

async function refreshGalleryThumb() {
  const items = await store.listMedia();
  setGalleryThumb(items[0] ? items[0].thumb : null);
}

function releaseGalleryUrls() {
  while (galleryUrls.length) URL.revokeObjectURL(galleryUrls.pop());
}

async function renderGallery() {
  releaseGalleryUrls();
  const grid = $('galleryGrid');
  const items = await store.listMedia();
  grid.textContent = '';
  $('galleryEmpty').hidden = items.length > 0;
  const total = items.reduce((s, i) => s + (i.size || 0), 0);
  $('galleryCount').textContent = items.length ? `${faNum(items.length)} مورد · ${fmtBytes(total)}` : '';
  for (const it of items) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'g-item';
    if (it.thumb) {
      const url = URL.createObjectURL(it.thumb);
      galleryUrls.push(url);
      const img = document.createElement('img');
      img.src = url;
      img.alt = '';
      img.loading = 'lazy';
      b.appendChild(img);
    }
    const kind = document.createElement('span');
    kind.className = 'g-kind';
    kind.textContent = (it.recovered ? 'بازیابی‌شده · ' : '') + (MODE_LABEL[it.mode] || (it.kind === 'video' ? 'ویدیو' : 'عکس'));
    b.appendChild(kind);
    if (it.kind === 'video') {
      const badge = document.createElement('span');
      badge.className = 'g-badge';
      badge.textContent = `▶ ${fmtTime(it.duration || 0)}`;
      b.appendChild(badge);
    }
    b.addEventListener('click', () => openViewer(it.id));
    grid.appendChild(b);
  }
}

async function openViewer(id) {
  const it = await store.getMedia(id);
  if (!it) { toast('این مورد پیدا نشد.'); return; }
  viewerItem = it;
  openPage('viewerScreen');
}

function renderViewer() {
  const it = viewerItem;
  const body = $('viewerBody');
  body.textContent = '';
  if (!it) return;
  if (viewerUrl) URL.revokeObjectURL(viewerUrl);
  viewerUrl = URL.createObjectURL(it.blob);
  let el;
  if (it.kind === 'video') {
    el = document.createElement('video');
    el.controls = true;
    el.playsInline = true;
    el.preload = 'metadata';
    el.src = viewerUrl;
  } else {
    el = document.createElement('img');
    el.src = viewerUrl;
    el.alt = '';
  }
  body.appendChild(el);
  const d = new Date(it.created);
  $('viewerTitle').textContent = MODE_LABEL[it.mode] || (it.kind === 'video' ? 'ویدیو' : 'عکس');
  const res = it.width ? ltr(`${it.width}×${it.height}`) : '';
  $('viewerMeta').textContent = [d.toLocaleString('fa-IR'), res, fmtBytes(it.size || it.blob.size)].filter(Boolean).join(' · ');
  $('vEnhance').hidden = it.kind !== 'photo';
}

function closeViewer() {
  const v = $('viewerBody').querySelector('video');
  if (v) { v.pause(); v.removeAttribute('src'); v.load(); }
  $('viewerBody').textContent = '';
  if (viewerUrl) URL.revokeObjectURL(viewerUrl);
  viewerUrl = '';
}

// ---------------------------------------------------------------- beauty mode
let tracker = null;
const hexToRgb = (hex) => (hex ? [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) : null);

function beautyActive() { return !!(state.beauty.on && tracker && tracker.face); }

// ---------------------------------------------------------------- stabilizer
// Electronic stabilization from the gyroscope (read natively in the Android app):
//   strong: the picture is cropped 30% tighter; the crop moves and turns against every shake,
//           deliberate moves and pans are followed smoothly;
//   lock:   horizon lock — the picture also stays level for any roll of the phone, even a full
//           360-degree turn, using gravity. Keeping a rotated picture inside the frame needs a
//           tighter crop (about 2x for a 16:9 picture).
const STAB_MAX_ROLL = 8 * Math.PI / 180;
const stabilizer = new Stabilizer();
const calibrator = new MotionCalibrator();
// Calibration of the gyroscope against the picture, per camera, lens, screen angle and timing
// source; measured once with normal handheld movement and remembered.
const CALIB_KEY = 'camera.stabcal';
const calib = { active: false, key: '', A: null, result: null };
let lockRoll = 0;

// Field of view (long side, radians) of the picture now being drawn: from the lens's own optics
// when the app could read them, otherwise a typical value.
function baseHfov() {
  const info = getLensInfo();
  const deg = state.facing === 'user' ? info.front && info.front.fov : info.main && info.main.fov;
  return (deg > 20 && deg < 150 ? deg : state.facing === 'user' ? 78 : 66) * Math.PI / 180;
}
function sourceHfov() {
  const base = baseHfov();
  if (state.nativeUW && state.nativeKind === 'macro') {
    const m = getNativeMacro();
    return 2 * Math.atan(Math.tan(base / 2) / (m && m.zoom > 0.2 ? m.zoom : 1));
  }
  const lf = lensFactor();
  return lf < 1 ? 2 * Math.atan(Math.tan(base / 2) / lf) : base;
}

// How long ago the frame being drawn was captured: its own sensor timestamp (native lenses),
// its capture time from the camera (WebView), or a typical delay.
const lagTrack = [];
function measureFrameLag(meta) {
  let lag = DEFAULT_LAG_MS;
  let src = 'default';
  if (stabilizer.on) {
    if (state.nativeUW) {
      const b = window.CameraBridge;
      if (uwFrameTs && b && b.nowNs) {
        const l = (Number(b.nowNs()) - Number(uwFrameTs)) / 1e6;
        if (l >= 0 && l < 600) { lag = l; src = 'sensor'; }
      }
    } else if (meta && typeof meta.captureTime === 'number' && meta.captureTime > 0) {
      const l = performance.now() - meta.captureTime;
      if (l >= 0 && l < 600) { lag = l; src = 'capture'; }
    } else if (meta && typeof meta.mediaTime === 'number' && meta.mediaTime > 0) {
      // The frame's own timestamp: the fastest-arriving frames of the last 2 seconds set the
      // base, so the varying delay of each frame on its way to the page is known exactly
      // (the constant part is measured by the calibration).
      const now = performance.now();
      const off = now - meta.mediaTime * 1000;
      const h = lagTrack;
      h.push({ t: now, off });
      while (h.length > 1 && now - h[0].t > 2000) h.shift();
      let min = off;
      for (const e of h) if (e.off < min) min = e.off;
      const l = off - min;
      if (h.length >= 8 && l >= 0 && l < 300) { lag = DEFAULT_LAG_MS + l; src = 'media'; }
    }
  }
  state.frameLag = lag;
  state.lagSource = src;
  // A new camera, lens, screen angle or timing source has its own calibration.
  if (stabilizer.on && calibKey() !== calib.key) syncCalibration();
}

function loadCalibs() {
  try { return JSON.parse(localStorage.getItem(CALIB_KEY) || '{}') || {}; } catch { return {}; }
}
const calibKey = () => `${state.facing}:${state.nativeUW ? state.nativeKind : state.lens}:${screenAngle()}:${state.lagSource}:${stabilizer.source}`;

function syncCalibration() {
  if (!stabilizer.on) { calib.active = false; calib.key = ''; return; }
  const key = calibKey();
  if (key === calib.key) return;
  calib.key = key;
  calibrator.reset();
  const all = loadCalibs();
  const c = all[key];
  calib.result = c || null;
  if (c && c.ok && Date.now() - c.at < 60 * 864e5) {
    stabilizer.offsetMs = c.offset;
    calib.A = c.A;
    calib.active = false;
    return;
  }
  // Not measured yet for this camera and screen angle: start from a delay measured for the same
  // camera in another screen angle, and measure.
  const prefix = `${state.facing}:${state.nativeUW ? state.nativeKind : state.lens}:`;
  const other = Object.keys(all).find((k) => k.startsWith(prefix) && k.endsWith(`:${state.lagSource}:${stabilizer.source}`) && all[k].ok);
  stabilizer.offsetMs = other ? all[other].offset : 0;
  calib.A = null;
  calib.active = true;
}

function calibrateFrame(el, vw, vh) {
  const lags = calibrator.offsets.map((o) => state.frameLag + o);
  const angles = stabilizer.anglesAt(lags);
  if (!angles) return;
  const hw = state.hw.supported && state.lens === 'main' ? state.hw.applied : 1;
  const r = calibrator.add(el, vw, vh, angles, (ax, ay) => gyroToImageRaw(ax, ay, vw, vh, hw));
  if (!r || !(r.ok || r.final)) return;
  calib.active = false;
  const all = loadCalibs();
  all[calib.key] = { ok: r.ok, offset: Math.round(r.offset * 10) / 10, A: r.A.map((v) => Math.round(v * 1000) / 1000), r2: Math.round(r.r2 * 100) / 100, at: Date.now() };
  try { localStorage.setItem(CALIB_KEY, JSON.stringify(all)); } catch { /* not kept */ }
  calib.result = all[calib.key];
  if (r.ok) {
    stabilizer.offsetMs = all[calib.key].offset;
    calib.A = all[calib.key].A;
    if (state.stabMode !== 'off') toast(`✓ لرزشگیر با حرکت واقعی همین گوشی تنظیم شد (تأخیر دوربین ${faNum(Math.round(state.frameLag + stabilizer.offsetMs))} میلی‌ثانیه)`, 3000);
  }
}

function stabMargin() {
  if (state.stabMode === 'lock') {
    const r = Math.max(canvas.width / canvas.height, canvas.height / canvas.width) || 16 / 9;
    return Math.sqrt(1 + r * r) * 1.04;
  }
  return 1.3;
}

function stabOffset(vw, vh, hwZoom) {
  if (state.stabMode === 'off' || !stabilizer.on || state.screen !== 'camScreen' || renderer.useAccum) return null;
  const d = stabilizer.shake(state.frameLag);
  if (!d) return null;
  const m = gyroToImage(d.x, d.y, vw, vh, hwZoom);
  const front = state.facing === 'user';
  // A mirrored picture (found by the calibration) turns the other way.
  const A = calib.A;
  const mirrored = A && A[0] * A[3] - A[1] * A[2] < 0;
  let roll = clamp((front ? 1 : -1) * (mirrored ? -1 : 1) * d.z, -STAB_MAX_ROLL, STAB_MAX_ROLL);
  if (state.stabMode === 'lock') {
    const g = stabilizer.gravity;
    if (g && Math.hypot(g[0], g[1]) > 2.5) {
      // Which way is "up" on the screen right now (device axes turned by the screen angle).
      const a = screenAngle() * Math.PI / 180;
      const ux = g[0] * Math.cos(a) - g[1] * Math.sin(a);
      const uy = g[0] * Math.sin(a) + g[1] * Math.cos(a);
      const rho = Math.atan2(ux, uy);
      // Smooth, taking the shortest way round.
      let diff = rho - lockRoll;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      lockRoll += diff * 0.35;
      roll = front ? lockRoll : -lockRoll;
    }
  }
  return { x: m.x, y: m.y, roll };
}

// How far the picture moves (normalized frame units, y down) when the phone turns by the
// given angles (radians) around its x and y axes; corrected by this phone's calibration.
function gyroToImage(ax, ay, vw, vh, hwZoom) {
  const m = gyroToImageRaw(ax, ay, vw, vh, hwZoom);
  const A = calib.A;
  return A ? { x: A[0] * m.x + A[1] * m.y, y: A[2] * m.x + A[3] * m.y } : m;
}

// The same from the optics alone.
function gyroToImageRaw(ax, ay, vw, vh, hwZoom) {
  const front = state.facing === 'user';
  // Focal length in camera pixels (long side), larger with hardware zoom.
  const f = (Math.max(vw, vh) / 2 / Math.tan(sourceHfov() / 2)) * hwZoom;
  // Crop shift in the device's own axes (x right, y up): follow the scene, which moves
  // opposite to the camera's turn. The front camera faces the other way.
  const dx = (front ? -1 : 1) * f * Math.tan(ay);
  const dy = (front ? 1 : -1) * f * Math.tan(ax);
  // Device axes -> screen axes (the camera picture is upright on screen). With the screen
  // turned by `a` (e.g. 90 = landscape, top of the device to the left) the device's x axis
  // points up the screen and its y axis to the left: a rotation by +a.
  const a = screenAngle() * Math.PI / 180;
  let sx = dx * Math.cos(a) - dy * Math.sin(a);
  const sy = dx * Math.sin(a) + dy * Math.cos(a);
  if (front) sx = -sx; // the front picture is the camera's view, left-right flipped vs. the screen
  return { x: sx / vw, y: -sy / vh };
}

// Long press on the stabilizer button: what it is working with on this phone.
function stabDiagnostics() {
  const src = !stabilizer.on ? 'خاموش'
    : { native: 'ژیروسکوپ گوشی (مستقیم)', web: 'ژیروسکوپ مرورگر', none: 'ژیروسکوپ پیدا نشد ✗' }[stabilizer.source];
  const timing = { sensor: 'زمان ثبت هر فریم از حسگر', capture: 'زمان ثبت هر فریم از دوربین', media: 'زمان‌مهر هر فریم', default: 'زمان تخمینی' }[state.lagSource];
  const c = calib.result;
  const cal = calib.active ? 'در حال تنظیم خودکار (گوشی را عادی در دست نگه دار و کمی حرکت بده)'
    : c && c.ok ? `تنظیم‌شده ✓ (تطابق ${faNum(Math.round(c.r2 * 100))}٪)` : 'هنوز تنظیم نشده';
  toast(`لرزشگیر · ${src} · ${timing}: ${faNum(Math.round(state.frameLag + stabilizer.offsetMs))} میلی‌ثانیه · ${cal}`, 6500);
}

// ---------------------------------------------------------------- night mode
const NIGHT_FRAMES = 12;
const night = { gain: 1.6, cap: null };

async function brightenExposure() {
  try {
    const caps = state.track.getCapabilities ? state.track.getCapabilities() : {};
    const ec = caps.exposureCompensation;
    if (ec && ec.max > 0) await state.track.applyConstraints({ advanced: [{ exposureCompensation: ec.max * 0.6 }] });
  } catch { /* the camera decides on its own */ }
}

// Exposure gain from the scene's brightness (measured on the small minimap picture).
function updateNightGain() {
  try {
    const d = minimapCtx.getImageData(0, 0, minimap.width, minimap.height).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 16) sum += d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
    const mean = sum / (d.length / 16) / 255;
    const want = clamp(0.4 / Math.max(mean, 0.02), 1, 3.2);
    night.gain += (want - night.gain) * 0.3;
  } catch { /* keep the last gain */ }
}

// Night photo: 12 frames in a row are lined up with the gyroscope and averaged on the GPU,
// which removes most of the noise of a dark scene; then the night tone curve brightens it.
// The same burst stacking sharpens zoomed photos: averaging 6 aligned frames removes the
// noise that otherwise limits how far a zoomed picture can be sharpened.
const ZOOM_FUSION_FRAMES = 6;
function takeStackedPhoto(frames, kind) {
  if (night.cap) return Promise.reject(new Error('busy'));
  if (!stabilizer.on) { stabilizer.start(); night.tempStab = true; }
  toast(kind === 'night' ? 'حالت شب: گوشی را یک لحظه ثابت نگه دار…' : 'زوم با کیفیت: یک لحظه ثابت نگه دار…', 2000);
  return new Promise((resolve, reject) => {
    night.cap = { n: 0, frames, kind, angle0: null, resolve, reject };
    setTimeout(() => { if (night.cap) { night.cap = null; renderer.useAccum = false; reject(new Error('timeout')); } }, 8000);
  });
}

function nightFrame(vw, vh) {
  const cap = night.cap;
  if (cap.n === 0 && !renderer.accumBegin()) {
    night.cap = null;
    cap.reject(new Error('stack'));
    return;
  }
  const ang = stabilizer.currentAngles(state.frameLag);
  if (!cap.angle0) cap.angle0 = ang;
  const hw = state.hw.supported && state.lens === 'main' ? state.hw.applied : 1;
  const off = stabilizer.gotData ? gyroToImage(ang.x - cap.angle0.x, ang.y - cap.angle0.y, vw, vh, hw) : { x: 0, y: 0 };
  renderer.accumAdd(off.x, off.y);
  if (++cap.n >= cap.frames) {
    night.cap = null;
    if (night.tempStab && state.stabMode === 'off') { stabilizer.stop(); night.tempStab = false; }
    renderer.useAccum = true;
    // Taken on the next frame, so the canvas is first resized to the full photo resolution.
    night.pending = { resolve: cap.resolve, night: cap.kind === 'night', fusion: cap.kind === 'zoom' };
  }
}

// Short labels (the top bar is narrow on phones); green = on.
const STAB_LABEL = { off: 'لرزشگیر', strong: 'لرزشگیر', lock: 'افق ۳۶۰°' };
function syncStabilizer() {
  const on = state.stabMode !== 'off';
  stabilizer.smoothing = state.stabMode === 'lock' ? 1.2 : 1.0;
  if (on && state.screen === 'camScreen') stabilizer.start(); else stabilizer.stop();
  syncCalibration();
  $('stabBtn').classList.toggle('on', on);
  $('stabBtn').setAttribute('aria-pressed', String(on));
  $('stabBtn').textContent = STAB_LABEL[state.stabMode];
}

// ---------------------------------------------------------------- portrait / cinematic
let segmenter = null;

function applyPortrait() {
  const on = usesSegmentation() && segmenter && segmenter.mask && renderer.kind === 'webgl';
  // (cinematic blur can be switched off; usesSegmentation() already accounts for that)
  // Blur radius: about 1.8% (portrait) or 1.2% (cinematic) of the visible width, in camera pixels.
  const radius = on ? state.crop.w * renderer.sourceW * (state.mode === 'portrait' ? 0.018 : 0.012) : 0;
  renderer.setPortrait(on ? segmenter.mask : null, on ? segmenter.version : -1, radius, state.mode === 'cinema');
}

async function syncSegmenter() {
  const want = usesSegmentation() && state.screen === 'camScreen' && renderer.kind === 'webgl';
  if (!want) { if (segmenter) segmenter.stop(); return; }
  if (!segmenter) segmenter = new Segmenter(frameSource);
  segmenter.interval = [66, 100, 150][perf.level];
  try {
    await segmenter.start();
  } catch (err) {
    console.warn('segmentation unavailable', err);
    segmenter.stop();
    toast('جدا کردن سوژه از پس‌زمینه روی این دستگاه بارگذاری نشد؛ تصویر بدون تار شدن پس‌زمینه گرفته می‌شود.', 4500);
  }
}

function applyBeauty() {
  applyPortrait();
  if (!beautyActive() || renderer.kind !== 'webgl') { renderer.setBeauty && renderer.setBeauty(null); return; }
  const b = state.beauty;
  renderer.setBeauty(tracker.face, {
    smooth: b.smooth / 100, foundation: b.foundation / 100, nose: b.nose / 100, eyes: b.eyes / 100,
  }, hexToRgb(b.iris));
}

async function startTracker() {
  if (!state.beauty.on || state.screen !== 'camScreen') return;
  if (renderer.kind !== 'webgl') { $('beautyStatus').textContent = 'آرایش روی این دستگاه پشتیبانی نمی‌شود (WebGL ندارد).'; return; }
  if (!tracker) tracker = new FaceTracker(frameSource);
  tracker.interval = [100, 160, 220][perf.level];
  try {
    await tracker.start();
  } catch (err) {
    console.warn(err);
    tracker.stop();
    $('beautyStatus').textContent = 'هوش مصنوعی تشخیص صورت روی این دستگاه بارگذاری نشد.';
  }
}

function stopTracker() { if (tracker) tracker.stop(); }

function updateBeautyUI() {
  const b = state.beauty;
  $('beautyBtn').classList.toggle('on', b.on);
  $('beautyBtn').setAttribute('aria-pressed', String(b.on));
  $('beautyPanel').hidden = !b.on;
  for (const [id, key] of [['bSmooth', 'smooth'], ['bFoundation', 'foundation'], ['bNose', 'nose'], ['bEyes', 'eyes']]) $(id).value = b[key];
  for (const sw of $('irisSwatches').querySelectorAll('button')) sw.classList.toggle('active', sw.dataset.color === b.iris);
  const custom = $('irisCustom').parentElement;
  const preset = [...$('irisSwatches').querySelectorAll('button')].some((x) => x.dataset.color === b.iris);
  custom.classList.toggle('active', !preset && !!b.iris);
  $('aiBtn').classList.toggle('on', state.aiZoom);
  $('aiBtn').setAttribute('aria-pressed', String(state.aiZoom));
}

setInterval(() => {
  if (!state.beauty.on || state.screen !== 'camScreen') return;
  const el = $('beautyStatus');
  let text = el.textContent;
  if (tracker && tracker.netsLoaded) text = tracker.face ? 'صورت پیدا شد ✓ آرایش روی عکس و ویدیو اعمال می‌شود' : 'صورتت را جلوی دوربین بگیر…';
  else if (!text) text = 'در حال آماده‌سازی هوش مصنوعی تشخیص صورت…';
  if (text !== el.textContent) el.textContent = text;
}, 500);

function bindBeauty() {
  $('beautyBtn').addEventListener('click', () => {
    state.beauty.on = !state.beauty.on;
    saveSettings();
    updateBeautyUI();
    if (state.beauty.on) { $('beautyStatus').textContent = ''; startTracker(); } else stopTracker();
  });
  for (const [id, key] of [['bSmooth', 'smooth'], ['bFoundation', 'foundation'], ['bNose', 'nose'], ['bEyes', 'eyes']]) {
    $(id).addEventListener('input', (e) => { state.beauty[key] = Number(e.target.value); saveSettings(); });
  }
  $('irisSwatches').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-color]');
    if (!b) return;
    state.beauty.iris = b.dataset.color;
    saveSettings();
    updateBeautyUI();
  });
  $('irisCustom').addEventListener('input', (e) => {
    state.beauty.iris = e.target.value;
    saveSettings();
    updateBeautyUI();
  });
  $('aiBtn').addEventListener('click', () => {
    state.aiZoom = !state.aiZoom;
    saveSettings();
    updateBeautyUI();
    toast(state.aiZoom
      ? 'AI روشن شد: عکس‌هایی که با زوم می‌گیری با هوش مصنوعی روی خود گوشی واضح‌تر می‌شوند.'
      : 'AI خاموش شد.', 3500);
  });
}

// ---------------------------------------------------------------- permission screen
function showPermissionError(err) {
  stopLoop();
  show('permScreen');
  const el = $('permError');
  el.textContent = cameraErrorText(err);
  el.hidden = false;
  $('permBtn').textContent = 'تلاش دوباره';
  $('permBtn').disabled = false;
}

async function requestCamera() {
  const btn = $('permBtn');
  btn.disabled = true;
  $('permError').hidden = true;
  btn.textContent = 'در حال درخواست اجازه دوربین…';
  try {
    await openCamera();
    show('camScreen');
    if (state.micWanted && !state.micOn) restoreMic();
  } catch (err) {
    console.error(err);
    showPermissionError(err);
  }
}

async function restoreMic() {
  // Re-enable the microphone silently only if it was already allowed before.
  try {
    const st = await navigator.permissions.query({ name: 'microphone' });
    if (st.state !== 'granted') return;
    if (await ensureMic()) { state.micOn = true; updateTopbar(); renderModeOptions(); }
  } catch { /* permissions API not available: leave the mic off */ }
}

// ---------------------------------------------------------------- wiring
function bindUI() {
  $('permBtn').addEventListener('click', requestCamera);
  $('permEnhanceBtn').addEventListener('click', () => openPage('enhanceScreen'));
  $('shutterBtn').addEventListener('click', onShutter);
  $('flipBtn').addEventListener('click', flipCamera);
  $('micBtn').addEventListener('click', toggleMic);
  $('torchBtn').addEventListener('click', () => setTorch(!state.torch));
  $('resBtn').addEventListener('click', showQualityInfo);
  $('lensBtn').addEventListener('click', cycleLens);
  let stabHold = 0;
  let stabHeld = false;
  $('stabBtn').addEventListener('pointerdown', () => {
    stabHeld = false;
    clearTimeout(stabHold);
    stabHold = setTimeout(() => { stabHeld = true; stabDiagnostics(); }, 600);
  });
  for (const t of ['pointerup', 'pointerleave', 'pointercancel']) $('stabBtn').addEventListener(t, () => clearTimeout(stabHold));
  $('stabBtn').addEventListener('click', () => {
    if (stabHeld) { stabHeld = false; return; }
    if (state.rec) return;
    state.stabMode = { off: 'strong', strong: 'lock', lock: 'off' }[state.stabMode];
    saveSettings();
    syncStabilizer();
    toast({
      strong: 'لرزشگیر قوی: لرزش دست از پیش‌نمایش، عکس و فیلم حذف می‌شود؛ حرکت‌های عمدی نرم دنبال می‌شوند.',
      lock: 'قفل افق ۳۶۰°: هر قدر گوشی را بچرخانی، تصویر صاف می‌ماند (کادر تنگ‌تر می‌شود).',
      off: 'لرزشگیر خاموش شد.',
    }[state.stabMode], 4000);
  });
  $('galleryBtn').addEventListener('click', () => openPage('galleryScreen'));
  $('enhanceBtn').addEventListener('click', () => openPage('enhanceScreen'));
  $('helpBtn').addEventListener('click', () => { $('helpDlg').hidden = false; });
  $('helpDlg').addEventListener('click', (e) => { if (e.target === $('helpDlg') || e.target.closest('[data-close]')) $('helpDlg').hidden = true; });
  $('blackoutBtn').addEventListener('click', enterBlackout);
  for (const b of document.querySelectorAll('[data-back]')) b.addEventListener('click', goBack);

  $('modes').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-mode]');
    if (b) setMode(b.dataset.mode);
  });
  $('zoomPresets').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-z]');
    if (b) setZoom(Number(b.dataset.z));
  });
  $('zoomSlider').addEventListener('input', (e) => setZoom(sliderToZoom(Number(e.target.value))));

  $('vSave').addEventListener('click', () => { if (viewerItem) downloadBlob(viewerItem.blob, fileNameFor(viewerItem)); });
  $('vShare').addEventListener('click', () => { if (viewerItem) shareBlob(viewerItem.blob, fileNameFor(viewerItem)); });
  $('vEnhance').addEventListener('click', () => {
    if (!viewerItem) return;
    const it = viewerItem;
    openPage('enhanceScreen');
    loadIntoEnhancer(new File([it.blob], fileNameFor(it), { type: it.mime || it.blob.type || 'image/jpeg' }));
  });
  $('vDelete').addEventListener('click', async () => {
    if (!viewerItem || !confirm('این مورد برای همیشه حذف شود؟')) return;
    await store.deleteMedia(viewerItem.id);
    viewerItem = null;
    await refreshGalleryThumb();
    goBack();
  });

  // iPad/iPhone ignore user-scalable=no: block page pinch-zoom so pinch goes to the camera zoom.
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
  }

  document.addEventListener('keydown', (e) => {
    if (state.screen !== 'camScreen' || e.target.tagName === 'INPUT') return;
    if (e.key === '+' || e.key === '=') setZoom(state.zoom * 1.25);
    else if (e.key === '-') setZoom(state.zoom / 1.25);
    else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); onShutter(); }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (state.rec) stopRecording('hidden');
      if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
    } else {
      importInbox();
      if (state.screen === 'camScreen') {
        acquireWakeLock();
        if (!state.nativeUW && (!state.track || state.track.readyState !== 'live')) resumeCamera();
      }
      if (stoppedWhileHidden) {
        stoppedWhileHidden = false;
        toast('وقتی صفحه خاموش/قفل شد، مرورگر دوربین را قطع کرد؛ ضبط تا همان لحظه در گالری ذخیره شد. برای ضبط طولانی از دکمه «خاموش کردن صفحه» استفاده کن.', 7000);
      }
    }
  });
  window.addEventListener('pagehide', () => { if (state.rec) stopRecording('hidden'); });
  window.addEventListener('beforeunload', (e) => {
    if (state.rec) { e.preventDefault(); e.returnValue = ''; }
  });
}

function registerServiceWorker() {
  if (window.__CAMERA_SINGLE_FILE) return;
  const local = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || local)) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

async function boot() {
  window.__cameraBooted = true;
  bindUI(); // first, so the buttons always respond
  renderer = new Renderer(canvas);
  canvas = renderer.canvas;
  bindBeauty();
  updateBeautyUI();
  updateModeUI();
  initEnhancer({ saveToGallery: saveMedia });
  registerServiceWorker();
  await store.init();
  try {
    const n = await store.recoverPending(thumbFromVideoBlob);
    if (n) toast(`${faNum(n)} ویدیوی نیمه‌کاره (قطع‌شده) بازیابی و در گالری ذخیره شد.`, 6000);
  } catch { /* ignore */ }
  refreshGalleryThumb();
  importInbox();
  if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showPermissionError(new Error('insecure'));
    return;
  }
  // Ask for the camera (only the camera) as soon as the app opens.
  requestCamera();
}

boot().catch((err) => {
  // Show what went wrong instead of a silent screen.
  console.error(err);
  const el = $('permError');
  el.textContent = `شروع برنامه ناموفق بود: ${(err && err.message) || err}`;
  el.hidden = false;
});

// Exposed for automated testing only.
window.__camera = { state, setZoom, setMode, onShutter, stopRecording, loop, stabilizer, calib, get renderer() { return renderer; } };
