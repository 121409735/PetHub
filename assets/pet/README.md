# 宠物素材生产说明（builtin-atlas）

主参考定稿：`samples/sample-e3-Q版蓝紫旗袍-腿形修正.png`（2026-12-18）。

## 目录

```
assets/pet/
├── samples/            候选样张与 E3 主参考
├── poses/              各姿态抠图前原图（1024×1024 白底）
└── README.md           本文件
```

产出位于 `apps/shell/src/renderer/src/assets/avatars/builtin-atlas/`：
`pet-sheet.png`（1024×1024，4×4 格，每格 256×256）、`pet-atlas.json`、`avatar.json`、`preview.png`。

## 姿态与格位

| 格位 | 姿态文件 | 语义动作 |
|---|---|---|
| 0 | `neutral.png` | idle（同时作为小动作/过渡基准帧） |
| 1 | `walk-a.png` | walk（迈左脚） |
| 2 | `walk-b.png` | walk（迈右脚） |
| 4 | `sleepy-nod.png` | sleepy |
| 8 | `stretch-peak.png` | stretch |
| 9 | `look-side.png` | lookAround 左 |
| 10 | 9 水平翻转 | lookAround 右 |
| 11 | `pet-happy.png` | pet（摸头） |
| 12 | `annoyed.png` | annoyed |
| 13 | `drag-dangle.png` | drag |
| 14 | `work-typing.png` | work |
| 15 | `lie-peek.png` | lie（探头贴面板，尺寸上限 214×170） |

## 生产步骤（可复现重跑）

1. **出图**：ImageGen 以 E3 主参考做图生图，同一角色同一画风的 Q 版约 2 头身蓝紫旗袍少女、纯白背景、无阴影。走路帧以 `neutral.png` 为参考分别生成迈左/右脚两张关键帧，其余姿态沿用 2026-12-22 B+A 翻新产出。
2. **落盘**：原图放入 `assets/pet/poses/`，文件名与上表一致（1024×1024 白底）。
3. **合成图集**：`npm run build:pet-sheet`
   - `scripts/pet-sheet-lib.mjs`：边界洪泛去白底（保留平涂内部高光）、裁边、面积平均缩放（预乘 alpha）、按底边 250 / 中心 128 落位（贴底对齐，锚点 128,256）；
   - 全部帧落位后统一对 RGB 做 12 色就近映射（色板见下），alpha 保持不变；
   - 同时导出 `preview.png`（格位 0 裁切）。
4. **校验**：`npm run check:atlas`（同一逻辑也在单测 `atlas.integrity.test.ts` 执行）
   - 图集尺寸 = `frameWidth × columns`、`frameHeight` 整除高度；
   - 所有动画引用的帧不越界、不透明像素 ≥ 400（防空帧）；
   - 帧水平中心偏离锚点 ≤ 4px，脚底与锚点纵向偏差在 0~10px；
   - 用色全部命中色板且 ≤ 12 色；`avatar.json` 的 actions 映射均指向存在的动画。

## 12 色色板（蓝紫系）

| 色值 | 用途 |
|---|---|
| `#2e2a5a` | 描线 / 深墨（= `--pet-line-strong`） |
| `#423d93` | 深阴影（= `--pet-accent-strong`） |
| `#5c5ab5` | 暗部紫 |
| `#6c5ce7` | 主强调紫（= `--pet-accent`） |
| `#8a86e3` | 中间紫 |
| `#b3acf5` | 亮紫 |
| `#d9d2fc` | 淡紫（= `--pet-accent-soft`） |
| `#ffffff` | 高光 / 眼白 |
| `#fbe9e2` | 肤色亮部 |
| `#f3cbbb` | 肤色中间 |
| `#e8b2a2` | 肤色暗部 |
| `#ee9fae` | 腮红 / 粉 |

色板定义在 `scripts/pet-sheet-lib.mjs` 的 `PALETTE`，UI 强调 token 在 `apps/shell/src/renderer/src/app.css`，改色板时两处一起改。
