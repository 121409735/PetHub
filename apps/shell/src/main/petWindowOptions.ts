import type { BrowserWindowConstructorOptions } from 'electron'
import { PET_SIZE, type Point } from '../shared/ipc'

export { PET_SIZE }

export function createPetWindowOptions(
  position: Point,
  preloadPath: string,
): BrowserWindowConstructorOptions {
  return {
    width: PET_SIZE,
    height: PET_SIZE,
    x: position.x,
    y: position.y,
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
    webPreferences: { preload: preloadPath },
  }
}
