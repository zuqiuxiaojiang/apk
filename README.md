# 天使之翼报表 · 安卓 WebView 工程

把生产消耗报表的 4 个网页文件（config.js / data.js / index.html / styles.css）
原样打包成一个安卓 App 壳，通过 WebView 加载，可编译成 APK 装到安卓手机。

## 目录结构

```
angelwing-app/
├── app/
│   ├── build.gradle                # 模块配置（compileSdk 34 / minSdk 21 / JDK 17）
│   ├── proguard-rules.pro
│   └── src/main/
│       ├── AndroidManifest.xml
│       ├── assets/                 # ★ 你的 4 个网页文件，改这里即可
│       │   ├── config.js
│       │   ├── data.js
│       │   ├── index.html
│       │   └── styles.css
│       ├── java/com/angelwing/report/MainActivity.java   # WebView 壳
│       └── res/                    # 图标 / 主题 / 字符串
├── gradle/wrapper/
│   ├── gradle-wrapper.jar
│   └── gradle-wrapper.properties
├── .github/workflows/build.yml     # ★ GitHub Actions 云端编译
├── build.gradle                    # 顶层
├── settings.gradle
├── gradle.properties
├── gradlew                         # 需用 gradle 生成（见下）
└── .gitignore
```

## 日常使用

改数据只动 `app/src/main/assets/` 里的 4 个文件，和网页版完全一致：
- 改消耗数据 → `data.js`
- 改标题/名单/水分标准/密码 → `config.js`
- 改样式 → `styles.css`
- 改逻辑 → `index.html`

改完重新编译 APK 即可，无需改任何 Java 代码。

## 编译方式一：GitHub Actions 云端编译（推荐，不用装 Android Studio）

1. 在 GitHub 新建仓库，把本工程整个上传（git push）。
2. 推送到 main/master 分支会自动触发编译；也可在仓库
   **Actions → Build Android APK → Run workflow** 手动触发。
3. 编译完成后，进入那次运行详情页，底部 **Artifacts** 里下载：
   - `app-debug-apk`（可直接安装）
   - `app-release-unsigned-apk`（未签名，需自行签名才能装）
4. 把 apk 传到手机，允许“安装未知来源应用”即可安装。

> 工作流已配好 JDK 17 + Android SDK + Gradle 缓存，开箱即用。

## 编译方式二：本地编译

需要本机装 **JDK 17** 和 **Android SDK**（或装 Android Studio）。

```bash
cd angelwing-app
# 若 gradlew 缺失，先生成 wrapper（需本机有 gradle）：
#   gradle wrapper --gradle-version 8.2
chmod +x gradlew
./gradlew :app:assembleDebug        # 产出 app/build/outputs/apk/debug/app-debug.apk
```

也可直接用 Android Studio 打开本目录，点 Run / Build APK。

## 关于 gradlew

本压缩包已带 `gradle/wrapper/gradle-wrapper.jar` 和 `gradle-wrapper.properties`。
若你本地执行提示缺 `gradlew` 脚本，用本机 gradle 生成一次即可：

```bash
gradle wrapper --gradle-version 8.2
```

GitHub Actions 走的是 `./gradlew`，仓库里已含 wrapper，云端直接可用。

## 说明

- App 是纯 WebView 壳，所有 UI/逻辑都在 assets 的网页里，和浏览器打开效果一致。
- 已开启 JS、localStorage、文件访问、缩放；返回键支持网页回退。
- 报表内 navLinks 外链会在 WebView 内打开（Manifest 已申明 INTERNET 权限）。
- 密码功能沿用 config.js 里的配置，和网页版完全一致。
