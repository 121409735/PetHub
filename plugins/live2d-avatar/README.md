# live2d-avatar 插件

为 PetHub 提供 `live2d` 渲染器：在 `plugin.json` 中声明 `renderer: "live2d"` 与 `avatar: "avatar.tsx"`，
宿主编译为 `avatar.js` 后加载到宠物窗，按 `avatar.json` 的 `resources.model` 加载 Cubism 模型，
并把宿主动作语义（`AvatarAction`）映射到 model3.json 的 motion group。

## 目录

- `plugin.json`：渲染器声明（`renderer: "live2d"`、`avatar: "avatar.tsx"`、`permissions: []`）
- `index.ts`：主进程 setup（空，注册渲染器不需要额外权限）
- `avatar.tsx`：浏览器侧 `AvatarProviderV0`，挂载时取运行期 hook 并包装适配器
- `adapter.ts`：`Live2DRuntime` / `Live2DModelHandle` 契约与 `AvatarAdapterV0` 适配器
- `motion.ts`：纯映射逻辑（动作语义 → motion group、`resources.model` → 模型 URL）
- `*.test.ts`：vitest 单测

## 动作映射规则

| 语义 | 行为 |
|---|---|
| 清单 `actions` 中有映射 | 切到对应 motion group；`idle` 与 `drag / work / lie` 循环播放，其余一次性 |
| 未映射且非循环 | 回落到 `actions.idle` |
| 未映射且是循环语义（`drag / work / lie`） | 保持上一动作 |
| `actions.idle` 也缺失 | 保持不动（不抛错） |

`dropBounce` 通过 `setMotion(group, { loop, bounce: true })` 透传给运行时，由运行时决定是否忽略。

## 运行时 hook 契约

仓库离线基线不含 Cubism Core 与 pixi 包，本插件不静态 import 第三方库，而是在宠物窗全局读取运行期注入的
`globalThis.__PET_LIVE2D_RUNTIME__`；未注入时 `mount` 会抛出明确错误，宿主按既有回退流程切回 `builtin-atlas`
并在插件管理器记录错误。

```ts
globalThis.__PET_LIVE2D_RUNTIME__ = {
  async create({ canvas, modelUrl, width, height, dpr }): Promise<{
    // pixi 自带 ticker 关闭，由宿主 tick(dtMs) 调用 update 转发 ticker.update
    setMotion(group: string, options: { loop: boolean; bounce?: boolean }): void
    update(dtMs: number): void
    // 用 SDK drawable 命中（ArtMesh），不读 WebGL 像素
    hitTest(x: number, y: number): boolean
    resize?(width: number, height: number, dpr: number): void
    dispose(): void
  }>
}
```

`modelUrl` 由宿主提供的 `baseUrl`（`pethub-avatar://packs/user/<id>/`）与 `resources.model` 拼接，
模型及其纹理、motion 文件必须留在形象包目录内。

接入真实渲染时，运行期实现需完成：Cubism Core 初始化、加载 model3.json 与纹理（经 `pethub-avatar://`）、
在宿主传入的 canvas 上创建 PIXI.Application（关闭 `autoStart` 与 `ticker`）、实现 `update(dtMs)` /
`hitTest` / `dispose`（销毁 renderer、texture、application 并释放 canvas 以外的资源）。

## 版本锁定

| 组件 | 锁定版本 | 包来源 | 说明 |
|---|---|---|---|
| pixi.js | `6.5.10` | npm `pixi.js@6.5.10` | `pixi-live2d-display@0.4.x` 基于 Pixi 6 API，不要升到 Pixi 7/8 |
| pixi-live2d-display | `0.4.0` | npm `pixi-live2d-display@0.4.0`（Cubism 4 构建） | 支持 Cubism 2.1 与 Cubism 4 模型 |
| Live2D Cubism SDK for Web | `5-r.1`（Cubism Core 5-r.1） | Live2D 官方站点下载（`live2dcubismcore.min.js`） | 闭源二进制，不随本仓库分发 |
| 模型 | Cubism 4（`.moc3`） | 用户形象包 `resources.model` 指向的 `.model3.json` | Cubism 2.1 模型不在支持范围 |

## 授权说明

Live2D Cubism Core 为 Live2D 公司专有软件，使用受 Live2D Proprietary Software License Agreement /
Cubism SDK Release License 约束（含商用收入阈值等条款）。授权合规由使用者自行承担；本仓库只包含插件壳、
映射逻辑与运行时接口，不包含也未重新分发 Cubism Core 或 Live2D SDK 二进制文件。

## 示例形象包（施工图 §5.3）

```
D:\Data\PetHub\avatars\misaki\
  avatar.json                 # renderer: "live2d"，resources.model: "misaki/misaki.model3.json"
  misaki\misaki.model3.json
  misaki\misaki.moc3
  misaki\misaki.2048\texture_00.png
  hit-mask.png
  preview.png
```

## 已知偏差

- 当前开发环境离线，无法安装 pixi.js / pixi-live2d-display 与获取 Cubism Core 二进制，真实模型渲染
  尚未在实机验证；插件骨架、映射逻辑、错误回退链路已通过单测与 CDP（注入假运行时）验证。
- `hitTest` 完全委托 SDK 句柄（ArtMesh 级）；`hit-mask.png` 兜底采样未在本插件实现。
- 未映射语义回 idle 时由适配器立即切回 `Idle`，没有等一次性 motion 播完再回落的播放队列。
