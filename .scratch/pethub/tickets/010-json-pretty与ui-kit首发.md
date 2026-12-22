# 010 json-pretty + UI Kit 首发

**Blocked by**: 008, 009

## 目标

右键菜单点"美化 JSON"，粘贴文本一键美化/压缩并可复制结果；界面全部由统一可爱组件搭建。

## 涉及层

- [x] UI Kit 层：设计 token（CSS 变量：底色、强调色、圆角、阴影、间距、字体）、Panel / Button / Textarea / Toast 四件、逃生舱自定义区域组件、像素字体接入
- [x] 插件层：json-pretty（美化、压缩、复制、非法 JSON 可读错误 + `pet.say` 反馈）
- [x] 主进程层：剪贴板写入 API 补全
- [x] 测试：Kit 组件渲染与交互（testing-library）、JSON 解析边界用例、插件契约用 mock host 验证

## 验收标准

- 合法 JSON 美化后缩进正确，可一键复制；非法 JSON 显示人话错误且宠物有反馈表现
- 改一个 token 变量即可整体换强调色（验证配色联动）
- 逃生舱区域能写自定义 HTML/CSS 且不影响其余组件风格
- json-pretty 全程只使用 pet API 与 @pet/ui，无宿主内部引用
- 面板视觉与宠物形象协调（截图存档备查）

## 关联

US-16、US-30；ADR-0003；刻意与插件绑成一片，避免造无用组件

## 实际偏差（2026-12-22）

- UI Kit（`packages/ui/src/index.tsx`，包入口指向该文件）：`Panel / Button / Textarea / Toast` 四件 + `PixelText` + `CustomArea` 逃生舱；Button 变体 `primary/soft/danger/ghost`、尺寸 `sm/md`，类名统一 `petui-*`；`Textarea` 带 `label/hint` 包一层 `.petui-field`
- 设计 token 以 CSS 变量落 `apps/shell/src/renderer/src/app.css` 的 `:root`（`--pet-accent / --pet-accent-strong / --pet-accent-soft / --pet-ink / --pet-ink-soft / --pet-line / --pet-danger / --pet-font-mono` 等），面板卡片/标题栏/关闭按钮/toast 也改为引用 token，改一个 `--pet-accent` 即整体联动
- 像素字体：环境离线无法下载字体文件，`PixelText` 内置 5×7 点阵（0-9、A-Z、空格与常用标点）渲染为 `shape-rendering=\"crispEdges\"` 的 SVG，非 ASCII 字符（如中文）退回普通文本 `.petui-pixel-fallback`；后续换真字体只需替换该组件
- 组件测试：离线装不了 `@testing-library/*` 与 `jsdom`，改用 `react-dom/server` 的 `renderToStaticMarkup` 做 SSR 断言（`packages/ui/src/index.test.tsx` 6 例：Button 类名/禁用透传、Textarea label/hint、Panel 标题、PixelText ASCII SVG 与中文回退、CustomArea 透传、Toast 空/非空）；JSON 逻辑单测 5 例（`plugins/json-pretty/lib.test.ts`）
- json-pretty：`plugins/json-pretty/lib.ts` 纯函数 `formatJson(pretty 2 空格 / compact 去空白) / describeJsonError / positionToLineCol`（空输入提示「内容是空的，先把 JSON 粘贴进来吧」；非法 JSON 优先解析 `line x column y` 或 `at position N` 换算行列，否则给出截断到 90 字符的原始消息）；`index.tsx` 面板（输入/结果/美化/压缩/示例/复制结果 + PixelText 字符计数），非法 JSON 调 `pet.say` 反馈、复制走 `host.clipboard.writeText`，全程只用 `@pet/plugin-sdk` 与 `@pet/ui`
- 宿主补全：`services/clipboard.ts`（electron clipboard 封装 `writeText/readText`）；SDK 增 `pet.say`（IPC `pet:say` → 主进程 → 宠物窗 `showBubble`）；面板 host 增 `say / clipboard`（`PanelProps` 扩展）
- 实测（CDP，dev）：美化输出 2 空格缩进、压缩输出去空白；「复制结果」写入系统剪贴板且 toast「已复制到剪贴板」；输入非法 JSON 后显示「不是合法 JSON（Unexpected token '}', …）」并弹出宠物气泡「这段 JSON 我读不懂啦…」；在面板把 `--pet-accent` 临时设为 `rgb(255, 0, 0)`，主按钮背景从 `rgb(108, 92, 231)` 即时变为 `rgb(255, 0, 0)`；CustomArea 在管理器日志区正常透传 `<pre>`；截图 `.scratch/pethub/shots/010-json-pretty-panel.png`
- 待人工目视：面板整体观感与宠物配色协调度（已存档截图）
- 已知边界：PixelText 仅点阵 ASCII，中文退回普通字体；错误行列依赖 JS 引擎错误消息形态（无位置信息时只给原始消息）
