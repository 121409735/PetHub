export const PET_SIZE = 64
export const BUBBLE_SIZE = { width: 160, height: 44 } as const
export const CONTEXT_MENU_SIZE = { width: 176, height: 156 } as const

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
}
