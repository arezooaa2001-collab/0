package ir.sanatshahr.game;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/**
 * The page's way to talk to the app: window.AndroidApp.exit() closes it (second back press), and
 * window.AndroidApp.savePhoto(dataUrl, name) puts a photo-mode picture in the gallery.
 */
public class AppBridge implements Runnable {
    private final MainActivity activity;

    AppBridge(MainActivity activity) { this.activity = activity; }

    @JavascriptInterface
    public void exit() { activity.runOnUiThread(this); }

    @Override
    public void run() { activity.finish(); }

    /** Saves a JPEG data URL. Returns "gallery" (Pictures/Sanatshahr), "file" (the app's own pictures folder) or "fail". */
    @JavascriptInterface
    public String savePhoto(String dataUrl, String name) {
        try {
            if (dataUrl == null) return "fail";
            int comma = dataUrl.indexOf(',');
            byte[] bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT);
            if (bytes.length == 0) return "fail";
            if (name == null || !name.matches("[A-Za-z0-9._-]{1,80}")) name = "sanatshahr-" + System.currentTimeMillis() + ".jpg";
            if (Build.VERSION.SDK_INT >= 29) {
                ContentResolver r = activity.getContentResolver();
                ContentValues v = new ContentValues();
                v.put(MediaStore.Images.Media.DISPLAY_NAME, name);
                v.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
                v.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Sanatshahr");
                v.put(MediaStore.Images.Media.IS_PENDING, 1);
                Uri uri = r.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
                if (uri == null) return "fail";
                OutputStream o = r.openOutputStream(uri);
                if (o == null) return "fail";
                try { o.write(bytes); } finally { o.close(); }
                v.clear();
                v.put(MediaStore.Images.Media.IS_PENDING, 0);
                r.update(uri, v, null, null);
                return "gallery";
            }
            File dir = activity.getExternalFilesDir(Environment.DIRECTORY_PICTURES);
            if (dir == null) dir = activity.getFilesDir();
            if (!dir.exists() && !dir.mkdirs()) return "fail";
            File f = new File(dir, name);
            FileOutputStream o = new FileOutputStream(f);
            try { o.write(bytes); } finally { o.close(); }
            MediaScannerConnection.scanFile(activity, new String[] { f.getAbsolutePath() }, new String[] { "image/jpeg" }, null);
            return "file";
        } catch (Throwable t) {
            return "fail";
        }
    }
}
