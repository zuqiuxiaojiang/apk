# WebView 相关：保留被 JS 调用的接口（本工程未用 addJavascriptInterface，但留着保险）
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# 保留 WebView
-keep class android.webkit.** { *; }
-keep class androidx.webkit.** { *; }
