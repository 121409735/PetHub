import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC, type PetHostApi, type PetLayout, type PetMenuAction } from '../shared/ipc'

const api: PetHostApi = {
  setInteractive: (interactive) => ipcRenderer.send(IPC.setInteractive, interactive),
  dragStart: () => ipcRenderer.send(IPC.dragStart),
  dragEnd: () => ipcRenderer.send(IPC.dragEnd),
  hideToTray: () => ipcRenderer.send(IPC.hideToTray),
  openMenu: () => ipcRenderer.send(IPC.openMenu),
  closeMenu: () => ipcRenderer.send(IPC.closeMenu),
  menuAction: (action: PetMenuAction) => ipcRenderer.send(IPC.menuAction, action),
  openBubble: () => ipcRenderer.send(IPC.openBubble),
  closeBubble: () => ipcRenderer.send(IPC.closeBubble),
  onLayout: (listener) => {
    const handler = (_event: IpcRendererEvent, layout: PetLayout): void => listener(layout)
    ipcRenderer.on(IPC.layout, handler)
    return () => {
      ipcRenderer.removeListener(IPC.layout, handler)
    }
  },
}

contextBridge.exposeInMainWorld('petHost', api)
