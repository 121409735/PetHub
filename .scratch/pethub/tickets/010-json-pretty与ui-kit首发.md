# 010 json-pretty + UI Kit 首发

**Blocked by**: 008, 009

## 目标

右键菜单点"美化 JSON"，粘贴文本一键美化/压缩并可复制结果；界面全部由统一可爱组件搭建。

## 涉及层

- [ ] UI Kit 层：设计 token（CSS 变量：底色、强调色、圆角、阴影、间距、字体）、Panel / Button / Textarea / Toast 四件、逃生舱自定义区域组件、像素字体接入
- [ ] 插件层：json-pretty（美化、压缩、复制、非法 JSON 可读错误 + `pet.say` 反馈）
- [ ] 主进程层：剪贴板写入 API 补全
- [ ] 测试：Kit 组件渲染与交互（testing-library）、JSON 解析边界用例、插件契约用 mock host 验证

## 验收标准

- 合法 JSON 美化后缩进正确，可一键复制；非法 JSON 显示人话错误且宠物有反馈表现
- 改一个 token 变量即可整体换强调色（验证配色联动）
- 逃生舱区域能写自定义 HTML/CSS 且不影响其余组件风格
- json-pretty 全程只使用 pet API 与 @pet/ui，无宿主内部引用
- 面板视觉与宠物形象协调（截图存档备查）

## 关联

US-16、US-30；ADR-0003；刻意与插件绑成一片，避免造无用组件