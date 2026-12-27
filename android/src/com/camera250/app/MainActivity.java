package com.camera250.app;

import android.Manifest;
import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Camera: hosts the Camera web app (assets/www/Camera.html) in a full-screen WebView.
 * The page is served from a private https origin so the camera, IndexedDB and WebCodecs
 * work exactly as in Chrome. Native parts: Android runtime permissions for the camera and
 * microphone, the photo picker, and saving photos/videos into the device gallery.
 */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START_URL = "https://" + HOST + "/Camera.html";
    private static final int REQ_MEDIA = 1;
    private static final int REQ_STORAGE = 2;
    private static final int REQ_FILE = 3;

    private WebView web;
    private UltraWideStream ultra;
    private Motion motion;

    private static String jsString(String s) {
        return "\"" + (s == null ? "" : s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", " ")) + "\"";
    }
    private PermissionRequest pendingRequest;
    private ValueCallback<Uri[]> fileCallback;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().getDecorView().setBackgroundColor(Color.BLACK);

        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        setContentView(web);
        motion = new Motion(this);
        ultra = new UltraWideStream(this, new UltraWideStream.Events() {
            @Override
            public void onEvent(String type, String message) {
                String js = "window.__ultraEvent && window.__ultraEvent(" + jsString(type) + "," + jsString(message) + ")";
                web.evaluateJavascript(js, null);
            }
        });
        hideSystemBars();

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);

        web.addJavascriptInterface(new Bridge(), "CameraBridge");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (HOST.equals(url.getHost())) {
                    if (url.getPath() != null && url.getPath().startsWith("/uw/")) return serveUltraWide(url);
                    if ("/shot".equals(url.getPath())) return serveShot(url);
                    return serveAsset(url.getPath());
                }
                return null;
            }

            @Override
            @SuppressWarnings("deprecation") // the request-based overload needs API 24+ to compile against
            public boolean shouldOverrideUrlLoading(WebView view, String link) {
                Uri url = Uri.parse(link);
                if (HOST.equals(url.getHost())) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, url));
                } catch (Exception ignored) {
                    // no app can open it
                }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        handlePermissionRequest(request);
                    }
                });
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                try {
                    startActivityForResult(params.createIntent(), REQ_FILE);
                } catch (Exception e) {
                    fileCallback = null;
                    callback.onReceiveValue(null);
                    return false;
                }
                return true;
            }
        });

        if (savedInstanceState != null) web.restoreState(savedInstanceState);
        else web.loadUrl(START_URL);
        checkWebViewVersion();
    }

    // The page runs inside Android System WebView. Where Google Play has not updated it, it can be
    // too old for the camera page: say so and offer the update.
    private void checkWebViewVersion() {
        String version = null;
        try {
            Object info = WebView.class.getMethod("getCurrentWebViewPackage").invoke(null); // API 26+
            if (info != null) version = ((android.content.pm.PackageInfo) info).versionName;
        } catch (Exception ignored) {
            // older Android: read it from the user agent below
        }
        if (version == null) {
            String ua = web.getSettings().getUserAgentString();
            int i = ua.indexOf("Chrome/");
            if (i >= 0) version = ua.substring(i + 7);
        }
        int major = 0;
        try { major = Integer.parseInt(version.split("\\.")[0].trim()); } catch (Exception ignored) { /* unknown */ }
        if (major == 0 || major >= 64) return;
        final String pkg = "com.google.android.webview";
        new android.app.AlertDialog.Builder(this)
                .setTitle("به‌روزرسانی لازم است")
                .setMessage("موتور مرورگر داخلی این گوشی (Android System WebView نسخه " + major + ") برای Camera خیلی قدیمی است. آن را از Google Play به‌روز کن و برنامه را دوباره باز کن.")
                .setPositiveButton("به‌روزرسانی", new android.content.DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(android.content.DialogInterface d, int w) {
                        try {
                            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + pkg)));
                        } catch (Exception e) {
                            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=" + pkg)));
                        }
                    }
                })
                .setNegativeButton("بعداً", null)
                .show();
    }

    // ------------------------------------------------------------------ ultra-wide frames
    // /uw/frame?after=N waits briefly for a newer frame; /uw/still takes a full-resolution still.
    // Called on WebView's background threads, so waiting here never blocks the page.
    private WebResourceResponse serveUltraWide(Uri url) {
        Map<String, String> headers = new HashMap<String, String>();
        headers.put("Cache-Control", "no-store");
        if ("/uw/frame".equals(url.getPath())) {
            long after = 0;
            try { after = Long.parseLong(url.getQueryParameter("after")); } catch (Exception ignored) { /* 0 */ }
            Object[] f = ultra.waitFrame(after, 400);
            if (f == null) return new WebResourceResponse("text/plain", "UTF-8", 204, "No Content", headers, new java.io.ByteArrayInputStream(new byte[0]));
            headers.put("X-Seq", String.valueOf(f[0]));
            headers.put("X-Orientation", String.valueOf(ultra.sensorOrientation()));
            headers.put("X-Timestamp", ultra.frameTimeHeader((Long) f[2]));
            return new WebResourceResponse("image/jpeg", null, 200, "OK", headers, new java.io.ByteArrayInputStream((byte[]) f[1]));
        }
        if ("/uw/still".equals(url.getPath())) {
            byte[] jpeg = ultra.takeStill(3000);
            if (jpeg == null) return new WebResourceResponse("text/plain", "UTF-8", 204, "No Content", headers, new java.io.ByteArrayInputStream(new byte[0]));
            return new WebResourceResponse("image/jpeg", null, 200, "OK", headers, new java.io.ByteArrayInputStream(jpeg));
        }
        return notFound();
    }

    // /shot?facing=back|front: one full-resolution still from the main or front camera, taken
    // after the page has released its own camera (see StillShot). Used for zoomed photos.
    private WebResourceResponse serveShot(Uri url) {
        Map<String, String> headers = new HashMap<String, String>();
        headers.put("Cache-Control", "no-store");
        Lenses lenses = Lenses.get(this);
        String id = "front".equals(url.getQueryParameter("facing")) ? lenses.frontId : lenses.mainId;
        StillShot.Result r = id == null || ultra.isActive() ? null : StillShot.take(this, id, 5000);
        if (r == null) return new WebResourceResponse("text/plain", "UTF-8", 204, "No Content", headers, new java.io.ByteArrayInputStream(new byte[0]));
        headers.put("X-Orientation", String.valueOf(r.sensorOrientation));
        return new WebResourceResponse("image/jpeg", null, 200, "OK", headers, new java.io.ByteArrayInputStream(r.jpeg));
    }

    // ------------------------------------------------------------------ assets
    private WebResourceResponse serveAsset(String path) {
        if (path == null || path.equals("/") || path.isEmpty()) path = "/Camera.html";
        if (path.contains("..")) return notFound();
        if (path.startsWith("/inbox/")) {
            // Ultra-wide photos/videos waiting to be moved into the in-app gallery.
            File f = new File(UltraWideStream.inboxDir(this), Uri.decode(path.substring(7)));
            if (!f.isFile() || f.getName().endsWith(".part")) return notFound();
            try {
                return new WebResourceResponse(f.getName().endsWith(".mp4") ? "video/mp4" : "image/jpeg", null, new FileInputStream(f));
            } catch (IOException e) {
                return notFound();
            }
        }
        try {
            InputStream in = getAssets().open("www" + path);
            WebResourceResponse res = new WebResourceResponse(mimeFor(path), "UTF-8", in);
            Map<String, String> headers = new HashMap<String, String>();
            headers.put("Cache-Control", "no-cache");
            res.setResponseHeaders(headers);
            return res;
        } catch (IOException e) {
            return notFound();
        }
    }

    private static WebResourceResponse notFound() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                new HashMap<String, String>(), new java.io.ByteArrayInputStream(new byte[0]));
    }

    private static String mimeFor(String path) {
        String p = path.toLowerCase();
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js")) return "text/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".wasm")) return "application/wasm";
        if (p.endsWith(".json") || p.endsWith(".webmanifest")) return "application/json";
        return "application/octet-stream";
    }

    // ------------------------------------------------------------------ permissions
    private boolean has(String permission) {
        return checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
    }

    private void handlePermissionRequest(PermissionRequest request) {
        List<String> needed = new ArrayList<String>();
        for (String r : request.getResources()) {
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r) && !has(Manifest.permission.CAMERA)) {
                needed.add(Manifest.permission.CAMERA);
            } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r) && !has(Manifest.permission.RECORD_AUDIO)) {
                needed.add(Manifest.permission.RECORD_AUDIO);
            }
        }
        if (needed.isEmpty()) {
            grantAllowed(request);
            return;
        }
        if (pendingRequest != null) pendingRequest.deny();
        pendingRequest = request;
        requestPermissions(needed.toArray(new String[0]), REQ_MEDIA);
    }

    private void grantAllowed(PermissionRequest request) {
        List<String> ok = new ArrayList<String>();
        for (String r : request.getResources()) {
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r) && has(Manifest.permission.CAMERA)) ok.add(r);
            else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r) && has(Manifest.permission.RECORD_AUDIO)) ok.add(r);
        }
        if (ok.isEmpty()) request.deny();
        else request.grant(ok.toArray(new String[0]));
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        if (requestCode != REQ_MEDIA) return;
        PermissionRequest request = pendingRequest;
        pendingRequest = null;
        if (request != null) grantAllowed(request);
        for (int i = 0; i < permissions.length; i++) {
            if (results.length > i && results[i] != PackageManager.PERMISSION_GRANTED
                    && !shouldShowRequestPermissionRationale(permissions[i])) {
                // "Don't ask again" was chosen earlier: the only way back is the app's settings page.
                Toast.makeText(this, "در تنظیمات، بخش «مجوزها»، دسترسی را روشن کن", Toast.LENGTH_LONG).show();
                try {
                    startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                            Uri.fromParts("package", getPackageName(), null)));
                } catch (Exception ignored) {
                    // settings page unavailable
                }
                break;
            }
        }
    }

    // ------------------------------------------------------------------ file picker
    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE) {
            if (fileCallback != null) {
                fileCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
                fileCallback = null;
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    // ------------------------------------------------------------------ gallery bridge
    private class Bridge {
        private final Map<String, SaveJob> jobs = new HashMap<String, SaveJob>();
        private int seq = 0;

        @JavascriptInterface
        public synchronized String begin(String name, String mime) {
            try {
                String id = String.valueOf(++seq);
                SaveJob job = new SaveJob();
                job.name = name.replaceAll("[\\\\/:*?\"<>|]", "_");
                job.mime = mime == null || mime.isEmpty() ? "application/octet-stream" : mime.split(";")[0];
                job.tmp = new File(getCacheDir(), "save-" + id + ".tmp");
                job.out = new BufferedOutputStream(new FileOutputStream(job.tmp), 1 << 20);
                jobs.put(id, job);
                return id;
            } catch (IOException e) {
                return "";
            }
        }

        @JavascriptInterface
        public synchronized boolean append(String id, String base64) {
            SaveJob job = jobs.get(id);
            if (job == null) return false;
            try {
                job.out.write(Base64.decode(base64, Base64.DEFAULT));
                return true;
            } catch (Exception e) {
                abort(id);
                return false;
            }
        }

        @JavascriptInterface
        public String finish(String id, boolean share) {
            SaveJob job;
            synchronized (this) {
                job = jobs.remove(id);
            }
            if (job == null) return "missing";
            try {
                job.out.close();
                if (Build.VERSION.SDK_INT < 29 && !has(Manifest.permission.WRITE_EXTERNAL_STORAGE)) {
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, REQ_STORAGE);
                        }
                    });
                    return "perm";
                }
                return saveToGallery(job, share) ? "ok" : "save";
            } catch (Exception e) {
                return "save";
            } finally {
                job.tmp.delete();
            }
        }

        @JavascriptInterface
        public boolean isApp() {
            return true;
        }

        @JavascriptInterface
        public String listInbox() {
            StringBuilder sb = new StringBuilder("[");
            File[] files = UltraWideStream.inboxDir(MainActivity.this).listFiles();
            if (files != null) {
                for (File f : files) {
                    if (!f.isFile() || f.getName().endsWith(".part")) continue;
                    if (sb.length() > 1) sb.append(',');
                    sb.append('"').append(f.getName().replace("\\", "").replace("\"", "")).append('"');
                }
            }
            return sb.append(']').toString();
        }

        @JavascriptInterface
        public boolean deleteInbox(String name) {
            if (name == null || name.contains("/") || name.contains("..")) return false;
            return new File(UltraWideStream.inboxDir(MainActivity.this), name).delete();
        }

        // The phone's real lenses (see Lenses): main/front field of view, ultra-wide, macro.
        @JavascriptInterface
        public String lenses() {
            return Lenses.get(MainActivity.this).toJson();
        }

        // Real ultra-wide lens the WebView cannot open itself, or "" if none (older pages).
        @JavascriptInterface
        public String ultraWide() {
            Lenses.Lens u = Lenses.get(MainActivity.this).ultra;
            if (u == null) return "";
            return "{\"min\":" + u.zoom + ",\"ratio\":" + u.zoomRatio + "}";
        }

        // A real lens the WebView cannot open ("ultra" or "macro"), streamed into the page.
        @JavascriptInterface
        public void lensStart(final String which, final boolean night) {
            final Lenses l = Lenses.get(MainActivity.this);
            runOnUiThread(new Runnable() { @Override public void run() { ultra.start("macro".equals(which) ? l.macro : l.ultra, night); } });
        }

        @JavascriptInterface
        public void ultraStart(boolean night) {
            lensStart("ultra", night);
        }

        @JavascriptInterface
        public void ultraNight(final boolean night) {
            runOnUiThread(new Runnable() { @Override public void run() { ultra.setNight(night); } });
        }

        @JavascriptInterface
        public void ultraStop() {
            runOnUiThread(new Runnable() { @Override public void run() { ultra.stop(); } });
        }

        // Gyroscope angles `lagMs` ago and gravity, for the stabilizer ("" without a gyroscope).
        @JavascriptInterface
        public String motion(int lagMs) {
            return motion.sample(lagMs);
        }

        // Angles at several moments at once ("lag,lag,..." ms ago -> "x,y,z,gx,gy,gz;..."), so the
        // page can read the exact moment each camera frame was captured, and calibrate.
        @JavascriptInterface
        public String motionLags(String lags) {
            long now = SystemClock.elapsedRealtimeNanos();
            StringBuilder sb = new StringBuilder();
            for (String l : lags.split(",")) {
                long ms;
                try { ms = Long.parseLong(l.trim()); } catch (NumberFormatException e) { ms = 0; }
                String one = motion.sampleAt(now - ms * 1000000L);
                if (one.isEmpty()) return "";
                if (sb.length() > 0) sb.append(';');
                sb.append(one);
            }
            return sb.toString();
        }

        // The clock of camera frame timestamps and the gyroscope (ns since boot).
        @JavascriptInterface
        public String nowNs() {
            return String.valueOf(SystemClock.elapsedRealtimeNanos());
        }

        @JavascriptInterface
        public boolean motionStart() {
            if (!motion.available()) return false;
            motion.start();
            return true;
        }

        @JavascriptInterface
        public void motionStop() {
            motion.stop();
        }

        private void abort(String id) {
            SaveJob job = jobs.remove(id);
            if (job == null) return;
            try {
                job.out.close();
            } catch (IOException ignored) {
                // already closed
            }
            job.tmp.delete();
        }
    }

    private static class SaveJob {
        String name;
        String mime;
        File tmp;
        OutputStream out;
    }

    private boolean saveToGallery(SaveJob job, final boolean share) throws IOException {
        final boolean video = job.mime.startsWith("video/");
        if (Build.VERSION.SDK_INT >= 29) {
            ContentResolver resolver = getContentResolver();
            ContentValues values = new ContentValues();
            values.put(MediaStore.MediaColumns.DISPLAY_NAME, job.name);
            values.put(MediaStore.MediaColumns.MIME_TYPE, job.mime);
            values.put("relative_path", Environment.DIRECTORY_DCIM + "/Camera");
            values.put("is_pending", 1);
            Uri collection = video ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI : MediaStore.Images.Media.EXTERNAL_CONTENT_URI;
            Uri uri = resolver.insert(collection, values);
            if (uri == null) return false;
            OutputStream out = resolver.openOutputStream(uri);
            if (out == null) return false;
            copy(job.tmp, out);
            values.clear();
            values.put("is_pending", 0);
            resolver.update(uri, values, null, null);
            if (share) shareUri(uri, job.mime);
            return true;
        }
        File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DCIM), "Camera");
        if (!dir.isDirectory() && !dir.mkdirs()) return false;
        File target = new File(dir, job.name);
        copy(job.tmp, new FileOutputStream(target));
        final String mime = job.mime;
        MediaScannerConnection.scanFile(this, new String[]{target.getAbsolutePath()}, new String[]{mime},
                new MediaScannerConnection.OnScanCompletedListener() {
                    @Override
                    public void onScanCompleted(String path, Uri uri) {
                        if (share && uri != null) shareUri(uri, mime);
                    }
                });
        return true;
    }

    private static void copy(File from, OutputStream out) throws IOException {
        InputStream in = new FileInputStream(from);
        try {
            byte[] buf = new byte[1 << 16];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        } finally {
            in.close();
            out.close();
        }
    }

    private void shareUri(final Uri uri, final String mime) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType(mime);
                send.putExtra(Intent.EXTRA_STREAM, uri);
                send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                try {
                    startActivity(Intent.createChooser(send, "Camera"));
                } catch (Exception ignored) {
                    // nothing can receive it
                }
            }
        });
    }

    // ------------------------------------------------------------------ lifecycle
    private void hideSystemBars() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemBars();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    protected void onPause() {
        if (motion != null) motion.stop();
        if (ultra != null && ultra.isActive()) {
            ultra.stop();
            web.evaluateJavascript("window.__ultraEvent && window.__ultraEvent('stopped','')", null);
        }
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        web.saveState(outState);
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }
}
