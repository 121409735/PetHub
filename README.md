# PetHub

长着宠物皮的个人插件工作台：宠物负责入口与情绪，插件负责功能。规格见
[docs/specs/2026-12-17-pethub-首版规格.md](docs/specs/2026-12-17-pethub-首版规格.md)，术语见
[CONTEXT.md](CONTEXT.md)，任务看板见 [TASKS.md](TASKS.md)。

## 环境要求

- Windows（首版只验收 Windows）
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
| `npm run build:icon` | 由 `assets/pet/icon-source.png` 生成 `apps/shell/resources/icon.ico` 与 `icon.png` |
| `npm run build:tray-icon` | 由 `assets/pet/tray-icon-source.png` 生成多尺寸托盘图标 `apps/shell/resources/tray-icon.ico` |
| `npm run build:installer` | 构建并打包 NSIS 安装包（输出 `release/`） |

## 打包与安装

```bash
npm run build:icon       # 素材改了才需要重跑
npm run build:tray-icon  # 托盘图标素材改了才需要重跑
npm run build:installer  # 产物：release/PetHub-Setup-<版本>.exe
```

- 安装包：NSIS 按用户安装（`perMachine: false`），安装向导可改目录，创建桌面与开始菜单快捷方式。
- 免安装目录：`release/win-unpacked/`，可直接运行排查打包问题。
- 打包缓存：`ELECTRON_BUILDER_CACHE` 默认 `D:\Data\electron-builder\cache`；
  下载走 `https://npmmirror.com/mirrors/electron-builder-binaries/`（可用同名环境变量覆盖）。
- 内置插件随包分发到 `安装目录\resources\plugins`；`@pet/plugin-sdk` 与 `@pet/ui` 源码在
  `resources/plugin-sdk`、`resources/ui`，用户插件在运行时由 esbuild 编译，二进制取自
  `resources/app.asar.unpacked`（electron-vite 产物顶部已注入 `ESBUILD_BINARY_PATH`）。
- 当前未做代码签名，首次运行可能出现 SmartScreen 提示，属预期。

### 数据目录

全部运行数据在 `D:\Data\PetHub`：Electron userData（缓存、Local Storage）、`plugins`
（用户插件）、`plugin-storage`（插件存储）、`clipboard-history.json`、`panel-sizes.json`、
`settings.json`、`avatar-state.json`、`avatars`。`%APPDATA%` 与 `%LOCALAPPDATA%` 不写业务数据。

- 备份 / 迁移：退出应用后整体复制 `D:\Data\PetHub`，换机时复制回同一路径即可。
- 卸载：安装包已配置 `deleteAppDataOnUninstall: false`，卸载程序只删安装目录，
  `D:\Data\PetHub` 原样保留；彻底清除时手动删除该目录。

## 调试（VS Code）

`.vscode/launch.json` 提供两套配置：

- **调试主进程（含渲染附加）**：`node` 启动 electron-vite，渲染进程通过 9222 端口可附加
- **调试全部**（compound）：主进程 + 渲染进程一次启动，断点可直接命中

主进程断点设在 `apps/shell/src/main/**`，渲染进程断点设在 `apps/shell/src/renderer/src/**`。

## 存储布局红线（运行数据不落 C 盘）

- 应用运行数据：主进程 `app.setPath('userData', 'D:\\Data\\PetHub')`
- Electron 二进制下载缓存：项目 `.npmrc` 的 `electron_config_cache=D:\Data\electron\cache`
  - `npm install` 的 `postinstall` 会把该值桥接给 Electron 45 的延迟安装脚本并预先落盘（默认走 `https://npmmirror.com/mirrors/electron/` 镜像，可用系统环境变量 `ELECTRON_MIRROR` 覆盖）
- electron-builder 打包缓存（018 使用）：`ELECTRON_BUILDER_CACHE=D:\Data\electron-builder\cache`

## 目录结构

```
PetHub/
├─ apps/shell/            宿主壳（electron-vite：main / preload / renderer）
├─ packages/ui/           @pet/ui 设计 token 与组件库（工单 010 起填充）
├─ packages/plugin-sdk/   @pet/plugin-sdk 插件 API 门面（工单 007 起填充）
├─ plugins/               内置 / 参考插件目录（工单 007 起填充）
├─ assets/pet/            宠物形象素材与样张
├─ docs/                  规格与 ADR
└─ TASKS.md               任务看板
```
