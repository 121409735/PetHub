# PetHub

长着宠物皮的个人插件工作台：宠物负责入口与情绪，插件负责功能。规格见
[docs/specs/2026-12-17-pethub-首版规格.md](docs/specs/2026-12-17-pethub-首版规格.md)，术语见
[CONTEXT.md](CONTEXT.md)，任务看板见 [TASKS.md](TASKS.md)，文档索引见
[docs/README.md](docs/README.md)。内置命令面板可用 `Ctrl+K` 唤出（除插件命令外，还可按名称 / 类型 / 场景搜索并触发宠物动作），插件之间通过宿主能力总线
（`pet.bus`）通信。

## 环境要求

- Windows（首版验收）或 macOS（安装包需在 macOS 上构建）
- Node.js ≥ 22.12（本机 v26）

## 常用命令

在仓库根目录执行：

| 命令 | 作用 |
|---|---|
| `npm install` | 安装全部 workspace 依赖（Electron 二进制缓存自动落在 `D:\Data\electron\cache`） |
| `npm run dev` | electron-vite 启动宿主壳窗口（HMR） |
| `npm test` | vitest 跑全部用例 |
| `npm run typecheck` | 主进程 / 渲染进程两套 tsconfig 类型检查 |
| `npm run lint` | ESLint 检查 |
| `npm run format:check` | Prettier 格式检查（`npm run format` 自动修复） |
| `npm run build` | electron-vite 生产构建（输出 `apps/shell/out`） |
| `npm run build:icon` | 由 `assets/pet/icon-source.png` 生成 `icon.ico`、`icon.png` 与 macOS `icon.icns` |
| `npm run build:tray-icon` | 由 `assets/pet/tray-icon-source.png` 生成 `tray-icon.ico` 与 macOS 模板图标 `tray-iconTemplate*.png` |
| `npm run build:installer` | 在 Windows 上构建并打包 NSIS 安装包（输出 `release/`） |
| `npm run build:installer:mac` | 在 macOS 上构建 dmg 与 zip 安装包（x64 + arm64，输出 `release/`） |
| `npm run new-plugin -- <id>` | 生成插件脚手架（默认落 `D:\Data\PetHub\plugins`，`--builtin` 落 `plugins/`，`--template basic\|http` 选模板） |
| `npm run build:pet-sheet` | 读取 `assets/pet/actions.json` 合成宠物图集、图集清单与预览图 |
| `npm run check:atlas` | 校验图集帧、锚点、色板与动作目录一致性 |

## 打包与安装

`npm run build:installer` 产出 `release/PetHub-Setup-<版本>.exe`；素材有改动先跑 `build:icon` / `build:tray-icon`。

- 安装包：NSIS 按用户安装（`perMachine: false`），安装向导可改目录，创建桌面与开始菜单快捷方式。
- 免安装目录：`release/win-unpacked/`，可直接运行排查打包问题。
- 打包缓存：Windows 上 `ELECTRON_BUILDER_CACHE` 默认 `D:\Data\electron-builder\cache`，macOS 上默认
  `~/Library/Caches/electron-builder`；下载走
  `https://npmmirror.com/mirrors/electron-builder-binaries/`（可用同名环境变量覆盖）。
- 内置插件随包分发到 `安装目录\resources\plugins`；插件模板在 `resources/templates`；`@pet/plugin-sdk` 与 `@pet/ui` 源码在
  `resources/plugin-sdk`、`resources/ui`，用户插件在运行时由 esbuild 编译，二进制取自
  `resources/app.asar.unpacked`（electron-vite 产物顶部已注入 `ESBUILD_BINARY_PATH`）。
- 当前未做代码签名，首次运行可能出现 SmartScreen 提示，属预期。

### macOS 安装包

macOS 安装包（`.dmg` 安装镜像 + `.zip`，同时构建 x64 与 arm64）需在 macOS 上打包，Windows 无法直接生成 dmg。

- 本地构建（macOS，Node.js ≥ 22.12）：`npm ci && npm run build:installer:mac`，产物输出到
  `release/PetHub-<版本>-<arch>.dmg` 与 `release/PetHub-<版本>-<arch>.zip`。
- 没有 Mac 时：使用 GitHub Actions 工作流 [`.github/workflows/release-mac.yml`](.github/workflows/release-mac.yml)
  （Actions 页手动运行「Release macOS」，或推送 `v*` tag），从 `PetHub-macOS` artifact 下载 dmg/zip。
- 图标：`npm run build:icon` 同时生成 `icon.ico` / `icon.icns`；`npm run build:tray-icon` 同步生成
  macOS 菜单栏模板图标 `tray-iconTemplate.png` 与 `tray-iconTemplate@2x.png`。
- 当前未配置 Apple Developer ID 签名与公证：从网络下载的 app 可能被 Gatekeeper 拦截，首次打开可右键 → 打开，
  或执行 `xattr -dr com.apple.quarantine /Applications/PetHub.app`。
- 数据目录：macOS 无 D 盘，默认落在 `~/PetHubData`（可用 `PETHUB_HOME` 覆盖）；项目 `.npmrc` 的 Windows
  下载缓存路径仅在 Windows 生效，macOS 上自动使用 Electron 默认缓存目录（CI 工作流用 `electron_config_cache`
  指到 runner 临时目录）。

### 数据目录

默认全部运行数据在 `D:\Data\PetHub`：Electron userData（缓存、Local Storage）、`plugins`
（用户插件）、`plugin-storage`（插件存储，单插件上限 1MB）、`clipboard-history.json`、`panel-sizes.json`、
`settings.json`、`avatar-state.json`、`avatars`、`logs/plugin.log`（插件日志，1MB 轮转）。

- 目录解析顺序：环境变量 `PETHUB_HOME` → 本机存在 D 盘时 `D:\Data\PetHub` → 无 D 盘时回退到
  `<用户目录>\PetHubData`；首选目录不可创建时启动会回退到 Electron `appData\PetHub` 并打印原因。
  正常路径不写 `%APPDATA%` / `%LOCALAPPDATA%`。
- 备份 / 迁移：退出应用后整体复制数据目录，换机时复制回同一路径（或设置 `PETHUB_HOME`）即可。
- 卸载：安装包已配置 `deleteAppDataOnUninstall: false`，卸载程序只删安装目录，数据目录原样保留；
  彻底清除时手动删除该目录。
- 单实例：重复启动会被单实例锁拦下，第二个进程退出并唤回已有宠物。
- Electron 下载缓存：项目 `.npmrc` 的 `electron_config_cache=D:\Data\electron\cache`；`npm install`
  的 `postinstall` 会桥接给 Electron 45 延迟安装脚本（默认走 `https://npmmirror.com/mirrors/electron/`，
  可用系统环境变量 `ELECTRON_MIRROR` 覆盖）。

## 调试（VS Code）

`.vscode/launch.json` 提供四个配置：启动 dev（主进程 5858 / 渲染 9222）、附加主进程（5858）、
附加渲染进程（9222）、调试全部（compound）。主进程断点设在 `apps/shell/src/main/**`，渲染进程断点设在
`apps/shell/src/renderer/src/**`。

## 目录结构

```
PetHub/
├─ apps/shell/            宿主壳（electron-vite：main / preload / renderer）
├─ packages/ui/           @pet/ui 设计 token 与组件库
├─ packages/plugin-sdk/   @pet/plugin-sdk 插件 API 门面与契约类型
├─ plugins/               内置 / 参考插件目录（含插件管理器、命令面板、形象切换器、Live2D 渲染器）
├─ templates/plugin/      插件脚手架模板（basic；plugin-http/ 为 HTTP 模板）
├─ scripts/               脚手架、图集/图标与安装包构建脚本
├─ assets/pet/            宠物形象素材与样张
├─ docs/                  索引、ADR、规格、插件开发指南、CHANGELOG 与 archive/
├─ .scratch/pethub/       工单明细与 CDP 验收脚本（手动执行）
└─ TASKS.md               任务看板
```
