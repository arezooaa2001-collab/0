package ir.sanatshahr.game;

import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** Keeps every page load inside the WebView and recovers from a crashed renderer. */
public class GameClient extends WebViewClient {
    private final MainActivity activity;

    GameClient(MainActivity activity) { this.activity = activity; }

    @Override
    public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
        activity.rendererGone();
        return true;
    }
}
