package com.oujparkour.game;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.os.Build;
import android.os.Process;
import android.util.Log;

import androidx.annotation.NonNull;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Small text file (files/crash-log.txt) with the most recent native-side failures:
 * uncaught Java exceptions and WebView renderer crashes. The page shows it on its
 * «گزارش خطا» screen through AndroidBridge.readCrashLog(); JavaScript errors are logged
 * by the page itself. Only the newest ~32 KB are kept.
 *
 * Entry format:
 * <pre>
 * === 2026-11-30 21:04:05 +0330 · Java crash
 * App 1.0.0 (1) · Android 14 (API 34) · samsung SM-A515F
 * Thread: main
 * java.lang.IllegalStateException: ...
 *     at ...
 * </pre>
 */
final class CrashLog {

    private static final String FILE_NAME = "crash-log.txt";
    private static final int MAX_CHARS = 32 * 1024;
    private static final int MAX_TRACE_CHARS = 12 * 1024;
    private static final String ENTRY_START = "=== ";
    private static final Object LOCK = new Object();
    private static volatile boolean installed;

    private CrashLog() {
    }

    /** Records uncaught Java exceptions, then hands them to the previous handler (system crash dialog). */
    static void install(Context context) {
        if (installed) return;
        installed = true;
        final Context app = context.getApplicationContext();
        final Thread.UncaughtExceptionHandler previous = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((thread, error) -> {
            try {
                append(app, "Java crash", "Thread: " + thread.getName() + "\n" + stackTrace(error));
            } catch (Throwable ignored) {
                // Never let the recorder hide the original crash.
            }
            if (previous != null) {
                previous.uncaughtException(thread, error);
            } else {
                Process.killProcess(Process.myPid());
                System.exit(10);
            }
        });
    }

    /** WebViewClient.onRenderProcessGone (API 26+). */
    static void recordRendererGone(Context context, boolean crashed, int priorityAtExit, String url) {
        String kind = crashed ? "WebView renderer crash"
                : "WebView renderer killed by the system (usually low memory)";
        String body = "rendererPriorityAtExit=" + priorityAtExit + "\n"
                + "WebView: " + webViewVersion(context) + "\n"
                + "URL: " + (url == null ? "-" : url);
        append(context, kind, body);
    }

    static void append(Context context, String kind, String body) {
        String entry = ENTRY_START + timestamp() + " · " + kind + "\n" + deviceLine(context) + "\n"
                + body.trim() + "\n\n";
        synchronized (LOCK) {
            File file = file(context);
            String all = readFile(file) + entry;
            if (all.length() > MAX_CHARS) {
                // Drop the oldest entries, cutting at an entry boundary.
                int cut = all.indexOf("\n" + ENTRY_START, all.length() - MAX_CHARS);
                all = cut >= 0 ? all.substring(cut + 1) : all.substring(all.length() - MAX_CHARS);
            }
            writeFile(file, all);
        }
        Log.e(MainActivity.TAG, "crash log: " + kind);
    }

    /** The whole log, oldest entry first; "" when nothing was recorded. */
    @NonNull
    static String read(Context context) {
        synchronized (LOCK) {
            return readFile(file(context));
        }
    }

    /** Deletes the log; true when it is empty afterwards. */
    static boolean clear(Context context) {
        synchronized (LOCK) {
            File f = file(context);
            return !f.exists() || f.delete();
        }
    }

    // ---------------------------------------------------------------- helpers

    private static File file(Context context) {
        return new File(context.getApplicationContext().getFilesDir(), FILE_NAME);
    }

    private static String timestamp() {
        return new SimpleDateFormat("yyyy-MM-dd HH:mm:ss Z", Locale.US).format(new Date());
    }

    private static String deviceLine(Context context) {
        String app = "?";
        try {
            PackageInfo pi = context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
            @SuppressWarnings("deprecation") long code = Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode;
            app = pi.versionName + " (" + code + ")";
        } catch (Throwable ignored) {
            // keep "?"
        }
        return "App " + app + " · Android " + Build.VERSION.RELEASE + " (API " + Build.VERSION.SDK_INT + ") · "
                + Build.MANUFACTURER + " " + Build.MODEL;
    }

    private static String webViewVersion(Context context) {
        try {
            PackageInfo pi = androidx.webkit.WebViewCompat.getCurrentWebViewPackage(context);
            if (pi != null) return pi.packageName + " " + pi.versionName;
        } catch (Throwable ignored) {
            // fall through
        }
        return "unknown";
    }

    private static String stackTrace(Throwable error) {
        StringWriter sw = new StringWriter();
        PrintWriter pw = new PrintWriter(sw);
        error.printStackTrace(pw);
        pw.flush();
        String s = sw.toString();
        return s.length() > MAX_TRACE_CHARS ? s.substring(0, MAX_TRACE_CHARS) + "\n\t... (truncated)" : s;
    }

    private static String readFile(File f) {
        if (!f.isFile()) return "";
        try (InputStream in = new FileInputStream(f)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            int total = 0;
            while ((n = in.read(buf)) > 0 && total < MAX_CHARS * 4) {
                out.write(buf, 0, n);
                total += n;
            }
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            Log.w(MainActivity.TAG, "crash log read failed", e);
            return "";
        }
    }

    private static void writeFile(File f, String text) {
        File tmp = new File(f.getPath() + ".tmp");
        try (FileOutputStream out = new FileOutputStream(tmp)) {
            out.write(text.getBytes(StandardCharsets.UTF_8));
            out.getFD().sync();
        } catch (IOException e) {
            Log.w(MainActivity.TAG, "crash log write failed", e);
            return;
        }
        if (!tmp.renameTo(f)) {
            Log.w(MainActivity.TAG, "crash log rename failed");
            //noinspection ResultOfMethodCallIgnored
            tmp.delete();
        }
    }
}
