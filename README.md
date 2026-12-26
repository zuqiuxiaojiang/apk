# 生产消耗报表

一款离线优先的安卓生产消耗记录工具。WebView 套壳 + 纯前端页面，数据全部存在手机本地，不联网、不注册、不上传。

- **应用名**：生产消耗报表
- **包名**：`com.angelwing.report`（保持不变，可覆盖安装旧版）
- **版本**：versionCode 1 / versionName 1.0
- **系统要求**：Android 5.0+（minSdk 21，targetSdk 34）
- **权限**：仅 `INTERNET`（WebView 本地加载必需）与 `WRITE_EXTERNAL_STORAGE`（导出文件用），无定位、通讯录、麦克风等敏感权限

---

## 一、能做什么

| 能力 | 说明 |
|---|---|
| 记录生产消耗 | 录入、编辑、删除日常生产消耗明细 |
| 本地保存 | 数据存 WebView localStorage，关掉 App 不丢 |
| 导入 | 从 `data.js` / JSON 文件导入，或长按文本框粘贴内容 |
| 导出 | 导出 `data.js`（兼容格式）与 `{ }` JSON，走系统分享 |
| 统计查看 | 首页按条件汇总，支持搜索、筛选 |
| 备份迁移 | 一键复制 data.js 到剪贴板，换机粘贴即可 |

离线单文件运行，无需服务器，断网照常用。

---

## 二、页面结构

```
assets/
├── index.html      首页：记录列表 + 统计汇总 + 搜索筛选
├── editor.html     数据管理：新增/编辑、导入、导出、清空
├── data.js         内置初始数据（默认 25 条示例）
├── config.js       标题、字段等配置项
├── bridge.js       网页 ↔ 安卓原生 的通信桥
└── styles.css      纯白天主题样式（无暗黑切换）
```

启动进入 `index.html`，右上角进 `editor.html` 做数据管理。

---

## 三、首页功能（index.html）

- **记录列表**：展示全部消耗记录，空列表时提示"点右上角 ＋ 新增"
- **统计汇总**：按条件合计数量/金额等
- **搜索**：按关键字过滤
- **筛选**：按条件缩小范围
- **新增入口**：右上角「＋ 新增」跳编辑器

---

## 四、数据管理功能（editor.html）

### 记录编辑
- **＋ 新增记录**：新建一条
- **保存 / 💾 保存到本机**：写入 localStorage
- 每条可编辑、删除

### 导入（📥 导入）
- **选择文件**：调系统文件选择器，读 `data.js` 或 JSON
- **长按文本框粘贴**：粘贴文本后点「确认导入」（粘贴按钮已取消，改长按）
- **导入模式**
  - 覆盖（清空后导入）
  - 合并（merge，保留原有再追加）
- **确认导入**：真正执行导入；空内容会提示"请先选择文件，或长按输入框粘贴内容"
- 导入成功：提示条数（新增/更新/跳过），清空文本框、刷新列表，1.2 秒后自动关弹窗

### 导出（📤 导出）
- **📄 导出 data.js（兼容格式）**：导出为 `data.js`
- **{ } 导出 JSON**：导出标准 JSON
- **📋 复制 data.js 到剪贴板**：一键复制，便于粘贴备份或迁移

> 导出在 APK 内走**原生保存 + 系统分享**：先写到 `Android/data/com.angelwing.report/files/exports/`，再弹系统分享（微信/网盘/邮件）。在浏览器打开时回退为普通下载。

### 其他
- **↺ 复位**：恢复初始状态
- **🗑 清空全部**：清空本机所有记录（建议先导出备份）

---

## 五、网页 ↔ 原生 桥（bridge.js + MainActivity.java）

网页不直接碰文件系统，通过 `bridge.js` 调安卓原生：

| 桥方法 | 作用 |
|---|---|
| `saveFile` | 保存文件到 exports 目录 |
| `shareFile` | 调系统分享面板 |
| 复制相关 | 优先用原生剪贴板写入，比浏览器接口稳 |
| 文件选择 | 调系统文件选择器读取导入内容 |

MainActivity 里 `addJavascriptInterface` 把原生能力注入 WebView。

---

## 六、构建说明

CI 用 `.github/workflows/build.yml`（**280 行全中文注释版**）。

### 发行版开关
顶部 `env` 改一行即可：
```yaml
PUBLISH_RELEASE: 'true'    # true=构建产物+发行版都要；false=只要构建产物
TAG_PREFIX: 'v'            # 标签前缀 → v1 v2 v3…
FALLBACK_TAG: 'latest'     # 读不到版本号时的兜底名
```
也可在 Actions 页「Run workflow」用 publish 下拉临时覆盖一次（只影响本次）。

### 标签递增
不手填 tag 时自动取现有 Release 最大数字 +1（v1→v2→v3），自动发的标 Pre-release。

###  SDK
优先复用 runner 自带 SDK（已含 android-34/35），缺失才联网补装，并做 android-34 校验，避免编译期才报错。

### 产物
- Debug / Release 两个 APK 都上传为 Artifacts（**不受开关影响**）
- Release 用仓库 keystore 签名；未配置 Secret 时产出未签名包

产物名：`生产消耗报表-debug` / `生产消耗报表-release`

---

## 七、使用注意

1. **改应用名**只需改 `app/src/main/res/values/strings.xml` 的 `app_name`，重新编译才生效；**别动** `applicationId`（改了等于新 App，不能覆盖安装、旧数据读不到）。
2. **换机/重装**前先用「📋 复制 data.js」或「导出」备份，localStorage 随卸载清空。
3. Debug 与 Release **签名不同**，不能互相覆盖；从 Debug 换 Release 需先卸载。
4. 页面标题（浏览器标签）在 `index.html` / `editor.html` 的 `<title>`，与应用名相互独立。
5. 导出目录：`Android/data/com.angelwing.report/files/exports/`。

---

## 八、目录速览

```
生产消耗报表/
├── .github/workflows/build.yml   CI 流水线（注释版，开关在顶部 env）
├── build.yml                     同上副本，便于直接查看
├── app/
│   ├── build.gradle              applicationId / version / compileSdk
│   └── src/main/
│       ├── AndroidManifest.xml
│       ├── java/.../MainActivity.java   原生桥：保存/分享/剪贴板/文件选择
│       ├── res/values/strings.xml       app_name = 生产消耗报表
│       └── assets/                       前端页面与脚本
├── gradle/  gradlew  gradlew.bat  可编译
├── settings.gradle
├── build.gradle
└── README.md                      本文件
```
