import type { Size } from '../shared/ipc'
import type { WorkArea } from './placement'
import type { Rect } from './overlayLayout'

export interface PanelLayoutResult {
  panel: Rect
  pet: Rect
}

export const PANEL_PET_OVERLAP = 8

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

export function layoutPanelForPet(
  petRect: Rect,
  panelSize: Size,
  workArea: WorkArea,
  gap = 8,
): PanelLayoutResult {
  const areaRight = workArea.x + workArea.width
  const areaBottom = workArea.y + workArea.height
  const maxPanelX = Math.max(workArea.x, areaRight - panelSize.width)
  const maxPanelY = Math.max(workArea.y, areaBottom - panelSize.height)

  const petCenterX = petRect.x + petRect.width / 2
  const areaCenterX = workArea.x + workArea.width / 2
  const preferLeft = petCenterX >= areaCenterX
  const leftX = petRect.x - gap - panelSize.width
  const rightX = petRect.x + petRect.width + gap
  const fits = (x: number): boolean => x >= workArea.x && x + panelSize.width <= areaRight

  let panelX: number
  if (preferLeft) {
    if (fits(leftX)) panelX = leftX
    else if (fits(rightX)) panelX = rightX
    else panelX = clamp(leftX, workArea.x, maxPanelX)
  } else {
    if (fits(rightX)) panelX = rightX
    else if (fits(leftX)) panelX = leftX
    else panelX = clamp(rightX, workArea.x, maxPanelX)
  }

  const minPanelY = workArea.y + petRect.height
  const desiredY = petRect.y + petRect.height - panelSize.height
  const panelY =
    maxPanelY >= minPanelY
      ? clamp(desiredY, minPanelY, maxPanelY)
      : clamp(desiredY, workArea.y, maxPanelY)

  const panel: Rect = {
    x: Math.round(panelX),
    y: Math.round(panelY),
    width: panelSize.width,
    height: panelSize.height,
  }

  const centeredPetX = panel.x + (panel.width - petRect.width) / 2
  const petX = clamp(centeredPetX, workArea.x, Math.max(workArea.x, areaRight - petRect.width))
  const petY = clamp(
    panel.y - petRect.height + PANEL_PET_OVERLAP,
    workArea.y,
    Math.max(workArea.y, areaBottom - petRect.height),
  )

  return {
    panel,
    pet: { x: Math.round(petX), y: Math.round(petY), width: petRect.width, height: petRect.height },
  }
}

export function clampPanelToWorkArea(panel: Rect, workArea: WorkArea): Rect {
  const maxX = Math.max(workArea.x, workArea.x + workArea.width - panel.width)
  const maxY = Math.max(workArea.y, workArea.y + workArea.height - panel.height)
  return {
    ...panel,
    x: Math.round(clamp(panel.x, workArea.x, maxX)),
    y: Math.round(clamp(panel.y, workArea.y, maxY)),
  }
}

export function dockPetUnderPanel(panel: Rect, petSize: Size, workArea: WorkArea): Rect {
  const areaRight = workArea.x + workArea.width
  const areaBottom = workArea.y + workArea.height
  const x = clamp(
    panel.x + (panel.width - petSize.width) / 2,
    workArea.x,
    Math.max(workArea.x, areaRight - petSize.width),
  )
  const y = clamp(
    panel.y - petSize.height + PANEL_PET_OVERLAP,
    workArea.y,
    Math.max(workArea.y, areaBottom - petSize.height),
  )
  return {
    x: Math.round(x),
    y: Math.round(y),
    width: petSize.width,
    height: petSize.height,
  }
}
