package com.angelwing.report;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.util.Log;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.appcompat.app.AppCompatActivity;
import androidx.core.app.ActivityCompat;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.nio.charset.Charset;
import java.nio.charset.CharsetDecoder;

/**
 * 主界面：WebView 壳。
 *
 * 相比纯查看版，这里额外提供三条原生通道（网页侧可优雅降级，不依赖也必须能跑）：
 *   1. NativeBridge  —— @JavascriptInterface，供网页调用原生toast/导出/读文件
 *   2. WebChromeClient.onShowFileChooser —— 让 <input type="file"> 能调起系统文件选择器
 *   3. 导出：网页生成 data.js 文本 → 经 JS 接口写入 Downloads / 或走系统分享
 */
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.util.Log;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.appcompat.app.AppCompatActivity;
import androidx.core.app.ActivityCompat;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.nio.charset.Charset;
import java.nio.charset.CharsetDecoder;

/**
 * 主界面：WebView 壳。
 *
 * 相比纯查看版，这里额外提供三条原生通道（网页侧可优雅降级，不依赖也必须能跑）：
 *   1. NativeBridge  —— @JavascriptInterface，供网页调用原生toast/导出/读文件
 *   2. WebChromeClient.onShowFileChooser —— 让 <input type="file"> 能调起系统文件选择器
 *   3. 导出：网页生成 data.js 文本 → 经 JS 接口写入 Downloads / 或走系统分享
 */
public class MainActivity extends AppCompatActivity {

    private static final String TAG = "ReportWebView";
    private static final int REQ_FILE_PICK = 1001;
    private static final int REQ_PERM = 1002;

    private WebView webView;

    /** 文件选择回调（供 WebChromeClient 用） */
    private ValueCallback<Uri[]> filePathCallback;
    private volatile boolean pickerForImport = false;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        requestWindowFeature(Window.FEATURE_NO_TITLE);

        webView = new WebView(this);
        setContentView(webView);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setAllowFileAccessFromFileURLs(true);
        s.setAllowUniversalAccessFromFileURLs(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setSupportZoom(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setSupportMultipleWindows(false);

        // JS ↔ 原生 桥：网页里用 window.NativeBridge.xxx()
        webView.addJavascriptInterface(new NativeBridge(), "NativeBridge");

        webView.setWebViewClient(new WebViewClient());

        // 文件选择（导入 data.js / json）
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view,
                                             ValueCallback<Uri[]> cb,
                                             FileChooserParams params) {
                return showFilePicker(cb);
            }
        });

        ensureStoragePermission();
        webView.loadUrl("file:///android_asset/index.html");
    }

    /** 运行期存储权限（导出到 Downloads 需要；Android 10+ 分区存储下不强制，但仍申请以便兼容） */
    private void ensureStoragePermission() {
        try {
            if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.P) {
                if (ActivityCompat.checkSelfPermission(this, Manifest.permission.WRITE_EXTERNAL_STORAGE)
                        != PackageManager.PERMISSION_GRANTED) {
                    ActivityCompat.requestPermissions(this,
                            new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, REQ_PERM);
                }
            }
        } catch (Exception ignored) {}
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        try {
        if (requestCode == REQ_FILE_PICK) {
            if (pickerForImport) {
                pickerForImport = false;
                String txt = (resultCode == Activity.RESULT_OK && data != null && data.getData() != null)
                        ? readText(data.getData()) : null;
                if (txt == null) txt = "";
                final String payload = txt;
                webView.evaluateJavascript(
                        "(function(){try{if(window.__onPicked)window.__onPicked(" + android.util.Base64.encodeToString(
                                payload.getBytes(java.nio.charset.StandardCharsets.UTF_8), android.util.Base64.NO_WRAP)
                        + ")}catch(e){}})()", null);
                return;
            }
            if (filePathCallback != null) {
                filePathCallback.onReceiveValue(null);
                filePathCallback = null;
            }
        } catch (Exception ignored) {}
    }

    /** 网页 <input type="file"> 触发的选文件 */
    @SuppressWarnings("unused")
    private boolean showFilePicker(ValueCallback<Uri[]> cb) {
        if (filePathCallback != null) filePathCallback.onReceiveValue(null);
        filePathCallback = cb;
        try {
            Intent i = new Intent(Intent.ACTION_GET_CONTENT);
            i.addCategory(Intent.CATEGORY_OPENABLE);
            i.setType("*/*");
            startActivityForResult(Intent.createChooser(i, "选择 data.js / JSON 文件"), REQ_FILE_PICK);
            return true;
        } catch (Exception e) {
            Log.e(TAG, "文件选择器调起失败", e);
            filePathCallback = null;
            return false;
        }
    }

    /** 供网页读取被选文件的文本内容（因为 WebView 的 FileReader 对 content:// 常读不到） */
    private String readUriToString(Uri uri) {
        if (uri == null) return null;
        StringBuilder sb = new StringBuilder();
        CharsetDecoder decoder = Charset.forName("UTF-8").newDecoder();
        try (InputStream is = getContentResolver().openInputStream(uri)) {
            if (is == null) return null;
            BufferedReader br = new BufferedReader(new InputStreamReader(is, decoder.charset()));
            String line;
            while ((line = br.readLine()) != null) { sb.append(line).append('\n'); }
            return sb.toString();
        } catch (Exception e) {
            Log.e(TAG, "读取文件失败", e);
            return null;
        }
    }

    private String getFileName(Uri uri) {
        if (uri == null) return "export.txt";
        String name = null;
        try (android.database.Cursor c = getContentResolver().query(uri, null, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                int idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) name = c.getString(idx);
            }
        } catch (Exception ignored) {}
        return name != null ? name : "import.txt";
    }

    /* ============================================================
     *  JS 可调用的原生能力
     * ============================================================ */
    public class NativeBridge {

        /** 轻提示 */
        @JavascriptInterface
        public void toast(final String msg) {
            runOnUiThread(() -> Toast.makeText(MainActivity.this, msg, Toast.LENGTH_SHORT).show());
        }

        /** 把文本保存为下载目录下的文件（Android 10+ 走 MediaStore，以下用 App 专属目录最稳） */
        @JavascriptInterface
        public boolean saveFile(final String filename, final String content) {
            try {
                java.io.File dir = new java.io.File(getExternalFilesDir(null), "exports");
                if (!dir.exists() && !dir.mkdirs()) return false;
                java.io.File f = new java.io.File(dir, filename);
                try (OutputStream os = new java.io.FileOutputStream(f)) {
                    os.write(content.getBytes(Charset.forName("UTF-8")));
                }
                final String path = f.getAbsolutePath();
                runOnUiThread(() -> Toast.makeText(MainActivity.this,
                        "已导出：" + path, Toast.LENGTH_LONG).show());
                return true;
            } catch (Exception e) {
                Log.e(TAG, "saveFile 失败", e);
                return false;
            }
        }

        /** 系统分享（可发到微信/网盘/邮件等） */
        @JavascriptInterface
        public void shareText(final String title, final String content) {
            runOnUiThread(() -> {
                try {
                    Intent i = new Intent(Intent.ACTION_SEND);
                    i.setType("text/plain");
                    i.putExtra(Intent.EXTRA_SUBJECT, title);
                    i.putExtra(Intent.EXTRA_TEXT, content);
                    startActivity(Intent.createChooser(i, "分享 " + title));
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "没有可用的分享应用", Toast.LENGTH_SHORT).show();
                }
            });
        }

        /** 把分享出去的内容写成文件再分享（更适合 data.js） */
        @JavascriptInterface
        public void shareFile(final String filename, final String content) {
            runOnUiThread(() -> {
                try {
                    java.io.File dir = new java.io.File(getCacheDir(), "share");
                    if (!dir.exists()) dir.mkdirs();
                    java.io.File f = new java.io.File(dir, filename);
                    try (OutputStream os = new java.io.FileOutputStream(f)) {
                        os.write(content.getBytes(Charset.forName("UTF-8")));
                    }
                    Uri uri = androidx.core.content.FileProvider.getUriForFile(
                            MainActivity.this,
                            getPackageName() + ".fileprovider",
                            f);
                    Intent i = new Intent(Intent.ACTION_SEND);
                    i.setType("text/plain");
                    i.putExtra(Intent.EXTRA_STREAM, uri);
                    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivity(Intent.createChooser(i, "导出 " + filename));
                } catch (Exception e) {
                    Log.e(TAG, "shareFile 失败", e);
                    Toast.makeText(MainActivity.this, "分享失败，可改用复制", Toast.LENGTH_SHORT).show();
                }
            });
        }

        /** 复制文本到剪贴板（WebView 里 clipboard API 常不可用） */
        @JavascriptInterface
        public boolean copyText(final String text) {
            try {
                android.content.ClipboardManager cm =
                        (android.content.ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                if (cm == null) return false;
                cm.setPrimaryClip(android.content.ClipData.newPlainText("data.js", text));
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "已复制到剪贴板", Toast.LENGTH_SHORT).show());
                return true;
            } catch (Exception e) { return false; }
        }

        /** 原生打开文件选择器，选中内容通过 JS window.__onPicked(text) 回传 */
        @JavascriptInterface
        public boolean pickFile() {
            return runOnUiThread(() -> {
                try {
                    Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType("*/*");
                    pickerForImport = true;
                    startActivityForResult(Intent.createChooser(i, "选择 data.js / json"), REQ_FILE_PICK);
                    return true;
                } catch (Exception e) { pickerForImport = false; return false; }
            });
        }

        @JavascriptInterface
        public boolean isPicking() { return pickerForImport; }

        /** 返回当前 App 版本/环境信息（排错用） */
        @JavascriptInterface
        public String getEnv() {
            return "Android " + Build.VERSION.RELEASE + " (SDK " + Build.VERSION.SDK_INT + ")";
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
        if (webView != null) {
            webView.removeAllViews();
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
