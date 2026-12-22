# 025 （M4）形象系统 C：Live2D 渲染插件

**Blocked by**: 024

## 目标

`live2d` renderer 以普通插件形态提供：注册 `AvatarProvider`，加载 `avatar.json`（`renderer: "live2d"`，`resources.model` 指向 model3.json），动作语义映射到 motion group / expression，SDK drawable 命中，`tick` 转发驱动 pixi，Cubism Core 随插件分发。

## 涉及层

- [ ] 插件层：`plugins/live2d-avatar`（provider 注册 + 适配器实现）
- [ ] 渲染层：Cubism Web SDK + pixi-live2d-display 挂载宿主交付 canvas；pixi 关闭自带 ticker，由 `tick(dtMs)` 驱动
- [ ] 参数层：呼吸/眨眼自动更新；视线跟随鼠标（可选增强）；LipSync 不在本阶段
- [ ] 文档：插件 README 锁定「Pixi 版本 + Cubism Core 版本 + 包来源」，注明 Cubism 授权条款由使用者承担
- [ ] 测试：示例形象包加载、动作缺失回 idle、坏模型回退、卸载优先（热重载先 dispose）

## 验收标准

1. 示例包（施工图 §5.3）放入 `D:\Data\PetHub\avatars\` 后出现在切换器，应用成功，idle 呼吸/眨眼正常。
2. `pet`/`annoyed`/`sleepy`/`work` 映射生效；未映射语义回 idle，循环语义（drag/work/lie）缺失时保持上一动作。
3. 点击命中走 SDK drawable；透明区穿透不受影响。
4. 模型损坏/纹理缺失 → 回退 `builtin-atlas` + 管理器可见错误。
5. 在 Live2D 与内置形象间切换 10 次，renderer 内存回落不持续增长（承接 022 验收）。

## 关联

施工图 §4.4/§5.3；ADR-0005；承 022 验收项；下游 026