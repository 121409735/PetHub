import { join } from 'node:path'
import { app, BrowserWindow, ipcMain, Menu, screen, type Rectangle } from 'electron'
import { APP_DATA_DIR } from './appPaths'
import { createPetWindowOptions, PET_SIZE } from './petWindowOptions'
import { layoutBubble, type OverlayLayoutResult } from './overlayLayout'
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
import { BUBBLE_SIZE, IPC, type PetLayout, type Point } from '../shared/ipc'

app.setPath('userData', APP_DATA_DIR)

const SETTINGS_PATH = join(APP_DATA_DIR, 'settings.json')
const PET_DIMENSIONS = { width: PET_SIZE, height: PET_SIZE }
const DRAG_POLL_MS = 16

interface PetWindow {
  win: BrowserWindow
  passThrough: PassThroughState
  flushTimer: NodeJS.Timeout | null
  dragTimer: NodeJS.Timeout | null
  dragOffset: Point | null
  baseRect: Rectangle
  overlay: OverlayLayoutResult | null
}

let pet: PetWindow | null = null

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
  return {
    petOffset: petWindow.overlay.petOffset,
    overlay: {
      kind: 'bubble',
      offset: petWindow.overlay.overlayOffset,
      size: { width: BUBBLE_SIZE.width, height: BUBBLE_SIZE.height },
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
  petWindow.win.setBounds(petWindow.baseRect)
  petWindow.passThrough = forcePassThrough(true, Date.now())
  applyPassThrough(petWindow, true)
  sendLayout(petWindow)
}

function createWindow(): void {
  const baseRect = initialBaseRect()
  const win = new BrowserWindow(
    createPetWindowOptions(
      { x: baseRect.x, y: baseRect.y },
      join(__dirname, '../preload/index.js'),
    ),
  )
  Menu.setApplicationMenu(null)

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

function currentPetWindow(event: Electron.IpcMainEvent): PetWindow | null {
  if (!pet || pet.win.isDestroyed()) return null
  if (event.sender !== pet.win.webContents) return null
  return pet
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
  savePetPosition(SETTINGS_PATH, { x: petWindow.baseRect.x, y: petWindow.baseRect.y })
})

ipcMain.on(IPC.openBubble, (event) => {
  const petWindow = currentPetWindow(event)
  if (!petWindow || petWindow.overlay !== null) return
  const center = {
    x: petWindow.baseRect.x + PET_SIZE / 2,
    y: petWindow.baseRect.y + PET_SIZE / 2,
  }
  petWindow.overlay = layoutBubble(petWindow.baseRect, BUBBLE_SIZE, workAreaForPoint(center))
  petWindow.win.setBounds(petWindow.overlay.windowRect)
  petWindow.passThrough = forcePassThrough(false, Date.now())
  applyPassThrough(petWindow, false)
  sendLayout(petWindow)
})

ipcMain.on(IPC.closeBubble, (event) => {
  const petWindow = currentPetWindow(event)
  if (!petWindow) return
  resetOverlay(petWindow)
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
  savePetPosition(SETTINGS_PATH, { x: pet.baseRect.x, y: pet.baseRect.y })
}

void app.whenReady().then(() => {
  createWindow()

  screen.on('display-metrics-changed', reflowPetIntoWorkArea)
  screen.on('display-added', reflowPetIntoWorkArea)
  screen.on('display-removed', reflowPetIntoWorkArea)

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
