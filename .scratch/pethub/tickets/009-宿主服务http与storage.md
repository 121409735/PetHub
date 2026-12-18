# 009 宿主服务：HTTP 白名单与 storage 隔离

**Blocked by**: 007

## 目标

demo 插件能通过 `pet.http` 请求外部 API（未声明域名弹一次确认），并用 `pet.storage` 按插件隔离保存数据。

## 涉及层

- [ ] 主进程层：请求代理（绕开 CORS、超时、错误形态）、permissions 域名校验、未声明域名的确认对话框与本会话记住、storage 按插件 id 分文件读写与损坏兜底
- [ ] SDK 层：`pet.http.request / pet.storage.get,set,remove`、清单 `permissions` 字段类型
- [ ] 渲染层：域名确认对话框（走 @pet/ui 或临时宿主组件，记录到 010 统一）
- [ ] 测试：白名单判定（精确/子域/通配策略）、确认流程、storage 越权尝试、损坏 JSON 文件回退

## 验收标准

- 已声明域名请求直接成功，无 CORS 报错
- 未声明域名首次请求弹出确认，允许后本会话不再重复询问
- A 插件无法读取 B 插件的 storage 键空间
- storage 文件落在 `D:\Data\PetHub` 下；手工写坏 JSON 后宿主不崩且可重置

## 关联

US-18、US-19；D8；测试接缝 3