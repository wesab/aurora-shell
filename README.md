# Aurora Shell — Codex 桌面版壁纸注入器

给 Codex 桌面版换上半透明玻璃界面 + 自定义动态壁纸（支持互动：点击涟漪、鼠标带动粒子和 Shader 光晕）。
Windows 10 / 11 x64。**非官方个人玩法，不修改原版 Codex 文件。**

除了壁纸注入，还内置：Codex 窗口内**快捷 Dock**（`Alt+Shift+A`）、**主题库**与 `.aurora-theme` 导入导出、**从壁纸自动取色**、**输入时自动加深遮暗（阅读增强）**、**专注模式**（`Alt+Shift+F`）、**登录后后台自动注入**。

## 使用前准备

- 电脑上已安装 **Microsoft Store 的 Codex 桌面版**（`OpenAI.Codex`），并且登录过（没有它用不了）
- 系统是 Windows 10 / 11 x64
- 推荐有 Microsoft Edge（没有会用默认浏览器打开控制台）

## 安装

1. 解压本文件夹到任意位置
2. 双击 **`install.cmd`** → 程序会被复制到 `%LOCALAPPDATA%\Programs\AuroraShell`，桌面出现 **Aurora Shell** 快捷方式
3. 完成（解压出来的原始文件夹可以删掉了）

## 使用

1. 双击桌面 **Aurora Shell** → 打开壁纸控制台（无地址栏窗口，整个左侧都是实时壁纸预览）
2. 右侧选择：
   - **本地素材**：上传自己的图片 / GIF / 视频（≤ 500 MB，视频建议几十 MB 以内）
   - **我的主题**：给当前主题起名保存，一键应用 / 删除；导出 `.aurora-theme` 或导入别人的主题文件（导入后立即应用）
   - **壁纸库**：12 款预设（极光 / 星云 / 熔岩流 三种 Shader，5 种渐变，星野 / 光斑 / 神经网络粒子，雨窗）
   - **配色**：8 套配色，图库和强调色一起变；勾选「从壁纸自动取色」后上传图片/视频会自动提取 3 个主色 + 强调色，也可点「重新取色」
   - **画质与可读性**：面板模糊、背景遮暗、面板不透明度、动画速度；「输入时自动加深遮暗」在光标进入输入框编辑时临时提高遮暗保证文字清晰；「在 Codex 窗口内显示快捷 Dock」
   - **启动**：勾选「登录 Windows 时自动启动并在后台注入 Codex」会在 Startup 文件夹创建后台启动项，登录后无窗口启动服务并自动把 Codex 拉进注入模式（如果原版 Codex 已在运行则不会强关）
3. 点右上角 **「启动 Codex（注入模式）」**
   - 首次会把 Codex 运行时复制到 `%LOCALAPPDATA%\AuroraShell\runtime`（约 1.8 GB，15–40 秒）
   - 之后启动的 Codex 窗口就是透明玻璃 + 壁纸效果，登录和会话沿用它自己的配置
   - 如果原版 Codex 正在运行，控制台会提示，点 **「关闭正在运行的 Codex 并注入」**
4. 控制台里的改动（壁纸、滑杆、上传）会**实时同步**到 Codex 窗口
5. 在 Codex 窗口里点击任意位置有涟漪；移动鼠标时粒子会散开或连线、Shader 会有跟手光晕
6. 在 Codex 窗口里按 **`Alt+Shift+A`** 呼出 / 收起快捷 Dock（右下角也有一个小 ✦ 按钮）：可快速切 12 款壁纸、8 套配色、调 4 个滑杆、开关自动遮暗，改动会同步回控制台和其他窗口
7. 按 **`Alt+Shift+F`** 切换**专注模式**：壁纸降低饱和度并变暗、遮罩加深，适合长文阅读或写代码

## 关闭 / 卸载

- **关闭注入版 Codex**：控制台右上角 **「关闭注入版」**
- **刷新注入**：Codex 升级或界面失效时点 **「刷新注入」**（会重新注入并刷新 Codex 页面）
- **完全卸载**：双击 `uninstall.cmd`（删除桌面快捷方式、程序、运行时、主题和上传文件），或直接删掉：
  - `%LOCALAPPDATA%\Programs\AuroraShell`
  - `%LOCALAPPDATA%\AuroraShell`
  - 桌面快捷方式 `Aurora Shell.lnk`

## 常见问题

- **提示"未找到已安装的 Codex 桌面版"**：去 Microsoft Store 安装并登录 Codex 桌面版。
- **提示"检测到 Codex 正在运行"**：用控制台里的「关闭正在运行的 Codex 并注入」，或手动退出原版 Codex 再点启动。
- **启动很慢**：首次要复制 1.8 GB 运行时；之后启动基本是秒开。
- **Codex 更新后效果失效**：重新点一次「启动 Codex（注入模式）」，会自动重新复制新版运行时。
- **提示文件太大**：上传上限 500 MB；很大视频虽然能放但会吃内存和显存，可能卡顿。
- **点了启动没反应/端口被占**：控制台端口 17890、调试端口 9334，可用环境变量 `AURORA_PORT`、`AURORA_CDP_PORT` 修改后重试（需同时改 `AuroraShell.vbs` 里的地址）。
- **`Alt+Shift+A` 呼不出 Dock**：确认「在 Codex 窗口内显示快捷 Dock」已勾选，然后点控制台的「刷新注入」；也可以直接点 Codex 窗口右下角的小 ✦ 按钮。
- **主题库/开机自启数据在哪**：保存的主题在 `%LOCALAPPDATA%\AuroraShell\library.json`；开机自启在 `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\AuroraShellAuto.vbs`，在控制台取消勾选或运行卸载脚本都会删除它。
- **Claude 桌面版**：暂不支持（它自身禁止调试端口，且同属商店打包应用）。

## 说明与声明

- 本工具通过官方 Codex 的本地调试端口注入样式和壁纸层，**不打包、不分发任何 OpenAI 程序**；复制的是使用者自己电脑上已安装的 Codex。
- 属于非官方修改，Codex 升级后界面相关部分可能需要更新，仅供个人折腾使用。
- 控制服务只监听本机 `127.0.0.1:17890`，无对外网络暴露。
- 系统数据位置：
  - 控制台/服务/便携 Node：`%LOCALAPPDATA%\Programs\AuroraShell`
  - 运行时副本、主题、上传素材：`%LOCALAPPDATA%\AuroraShell\`
  - 本工具的 Edge 窗口数据：`%LOCALAPPDATA%\AuroraShell\edge-profile`
