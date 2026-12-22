import avatarJson from '../../assets/avatars/builtin-atlas/avatar.json'
import atlasJson from '../../assets/avatars/builtin-atlas/pet-atlas.json'
import sheetUrl from '../../assets/avatars/builtin-atlas/pet-sheet.png'
import { parseAvatarManifest } from '../../../../shared/avatar'
import { parseAtlas } from '../../pet/atlas'
import type { AvatarProviderV0 } from '../types'
import { createAtlasAdapter } from './adapter'

const parsed = parseAvatarManifest(avatarJson)
if (!parsed.ok) throw new Error(`内置形象包非法：${parsed.error}`)
export const builtinAvatarManifest = parsed.manifest
const builtinAtlas = parseAtlas(atlasJson)

let sheetPromise: Promise<HTMLImageElement> | null = null

function loadSheet(): Promise<HTMLImageElement> {
  if (sheetPromise === null) {
    const image = new Image()
    sheetPromise = new Promise<HTMLImageElement>((resolve, reject) => {
      image.onload = () => resolve(image)
      image.onerror = () => {
        sheetPromise = null
        reject(new Error('图集图片加载失败'))
      }
    })
    image.src = sheetUrl
  }
  return sheetPromise
}

export const builtinAtlasProvider: AvatarProviderV0 = {
  renderer: builtinAvatarManifest.renderer,
  async mount(context) {
    if (context.baseUrl !== null) throw new Error('内置图集形象不支持用户包 baseUrl')
    const image = await loadSheet()
    return createAtlasAdapter({
      canvas: context.canvas as unknown as HTMLCanvasElement,
      image,
      atlas: builtinAtlas,
      manifest: builtinAvatarManifest,
      size: context.size,
      dpr: context.dpr,
      onError: context.onError,
    })
  },
}
