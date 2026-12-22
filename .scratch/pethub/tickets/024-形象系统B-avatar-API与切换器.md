# 024 （M4）形象系统 B：pet.avatar API 与切换器

**Blocked by**: 023

## 目标

SDK v0.2 增加 `pet.avatar`（register/list/active/activate/onChanged）；主进程负责形象目录扫描（内置 + `D:\Data\PetHub\avatars`）、激活持久化（`avatar-state.json`）与新 IPC；内置 atlas 形象包装为 protected 内置 provider；形象切换器作为内置插件（最小版：列表 + 应用）只用公共 API 写成。

## 涉及层

- [ ] SDK 层：`AvatarInfo / AvatarAdapter / AvatarProvider / AvatarApi` 按施工图 §4 落地；`activate` 需 `permissions` 含 `"avatar"`
- [ ] 主进程层：`main/avatar/*` 目录扫描与 manifest 校验（未知字段忽略、路径穿越拒绝）、激活持久化与损坏回退、IPC（`avatar:list/activate/apply/applied/failed/report-renderers/changed`）
- [ ] 渲染层：激活流程——销毁旧 adapter 与旧 canvas → 新建 canvas → `mount()` → 成功/失败回报；`sizeHint` 变化触发布局重算（钳制 64–512）
- [ ] 插件层：`plugins/avatar-switcher`（内置、面板选形象并应用）；内置 atlas provider（protected）
- [ ] 测试：manifest 校验（含穿越路径）、激活失败回退、持久化损坏回退、renderer 缺失时 `available:false`

## 验收标准

1. 切换器面板列出全部形象（内置 + 用户目录），应用后即时生效、重启保留；无可用 renderer 的形象置灰并提示缺失插件。
2. 挂载失败/超时 5s → 静默回退 `builtin-atlas`，错误进插件管理器，宠物窗不崩。
3. 任意插件未声明 `"avatar"` 权限调用 `activate` 被 reject；`list/onChanged` 不需要权限。
4. 换形象后待机/摸头/连戳/拖拽/面板吸附 lie/气泡行为完全一致。
5. 切换器全部界面由 `@pet/ui` + 公共 API 构成，宿主无后门。

## 关联

施工图 §4/§5.1/§8；ADR-0005；上游 023，下游 025