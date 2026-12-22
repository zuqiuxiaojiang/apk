package com.report.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.appcompat.app.AppCompatActivity;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

public class MainActivity extends AppCompatActivity {
    private WebView webView;
    private static final int FILE_READ = 1001;
    private static final int FILE_WRITE = 1002;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        webView = new WebView(this);
        setContentView(webView);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);

        webView.addJavascriptInterface(new AndroidBridge(), "AndroidBridge");
        webView.loadUrl("file:///android_asset/index.html");
    }

    private File dataFile() {
        return new File(getFilesDir(), "report_data.json");
    }

    public class AndroidBridge {
        @JavascriptInterface
        public String loadData() {
            try {
                File f = dataFile();
                if (!f.exists()) return "";
                FileInputStream in = new FileInputStream(f);
                byte[] buf = new byte[(int) f.length()];
                in.read(buf);
                in.close();
                return new String(buf, "UTF-8");
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public void saveData(final String json) {
            try {
                FileOutputStream out = new FileOutputStream(dataFile());
                out.write(json.getBytes("UTF-8"));
                out.close();
            } catch (Exception e) {
                e.printStackTrace();
            }
        }

        @JavascriptInterface
        public void exportData() {
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("application/json");
            intent.putExtra(Intent.EXTRA_TITLE, "report_backup.json");
            try { startActivityForResult(intent, FILE_WRITE); }
            catch (Exception e) { runOnUiThread(() -> webView.evaluateJavascript(
                    "alert('未找到可保存文件的应用')", null)); }
        }

        @JavascriptInterface
        public void importData() {
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("*/*");
            try { startActivityForResult(intent, FILE_READ); }
            catch (Exception e) { runOnUiThread(() -> webView.evaluateJavascript(
                    "alert('未找到可打开文件的应用')", null)); }
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (resultCode != RESULT_OK || data == null) return;
        Uri uri = data.getData();
        if (uri == null) return;

        try {
            if (requestCode == FILE_WRITE) {
                // 把手机本地已存的数据文件内容写到用户选择的文件里
                File src = dataFile();
                if (!src.exists()) return;
                FileInputStream in = new FileInputStream(src);
                byte[] buf = new byte[(int) src.length()];
                in.read(buf);
                in.close();
                OutputStream out = getContentResolver().openOutputStream(uri);
                out.write(buf);
                out.close();
                webView.evaluateJavascript(
                        "window.toast && window.toast('已导出到所选文件')", null);
            } else if (requestCode == FILE_READ) {
                InputStream in = getContentResolver().openInputStream(uri);
                java.io.ByteArrayOutputStream bos = new java.io.ByteArrayOutputStream();
                byte[] tmp = new byte[4096];
                int n;
                while ((n = in.read(tmp)) != -1) bos.write(tmp, 0, n);
                in.close();
                final String json = new String(bos.toByteArray(), "UTF-8");
                runOnUiThread(() -> webView.evaluateJavascript(
                        "window.onImported && window.onImported(" + json + ")", null));
            }
        } catch (Exception e) {
            e.printStackTrace();
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) webView.goBack();
        else super.onBackPressed();
    }
}
