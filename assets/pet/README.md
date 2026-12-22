# 宠物素材生产说明（builtin-atlas）

主参考定稿：`samples/sample-e3-Q版蓝紫旗袍-腿形修正.png`（2026-12-18）。

## 目录

```
assets/pet/
├── samples/            候选样张与 E3 主参考
├── poses/              各姿态抠图前原图（1024×1024 白底）
├── actions.json        动作资产目录（姿态格位 + 动作语义 + 元数据）
└── README.md           本文件
```

产出位于 `apps/shell/src/renderer/src/assets/avatars/builtin-atlas/`：
`pet-sheet.png`（1024×1792，4×7 格，每格 256×256）、`pet-atlas.json`、`avatar.json`、`preview.png`。
图集尺寸、格位、动作帧序列与元数据均由 `actions.json` 驱动，`npm run build:pet-sheet` 一次生成，无需手工改脚本。

## 姿态与格位（4 列 × 7 行，共 28 格）

| 格位 | 姿态文件 | 语义动作 |
|---|---|---|
| 0 | `neutral.png` | idle（同时作为小动作/过渡基准帧） |
| 1 | `walk-a.png` | walk（迈左脚） |
| 2 | `walk-b.png` | walk（迈右脚） |
| 3 | — | 预留空位 |
| 4 | `sleepy-nod.png` | sleepy |
| 5–7 | — | 预留空位 |
| 8 | `stretch-peak.png` | stretch |
| 9 | `look-side.png` | lookAround 左 |
| 10 | 9 水平翻转（`flipH`） | lookAround 右 |
| 11 | `pet-happy.png` | pet（摸头） |
| 12 | `annoyed.png` | annoyed |
| 13 | `drag-dangle.png` | drag |
| 14 | `work-typing.png` | work |
| 15 | `lie-peek.png` | lie（探头贴面板，尺寸上限 214×170） |
| 16 | `eat-bite.png` | eat（捧饭团吃） |
| 17 | `drink-sip.png` | drink（吸管喝饮品） |
| 18 | `cook-stir.png` | cook（围裙翻炒） |
| 19 | `read-book.png` | read（捧书阅读） |
| 20 | `write-note.png` | write（握笔写字） |
| 21 | `music-listen.png` | listenMusic（头戴耳机） |
| 22 | `game-play.png` | playGame（握游戏手柄） |
| 23 | `think-ponder.png` | think（托腮思考） |
| 24 | `celebrate-cheer.png` | celebrate（举手欢呼） |
| 25 | `wave-hello.png` | wave（挥手打招呼） |
| 26 | `heart-love.png` | heart（比心） |
| 27 | `yawn-cover.png` | yawn（捂嘴打哈欠） |

## 动作资产目录（`actions.json`）

`schemaVersion: 1`，顶层四段：

- `types`：动作类型 id → 中文标签，用于分组与面板展示。
- `sheet`：图集元数据——`columns` / `rows` / `frameWidth` / `frameHeight` / `anchor`（128,256）/ `centerX`（落位水平中心 128）/ `footY`（脚底基线 250）/ `defaultFit`（默认缩放上限 244×238）。
- `poses`：姿态表，每项 `{ slot, file, flipH?, fit? }`。`file` 指向 `poses/` 下的原图，`flipH: true` 表示水平翻转复用，`fit` 覆盖默认缩放上限（如 `lie-peek.png`）。
- `actions`：动作表，每项结构统一：

| 字段 | 必填 | 说明 |
|---|---|---|
| `id` | 是 | 语义动作名，**小驼峰**（`listenMusic` / `playGame`），须与 `AvatarAction` 词汇表、`avatar.json` 的 actions 键一致且全局唯一 |
| `name` | 是 | 中文显示名（如「听音乐」） |
| `type` | 是 | 类型 id，须在 `types` 中定义 |
| `scene` | 是 | 适用场景，顿号/逗号分隔的短语（如「音乐播放、摸鱼放松、下午茶」） |
| `description` | 是 | 一句话简要说明画面与动作 |
| `animation` | 是 | 播放定义：`fps`、`loop`、`frames`（格位数组）、`weights?`（与 frames 等长的停留权重） |

类型取值：`base` 基础状态 / `move` 移动 / `interaction` 互动 / `work` 工作 / `daily` 生活 / `study` 学习 / `leisure` 休闲 / `emotion` 情绪 / `social` 社交 / `health` 健康。

命名规范：动作 `id` 用**小驼峰**；姿态文件用**连字符小写**（`eat-bite.png`）；新增动作只改 `actions.json`（加姿态条目 + 动作条目），再同步运行时词汇表即可，不需要改构建脚本。

### 动作一览（23 项）

| id | 名称 | 类型 | 适用场景 | 简要说明 |
|---|---|---|---|---|
| `idle` | 待机 | base | 日常闲置、启动默认 | 自然站姿轻微呼吸起伏，作为所有动作的基准帧 |
| `walk` | 行走 | move | 打开面板走向顶边、插件 emote | 迈左/右脚循环行走，用于吸附面板与行走语义 |
| `sleepy` | 犯困 | base | 深夜（23:00–06:00）待机 | 困倦地点头打盹，呼吸放缓，偶尔回正 |
| `stretch` | 伸懒腰 | base | 长时间待机后的随机小动作 | 双臂上举伸懒腰，停顿后回到站姿 |
| `lookAround` | 东张西望 | base | 长时间待机后的随机小动作 | 左右张望观察四周，带着一点好奇 |
| `tidy` | 整理 | base | 长时间待机后的随机小动作 | 轻轻抖动整理裙摆，理好衣角 |
| `pet` | 摸头 | interaction | 单击宠物 | 被摸头后开心地拍手笑，脸颊泛红 |
| `annoyed` | 不耐烦 | interaction | 连续戳 5 次 | 皱眉甩头，表示被打扰的不耐烦 |
| `drag` | 拖拽 | interaction | 按住拖动宠物 | 被拎起时身体轻轻晃荡 |
| `work` | 工作 | work | 打开插件面板 | 面向面板认真敲键盘工作 |
| `lie` | 趴面板 | work | 面板打开约 0.9 秒后 | 从面板顶边探出半个头偷看 |
| `eat` | 吃东西 | daily | 饭点提醒、下午茶、插件提示用餐 | 双手捧饭团凑到嘴边小口吃，脸颊鼓鼓地咀嚼 |
| `drink` | 喝饮品 | daily | 喝水提醒、奶茶咖啡时间、下午茶 | 双手捧杯用吸管小口啜饮，满足地闭眼 |
| `cook` | 做饭 | daily | 饭点下厨、外卖等待、烹饪计时 | 系着围裙拿锅铲和小煎锅翻炒，锅里冒热气 |
| `read` | 看书 | study | 阅读计时、学习陪伴、睡前读书 | 双手捧书低头阅读，安静专注 |
| `write` | 写字 | study | 记笔记、写周报、待办规划 | 一手握笔一手托本子认真书写 |
| `listenMusic` | 听音乐 | leisure | 音乐播放、摸鱼放松、下午茶 | 戴着头戴式耳机闭眼听歌，随节拍轻轻摇摆 |
| `playGame` | 打游戏 | leisure | 游戏时间、休息放松、周末娱乐 | 双手握着游戏手柄，眼睛发亮地开心游玩 |
| `think` | 思考 | emotion | 等待响应、遇到难题、AI 思考中 | 食指托腮歪头思考，头顶飘着小问号 |
| `celebrate` | 庆祝 | emotion | 任务完成、番茄钟结束、目标达成 | 举起双手欢呼，彩带与星星飘落 |
| `heart` | 比心 | emotion | 感谢、被夸、表达喜欢 | 双手在胸前比出爱心，身旁飘着一颗小爱心 |
| `wave` | 打招呼 | social | 启动问候、上线提示、久别重逢 | 举起一只手左右挥动，笑着打招呼 |
| `yawn` | 打哈欠 | health | 久坐提醒、犯困时刻、午休前后 | 捂嘴打哈欠，眼角带泪花，身体微微后仰 |

**触发方式**：打开命令面板（`Ctrl+K`）即可按名称 / 类型 / 场景 / 说明搜索并触发以上任意动作（分组为「动作 · 类型」）；
循环动作保持到选择下一个动作或「待机」，非循环动作（伸懒腰 / 东张西望 / 整理 / 摸头 / 不耐烦 / 庆祝 / 打哈欠）播完自动回到待机。
插件侧也可用 `pet.emote('<id>', { persist: true })` 触发，动作元数据由 `@pet/plugin-sdk` 的 `AVATAR_ACTION_CATALOG` 提供。

## 生产步骤（可复现重跑）

1. **出图**：ImageGen 以 E3 主参考（`poses/neutral.png`）做图生图，同一角色同一画风的 Q 版约 2 头身蓝紫旗袍少女、纯白背景、无阴影。走路帧以 `neutral.png` 为参考分别生成迈左/右脚两张关键帧；日常动作按上表姿态文件逐一生成。
2. **落盘**：原图放入 `assets/pet/poses/`，文件名与上表一致（1024×1024 白底，连字符小写命名）。
3. **登记**：在 `actions.json` 的 `poses` 增加格位条目、在 `actions` 增加动作条目（`name/type/scene/description/animation` 必填）；同步运行时词汇表 `AvatarAction`（`packages/plugin-sdk/src/index.ts`）、`AVATAR_ACTIONS` / `BUILTIN_AVATAR_MANIFEST.actions`（`apps/shell/src/shared/avatar.ts`）、`avatar.json` 与循环语义（`adapter.ts` 的 `LOOP_ACTIONS`、Live2D `LOOP_SEMANTICS`）。
4. **合成图集**：`npm run build:pet-sheet`
   - 读取 `actions.json`：`scripts/pet-sheet-lib.mjs` 边界洪泛去白底（保留平涂内部高光）、裁边、面积平均缩放（预乘 alpha）、按 `centerX` 128 / `footY` 250 落位（贴底对齐，锚点 128,256），`flipH` 姿态复用翻转；
   - 全部帧落位后统一对 RGB 做 12 色就近映射（色板见下），alpha 保持不变；
   - 同时写出 `pet-atlas.json`（`meta` + `animations` 由 `actions` 映射生成）与 `preview.png`（格位 0 裁切）。
5. **校验**：`npm run check:atlas`（同一逻辑也在单测 `atlas.integrity.test.ts` 执行）
   - 图集尺寸 = `frameWidth × columns`、`frameHeight` 整除高度；`actions.json` 的 `sheet` 元数据与图集一致；
   - 姿态槽位不越界、不重复，姿态文件存在；
   - 动作 `id` 唯一，`name/type/scene/description` 必填且 `type` 已在 `types` 定义；
   - 动作目录与 `pet-atlas.json` 的 `animations` 双向一一对应（`fps/loop/frames/weights` 一致），且与 `avatar.json` 的 actions 映射、运行时 `AVATAR_ACTIONS` 词汇表一致；
   - 所有动画引用的帧不越界、不透明像素 ≥ 400（防空帧）；
   - 帧水平中心偏离锚点 ≤ 4px，脚底与锚点纵向偏差在 0~10px；
   - 用色全部命中色板且 ≤ 12 色。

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

## 职业皮肤（`assets/pet/skins/<id>/`）

同角色换装皮肤：动作骨架、格位、帧序、fps 与内置完全一致，只替换 23 张姿态原图与 12 色色板（9 身份色 + 3 职业色）。

```
assets/pet/skins/
└── pro-office/
    ├── skin.json          # { id, name, version, palette: [12 个色值] }，id 须等于目录名
    └── poses/             # 23 张 1024×1024 白底原图，文件名与内置 poses 一致
```

- 出图：ImageGen 以本皮肤 `poses/neutral.png` 为角色/服装参考（`image1`），以内置同动作姿态 `assets/pet/poses/<file>` 为姿态参考（`image2`），保持同一角色、同一画风与白底；`lie-peek.png` 要求横向边缘线下方完全留白（只探头与双手）。
- 构建：`npm run build:skins`（等价 `node scripts/build-pet-sheet.mjs --all-skins`，单套可用 `--skin <id>`，输出目录可用 `--out <dir>` 覆盖），输出到 `release/skins/<id>/`：`pet-sheet.png`、`preview.png`、`pet-atlas.json`、`avatar.json`（可直接作为用户皮肤包放入 `D:\Data\PetHub\avatars\<id>\`）。
- 校验：`npm run check:skins`（等价 `node scripts/check-pet-atlas.mjs --all-skins`，单套 `--skin <id>`）。色板取该皮肤 `skin.json`；姿态未齐时自动按半成品模式校验（跳过缺姿态的格位，`partial: true` 并在 `pending` 列出待补文件），姿态齐全后按完整规则严格校验。
- 状态：阶段 2 完成——4 套各 23 张（共 92 张）全部落盘，`npm run check:skins` 4/4 严格通过（`partial: false`）；完整包已安装到 `D:\Data\PetHub\avatars\<id>\`（切换器可见可切换，实机验证 19/19）。
- 皮肤色板定义在各皮肤 `skin.json`，`scripts/pet-skin-lib.mjs` 负责加载与合法性校验（id 匹配、12 色以内、`#rrggbb`、不重复）。
