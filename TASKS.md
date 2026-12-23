# TASKS — PetHub 首版任务看板

- 规格：[docs/specs/2026-12-17-pethub-首版规格.md](docs/specs/2026-12-17-pethub-首版规格.md)｜术语：[CONTEXT.md](CONTEXT.md)｜决策：[docs/adr/](docs/adr/)
- 变更记录：[docs/CHANGELOG.md](docs/CHANGELOG.md)｜工单明细：[.scratch/pethub/tickets/](.scratch/pethub/tickets/)（完成记录与偏差写在各自工单内）
- 状态记号：`TODO` / `DOING` / `DONE`
- 当前快照（2026-12-23）：**首版已验收通过并归档**（28 项 = 27 DONE / 1 ARCHIVED）；M0–M2、M2.5、M3（除 020）、M4 主体完成；020 拖入安装暂缓，025 真实 Cubism 渲染未验证、026 拖入安装衔接未做，随首版归档留待后续发展；最近提交 `d814d8b`（021 右键轮盘菜单）+ 归档记录。职业皮肤 4 套完整包已装 `D:\Data\PetHub\avatars`；看板外增量已提交：插件管理器添加插件入口 + http 模板、面板窗多标签页、http-sender JSON 美化与链式请求、翻译插件（MyMemory）。

## 前沿规则

按编号自上而下执行即可；任何时刻，"Blocked by 全部为 DONE"的任务都在前沿，可选择并行开工。单人开发建议顺序执行。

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

## M2.5 体验修整（014 反馈驱动）

| # | 任务 | Blocked by | 状态 |
|---|---|---|---|
| [027](.scratch/pethub/tickets/027-面板可缩放与缩放适配.md) | 面板可缩放（抓手 + 插件声明尺寸 + 记忆）+ Ctrl 滚轮缩放 | 008, 014 | DONE |
| [028](.scratch/pethub/tickets/028-http-sender全放行白名单.md) | http-sender 全放行白名单（工具插件语义） | 014 | DONE |

## 收尾（M2 → 首版验收）

| # | 任务 | Blocked by | 状态 |
|---|---|---|---|
| [017](.scratch/pethub/tickets/017-素材正式化.md) | 素材正式化：以 E3 主参考出七组帧 + 走路帧 | 003, 008 | DONE |
| [018](.scratch/pethub/tickets/018-安装包与打包.md) | electron-builder 安装包 + 缓存红线验证 | 015, 016 | DONE |
| [019](.scratch/pethub/tickets/019-首版验收演练.md) | 首版验收演练（7 天使用 + 新插件计时） | 013,014,015,017,018 | DONE（首版验收通过，演练项免测归档） |

**首版完成判据（D14）**：连续 7 天真实使用 ≥5 天有记录；第 5 个插件 ≤30 分钟弹面板。

## M3 可玩性（验收后推进）

| # | 任务 | Blocked by | 状态 |
|---|---|---|---|
| [020](.scratch/pethub/tickets/020-拖入安装.md) | 拖文件夹到宠物身上即安装 | 012 | ARCHIVED（暂缓） |
| [021](.scratch/pethub/tickets/021-轮盘菜单.md) | 右键轮盘菜单 | 010 | DONE（默认轮盘 + 溢出搜索 + 竖排切换） |
| [022](.scratch/pethub/tickets/022-动画包作为插件.md) | 动画包 / 皮肤作为插件 | 012, 017 | DONE（由 023–026 接管关闭） |

## M4 形象系统（形象可插拔）

规格：[docs/specs/2026-12-22-形象系统施工图.md](docs/specs/2026-12-22-形象系统施工图.md)｜决策：[ADR-0005](docs/adr/0005-形象系统能力进SDK实现进插件.md)

| # | 任务 | Blocked by | 状态 |
|---|---|---|---|
| [023](.scratch/pethub/tickets/023-形象系统A-渲染抽象.md) | 渲染抽象：AvatarAdapter + 内置 atlas 适配器 | 无（前置：形象线收口） | DONE |
| [024](.scratch/pethub/tickets/024-形象系统B-avatar-API与切换器.md) | pet.avatar API + 切换器内置插件 | 023 | DONE |
| [025](.scratch/pethub/tickets/025-形象系统C-Live2D插件.md) | Live2D 渲染插件 | 024 | DONE（真实 Cubism 未验证，归档暂缓） |
| [026](.scratch/pethub/tickets/026-形象系统D-导入与兜底.md) | 形象导入与失败兜底 | 025, 020 | DONE（拖入安装衔接待 020） |

**M4 出口判据（随首版归档暂缓）**：放入一个 Live2D 形象包即可切换使用；切换 10 次内存回落；坏包或缺插件时静默回退内置形象且管理器可见错误；换形象后交互行为与内置形象完全一致。未验证项：025 真实 Cubism 模型渲染、026 拖入安装（依赖 020）。

## 首版归档（2026-12-23）

用户确认首版通过，其余测试项不再执行，项目归档、文件全部保留，后续按发展需要再开：

- 归档范围：源码、测试、文档、工单、安装包 `release/PetHub-Setup-0.1.0.exe`、已安装目录 `D:\App\Tools\PetHub`、运行数据 `D:\Data\PetHub`（含 4 套职业皮肤包）均保留原位，不清理。
- 未做/暂缓：019 的 7 天使用记录与第 5 个插件计时演练；020 拖入安装；025 真实 Cubism 渲染与 10 次切换内存实测；026 拖入安装共用管线。
- 后续若继续：从 020 起优先，021 之后可另开新需求。

## 刻意不做（防止范围膨胀）

多宠物、桌面漫游、数值养成与打工模式、吸附外部窗口、全屏自动避让、插件沙箱隔离、插件市场与自动更新、主题换肤系统、音效系统、LLM 对话、macOS/Linux 适配。

## 相关文档

- 各工单完成记录与偏差：`.scratch/pethub/tickets/`
- 按日期变更时间线：[docs/CHANGELOG.md](docs/CHANGELOG.md)
- 插件作者文档：[docs/插件开发指南.md](docs/插件开发指南.md)
- 文档索引：[docs/README.md](docs/README.md)
