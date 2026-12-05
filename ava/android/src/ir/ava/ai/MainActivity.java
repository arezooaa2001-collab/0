package ir.ava.ai;

import android.Manifest;
import android.app.Activity;
import android.app.Dialog;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.media.AudioManager;
import android.media.MediaScannerConnection;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.ValueCallback;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.provider.Settings;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.view.View;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.FilterInputStream;
import java.util.concurrent.ConcurrentHashMap;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Ava: a WebView shell around the HTML app that adds what a WebView cannot do alone:
 * real Android runtime permissions (camera + microphone), native speech recognition
 * and native text-to-speech, exposed to the page as window.AndroidBridge.
 */
public class MainActivity extends Activity {

    private static final String HOST = "appassets.androidplatform.net";
    private static final int REQ_PERMS = 41;
    private static final int REQ_MEDIA = 42;
    private static final int REQ_FILE = 43;
    private static final String P_IMAGES = "android.permission.READ_MEDIA_IMAGES";
    private static final String P_VIDEO = "android.permission.READ_MEDIA_VIDEO";
    private static final String P_SELECTED = "android.permission.READ_MEDIA_VISUAL_USER_SELECTED";

    /* ---------- gallery: real permission + the system photo/video picker ---------- */
    private ValueCallback<Uri[]> fileCallback;
    private boolean fileMulti = true;

    private String[] galleryPerms() {
        if (Build.VERSION.SDK_INT >= 34) return new String[]{P_IMAGES, P_VIDEO, P_SELECTED};
        if (Build.VERSION.SDK_INT >= 33) return new String[]{P_IMAGES, P_VIDEO};
        return new String[]{Manifest.permission.READ_EXTERNAL_STORAGE};
    }

    private boolean hasGallery() {
        if (Build.VERSION.SDK_INT >= 34 && has(P_SELECTED)) return true;   // "select photos" access
        if (Build.VERSION.SDK_INT >= 33) return has(P_IMAGES) && has(P_VIDEO);
        return has(Manifest.permission.READ_EXTERNAL_STORAGE);
    }

    private void launchPicker() {
        Intent i = null;
        if (Build.VERSION.SDK_INT >= 33) {
            i = new Intent(MediaStore.ACTION_PICK_IMAGES);          // photos, videos and GIFs
            if (fileMulti) {
                int max = 10;
                try { max = Math.min(10, MediaStore.getPickImagesMaxLimit()); } catch (Throwable ignored) { }
                if (max > 1) i.putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, max);
            }
        }
        try {
            if (i == null) throw new Exception("old");
            startActivityForResult(i, REQ_FILE);
        } catch (Exception e) {
            Intent g = new Intent(Intent.ACTION_GET_CONTENT);
            g.addCategory(Intent.CATEGORY_OPENABLE);
            g.setType("*/*");
            g.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"image/*", "video/*"});
            g.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, fileMulti);
            try { startActivityForResult(Intent.createChooser(g, "انتخاب عکس یا ویدیو"), REQ_FILE); }
            catch (Exception e2) { finishFile(null); }
        }
    }

    private void finishFile(Uri[] res) {
        if (fileCallback != null) { fileCallback.onReceiveValue(res); fileCallback = null; }
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code != REQ_FILE) return;
        Uri[] res = null;
        if (result == RESULT_OK && data != null) {
            ClipData cd = data.getClipData();
            if (cd != null && cd.getItemCount() > 0) {
                res = new Uri[cd.getItemCount()];
                for (int k = 0; k < res.length; k++) res[k] = cd.getItemAt(k).getUri();
            } else if (data.getData() != null) {
                res = new Uri[]{data.getData()};
            }
        }
        finishFile(res);
    }

    /* ---------- save a photo taken in the app to the phone's gallery (Pictures/Ava) ---------- */
    private ByteArrayOutputStream saveBuf;

    private boolean writeToGallery(byte[] bytes, String name, String mime) {
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                ContentResolver cr = getContentResolver();
                ContentValues v = new ContentValues();
                v.put(MediaStore.Images.Media.DISPLAY_NAME, name);
                v.put(MediaStore.Images.Media.MIME_TYPE, mime);
                v.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Ava");
                v.put(MediaStore.Images.Media.IS_PENDING, 1);
                Uri uri = cr.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
                if (uri == null) return false;
                OutputStream os = cr.openOutputStream(uri);
                if (os == null) return false;
                os.write(bytes); os.close();
                v.clear();
                v.put(MediaStore.Images.Media.IS_PENDING, 0);
                cr.update(uri, v, null, null);
                return true;
            }
            if (!has(Manifest.permission.WRITE_EXTERNAL_STORAGE)) return false;
            File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES), "Ava");
            if (!dir.exists() && !dir.mkdirs()) return false;
            File f = new File(dir, name);
            FileOutputStream fo = new FileOutputStream(f);
            fo.write(bytes); fo.close();
            MediaScannerConnection.scanFile(this, new String[]{f.getPath()}, new String[]{mime}, null);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private WebView web;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private SpeechRecognizer recognizer;
    private TextToSpeech tts;
    private boolean ttsReady = false;
    private PermissionRequest pendingWebRequest;
    private long lastLevelSent = 0;

    /* ---------- live mode: no "ding" every time the recognizer restarts ----------
       Android's speech recognizer plays a beep on every start/stop. In a live call it restarts after each
       silence, so the phone would beep again and again. While the call listens we mute those streams,
       and give the sound back before Ava speaks, when the call ends, or when the app goes away. */
    private boolean quietListening = false;
    private boolean beepMuted = false;
    private AudioManager audio;
    private static final int[] BEEP_STREAMS = {AudioManager.STREAM_MUSIC, AudioManager.STREAM_NOTIFICATION, AudioManager.STREAM_SYSTEM};
    private final Runnable unmuteLater = () -> muteBeep(false);

    private void muteBeep(boolean mute) {
        ui.removeCallbacks(unmuteLater);
        if (mute == beepMuted) return;
        if (audio == null) audio = (AudioManager) getSystemService(AUDIO_SERVICE);
        for (int st : BEEP_STREAMS) {
            try { audio.adjustStreamVolume(st, mute ? AudioManager.ADJUST_MUTE : AudioManager.ADJUST_UNMUTE, 0); }
            catch (Exception ignored) { }   // e.g. Do Not Disturb: just skip that stream
        }
        beepMuted = mute;
        getSharedPreferences("ava", MODE_PRIVATE).edit().putBoolean("beepMuted", mute).apply();
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(Color.parseColor("#0b0f1a"));
        getWindow().setNavigationBarColor(Color.parseColor("#0b0f1a"));

        if (getSharedPreferences("ava", MODE_PRIVATE).getBoolean("beepMuted", false)) { beepMuted = true; muteBeep(false); }

        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#0b0f1a"));
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setSupportMultipleWindows(true);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);

        web.addJavascriptInterface(new Bridge(), "AndroidBridge");
        web.setWebViewClient(new LocalAssetClient());
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                ui.post(() -> handleWebPermission(request));
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
                finishFile(null);
                fileCallback = cb;
                fileMulti = params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE;
                if (hasGallery()) launchPicker();
                else requestPermissions(galleryPerms(), REQ_MEDIA);   // the real Android "photos and videos" permission
                return true;
            }

            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                return createPopup(view, resultMsg);
            }
        });

        tts = new TextToSpeech(this, status -> {
            ttsReady = status == TextToSpeech.SUCCESS;
            if (ttsReady) {
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override public void onStart(String id) { }
                    @Override public void onDone(String id) { js("window.nativeTts&&nativeTts.done(" + JSONObject.quote(id) + ")"); }
                    @Override public void onError(String id) { js("window.nativeTts&&nativeTts.done(" + JSONObject.quote(id) + ")"); }
                });
            }
        });

        // Ask for the real Android permissions on first launch.
        askPermissions(new String[]{Manifest.permission.RECORD_AUDIO, Manifest.permission.CAMERA});

        if (savedInstanceState != null) web.restoreState(savedInstanceState);
        else web.loadUrl("https://" + HOST + "/index.html");
    }

    /* ---------- serve the bundled HTML from a secure https origin ---------- */
    class LocalAssetClient extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
            Uri u = req.getUrl();
            if (!HOST.equals(u.getHost())) return null;
            String path = u.getPath();
            if (path != null && path.startsWith("/__proxy/")) return proxy(path.substring(9));
            if (path == null || path.equals("/") || path.isEmpty()) path = "/index.html";
            try {
                InputStream in = getAssets().open("www" + path);
                WebResourceResponse r = new WebResourceResponse(mime(path), "UTF-8", in);
                Map<String, String> h = new HashMap<>();
                h.put("Cache-Control", "no-cache");
                h.put("Access-Control-Allow-Origin", "*");
                r.setResponseHeaders(h);
                return r;
            } catch (IOException e) {
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                        new HashMap<>(), new ByteArrayInputStream(new byte[0]));
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
            // Only real link clicks in the main page go to the browser. Frames (the canvas
            // iframe uses about:srcdoc / blob: / data:) must load inside the app, or the
            // code result stays blank.
            if (!req.isForMainFrame()) return false;
            Uri u = req.getUrl();
            String sc = u.getScheme() == null ? "" : u.getScheme();
            if (!sc.equals("http") && !sc.equals("https")) return !sc.equals("about") && !sc.equals("blob") && !sc.equals("data") && openExternal(u);
            if (HOST.equals(u.getHost())) return false;
            openExternal(u);
            return true;
        }
    }

    /* Keyless AI servers that don't send browser (CORS) headers: the page leaves the request here
       (proxyPut) and fetches /__proxy/<id>; we make the real call and stream the answer back. */
    private final ConcurrentHashMap<String, String[]> proxyJobs = new ConcurrentHashMap<>();
    private static boolean proxyAllowed(String url) {
        return url != null && url.startsWith("https://api.kilo.ai/api/gateway/");
    }
    private WebResourceResponse proxy(String id) {
        String[] job = proxyJobs.remove(id);
        Map<String, String> h = new HashMap<>();
        h.put("Cache-Control", "no-cache");
        h.put("Access-Control-Allow-Origin", "*");
        if (job == null) return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", h, new ByteArrayInputStream(new byte[0]));
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(job[0]).openConnection();
            c.setConnectTimeout(15000);
            c.setReadTimeout(90000);
            c.setRequestMethod(job[1]);
            c.setRequestProperty("Accept", "text/event-stream, application/json");
            c.setRequestProperty("User-Agent", "Ava/1.9 (Android)");
            if ("POST".equals(job[1])) {
                byte[] b = job[2].getBytes("UTF-8");
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/json");
                c.setFixedLengthStreamingMode(b.length);
                OutputStream o = c.getOutputStream();
                o.write(b); o.close();
            }
            int code = c.getResponseCode();
            if (code < 200 || (code >= 300 && code < 400) || code > 599) code = 502; // WebResourceResponse refuses these
            String retry = c.getHeaderField("Retry-After");
            if (retry != null) h.put("Retry-After", retry);
            h.put("Access-Control-Expose-Headers", "Retry-After");
            InputStream raw = code >= 400 ? c.getErrorStream() : c.getInputStream();
            if (raw == null) raw = new ByteArrayInputStream(new byte[0]);
            final HttpURLConnection conn = c;
            // when the page stops reading (answer cancelled), the connection is closed too
            InputStream in = new FilterInputStream(raw) {
                @Override public void close() throws IOException { try { super.close(); } finally { conn.disconnect(); } }
            };
            String type = c.getContentType() == null ? "application/json" : c.getContentType().split(";")[0].trim();
            String reason = c.getResponseMessage();
            if (reason == null || reason.trim().isEmpty()) reason = code < 400 ? "OK" : "Error";
            return new WebResourceResponse(type, "UTF-8", code, reason, h, in);
        } catch (Exception e) {
            if (c != null) c.disconnect();
            String msg = "{\"error\":{\"message\":" + JSONObject.quote(String.valueOf(e.getMessage())) + "}}";
            return new WebResourceResponse("application/json", "UTF-8", 502, "Bad Gateway", h, new ByteArrayInputStream(msg.getBytes()));
        }
    }

    private boolean openExternal(Uri u) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
        return true;
    }

    /** Hosts that may load inside the sign-in popup (Puter: free account, no API key). */
    private static boolean popupHost(String h) {
        if (h == null) return false;
        h = h.toLowerCase(Locale.ROOT);
        return h.equals("puter.com") || h.endsWith(".puter.com") || h.endsWith(".puter.site") || h.endsWith(".puter.app")
                || h.equals("accounts.google.com") || h.equals("appleid.apple.com");
    }

    /* ---------- window.open(): the Puter sign-in popup opens in a dialog; other links in the browser ---------- */
    private Dialog popupDialog;
    private WebView popupWeb;

    private void closePopup() {
        if (popupDialog != null) { try { popupDialog.dismiss(); } catch (Exception ignored) { } popupDialog = null; }
        if (popupWeb != null) { try { popupWeb.destroy(); } catch (Exception ignored) { } popupWeb = null; }
    }

    private boolean createPopup(WebView parent, Message resultMsg) {
        closePopup();
        final WebView pw = new WebView(this);
        WebSettings ps = pw.getSettings();
        ps.setJavaScriptEnabled(true);
        ps.setDomStorageEnabled(true);
        ps.setJavaScriptCanOpenWindowsAutomatically(true);
        ps.setUserAgentString(web.getSettings().getUserAgentString().replace("; wv)", ")"));
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(pw, true);
        pw.setBackgroundColor(Color.WHITE);
        pw.setWebViewClient(new WebViewClient() {
            private boolean decide(Uri u) {
                String sc = u.getScheme() == null ? "" : u.getScheme();
                if (sc.equals("about") || sc.equals("blob") || sc.equals("data")) return false;
                if (popupHost(u.getHost())) { showPopup(); return false; }
                // a normal link with target=_blank: open it in the browser instead
                openExternal(u);
                ui.post(MainActivity.this::closePopup);
                return true;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return r.isForMainFrame() && decide(r.getUrl());
            }
            @Override public void onPageStarted(WebView v, String url, android.graphics.Bitmap f) {
                if (url != null && !url.startsWith("about:")) decide(Uri.parse(url));
            }
        });
        pw.setWebChromeClient(new WebChromeClient() {
            @Override public void onCloseWindow(WebView w) { closePopup(); }
        });
        popupWeb = pw;
        WebView.WebViewTransport t = (WebView.WebViewTransport) resultMsg.obj;
        t.setWebView(pw);
        resultMsg.sendToTarget();
        return true;
    }

    private void showPopup() {
        if (popupWeb == null || (popupDialog != null && popupDialog.isShowing())) return;
        Dialog d = new Dialog(this, android.R.style.Theme_Black_NoTitleBar_Fullscreen);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setBackgroundColor(Color.parseColor("#0b0f1a"));
        TextView bar = new TextView(this);
        bar.setText("✕  بستن  ·  ورود رایگان به Puter (بدون کلید API)");
        bar.setTextColor(Color.WHITE);
        bar.setTextSize(15);
        bar.setPadding(36, 30, 36, 30);
        bar.setOnClickListener(v -> closePopup());
        box.addView(bar, new LinearLayout.LayoutParams(-1, -2));
        if (popupWeb.getParent() != null) ((android.view.ViewGroup) popupWeb.getParent()).removeView(popupWeb);
        box.addView(popupWeb, new LinearLayout.LayoutParams(-1, 0, 1f));
        d.setContentView(box);
        d.setOnDismissListener(x -> { if (popupDialog == x) { popupDialog = null; if (popupWeb != null) { popupWeb.destroy(); popupWeb = null; } } });
        popupDialog = d;
        d.show();
    }

    private static String mime(String p) {
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js")) return "application/javascript";
        if (p.endsWith(".mjs")) return "application/javascript";
        if (p.endsWith(".wasm")) return "application/wasm";
        if (p.endsWith(".zip")) return "application/zip";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".json")) return "application/json";
        return "application/octet-stream";
    }

    /* ---------- permissions ---------- */
    private boolean has(String perm) {
        return checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED;
    }

    private void askPermissions(String[] perms) {
        List<String> missing = new ArrayList<>();
        for (String p : perms) if (!has(p)) missing.add(p);
        if (!missing.isEmpty()) requestPermissions(missing.toArray(new String[0]), REQ_PERMS);
    }

    private void handleWebPermission(PermissionRequest request) {
        List<String> need = new ArrayList<>();
        for (String r : request.getResources()) {
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r) && !has(Manifest.permission.CAMERA))
                need.add(Manifest.permission.CAMERA);
            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r) && !has(Manifest.permission.RECORD_AUDIO))
                need.add(Manifest.permission.RECORD_AUDIO);
        }
        if (need.isEmpty()) {
            request.grant(request.getResources());
        } else {
            if (pendingWebRequest != null) pendingWebRequest.deny();
            pendingWebRequest = request;
            requestPermissions(need.toArray(new String[0]), REQ_PERMS);
        }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        super.onRequestPermissionsResult(code, perms, results);
        if (code == REQ_MEDIA) {
            if (fileCallback != null) {
                if (hasGallery()) launchPicker();
                else {
                    finishFile(null);
                    Toast.makeText(this, "برای فرستادن عکس و ویدیو، اجازه‌ی گالری لازمه. از تنظیمات ← دسترسی‌ها روشنش کن", Toast.LENGTH_LONG).show();
                }
            }
            js("window.onNativePermissions&&onNativePermissions()");
            return;
        }
        if (pendingWebRequest != null) {
            List<String> ok = new ArrayList<>();
            for (String r : pendingWebRequest.getResources()) {
                if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r) && has(Manifest.permission.CAMERA)) ok.add(r);
                if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r) && has(Manifest.permission.RECORD_AUDIO)) ok.add(r);
            }
            if (ok.isEmpty()) pendingWebRequest.deny();
            else pendingWebRequest.grant(ok.toArray(new String[0]));
            pendingWebRequest = null;
        }
        // A permanently denied permission can only be changed from the system settings.
        for (int i = 0; i < perms.length; i++) {
            if (results.length > i && results[i] != PackageManager.PERMISSION_GRANTED
                    && !shouldShowRequestPermissionRationale(perms[i])) {
                Toast.makeText(this, "برای روشن کردن، از تنظیمات برنامه ← مجوزها اجازه بده", Toast.LENGTH_LONG).show();
                break;
            }
        }
        js("window.onNativePermissions&&onNativePermissions()");
    }

    /* ---------- speech recognition ---------- */
    private void startListening(String lang) {
        if (!has(Manifest.permission.RECORD_AUDIO)) {
            askPermissions(new String[]{Manifest.permission.RECORD_AUDIO});
            js("window.nativeSpeech&&nativeSpeech.error('9')");
            return;
        }
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            js("window.nativeSpeech&&nativeSpeech.error('native-unavailable')");
            return;
        }
        destroyRecognizer();
        if (quietListening) muteBeep(true);
        recognizer = SpeechRecognizer.createSpeechRecognizer(this);
        recognizer.setRecognitionListener(new RecognitionListener() {
            @Override public void onReadyForSpeech(Bundle b) { js("window.nativeSpeech&&nativeSpeech.ready()"); }
            @Override public void onBeginningOfSpeech() { }
            @Override public void onRmsChanged(float rms) {
                long now = System.currentTimeMillis();
                if (now - lastLevelSent > 90) { lastLevelSent = now; js("window.nativeSpeech&&nativeSpeech.level(" + rms + ")"); }
            }
            @Override public void onBufferReceived(byte[] buffer) { }
            @Override public void onEndOfSpeech() { }
            @Override public void onError(int error) {
                // silence timeout: the page restarts listening right away; stay quiet unless it doesn't
                if (quietListening) ui.postDelayed(unmuteLater, 2500);
                js("window.nativeSpeech&&nativeSpeech.error('" + error + "')");
            }
            @Override public void onResults(Bundle results) {
                if (quietListening) ui.postDelayed(unmuteLater, 700);   // after the end beep, before Ava answers
                ArrayList<String> list = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                String t = (list != null && !list.isEmpty()) ? list.get(0) : "";
                js("window.nativeSpeech&&nativeSpeech.final(" + JSONObject.quote(t) + ")");
            }
            @Override public void onPartialResults(Bundle partial) {
                ArrayList<String> list = partial.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                if (list != null && !list.isEmpty())
                    js("window.nativeSpeech&&nativeSpeech.partial(" + JSONObject.quote(list.get(0)) + ")");
            }
            @Override public void onEvent(int type, Bundle params) { }
        });
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, lang);
        i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1200L);
        i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 1000L);
        i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
        try {
            recognizer.startListening(i);
        } catch (Exception e) {
            js("window.nativeSpeech&&nativeSpeech.error('start')");
        }
    }

    private void destroyRecognizer() {
        if (recognizer != null) {
            try { recognizer.cancel(); recognizer.destroy(); } catch (Exception ignored) { }
            recognizer = null;
        }
    }

    /* ---------- bridge for the page ---------- */
    class Bridge {
        @JavascriptInterface public boolean isNative() { return true; }

        @JavascriptInterface public String getPermissions() {
            return "{\"mic\":" + has(Manifest.permission.RECORD_AUDIO) + ",\"camera\":" + has(Manifest.permission.CAMERA)
                    + ",\"gallery\":" + hasGallery() + ",\"storage\":" + (Build.VERSION.SDK_INT >= 29 || has(Manifest.permission.WRITE_EXTERNAL_STORAGE)) + "}";
        }

        @JavascriptInterface public void requestPermissions(String kind) {
            ui.post(() -> {
                if ("gallery".equals(kind)) {
                    if (hasGallery()) js("window.onNativePermissions&&onNativePermissions()");
                    else MainActivity.this.requestPermissions(galleryPerms(), REQ_MEDIA);
                    return;
                }
                if ("storage".equals(kind)) {
                    if (Build.VERSION.SDK_INT >= 29 || has(Manifest.permission.WRITE_EXTERNAL_STORAGE)) js("window.onNativePermissions&&onNativePermissions()");
                    else askPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE});
                    return;
                }
                String p = "camera".equals(kind) ? Manifest.permission.CAMERA : Manifest.permission.RECORD_AUDIO;
                if (has(p)) { js("window.onNativePermissions&&onNativePermissions()"); return; }
                askPermissions(new String[]{p});
            });
        }

        @JavascriptInterface public void openAppSettings() {
            ui.post(() -> {
                Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null));
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(i);
            });
        }

        @JavascriptInterface public void startListening(String lang) { ui.post(() -> MainActivity.this.startListening(lang)); }

        @JavascriptInterface public void stopListening() { ui.post(() -> { destroyRecognizer(); if (beepMuted) ui.postDelayed(unmuteLater, 500); }); }

        /** Live call on/off: listen without the system beep on every restart. */
        @JavascriptInterface public void setQuietListening(boolean on) {
            ui.post(() -> { quietListening = on; if (!on) muteBeep(false); });
        }

        /** Ava is about to talk: give the sound back now. */
        @JavascriptInterface public void soundOn() { ui.post(() -> muteBeep(false)); }

        @JavascriptInterface public boolean ttsSupports(String lang) {
            if (!ttsReady) return false;
            try {
                int r = tts.isLanguageAvailable(Locale.forLanguageTag(lang));
                return r >= TextToSpeech.LANG_AVAILABLE;
            } catch (Exception e) { return false; }
        }

        @JavascriptInterface public void speak(String text, String lang, float rate, String id) {
            ui.post(() -> {
                muteBeep(false);
                if (!ttsReady) { js("window.nativeTts&&nativeTts.done(" + JSONObject.quote(id) + ")"); return; }
                tts.setLanguage(Locale.forLanguageTag(lang));
                tts.setSpeechRate(rate);
                Bundle params = new Bundle();
                tts.speak(text, TextToSpeech.QUEUE_FLUSH, params, id);
            });
        }

        @JavascriptInterface public void stopSpeaking() { ui.post(() -> { if (ttsReady) tts.stop(); }); }

        /** Real HTTP GET from the phone (no CORS limits): used for web search and reading pages. */
        @JavascriptInterface public void fetch(final String url, final String id) {
            new Thread(() -> {
                int status = -1; String body = ""; String finalUrl = url;
                HttpURLConnection c = null;
                try {
                    URL u = new URL(url);
                    for (int hop = 0; hop < 6; hop++) {
                        if (!"http".equals(u.getProtocol()) && !"https".equals(u.getProtocol())) throw new IOException("bad scheme");
                        c = (HttpURLConnection) u.openConnection();
                        c.setInstanceFollowRedirects(false);
                        c.setConnectTimeout(10000);
                        c.setReadTimeout(15000);
                        c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36");
                        c.setRequestProperty("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8");
                        c.setRequestProperty("Accept-Language", "fa-IR,fa;q=0.9,en-US;q=0.8,en;q=0.7");
                        status = c.getResponseCode();
                        String loc = c.getHeaderField("Location");
                        if (status >= 300 && status < 400 && loc != null) { u = new URL(u, loc); c.disconnect(); continue; }
                        break;
                    }
                    finalUrl = u.toString();
                    InputStream in = status >= 400 ? c.getErrorStream() : c.getInputStream();
                    if (in != null) {
                        ByteArrayOutputStream bos = new ByteArrayOutputStream();
                        byte[] buf = new byte[16384]; int n, total = 0;
                        while ((n = in.read(buf)) > 0 && total < 2_000_000) { bos.write(buf, 0, n); total += n; }
                        in.close();
                        String cs = "UTF-8";
                        String ct = c.getContentType();
                        if (ct != null && ct.toLowerCase(Locale.ROOT).contains("charset=")) {
                            cs = ct.substring(ct.toLowerCase(Locale.ROOT).indexOf("charset=") + 8).split(";")[0].trim().replace("\"", "");
                        }
                        try { body = bos.toString(cs); } catch (Exception e) { body = bos.toString("UTF-8"); }
                    }
                } catch (Exception e) {
                    status = -1; body = String.valueOf(e.getMessage());
                } finally {
                    if (c != null) c.disconnect();
                }
                js("window.nativeFetch&&nativeFetch.done(" + JSONObject.quote(id) + "," + status + "," + JSONObject.quote(body) + "," + JSONObject.quote(finalUrl) + ")");
            }).start();
        }

        /** Saving a photo: the page sends the JPEG in base64 pieces, then saveEnd writes it to Pictures/Ava. */
        /** A request for a keyless AI server; the page then fetches /__proxy/<id> to get the streamed answer. */
        @JavascriptInterface public boolean proxyPut(String id, String url, String method, String body) {
            if (!proxyAllowed(url) || id == null || id.isEmpty()) return false;
            if (proxyJobs.size() > 64) proxyJobs.clear();
            proxyJobs.put(id, new String[]{url, "GET".equals(method) ? "GET" : "POST", body == null ? "" : body});
            return true;
        }

        @JavascriptInterface public void saveBegin() { saveBuf = new ByteArrayOutputStream(); }

        @JavascriptInterface public void saveChunk(String b64) {
            if (saveBuf == null) saveBuf = new ByteArrayOutputStream();
            byte[] b = Base64.decode(b64, Base64.DEFAULT);
            saveBuf.write(b, 0, b.length);
        }

        @JavascriptInterface public void saveEnd(final String name, final String mime, final String id) {
            final byte[] bytes = saveBuf == null ? new byte[0] : saveBuf.toByteArray();
            saveBuf = null;
            new Thread(() -> {
                boolean ok = bytes.length > 0 && writeToGallery(bytes, name, mime);
                js("window.nativeSave&&nativeSave.done(" + JSONObject.quote(id) + "," + ok + ")");
            }).start();
        }

        @JavascriptInterface public void keepScreenOn(boolean on) {
            ui.post(() -> {
                if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        }
    }

    private void js(final String code) {
        ui.post(() -> { if (web != null) web.evaluateJavascript(code, null); });
    }

    /* ---------- lifecycle ---------- */
    @Override
    public void onBackPressed() {
        if (popupDialog != null) { closePopup(); return; }
        web.evaluateJavascript("window.handleBack?handleBack():false", value -> {
            if (!"true".equals(value)) {
                if (web.canGoBack()) web.goBack(); else MainActivity.super.onBackPressed();
            }
        });
    }

    @Override
    protected void onPause() {
        super.onPause();
        js("window.onAppPause&&onAppPause()");
        destroyRecognizer();
        quietListening = false;
        muteBeep(false);
    }

    @Override
    protected void onResume() {
        super.onResume();
        js("window.onNativePermissions&&onNativePermissions()");
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onDestroy() {
        destroyRecognizer();
        muteBeep(false);
        if (tts != null) tts.shutdown();
        if (web != null) { web.destroy(); web = null; }
        super.onDestroy();
    }
}
