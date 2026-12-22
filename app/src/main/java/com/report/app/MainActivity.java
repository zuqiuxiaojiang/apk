package com.report.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.appcompat.app.AppCompatActivity;
import org.json.JSONObject;

import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.ByteArrayOutputStream;

public class MainActivity extends AppCompatActivity {
    private WebView webView;
    private static final int FILE_READ = 1001;
    private static final int FILE_WRITE = 1002;
    private String pendingExportData = null;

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

    public class AndroidBridge {
        @JavascriptInterface
        public String loadData() {
            try {
                java.io.File f = new java.io.File(getFilesDir(), "report_data.json");
                if (!f.exists()) return "";
                FileInputStream in = new FileInputStream(f);
                ByteArrayOutputStream bo = new ByteArrayOutputStream();
                byte[] buf = new byte[4096]; int n;
                while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
                in.close();
                return bo.toString("UTF-8");
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public void saveData(String json) {
            try {
                FileOutputStream out = new FileOutputStream(new java.io.File(getFilesDir(), "report_data.json"));
                out.write(json.getBytes("UTF-8"));
                out.close();
            } catch (Exception e) {
                e.printStackTrace();
            }
        }

        // 导出：网页把要写出的文本与文件名传过来，存到用户选择的位置
        @JavascriptInterface
        public void exportData(String text, String name) {
            pendingExportData = text;
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("*/*");
            intent.putExtra(Intent.EXTRA_TITLE, (name == null || name.isEmpty()) ? "report_backup.json" : name);
            startActivityForResult(intent, FILE_WRITE);
        }

        // 导入：选文件，读原文交给网页解析（兼容 json 与 data.js）
        @JavascriptInterface
        public void importData() {
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("*/*");
            startActivityForResult(intent, FILE_READ);
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (resultCode != RESULT_OK || data == null) { pendingExportData = null; return; }
        Uri uri = data.getData();
        if (uri == null) { pendingExportData = null; return; }
        try {
            if (requestCode == FILE_WRITE) {
                if (pendingExportData != null) {
                    OutputStream os = getContentResolver().openOutputStream(uri);
                    os.write(pendingExportData.getBytes("UTF-8"));
                    os.close();
                }
                pendingExportData = null;
            } else if (requestCode == FILE_READ) {
                InputStream in = getContentResolver().openInputStream(uri);
                ByteArrayOutputStream bo = new ByteArrayOutputStream();
                byte[] buf = new byte[4096]; int n;
                while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
                in.close();
                String text = bo.toString("UTF-8");
                final String js = "window.onImportedText && window.onImportedText(" + new JSONObject().put("d", text).optString("d", "null") + ")";
                webView.post(() -> webView.evaluateJavascript(js, null));
            }
        } catch (Exception e) {
            e.printStackTrace();
        }
    }

    @Override
    public void onBackPressed() {
        if (webView.canGoBack()) webView.goBack();
        else super.onBackPressed();
    }
}
