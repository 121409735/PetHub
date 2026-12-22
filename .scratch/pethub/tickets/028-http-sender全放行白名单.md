# 028 http-sender 全放行白名单

**Blocked by**: 014

## 目标

纠正工具型插件与网关型插件的白名单语义分野：http-sender 是用户手输地址的调试工具，清单直接声明 `*://*`，不再逐域名弹确认；其余插件仍保持最小权限 + 未声明域名确认。

## 涉及层

- [ ] 插件层：`plugins/http-sender/plugin.json` permissions 改为 `["*://*"]`
- [ ] 测试：httpPolicy 已覆盖全通配匹配；CDP 复测 http-sender 无确认弹窗直接拿到响应

## 验收标准

- 对任意本地/远程域名发请求不再出现「域名访问确认」
- 其他插件未声明域名时仍弹确认，流程不受影响（httpPolicy 单测覆盖）

## 关联

014 反馈、009 白名单设计

## 完成记录（2026-12-22）

- 发现 `*://*` 不带端口只匹配默认端口（本地 3212 仍弹窗），httpPolicy 补端口通配语法 `*://*:*`（port='any'，兼容 IPv6），parsePermission/isHostAllowed 单测补全端口通配；http-sender 清单改 `["*://*:*"]` 后任意域名+端口不再弹确认；verify-http-sender 去掉弹窗步骤并补持久化等待（14/14），verify-panel-resize CDP 10/10；用户人工目视检查通过（2026-12-22），跳过进一步实机验证
