package ir.sanatshahr.game;

import android.webkit.JavascriptInterface;

/** The page's way to talk to the app: window.AndroidApp.exit() closes it (second back press). */
public class AppBridge implements Runnable {
    private final MainActivity activity;

    AppBridge(MainActivity activity) { this.activity = activity; }

    @JavascriptInterface
    public void exit() { activity.runOnUiThread(this); }

    @Override
    public void run() { activity.finish(); }
}
