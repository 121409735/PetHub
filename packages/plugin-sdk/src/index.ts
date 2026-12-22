export const SDK_VERSION = '0.2.0'

export interface CommandOptions {
  /** 命令稳定 id（可选）；缺省用注册序号，插件内唯一即可 */
  id?: string
  icon?: string
  /** 分组名（菜单/命令面板展示用） */
  group?: string
  /** 同组排序权重，越小越靠前 */
  order?: number
  run: () => void | Promise<void>
}

export interface CommandInfo {
  id: string
  pluginId: string
  label: string
  icon: string
  group?: string
}

export interface CommandsApi {
  list(): Promise<CommandInfo[]>
  run(id: string): Promise<void>
}

export interface PanelRequest {
  id?: string
  title?: string
  props?: Record<string, unknown>
  width?: number
  height?: number
}

export interface ClipboardEntry {
  id: string
  text: string
  at: number
}

export interface ClipboardApi {
  writeText(text: string): Promise<void>
  readText(): Promise<string>
  history(): Promise<ClipboardEntry[]>
  remove(id: string): Promise<void>
  clear(): Promise<void>
  onChange(listener: (entry: ClipboardEntry) => void): () => void
}

export interface PluginErrorInfo {
  pluginId: string
  stage: 'manifest' | 'compile' | 'load' | 'runtime' | 'panel'
  message: string
  file?: string
  stack?: string
  at: number
}

export type PluginStatus = 'loaded' | 'disabled' | 'error'

export interface PluginInfo {
  id: string
  name: string
  version: string
  icon: string
  builtin: boolean
  protected: boolean
  enabled: boolean
  status: PluginStatus
  commandCount: number
  permissions: string[]
  error?: { stage: string; message: string }
}

export interface PluginTemplateInfo {
  id: string
  name: string
  description: string
}

export interface PluginScaffoldInput {
  id: string
  name: string
  icon?: string
  /** 模板 id，缺省 basic；可用值见 plugins.templates() */
  template?: string
}

export interface PluginScaffoldResult {
  id: string
  dir: string
}

export interface PluginsApi {
  list(): Promise<PluginInfo[]>
  setEnabled(id: string, enabled: boolean): Promise<void>
  reveal(id: string): Promise<void>
  errors(): Promise<PluginErrorInfo[]>
  logs(): Promise<string[]>
  templates(): Promise<PluginTemplateInfo[]>
  /** 按模板在用户插件目录新建插件并热加载 */
  scaffold(input: PluginScaffoldInput): Promise<PluginScaffoldResult>
  /** 选择本地文件夹安装为用户插件；取消返回 null */
  installFromFolder(): Promise<PluginScaffoldResult | null>
}

export type AvatarAction =
  | 'idle'
  | 'sleepy'
  | 'stretch'
  | 'lookAround'
  | 'tidy'
  | 'pet'
  | 'annoyed'
  | 'drag'
  | 'work'
  | 'lie'
  | 'walk'
  | 'eat'
  | 'drink'
  | 'cook'
  | 'read'
  | 'write'
  | 'listenMusic'
  | 'playGame'
  | 'think'
  | 'celebrate'
  | 'heart'
  | 'wave'
  | 'yawn'

export interface AvatarSize {
  width: number
  height: number
}

export interface AvatarAnchor {
  x: number
  y: number
}

export interface AvatarManifest {
  schemaVersion: 1
  id: string
  name: string
  version: string
  renderer: string
  size: AvatarSize
  anchor: AvatarAnchor
  preview?: string
  resources: Record<string, string>
  actions: Partial<Record<AvatarAction, string>>
  hitMask?: string
}

/** 宿主交付给渲染器的画布（结构最小集，避免 SDK 依赖 DOM 类型库） */
export interface AvatarCanvas {
  width: number
  height: number
  style: { width: string; height: string; display: string }
  getContext(contextId: string, options?: unknown): unknown
  getBoundingClientRect(): { width: number; height: number; left: number; top: number }
}

export interface AvatarMountContext {
  canvas: AvatarCanvas
  size: AvatarSize
  dpr: number
  manifest: AvatarManifest
  baseUrl: string | null
  onError(message: string): void
}

export interface AvatarTickResult {
  finished?: boolean
}

export interface AvatarAdapterV0 {
  setAction(action: AvatarAction, opts?: { dropBounce?: boolean }): void
  tick(dtMs: number): AvatarTickResult
  hitTest?(x: number, y: number): boolean
  resize?(size: AvatarSize, dpr: number): void
  dispose(): void
}

export interface AvatarProviderV0 {
  renderer: string
  mount(context: AvatarMountContext): Promise<AvatarAdapterV0>
}

export type AvatarAdapter = AvatarAdapterV0
export type AvatarProvider = AvatarProviderV0

export interface AvatarInfo {
  id: string
  name: string
  version: string
  renderer: string
  source: 'builtin' | 'user'
  thumbnail?: string
  sizeHint: AvatarSize
  anchor: AvatarAnchor
  actions: Partial<Record<AvatarAction, string>>
  available: boolean
  error?: { stage: 'manifest' | 'renderer' | 'load'; message: string }
}

export interface AvatarChangedEvent {
  activeId: string | null
}

export interface AvatarApi {
  list(): Promise<AvatarInfo[]>
  active(): Promise<AvatarInfo | null>
  activate(id: string): Promise<void>
  onChanged(listener: (active: AvatarInfo | null) => void): () => void
}

export interface PanelAvatarApi {
  list(): Promise<AvatarInfo[]>
  active(): Promise<AvatarInfo | null>
  activate(id: string): Promise<void>
  revealFolder(): Promise<void>
  onChanged(listener: (event: AvatarChangedEvent) => void): () => void
}

export type PetEvent = 'panelOpen' | 'panelClose'

export interface PetEventPayload {
  type: PetEvent
  pluginId: string
  panelId: string
}

export type LogLevel = 'info' | 'warn' | 'error'

export interface BusInvokeOptions {
  timeoutMs?: number
}

export type BusHandler = (payload: unknown) => unknown | Promise<unknown>
export type BusListener = (payload: unknown) => void

export interface PetBusApi {
  provide(name: string, handler: BusHandler): () => void
  invoke(name: string, payload?: unknown, options?: BusInvokeOptions): Promise<unknown>
  emit(topic: string, payload?: unknown): void
  on(topic: string, listener: BusListener): () => void
}

export type PanelMessageHandler = (action: string, payload: unknown) => unknown | Promise<unknown>

export interface PanelHost {
  close(): void
  /** 向本插件 setup 的 onPanelMessage 发消息，可等待其返回值（请求-响应） */
  send(action: string, payload?: unknown): Promise<unknown>
  toast(message: string): void
  say(message: string): void
  clipboard: ClipboardApi
  storage: StorageApi
  http: HttpApi
  plugins: PluginsApi
  avatar: PanelAvatarApi
  commands: CommandsApi
}

export interface PanelProps extends PanelHost {
  props: Record<string, unknown>
}

export type PanelComponent = (props: PanelProps) => unknown

export interface UiApi {
  panel(request?: PanelRequest): void
  toast(message: string): void
}

export interface HttpRequestOptions {
  url: string
  method?: string
  headers?: Record<string, string>
  body?: string
  timeoutMs?: number
}

export interface HttpResponse {
  ok: boolean
  status: number
  statusText: string
  headers: Record<string, string>
  body: string
  url: string
  truncated?: boolean
}

export interface HttpApi {
  request(request: string | HttpRequestOptions): Promise<HttpResponse>
}

export interface StorageApi {
  get<T = unknown>(key: string): Promise<T | undefined>
  set(key: string, value: unknown): Promise<void>
  remove(key: string): Promise<void>
}

export interface PetApi {
  command(label: string, options: CommandOptions): void
  commands: CommandsApi
  ui: UiApi
  say(message: string): void
  emote(action: AvatarAction | null): void
  notify(title: string, body?: string): void
  log(level: LogLevel, message: string): void
  onPanelMessage(handler: PanelMessageHandler): () => void
  on(event: PetEvent, handler: (payload: PetEventPayload) => void): () => void
  http: HttpApi
  storage: StorageApi
  clipboard: ClipboardApi
  hotkey(accelerator: string, handler: () => void): () => void
  plugins: PluginsApi
  avatar: AvatarApi
  bus: PetBusApi
}

export interface PluginDefinition {
  setup(pet: PetApi): void | Promise<void>
  dispose?(): void | Promise<void>
  panels?: Record<string, PanelComponent>
}

export function definePlugin(definition: PluginDefinition): PluginDefinition {
  return definition
}
