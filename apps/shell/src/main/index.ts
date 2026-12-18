import { join } from 'node:path'
import { app, BrowserWindow } from 'electron'
import { APP_DATA_DIR } from './appPaths'

app.setPath('userData', APP_DATA_DIR)

function createWindow(): void {
  const win = new BrowserWindow({
    width: 900,
    height: 600,
    show: false,
    title: 'PetHub',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
    },
  })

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
