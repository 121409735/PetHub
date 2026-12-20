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
import { placeBottomRight } from './placement'
import { BUBBLE_SIZE, IPC, type PetLayout } from '../shared/ipc'

app.setPath('userData', APP_DATA_DIR)

interface PetWindow {
  win: BrowserWindow
  passThrough: PassThroughState
  flushTimer: NodeJS.Timeout | null
  baseRect: Rectangle
  overlay: OverlayLayoutResult | null
}

let pet: PetWindow | null = null

function baseRectForPrimary(): Rectangle {
  const { workArea } = screen.getPrimaryDisplay()
  const { x, y } = placeBottomRight(workArea, { width: PET_SIZE, height: PET_SIZE })
  return { x, y, width: PET_SIZE, height: PET_SIZE }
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

function resetOverlay(petWindow: PetWindow): void {
  petWindow.overlay = null
  petWindow.win.setBounds(petWindow.baseRect)
  petWindow.passThrough = forcePassThrough(true, Date.now())
  applyPassThrough(petWindow, true)
  sendLayout(petWindow)
}

function createWindow(): void {
  const { workArea } = screen.getPrimaryDisplay()
  const win = new BrowserWindow(
    createPetWindowOptions(workArea, join(__dirname, '../preload/index.js')),
  )
  Menu.setApplicationMenu(null)

  const petWindow: PetWindow = {
    win,
    passThrough: createPassThroughState(),
    flushTimer: null,
    baseRect: baseRectForPrimary(),
    overlay: null,
  }
  pet = petWindow
  applyPassThrough(petWindow, true)

  win.on('ready-to-show', () => {
    win.show()
  })

  win.on('closed', () => {
    if (petWindow.flushTimer !== null) clearTimeout(petWindow.flushTimer)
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
  if (petWindow.overlay !== null) return
  requestIgnore(petWindow, !interactive)
})

ipcMain.on(IPC.openBubble, (event) => {
  const petWindow = currentPetWindow(event)
  if (!petWindow || petWindow.overlay !== null) return
  const { workArea } = screen.getPrimaryDisplay()
  petWindow.overlay = layoutBubble(petWindow.baseRect, BUBBLE_SIZE, workArea)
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

void app.whenReady().then(() => {
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
