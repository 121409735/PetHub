export interface CommandOptions {
  icon?: string
  run: () => void | Promise<void>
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
  error?: { stage: string; message: string }
}

export interface PluginsApi {
  list(): Promise<PluginInfo[]>
  setEnabled(id: string, enabled: boolean): Promise<void>
  reveal(id: string): Promise<void>
  errors(): Promise<PluginErrorInfo[]>
  logs(): Promise<string[]>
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

export interface AvatarInfo {
  id: string
  name: string
  version: string
  renderer: string
  source: 'builtin' | 'user'
  thumbnail?: string
  sizeHint: { width: number; height: number }
  anchor: { x: number; y: number }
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

export interface PanelHost {
  close(): void
  send(action: string, payload?: unknown): void
  toast(message: string): void
  say(message: string): void
  clipboard: ClipboardApi
  storage: StorageApi
  http: HttpApi
  plugins: PluginsApi
  avatar: PanelAvatarApi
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
  ui: UiApi
  say(message: string): void
  emote(action: AvatarAction | null): void
  notify(title: string, body?: string): void
  onPanelMessage(handler: (action: string, payload: unknown) => void): () => void
  on(event: PetEvent, handler: (payload: PetEventPayload) => void): () => void
  http: HttpApi
  storage: StorageApi
  clipboard: ClipboardApi
  hotkey(accelerator: string, handler: () => void): () => void
  plugins: PluginsApi
  avatar: AvatarApi
}

export interface PluginDefinition {
  setup(pet: PetApi): void | Promise<void>
  dispose?(): void | Promise<void>
  panels?: Record<string, PanelComponent>
}

export function definePlugin(definition: PluginDefinition): PluginDefinition {
  return definition
}
