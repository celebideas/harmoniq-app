package com.lisphere.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONObject;

public class MainActivity extends Activity {

    // Active production URL (switch to "https://lisphere.app/" once custom domain DNS is live)
    private static final String APP_URL = "https://harmoniq-app-fawn.vercel.app/";
    private static final String OBSIDIAN_BG = "#121210";
    private static final int LOCATION_PERMISSION_CODE = 1001;

    private WebView webView;
    private String pendingGeoOrigin;
    private GeolocationPermissions.Callback pendingGeoCallback;

    private final class LisphereBridge {
        @JavascriptInterface
        public void controlPlayback(String action, double timeSec) {
            LisphereMediaListenerService.dispatchControl(action, timeSec);
        }

        @JavascriptInterface
        public void setExternalMuted(boolean muted) {
            // Optional hook reserved for future OS audio-focus ducking
        }

        @JavascriptInterface
        public boolean hasMediaAccess() {
            String enabled = Settings.Secure.getString(
                getContentResolver(),
                "enabled_notification_listeners"
            );
            return enabled != null && enabled.contains(getPackageName());
        }

        @JavascriptInterface
        public void openMediaAccessSettings() {
            runOnUiThread(() -> {
                try {
                    Intent intent = new Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS");
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(intent);
                } catch (Throwable ignored) {
                }
            });
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        int obsidianColor = Color.parseColor(OBSIDIAN_BG);
        window.getDecorView().setBackgroundColor(obsidianColor);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            window.setStatusBarColor(obsidianColor);
            window.setNavigationBarColor(obsidianColor);
        }

        webView = new WebView(this);
        webView.setBackgroundColor(obsidianColor);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setGeolocationEnabled(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);

        // Strip `; wv` marker so Google OAuth flows remain compatible inside the wrapper
        String defaultUa = settings.getUserAgentString();
        if (defaultUa != null) {
            settings.setUserAgentString(defaultUa.replace("; wv", "") + " LisphereAndroid/2.3.0");
        }

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            cookieManager.setAcceptThirdPartyCookies(webView, true);
        }

        webView.addJavascriptInterface(new LisphereBridge(), "LisphereAndroid");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return false;
                String host = uri.getHost() != null ? uri.getHost().toLowerCase() : "";
                if (
                    host.endsWith("lisphere.app") ||
                    host.endsWith("harmoniq-app-fawn.vercel.app") ||
                    host.contains("vercel.app") ||
                    host.contains("accounts.google.com") ||
                    host.contains("firebaseapp.com") ||
                    host.contains("googleapis.com") ||
                    host.contains("youtube.com")
                ) {
                    return false;
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    return true;
                } catch (Throwable ignored) {
                    return false;
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    showOfflineScreen();
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onGeolocationPermissionsShowPrompt(
                String origin,
                GeolocationPermissions.Callback callback
            ) {
                if (
                    Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
                    checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED
                ) {
                    pendingGeoOrigin = origin;
                    pendingGeoCallback = callback;
                    requestPermissions(
                        new String[]{
                            Manifest.permission.ACCESS_COARSE_LOCATION,
                            Manifest.permission.ACCESS_FINE_LOCATION,
                        },
                        LOCATION_PERMISSION_CODE
                    );
                } else {
                    callback.invoke(origin, true, false);
                }
            }
        });

        setContentView(webView);
        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(APP_URL);
        }

        LisphereMediaListenerService.setListener(
            (title, artist, album, durationSec, positionSec, isPlaying) -> {
                try {
                    JSONObject payload = new JSONObject();
                    payload.put("source", "android_bridge");
                    payload.put("title", title);
                    payload.put("artist", artist);
                    payload.put("album", album);
                    payload.put("durationSec", durationSec);
                    payload.put("currentSecond", positionSec);
                    payload.put("isPlaying", isPlaying);
                    payload.put("updatedAt", System.currentTimeMillis());
                    String js =
                        "window.LisphereNative && window.LisphereNative.onPlaybackUpdate && " +
                        "window.LisphereNative.onPlaybackUpdate(" + payload.toString() + ");";
                    runOnUiThread(() -> {
                        if (webView != null) {
                            webView.evaluateJavascript(js, null);
                        }
                    });
                } catch (Throwable ignored) {
                }
            }
        );

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            OnBackInvokedDispatcher dispatcher = getOnBackInvokedDispatcher();
            OnBackInvokedCallback callback = () -> {
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                } else {
                    finish();
                }
            };
            dispatcher.registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                callback
            );
        }
    }

    private void showOfflineScreen() {
        String html =
            "<!doctype html><html lang='tr'><head><meta charset='utf-8'/>" +
            "<meta name='viewport' content='width=device-width,initial-scale=1'/>" +
            "<style>" +
            "body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;" +
            "background:radial-gradient(ellipse 70% 50% at 50% 18%,rgba(216,238,120,0.14),transparent 70%),#121210;" +
            "color:#F6F5F1;font-family:system-ui,-apple-system,sans-serif;padding:24px;text-align:center}" +
            ".card{max-width:340px;background:rgba(30,29,26,0.92);border:1px solid rgba(216,238,120,0.18);" +
            "border-radius:28px;padding:28px;box-shadow:0 24px 60px rgba(0,0,0,0.65)}" +
            ".brand{font-size:12px;letter-spacing:0.14em;text-transform:uppercase;color:#D8EE78;margin-bottom:10px;font-weight:700}" +
            "h1{font-size:20px;margin:0 0 8px;font-weight:700}p{font-size:14px;color:rgba(246,245,241,0.65);margin:0 0 22px;line-height:1.5}" +
            "a{display:inline-block;background:#D8EE78;color:#161B06;text-decoration:none;font-weight:700;" +
            "font-size:14px;padding:12px 24px;border-radius:999px}" +
            "</style></head><body><div class='card'><div class='brand'>Lisphere</div>" +
            "<h1>Bağlantı Kurulamadı</h1>" +
            "<p>Lisphere şu an çevrimdışı görünüyor. İnternet bağlantını kontrol edip tekrar dene.</p>" +
            "<a href='" + APP_URL + "'>Tekrar Dene</a></div></body></html>";
        webView.loadDataWithBaseURL(APP_URL, html, "text/html", "UTF-8", null);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        if (requestCode == LOCATION_PERMISSION_CODE && pendingGeoCallback != null) {
            boolean granted =
                grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            pendingGeoCallback.invoke(pendingGeoOrigin, granted, false);
            pendingGeoOrigin = null;
            pendingGeoCallback = null;
            return;
        }
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        LisphereMediaListenerService.setListener(null);
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
