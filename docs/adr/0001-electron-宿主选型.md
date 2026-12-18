# 宿主技术栈选用 Electron + React + TypeScript

2026-12-17 决策。在 Electron、Tauri 2、PySide6/QML 三个候选中，PetHub 宿主选择 Electron + Vite + React + TS。理由：透明置顶窗口与多窗口行为最成熟稳定；插件 UI 用 TSX 编写、热重载体验最好，契合"写个小插件、弹个小面板"的核心体验；生态资料最丰富。代价是安装包约 200MB。

## 备选方案（被否决）

- **Tauri 2**：体积约 10MB，但 Windows 透明窗/多窗口细节坑多，宿主服务层需 Rust 胶水，首版速度慢。
- **PySide6/QML**：贴合用户 Python 偏好（与 DyberPet 同路线），但可爱 UI 组件库用 QML 写成本高，小工具面板开发体验差。

## 后果

- 安装包体积将显著大于 Tauri 方案，个人自用场景接受。
- Python 逻辑不进入宿主核心；用户需要 Python 时通过插件子进程口子（pet.backend.spawn）接入。