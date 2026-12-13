package com.stormysea.treasures;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.AssetManager;
import android.content.res.Configuration;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Log;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URLConnection;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Single-activity WebView host for the offline HTML5/WebGL game.
 *
 * The game (assets/index.html) is served from a real https origin,
 * https://appassets.androidplatform.net/assets/..., by intercepting requests and
 * reading the APK assets (a hand-rolled WebViewAssetLoader), so localStorage behaves
 * like on the web and persists reliably.
 *
 * Classes from APIs newer than minSdk 24 are only touched inside the nested ApiNN
 * helpers, which are only loaded behind SDK_INT checks.
 */
public final class MainActivity extends Activity {
    private static final String TAG = "StormySea";

    static final String ASSET_HOST = "appassets.androidplatform.net";
    static final String ASSET_PREFIX = "/assets/";
    static final String START_URL = "https://" + ASSET_HOST + ASSET_PREFIX + "index.html";
    static final int BG_COLOR = 0xFF0B2233;
    static final String BRIDGE_NAME = "AndroidBridge";
    static final String PREFS_NAME = "game_save";

    private static final String JS_BACK = "window.onAndroidBack && window.onAndroidBack()";
    private static final String JS_PAUSE = "window.onAndroidPause && window.onAndroidPause()";
    private static final String JS_RESUME = "window.onAndroidResume && window.onAndroidResume()";
    /** Belt and braces against long-press text selection / context menus (the game's CSS wins). */
    private static final String JS_NO_SELECT = "(function(){if(window.__androidNoSelect)return;"
            + "window.__androidNoSelect=1;var s=document.createElement('style');"
            + "s.textContent='*{-webkit-tap-highlight-color:transparent;-webkit-user-select:none;"
            + "user-select:none;-webkit-touch-callout:none}"
            + " input,textarea,[contenteditable]{-webkit-user-select:text;user-select:text}';"
            + "(document.head||document.documentElement).appendChild(s);"
            + "document.addEventListener('contextmenu',function(e){e.preventDefault()},true);})()";

    @SuppressWarnings("deprecation")
    private static final int LEGACY_IMMERSIVE_FLAGS =
            View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_FULLSCREEN
            | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY;

    private final Handler ui = new Handler(Looper.getMainLooper());
    private FrameLayout root;
    private WebView webView;
    /** android.window.OnBackInvokedCallback on API 33+, null on older versions. */
    private Object backCallback;
    private long lastBackAt;
    private long lastRendererLossAt;
    private boolean resumed;

    // ------------------------------------------------------------------ lifecycle

    @Override
    @SuppressWarnings("deprecation")
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window w = getWindow();
        w.setBackgroundDrawable(new ColorDrawable(BG_COLOR));
        w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                | WindowManager.LayoutParams.FLAG_FULLSCREEN
                | WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED);
        if (Build.VERSION.SDK_INT >= 28) {
            Api28.drawIntoCutout(w);
        }

        root = new FrameLayout(this);
        root.setBackgroundColor(BG_COLOR);
        setContentView(root, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        createWebView();
        applyImmersive();

        if (Build.VERSION.SDK_INT >= 33) {
            backCallback = Api33.registerBack(this, new Runnable() {
                @Override public void run() { dispatchBackToGame(); }
            });
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        if (webView != null) {
            webView.onResume();
            webView.evaluateJavascript(JS_RESUME, null);
        }
        applyImmersive();
    }

    @Override
    protected void onPause() {
        resumed = false;
        if (webView != null) {
            webView.evaluateJavascript(JS_PAUSE, null);
            webView.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (Build.VERSION.SDK_INT >= 33 && backCallback != null) {
            Api33.unregisterBack(this, backCallback);
        }
        backCallback = null;
        ui.removeCallbacksAndMessages(null);
        destroyWebView(webView);
        webView = null;
        super.onDestroy();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyImmersive();
        }
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig); // handled in place (see configChanges)
        applyImmersive();
    }

    // ------------------------------------------------------------------- back key
    //
    // API 33+: the app opts in with android:enableOnBackInvokedCallback="true", so the
    // system routes Back only to the OnBackInvokedCallback registered in onCreate; it no
    // longer dispatches KEYCODE_BACK nor calls onBackPressed().
    // API < 33: KEYCODE_BACK is consumed in onKeyDown (handled once, on the first down
    // event) and onKeyUp, so the Activity never starts tracking it and the framework
    // never calls onBackPressed() for that press. onBackPressed() only remains as a
    // fallback for callers that invoke it directly. Additionally dispatchBackToGame()
    // ignores a second delivery of the same press within 250 ms.

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_BACK && backCallback == null) {
            if (event.getRepeatCount() == 0) {
                dispatchBackToGame();
            }
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    @Override
    public boolean onKeyUp(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_BACK && backCallback == null) {
            return true;
        }
        return super.onKeyUp(keyCode, event);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        // Never call super: Back must not close the game, the game shows its pause menu.
        dispatchBackToGame();
    }

    void dispatchBackToGame() {
        long now = SystemClock.uptimeMillis();
        if (now - lastBackAt < 250) {
            return;
        }
        lastBackAt = now;
        if (webView != null) {
            webView.evaluateJavascript(JS_BACK, null);
        }
    }

    // ------------------------------------------------------------- immersive mode

    @SuppressWarnings("deprecation")
    private void applyImmersive() {
        Window w = getWindow();
        if (Build.VERSION.SDK_INT >= 30) {
            Api30.hideSystemBars(w);
        } else {
            w.getDecorView().setSystemUiVisibility(LEGACY_IMMERSIVE_FLAGS);
        }
    }

    // -------------------------------------------------------------------- WebView

    @SuppressWarnings("deprecation")
    private void createWebView() {
        WebView wv = new WebView(this);
        wv.setBackgroundColor(BG_COLOR);
        wv.setOverScrollMode(View.OVER_SCROLL_NEVER);
        wv.setVerticalScrollBarEnabled(false);
        wv.setHorizontalScrollBarEnabled(false);
        wv.setHapticFeedbackEnabled(false);
        // No long-press text selection / context menu.
        wv.setOnLongClickListener(new View.OnLongClickListener() {
            @Override public boolean onLongClick(View v) { return true; }
        });
        wv.setLongClickable(false); // after the listener, which would set it back to true

        WebSettings s = wv.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100); // system font scale must not change the game's layout
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setUseWideViewPort(false); // CSS viewport == WebView size in dp
        s.setLoadWithOverviewMode(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setGeolocationEnabled(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE); // everything comes from the APK anyway
        s.setDefaultTextEncodingName("utf-8");
        if (Build.VERSION.SDK_INT >= 26) {
            Api26.disableSafeBrowsing(s); // offline game, no lookups
        }

        wv.addJavascriptInterface(new Bridge(this), BRIDGE_NAME);
        wv.setWebViewClient(new GameClient());
        wv.setWebChromeClient(new WebChromeClient());

        root.addView(wv, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        webView = wv;
        if (!resumed) {
            wv.onPause();
        }
        wv.requestFocus();
        wv.loadUrl(START_URL);
    }

    private void destroyWebView(WebView wv) {
        if (wv == null) {
            return;
        }
        if (root != null) {
            root.removeView(wv);
        }
        wv.destroy(); // the only call that is safe after the renderer is gone
    }

    /** The renderer process crashed or was killed: replace the WebView instead of crashing. */
    void onRendererGone(WebView dead) {
        destroyWebView(dead);
        if (dead != webView) {
            return; // a WebView we had already replaced
        }
        webView = null;
        if (isFinishing() || isDestroyed()) {
            return;
        }
        long now = SystemClock.uptimeMillis();
        long delay = (now - lastRendererLossAt < 10_000) ? 2_000 : 100; // avoid a tight crash loop
        lastRendererLossAt = now;
        ui.postDelayed(new Runnable() {
            @Override public void run() {
                if (webView == null && !isFinishing() && !isDestroyed()) {
                    createWebView();
                    applyImmersive();
                }
            }
        }, delay);
    }

    private final class GameClient extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            return AssetServer.serve(getAssets(), request.getUrl());
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            view.evaluateJavascript(JS_NO_SELECT, null);
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (ASSET_HOST.equalsIgnoreCase(url.getHost())) {
                return false;
            }
            String scheme = url.getScheme() == null ? "" : url.getScheme().toLowerCase(Locale.ROOT);
            switch (scheme) {
                case "http": case "https": case "mailto": case "tel": case "sms": case "market": case "geo":
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, url));
                    } catch (RuntimeException e) {
                        Log.w(TAG, "No app for " + url);
                    }
                    return true;
                default:
                    return false;
            }
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            Log.w(TAG, "WebView renderer gone (crashed=" + detail.didCrash() + "), recreating");
            onRendererGone(view);
            return true; // handled: do not kill the app
        }
    }

    // ------------------------------------------------------------- asset server

    /** Serves https://appassets.androidplatform.net/assets/** from the APK assets. */
    static final class AssetServer {
        private static final Map<String, String> MIME = new HashMap<>();
        static {
            String[][] table = {
                {"html", "text/html"}, {"htm", "text/html"},
                {"js", "text/javascript"}, {"mjs", "text/javascript"},
                {"css", "text/css"}, {"json", "application/json"}, {"map", "application/json"},
                {"webmanifest", "application/manifest+json"},
                {"txt", "text/plain"}, {"xml", "text/xml"}, {"csv", "text/csv"},
                {"svg", "image/svg+xml"}, {"png", "image/png"}, {"jpg", "image/jpeg"},
                {"jpeg", "image/jpeg"}, {"gif", "image/gif"}, {"webp", "image/webp"},
                {"avif", "image/avif"}, {"bmp", "image/bmp"}, {"ico", "image/x-icon"},
                {"woff", "font/woff"}, {"woff2", "font/woff2"}, {"ttf", "font/ttf"}, {"otf", "font/otf"},
                {"mp3", "audio/mpeg"}, {"ogg", "audio/ogg"}, {"oga", "audio/ogg"}, {"opus", "audio/ogg"},
                {"wav", "audio/wav"}, {"m4a", "audio/mp4"}, {"aac", "audio/aac"}, {"flac", "audio/flac"},
                {"mp4", "video/mp4"}, {"webm", "video/webm"},
                {"wasm", "application/wasm"}, {"glb", "model/gltf-binary"}, {"gltf", "model/gltf+json"},
                {"bin", "application/octet-stream"},
            };
            for (String[] e : table) {
                MIME.put(e[0], e[1]);
            }
        }

        static WebResourceResponse serve(AssetManager assets, Uri url) {
            if (url == null || !"https".equalsIgnoreCase(url.getScheme())
                    || !ASSET_HOST.equalsIgnoreCase(url.getHost())) {
                return null; // not ours (and the app has no INTERNET permission anyway)
            }
            String path = url.getPath(); // already percent-decoded
            if (path == null || !path.startsWith(ASSET_PREFIX)) {
                return notFound();
            }
            String rel = path.substring(ASSET_PREFIX.length());
            if (rel.isEmpty() || rel.endsWith("/")) {
                rel += "index.html";
            }
            for (String segment : rel.split("/")) {
                if (segment.isEmpty() || segment.equals(".") || segment.equals("..")) {
                    return notFound();
                }
            }
            InputStream in;
            try {
                in = assets.open(rel, AssetManager.ACCESS_STREAMING);
            } catch (IOException e) {
                return notFound();
            }
            String mime = mimeType(rel);
            return new WebResourceResponse(mime, isText(mime) ? "utf-8" : null, 200, "OK", headers(), in);
        }

        static String mimeType(String path) {
            int slash = path.lastIndexOf('/');
            int dot = path.lastIndexOf('.');
            if (dot > slash) {
                String m = MIME.get(path.substring(dot + 1).toLowerCase(Locale.ROOT));
                if (m != null) {
                    return m;
                }
            }
            String guess = URLConnection.guessContentTypeFromName(path);
            return guess != null ? guess : "application/octet-stream";
        }

        static boolean isText(String mime) {
            return mime.startsWith("text/") || mime.endsWith("+json") || mime.endsWith("+xml")
                    || mime.equals("application/json") || mime.equals("application/javascript");
        }

        private static Map<String, String> headers() {
            Map<String, String> h = new HashMap<>();
            h.put("Cache-Control", "no-cache");
            return h;
        }

        private static WebResourceResponse notFound() {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", headers(),
                    new ByteArrayInputStream(new byte[0]));
        }
    }

    // ------------------------------------------------------------------ JS bridge

    /** Exposed to JS as window.AndroidBridge. Methods run on a WebView binder thread. */
    static final class Bridge {
        private final Activity activity;
        private final SharedPreferences prefs;

        Bridge(Activity activity) {
            this.activity = activity;
            this.prefs = activity.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        }

        @JavascriptInterface
        public void saveData(String key, String value) {
            if (key == null) {
                return;
            }
            SharedPreferences.Editor e = prefs.edit();
            if (value == null) {
                e.remove(key);
            } else {
                e.putString(key, value);
            }
            e.apply(); // in-memory immediately, flushed to disk async (and before onStop)
        }

        @JavascriptInterface
        public String loadData(String key) {
            if (key == null) {
                return "";
            }
            String v = prefs.getString(key, null);
            return v == null ? "" : v;
        }

        @JavascriptInterface
        public void vibrate(int ms) {
            if (ms <= 0) {
                return;
            }
            try {
                MainActivity.vibrate(activity, Math.min(ms, 5000));
            } catch (RuntimeException e) {
                Log.w(TAG, "vibrate failed", e);
            }
        }

        @JavascriptInterface
        public void exitApp() {
            activity.runOnUiThread(new Runnable() {
                @Override public void run() { activity.finishAndRemoveTask(); }
            });
        }

        @JavascriptInterface
        public boolean isAndroid() {
            return true;
        }

        /**
         * Saves a photo-mode picture (a data: URL with base64 JPEG/PNG). On Android 10+
         * it goes to the gallery under Pictures/StormySea (no permission needed); on older
         * versions to the app's own Pictures folder. Returns true when the file was written.
         */
        @JavascriptInterface
        public boolean savePhoto(String dataUrl) {
            if (dataUrl == null || !dataUrl.startsWith("data:image/")) {
                return false;
            }
            int comma = dataUrl.indexOf(',');
            if (comma < 0 || dataUrl.length() > 24 * 1024 * 1024) {
                return false;
            }
            try {
                byte[] bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT);
                boolean png = dataUrl.startsWith("data:image/png");
                String name = "stormy-sea-" + System.currentTimeMillis() + (png ? ".png" : ".jpg");
                String mime = png ? "image/png" : "image/jpeg";
                if (Build.VERSION.SDK_INT >= 29) {
                    return Api29.saveToGallery(activity, name, mime, bytes);
                }
                File dir = activity.getExternalFilesDir(Environment.DIRECTORY_PICTURES);
                if (dir == null) {
                    return false;
                }
                if (!dir.isDirectory() && !dir.mkdirs()) {
                    return false;
                }
                try (FileOutputStream out = new FileOutputStream(new File(dir, name))) {
                    out.write(bytes);
                }
                return true;
            } catch (IOException | RuntimeException e) {
                Log.w(TAG, "savePhoto failed", e);
                return false;
            }
        }
    }

    @SuppressWarnings("deprecation")
    static void vibrate(Context ctx, long ms) {
        Vibrator v = Build.VERSION.SDK_INT >= 31
                ? Api31.defaultVibrator(ctx)
                : (Vibrator) ctx.getSystemService(Context.VIBRATOR_SERVICE);
        if (v == null || !v.hasVibrator()) {
            return;
        }
        if (Build.VERSION.SDK_INT >= 26) {
            Api26.vibrateOneShot(v, ms);
        } else {
            v.vibrate(ms);
        }
    }

    // ------------------------------------------------- version-specific helpers

    static final class Api26 {
        static void disableSafeBrowsing(WebSettings s) {
            s.setSafeBrowsingEnabled(false);
        }

        static void vibrateOneShot(Vibrator v, long ms) {
            v.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE));
        }
    }

    static final class Api28 {
        static void drawIntoCutout(Window w) {
            WindowManager.LayoutParams lp = w.getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            w.setAttributes(lp);
        }
    }

    static final class Api29 {
        static boolean saveToGallery(Context ctx, String name, String mime, byte[] bytes) throws IOException {
            ContentResolver r = ctx.getContentResolver();
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
            v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
            v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/StormySea");
            v.put(MediaStore.MediaColumns.IS_PENDING, 1);
            Uri uri = r.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
            if (uri == null) {
                return false;
            }
            try (OutputStream out = r.openOutputStream(uri)) {
                if (out == null) {
                    r.delete(uri, null, null);
                    return false;
                }
                out.write(bytes);
            } catch (IOException | RuntimeException e) {
                r.delete(uri, null, null);
                throw e;
            }
            v.clear();
            v.put(MediaStore.MediaColumns.IS_PENDING, 0);
            r.update(uri, v, null, null);
            return true;
        }
    }

    static final class Api30 {
        @SuppressWarnings("deprecation") // deprecated in 35 where edge-to-edge is enforced anyway
        static void hideSystemBars(Window w) {
            w.setDecorFitsSystemWindows(false);
            WindowInsetsController c = w.getInsetsController();
            if (c == null) {
                return;
            }
            c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            c.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
        }
    }

    static final class Api31 {
        static Vibrator defaultVibrator(Context ctx) {
            VibratorManager vm = (VibratorManager) ctx.getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
            return vm == null ? null : vm.getDefaultVibrator();
        }
    }

    static final class Api33 {
        static Object registerBack(Activity a, final Runnable onBack) {
            OnBackInvokedCallback cb = new OnBackInvokedCallback() {
                @Override public void onBackInvoked() { onBack.run(); }
            };
            a.getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, cb);
            return cb;
        }

        static void unregisterBack(Activity a, Object cb) {
            a.getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback((OnBackInvokedCallback) cb);
        }
    }
}
