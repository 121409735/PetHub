export interface PetAtlasReport {
  ok: boolean
  issues: string[]
  partial: boolean
  pending: string[]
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

export interface CheckPetAtlasOptions {
  palette?: string[]
  posesDir?: string | URL
  posesLabel?: string
  partial?: boolean
}

export function checkPetAtlas(dir?: string | URL, options?: CheckPetAtlasOptions): PetAtlasReport
