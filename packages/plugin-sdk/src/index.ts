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

export interface EmoteOptions {
  /**
   * true 时宿主不会在面板关闭时自动复原该姿态，
   * 需由插件调用 `pet.emote(null)` 或卸载插件时清除（命令面板触发动作使用）
   */
  persist?: boolean
}

/** 动作类型 id → 中文标签（与 assets/pet/actions.json 的 types 一致） */
export const AVATAR_ACTION_TYPES = {
  base: '基础状态',
  move: '移动',
  interaction: '互动',
  work: '工作',
  daily: '生活',
  study: '学习',
  leisure: '休闲',
  emotion: '情绪',
  social: '社交',
  health: '健康',
} as const

export type AvatarActionType = keyof typeof AVATAR_ACTION_TYPES

export interface AvatarActionInfo {
  id: AvatarAction
  /** 中文显示名 */
  name: string
  type: AvatarActionType
  /** 适用场景 */
  scene: string
  /** 简要说明 */
  description: string
  /** 是否循环播放；非循环动作播完即停在末帧，需要调用方自行复原 */
  loop: boolean
  /** 一个完整播放周期的时长（毫秒），由帧数与 fps 决定 */
  durationMs: number
}

/**
 * 运行时动作目录（与 assets/pet/actions.json 同步维护，由 atlas.integrity.test.ts 校验一致）。
 * 插件可用它列出 / 校验动作元数据，命令面板据此展示动作列表。
 */
export const AVATAR_ACTION_CATALOG: readonly AvatarActionInfo[] = [
  {
    id: 'idle',
    name: '待机',
    type: 'base',
    scene: '日常闲置、启动默认',
    description: '自然站姿轻微呼吸起伏，作为所有动作的基准帧。',
    loop: true,
    durationMs: 250,
  },
  {
    id: 'walk',
    name: '行走',
    type: 'move',
    scene: '打开面板走向顶边、插件 emote',
    description: '迈左/右脚循环行走，用于吸附面板与行走语义。',
    loop: true,
    durationMs: 500,
  },
  {
    id: 'sleepy',
    name: '犯困',
    type: 'base',
    scene: '深夜（23:00–06:00）待机',
    description: '困倦地点头打盹，呼吸放缓，偶尔回正。',
    loop: true,
    durationMs: 2500,
  },
  {
    id: 'stretch',
    name: '伸懒腰',
    type: 'base',
    scene: '长时间待机后的随机小动作',
    description: '双臂上举伸懒腰，停顿后回到站姿。',
    loop: false,
    durationMs: 1500,
  },
  {
    id: 'lookAround',
    name: '东张西望',
    type: 'base',
    scene: '长时间待机后的随机小动作',
    description: '左右张望观察四周，带着一点好奇。',
    loop: false,
    durationMs: 1800,
  },
  {
    id: 'tidy',
    name: '整理',
    type: 'base',
    scene: '长时间待机后的随机小动作',
    description: '轻轻抖动整理裙摆，理好衣角。',
    loop: false,
    durationMs: 1400,
  },
  {
    id: 'pet',
    name: '摸头',
    type: 'interaction',
    scene: '单击宠物',
    description: '被摸头后开心地拍手笑，脸颊泛红。',
    loop: false,
    durationMs: 1200,
  },
  {
    id: 'annoyed',
    name: '不耐烦',
    type: 'interaction',
    scene: '连续戳 5 次',
    description: '皱眉甩头，表示被打扰的不耐烦。',
    loop: false,
    durationMs: 900,
  },
  {
    id: 'drag',
    name: '拖拽',
    type: 'interaction',
    scene: '按住拖动宠物',
    description: '被拎起时身体轻轻晃荡。',
    loop: true,
    durationMs: 500,
  },
  {
    id: 'work',
    name: '工作',
    type: 'work',
    scene: '打开插件面板',
    description: '面向面板认真敲键盘工作。',
    loop: true,
    durationMs: 500,
  },
  {
    id: 'lie',
    name: '趴面板',
    type: 'work',
    scene: '面板打开约 0.9 秒后',
    description: '从面板顶边探出半个头偷看。',
    loop: true,
    durationMs: 500,
  },
  {
    id: 'eat',
    name: '吃东西',
    type: 'daily',
    scene: '饭点提醒、下午茶、插件提示用餐',
    description: '双手捧饭团凑到嘴边小口吃，脸颊鼓鼓地咀嚼。',
    loop: true,
    durationMs: 1000,
  },
  {
    id: 'drink',
    name: '喝饮品',
    type: 'daily',
    scene: '喝水提醒、奶茶咖啡时间、下午茶',
    description: '双手捧杯用吸管小口啜饮，满足地闭眼。',
    loop: true,
    durationMs: 1200,
  },
  {
    id: 'cook',
    name: '做饭',
    type: 'daily',
    scene: '饭点下厨、外卖等待、烹饪计时',
    description: '系着围裙拿锅铲和小煎锅翻炒，锅里冒热气。',
    loop: true,
    durationMs: 1200,
  },
  {
    id: 'read',
    name: '看书',
    type: 'study',
    scene: '阅读计时、学习陪伴、睡前读书',
    description: '双手捧书低头阅读，安静专注。',
    loop: true,
    durationMs: 500,
  },
  {
    id: 'write',
    name: '写字',
    type: 'study',
    scene: '记笔记、写周报、待办规划',
    description: '一手握笔一手托本子认真书写。',
    loop: true,
    durationMs: 500,
  },
  {
    id: 'listenMusic',
    name: '听音乐',
    type: 'leisure',
    scene: '音乐播放、摸鱼放松、下午茶',
    description: '戴着头戴式耳机闭眼听歌，随节拍轻轻摇摆。',
    loop: true,
    durationMs: 500,
  },
  {
    id: 'playGame',
    name: '打游戏',
    type: 'leisure',
    scene: '游戏时间、休息放松、周末娱乐',
    description: '双手握着游戏手柄，眼睛发亮地开心游玩。',
    loop: true,
    durationMs: 500,
  },
  {
    id: 'think',
    name: '思考',
    type: 'emotion',
    scene: '等待响应、遇到难题、AI 思考中',
    description: '食指托腮歪头思考，头顶飘着小问号。',
    loop: true,
    durationMs: 500,
  },
  {
    id: 'celebrate',
    name: '庆祝',
    type: 'emotion',
    scene: '任务完成、番茄钟结束、目标达成',
    description: '举起双手欢呼，彩带与星星飘落。',
    loop: false,
    durationMs: 1200,
  },
  {
    id: 'heart',
    name: '比心',
    type: 'emotion',
    scene: '感谢、被夸、表达喜欢',
    description: '双手在胸前比出爱心，身旁飘着一颗小爱心。',
    loop: true,
    durationMs: 1200,
  },
  {
    id: 'wave',
    name: '打招呼',
    type: 'social',
    scene: '启动问候、上线提示、久别重逢',
    description: '举起一只手左右挥动，笑着打招呼。',
    loop: true,
    durationMs: 800,
  },
  {
    id: 'yawn',
    name: '打哈欠',
    type: 'health',
    scene: '久坐提醒、犯困时刻、午休前后',
    description: '捂嘴打哈欠，眼角带泪花，身体微微后仰。',
    loop: false,
    durationMs: 1200,
  },
]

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
  emote(action: AvatarAction | null, options?: EmoteOptions): void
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
