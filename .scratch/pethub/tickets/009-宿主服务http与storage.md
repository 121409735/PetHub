# 009 宿主服务：HTTP 白名单与 storage 隔离

**Blocked by**: 007

## 目标

demo 插件能通过 `pet.http` 请求外部 API（未声明域名弹一次确认），并用 `pet.storage` 按插件隔离保存数据。

## 涉及层

- [x] 主进程层：请求代理（绕开 CORS、超时、错误形态）、permissions 域名校验、未声明域名的确认对话框与本会话记住、storage 按插件 id 分文件读写与损坏兜底
- [x] SDK 层：`pet.http.request / pet.storage.get,set,remove`、清单 `permissions` 字段类型
- [x] 渲染层：域名确认对话框（走 @pet/ui 或临时宿主组件，记录到 010 统一）
- [x] 测试：白名单判定（精确/子域/通配策略）、确认流程、storage 越权尝试、损坏 JSON 文件回退

## 验收标准

- 已声明域名请求直接成功，无 CORS 报错
- 未声明域名首次请求弹出确认，允许后本会话不再重复询问
- A 插件无法读取 B 插件的 storage 键空间
- storage 文件落在 `D:\Data\PetHub` 下；手工写坏 JSON 后宿主不崩且可重置

## 关联

US-18、US-19；D8；测试接缝 3

## 实际偏差（2026-12-21）

- 确认对话框：首版未走渲染层与 @pet/ui（010 才出组件，且请求常发生在 `setup()`/命令阶段，此刻面板窗不一定存在），改用 Electron 原生 `dialog.showMessageBox`，挂在面板窗或宠物窗上（无窗时无 owner），按钮「允许本次会话」（默认）/「拒绝」（取消），在 `main/index.ts` 的 `confirmDomainAccess(pluginId, origin)` 中实现并作为 `confirmDomain` 注入 HTTP 服务；后续要用 @pet/ui 确认框时只替换这一个函数
- 权限语法（`services/httpPolicy.ts` 纯函数）：`scheme://host[:port]`，`scheme ∈ http/https/*`，`host` 为精确域名、`*.example.com` 子域通配（匹配任意层级子域，不匹配裸域与相似域名）或 `*`；省略端口只匹配该协议默认端口（80/443），非法条目忽略；请求 URL 只接受 http/https，其他协议拒绝。导出 `parsePermission / normalizeRequestUrl / isHostAllowed`
- HTTP 服务（`services/httpService.ts`）：`createHttpService({ fetchImpl, confirmDomain, defaultTimeoutMs, maxTimeoutMs })`，主进程以 `net.fetch` 代理；method 限 GET/POST/PUT/PATCH/DELETE/HEAD/OPTIONS（默认 GET），headers 值必须字符串、body 必须字符串、timeoutMs 默认 10s 且钳制在 1s~60s；返回 `{ ok, status, statusText, headers, body, url }`，4xx/5xx 照常返回，网络错误/超时抛 `请求失败：…` / `请求超时（Nms）：origin`（附 cause）；未声明域名确认结果按 `pluginId+origin` 存内存 Set（本会话有效，重启清空），同域名并发确认去重只弹一次，确认抛错按拒绝；跟随重定向后校验最终 URL 域名（未授权报 `域名未授权：origin`，不触发二次确认）
- Storage 服务（`services/storage.ts`）：`createPluginStorage({ baseDir, log })` 落在 `D:\Data\PetHub\plugin-storage\<pluginId>.json`（扁平 `{ [key]: value }`），pluginId 走 `/^[a-z0-9][a-z0-9-]*$/` 校验防路径穿越，key 非空，value 在调用时 JSON 往返快照（不可序列化抛错）；读取时 ENOENT 返回空、JSON 解析失败或非对象按空处理并记 `[storage] … 损坏/不是对象` 日志，下次写入覆盖恢复；写入 `mkdir` + 临时文件 + `rename` 原子替换，同一 pluginId 的操作走 Promise 串行队列；`get/set/remove` 均为 async，校验失败以 rejection 返回
- SDK（`packages/plugin-sdk`）：增 `HttpRequestOptions / HttpResponse / HttpApi / StorageApi`，`PetApi` 增 `http / storage`；`pet.http.request` 接受 url 字符串或请求对象，`pet.storage.get<T>(key) / set(key, value) / remove(key)`；`plugin.json` 的 `permissions: string[]` 形态不变
- 接线：`loader.ts` 增 `PluginServices { http, storage }` 注入 `LoadOptions.services`（未注入时默认返回 `宿主未提供 http/storage 服务` 拒绝），`createPetApi` 绑定 `manifest.id` 与 `manifest.permissions`，插件无法自报其他 id 越权；`main/index.ts` 在 `whenReady` 创建 httpService（`net.fetch` + `confirmDomainAccess`）与 pluginStorage（`PLUGIN_STORAGE_DIR`）传给 `loadPlugins`
- 测试：新增 `services/httpPolicy.test.ts`(8)、`services/httpService.test.ts`(11)、`services/storage.test.ts`(6)，fixture `apps/shell/tests/fixtures/plugins-http/http-demo/` 并在 `loader.test.ts` 增 2 例（服务绑定与未注入报错）；全套 25 文件 192 例通过，typecheck / lint / format:check 通过
- 实测（CDP + 本地两个 HTTP 服务 18765/18766 + 临时插件 http-demo(permissions: http://127.0.0.1:18765) / http-demo2）：已声明域名请求直接成功 toast「已声明 200 hello from 18765」；未声明域名 18766 首次弹原生确认框（截图 `.scratch/pethub/shots/009-domain-confirm.png`），点「允许本次会话」后 toast「未声明 200 hello from 18766」，再次请求直接成功不再弹框；重启 dev 后再次请求重新弹框，点「拒绝」toast「未声明失败 已拒绝访问域名 http://127.0.0.1:18766」；storage 两插件各写 `counter` 落在 `plugin-storage/http-demo.json` 与 `http-demo2.json` 互不可见；手工把 http-demo.json 改成 `{bad json` 后读取 toast「读到 undefined」宿主不崩，再写数据文件恢复合法 JSON。验证后临时插件、测试服务与脚本已清理
- 待人工目视：原生确认框文案与按钮观感；010 若做 @pet/ui 确认框再替换
- 已知边界：重定向为跟随后再校验最终域名（中间跳转不拦截）；响应体一次性读入内存无大小上限、仅文本不处理二进制；会话授权仅在当前进程内存；`pet.http / pet.storage` 仅插件主进程侧（`setup`/命令）可用，面板组件不可直接调用