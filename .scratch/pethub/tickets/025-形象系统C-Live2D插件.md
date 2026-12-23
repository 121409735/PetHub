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

## 完成记录（2026-12-22）

- 离线无法安装 pixi.js / pixi-live2d-display 与 Cubism Core，插件不静态引第三方包，改为运行期 hook `globalThis.__PET_LIVE2D_RUNTIME__`（契约与版本锁定写进 `plugins/live2d-avatar/README.md`：pixi.js 6.5.10 + pixi-live2d-display 0.4.0 + Cubism Web SDK 5-r.1；授权由使用者承担）；未注入时 mount 明确报错→宿主回退内置并在管理器可见；动作映射纯函数（idle/drag/work/lie 循环、未映射非循环回 idle 且已 idle 不重复切、循环语义缺失保持上一动作、idle 缺失保持不动）、dropBounce 透传；`hitMask` 兜底未实现（hitTest 全委托 SDK 句柄）；真实 Cubism 渲染未验证，CDP 注入假运行时 19/19（模型 URL 解析、180×220 尺寸与 dpr、映射、摸头与透明区穿透、dispose 配对、10 次往返 create/dispose 各 10）
- 遗留：真实 Cubism 模型渲染待联网接入运行时后实机验证（含 10 次切换内存与 hitMask 采样）

## 归档记录（2026-12-23）

- 随首版归档，不再补测真实 Cubism 渲染与 10 次切换内存；插件实现与假运行时 CDP 19/19 记录保留，后续需要时按遗留项继续验证。
