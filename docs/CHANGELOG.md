# CHANGELOG

PetHub 开发变更记录（自 TASKS.md 迁出，保留原始时间线）。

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
| 2026-12-22 | 插件系统三处增强：①插件管理器新增「添加插件」（模板选择/插件 id/名称/图标 → 创建并热加载）与「从文件夹安装」，新增 `templates/plugin-http/` 模板与 `create-plugin --template http`，SDK/面板 API 补 `plugins.templates/scaffold/installFromFolder`（`management` 权限门控，`electron-builder` 随包分发 `templates`）；②面板窗升级多标签页（`PanelState.tabs`，标签栏切换/单标签关闭，后台标签保持挂载保留表单与响应状态，各标签 API 按 pluginId 隔离），`panelTabs` 纯函数 + 单测；③http-sender 支持 JSON 美化（响应默认美化可切原始、请求体一键美化）与链式请求（多步骤、`{{步骤名.路径}}` / `{{prev.路径}}` 变量插值、出错即停、逐步状态与响应、链配置持久化）。单测 54 文件 410 例 |
| 2026-12-22 | 界面重设计 P0–P5 落地（方案与预览见 `docs/design/2026-12-22-界面重设计方案.md` / `.html`）：补语义色、焦点环、浮层阴影 token；@pet/ui 新增 Card / IconButton / Badge / SegmentedControl / SearchField / KeyHint / EmptyState / CodeBlock / Stepper / Drawer 与输入错误态；面板框架标签溢出渐隐 + `⋯` 菜单（关闭其他/全部）+ 多标签状态条 + `Ctrl+Tab` / `Ctrl+Shift+Tab` / `Ctrl+W` 快捷键；插件管理器改为吸顶工具条（搜索 + 分段筛选）、插件卡片、添加抽屉（模板/文件夹）与可折叠诊断；http-sender 改为组合地址栏、带行号响应代码块、链式时间线 + 变量捕获面板；命令面板分组 + 最近使用 + 键帽提示；右键菜单按 group 分组与危险色。离屏走查覆盖 720/360 两档与抽屉/菜单/诊断/链式结果。单测 54 文件 420 例 |
| 2026-12-22 | 动画资产接线：`walk` 走路帧接入行为层——面板打开时主进程按距离平滑移动宠物窗（`main/petWalk.ts`，280–900ms）同时渲染层进入 `walking` 阶段循环播放走路帧，到达后发 `pet:panel-docked` 切 `work`、900ms 后 `lie`；关闭面板跳回原位并带落地回弹（`dropBounce`）；行走期间屏蔽点击/右键/气泡叠层。Live2D 适配器补 `walk` 循环语义；新增 `adapter.playback.test.ts` 验证 11 个语义动作实际绘制的图集帧槽（walk 1/2、stretch 8、lookAround 9/10、pet 11、annoyed 12、drag 13、work 14、lie 15 等全部命中），`atlas.integrity` 增动画↔清单一一对应校验。单测 56 文件 453 例 |
| 2026-12-22 | 日常动作资产补充：ImageGen 以 E3 主参考生成 12 个生活场景姿态（吃东西/喝饮品/做饭/看书/写字/听音乐/打游戏/思考/庆祝/比心/打招呼/打哈欠），落盘 `assets/pet/poses/`（格位 16–27，图集扩为 4×7=1024×1792）；新建统一动作目录 `assets/pet/actions.json`（types/sheet/poses/actions，23 个动作均标注名称/类型/适用场景/简要说明，id 小驼峰、姿态文件连字符命名）；`build-pet-sheet` 改为读目录生成图集并写出 `pet-atlas.json`，`check-pet-atlas` 增目录↔图集↔avatar.json↔运行时词汇表一致性校验；`AvatarAction`/`AVATAR_ACTIONS`/`BUILTIN_AVATAR_MANIFEST`/`avatar.json`/`LOOP_ACTIONS`/Live2D `LOOP_SEMANTICS`/`BREATH_PROFILES` 同步扩展，测试补 12 个动作的帧槽与微动效断言。单测 56 文件 467 例 |
| 2026-12-22 | 命令面板触发宠物动作：SDK 新增 `AVATAR_ACTION_TYPES` / `AVATAR_ACTION_CATALOG`（23 个动作的名称/类型/场景/说明/循环/时长，由 `atlas.integrity` 校验与 `actions.json` 同步）；`pet.emote(action, { persist })` 支持面板关闭后保持（主进程 `pluginEmote.ts` 纯函数管理生命周期，卸载仍兜底清除）；命令面板合并展示宿主命令与动作（按「动作 · 类型」分组、多关键词搜索名称/类型/场景/说明、最近使用、悬停显示说明），选中动作后关闭面板由宠物执行——循环动作保持到下次选择或选「待机」，非循环动作播完自动复原；渲染层动作覆盖期间不再被状态机切回基础动作。单测 58 文件 481 例；CDP verify-command-palette 18/18 |
