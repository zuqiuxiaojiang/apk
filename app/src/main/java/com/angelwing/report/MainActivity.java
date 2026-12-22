package com.angelwing.report;

import android.annotation.SuppressLint;
import android.os.Bundle;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.appcompat.app.AppCompatActivity;

/**
 * 主界面：一个纯 WebView 壳，加载 assets 下的 index.html。
 * 网页本身已经是自适应布局（含移动端 media query），
 * 这里只负责把 WebView 配好，让 JS / localStorage / 缩放都正常工作。
 */
public class MainActivity extends AppCompatActivity {

    private WebView webView;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // 无标题栏
        requestWindowFeature(Window.FEATURE_NO_TITLE);

        webView = new WebView(this);
        setContentView(webView);

        WebSettings settings = webView.getSettings();

        // 报表用了大量 JS（密码校验、统计、渲染），必须开 JS
        settings.setJavaScriptEnabled(true);

        // 允许访问 assets 内本地资源（config.js / data.js / styles.css）
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        // 允许 file:// 页面内的 XMLHttpRequest（本报表未用，但留着更稳）
        settings.setAllowFileAccessFromFileURLs(true);
        settings.setAllowUniversalAccessFromFileURLs(true);

        // DOM storage（localStorage），密码框/未来扩展可能用到
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);

        // 自适应屏幕
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setSupportZoom(true);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);

        // 让用户能选中/复制表格数据（可选）
        settings.setSupportMultipleWindows(false);

        // 所有链接都在本 WebView 内打开（含 navLinks 外链）
        webView.setWebViewClient(new WebViewClient());

        // 加载本地入口页面
        webView.loadUrl("file:///android_asset/index.html");
    }

    /**
     * 返回键：若网页可回退则回退，否则退出 Activity。
     */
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
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
