import type { BrowserWindowConstructorOptions } from 'electron'
import { PET_SIZE, type Point, type Size } from '../shared/ipc'

export { PET_SIZE }

export function createPetWindowOptions(
  position: Point,
  preloadPath: string,
  size: Size = { width: PET_SIZE, height: PET_SIZE },
): BrowserWindowConstructorOptions {
  return {
    width: size.width,
    height: size.height,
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