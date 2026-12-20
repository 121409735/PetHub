import type { BrowserWindowConstructorOptions } from 'electron'
import { PET_SIZE } from '../shared/ipc'
import { placeBottomRight, type WorkArea } from './placement'

export { PET_SIZE }

export function createPetWindowOptions(
  workArea: WorkArea,
  preloadPath: string,
): BrowserWindowConstructorOptions {
  const { x, y } = placeBottomRight(workArea, { width: PET_SIZE, height: PET_SIZE })
  return {
    width: PET_SIZE,
    height: PET_SIZE,
    x,
    y,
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
