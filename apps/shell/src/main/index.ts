import { join } from 'node:path'
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  screen,
  Tray,
  type Rectangle,
} from 'electron'
import { APP_DATA_DIR } from './appPaths'
import { createPetWindowOptions, PET_SIZE } from './petWindowOptions'
import { layoutBubble, layoutContextMenu, type OverlayLayoutResult } from './overlayLayout'
import {
  createPassThroughState,
  flushPassThrough,
  forcePassThrough,
  pendingPassThroughDelay,
  requestPassThrough,
  type PassThroughState,
} from './passThrough'
import { clampToWorkArea, resolvePetPosition, workAreaAt, type WorkArea } from './placement'
import { loadSettings, savePetPosition } from './settings'
import { createCleanupRegistry, shouldQuitOnWindowAllClosed } from './lifecycle'
import { loadPlugins } from './plugins/loader'
import { PluginRegistry } from './plugins/registry'
import {
  BUBBLE_SIZE,
  contextMenuSize,
  IPC,
  type OverlayKind,
  type PetLayout,
  type Point,
  type Size,
} from '../shared/ipc'

app.setPath('userData', APP_DATA_DIR)

const SETTINGS_PATH = join(APP_DATA_DIR, 'settings.json')
const PET_DIMENSIONS = { width: PET_SIZE, height: PET_SIZE }
const DRAG_POLL_MS = 16
const MENU_ACTIONS = ['about', 'hide', 'quit'] as const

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
}

let pet: PetWindow | null = null
let tray: Tray | null = null
let hiddenToTray = false
let isQuitting = false
let pluginRegistry = new PluginRegistry()
const cleanup = createCleanupRegistry()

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

function primaryWorkArea(): WorkArea {
  return screen.getPrimaryDisplay().workArea
}

function allWorkAreas(): WorkArea[] {
  return screen.getAllDisplays().map((display) => display.workArea)
}

function workAreaForPoint(point: Point): WorkArea {
  return workAreaAt(point, primaryWorkArea(), allWorkAreas())
}

function initialBaseRect(): Rectangle {
  const saved = loadSettings(SETTINGS_PATH).petPosition
  const { x, y } = resolvePetPosition(saved, primaryWorkArea(), allWorkAreas(), PET_DIMENSIONS)
  return { x, y, ...PET_DIMENSIONS }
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

function movePetTo(petWindow: PetWindow, position: Point): void {
  if (position.x === petWindow.baseRect.x && position.y === petWindow.baseRect.y) return
  petWindow.baseRect = { ...petWindow.baseRect, x: position.x, y: position.y }
  if (!petWindow.win.isDestroyed()) petWindow.win.setPosition(position.x, position.y)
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
    if (pet === petWindow) pet = null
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
    persistPetPosition(pet)
    stopDrag(pet)
    if (!pet.win.isDestroyed()) pet.win.destroy()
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
  cleanup.runAll()
  app.quit()
}

function trayIconPath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'tray-icon.png')
    : join(app.getAppPath(), 'resources', 'tray-icon.png')
}

function createTray(): void {
  if (tray !== null) return
  const icon = nativeImage.createFromPath(trayIconPath())
  const created = new Tray(icon)
  created.setToolTip('PetHub')
  created.setContextMenu(
    Menu.buildFromTemplate([
      { label: '唤回宠物', click: () => showPet() },
      { label: '收进托盘', click: () => hidePetToTray() },
      { type: 'separator' },
      { label: '退出 PetHub', click: () => quitApp() },
    ]),
  )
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

function petCenter(petWindow: PetWindow): Point {
  return {
    x: petWindow.baseRect.x + PET_SIZE / 2,
    y: petWindow.baseRect.y + PET_SIZE / 2,
  }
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
    const offset = petWindow.dragOffset ?? { x: PET_SIZE / 2, y: PET_SIZE / 2 }
    const area = workAreaForPoint(point)
    const pos = clampToWorkArea(
      { x: point.x - offset.x, y: point.y - offset.y },
      area,
      PET_DIMENSIONS,
    )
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
  if (!petWindow || petWindow.overlay !== null) return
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
  if (!petWindow || petWindow.overlay !== null || petWindow.dragTimer !== null) return
  const menuSize = contextMenuSize(pluginRegistry.menuCommands().length)
  openOverlay(petWindow, {
    kind: 'menu',
    layout: layoutContextMenu(petWindow.baseRect, menuSize, workAreaForPoint(petCenter(petWindow))),
    size: menuSize,
  })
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
  Promise.resolve()
    .then(() => command.run())
    .catch((err: unknown) => {
      const message = err instanceof Error ? err.message : String(err)
      pluginRegistry.recordError({
        pluginId: command.pluginId,
        stage: 'runtime',
        message: `命令「${command.label}」执行失败：${message}`,
      })
      console.error(`[plugins] ${command.pluginId} 命令执行失败：${message}`)
    })
})

function reflowPetIntoWorkArea(): void {
  if (!pet || pet.win.isDestroyed()) return
  stopDrag(pet)
  const center = { x: pet.baseRect.x + PET_SIZE / 2, y: pet.baseRect.y + PET_SIZE / 2 }
  const area = workAreaForPoint(center)
  const pos = clampToWorkArea({ x: pet.baseRect.x, y: pet.baseRect.y }, area, PET_DIMENSIONS)
  pet.baseRect = { ...pet.baseRect, x: Math.round(pos.x), y: Math.round(pos.y) }
  if (pet.overlay !== null) {
    resetOverlay(pet)
  } else {
    pet.win.setBounds(pet.baseRect)
  }
  persistPetPosition(pet)
}

void app.whenReady().then(async () => {
  Menu.setApplicationMenu(null)
  createTray()
  pluginRegistry = await loadPlugins({
    roots: [builtinPluginsRoot(), join(APP_DATA_DIR, 'plugins')],
    buildDir: join(APP_DATA_DIR, 'plugin-build'),
    sdkEntry: sdkEntryPath(),
  })
  createWindow()

  screen.on('display-metrics-changed', reflowPetIntoWorkArea)
  screen.on('display-added', reflowPetIntoWorkArea)
  screen.on('display-removed', reflowPetIntoWorkArea)

  app.on('before-quit', () => {
    isQuitting = true
    cleanup.runAll()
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
