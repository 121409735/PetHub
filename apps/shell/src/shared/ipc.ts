import type { AvatarAction, AvatarManifest } from './avatar'
import type { PluginScaffoldInput, PluginScaffoldResult, PluginTemplateInfo } from '@pet/plugin-sdk'

export type { PluginScaffoldInput, PluginScaffoldResult, PluginTemplateInfo }

export const PET_SIZE = 128
export const BUBBLE_SIZE = { width: 200, height: 56 } as const
export const CONTEXT_MENU_SIZE = { width: 176, height: 156 } as const
export const PANEL_SIZE = { width: 360, height: 420 } as const
export const PANEL_MIN_SIZE = { width: 360, height: 260 } as const
export const PANEL_MAX_SIZE = { width: 720, height: 900 } as const
export const PANEL_MIN_ZOOM = 0.8
export const PANEL_MAX_ZOOM = 1.5

export interface Point {
  x: number
  y: number
}

export interface Size {
  width: number
  height: number
}

export type OverlayKind = 'menu' | 'bubble'

export type MenuStyle = 'wheel' | 'vertical'

export const DEFAULT_MENU_STYLE: MenuStyle = 'wheel'

export interface OverlayLayout {
  kind: OverlayKind
  offset: Point
  size: Size
}

export interface PetLayout {
  petOffset: Point
  overlay: OverlayLayout | null
}

export type PetMenuAction = 'about' | 'hide' | 'quit'

const CONTEXT_MENU_ROW_HEIGHT = 32

export function contextMenuSize(commandCount: number): Size {
  const rows = Math.max(1, commandCount)
  return {
    width: CONTEXT_MENU_SIZE.width,
    height: CONTEXT_MENU_SIZE.height + (rows - 1) * CONTEXT_MENU_ROW_HEIGHT,
  }
}

export interface MenuCommand {
  id: string
  pluginId: string
  label: string
  icon: string
  group?: string
}

export interface PanelTab {
  pluginId: string
  panelId: string
  title: string
  props: Record<string, unknown>
}

export interface PanelState extends PanelTab {
  /** 当前面板窗口内所有标签页（含当前激活的） */
  tabs: PanelTab[]
}

export interface ClipboardEntry {
  id: string
  text: string
  at: number
}

export interface PetPanelState {
  open: boolean
}

export type PetEvent = 'panelOpen' | 'panelClose'

export interface PetEventPayload {
  type: PetEvent
  pluginId: string
  panelId: string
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

export interface PluginErrorInfo {
  pluginId: string
  stage: 'manifest' | 'compile' | 'load' | 'runtime' | 'panel'
  message: string
  file?: string
  stack?: string
  at: number
}

export interface AvatarInfo {
  id: string
  name: string
  version: string
  renderer: string
  source: 'builtin' | 'user'
  thumbnail?: string
  sizeHint: Size
  anchor: Point
  actions: Partial<Record<AvatarAction, string>>
  available: boolean
  error?: { stage: 'manifest' | 'renderer' | 'load'; message: string }
}

export interface AvatarState {
  active: AvatarInfo | null
  manifest: AvatarManifest | null
  scriptUrl: string | null
  baseUrl: string | null
  reason?: string
}

export interface AvatarChangedEvent {
  activeId: string | null
}

export interface PanelAvatarApi {
  list(): Promise<AvatarInfo[]>
  active(): Promise<AvatarInfo | null>
  activate(id: string, pluginId?: string): Promise<void>
  revealFolder(): Promise<void>
  onChanged(listener: (event: AvatarChangedEvent) => void): () => void
}

export const IPC = {
  setInteractive: 'pet:set-interactive',
  dragStart: 'pet:drag-start',
  dragEnd: 'pet:drag-end',
  hideToTray: 'pet:hide',
  openMenu: 'pet:open-menu',
  closeMenu: 'pet:close-menu',
  menuAction: 'pet:menu-action',
  getMenuStyle: 'pet:get-menu-style',
  setMenuStyle: 'pet:set-menu-style',
  menuStyleChanged: 'pet:menu-style-changed',
  openBubble: 'pet:open-bubble',
  closeBubble: 'pet:close-bubble',
  layout: 'pet:layout',
  getCommands: 'pet:get-commands',
  runCommand: 'pet:run-command',
  commands: 'pet:commands',
  panelState: 'pet:panel-state',
  panelDocked: 'pet:panel-docked',
  panelGetState: 'pet:panel-get-state',
  panelStateEvent: 'pet:panel-state-event',
  panelClose: 'pet:panel-close',
  panelSelectTab: 'pet:panel-select-tab',
  panelCloseTab: 'pet:panel-close-tab',
  panelDragStart: 'pet:panel-drag-start',
  panelDragEnd: 'pet:panel-drag-end',
  panelResizeStart: 'pet:panel-resize-start',
  panelResizeEnd: 'pet:panel-resize-end',
  panelZoom: 'pet:panel-zoom',
  toast: 'pet:ui-toast',
  say: 'pet:say',
  emote: 'pet:emote',
  emoteGet: 'pet:emote-get',
  panelToPlugin: 'pet:panel-to-plugin',
  panelClipboardWrite: 'pet:panel-clipboard-write',
  panelClipboardRead: 'pet:panel-clipboard-read',
  panelClipboardHistory: 'pet:panel-clipboard-history',
  panelClipboardRemove: 'pet:panel-clipboard-remove',
  panelClipboardClear: 'pet:panel-clipboard-clear',
  clipboardChanged: 'pet:clipboard-changed',
  panelStorageGet: 'pet:panel-storage-get',
  panelStorageSet: 'pet:panel-storage-set',
  panelStorageRemove: 'pet:panel-storage-remove',
  panelHttpRequest: 'pet:panel-http-request',
  panelSay: 'pet:panel-say',
  panelPluginsList: 'pet:panel-plugins-list',
  panelPluginsSetEnabled: 'pet:panel-plugins-set-enabled',
  panelPluginsReveal: 'pet:panel-plugins-reveal',
  panelPluginsErrors: 'pet:panel-plugins-errors',
  panelPluginsLogs: 'pet:panel-plugins-logs',
  panelPluginsTemplates: 'pet:panel-plugins-templates',
  panelPluginsScaffold: 'pet:panel-plugins-scaffold',
  panelPluginsInstallFolder: 'pet:panel-plugins-install-folder',
  panelCommandsList: 'pet:panel-commands-list',
  panelCommandsRun: 'pet:panel-commands-run',
  panelReload: 'pet:panel-reload',
  avatarList: 'avatar:list',
  avatarActivate: 'avatar:activate',
  avatarReveal: 'avatar:reveal',
  avatarGetState: 'avatar:get-state',
  avatarApply: 'avatar:apply',
  avatarApplied: 'avatar:applied',
  avatarFailed: 'avatar:failed',
  avatarChanged: 'avatar:changed',
} as const

export interface PetHostApi {
  setInteractive(interactive: boolean): void
  dragStart(): void
  dragEnd(): void
  hideToTray(): void
  openMenu(): void
  closeMenu(): void
  menuAction(action: PetMenuAction): void
  getMenuStyle(): Promise<MenuStyle>
  setMenuStyle(style: MenuStyle): Promise<void>
  onMenuStyle(listener: (style: MenuStyle) => void): () => void
  openBubble(): void
  closeBubble(): void
  onLayout(listener: (layout: PetLayout) => void): () => void
  getCommands(): Promise<MenuCommand[]>
  runCommand(commandId: string): void
  onCommands(listener: (commands: MenuCommand[]) => void): () => void
  onPanelState(listener: (state: PetPanelState) => void): () => void
  /** 宠物走到面板顶边并完成吸附（行走阶段结束） */
  onPanelDocked(listener: () => void): () => void
  onSay(listener: (message: string) => void): () => void
  onEmote(listener: (action: AvatarAction | null) => void): () => void
  getEmote(): Promise<AvatarAction | null>
  getAvatarState(): Promise<AvatarState>
  onAvatarApply(listener: (state: AvatarState) => void): () => void
  reportAvatarApplied(id: string): Promise<void>
  reportAvatarFailed(id: string, error: string): Promise<void>
}

export interface PanelPluginsApi {
  list(pluginId?: string): Promise<PluginInfo[]>
  setEnabled(id: string, enabled: boolean, pluginId?: string): Promise<void>
  reveal(id: string, pluginId?: string): Promise<void>
  errors(pluginId?: string): Promise<PluginErrorInfo[]>
  logs(pluginId?: string): Promise<string[]>
  templates(pluginId?: string): Promise<PluginTemplateInfo[]>
  scaffold(input: PluginScaffoldInput, pluginId?: string): Promise<PluginScaffoldResult>
  installFromFolder(pluginId?: string): Promise<PluginScaffoldResult | null>
}

export interface PanelStorageApi {
  get<T = unknown>(key: string, pluginId?: string): Promise<T | undefined>
  set(key: string, value: unknown, pluginId?: string): Promise<void>
  remove(key: string, pluginId?: string): Promise<void>
}

export interface PanelHttpRequest {
  url: string
  method?: string
  headers?: Record<string, string>
  body?: string
  timeoutMs?: number
}

export interface PanelHttpResponse {
  ok: boolean
  status: number
  statusText: string
  headers: Record<string, string>
  body: string
  url: string
  truncated?: boolean
}

export interface PanelCommandsApi {
  list(): Promise<
    Array<{ id: string; pluginId: string; label: string; icon: string; group?: string }>
  >
  run(id: string): Promise<void>
}

export interface PetPanelApi {
  getPanelState(): Promise<PanelState | null>
  onPanelState(listener: (state: PanelState) => void): () => void
  closePanel(): void
  selectTab(pluginId: string, panelId: string): void
  closeTab(pluginId: string, panelId: string): void
  startDrag(): void
  endDrag(): void
  startResize(): void
  endResize(): void
  zoom(delta: number): void
  onToast(listener: (message: string) => void): () => void
  onReload(listener: () => void): () => void
  writeClipboard(text: string): Promise<void>
  readClipboard(): Promise<string>
  clipboardHistory(): Promise<ClipboardEntry[]>
  removeClipboardEntry(id: string): Promise<void>
  clearClipboardHistory(): Promise<void>
  onClipboardChange(listener: (entry: ClipboardEntry) => void): () => void
  storage: PanelStorageApi
  httpRequest(request: PanelHttpRequest | string, pluginId?: string): Promise<PanelHttpResponse>
  say(text: string, pluginId?: string): Promise<void>
  sendToPlugin(action: string, payload?: unknown, pluginId?: string): Promise<unknown>
  plugins: PanelPluginsApi
  avatar: PanelAvatarApi
  commands: PanelCommandsApi
}
