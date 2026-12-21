import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import {
  IPC,
  type MenuCommand,
  type PetHostApi,
  type PetLayout,
  type PetMenuAction,
} from '../shared/ipc'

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
  getCommands: () => ipcRenderer.invoke(IPC.getCommands) as Promise<MenuCommand[]>,
  runCommand: (commandId: string) => ipcRenderer.send(IPC.runCommand, commandId),
  onCommands: (listener) => {
    const handler = (_event: IpcRendererEvent, commands: MenuCommand[]): void => listener(commands)
    ipcRenderer.on(IPC.commands, handler)
    return () => {
      ipcRenderer.removeListener(IPC.commands, handler)
    }
  },
}

contextBridge.exposeInMainWorld('petHost', api)
