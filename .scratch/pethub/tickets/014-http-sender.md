# 014 http-sender

**Blocked by**: 009, 010

## 目标

在面板里填写 method / URL / headers / body 发送请求，看到状态码与响应内容。

## 涉及层

- [ ] 插件层：请求表单（URL、method 选择、headers 键值增删、body 编辑）、发送态、响应视图（状态码、耗时、响应体、大响应截断提示）
- [ ] UI Kit 层：补 Input / Select / Switch / Tabs / Progress
- [ ] 主进程层：超时控制、错误形态（DNS/拒绝/超时/非 2xx）区分
- [ ] 测试：表单序列化、超时与错误展示、上次填写内容记忆、白名单联动

## 验收标准

- 对本地起的回显服务发 POST，正确显示状态码与响应体
- 请求不存在的域名/超时/返回 500，三种错误形态显示不同且可读
- headers 可增删改，body 支持 JSON 文本
- 重新打开面板时保留上次填写内容
- 未声明域名走 009 的确认流程，不出现绕过

## 关联

US-18、US-31

## 完成记录（2026-12-22）

- Kit 新增 Input/Select/Switch/Tabs/Progress（点阵风 token + SSR 单测）；面板侧新增 `http.request` 能力（SDK `PanelHost.http` → preload `panelHttpRequest` → 主进程按面板所属插件 id 取 permissions 走 009 同一 httpService，域名确认弹窗复用、无旁路）；httpService 网络错误归一为可读中文（域名解析失败/连接被拒绝/连接被重置/建立连接超时/网络不可达/证书校验失败，保留原始错误码）；http-sender 插件（方法+URL+headers 增删改+JSON body+超时+记住填写开关、发送中进度条按超时逼近、响应状态徽标/耗时/字节/响应体与响应头 Tabs、2 万字符截断提示；表单快照存插件存储、脏数据清洗、IPC 包装前缀剥离）；CDP 14/14（确认弹窗后 POST 回显 200 与 body 往返、header 增删改参与请求、超时/连接拒绝/域名解析三种错误可读、500 显示状态码与响应体、重开面板保留填写）
