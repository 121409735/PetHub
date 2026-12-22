export interface PetAtlasReport {
  ok: boolean
  issues: string[]
  framesUsed: number[]
  animations: number
  actions: number
  colors: number
  palette: number
  sheet: {
    width: number
    height: number
    frameWidth: number
    frameHeight: number
    columns: number
    rows: number
  }
  anchor: { x: number; y: number }
}

export function checkPetAtlas(dir?: string | URL): PetAtlasReport
