# FlowBreak v1.0 MVP 开发计划

本文档基于 `docs/flowbreak-prd.md` 拆解 v1.0 MVP 的工程开发任务。所有待办项使用 `- [ ]` 标记，完成后改为 `- [x]`。

## 执行约定

- [ ] 每次开发只勾选已经实现、验证并合入当前代码状态的任务。
- [ ] 优先完成闭环主流程：菜单栏开始专注 -> 预提醒 -> 全屏休息 -> 自动恢复。
- [ ] UI 视觉方案在代码实现前先用 Stitch 探索，最终实现以选定设计稿为准。
- [ ] v1.0 不包含输入确认解锁、多显示器深度优化、开机启动、云同步和账号系统。

## 1. 项目初始化

- [x] 初始化 Vue 3 + Vite + Tauri 2 项目结构。
- [x] 安装 `lottie-web`、Tauri notification/dialog/fs/store 插件。
- [x] 建立 `src` 前端目录、`src-tauri` 原生目录、`docs` 文档目录。
- [x] 配置 macOS 菜单栏应用模式，默认不展示 Dock 主窗口。
- [x] 补充本地开发、构建、运行命令说明。
- [x] 配置基础 TypeScript、Vue、Rust 代码风格检查命令。
- [x] 建立基础资源目录，用于存放 Lottie、音频和内置 fallback 背景。

## 2. 核心状态机与计时

- [x] 实现 `Idle / Focusing / Paused / PreLock / Locked / Unlocked` 状态机。
- [x] 使用时间戳计算剩余时间，避免 `setInterval` 漂移。
- [x] 支持开始、暂停、继续、提前休息、休息结束、应急解锁。
- [x] 将默认工作 60 分钟、休息 5 分钟、提前 3 分钟提醒写入默认配置。
- [x] 将休息模式配置为 `random / zen / memory`。
- [x] 在进入 `PreLock` 时保证通知只触发一次。
- [x] 在进入 `Locked` 时生成本轮休息模式和休息结束时间。
- [x] 在进入 `Unlocked` 后重置为下一轮待开始状态。
- [x] 为状态切换补充基础单元测试。

## 3. Tauri 原生能力

- [x] 实现菜单栏 Tray，并在 title 中展示当前状态和剩余时间。
- [x] 实现 Tray 菜单项：开始、暂停、继续、提前休息、偏好设置、退出。
- [x] 实现系统通知权限请求与 PreLock 通知发送。
- [x] 实现通知权限拒绝后的静默降级，不阻塞主流程。
- [x] 实现设置持久化，保存节律、模式、图库目录、声音开关。
- [x] 实现图库目录选择和图片文件扫描。
- [x] 限制图片扫描格式为 JPG、JPEG、PNG、WebP。
- [x] 封装 macOS AppKit presentation options，用于隐藏 Dock/Menu Bar 和抑制常见切换。
- [x] 在锁定结束、应急解锁、应用退出时恢复 presentation options。
- [x] 为 Rust command 和前端调用定义稳定的参数、返回值和错误结构。

## 4. 菜单栏与设置 UI

- [x] 实现菜单栏弹出面板：状态、剩余时间、开始/暂停/继续、提前休息、设置、退出。
- [x] 实现偏好设置窗口：工作时长、休息时长、提醒时间、休息模式、图库目录、声音开关。
- [x] 对非法时长输入做限制或回退默认值。
- [x] 在通知、图库等权限缺失时显示清晰降级状态。
- [x] 保持 UI 极简、安静、适合反复使用。
- [x] 使用 macOS 风格的紧凑控件、分组、开关、分段选择器和目录选择按钮。
- [x] 确保设置保存后无需重启即可影响下一轮专注。
- [x] 确保菜单栏面板在 Idle、Focusing、Paused、Locked 状态下展示正确操作。

## 5. 全屏锁定窗口

- [x] 创建无边框、全屏、置顶的休息窗口。
- [x] 进入 Locked 时应用 AppKit presentation options。
- [x] 锁定窗口展示休息剩余时间，但不展示大段说明文字。
- [x] 休息倒计时结束后淡出并关闭锁定窗口。
- [x] 支持异常恢复，避免应用重启后残留隐藏 Dock/Menu Bar 状态。
- [x] 明确产品文案不宣称安全级锁屏。
- [x] 在锁定窗口加载失败时优先恢复系统状态。
- [x] 验证锁定结束后 Dock、菜单栏、进程切换恢复正常。

## 6. Zen Mode

- [x] 集成 Lottie-Web 播放中央极简线框动画。
- [x] 将休息进度映射到手冲咖啡流程：磨豆、闷蒸、注水、滴滤完成。
- [x] 支持可选水流/滴漏白噪音。
- [x] 音频或 Lottie 加载失败时提供静态 fallback。
- [x] 保证亮色/暗色系统模式下画面舒适。
- [x] 让动画进度与休息倒计时同步，而不是独立循环。
- [x] 在声音关闭时不加载或不播放音频资源。
- [x] 保持 Zen Mode 界面低文字、低对比、低刺激。

## 7. Memory Mode

- [x] 从用户图库目录读取 JPG、JPEG、PNG、WebP 图片。
- [x] 随机选择图片并预加载。
- [x] 实现黑色遮罩递减、对比度/亮度/饱和度逐步提升的显影效果。
- [x] 图片缺失、权限失败或加载失败时降级为 Zen Mode 或内置背景。
- [x] 避免上传、分析或同步用户本地图片。
- [x] 对大尺寸图片做适配显示，避免拉伸变形。
- [x] 控制图片加载失败时的错误提示，不破坏休息体验。
- [x] 确保显影进度与休息倒计时保持一致。

## 8. 应急出口

- [x] 在锁定窗口边缘放置低可见度应急按钮。
- [x] 普通点击无效，必须持续长按 5 秒。
- [x] 长按期间显示环形进度。
- [x] 松手后进度清零。
- [x] 长按成功后退出锁定态并恢复系统状态。
- [x] 确保短促连点不能触发应急解锁。
- [x] 确保应急按钮可发现但不打扰 Zen Mode 和 Memory Mode 主视觉。
- [x] 记录应急解锁为本轮休息结束，不继续弹回锁定窗口。

## 9. 测试与验收

- [ ] 验证完整流程：开始、暂停、继续、提前休息、自动休息、自动恢复。
- [ ] 验证 PreLock 通知和拒权降级。
- [ ] 验证锁定态隐藏 Dock/Menu Bar，并在结束后恢复。
- [ ] 验证 Zen Mode、Memory Mode 与 fallback。
- [ ] 验证应急出口不能被短促点击触发。
- [ ] 验证设置重启后仍然生效。
- [ ] 验证大图加载不会造成明显卡顿。
- [ ] 验证图片目录不存在、被移动或无权限时不会阻塞休息。
- [ ] 验证应用异常退出后重新启动不会残留锁定状态。
- [ ] 验证连续运行 2 小时后菜单栏倒计时没有明显漂移。

## 10. 打包与发布准备

- [ ] 配置 Tauri macOS 构建产物。
- [ ] 补充直接分发所需的应用名称、图标、Bundle Identifier。
- [ ] 为签名和公证预留配置位置。
- [x] 编写 README 的本地运行和安装说明。
- [x] 在发布说明中明确 FlowBreak 是强约束休息工具，不是安全级锁屏工具。
- [x] 整理 v1.0 已知限制：macOS 系统限制、权限差异、单显示器优先、素材仍可迭代。

## 11. MVP 完成定义

- [ ] 菜单栏可控制完整专注流程。
- [ ] 专注结束前 3 分钟能触发通知，拒权时可降级。
- [ ] 全屏休息窗口可进入、倒计时、退出并恢复系统状态。
- [ ] Zen Mode 可用，且 Lottie 或音频失败时有 fallback。
- [ ] Memory Mode 可用，且图库不可用时有 fallback。
- [ ] 长按 5 秒应急出口可用。
- [ ] 偏好设置可保存并在重启后恢复。
- [ ] 核心流程手动验收通过。

## 12. Stitch UI 设计提示词

将下面提示词输入 Stitch，用于生成 FlowBreak v1.0 的 UI 设计方向。

```text
Design the UI for FlowBreak, a minimalist macOS menu bar app that helps users break sedentary work habits through firm but calming rest interruptions.

Create a complete product UI, not a landing page. The app should feel quiet, focused, premium, and native to macOS. Use a restrained interface with subtle translucency, clean typography, compact controls, and no marketing-style hero sections.

Screens to design:
1. A macOS menu bar popover showing current state, remaining focus time, primary action button, pause/resume, start break early, settings, and quit.
2. A preferences window with work duration, break duration, pre-break reminder time, reward mode selection, local photo library picker, sound toggle, and permission status.
3. A full-screen locked rest screen for Zen Mode: calm background, centered minimalist line-style coffee brewing animation placeholder, small countdown, very low-noise UI.
4. A full-screen locked rest screen for Memory Mode: local photo reveal/darkroom development effect, black-to-photo transition, small countdown, cinematic but peaceful.
5. An emergency unlock interaction: barely visible edge button with a 5-second long-press circular progress indicator.

Design constraints:
- macOS desktop app, not mobile-first.
- No large explanatory text blocks.
- No nested cards.
- No decorative gradient blobs or generic SaaS visuals.
- Emergency unlock must be discoverable but visually quiet.
- The mood should combine discipline, zen, memory, and warmth.
- Use realistic app surfaces and actual controls, not a promotional page.
```

## 13. Stitch UI 中文补充提示词

如果需要更贴近中文产品语境，可以把下面补充提示词和英文提示词一起输入 Stitch。

```text
FlowBreak 是一个 macOS 极简防久坐应用，核心不是效率工具的兴奋感，而是安静、克制、坚定地把用户从久坐工作中带出来。

请重点设计真实应用界面：
1. 菜单栏弹窗要像 macOS 原生小工具，紧凑、清晰、低干扰。
2. 偏好设置窗口要像成熟桌面应用，不要像网页落地页。
3. Zen Mode 锁定页要有禅意、呼吸感和手冲咖啡仪式感。
4. Memory Mode 锁定页要像暗房显影，照片从近乎黑色逐渐显现。
5. 应急解锁要在边缘，存在但不醒目，长按 5 秒才显示完成。

视觉风格：高级、安静、自然、细腻，避免过度科技感、过度游戏化、过度营销化。
```
