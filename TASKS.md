# TASKS — PetHub 首版任务看板

- 规格：[docs/specs/2026-12-17-pethub-首版规格.md](docs/specs/2026-12-17-pethub-首版规格.md)
- 术语：[CONTEXT.md](CONTEXT.md)｜决策：[docs/adr/](docs/adr/)
- 工单明细：[.scratch/pethub/tickets/](.scratch/pethub/tickets/)
- 建立日期：2026-12-18
- 状态记号：`TODO` / `DOING` / `DONE`（每片完成勾选，并附一句实际偏差）

## 前沿规则

按编号自上而下顺序执行即可；任何时刻，"Blocked by 全部为 DONE"的任务都在前沿，可选择并行开工。单人开发建议顺序执行。

## M0 宠物壳（可见、可摸、可拖、可藏）

| # | 任务 | Blocked by | 状态 |
|---|---|---|---|
| [001](.scratch/pethub/tickets/001-工程地基.md) | 工程地基：脚手架 / 调试 / 数据目录重定向 | 无 | DONE |
| [002](.scratch/pethub/tickets/002-宠物窗最小闭环.md) | 桌面上出现宠物（透明置顶窗） | 001 | DONE |
| [003](.scratch/pethub/tickets/003-动画引擎与待机状态机.md) | 动画引擎 + 待机状态机 + 深夜犯困 | 002 | DONE |
| [004](.scratch/pethub/tickets/004-命中检测与摸头反馈.md) | 像素命中 + 点击穿透 + 摸头反馈 | 003 | DONE |
| [005](.scratch/pethub/tickets/005-拖动与位置持久化.md) | 拖动 + 落位持久化 + 高 DPI | 004 | DONE |
| [006](.scratch/pethub/tickets/006-隐藏托盘与右键菜单壳.md) | 双击隐藏 + 托盘 + 右键菜单壳 | 005 | DONE |

**M0 出口判据**：桌上有一只有待机动画、能摸能拖能收进托盘的宠物；高 DPI 已实测。

- 001 完成备注：Electron 45 惰性下载 → 加 root postinstall 桥接缓存变量并默认 npmmirror 镜像；TS 固定 6.0.x；调试为「启动 dev + 主进程 5858 / 渲染 9222 附加」
- 002 完成备注：占位 PNG 3KB 会被 Vite 内联成 data URL 与 CSP 冲突 → 渲染段 `assetsInlineLimit: 0`；已 150% DPI 实测落位右下、canvas 透明；置顶/任务栏/记事本覆盖待人工目视确认
- 003 完成备注：占位图集一次造 6 组动画（含 004~006 姿态）；状态机含后续阶段预留；Windows 透明窗内容区多 2 DIP 隐形边框不影响落位
- 004 完成备注：命中/点击/DPI 纯函数 + 60ms 穿透节流 + 窗口扩展式气泡（160×44）；点击消歧：首击单、二击待定、三击取消待定按连戳；真机穿透与置顶待人工目视
- 005 完成备注：拖动由主进程 16ms 轮询光标实现，松手写 D:\Data\PetHub\settings.json，启动读取并钳制；显示器变化自动回收；150% DPI 下拖动/边界/持久化/损坏回退实测通过
- 006 完成备注：隐藏用 win.destroy 释放 renderer，托盘占位图标 + 左键/双击唤回；右键菜单壳自定义渲染（禁用项/图标位）+ Esc/点外/失焦关闭；CDP 实测收进托盘后 renderer 退出；托盘与弹窗观感待人工目视
- 007 完成备注：main/plugins 五文件（zod 清单校验、esbuild 打包 cjs 落 D:\Data\PetHub\plugin-build、createRequire 加载、命令缓冲后原子入册）；SDK 门面 definePlugin + pet.command；右键菜单按注册表渲染、高度随命令数变化；内置 plugins/echo；CDP 实测 echo 命令菜单与执行、坏插件（编译错误/运行抛错）隔离且只报结构化错误
- 008 完成备注：锚定几何 + PanelSession、单透明圆角面板窗与自定义协议加载 panel.js、状态机 work/lie（0.9s 后趴下；lie 帧改为只露头部探头，宠物底边压入面板顶边 8 DIP，初版旋转 90° 横躺已按反馈废弃）、SDK panel/toast 与宿主 React 运行时 shim；CDP 实测面板显示/计数/toast、单实例替换、Esc 与关闭复位、工作态右键菜单、20 次开关稳定、收进托盘关面板
- 009 完成备注：services 三件套（httpPolicy 纯函数 / httpService 主进程 net.fetch 代理 + 会话授权 / storage 按插件分文件 + 原子写 + 损坏回退），SDK 增 pet.http / pet.storage，loader 按插件绑定 id 与 permissions；确认框首版用 Electron 原生 dialog（可注入，010 可换 @pet/ui）；单测 + 本地双端口实测声明/未声明/允许/拒绝/重启重问/storage 隔离与损坏恢复全部通过
- 010 完成备注：@pet/ui 首发（Panel/Button/Textarea/Toast + PixelText 5×7 点阵 SVG 中文回退 + CustomArea 逃生舱），设计 token 以 CSS 变量落 app.css `:root`（--pet-accent 等），组件类名 petui-*；离线无网装不了测试库与字体，组件测试改用 react-dom/server `renderToStaticMarkup`（6 例），像素字改为内置点阵不引字体文件；json-pretty 插件（lib.ts 纯函数 + index.tsx 面板：美化/压缩/示例/复制/非法 JSON 人话错误），宿主补 clipboard 服务与 `pet.say`（IPC → 宠物窗气泡）；CDP 实测美化/压缩/复制+toast/非法 JSON 报错+气泡、改 `--pet-accent` 按钮背景 rgb(108,92,231)→rgb(255,0,0) 联动，截图 `.scratch/pethub/shots/010-json-pretty-panel.png`
- 011 完成备注：`manager.ts` 统一管理加载/重载（串行 reload 链 + fs.watch recursive 250ms 去抖 + 日志 200 行环形缓冲），`pluginState.ts` 持久化禁用列表到 `D:\Data\PetHub\plugin-state.json`；重载策略整表重建：旧注册表 dispose（撤销命令/事件/调插件 dispose 钩子）→ 全量重载 → 推送命令列表，已开面板按 IPC.panelReload 重新拉 panel.js?rev，所属插件消失则关面板、插件内渲染走错误边界；**编译失败时该插件明确停用**（不保留旧行为），错误记录进 registry/日志/管理器；SDK 增 `pet.on(panelOpen/panelClose)` 返回取消订阅、`definePlugin.dispose?`；顺手修 `PanelApp` 切面板时 `delete window.__petPluginBundle` 在严格模式抛 TypeError 的白屏 bug（bundle 用 var 声明全局不可删，改为置 undefined）；CDP 实测改命令名 300ms 生效、连续 20 次保存只触发 1 次重载且仅剩一条命令、制造语法错误后该插件摘除且宠物窗照常响应（恢复源码后回归）、面板打开时改插件源码 300ms 自动刷新、删除插件目录面板自动关闭；单测含 `manager.test.ts`/`pluginState.test.ts`/生命周期 fixture
- 012 完成备注：内置插件 `plugins/plugin-manager` 只用公共 API（`PanelProps.plugins` + `@pet/ui`）：列表（内置徽标、id、PixelText 版本、状态）、目录（shell.openPath）、启停按钮（内置项禁用并提示）、错误列表（插件名/阶段/原因，取前 5 条）、刷新与 CustomArea 宿主日志；清单增可选 `protected: true`（仅 plugin-manager 声明，不可禁用），主进程 `manager.setEnabled` 拒绝未知插件与 protected 插件，内置但未 protected 的 echo/json-pretty 可正常启停，持久化后触发重载；新增面板 IPC（clipboard 读写/say/plugins list·setEnabled·reveal·errors·logs）全部按 `currentPanelWindow(event)` 限定当前面板；CDP 实测 plugin-manager 禁用按钮 disabled 且绕过 UI 调用返回「插件「plugin-manager」不可禁用」、禁用 json-pretty/第三方后命令消失且 `plugin-state.json` 记 `{"disabled":[…]}`、重新启用恢复并清空、broken-demo 在管理器显示 Broken Demo / 加载失败 / compile 原因、查看日志显示宿主日志 200 行缓冲；截图 `.scratch/pethub/shots/012-plugin-manager.png`；SDK v0.1 diff：`ClipboardApi`、`PetEvent`/`PetEventPayload`、`PluginErrorInfo`、`PluginInfo`（含 `protected`）、`PluginsApi`、`PanelHost`、`PanelProps = PanelHost & { props }`、`PetApi` 增 `say/on/clipboard/plugins`（http/storage 为 009 增）、`PluginDefinition` 增 `dispose?`

## M1 插件框架（万物皆插件的地基）

| # | 任务 | Blocked by | 状态 |
|---|---|---|---|
| [007](.scratch/pethub/tickets/007-插件最小闭环.md) | 插件最小闭环：目录 → 编译 → 菜单命令 | 006 | DONE |
| [008](.scratch/pethub/tickets/008-面板窗与吸附.md) | 面板窗单实例 + 工作态 + 吸附趴面板 | 007 | DONE |
| [009](.scratch/pethub/tickets/009-宿主服务http与storage.md) | HTTP 域名白名单 + storage 插件隔离 | 007 | DONE |
| [010](.scratch/pethub/tickets/010-json-pretty与ui-kit首发.md) | json-pretty + UI Kit 首发四件套 | 008, 009 | DONE |
| [011](.scratch/pethub/tickets/011-插件热重载.md) | 插件热重载 + 错误隔离 | 007 | DONE |
| [012](.scratch/pethub/tickets/012-插件管理器内置插件.md) | 插件管理器（内置插件，API 试金石） | 010, 011 | DONE |

**M1 出口判据**：改一行插件源码即生效；管理器可启停；坏插件不崩宿主。

## M2 参考插件（API 完备性验证）

| # | 任务 | Blocked by | 状态 |
|---|---|---|---|
| [013](.scratch/pethub/tickets/013-剪贴板历史与全局快捷键.md) | clipboard-history + pet.hotkey + 剪贴板监听 | 009, 010 | DONE |
| [014](.scratch/pethub/tickets/014-http-sender.md) | http-sender + Kit 补输入类组件 | 009, 010 | DONE |
| [015](.scratch/pethub/tickets/015-番茄钟与工作态覆盖.md) | pomodoro + 工作态覆盖 + 系统通知 | 008, 010 | DONE |
| [016](.scratch/pethub/tickets/016-插件模板脚手架.md) | 插件模板脚手架（保障 30 分钟闭环） | 011, 012 | DONE |

**M2 出口判据**：四个插件全部只用公共 API 写成，日常真用。

- 013 完成备注：主进程环形缓冲上限 50，去重策略为**相邻去重**（与最新条目相同不新建）；自身 `writeText` 回贴只更新 `lastText` 不产生新条目；轮询 500ms、写入/轮询串行化避免竞态；持久化 `D:\Data\PetHub\clipboard-history.json`（读入时清洗非法/重复条目）；`pet.hotkey` 同名冲突（同插件/他插件）与注册失败（外部占用）均抛错且在插件管理器可见，不静默覆盖；面板关闭时按插件存储里的 `hotkey` 重注册，面板内可改快捷键（Electron accelerator 写法）；宠物收进托盘后快捷键经 `showPet()` 恢复窗口再拉面板；CDP 17/17（命令/快捷键拉面板、倒序+相邻去重、持久化、搜索、回贴原文并关面板、自定义快捷键生效与旧键释放、托盘隐藏后可用、自身回贴不产生条目）
- 014 完成备注：Kit 新增 Input/Select/Switch/Tabs/Progress（点阵风 token + SSR 单测）；面板侧新增 `http.request` 能力（SDK `PanelHost.http` → preload `panelHttpRequest` → 主进程按面板所属插件 id 取 permissions 走 009 同一 httpService，域名确认弹窗复用、无旁路）；httpService 网络错误归一为可读中文（域名解析失败/连接被拒绝/连接被重置/建立连接超时/网络不可达/证书校验失败，保留原始错误码）；http-sender 插件（方法+URL+headers 增删改+JSON body+超时+记住填写开关、发送中进度条按超时逼近、响应状态徽标/耗时/字节/响应体与响应头 Tabs、2 万字符截断提示；表单快照存插件存储、脏数据清洗、IPC 包装前缀剥离）；CDP 14/14（确认弹窗后 POST 回显 200 与 body 往返、header 增删改参与请求、超时/连接拒绝/域名解析三种错误可读、500 显示状态码与响应体、重开面板保留填写）

## M2.5 体验修整（014 反馈驱动）

| # | 任务 | Blocked by | 状态 |
|---|---|---|---|
| [027](.scratch/pethub/tickets/027-面板可缩放与缩放适配.md) | 面板可缩放（抓手 + 插件声明尺寸 + 记忆）+ Ctrl 滚轮缩放 | 008, 014 | DONE |
| [028](.scratch/pethub/tickets/028-http-sender全放行白名单.md) | http-sender 全放行白名单（工具插件语义） | 014 | DONE |

- 027 完成备注：面板卡片右下角抓手 + 主进程光标轮询 setBounds（沿用拖窗模式），尺寸钳制 360×260 ~ 720×900 且不越工作区；插件可 `pet.ui.panel({ width, height })` 声明默认尺寸（loader 校验正数并取整）；优先级 记住 > 声明 > 360×420；`D:\Data\PetHub\panel-sizes.json` 按 `pluginId:panelId` 记忆，脏数据丢弃/钳制；替换面板尺寸不同时保留左上角重排并重新吸附宠物；Ctrl+滚轮经 IPC `setZoomFactor` 0.8~1.5（60ms 节流），新开面板重置回 1.0；偏差：透明窗 outer 尺寸比请求约多 4 DIP（沿用已知行为）；CDP 10/10；用户人工目视检查通过（2026-12-22），跳过进一步实机验证
- 028 完成备注：发现 `*://*` 不带端口只匹配默认端口（本地 3212 仍弹窗），httpPolicy 补端口通配语法 `*://*:*`（port='any'，兼容 IPv6），parsePermission/isHostAllowed 单测补全端口通配；http-sender 清单改 `["*://*:*"]` 后任意域名+端口不再弹确认；verify-http-sender 去掉弹窗步骤并补持久化等待（14/14），verify-panel-resize CDP 10/10；用户人工目视检查通过（2026-12-22），跳过进一步实机验证

- 015 完成备注：SDK 新增 `pet.emote(AvatarAction|null)`（主进程记录活动覆盖并转发宠物窗，面板关闭/插件卸载自动清空）、`pet.notify(title, body?)`（Electron 原生通知）、`pet.onPanelMessage` + 面板 `send(action, payload)` 轻量消息桥；内置 pomodoro 插件（lib 纯逻辑注入时钟：绝对 endsAt 计时无累计漂移、暂停/继续/重置/清洗恢复；主进程定时器独立于面板，运行中覆盖姿态 stretch、到时 notify + 气泡 + 庆祝姿态 pet 4 秒后复原、panelOpen 重放覆盖；面板 25:00 倒计时/进度/开始暂停重置按钮轮询存储）；卸载经 dispose 清定时器与姿态。单测 47 文件 370 例；CDP verify-pomodoro 12/12（默认/开始覆盖/关闭面板继续/重开剩余与姿态/暂停冻结/继续/重置/庆祝气泡后复原/禁用后不再触发）
- 016 完成备注：新增模板目录 `templates/plugin/`（plugin.json + index.tsx，占位符 `__PLUGIN_ID__`/`__PLUGIN_NAME__`/`__PLUGIN_ICON__`；只用 `@pet/plugin-sdk`/`@pet/ui`/`react` 与相对模块，模板自带 storage 计数面板 + 清零 + 重开保留）；`scripts/create-plugin.mjs` 导出 `validatePluginId`/`renderPluginFiles`/`scaffoldPlugin` 并带 CLI（位置 id + `--name/--icon/--dir/--builtin`，默认落 `D:\Data\PetHub\plugins`，重名拒绝），`npm run new-plugin` 接入；`scaffold.test.ts` 3 例（id/名称/图标校验、占位符转义与清单 JSON、端到端生成→宿主加载→命令→panel bundle 含 MainPanel）；文档 `docs/插件开发指南.md`（快速开始/目录结构/plugin.json 字段表/权限示例含端口通配/API 全表与 SDK 导出一致/PanelProps/@pet/ui 组件/常见错误表）；CDP verify-scaffold 12/12（一条命令生成、热加载注册、面板渲染、storage 写/读/清零/重开保留、管理器列表/禁用命令消失/启用恢复），脚本自动化全程 7.5 秒，远低于 30 分钟门槛（人工全程计时留待 019 演练）
- 017 完成备注：walk 两帧由 ImageGen 以 neutral 为主参考生成（walk-a 迈左 / walk-b 迈右，落 `assets/pet/poses`），占格 1、2，`pet-atlas.json` 新增 `walk`（fps 4、loop、frames [1,2]），`avatar.json` 与 `BUILTIN_AVATAR_MANIFEST` 映射 `walk`，adapter `LOOP_ACTIONS` 加入 walk，motion 增 walk 呼吸/摇摆（500ms 步频）；happy 语义继续归并到 `pet`（pet-happy 帧）。生产管线迁至 `scripts/pet-sheet-lib.mjs`（PNG 编解码、白底抠图、裁边、翻转、面积缩放、落位、12 色就近量化）+ `scripts/build-pet-sheet.mjs`（全帧落位后统一量化，输出 builtin-atlas 的 pet-sheet.png 与 preview.png），新增 `npm run build:pet-sheet`、`npm run check:atlas`，旧 scratch 合成脚本已删除。校验脚本 `scripts/check-pet-atlas.mjs` 检查画布尺寸与行列、帧越界、空帧、锚点偏移（水平中心 ≤4px、脚底 0~10px）、色板外颜色；`atlas.integrity.test.ts` 单测接入。UI token 对齐色板：`--pet-accent #6c5ce7`、`--pet-accent-strong #423d93`、`--pet-accent-soft #d9d2fc`、`--pet-line-strong #2e2a5a`；`assets/pet/README.md` 记录格位表、生产步骤与 12 色色板。单测 49 文件 375 例；`check:atlas` 通过（12 帧 / 11 动画 / 12 色）；CDP verify-asset-017 12/12（idle/walk/pet/sleepy/work/lie 均可播、walk 交替换帧哈希变化、各姿态脚底 bottom 均为 187 maxΔ=0、水平中心 maxΔ=3.5px、reset 还原），截图 `.scratch/pethub/shots/017-walk.png`。偏差：walk 目前由 `pet.emote('walk')` 驱动，行为层不会自主散步；切换过程无窗口位移
- 018 完成备注：`scripts/build-icon.mjs` 由 `assets/pet/icon-source.png` 抠图→方裁→12 色量化→写多尺寸 ICO（16/24/32/48/64/128/256）与 `icon.png`；`apps/shell/electron-builder.yml`（appId com.pethub.desktop、electronVersion 固定 45.8.1、electronDist 用本地 `node_modules/electron/dist`、nsis 按用户可改目录 + `deleteAppDataOnUninstall:false` + 快捷方式、extraResources 分发 plugins/plugin-sdk/ui/tray-icon）；`scripts/build-installer.mjs` 固定 `ELECTRON_BUILDER_CACHE=D:\Data\electron-builder\cache` 与 npmmirror 二进制镜像，先 `electron-vite build` 再 electron-builder（`--projectDir apps/shell`）。关键修复：esbuild 在模块加载时读 `ESBUILD_BINARY_PATH` 且不感知 asar，在 `electron.vite.config.ts` 主进程产物顶部注入 banner 指向 `resources/app.asar.unpacked/.../esbuild.exe`，否则安装版 8 个内置插件全部编译失败；首启前 `mkdirSync(D:\Data\PetHub)` 避免 setPath 失败。验证：win-unpacked 与安装版（`D:\App\PetHub`）各跑 verify-install-018 12/12（页面来自 asar、8 内置插件 loaded、用户插件放入即热加载、面板 storage 写读、notify 通道、Ctrl+Shift+V 全局快捷键拉起剪贴板面板、AppData 零残留、数据仅落 D:\Data\PetHub、截图 `018-installed.png`）；exe VersionInfo = PetHub/0.1.0/CompanyName PetHub；静默卸载后安装目录、快捷方式、HKCU 卸载项清除，`D:\Data\PetHub` 保留；README 增打包与安装章节。偏差：未代码签名（SmartScreen 提示属预期）；打包目标目录在实时监控下偶发 `default_app.asar` EBUSY，本轮改为输出到临时目录后回填 `release/`
- 018 补充修复（cwd 无关的 react 解析）：从资源管理器/快捷方式启动安装版时 cwd 是安装目录而非仓库，`compile.ts` 原先按 `process.cwd()` 解析宿主 react，导致全部插件编译失败。修复两层：① 新增 `resolveFrom` 选项，主进程传 `join(app.getAppPath(), 'package.json')`，dev 与 asar 环境统一解析基准（提交 `7daf574`，`compile.test.ts` 覆盖解析成功/失败）；② esbuild 原生二进制读不了 asar 内文件，改为编译期仅校验可解析性、生成 `createRequire` 桥接模块在运行时加载宿主 react（提交 `b091a2e`）。验证：重装至 `D:\App\Tools\PetHub`，以安装目录为 cwd + `--remote-debugging-port=9222` 启动，主进程日志 8 内置 + `json-pretty-user` 全部「已加载」；CDP verify-cwd-fix 9/9（asar 页面、用户插件编译产物、命令注册、管理器 loaded、面板正常渲染，截图 `cwd-fix-installed.png`）。另：用户手工复制的插件若与内置同 id（如 `json-pretty`）会被跳过并报「插件 id 重复」，需改 plugin.json 的 id

## 收尾（M2 → 首版验收）

| # | 任务 | Blocked by | 状态 |
|---|---|---|---|
| [017](.scratch/pethub/tickets/017-素材正式化.md) | 素材正式化：以 E3 主参考出七组帧 + 走路帧 | 003, 008 | DONE |
| [018](.scratch/pethub/tickets/018-安装包与打包.md) | electron-builder 安装包 + 缓存红线验证 | 015, 016 | DONE |
| [019](.scratch/pethub/tickets/019-首版验收演练.md) | 首版验收演练（7 天使用 + 新插件计时） | 013,014,015,017,018 | TODO |

**首版完成判据（D14）**：连续 7 天真实使用 ≥5 天有记录；第 5 个插件 ≤30 分钟弹面板。

## M3 可玩性（验收后推进）

| # | 任务 | Blocked by | 状态 |
|---|---|---|---|
| [020](.scratch/pethub/tickets/020-拖入安装.md) | 拖文件夹到宠物身上即安装 | 012 | TODO |
| [021](.scratch/pethub/tickets/021-轮盘菜单.md) | 右键轮盘菜单 | 010 | TODO |
| [022](.scratch/pethub/tickets/022-动画包作为插件.md) | 动画包 / 皮肤作为插件 | 012, 017 | DONE（由 023–026 接管关闭） |

> 与 M4 关系：022 已由 M4 工单 023–026 接管并关闭；以 M4 出口判据为准。

## M4 形象系统（形象可插拔）

规格：[docs/specs/2026-12-22-形象系统施工图.md](docs/specs/2026-12-22-形象系统施工图.md)｜决策：[ADR-0005](docs/adr/0005-形象系统能力进SDK实现进插件.md)

| # | 任务 | Blocked by | 状态 |
|---|---|---|---|
| [023](.scratch/pethub/tickets/023-形象系统A-渲染抽象.md) | 渲染抽象：AvatarAdapter + 内置 atlas 适配器 | 无（前置：形象线收口） | DONE |
| [024](.scratch/pethub/tickets/024-形象系统B-avatar-API与切换器.md) | pet.avatar API + 切换器内置插件 | 023 | DONE |
| [025](.scratch/pethub/tickets/025-形象系统C-Live2D插件.md) | Live2D 渲染插件 | 024 | DOING（真实 Cubism 渲染未验证） |
| [026](.scratch/pethub/tickets/026-形象系统D-导入与兜底.md) | 形象导入与失败兜底 | 025, 020 | DONE |

**M4 出口判据（当前未达成）**：放入一个 Live2D 形象包即可切换使用；切换 10 次内存回落；坏包或缺插件时静默回退内置形象且管理器可见错误；换形象后交互行为与内置形象完全一致。未达成原因：025 真实 Cubism 模型渲染尚未联网实机验证；026 拖入安装待 020 接入。

- 023 完成备注：抽出 `AvatarAdapterV0`（setAction/tick/hitTest?/resize?/dispose）与 `shared/avatar.ts`（avatar.json v1 校验、size 64–512 钳制、锚点、路径穿越拒绝）；内置 atlas 适配器接管全部绘制/帧选择/命中采样（alpha 采样从 App 迁入），App 只持 provider/adapter；atlas.ts/hit.ts/machine.ts/playback.ts/motion.ts 契约未动
- 024 完成备注：与施工图三处偏差——①SDK 无 `register()`，改为插件清单声明 `renderer`+`avatar` 入口，主进程 esbuild 编译 `avatar.js`（iife，global `__petAvatarBundle`），宠物窗按 `scriptUrl?rev` 加载并校验 renderer 一致；②mount ctx 用 `baseUrl` 而非 `manifest.dir`；③`avatar:changed` 载荷为 `{activeId}` 而非完整 active。新增 `pethub-avatar://packs/user/<id>/<rel>` 协议（CSP 加 `pethub-avatar:`）；`pet.avatar`（activate 校验 permissions 含 `avatar`）与面板 IPC；按 sizeHint 动态调窗（底部中心保持，面板开则贴面板顶重叠 8 DIP），`builtin` 挂载失败只记错误不广播防循环；内置 `avatar-switcher`（缩略图、错误置灰、使用中）；CDP 16/16（尺寸 200×160、吸附、摸头、挂起 5s 超时回退并记 `avatar:hang-test`）
- 025 完成备注：离线无法安装 pixi.js / pixi-live2d-display 与 Cubism Core，插件不静态引第三方包，改为运行期 hook `globalThis.__PET_LIVE2D_RUNTIME__`（契约与版本锁定写进 `plugins/live2d-avatar/README.md`：pixi.js 6.5.10 + pixi-live2d-display 0.4.0 + Cubism Web SDK 5-r.1；授权由使用者承担）；未注入时 mount 明确报错→宿主回退内置并在管理器可见；动作映射纯函数（idle/drag/work/lie 循环、未映射非循环回 idle 且已 idle 不重复切、循环语义缺失保持上一动作、idle 缺失保持不动）、dropBounce 透传；`hitMask` 兜底未实现（hitTest 全委托 SDK 句柄）；真实 Cubism 渲染未验证，CDP 注入假运行时 19/19（模型 URL 解析、180×220 尺寸与 dpr、映射、摸头与透明区穿透、dispose 配对、10 次往返 create/dispose 各 10）
- 026 完成备注：`avatar/import.ts` 共享导入管线（文件夹/zip 到 avatars 目录，overwrite 可选，暂存与失败回滚不留残留）；自实现 zip 安全解包（拒绝 ZIP64/加密/符号链接/路径穿越/超限，逐条 CRC 校验），支持单文件夹或根目录 avatar.json 两种布局；avatars 目录递归监视（300ms 去抖）自动发现文件夹与顶层 `*.zip`（成功解包删 zip，失败改名 `.failed` 并记 `avatar:zip:<文件名>` 错误）；激活包被删/失效或运行时失败自动回退内置并给切换器面板 toast 提示，启动失效状态静默回退；偏差：拖入宠物安装（020，未实现）与切换器删除入口未做，`importAvatarPackFromDir/FromZip/IncomingZips` 留作 020 共用管线；单测 39 文件 314 例，CDP 14/14（文件夹/zip 放入自动出现、坏 zip、应用、删除回退+toast+管理器错误）
- M4 遗留：025 真实 Cubism 模型渲染待联网接入运行时后实机验证（含 10 次切换内存与 hitMask 采样）；026 的拖入安装待 020 完成后接入同一导入管线

## 刻意不做（防止范围膨胀）

多宠物、桌面漫游、数值养成与打工模式、吸附外部窗口、全屏自动避让、插件沙箱隔离、插件市场与自动更新、主题换肤系统、音效系统、LLM 对话、macOS/Linux 适配。

## 变更记录

| 日期 | 变化 |
|---|---|
| 2026-12-18 | 建立看板：22 片工单落盘，阻塞关系与里程碑出口判据确定 |
| 2026-12-18 | 形象定稿改为 Q 版蓝紫旗袍少女（sample-e3，扁平插画风/蓝紫系/帧 256 起），原像素猫方案作废；同步改规格 D11、US-09、D13 与工单 002/017 |
| 2026-12-18 | 001 工程地基完成并初始提交：workspaces 脚手架、electron-vite 三端、数据目录重定向、调试配置、vitest 冒烟 |
| 2026-12-20 | 002 宠物窗最小闭环完成：透明置顶宠物窗 + 右下角落位纯函数 + canvas 占位人形 |
| 2026-12-20 | 003 动画引擎与待机状态机完成：占位图集 6 组动画 + 帧时钟 + 状态机 + 深夜犯困 |
| 2026-12-20 | 004 命中检测与摸头反馈完成：alpha 命中 + 穿透节流 + 摸头/不耐烦 + 气泡框架 |
| 2026-12-20 | 005 拖动与位置持久化完成：主进程光标轮询拖动 + settings 读写 + 边界钳制/多屏归属 + 高 DPI 重排 |
| 2026-12-20 | 006 双击隐藏、托盘与右键菜单壳完成：M0 宠物壳全部收口（待人工目视托盘/弹窗） |
| 2026-12-21 | 007 插件最小闭环完成：目录扫描 + zod 校验 + esbuild 编译 + 命令注册表接入右键菜单，echo 内置插件与坏插件隔离实测通过 |
| 2026-12-21 | 008 面板窗与吸附完成：pet.ui.panel/toast + 面板组件挂载、单面板窗单实例替换、宠物 work/lie 吸附与关闭复位实测通过；lie 姿态按反馈从旋转 90° 改为只露头部探头并调整顶边重叠 8 DIP |
| 2026-12-21 | 009 宿主服务完成：pet.http 白名单代理（声明直接放行/未声明弹原生确认并本会话记住/拒绝报错）、pet.storage 按插件分文件隔离与损坏回退，单测与 dev 实测通过
| 2026-12-21 | 010-012 插件系统完成：@pet/ui 首发 + json-pretty + pet.say/clipboard；热重载（250ms 去抖、串行整表重建、编译失败即停用、面板自动刷新）+ 启停持久化 + 插件管理器内置插件；M1 出口判据达成（改一行生效/可启停/坏插件不崩宿主），单测 214 例与 CDP 实测通过 |
| 2026-12-22 | 010-012 复查修复：换面板给旧插件补发 panelClose、坏清单插件可禁用并保留目录、json-pretty 复制失败 toast、重载/切面板清旧 toast 并重拉状态；新增 panelEvents 与 manager 坏清单用例（30 文件 220 例），CDP 复测通过 |
| 2026-12-22 | 形象系统定稿：施工图（docs/specs/2026-12-22-形象系统施工图.md）+ ADR-0005（能力进 SDK、实现进插件、切换器为内置插件）；新增 M4 工单 023–026，022 由 M4 细化接管；阶段 A 需等形象线收口后开工 |
| 2026-12-22 | M4 形象系统 023–026 完成：023 渲染抽象（avatar.json v1 校验、atlas 适配器接管绘制/命中）；024 pet.avatar + 面板/宠物 IPC + 内置形象切换器（动态尺寸与吸附、失败回退）；025 Live2D 渲染插件（运行期 hook 契约、动作映射、版本锁定 README）；026 形象导入与兜底（安全 zip 解包、目录自发现、回退 toast）。单测 39 文件 314 例；CDP 024 16/16、025 19/19、026 14/14。偏差：025 真实 Cubism 渲染因离线未验证；026 拖入安装（020）未接 |
| 2026-12-22 | 桌宠动作 B+A 翻新（017 前置）：ImageGen 以 E3 主参考生成 8 个关键姿态（伸展/张望/开心/不耐烦/拖拽/工作/探头/犯困），Node zlib 脚本离线合成 `pet-sheet.png`+`pet-atlas.json`（4×4 仿 256 帧）；运行时新增 motion.ts（呼吸/摇摆/伸懒腰/张望/理裙摆/落地回弹，姿态锚定脚底）、playback 支持 weights 关键帧停留、小动作变动作池（15~45s，30/40/30 权重）、组间 120ms 交叉淡化；单测 237 例、CDP 实测呼吸/摸头/趴面板探头 |
| 2026-12-22 | 修复插件面板无法拖动：透明无边框窗原生 `-webkit-app-region` 拖动失效，改为面板标题栏 mousedown → preload IPC（panelDragStart/panelDragEnd）→ 主进程光标轮询 setBounds 移动；`move`/`moved` 实时同步 PanelSession.panelRect 与宠物吸附，松手后 `clampPanelToWorkArea` 收进工作区；顺带修复 Windows 150% 缩放下 `setPosition` 每次让透明窗宽度 +1 的漂移（统一改用带显式尺寸的 setBounds）；单测 39 文件 320 例、CDP+系统级鼠标拖拽实测两次位移精确且窗口尺寸稳定 |
| 2026-12-22 | 013 剪贴板历史与全局快捷键完成：异步剪贴板轮询 + 环形缓冲（上限 50、相邻去重、自身写入不回灌）+ 磁盘持久化；`pet.hotkey` 冲突/失败报错进插件管理器；内置 clipboard-history（列表/搜索/回贴/删除/清空/快捷键可配）；面板关闭重注册、托盘隐藏后快捷键仍可用。单测 44 文件 345 例，CDP 17/17 全通过（曾有历史遗留的自定义快捷键 Shift+Q 干扰复测，脚本已改为显式重置并覆盖自定义快捷键用例） |
| 2026-12-22 | 014 http-sender 完成：Kit 补 Input/Select/Switch/Tabs/Progress；面板开放 `http.request`（SDK PanelHost.http → IPC → 按所属插件 permissions 走 009 原有白名单与确认弹窗，无绕过）；httpService 错误归一为可读中文并保留原始码；内置 http-sender（表单/headers 编辑/发送态进度/响应视图与截断提示/填写记忆）。单测 45 文件 356 例，CDP 14/14 全通过 |
| 2026-12-22 | 027 面板可缩放与 028 白名单修正：右下角抓手拖拽缩放（光标轮询 + 同步 PanelSession + 宠物吸附）、`pet.ui.panel({width,height})` 默认尺寸、panel-sizes.json 记忆、Ctrl+滚轮缩放 0.8~1.5（重开复位）；httpPolicy 补端口通配 `*://*:*`，http-sender 改全放行无弹窗。单测 46 文件 363 例；CDP verify-panel-resize 10/10、verify-http-sender 14/14 |
| 2026-12-22 | 015 番茄钟与工作态覆盖完成：SDK 补 `pet.emote`/`pet.notify`/`pet.onPanelMessage` 与面板 `send` 消息桥；主进程系统通知与姿态覆盖清理（面板关闭/插件卸载）；内置 pomodoro（可注入时钟纯逻辑 + 主进程定时器 + 面板倒计时/控制）。单测 47 文件 370 例；CDP verify-pomodoro 12/12 |
| 2026-12-22 | 016 插件模板脚手架完成：`templates/plugin/` 模板 + `scripts/create-plugin.mjs`（CLI 与可编程 API）+ `npm run new-plugin`；scaffold 单测 3 例覆盖生成→宿主加载→命令→面板；`docs/插件开发指南.md` 补齐清单字段/权限/API/PanelProps/常见错误表。单测 48 文件 373 例；CDP verify-scaffold 12/12，脚本自动化全程 7.5 秒 |
| 2026-12-22 | 017 素材正式化完成：walk 两帧 + 图集注册与运行时接入；`pet-sheet-lib`/`build-pet-sheet`/`check-pet-atlas` 管线与 12 色蓝紫色板量化；UI 强调 token 对齐；`assets/pet/README.md` 生产说明。单测 49 文件 375 例；check:atlas 通过；CDP verify-asset-017 12/12 |
| 2026-12-22 | 018 可安装的成品完成：electron-builder NSIS 安装包（`release/PetHub-Setup-0.1.0.exe`）、多尺寸 ICO 生成脚本、缓存 `D:\Data\electron-builder\cache` 重定向；打包版 esbuild 二进制路径 banner 修复与首启 mkdir；安装/卸载/数据目录/备份迁移文档写入 README。安装版 verify-install-018 12/12，卸载保留 `D:\Data\PetHub` |
| 2026-12-22 | 审阅修复批次：插件按目录增量重载（改一个插件不再重置其它插件，面板只在所属插件重载时刷新）；`protected` 仅内置生效；新增 `management` 权限门控 `pet.plugins`/面板管理 API；单实例锁；`PETHUB_HOME` 与无 D 盘回退；setup/dispose 5s 超时；HTTP 逐跳校验重定向 + 2MB 响应截断 + `network.any`；形象适配器类型进 SDK；面板 `send` 升级为可 await 的 invoke；新增 `pet.bus`（provide/invoke/emit/on）与 manifest `provides/consumes`；适配器 tick/setAction/hitTest 异常隔离并回退；manifest `sdk` 版本约束；气泡加宽换行并限长；storage 损坏留证（`.corrupt-*`）+ 1MB 上限；`pet.log` + 日志落盘轮转 + 监听器异常上报 + 错误堆栈；命令 `id/group/order` 与内置 `command-palette` 插件；托盘「开机自启」；CI 工作流；设计分析稿归档 `docs/archive/`；README/施工图/开发指南/首版规格对齐；025 改为 DOING（真实 Cubism 未验证），M4 出口判据标注未达成。单测 53 文件 395 例 |
| 2026-12-22 | 托盘图标美化：ImageGen 新 Q 版头像源图 `assets/pet/tray-icon-source.png`；`scripts/build-tray-icon.mjs` 抠图→方裁→12 色量化→小尺寸光学增强（紧裁切/提对比饱和/加深描边眼睛）→输出 16/24/32/48/64 多帧 `tray-icon.ico`（替代原 32px 占位 png，主进程与 extraResources 同步）；任务栏实测 150% 缩放清晰可辨 |
| 2026-12-22 | 修复安装版非仓库 cwd 启动时插件全部编译失败：`resolveFrom` 改为 `app.getAppPath()` 基准，esbuild 不读 asar 故 react 改运行时 `createRequire` 桥接；重装后 8 内置 + 用户插件全部加载，CDP verify-cwd-fix 9/9 |
