package ru.xsenplay.dawn;

import android.app.Activity;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.IOException;

public final class MainActivity extends Activity {
    private static final String ORIGIN = "https://appassets.androidplatform.net/";
    private WebView game;

    private static String mime(String name) {
        if (name.endsWith(".html")) return "text/html";
        if (name.endsWith(".js")) return "text/javascript";
        if (name.endsWith(".css")) return "text/css";
        if (name.endsWith(".woff2")) return "font/woff2";
        if (name.endsWith(".svg")) return "image/svg+xml";
        if (name.endsWith(".webp")) return "image/webp";
        if (name.endsWith(".mp3")) return "audio/mpeg";
        return "text/plain";
    }

    private WebResourceResponse resource(Uri uri) {
        String name = uri.getPath();
        if (name != null && name.startsWith("/") && (ORIGIN + name.substring(1)).equals(uri.toString())
                && name.matches("/(index\\.html|licenses\\.txt|assets/([a-z]+/)?[a-z0-9-]+\\.[a-z0-9]+)")) {
            try {
                return new WebResourceResponse(mime(name), null, getAssets().open(name.substring(1)));
            } catch (IOException ignored) {}
        }
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not found", null,
                new ByteArrayInputStream(new byte[0]));
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        game = new WebView(this);
        game.setBackgroundColor(0xff10171a);
        WebSettings settings = game.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        game.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return resource(request.getUrl());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return true;
            }
        });
        // Resize the WebView itself. Its own padding does not change the CSS viewport.
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xff10171a);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets edges = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(edges.left, edges.top, edges.right, edges.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        root.addView(game);
        setContentView(root);
        root.requestApplyInsets();
        game.loadUrl(ORIGIN + "index.html");
    }

    @Override public void onPause() {
        game.evaluateJavascript("window.dispatchEvent(new Event('blur'))", null);
        game.onPause();
        super.onPause();
    }

    @Override public void onResume() {
        super.onResume();
        game.onResume();
    }

    @Override public void onBackPressed() {
        game.evaluateJavascript("(() => { if (!document.querySelector('#home')?.hidden) return true; "
                + "document.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape', code:'Escape', bubbles:true}));"
                + "return false; })()", exit -> { if ("true".equals(exit)) finish(); });
    }

    @Override public void onDestroy() {
        game.destroy();
        super.onDestroy();
    }
}
