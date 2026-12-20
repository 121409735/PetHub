import { join } from 'node:path'
import { app, BrowserWindow, Menu, screen } from 'electron'
import { APP_DATA_DIR } from './appPaths'
import { createPetWindowOptions } from './petWindowOptions'

app.setPath('userData', APP_DATA_DIR)

function createWindow(): void {
  const { workArea } = screen.getPrimaryDisplay()
  const win = new BrowserWindow(
    createPetWindowOptions(workArea, join(__dirname, '../preload/index.js')),
  )
  Menu.setApplicationMenu(null)

  win.on('ready-to-show', () => {
    win.show()
  })

  const devServerUrl = process.env.ELECTRON_RENDERER_URL
  if (!app.isPackaged && devServerUrl) {
    void win.loadURL(devServerUrl)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

void app.whenReady().then(() => {
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
