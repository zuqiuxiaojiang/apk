# 天使之翼报表 · 安卓 WebView 壳

## 目录
- `app/src/main/assets/` 前端页面（editor.html / index.html / bridge.js / data.js）
- `app/src/main/java/` 安卓壳（MainActivity 提供 JS 桥接）
- `.github/workflows/build.yml` 自动编译 + 发布

## 本地编译
```
./gradlew :app:assembleDebug
```

## 编辑页数据显示说明
editor.html 通过 `<script src="data.js"></script>` 获取 `PRODUCTION_DATA`，
这是本工程唯一依赖的出厂数据来源，**不要改成依赖外部新文件**
（MT 管理器往旧 APK 里塞新增文件不会登记进文件表，运行期读不到）。
