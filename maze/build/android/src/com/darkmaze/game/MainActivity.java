package com.darkmaze.game;

import android.app.Activity;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

/** Hosts the single-file game (assets/index.html) in a full-screen WebView. */
public class MainActivity extends Activity {
    private WebView web;
    private long lastBack;

    // Back button: close the paper / pause / resume / leave result screens; on the main menu it exits.
    private static final String BACK_JS =
        "(function(){var w=window.__game;if(!w)return 'exit';var s=w.G.state;" +
        "function $(i){return document.getElementById(i)}" +
        "function vis(i){var e=$(i);return e&&!e.classList.contains('hidden')}" +
        "if(vis('shop')){$('shopBack').click();return 'ok'}" +
        "if(vis('levels')){$('lvBack').click();return 'ok'}" +
        "if(vis('achView')){$('achBack').click();return 'ok'}" +
        "if(vis('wheelView')){$('wheelBack').click();return 'ok'}" +
        "if(vis('storyView')){$('storyBack').click();return 'ok'}" +
        "if(vis('lbView')){if(vis('lbBack'))$('lbBack').click();else $('lbMenu').click();return 'ok'}" +
        "if(vis('modesView')){$('mvBack').click();return 'ok'}" +
        "if(vis('mdone')){$('mdModes').click();return 'ok'}" +
        "if(vis('ammoOut')){if(vis('ammoNeedBack'))$('ammoNeedBack').click();else if(vis('ammoGoOn'))$('ammoGoOn').click();return 'ok'}" +
        "if(s==='beast'||vis('beastView')){$('beastBack').click();return 'ok'}" +
        "if(s==='read'){$('closePaperX').click();return 'ok'}" +
        "if(s==='cam'){$('camExit').click();return 'ok'}" +
        "if(s==='play'){$('pauseBtn').click();return 'ok'}" +
        "if(s==='pause'){$('resumeBtn').click();return 'ok'}" +
        "if(s==='done'){$('doneMenu').click();return 'ok'}" +
        "if(s==='ko'){$('koMenu').click();return 'ok'}" +
        "if(s==='menu')return 'exit';return 'ok'})()";

    private static final String PAUSE_JS =
        "(function(){try{var w=window.__game;if(w&&w.G.state==='play')document.getElementById('pauseBtn').click();" +
        "if(typeof Sound!=='undefined'&&Sound.ctx)Sound.ctx.suspend()}catch(e){}})()";

    private static final String RESUME_JS =
        "(function(){try{if(typeof Sound!=='undefined'&&Sound.ctx)Sound.ctx.resume()}catch(e){}})()";

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON | WindowManager.LayoutParams.FLAG_FULLSCREEN);
        getWindow().getDecorView().setBackgroundColor(Color.BLACK);

        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        web.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        web.setHapticFeedbackEnabled(false);
        web.setLongClickable(false);
        web.setOnLongClickListener(new View.OnLongClickListener() {
            @Override public boolean onLongClick(View v) { return true; }
        });

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);

        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, String url) {
                return !url.startsWith("file:///android_asset/");
            }
        });
        web.setWebChromeClient(new WebChromeClient());

        setContentView(web);
        hideSystemUi();
        if (state != null) web.restoreState(state);
        if (web.getUrl() == null) web.loadUrl("file:///android_asset/index.html");
    }

    private void hideSystemUi() {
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
        if (hasFocus) hideSystemUi();
    }

    @Override
    public void onBackPressed() {
        if (web == null) { super.onBackPressed(); return; }
        web.evaluateJavascript(BACK_JS, new ValueCallback<String>() {
            @Override public void onReceiveValue(String r) {
                if (r != null && r.contains("exit")) {
                    long now = System.currentTimeMillis();
                    if (now - lastBack < 2000) { finish(); }
                    else { lastBack = now; Toast.makeText(MainActivity.this, "برای خروج دوباره بزنید", Toast.LENGTH_SHORT).show(); }
                }
            }
        });
    }

    @Override
    protected void onPause() {
        if (web != null) { web.evaluateJavascript(PAUSE_JS, null); web.onPause(); }
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) { web.onResume(); web.evaluateJavascript(RESUME_JS, null); }
        hideSystemUi();
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        if (web != null) web.saveState(out);
    }

    @Override
    protected void onDestroy() {
        if (web != null) { web.destroy(); web = null; }
        super.onDestroy();
    }
}
