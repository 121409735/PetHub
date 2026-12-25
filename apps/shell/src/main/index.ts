import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  net,
  Notification,
  protocol,
  screen,
  shell,
  Tray,
  type Rectangle,
} from 'electron'
import type { AvatarAction } from '../shared/avatar'
import { APP_DATA_DIR } from './appPaths'
import { createAvatarService } from './avatar/service'
import { createClipboardHistory } from './clipboardHistory'
import { loadClipboardHistory, saveClipboardHistory } from './clipboardHistoryStore'
import { createPetWindowOptions, PET_SIZE } from './petWindowOptions'
import {
  layoutBubble,
  layoutContextMenu,
  layoutWheel,
  type OverlayLayoutResult,
  type Rect,
} from './overlayLayout'
import { clampPanelToWorkArea, dockPetUnderPanel } from './panelLayout'
import { walkDurationMs, walkPositionAt } from './petWalk'
import {
  applyPluginEmote,
  clearEmoteOnPanelClose,
  clearEmoteOnPluginUnload,
  type PluginEmote,
  type PluginEmoteTransition,
} from './pluginEmote'
import { PanelSession } from './panelSession'
import { closePanelTab, openPanelTab, panelTabKey, selectPanelTab } from './panelTabs'
import {
  clampPanelSize,
  clampPanelZoom,
  loadPanelSizes,
  panelSizeKey,
  resolvePanelSize,
  savePanelSize,
  type PanelSizeMap,
} from './panelSizes'
import {
  createPassThroughState,
  flushPassThrough,
  forcePassThrough,
  pendingPassThroughDelay,
  requestPassThrough,
  type PassThroughState,
} from './passThrough'
import { clampToWorkArea, resolvePetPosition, workAreaAt, type WorkArea } from './placement'
import { loadSettings, saveMenuStyle, savePetPosition } from './settings'
import { createCleanupRegistry, shouldQuitOnWindowAllClosed } from './lifecycle'
import type { NormalizedPanelRequest } from './plugins/loader'
import { createPluginManager, type PluginManager } from './plugins/manager'
import { PluginRegistry } from './plugins/registry'
import { createClipboardService } from './services/clipboard'
import { createHotkeyService } from './services/hotkey'
import { createHttpService } from './services/httpService'
import { createPluginStorage } from './services/storage'
import {
  BUBBLE_SIZE,
  contextMenuSize,
  DEFAULT_MENU_STYLE,
  IPC,
  PANEL_MIN_SIZE,
  PANEL_SIZE,
  type AvatarChangedEvent,
  type AvatarState,
  type MenuStyle,
  type OverlayKind,
  type PanelState,
  type PanelTab,
  type PetLayout,
  type PetPanelState,
  type Point,
  type Size,
} from '../shared/ipc'
import { WHEEL_MENU_SIZE } from '../shared/wheelMenu'

function ensureDataDir(): string {
  const preferred = APP_DATA_DIR
  try {
    mkdirSync(preferred, { recursive: true })
    return preferred
  } catch (err) {
    const fallback = join(app.getPath('appData'), 'PetHub')
    mkdirSync(fallback, { recursive: true })
    console.error(
      `[app] 数据目录不可用（${preferred}：${err instanceof Error ? err.message : String(err)}），回退到 ${fallback}`,
    )
    return fallback
  }
}

const DATA_DIR = ensureDataDir()
app.setPath('userData', DATA_DIR)

const SETTINGS_PATH = join(DATA_DIR, 'settings.json')
const PLUGIN_BUILD_DIR = join(DATA_DIR, 'plugin-build')
const PLUGIN_STORAGE_DIR = join(DATA_DIR, 'plugin-storage')
const PLUGIN_STATE_PATH = join(DATA_DIR, 'plugin-state.json')
const PLUGIN_LOG_PATH = join(DATA_DIR, 'logs', 'plugin.log')
const AVATAR_DIR = join(DATA_DIR, 'avatars')
const AVATAR_STATE_PATH = join(DATA_DIR, 'avatar-state.json')
const CLIPBOARD_HISTORY_PATH = join(DATA_DIR, 'clipboard-history.json')
const PANEL_SIZES_PATH = join(DATA_DIR, 'panel-sizes.json')
const SAY_MAX_LENGTH = 120
const CLIPBOARD_POLL_MS = 500
const DRAG_POLL_MS = 16
const MENU_ACTIONS = ['about', 'hide', 'quit'] as const
const PANEL_SCHEME = 'pethub-plugin'
const AVATAR_SCHEME = 'pethub-avatar'
const PLUGIN_ID_PATTERN = /^[a-z0-9][a-z0-9_-]*$/i

protocol.registerSchemesAsPrivileged([
  {
    scheme: PANEL_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
  },
  {
    scheme: AVATAR_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
  },
])

interface OverlayState {
  kind: OverlayKind
  layout: OverlayLayoutResult
  size: Size
}

interface PetWindow {
  win: BrowserWindow
  passThrough: PassThroughState
  flushTimer: NodeJS.Timeout | null
  dragTimer: NodeJS.Timeout | null
  dragOffset: Point | null
  baseRect: Rectangle
  overlay: OverlayState | null
  walkTimer: NodeJS.Timeout | null
  /** 行走到达后的回调（面板吸附时用于通知渲染层切工作态） */
  walkArrive: (() => void) | null
}

interface PanelWindow {
  win: BrowserWindow
  state: PanelState
  dragTimer: NodeJS.Timeout | null
  dragOffset: Point | null
  resizeTimer: NodeJS.Timeout | null
  /** 每个标签页期望的面板尺寸，切换标签时恢复 */
  tabSizes: Map<string, Size>
}

let pet: PetWindow | null = null
let panelWindow: PanelWindow | null = null
const panelSession = new PanelSession()
let panelSizes: PanelSizeMap = {}
let pluginEmote: PluginEmote | null = null
let tray: Tray | null = null
let menuStyle: MenuStyle = loadSettings(SETTINGS_PATH).menuStyle ?? DEFAULT_MENU_STYLE
let hiddenToTray = false
let isQuitting = false
let pluginRegistry = new PluginRegistry()
let pluginManager: PluginManager | null = null
const hasSingleInstanceLock = app.requestSingleInstanceLock()
if (!hasSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    showPet()
    if (pet !== null && !pet.win.isDestroyed()) {
      pet.win.show()
      pet.win.focus()
    }
  })
}
let lastRendererSignature = ''
const cleanup = createCleanupRegistry()
const avatarService = createAvatarService({
  avatarsDir: AVATAR_DIR,
  statePath: AVATAR_STATE_PATH,
  renderers: () => pluginRegistry.avatarRenderers(),
  onChanged: () => broadcastAvatarChanged(),
  recordError: (error) => {
    if (pluginManager !== null) pluginManager.recordError(error)
    else pluginRegistry.recordError(error)
  },
  notify: (message) => {
    console.log(`[avatar] ${message}`)
    showPluginToast('avatar-switcher', message)
  },
  log: (line) => console.log(line),
})

function builtinPluginsRoot(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'plugins')
    : join(app.getAppPath(), '../../plugins')
}

function sdkEntryPath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'plugin-sdk', 'index.ts')
    : join(app.getAppPath(), '../../packages/plugin-sdk/src/index.ts')
}

function uiEntryPath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'ui', 'index.tsx')
    : join(app.getAppPath(), '../../packages/ui/src/index.tsx')
}

function templatesRootPath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'templates')
    : join(app.getAppPath(), '../../templates')
}

function pluginRoots(): Array<{ dir: string; builtin: boolean }> {
  return [
    { dir: builtinPluginsRoot(), builtin: true },
    { dir: join(DATA_DIR, 'plugins'), builtin: false },
  ]
}

function primaryWorkArea(): WorkArea {
  return screen.getPrimaryDisplay().workArea
}

function allWorkAreas(): WorkArea[] {
  return screen.getAllDisplays().map((display) => display.workArea)
}

function workAreaForPoint(point: Point): WorkArea {
  return workAreaAt(point, primaryWorkArea(), allWorkAreas())
}

function fallbackPetSize(): Size {
  return { width: PET_SIZE, height: PET_SIZE }
}

function activePetSize(): Size {
  return avatarService.state().active?.sizeHint ?? fallbackPetSize()
}

function initialBaseRect(): Rectangle {
  const saved = loadSettings(SETTINGS_PATH).petPosition
  const size = activePetSize()
  const { x, y } = resolvePetPosition(saved, primaryWorkArea(), allWorkAreas(), size)
  return { x, y, width: size.width, height: size.height }
}

function toLayout(petWindow: PetWindow): PetLayout {
  if (petWindow.overlay === null) {
    return { petOffset: { x: 0, y: 0 }, overlay: null }
  }
  const { kind, layout, size } = petWindow.overlay
  return {
    petOffset: layout.petOffset,
    overlay: {
      kind,
      offset: layout.overlayOffset,
      size: { width: size.width, height: size.height },
    },
  }
}

function sendLayout(petWindow: PetWindow): void {
  if (petWindow.win.isDestroyed()) return
  petWindow.win.webContents.send(IPC.layout, toLayout(petWindow))
}

function applyPassThrough(petWindow: PetWindow, ignore: boolean): void {
  if (petWindow.win.isDestroyed()) return
  petWindow.win.setIgnoreMouseEvents(ignore, { forward: true })
}

function scheduleFlush(petWindow: PetWindow): void {
  if (petWindow.flushTimer !== null) return
  petWindow.flushTimer = setTimeout(
    () => {
      petWindow.flushTimer = null
      if (!pet) return
      const result = flushPassThrough(pet.passThrough, Date.now())
      pet.passThrough = result.state
      if (result.apply !== null) applyPassThrough(pet, result.apply)
    },
    pendingPassThroughDelay(petWindow.passThrough, Date.now()) ?? 0,
  )
}

function requestIgnore(petWindow: PetWindow, ignore: boolean): void {
  const result = requestPassThrough(petWindow.passThrough, ignore, Date.now())
  petWindow.passThrough = result.state
  if (result.apply !== null) applyPassThrough(petWindow, result.apply)
  scheduleFlush(petWindow)
}

function applyPetPosition(petWindow: PetWindow, position: Point): void {
  if (position.x === petWindow.baseRect.x && position.y === petWindow.baseRect.y) return
  petWindow.baseRect = { ...petWindow.baseRect, x: position.x, y: position.y }
  if (!petWindow.win.isDestroyed()) {
    petWindow.win.setBounds({
      x: position.x,
      y: position.y,
      width: petWindow.baseRect.width,
      height: petWindow.baseRect.height,
    })
  }
}

function stopWalk(petWindow: PetWindow, arrive = false): void {
  if (petWindow.walkTimer !== null) {
    clearInterval(petWindow.walkTimer)
    petWindow.walkTimer = null
  }
  const onArrive = petWindow.walkArrive
  petWindow.walkArrive = null
  if (arrive) onArrive?.()
}

function movePetTo(petWindow: PetWindow, position: Point): void {
  stopWalk(petWindow)
  applyPetPosition(petWindow, position)
}

function walkPetTo(petWindow: PetWindow, position: Point, onArrive: () => void): void {
  stopWalk(petWindow)
  const from: Point = { x: petWindow.baseRect.x, y: petWindow.baseRect.y }
  const duration = walkDurationMs(from, position)
  if (duration <= 0) {
    onArrive()
    return
  }
  petWindow.walkArrive = onArrive
  const startedAt = Date.now()
  petWindow.walkTimer = setInterval(() => {
    if (pet !== petWindow || petWindow.win.isDestroyed()) {
      stopWalk(petWindow)
      return
    }
    const progress = Math.min(1, (Date.now() - startedAt) / duration)
    applyPetPosition(petWindow, walkPositionAt(from, position, progress))
    if (progress >= 1) stopWalk(petWindow, true)
  }, DRAG_POLL_MS)
}

function stopDrag(petWindow: PetWindow): void {
  if (petWindow.dragTimer !== null) {
    clearInterval(petWindow.dragTimer)
    petWindow.dragTimer = null
  }
  petWindow.dragOffset = null
}

function resetOverlay(petWindow: PetWindow): void {
  petWindow.overlay = null
  if (!petWindow.win.isDestroyed()) petWindow.win.setBounds(petWindow.baseRect)
  petWindow.passThrough = forcePassThrough(true, Date.now())
  applyPassThrough(petWindow, true)
  sendLayout(petWindow)
}

function openOverlay(petWindow: PetWindow, overlay: OverlayState): void {
  petWindow.overlay = overlay
  petWindow.win.setBounds(overlay.layout.windowRect)
  petWindow.passThrough = forcePassThrough(false, Date.now())
  applyPassThrough(petWindow, false)
  sendLayout(petWindow)
}

function persistPetPosition(petWindow: PetWindow): void {
  savePetPosition(SETTINGS_PATH, { x: petWindow.baseRect.x, y: petWindow.baseRect.y })
}

function createWindow(): void {
  const baseRect = initialBaseRect()
  const win = new BrowserWindow(
    createPetWindowOptions(
      { x: baseRect.x, y: baseRect.y },
      join(__dirname, '../preload/index.js'),
      {
        width: baseRect.width,
        height: baseRect.height,
      },
    ),
  )

  const petWindow: PetWindow = {
    win,
    passThrough: createPassThroughState(),
    flushTimer: null,
    dragTimer: null,
    dragOffset: null,
    baseRect,
    overlay: null,
    walkTimer: null,
    walkArrive: null,
  }
  pet = petWindow
  applyPassThrough(petWindow, true)

  win.on('ready-to-show', () => {
    win.show()
  })

  win.on('blur', () => {
    if (petWindow.overlay?.kind === 'menu') resetOverlay(petWindow)
  })

  win.on('closed', () => {
    if (petWindow.flushTimer !== null) clearTimeout(petWindow.flushTimer)
    stopDrag(petWindow)
    stopWalk(petWindow)
    if (pet === petWindow) {
      pet = null
      closePluginPanel({ restorePet: false })
    }
  })

  const devServerUrl = process.env.ELECTRON_RENDERER_URL
  if (!app.isPackaged && devServerUrl) {
    void win.loadURL(devServerUrl)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function hidePetToTray(): void {
  if (hiddenToTray) return
  hiddenToTray = true
  if (pet !== null) {
    const prePanelRect = closePluginPanel({ restorePet: false })
    if (prePanelRect !== null) {
      pet.baseRect = { ...pet.baseRect, x: prePanelRect.x, y: prePanelRect.y }
      if (!pet.win.isDestroyed()) pet.win.setBounds(pet.baseRect)
    }
    persistPetPosition(pet)
    stopDrag(pet)
    if (!pet.win.isDestroyed()) pet.win.destroy()
  } else {
    closePluginPanel({ restorePet: false })
  }
}

function showPet(): void {
  hiddenToTray = false
  if (pet !== null && !pet.win.isDestroyed()) {
    pet.win.show()
    return
  }
  createWindow()
}

function quitApp(): void {
  if (isQuitting) return
  isQuitting = true
  closePluginPanel({ restorePet: false })
  cleanup.runAll()
  app.quit()
}

function createPanelBrowserWindow(rect: Rect): BrowserWindow {
  const win = new BrowserWindow({
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
    frame: false,
    thickFrame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    show: false,
    webPreferences: { preload: join(__dirname, '../preload/index.js') },
  })

  win.on('ready-to-show', () => {
    win.show()
  })

  const devServerUrl = process.env.ELECTRON_RENDERER_URL
  if (!app.isPackaged && devServerUrl) {
    const url = new URL(devServerUrl)
    url.searchParams.set('window', 'panel')
    void win.loadURL(url.toString())
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'), {
      query: { window: 'panel' },
    })
  }
  return win
}

function followMovedPanel(win: BrowserWindow, owned: PanelWindow, clamp: boolean): void {
  if (win.isDestroyed() || panelWindow !== owned) return
  const session = panelSession.current
  if (session === null) return
  const bounds = win.getBounds()
  const area = workAreaForPoint({
    x: bounds.x + bounds.width / 2,
    y: bounds.y + bounds.height / 2,
  })
  let rect: Rect = {
    x: bounds.x,
    y: bounds.y,
    width: session.panelRect.width,
    height: session.panelRect.height,
  }
  if (clamp) {
    const clamped = clampPanelToWorkArea(rect, area)
    if (clamped.x !== bounds.x || clamped.y !== bounds.y) {
      win.setBounds({ x: clamped.x, y: clamped.y, width: rect.width, height: rect.height })
    }
    rect = clamped
  }
  if (rect.x === session.panelRect.x && rect.y === session.panelRect.y) return
  syncPanelRect(rect)
}

function stopPanelDrag(owned: PanelWindow): void {
  if (owned.dragTimer !== null) {
    clearInterval(owned.dragTimer)
    owned.dragTimer = null
  }
  owned.dragOffset = null
}

function stopPanelResize(owned: PanelWindow): void {
  if (owned.resizeTimer !== null) {
    clearInterval(owned.resizeTimer)
    owned.resizeTimer = null
  }
}

function syncPanelRect(rect: Rect): void {
  panelSession.setPanelRect(rect)
  if (pet === null || pet.win.isDestroyed()) return
  const docked = dockPetUnderPanel(
    rect,
    { width: pet.baseRect.width, height: pet.baseRect.height },
    workAreaForPoint({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }),
  )
  panelSession.setPetRect(docked)
  const wasWalking = pet.walkArrive !== null
  movePetTo(pet, { x: docked.x, y: docked.y })
  if (wasWalking) sendPanelDocked()
}

function applyPanelResize(owned: PanelWindow, rect: Rect): void {
  const win = owned.win
  if (win.isDestroyed() || panelWindow !== owned) return
  const current = panelSession.current?.panelRect
  if (
    current !== undefined &&
    current.x === rect.x &&
    current.y === rect.y &&
    current.width === rect.width &&
    current.height === rect.height
  ) {
    return
  }
  win.setBounds({ x: rect.x, y: rect.y, width: rect.width, height: rect.height })
  syncPanelRect(rect)
}

function sendPanelOpenState(open: boolean): void {
  if (pet === null || pet.win.isDestroyed()) return
  pet.win.webContents.send(IPC.panelState, { open } satisfies PetPanelState)
}

function sendPanelDocked(): void {
  if (pet === null || pet.win.isDestroyed()) return
  pet.win.webContents.send(IPC.panelDocked)
}

function openPluginPanel(pluginId: string, request: NormalizedPanelRequest): void {
  // 全局快捷键在宠物收进托盘后仍要能拉起面板：先恢复宠物窗口再定位面板
  if (pet === null || pet.win.isDestroyed()) showPet()
  if (pet === null || pet.win.isDestroyed()) return
  const incoming: PanelTab = {
    pluginId,
    panelId: request.panelId,
    title: request.title ?? pluginId,
    props: request.props,
  }
  const size = resolvePanelSize(request, panelSizes[panelSizeKey(pluginId, request.panelId)])
  const tabKey = panelTabKey(incoming)

  if (panelWindow !== null && !panelWindow.win.isDestroyed()) {
    const owned = panelWindow
    const outcome = openPanelTab(owned.state, incoming)
    const state = outcome.state
    const result = panelSession.open(state, pet.baseRect, workAreaForPoint(petCenter(pet)), size)
    owned.state = state
    owned.tabSizes.set(tabKey, size)
    if (result.kind === 'replaced' && result.layout !== undefined) {
      owned.win.setBounds(result.layout.panel)
      syncPanelRect(result.layout.panel)
    }
    owned.win.webContents.send(IPC.panelStateEvent, state)
    if (outcome.added || outcome.sameActive) {
      pluginManager?.emitPanelEvent(pluginId, 'panelOpen', incoming.panelId)
    }
    return
  }
  if (panelWindow !== null) {
    panelWindow = null
    panelSession.close()
  }

  stopDrag(pet)
  const initial = openPanelTab(null, incoming)
  const state = initial.state
  const result = panelSession.open(state, pet.baseRect, workAreaForPoint(petCenter(pet)), size)
  const dockTarget: Point | null =
    result.kind === 'opened' ? { x: result.layout.pet.x, y: result.layout.pet.y } : null

  const win = createPanelBrowserWindow(result.session.panelRect)
  const owned: PanelWindow = {
    win,
    state,
    dragTimer: null,
    dragOffset: null,
    resizeTimer: null,
    tabSizes: new Map([[tabKey, size]]),
  }
  panelWindow = owned

  win.webContents.on('did-finish-load', () => {
    if (!win.isDestroyed() && panelWindow === owned) {
      win.webContents.setZoomFactor(1)
      win.webContents.send(IPC.panelStateEvent, owned.state)
    }
  })

  win.on('closed', () => {
    if (panelWindow !== owned) return
    closePluginPanel({ restorePet: true })
  })

  win.on('move', () => followMovedPanel(win, owned, false))
  win.on('moved', () => followMovedPanel(win, owned, true))

  sendPanelOpenState(true)
  pluginManager?.emitPanelEvent(pluginId, 'panelOpen', incoming.panelId)
  if (dockTarget !== null) {
    walkPetTo(pet, dockTarget, sendPanelDocked)
  }
}

function closePluginPanel(options: { restorePet: boolean }): Rectangle | null {
  const closed = panelSession.close()
  if (pet !== null) stopWalk(pet)
  const owned = panelWindow
  panelWindow = null
  if (owned !== null) {
    stopPanelDrag(owned)
    stopPanelResize(owned)
    if (!owned.win.isDestroyed()) owned.win.destroy()
  }
  if (closed === null) return null

  applyEmoteTransition(clearEmoteOnPanelClose(pluginEmote))
  if (options.restorePet && pet !== null && !pet.win.isDestroyed()) {
    movePetTo(pet, { x: closed.prePanelRect.x, y: closed.prePanelRect.y })
  }
  sendPanelOpenState(false)
  for (const tab of closed.current.tabs) {
    pluginManager?.emitPanelEvent(tab.pluginId, 'panelClose', tab.panelId)
  }
  return closed.prePanelRect
}

function applyPanelTabState(owned: PanelWindow, next: PanelState): void {
  owned.state = next
  if (pet !== null && !pet.win.isDestroyed()) {
    const size = owned.tabSizes.get(panelTabKey(next)) ?? PANEL_SIZE
    const result = panelSession.open(next, pet.baseRect, workAreaForPoint(petCenter(pet)), size)
    if (result.kind === 'replaced' && result.layout !== undefined) {
      owned.win.setBounds(result.layout.panel)
      syncPanelRect(result.layout.panel)
    }
  }
  if (!owned.win.isDestroyed()) owned.win.webContents.send(IPC.panelStateEvent, next)
}

function selectPanelTabInternal(owned: PanelWindow, pluginId: string, panelId: string): void {
  if (panelWindow !== owned || owned.win.isDestroyed()) return
  const next = selectPanelTab(owned.state, pluginId, panelId)
  if (next === null || next === owned.state) return
  applyPanelTabState(owned, next)
}

function closePanelTabInternal(
  owned: PanelWindow,
  pluginId: string,
  panelId: string,
  options: { restorePet: boolean },
): void {
  if (panelWindow !== owned || owned.win.isDestroyed()) return
  const outcome = closePanelTab(owned.state, pluginId, panelId)
  if (outcome === null) return
  if (outcome.state === null) {
    closePluginPanel({ restorePet: options.restorePet })
    return
  }
  owned.tabSizes.delete(panelTabKey(outcome.closed))
  pluginManager?.emitPanelEvent(outcome.closed.pluginId, 'panelClose', outcome.closed.panelId)
  applyPanelTabState(owned, outcome.state)
}

function showPluginToast(pluginId: string, message: string): void {
  if (
    panelWindow !== null &&
    !panelWindow.win.isDestroyed() &&
    panelWindow.state.pluginId === pluginId
  ) {
    panelWindow.win.webContents.send(IPC.toast, message)
    return
  }
  console.log(`[plugins] ${pluginId} toast: ${message}`)
}

function clampSayText(message: string): string {
  return message.length > SAY_MAX_LENGTH ? `${message.slice(0, SAY_MAX_LENGTH - 1)}…` : message
}

function showPluginSay(pluginId: string, message: string): void {
  const text = clampSayText(message)
  if (pet !== null && !pet.win.isDestroyed()) {
    pet.win.webContents.send(IPC.say, text)
    return
  }
  console.log(`[plugins] ${pluginId} say: ${text}`)
}

function applyEmoteTransition(transition: PluginEmoteTransition): void {
  pluginEmote = transition.emote
  if (transition.emit === undefined) return
  if (pet !== null && !pet.win.isDestroyed()) {
    pet.win.webContents.send(IPC.emote, transition.emit)
  }
}

function setPluginEmote(
  pluginId: string,
  action: AvatarAction | null,
  options?: { persist?: boolean },
): void {
  applyEmoteTransition(applyPluginEmote(pluginEmote, pluginId, action, options?.persist === true))
}

function showPluginNotification(pluginId: string, title: string, body?: string): void {
  console.log(`[plugins] ${pluginId} notify: ${title}${body ? ` - ${body}` : ''}`)
  if (!Notification.isSupported()) return
  new Notification({ title, ...(body !== undefined ? { body } : {}) }).show()
}

async function confirmDomainAccess(pluginId: string, origin: string): Promise<boolean> {
  const options: Electron.MessageBoxOptions = {
    type: 'question',
    title: '域名访问确认',
    message: `插件「${pluginId}」请求访问 ${origin}`,
    detail: '该域名未在插件清单 permissions 中声明。允许后本次运行期间不再询问。',
    buttons: ['允许本次会话', '拒绝'],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
  }
  const owner =
    panelWindow !== null && !panelWindow.win.isDestroyed()
      ? panelWindow.win
      : pet !== null && !pet.win.isDestroyed()
        ? pet.win
        : null
  const result =
    owner === null
      ? await dialog.showMessageBox(options)
      : await dialog.showMessageBox(owner, options)
  return result.response === 0
}

function trayIconPath(): string {
  const file = process.platform === 'darwin' ? 'tray-iconTemplate.png' : 'tray-icon.ico'
  return app.isPackaged
    ? join(process.resourcesPath, file)
    : join(app.getAppPath(), 'resources', file)
}

function buildTrayMenu(): Menu {
  return Menu.buildFromTemplate([
    { label: '唤回宠物', click: () => showPet() },
    { label: '收进托盘', click: () => hidePetToTray() },
    { type: 'separator' },
    {
      label: '右键轮盘菜单',
      type: 'checkbox',
      checked: menuStyle === 'wheel',
      click: (item) => {
        setMenuStyle(item.checked ? 'wheel' : 'vertical')
      },
    },
    {
      label: '开机自启',
      type: 'checkbox',
      checked: app.getLoginItemSettings().openAtLogin,
      click: (item) => {
        app.setLoginItemSettings({ openAtLogin: item.checked })
        console.log(`[app] 开机自启已${item.checked ? '开启' : '关闭'}`)
      },
    },
    { type: 'separator' },
    { label: '退出 PetHub', click: () => quitApp() },
  ])
}

function refreshTrayMenu(): void {
  if (tray !== null) tray.setContextMenu(buildTrayMenu())
}

function setMenuStyle(style: MenuStyle): void {
  if (style === menuStyle) return
  menuStyle = style
  saveMenuStyle(SETTINGS_PATH, style)
  if (pet !== null && pet.overlay?.kind === 'menu') resetOverlay(pet)
  refreshTrayMenu()
  if (pet !== null && !pet.win.isDestroyed()) {
    pet.win.webContents.send(IPC.menuStyleChanged, style)
  }
  console.log(`[app] 右键菜单样式已切换为 ${style === 'wheel' ? '轮盘' : '竖排'}`)
}

function createTray(): void {
  if (tray !== null) return
  const icon = nativeImage.createFromPath(trayIconPath())
  if (process.platform === 'darwin') icon.setTemplateImage(true)
  const created = new Tray(icon)
  created.setToolTip('PetHub')
  created.setContextMenu(buildTrayMenu())
  created.on('click', () => {
    if (hiddenToTray) showPet()
  })
  created.on('double-click', () => showPet())
  tray = created
  cleanup.add(() => {
    if (tray !== null) {
      tray.destroy()
      tray = null
    }
  })
}

function currentPetWindow(
  event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent,
): PetWindow | null {
  if (!pet || pet.win.isDestroyed()) return null
  if (event.sender !== pet.win.webContents) return null
  return pet
}

function currentPanelWindow(
  event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent,
): PanelWindow | null {
  if (panelWindow === null || panelWindow.win.isDestroyed()) return null
  if (event.sender !== panelWindow.win.webContents) return null
  return panelWindow
}

function petCenter(petWindow: PetWindow): Point {
  return {
    x: petWindow.baseRect.x + petWindow.baseRect.width / 2,
    y: petWindow.baseRect.y + petWindow.baseRect.height / 2,
  }
}

function applyPetSize(petWindow: PetWindow, state: AvatarState): void {
  const size = state.active?.sizeHint ?? fallbackPetSize()
  const { width, height } = petWindow.baseRect
  if (size.width === width && size.height === height) return
  const wasWalking = petWindow.walkArrive !== null
  stopWalk(petWindow)

  const session = panelSession.current
  if (session !== null) {
    const docked = dockPetUnderPanel(
      session.panelRect,
      size,
      workAreaForPoint(petCenter(petWindow)),
    )
    petWindow.baseRect = { ...docked }
    panelSession.setPetRect(docked)
  } else {
    const area = workAreaForPoint(petCenter(petWindow))
    const pos = clampToWorkArea(
      {
        x: petWindow.baseRect.x + width / 2 - size.width / 2,
        y: petWindow.baseRect.y + height - size.height,
      },
      area,
      size,
    )
    petWindow.baseRect = {
      x: Math.round(pos.x),
      y: Math.round(pos.y),
      width: size.width,
      height: size.height,
    }
  }

  if (petWindow.overlay !== null) {
    resetOverlay(petWindow)
  } else if (!petWindow.win.isDestroyed()) {
    petWindow.win.setBounds(petWindow.baseRect)
  }
  if (wasWalking) sendPanelDocked()
}

function broadcastAvatarChanged(): void {
  const state = avatarService.state()
  if (pet !== null && !pet.win.isDestroyed()) {
    applyPetSize(pet, state)
    pet.win.webContents.send(IPC.avatarApply, state)
  }
  if (panelWindow !== null && !panelWindow.win.isDestroyed()) {
    const event: AvatarChangedEvent = { activeId: state.active?.id ?? null }
    panelWindow.win.webContents.send(IPC.avatarChanged, event)
  }
  pluginRegistry.emitAvatarChanged(state.active)
}

ipcMain.on(IPC.setInteractive, (event, interactive: unknown) => {
  const petWindow = currentPetWindow(event)
  if (!petWindow) return
  if (typeof interactive !== 'boolean') return
  if (petWindow.overlay !== null || petWindow.dragTimer !== null) return
  requestIgnore(petWindow, !interactive)
})

ipcMain.on(IPC.dragStart, (event) => {
  const petWindow = currentPetWindow(event)
  if (!petWindow || petWindow.overlay !== null || petWindow.dragTimer !== null) return
  if (panelSession.isOpen) return
  const cursor = screen.getCursorScreenPoint()
  petWindow.dragOffset = {
    x: cursor.x - petWindow.baseRect.x,
    y: cursor.y - petWindow.baseRect.y,
  }
  petWindow.dragTimer = setInterval(() => {
    if (pet !== petWindow || petWindow.win.isDestroyed()) {
      stopDrag(petWindow)
      return
    }
    const point = screen.getCursorScreenPoint()
    const offset = petWindow.dragOffset ?? {
      x: petWindow.baseRect.width / 2,
      y: petWindow.baseRect.height / 2,
    }
    const area = workAreaForPoint(point)
    const pos = clampToWorkArea({ x: point.x - offset.x, y: point.y - offset.y }, area, {
      width: petWindow.baseRect.width,
      height: petWindow.baseRect.height,
    })
    movePetTo(petWindow, { x: Math.round(pos.x), y: Math.round(pos.y) })
  }, DRAG_POLL_MS)
})

ipcMain.on(IPC.dragEnd, (event) => {
  const petWindow = currentPetWindow(event)
  if (!petWindow) return
  stopDrag(petWindow)
  persistPetPosition(petWindow)
})

ipcMain.on(IPC.openBubble, (event) => {
  const petWindow = currentPetWindow(event)
  if (!petWindow || petWindow.overlay !== null || petWindow.walkTimer !== null) return
  openOverlay(petWindow, {
    kind: 'bubble',
    layout: layoutBubble(petWindow.baseRect, BUBBLE_SIZE, workAreaForPoint(petCenter(petWindow))),
    size: BUBBLE_SIZE,
  })
})

ipcMain.on(IPC.closeBubble, (event) => {
  const petWindow = currentPetWindow(event)
  if (!petWindow) return
  resetOverlay(petWindow)
})

ipcMain.on(IPC.openMenu, (event) => {
  const petWindow = currentPetWindow(event)
  if (
    !petWindow ||
    petWindow.overlay !== null ||
    petWindow.dragTimer !== null ||
    petWindow.walkTimer !== null
  ) {
    return
  }
  const workArea = workAreaForPoint(petCenter(petWindow))
  if (menuStyle === 'wheel') {
    openOverlay(petWindow, {
      kind: 'menu',
      layout: layoutWheel(petWindow.baseRect, WHEEL_MENU_SIZE, workArea),
      size: WHEEL_MENU_SIZE,
    })
    return
  }
  const menuSize = contextMenuSize(pluginRegistry.menuCommands().length)
  openOverlay(petWindow, {
    kind: 'menu',
    layout: layoutContextMenu(petWindow.baseRect, menuSize, workArea),
    size: menuSize,
  })
})

ipcMain.handle(IPC.getMenuStyle, (event) => {
  if (!currentPetWindow(event)) return DEFAULT_MENU_STYLE
  return menuStyle
})

ipcMain.handle(IPC.setMenuStyle, (event, style: unknown) => {
  if (!currentPetWindow(event)) return
  if (style !== 'wheel' && style !== 'vertical') return
  setMenuStyle(style)
})

ipcMain.on(IPC.closeMenu, (event) => {
  const petWindow = currentPetWindow(event)
  if (!petWindow || petWindow.overlay?.kind !== 'menu') return
  resetOverlay(petWindow)
})

ipcMain.on(IPC.menuAction, (event, action: unknown) => {
  const petWindow = currentPetWindow(event)
  if (!petWindow) return
  if (typeof action !== 'string') return
  if (!(MENU_ACTIONS as readonly string[]).includes(action)) return

  if (action === 'quit') {
    quitApp()
    return
  }
  resetOverlay(petWindow)
  if (action === 'about') {
    void dialog.showMessageBox(petWindow.win, {
      type: 'info',
      title: '关于 PetHub',
      message: 'PetHub',
      detail: '自用桌宠插件工作台（首版开发中）',
      buttons: ['好的'],
    })
  } else if (action === 'hide') {
    hidePetToTray()
  }
})

ipcMain.on(IPC.hideToTray, (event) => {
  const petWindow = currentPetWindow(event)
  if (!petWindow) return
  hidePetToTray()
})

async function runPluginCommand(commandId: string): Promise<void> {
  const command = pluginRegistry.findCommand(commandId)
  if (command === undefined) throw new Error(`命令不存在：${commandId}`)
  if (pluginManager !== null) {
    await pluginManager.runCommand(commandId)
    return
  }
  try {
    await command.run()
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    pluginRegistry.recordError({
      pluginId: command.pluginId,
      stage: 'runtime',
      message: `命令「${command.label}」执行失败：${message}`,
    })
    console.error(`[plugins] ${command.pluginId} 命令执行失败：${message}`)
    throw err
  }
}

ipcMain.handle(IPC.getCommands, (event) => {
  if (!currentPetWindow(event)) return []
  return pluginRegistry.menuCommands()
})

ipcMain.on(IPC.runCommand, (event, commandId: unknown) => {
  const petWindow = currentPetWindow(event)
  if (!petWindow || typeof commandId !== 'string') return
  const command = pluginRegistry.findCommand(commandId)
  if (!command) return
  resetOverlay(petWindow)
  void runPluginCommand(commandId).catch((err: unknown) => {
    console.error(
      `[plugins] ${command.pluginId} 命令执行失败：${err instanceof Error ? err.message : String(err)}`,
    )
  })
})

ipcMain.on(IPC.panelClose, (event) => {
  if (!currentPanelWindow(event)) return
  closePluginPanel({ restorePet: true })
})

ipcMain.on(IPC.panelSelectTab, (event, pluginId: unknown, panelId: unknown) => {
  const owned = currentPanelWindow(event)
  if (!owned || typeof pluginId !== 'string' || typeof panelId !== 'string') return
  selectPanelTabInternal(owned, pluginId, panelId)
})

ipcMain.on(IPC.panelCloseTab, (event, pluginId: unknown, panelId: unknown) => {
  const owned = currentPanelWindow(event)
  if (!owned || typeof pluginId !== 'string' || typeof panelId !== 'string') return
  closePanelTabInternal(owned, pluginId, panelId, { restorePet: true })
})

ipcMain.on(IPC.panelDragStart, (event) => {
  const owned = currentPanelWindow(event)
  if (!owned || owned.dragTimer !== null) return
  const win = owned.win
  const cursor = screen.getCursorScreenPoint()
  const bounds = win.getBounds()
  const size = panelSession.current?.panelRect ?? bounds
  owned.dragOffset = { x: cursor.x - bounds.x, y: cursor.y - bounds.y }
  owned.dragTimer = setInterval(() => {
    if (panelWindow !== owned || win.isDestroyed()) {
      stopPanelDrag(owned)
      return
    }
    const point = screen.getCursorScreenPoint()
    const offset = owned.dragOffset ?? { x: size.width / 2, y: size.height / 2 }
    const pos = clampToWorkArea(
      { x: point.x - offset.x, y: point.y - offset.y },
      workAreaForPoint(point),
      { width: size.width, height: size.height },
    )
    win.setBounds({
      x: Math.round(pos.x),
      y: Math.round(pos.y),
      width: size.width,
      height: size.height,
    })
  }, DRAG_POLL_MS)
})

ipcMain.on(IPC.panelDragEnd, (event) => {
  const owned = currentPanelWindow(event)
  if (!owned) return
  stopPanelDrag(owned)
  followMovedPanel(owned.win, owned, true)
})

ipcMain.on(IPC.panelResizeStart, (event) => {
  const owned = currentPanelWindow(event)
  if (!owned || owned.resizeTimer !== null) return
  const win = owned.win
  const origin = screen.getCursorScreenPoint()
  const anchor = win.getBounds()
  owned.resizeTimer = setInterval(() => {
    if (panelWindow !== owned || win.isDestroyed()) {
      stopPanelResize(owned)
      return
    }
    const point = screen.getCursorScreenPoint()
    const area = workAreaForPoint({
      x: anchor.x + anchor.width / 2,
      y: anchor.y + anchor.height / 2,
    })
    const wanted = clampPanelSize({
      width: anchor.width + (point.x - origin.x),
      height: anchor.height + (point.y - origin.y),
    })
    applyPanelResize(owned, {
      x: anchor.x,
      y: anchor.y,
      width: Math.min(wanted.width, Math.max(PANEL_MIN_SIZE.width, area.x + area.width - anchor.x)),
      height: Math.min(
        wanted.height,
        Math.max(PANEL_MIN_SIZE.height, area.y + area.height - anchor.y),
      ),
    })
  }, DRAG_POLL_MS)
})

ipcMain.on(IPC.panelResizeEnd, (event) => {
  const owned = currentPanelWindow(event)
  if (!owned) return
  stopPanelResize(owned)
  const session = panelSession.current
  if (session === null) return
  const key = panelSizeKey(owned.state.pluginId, owned.state.panelId)
  const size = { width: session.panelRect.width, height: session.panelRect.height }
  panelSizes[key] = size
  owned.tabSizes.set(panelTabKey(owned.state), size)
  savePanelSize(PANEL_SIZES_PATH, key, size)
})

ipcMain.on(IPC.panelZoom, (event, delta: unknown) => {
  const owned = currentPanelWindow(event)
  if (!owned || owned.win.isDestroyed()) return
  if (typeof delta !== 'number' || !Number.isFinite(delta)) return
  const contents = owned.win.webContents
  contents.setZoomFactor(clampPanelZoom(contents.getZoomFactor(), delta))
})

ipcMain.handle(IPC.panelGetState, (event) => {
  const owned = currentPanelWindow(event)
  return owned ? owned.state : null
})

function resolvePanelPlugin(owned: PanelWindow, requested: unknown): string {
  if (requested === undefined || requested === null) return owned.state.pluginId
  if (typeof requested === 'string' && owned.state.tabs.some((tab) => tab.pluginId === requested)) {
    return requested
  }
  throw new Error('面板不属于该插件')
}

ipcMain.handle(IPC.panelSay, (event, text: unknown, pluginId: unknown) => {
  const owned = currentPanelWindow(event)
  if (!owned) return
  if (typeof text !== 'string' || text.trim() === '') return
  showPluginSay(resolvePanelPlugin(owned, pluginId), text.trim())
})

ipcMain.handle(
  IPC.panelToPlugin,
  async (event, action: unknown, payload: unknown, pluginId: unknown) => {
    const owned = currentPanelWindow(event)
    if (!owned) throw new Error('面板已关闭')
    if (typeof action !== 'string' || action.trim() === '') {
      throw new Error('send 需要非空 action')
    }
    if (pluginManager === null) return undefined
    return pluginManager.emitPanelMessage(
      resolvePanelPlugin(owned, pluginId),
      action.trim(),
      payload,
    )
  },
)

ipcMain.handle(IPC.emoteGet, () => pluginEmote?.action ?? null)

function requirePanelManagement(pluginId: string): void {
  if (!pluginRegistry.hasPermission(pluginId, 'management')) {
    throw new Error(`插件「${pluginId}」未声明 "management" 权限，无法管理插件`)
  }
}

ipcMain.handle(IPC.panelPluginsList, (event, pluginId: unknown) => {
  const owned = currentPanelWindow(event)
  if (!owned) return []
  requirePanelManagement(resolvePanelPlugin(owned, pluginId))
  return pluginManager === null ? [] : pluginManager.list()
})

ipcMain.handle(
  IPC.panelPluginsSetEnabled,
  async (event, id: unknown, enabled: unknown, pluginId: unknown) => {
    const owned = currentPanelWindow(event)
    if (!owned) return
    requirePanelManagement(resolvePanelPlugin(owned, pluginId))
    if (typeof id !== 'string' || typeof enabled !== 'boolean') {
      throw new Error('setEnabled 需要插件 id 与布尔开关')
    }
    if (pluginManager !== null) await pluginManager.setEnabled(id, enabled)
  },
)

ipcMain.handle(IPC.panelPluginsReveal, async (event, id: unknown, pluginId: unknown) => {
  const owned = currentPanelWindow(event)
  if (!owned) return
  requirePanelManagement(resolvePanelPlugin(owned, pluginId))
  if (typeof id !== 'string') throw new Error('reveal 需要插件 id')
  if (pluginManager !== null) await pluginManager.reveal(id)
})

ipcMain.handle(IPC.panelPluginsErrors, (event, pluginId: unknown) => {
  const owned = currentPanelWindow(event)
  if (!owned) return []
  requirePanelManagement(resolvePanelPlugin(owned, pluginId))
  return pluginManager === null ? [] : pluginManager.errors()
})

ipcMain.handle(IPC.panelPluginsLogs, (event, pluginId: unknown) => {
  const owned = currentPanelWindow(event)
  if (!owned) return []
  requirePanelManagement(resolvePanelPlugin(owned, pluginId))
  return pluginManager === null ? [] : pluginManager.logs()
})

ipcMain.handle(IPC.panelPluginsTemplates, (event, pluginId: unknown) => {
  const owned = currentPanelWindow(event)
  if (!owned) return []
  requirePanelManagement(resolvePanelPlugin(owned, pluginId))
  return pluginManager === null ? [] : pluginManager.templates()
})

ipcMain.handle(IPC.panelPluginsScaffold, async (event, input: unknown, pluginId: unknown) => {
  const owned = currentPanelWindow(event)
  if (!owned) throw new Error('面板已关闭')
  requirePanelManagement(resolvePanelPlugin(owned, pluginId))
  if (pluginManager === null) throw new Error('插件管理器尚未就绪')
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('scaffold 需要插件信息')
  }
  const raw = input as Record<string, unknown>
  return pluginManager.scaffold({
    id: typeof raw.id === 'string' ? raw.id : '',
    name: typeof raw.name === 'string' ? raw.name : '',
    ...(typeof raw.icon === 'string' ? { icon: raw.icon } : {}),
    ...(typeof raw.template === 'string' ? { template: raw.template } : {}),
  })
})

ipcMain.handle(IPC.panelPluginsInstallFolder, async (event, pluginId: unknown) => {
  const owned = currentPanelWindow(event)
  if (!owned) throw new Error('面板已关闭')
  requirePanelManagement(resolvePanelPlugin(owned, pluginId))
  if (pluginManager === null) throw new Error('插件管理器尚未就绪')
  return pluginManager.installFromFolder()
})

ipcMain.handle(IPC.panelCommandsList, (event) => {
  if (!currentPanelWindow(event)) return []
  return pluginManager === null ? pluginRegistry.commandInfos() : pluginManager.commandsList()
})

ipcMain.handle(IPC.panelCommandsRun, async (event, id: unknown) => {
  const owned = currentPanelWindow(event)
  if (!owned) throw new Error('没有可用的面板窗口')
  if (typeof id !== 'string' || id.trim() === '') throw new Error('run 需要命令 id')
  await runPluginCommand(id.trim())
})

ipcMain.handle(IPC.avatarGetState, () => avatarService.state())

ipcMain.handle(IPC.avatarList, (event) => {
  if (!currentPanelWindow(event)) return []
  return avatarService.list()
})

ipcMain.handle(IPC.avatarActivate, (event, id: unknown, pluginId: unknown) => {
  const owned = currentPanelWindow(event)
  if (!owned) throw new Error('没有可用的面板窗口')
  if (typeof id !== 'string' || id.trim() === '') throw new Error('activate 需要形象 id')
  const owner = resolvePanelPlugin(owned, pluginId)
  if (!pluginRegistry.hasPermission(owner, 'avatar')) {
    throw new Error(`插件「${owner}」未声明 "avatar" 权限，无法切换形象`)
  }
  avatarService.activate(id.trim(), `面板 ${owner}`)
})

ipcMain.handle(IPC.avatarReveal, async (event) => {
  if (!currentPanelWindow(event)) return
  const result = await shell.openPath(AVATAR_DIR)
  if (result !== '') throw new Error(`打开形象目录失败：${result}`)
})

ipcMain.handle(IPC.avatarApplied, (event, id: unknown) => {
  if (!currentPetWindow(event)) return
  if (typeof id !== 'string') return
  console.log(`[avatar] 已挂载形象 ${id}`)
})

ipcMain.handle(IPC.avatarFailed, (event, id: unknown, error: unknown) => {
  if (!currentPetWindow(event)) return
  if (typeof id !== 'string') return
  const message = typeof error === 'string' && error.trim() !== '' ? error.trim() : '未知错误'
  avatarService.reportFailed(id, message)
})

function reflowPetIntoWorkArea(): void {
  if (!pet || pet.win.isDestroyed()) return
  stopDrag(pet)
  if (panelSession.isOpen) closePluginPanel({ restorePet: true })
  const center = petCenter(pet)
  const area = workAreaForPoint(center)
  const pos = clampToWorkArea({ x: pet.baseRect.x, y: pet.baseRect.y }, area, {
    width: pet.baseRect.width,
    height: pet.baseRect.height,
  })
  pet.baseRect = { ...pet.baseRect, x: Math.round(pos.x), y: Math.round(pos.y) }
  if (pet.overlay !== null) {
    resetOverlay(pet)
  } else {
    pet.win.setBounds(pet.baseRect)
  }
  persistPetPosition(pet)
}

const PLUGIN_ASSET_HOSTS: Record<string, string> = {
  panel: 'panel.js',
  avatar: 'avatar.js',
}

function registerPanelProtocol(): void {
  protocol.handle(PANEL_SCHEME, (request) => {
    let url: URL
    try {
      url = new URL(request.url)
    } catch {
      return new Response('Not Found', { status: 404 })
    }
    const expectedFile = PLUGIN_ASSET_HOSTS[url.hostname]
    if (expectedFile === undefined) return new Response('Not Found', { status: 404 })
    const parts = url.pathname.split('/').filter(Boolean)
    if (parts.length !== 2 || parts[1] !== expectedFile) {
      return new Response('Not Found', { status: 404 })
    }
    let pluginId: string
    try {
      pluginId = decodeURIComponent(parts[0])
    } catch {
      return new Response('Not Found', { status: 404 })
    }
    if (!PLUGIN_ID_PATTERN.test(pluginId)) return new Response('Not Found', { status: 404 })
    const target = join(PLUGIN_BUILD_DIR, pluginId, expectedFile)
    if (!existsSync(target)) return new Response('Not Found', { status: 404 })
    return net.fetch(pathToFileURL(target).toString())
  })
}

function registerAvatarProtocol(): void {
  // 图集皮肤包的 pet-atlas.json 由渲染进程 fetch 读取，需要放行跨源读取
  const corsHeaders = { 'Access-Control-Allow-Origin': '*' }
  const notFound = (): Response => new Response('Not Found', { status: 404, headers: corsHeaders })
  protocol.handle(AVATAR_SCHEME, async (request) => {
    let url: URL
    try {
      url = new URL(request.url)
    } catch {
      return notFound()
    }
    if (url.hostname !== 'packs') return notFound()
    const parts = url.pathname.split('/').filter(Boolean)
    if (parts.length < 3 || parts[0] !== 'user') {
      return notFound()
    }
    let id: string
    let rel: string
    try {
      id = decodeURIComponent(parts[1])
      rel = parts
        .slice(2)
        .map((part) => decodeURIComponent(part))
        .join('/')
    } catch {
      return notFound()
    }
    if (!PLUGIN_ID_PATTERN.test(id)) return notFound()
    const target = avatarService.resolveUserAsset(id, rel)
    if (target === null) return notFound()
    const fileResponse = await net.fetch(pathToFileURL(target).toString())
    const headers = new Headers(fileResponse.headers)
    headers.set('Access-Control-Allow-Origin', '*')
    return new Response(fileResponse.body, { status: fileResponse.status, headers })
  })
}

function setupApplicationMenu(): void {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null)
    return
  }
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: app.name,
        submenu: [
          { role: 'about' },
          { type: 'separator' },
          { role: 'hide' },
          { role: 'hideOthers' },
          { role: 'unhide' },
          { type: 'separator' },
          { role: 'quit' },
        ],
      },
      {
        label: '编辑',
        submenu: [
          { role: 'undo' },
          { role: 'redo' },
          { type: 'separator' },
          { role: 'cut' },
          { role: 'copy' },
          { role: 'paste' },
          { role: 'selectAll' },
        ],
      },
      {
        label: '窗口',
        submenu: [{ role: 'minimize' }, { role: 'close' }],
      },
    ]),
  )
}

void app.whenReady().then(async () => {
  if (!hasSingleInstanceLock) return
  setupApplicationMenu()
  panelSizes = loadPanelSizes(PANEL_SIZES_PATH)
  registerPanelProtocol()
  registerAvatarProtocol()
  createTray()
  const httpService = createHttpService({
    fetchImpl: (url, init) => net.fetch(url, init),
    confirmDomain: confirmDomainAccess,
  })
  const pluginStorage = createPluginStorage({ baseDir: PLUGIN_STORAGE_DIR })
  const clipboardHistory = createClipboardHistory()
  try {
    clipboardHistory.replace(await loadClipboardHistory(CLIPBOARD_HISTORY_PATH))
  } catch (err) {
    console.error(`[clipboard] 读取历史失败：${err instanceof Error ? err.message : String(err)}`)
  }
  const clipboardService = createClipboardService({
    history: clipboardHistory,
    read: () => clipboard.readText(),
    write: (text) => clipboard.writeText(text),
    initialText: await clipboard.readText(),
    persist: (entries) => {
      void saveClipboardHistory(CLIPBOARD_HISTORY_PATH, entries).catch((err: unknown) => {
        console.error(
          `[clipboard] 保存历史失败：${err instanceof Error ? err.message : String(err)}`,
        )
      })
    },
    onChange: (entry) => {
      if (panelWindow !== null && !panelWindow.win.isDestroyed()) {
        panelWindow.win.webContents.send(IPC.clipboardChanged, entry)
      }
      pluginManager?.emitClipboardEntry(entry)
    },
  })
  const clipboardTimer = setInterval(() => {
    void clipboardService.poll()
  }, CLIPBOARD_POLL_MS)
  cleanup.add(() => clearInterval(clipboardTimer))
  const hotkeyService = createHotkeyService({
    register: (accelerator, handler) => globalShortcut.register(accelerator, handler),
    unregister: (accelerator) => globalShortcut.unregister(accelerator),
  })
  cleanup.add(() => hotkeyService.dispose())

  ipcMain.handle(IPC.panelClipboardWrite, (event, text: unknown) => {
    if (!currentPanelWindow(event)) return
    if (typeof text !== 'string') throw new Error('剪贴板内容必须是字符串')
    return clipboardService.writeText(text)
  })
  ipcMain.handle(IPC.panelClipboardRead, (event) => {
    if (!currentPanelWindow(event)) return ''
    return clipboardService.readText()
  })
  ipcMain.handle(IPC.panelClipboardHistory, (event) => {
    if (!currentPanelWindow(event)) return []
    return clipboardService.history()
  })
  ipcMain.handle(IPC.panelClipboardRemove, async (event, id: unknown) => {
    if (!currentPanelWindow(event)) return
    if (typeof id !== 'string') throw new Error('removeClipboardEntry 需要条目 id')
    await clipboardService.remove(id)
  })
  ipcMain.handle(IPC.panelClipboardClear, async (event) => {
    if (!currentPanelWindow(event)) return
    await clipboardService.clear()
  })
  ipcMain.handle(IPC.panelStorageGet, (event, key: unknown, pluginId: unknown) => {
    const owned = currentPanelWindow(event)
    if (!owned) return undefined
    if (typeof key !== 'string') throw new Error('storage.get 需要 key')
    return pluginStorage.get(resolvePanelPlugin(owned, pluginId), key)
  })
  ipcMain.handle(
    IPC.panelStorageSet,
    async (event, key: unknown, value: unknown, pluginId: unknown) => {
      const owned = currentPanelWindow(event)
      if (!owned) return
      if (typeof key !== 'string') throw new Error('storage.set 需要 key')
      await pluginStorage.set(resolvePanelPlugin(owned, pluginId), key, value)
    },
  )
  ipcMain.handle(IPC.panelStorageRemove, async (event, key: unknown, pluginId: unknown) => {
    const owned = currentPanelWindow(event)
    if (!owned) return
    if (typeof key !== 'string') throw new Error('storage.remove 需要 key')
    await pluginStorage.remove(resolvePanelPlugin(owned, pluginId), key)
  })
  ipcMain.handle(IPC.panelHttpRequest, (event, request: unknown, pluginId: unknown) => {
    const owned = currentPanelWindow(event)
    if (!owned) throw new Error('面板已关闭，无法发送请求')
    const owner = resolvePanelPlugin(owned, pluginId)
    const permissions = pluginRegistry.getPlugin(owner)?.permissions ?? []
    return httpService.request(owner, permissions, request)
  })

  pluginManager = createPluginManager({
    roots: pluginRoots(),
    buildDir: PLUGIN_BUILD_DIR,
    sdkEntry: sdkEntryPath(),
    uiEntry: uiEntryPath(),
    resolveFrom: join(app.getAppPath(), 'package.json'),
    statePath: PLUGIN_STATE_PATH,
    logFile: PLUGIN_LOG_PATH,
    revealPlugin: async (dir) => {
      const result = await shell.openPath(dir)
      if (result !== '') console.error(`[plugins] 打开插件目录失败：${result}`)
    },
    scaffold: {
      templatesRoot: templatesRootPath(),
      userPluginsDir: join(DATA_DIR, 'plugins'),
      pickFolder: async () => {
        const options: Electron.OpenDialogOptions = {
          title: '选择要安装的插件文件夹',
          properties: ['openDirectory'],
        }
        const owner =
          panelWindow !== null && !panelWindow.win.isDestroyed() ? panelWindow.win : undefined
        const result =
          owner === undefined
            ? await dialog.showOpenDialog(options)
            : await dialog.showOpenDialog(owner, options)
        return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0]
      },
    },
    handlers: {
      openPanel: openPluginPanel,
      toast: showPluginToast,
      say: showPluginSay,
      emote: setPluginEmote,
      notify: showPluginNotification,
      reportError: (pluginId, message) => {
        const error = { pluginId, stage: 'runtime' as const, message }
        if (pluginManager !== null) pluginManager.recordError(error)
        else pluginRegistry.recordError(error)
        console.error(`[plugins] ${pluginId}：${message}`)
      },
      log: (pluginId, level, message) => {
        const line = `[plugin:${pluginId}] [${level}] ${message}`
        if (pluginManager !== null) pluginManager.recordLog(line)
        else console.log(line)
      },
    },
    services: {
      http: httpService,
      storage: pluginStorage,
      clipboard: clipboardService,
      hotkey: {
        register: (pluginId, accelerator, handler) =>
          hotkeyService.register(pluginId, accelerator, handler),
      },
      avatar: {
        list: () => Promise.resolve(avatarService.list()),
        active: () => Promise.resolve(avatarService.activeInfo()),
        activate: (by, id) => {
          avatarService.activate(id, `插件 ${by}`)
          return Promise.resolve()
        },
      },
    },
    log: (line) => console.log(line),
    onChanged: (registry, changedPluginIds) => {
      pluginRegistry = registry
      applyEmoteTransition(clearEmoteOnPluginUnload(pluginEmote, (id) => registry.hasPlugin(id)))
      if (pet !== null && !pet.win.isDestroyed()) {
        pet.win.webContents.send(IPC.commands, registry.menuCommands())
      }
      if (panelWindow !== null && !panelWindow.win.isDestroyed()) {
        const owned = panelWindow
        for (const tab of [...owned.state.tabs]) {
          if (!registry.hasPlugin(tab.pluginId)) {
            closePanelTabInternal(owned, tab.pluginId, tab.panelId, { restorePet: true })
          }
        }
        if (panelWindow === owned && !owned.win.isDestroyed()) {
          if (
            changedPluginIds === undefined ||
            owned.state.tabs.some((tab) => changedPluginIds.includes(tab.pluginId))
          ) {
            owned.win.webContents.send(IPC.panelReload)
          }
        }
      }
      const renderers = registry.avatarRenderers()
      const signature = [...renderers]
        .map(([renderer, entry]) => `${renderer}:${entry.pluginId}:${entry.hasBundle ? 1 : 0}`)
        .sort()
        .join('|')
      if (signature !== lastRendererSignature) {
        lastRendererSignature = signature
        avatarService.refresh()
      }
    },
  })
  await pluginManager.reload()
  pluginManager.startWatching()
  avatarService.startWatching()
  createWindow()

  screen.on('display-metrics-changed', reflowPetIntoWorkArea)
  screen.on('display-added', reflowPetIntoWorkArea)
  screen.on('display-removed', reflowPetIntoWorkArea)

  let quitReady = false
  app.on('before-quit', (event) => {
    isQuitting = true
    if (quitReady) return
    event.preventDefault()
    closePluginPanel({ restorePet: false })
    avatarService.dispose()
    cleanup.runAll()
    void (pluginManager?.dispose() ?? Promise.resolve()).finally(() => {
      quitReady = true
      app.quit()
    })
  })

  app.on('activate', () => {
    showPet()
  })
})

app.on('window-all-closed', () => {
  if (shouldQuitOnWindowAllClosed({ hiddenToTray, isQuitting, platform: process.platform })) {
    quitApp()
  }
})
