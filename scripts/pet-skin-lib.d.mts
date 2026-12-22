export interface SkinMeta {
  id: string
  name: string
  version: string
  palette: string[]
}

export const ROOT: string
export const SKINS_DIR: string
export const SKINS_RELEASE_DIR: string
export const SKIN_ID_PATTERN: RegExp
export const MAX_PALETTE_COLORS: number

export function listSkinIds(): string[]
export function loadSkinMeta(id: string): SkinMeta
export function skinPosesDir(id: string): string
export function skinOutDir(id: string): string
