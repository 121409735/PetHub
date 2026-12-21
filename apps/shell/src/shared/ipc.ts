export const PET_SIZE = 128
export const BUBBLE_SIZE = { width: 160, height: 44 } as const
export const CONTEXT_MENU_SIZE = { width: 176, height: 156 } as const
export const PANEL_SIZE = { width: 360, height: 420 } as const

export interface Point {
  x: number
  y: number
}

export interface Size {
  width: number
  height: number
}

export type OverlayKind = 'menu' | 'bubble'

export interface OverlayLayout {
  kind: OverlayKind
  offset: Point
  size: Size
}

export interface PetLayout {
  petOffset: Point
  overlay: OverlayLayout | null
}

export type PetMenuAction = 'about' | 'hide' | 'quit'

const CONTEXT_MENU_ROW_HEIGHT = 32

export function contextMenuSize(commandCount: number): Size {
  const rows = Math.max(1, commandCount)
  return {
    width: CONTEXT_MENU_SIZE.width,
    height: CONTEXT_MENU_SIZE.height + (rows - 1) * CONTEXT_MENU_ROW_HEIGHT,
  }
}

export interface MenuCommand {
  id: string
  pluginId: string
  label: string
  icon: string
}

export interface PanelState {
  pluginId: string
  panelId: string
  title: string
  props: Record<string, unknown>
}

export interface PetPanelState {
  open: boolean
}

export const IPC = {
  setInteractive: 'pet:set-interactive',
  dragStart: 'pet:drag-start',
  dragEnd: 'pet:drag-end',
  hideToTray: 'pet:hide',
  openMenu: 'pet:open-menu',
  closeMenu: 'pet:close-menu',
  menuAction: 'pet:menu-action',
  openBubble: 'pet:open-bubble',
  closeBubble: 'pet:close-bubble',
  layout: 'pet:layout',
  getCommands: 'pet:get-commands',
  runCommand: 'pet:run-command',
  commands: 'pet:commands',
  panelState: 'pet:panel-state',
  panelGetState: 'pet:panel-get-state',
  panelStateEvent: 'pet:panel-state-event',
  panelClose: 'pet:panel-close',
  toast: 'pet:ui-toast',
} as const

export interface PetHostApi {
  setInteractive(interactive: boolean): void
  dragStart(): void
  dragEnd(): void
  hideToTray(): void
  openMenu(): void
  closeMenu(): void
  menuAction(action: PetMenuAction): void
  openBubble(): void
  closeBubble(): void
  onLayout(listener: (layout: PetLayout) => void): () => void
  getCommands(): Promise<MenuCommand[]>
  runCommand(commandId: string): void
  onCommands(listener: (commands: MenuCommand[]) => void): () => void
  onPanelState(listener: (state: PetPanelState) => void): () => void
}

export interface PetPanelApi {
  getPanelState(): Promise<PanelState | null>
  onPanelState(listener: (state: PanelState) => void): () => void
  closePanel(): void
  onToast(listener: (message: string) => void): () => void
}
