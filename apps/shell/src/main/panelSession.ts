import { PANEL_SIZE, type PanelState, type Size } from '../shared/ipc'
import type { Rect } from './overlayLayout'
import {
  clampPanelToWorkArea,
  dockPetUnderPanel,
  layoutPanelForPet,
  type PanelLayoutResult,
} from './panelLayout'
import type { WorkArea } from './placement'

export interface PanelSessionState {
  current: PanelState
  prePanelRect: Rect
  petRect: Rect
  panelRect: Rect
}

export type PanelOpenResult =
  | { kind: 'opened'; layout: PanelLayoutResult; session: PanelSessionState }
  | { kind: 'replaced'; session: PanelSessionState; layout?: PanelLayoutResult }

export class PanelSession {
  private state: PanelSessionState | null = null

  get isOpen(): boolean {
    return this.state !== null
  }

  get current(): PanelSessionState | null {
    return this.state
  }

  open(
    state: PanelState,
    petRect: Rect,
    workArea: WorkArea,
    panelSize: Size = PANEL_SIZE,
  ): PanelOpenResult {
    if (this.state !== null) {
      const previous = this.state
      if (
        panelSize.width === previous.panelRect.width &&
        panelSize.height === previous.panelRect.height
      ) {
        const session: PanelSessionState = { ...previous, current: state }
        this.state = session
        return { kind: 'replaced', session }
      }
      const panel = clampPanelToWorkArea(
        { ...previous.panelRect, width: panelSize.width, height: panelSize.height },
        workArea,
      )
      const pet = dockPetUnderPanel(
        panel,
        { width: previous.petRect.width, height: previous.petRect.height },
        workArea,
      )
      const session: PanelSessionState = {
        ...previous,
        current: state,
        panelRect: panel,
        petRect: pet,
      }
      this.state = session
      return { kind: 'replaced', session, layout: { panel, pet } }
    }
    const layout = layoutPanelForPet(petRect, panelSize, workArea)
    const session: PanelSessionState = {
      current: state,
      prePanelRect: { ...petRect },
      petRect: layout.pet,
      panelRect: layout.panel,
    }
    this.state = session
    return { kind: 'opened', layout, session }
  }

  setPetRect(petRect: Rect): void {
    if (this.state === null) return
    this.state = { ...this.state, petRect: { ...petRect } }
  }

  setPanelRect(panelRect: Rect): void {
    if (this.state === null) return
    this.state = { ...this.state, panelRect: { ...panelRect } }
  }

  close(): PanelSessionState | null {
    const closed = this.state
    this.state = null
    return closed
  }
}
