import type { AvatarAction, AvatarManifest, AvatarSize } from '../../../shared/avatar'

export type { AvatarAction, AvatarManifest, AvatarSize }

export interface AvatarTickResult {
  finished?: boolean
}

export interface AvatarMountContext {
  canvas: HTMLCanvasElement
  size: AvatarSize
  dpr: number
  manifest: AvatarManifest
  baseUrl: string | null
  onError(message: string): void
}

export interface AvatarAdapterV0 {
  setAction(action: AvatarAction, opts?: { dropBounce?: boolean }): void
  tick(dtMs: number): AvatarTickResult
  hitTest?(x: number, y: number): boolean
  resize?(size: AvatarSize, dpr: number): void
  dispose(): void
}

export interface AvatarProviderV0 {
  renderer: string
  mount(context: AvatarMountContext): Promise<AvatarAdapterV0>
}
