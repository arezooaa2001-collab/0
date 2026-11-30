package com.oujparkour.game;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.widget.Toast;

import androidx.annotation.Nullable;
import androidx.annotation.RequiresApi;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;

/**
 * Exposed to the page as {@code window.AndroidBridge}.
 *
 * <pre>
 *   if (window.AndroidBridge && AndroidBridge.isAndroid()) {
 *     AndroidBridge.vibrate(30);                       // ms, clamped to 1..5000
 *     AndroidBridge.vibratePattern('0,30,40,60');      // wait,buzz,wait,buzz... (ms); "60:128" = amplitude 1..255
 *     AndroidBridge.saveImage(canvas.toDataURL('image/png'), 'parkour-ouj.png');   // true / false + toast
 *     AndroidBridge.shareText('...');                  // Android share sheet
 *     AndroidBridge.copyText('...');                   // clipboard, true on success
 *     AndroidBridge.getVersion();                      // "1.0.0"
 *     AndroidBridge.readCrashLog();                    // "" or the recorded native crashes
 *     AndroidBridge.clearCrashLog();
 *     AndroidBridge.exitApp();                         // close the app (finishAndRemoveTask)
 *   }
 * </pre>
 *
 * Methods run on a WebView background thread ("JavaBridge"), never on the UI thread,
 * and the page's JavaScript waits for each call to return.
 */
final class AndroidBridge {

    static final String NAME = "AndroidBridge";
    private static final int MAX_VIBRATE_MS = 5000;
    private static final int MAX_PATTERN_ENTRIES = 64;
    private static final long MAX_PATTERN_TOTAL_MS = 15000;
    private static final int MAX_DATA_URL_CHARS = 40 * 1024 * 1024;
    private static final int MAX_SHARE_CHARS = 64 * 1024;
    private static final String ALBUM = "ParkourOuj";

    private final MainActivity activity;
    private final Context app;
    private final Vibrator vibrator;

    AndroidBridge(MainActivity activity) {
        this.activity = activity;
        this.app = activity.getApplicationContext();
        this.vibrator = findVibrator(activity);
    }

    @SuppressWarnings("deprecation")
    private static Vibrator findVibrator(Context context) {
        if (Build.VERSION.SDK_INT >= 31) {
            VibratorManager vm = (VibratorManager) context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
            return vm != null ? vm.getDefaultVibrator() : null;
        }
        return (Vibrator) context.getSystemService(Context.VIBRATOR_SERVICE);
    }

    // ---------------------------------------------------------------- vibration

    @JavascriptInterface
    @SuppressWarnings("deprecation")
    public void vibrate(int ms) {
        if (ms <= 0 || vibrator == null || !vibrator.hasVibrator()) return;
        long duration = Math.min(ms, MAX_VIBRATE_MS);
        try {
            if (Build.VERSION.SDK_INT >= 26) {
                vibrator.vibrate(VibrationEffect.createOneShot(duration, VibrationEffect.DEFAULT_AMPLITUDE));
            } else {
                vibrator.vibrate(duration);
            }
        } catch (RuntimeException e) {
            Log.w(MainActivity.TAG, "vibrate failed", e);
        }
    }

    /**
     * Android vibration pattern as comma-separated milliseconds, starting with a pause:
     * "0,30,40,60" = buzz 30 ms, pause 40 ms, buzz 60 ms. A buzz may carry an amplitude
     * (1..255) as "60:128"; it is used where the motor supports amplitude control.
     *
     * @return true if a vibration was started; false for an empty/invalid pattern or no vibrator.
     */
    @JavascriptInterface
    @SuppressWarnings("deprecation")
    public boolean vibratePattern(String csv) {
        if (csv == null || vibrator == null || !vibrator.hasVibrator()) return false;
        String[] parts = csv.split("[,;\\s]+");
        long[] timings = new long[Math.min(parts.length, MAX_PATTERN_ENTRIES)];
        int[] amplitudes = new int[timings.length];
        int n = 0;
        long total = 0;
        boolean anyBuzz = false;
        for (String raw : parts) {
            String p = raw.trim();
            if (p.isEmpty()) continue;
            if (n == timings.length) break;
            int amplitude = Build.VERSION.SDK_INT >= 26 ? VibrationEffect.DEFAULT_AMPLITUDE : -1;
            int colon = p.indexOf(':');
            try {
                if (colon >= 0) {
                    amplitude = Math.max(0, Math.min(255, (int) Math.round(Double.parseDouble(p.substring(colon + 1)))));
                    p = p.substring(0, colon);
                }
                long ms = Math.max(0, Math.min(MAX_VIBRATE_MS, Math.round(Double.parseDouble(p))));
                ms = Math.min(ms, MAX_PATTERN_TOTAL_MS - total);
                total += ms;
                boolean buzz = (n % 2) == 1;
                timings[n] = ms;
                amplitudes[n] = buzz ? amplitude : 0;
                if (buzz && ms > 0 && amplitude != 0) anyBuzz = true;
                n++;
            } catch (NumberFormatException e) {
                return false;
            }
        }
        if (!anyBuzz) return false;
        long[] t = java.util.Arrays.copyOf(timings, n);
        int[] a = java.util.Arrays.copyOf(amplitudes, n);
        try {
            if (Build.VERSION.SDK_INT >= 26) {
                vibrator.vibrate(vibrator.hasAmplitudeControl()
                        ? VibrationEffect.createWaveform(t, a, -1)
                        : VibrationEffect.createWaveform(t, -1));
            } else {
                vibrator.vibrate(t, -1);
            }
            return true;
        } catch (RuntimeException e) {
            Log.w(MainActivity.TAG, "vibratePattern failed", e);
            return false;
        }
    }

    // ---------------------------------------------------------------- images

    /**
     * Saves a data:image/png;base64,... or data:image/jpeg;base64,... URL to
     * Pictures/ParkourOuj (MediaStore). On Android 7-9 this asks for the storage
     * permission the first time (the call waits for the answer). Shows a toast.
     *
     * @return true when the picture is in the gallery.
     */
    @JavascriptInterface
    public boolean saveImage(String dataUrl, String fileName) {
        boolean ok = false;
        try {
            ok = saveImageInternal(dataUrl, fileName);
        } catch (Throwable e) {
            Log.w(MainActivity.TAG, "saveImage failed", e);
        }
        final int msg = ok ? R.string.image_saved : R.string.image_not_saved;
        activity.runOnUiThread(() -> Toast.makeText(app, msg, Toast.LENGTH_SHORT).show());
        return ok;
    }

    private boolean saveImageInternal(String dataUrl, String fileName) throws IOException {
        if (dataUrl == null || dataUrl.length() > MAX_DATA_URL_CHARS) return false;
        int comma = dataUrl.indexOf(',');
        if (comma < 0 || comma > 200) return false;
        String header = dataUrl.substring(0, comma).toLowerCase(Locale.ROOT);
        if (!header.startsWith("data:image/") || !header.contains(";base64")) return false;
        byte[] bytes;
        try {
            bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            return false;
        }
        String mime = sniffImageType(bytes);
        if (mime == null) return false;                 // only real PNG / JPEG data is accepted
        String ext = "image/png".equals(mime) ? ".png" : ".jpg";
        String base = safeBaseName(fileName);

        if (Build.VERSION.SDK_INT >= 29) {
            return Api29.save(app.getContentResolver(), bytes, base + ext, mime);
        }
        if (!activity.ensureLegacyStoragePermission()) return false;
        return saveLegacy(bytes, base, ext, mime);
    }

    @Nullable
    private static String sniffImageType(byte[] b) {
        if (b.length > 8 && (b[0] & 0xFF) == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G') return "image/png";
        if (b.length > 3 && (b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8 && (b[2] & 0xFF) == 0xFF) return "image/jpeg";
        return null;
    }

    /** File name without extension, safe for every filesystem; defaults to ParkourOuj-<time>. */
    private static String safeBaseName(String fileName) {
        String n = fileName == null ? "" : fileName.trim();
        n = n.substring(Math.max(n.lastIndexOf('/'), n.lastIndexOf('\\')) + 1);
        n = n.replaceAll("(?i)\\.(png|jpe?g|webp)$", "");
        n = n.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").trim();
        while (n.startsWith(".")) n = n.substring(1);
        if (n.codePointCount(0, n.length()) > 80) n = n.substring(0, n.offsetByCodePoints(0, 80));
        if (n.isEmpty()) {
            n = "ParkourOuj-" + new SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(new Date());
        }
        return n;
    }

    /** Android 7-9: write the file into Pictures/ParkourOuj and register it in MediaStore. */
    @SuppressWarnings("deprecation")
    private boolean saveLegacy(byte[] bytes, String base, String ext, String mime) throws IOException {
        if (!Environment.MEDIA_MOUNTED.equals(Environment.getExternalStorageState())) return false;
        File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES), ALBUM);
        if (!dir.isDirectory() && !dir.mkdirs()) return false;
        File file = new File(dir, base + ext);
        for (int i = 2; file.exists() && i < 1000; i++) {
            file = new File(dir, base + " (" + i + ")" + ext);
        }
        try (OutputStream out = new FileOutputStream(file)) {
            out.write(bytes);
        }
        long now = System.currentTimeMillis();
        ContentValues v = new ContentValues();
        v.put(MediaStore.Images.Media.DATA, file.getAbsolutePath());
        v.put(MediaStore.Images.Media.DISPLAY_NAME, file.getName());
        v.put(MediaStore.Images.Media.TITLE, base);
        v.put(MediaStore.Images.Media.MIME_TYPE, mime);
        v.put(MediaStore.Images.Media.DATE_ADDED, now / 1000);
        v.put(MediaStore.Images.Media.DATE_MODIFIED, now / 1000);
        v.put(MediaStore.Images.Media.DATE_TAKEN, now);
        v.put(MediaStore.Images.Media.SIZE, bytes.length);
        try {
            if (app.getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v) == null) {
                android.media.MediaScannerConnection.scanFile(app, new String[]{file.getAbsolutePath()},
                        new String[]{mime}, null);
            }
        } catch (RuntimeException e) {
            Log.w(MainActivity.TAG, "MediaStore insert failed; scanning instead", e);
            android.media.MediaScannerConnection.scanFile(app, new String[]{file.getAbsolutePath()},
                    new String[]{mime}, null);
        }
        return true;
    }

    @RequiresApi(29)
    private static final class Api29 {
        static boolean save(ContentResolver resolver, byte[] bytes, String displayName, String mime) throws IOException {
            ContentValues v = new ContentValues();
            v.put(MediaStore.Images.Media.DISPLAY_NAME, displayName);
            v.put(MediaStore.Images.Media.MIME_TYPE, mime);
            v.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/" + ALBUM);
            v.put(MediaStore.Images.Media.DATE_TAKEN, System.currentTimeMillis());
            v.put(MediaStore.Images.Media.IS_PENDING, 1);
            Uri uri = resolver.insert(MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), v);
            if (uri == null) return false;
            boolean ok = false;
            try {
                try (OutputStream out = resolver.openOutputStream(uri)) {
                    if (out == null) return false;
                    out.write(bytes);
                }
                v.clear();
                v.put(MediaStore.Images.Media.IS_PENDING, 0);
                ok = resolver.update(uri, v, null, null) > 0;
                return ok;
            } finally {
                if (!ok) {
                    try {
                        resolver.delete(uri, null, null);
                    } catch (RuntimeException ignored) {
                        // nothing left to clean up
                    }
                }
            }
        }
    }

    // ---------------------------------------------------------------- text

    /**
     * Opens the Android share sheet with this text.
     *
     * @return true if the share sheet was requested (non-empty text).
     */
    @JavascriptInterface
    public boolean shareText(String text) {
        if (text == null || text.trim().isEmpty()) return false;
        final String t = text.length() > MAX_SHARE_CHARS ? text.substring(0, MAX_SHARE_CHARS) : text;
        activity.runOnUiThread(() -> activity.shareText(t));
        return true;
    }

    /** Copies the text to the clipboard. @return true on success. */
    @JavascriptInterface
    public boolean copyText(String text) {
        if (text == null) return false;
        // ClipboardManager is created lazily and must not be touched first from a looper-less thread.
        FutureTask<Boolean> task = new FutureTask<>(() -> {
            ClipboardManager cm = (ClipboardManager) app.getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm == null) return false;
            cm.setPrimaryClip(ClipData.newPlainText(app.getString(R.string.clip_label), text));
            return true;
        });
        activity.runOnUiThread(task);
        try {
            return task.get(3, TimeUnit.SECONDS);
        } catch (Exception e) {
            Log.w(MainActivity.TAG, "copyText failed", e);
            return false;
        }
    }

    // ---------------------------------------------------------------- app info

    /** versionName of the installed app, e.g. "1.0.0". */
    @JavascriptInterface
    public String getVersion() {
        try {
            PackageInfo pi = app.getPackageManager().getPackageInfo(app.getPackageName(), 0);
            return pi.versionName != null ? pi.versionName : "";
        } catch (Exception e) {
            return "";
        }
    }

    /** Recorded uncaught Java exceptions and WebView renderer crashes, oldest first; "" if none. */
    @JavascriptInterface
    public String readCrashLog() {
        return CrashLog.read(app);
    }

    /** Deletes the crash log. @return true when the log is empty afterwards. */
    @JavascriptInterface
    public boolean clearCrashLog() {
        return CrashLog.clear(app);
    }

    @JavascriptInterface
    public void exitApp() {
        activity.exitApp();
    }

    @JavascriptInterface
    public boolean isAndroid() {
        return true;
    }
}
