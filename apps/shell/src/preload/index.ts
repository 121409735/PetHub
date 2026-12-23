import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { AvatarAction } from '../shared/avatar'
import {
  IPC,
  type AvatarChangedEvent,
  type AvatarInfo,
  type AvatarState,
  type ClipboardEntry,
  type MenuCommand,
  type MenuStyle,
  type PanelHttpResponse,
  type PanelState,
  type PetHostApi,
  type PetMenuAction,
  type PetPanelApi,
  type PetPanelState,
  type PluginErrorInfo,
  type PluginInfo,
  type PluginScaffoldResult,
  type PluginTemplateInfo,
} from '../shared/ipc'

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, payload: T): void => listener(payload)
  ipcRenderer.on(channel, handler)
  return () => {
    ipcRenderer.removeListener(channel, handler)
  }
}

const api: PetHostApi = {
  setInteractive: (interactive) => ipcRenderer.send(IPC.setInteractive, interactive),
  dragStart: () => ipcRenderer.send(IPC.dragStart),
  dragEnd: () => ipcRenderer.send(IPC.dragEnd),
  hideToTray: () => ipcRenderer.send(IPC.hideToTray),
  openMenu: () => ipcRenderer.send(IPC.openMenu),
  closeMenu: () => ipcRenderer.send(IPC.closeMenu),
  menuAction: (action: PetMenuAction) => ipcRenderer.send(IPC.menuAction, action),
  getMenuStyle: () => ipcRenderer.invoke(IPC.getMenuStyle) as Promise<MenuStyle>,
  setMenuStyle: (style: MenuStyle) => ipcRenderer.invoke(IPC.setMenuStyle, style) as Promise<void>,
  onMenuStyle: (listener) => subscribe<MenuStyle>(IPC.menuStyleChanged, listener),
  openBubble: () => ipcRenderer.send(IPC.openBubble),
  closeBubble: () => ipcRenderer.send(IPC.closeBubble),
  onLayout: (listener) => subscribe(IPC.layout, listener),
  getCommands: () => ipcRenderer.invoke(IPC.getCommands) as Promise<MenuCommand[]>,
  runCommand: (commandId: string) => ipcRenderer.send(IPC.runCommand, commandId),
  onCommands: (listener) => subscribe(IPC.commands, listener),
  onPanelState: (listener) => subscribe<PetPanelState>(IPC.panelState, listener),
  onPanelDocked: (listener) => subscribe<void>(IPC.panelDocked, () => listener()),
  onSay: (listener) => subscribe<string>(IPC.say, listener),
  onEmote: (listener) => subscribe<AvatarAction | null>(IPC.emote, listener),
  getEmote: () => ipcRenderer.invoke(IPC.emoteGet) as Promise<AvatarAction | null>,
  getAvatarState: () => ipcRenderer.invoke(IPC.avatarGetState) as Promise<AvatarState>,
  onAvatarApply: (listener) => subscribe<AvatarState>(IPC.avatarApply, listener),
  reportAvatarApplied: (id) => ipcRenderer.invoke(IPC.avatarApplied, id) as Promise<void>,
  reportAvatarFailed: (id, error) =>
    ipcRenderer.invoke(IPC.avatarFailed, id, error) as Promise<void>,
}

const panelApi: PetPanelApi = {
  getPanelState: () => ipcRenderer.invoke(IPC.panelGetState) as Promise<PanelState | null>,
  onPanelState: (listener) => subscribe<PanelState>(IPC.panelStateEvent, listener),
  closePanel: () => ipcRenderer.send(IPC.panelClose),
  selectTab: (pluginId, panelId) => ipcRenderer.send(IPC.panelSelectTab, pluginId, panelId),
  closeTab: (pluginId, panelId) => ipcRenderer.send(IPC.panelCloseTab, pluginId, panelId),
  startDrag: () => ipcRenderer.send(IPC.panelDragStart),
  endDrag: () => ipcRenderer.send(IPC.panelDragEnd),
  startResize: () => ipcRenderer.send(IPC.panelResizeStart),
  endResize: () => ipcRenderer.send(IPC.panelResizeEnd),
  zoom: (delta) => ipcRenderer.send(IPC.panelZoom, delta),
  onToast: (listener: (message: string) => void) => subscribe<string>(IPC.toast, listener),
  onReload: (listener) => subscribe(IPC.panelReload, listener),
  writeClipboard: (text) => ipcRenderer.invoke(IPC.panelClipboardWrite, text) as Promise<void>,
  readClipboard: () => ipcRenderer.invoke(IPC.panelClipboardRead) as Promise<string>,
  clipboardHistory: () =>
    ipcRenderer.invoke(IPC.panelClipboardHistory) as Promise<ClipboardEntry[]>,
  removeClipboardEntry: (id) => ipcRenderer.invoke(IPC.panelClipboardRemove, id) as Promise<void>,
  clearClipboardHistory: () => ipcRenderer.invoke(IPC.panelClipboardClear) as Promise<void>,
  onClipboardChange: (listener) => subscribe<ClipboardEntry>(IPC.clipboardChanged, listener),
  storage: {
    get: <T>(key: string, pluginId?: string) =>
      ipcRenderer.invoke(IPC.panelStorageGet, key, pluginId) as Promise<T | undefined>,
    set: (key, value, pluginId) =>
      ipcRenderer.invoke(IPC.panelStorageSet, key, value, pluginId) as Promise<void>,
    remove: (key, pluginId) =>
      ipcRenderer.invoke(IPC.panelStorageRemove, key, pluginId) as Promise<void>,
  },
  httpRequest: (request, pluginId) =>
    ipcRenderer.invoke(IPC.panelHttpRequest, request, pluginId) as Promise<PanelHttpResponse>,
  say: (text, pluginId) => ipcRenderer.invoke(IPC.panelSay, text, pluginId) as Promise<void>,
  sendToPlugin: (action, payload, pluginId) =>
    ipcRenderer.invoke(IPC.panelToPlugin, action, payload, pluginId) as Promise<unknown>,
  plugins: {
    list: (pluginId) => ipcRenderer.invoke(IPC.panelPluginsList, pluginId) as Promise<PluginInfo[]>,
    setEnabled: (id, enabled, pluginId) =>
      ipcRenderer.invoke(IPC.panelPluginsSetEnabled, id, enabled, pluginId) as Promise<void>,
    reveal: (id, pluginId) =>
      ipcRenderer.invoke(IPC.panelPluginsReveal, id, pluginId) as Promise<void>,
    errors: (pluginId) =>
      ipcRenderer.invoke(IPC.panelPluginsErrors, pluginId) as Promise<PluginErrorInfo[]>,
    logs: (pluginId) => ipcRenderer.invoke(IPC.panelPluginsLogs, pluginId) as Promise<string[]>,
    templates: (pluginId) =>
      ipcRenderer.invoke(IPC.panelPluginsTemplates, pluginId) as Promise<PluginTemplateInfo[]>,
    scaffold: (input, pluginId) =>
      ipcRenderer.invoke(
        IPC.panelPluginsScaffold,
        input,
        pluginId,
      ) as Promise<PluginScaffoldResult>,
    installFromFolder: (pluginId) =>
      ipcRenderer.invoke(
        IPC.panelPluginsInstallFolder,
        pluginId,
      ) as Promise<PluginScaffoldResult | null>,
  },
  avatar: {
    list: () => ipcRenderer.invoke(IPC.avatarList) as Promise<AvatarInfo[]>,
    active: () =>
      (ipcRenderer.invoke(IPC.avatarGetState) as Promise<AvatarState>).then(
        (state) => state.active,
      ),
    activate: (id, pluginId) =>
      ipcRenderer.invoke(IPC.avatarActivate, id, pluginId) as Promise<void>,
    revealFolder: () => ipcRenderer.invoke(IPC.avatarReveal) as Promise<void>,
    onChanged: (listener) => subscribe<AvatarChangedEvent>(IPC.avatarChanged, listener),
  },
  commands: {
    list: () =>
      ipcRenderer.invoke(IPC.panelCommandsList) as Promise<
        Array<{ id: string; pluginId: string; label: string; icon: string; group?: string }>
      >,
    run: (id) => ipcRenderer.invoke(IPC.panelCommandsRun, id) as Promise<void>,
  },
}

contextBridge.exposeInMainWorld('petHost', api)
contextBridge.exposeInMainWorld('petPanel', panelApi)
