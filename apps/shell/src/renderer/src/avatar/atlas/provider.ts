import avatarJson from '../../assets/avatars/builtin-atlas/avatar.json'
import atlasJson from '../../assets/avatars/builtin-atlas/pet-atlas.json'
import sheetUrl from '../../assets/avatars/builtin-atlas/pet-sheet.png'
import { parseAvatarManifest, type AvatarManifest } from '../../../../shared/avatar'
import { parseAtlas, type PetAtlas } from '../../pet/atlas'
import type { AvatarProviderV0 } from '../types'
import { createAtlasAdapter } from './adapter'

const parsed = parseAvatarManifest(avatarJson)
if (!parsed.ok) throw new Error(`内置形象包非法：${parsed.error}`)
export const builtinAvatarManifest = parsed.manifest
const builtinAtlas = parseAtlas(atlasJson)

interface AtlasPackResources {
  image: HTMLImageElement
  atlas: PetAtlas
}

let sheetPromise: Promise<HTMLImageElement> | null = null

function loadImage(src: string, label: string): Promise<HTMLImageElement> {
  const image = new Image()
  // 用户包图片来自自定义协议（跨源）：带 CORS 请求，避免污染 canvas 导致 alpha 命中采样失败
  if (src.startsWith('pethub-avatar:')) image.crossOrigin = 'anonymous'
  return new Promise<HTMLImageElement>((resolve, reject) => {
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(`${label}加载失败`))
    image.src = src
  })
}

function loadSheet(): Promise<HTMLImageElement> {
  if (sheetPromise === null) {
    sheetPromise = loadImage(sheetUrl, '图集图片').catch((error: unknown) => {
      sheetPromise = null
      throw error
    })
  }
  return sheetPromise
}

/** 把包内相对路径拼到用户包 baseUrl 上，逐段转义避免特殊字符破坏协议 URL */
export function joinPackUrl(baseUrl: string, relPath: string): string {
  const normalized = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`
  const rel = relPath
    .split(/[\\/]/)
    .filter((part) => part.length > 0)
    .map((part) => encodeURIComponent(part))
    .join('/')
  return `${normalized}${rel}`
}

/** 校验并解析用户皮肤包的图集描述（纯函数，便于单测） */
export function parsePackAtlas(raw: unknown, manifest: AvatarManifest): PetAtlas {
  const atlasPath = manifest.resources.atlas
  const imagePath = manifest.resources.image
  if (atlasPath === undefined || imagePath === undefined) {
    throw new Error('形象包缺少图集资源（resources.atlas / resources.image）')
  }
  let atlas: PetAtlas
  try {
    atlas = parseAtlas(raw)
  } catch (error) {
    throw new Error(`图集描述非法：${error instanceof Error ? error.message : String(error)}`, {
      cause: error,
    })
  }
  if (atlas.meta.image !== imagePath) {
    throw new Error(
      `图集 meta.image（${atlas.meta.image}）与 resources.image（${imagePath}）不一致`,
    )
  }
  return atlas
}

/** 校验图集图片尺寸是否与图集描述匹配（纯函数，便于单测） */
export function assertPackImageSize(atlas: PetAtlas, width: number, height: number): void {
  const expectedWidth = atlas.meta.frameWidth * atlas.meta.columns
  if (width !== expectedWidth || height <= 0 || height % atlas.meta.frameHeight !== 0) {
    throw new Error(
      `图集图片尺寸 ${width}×${height} 与图集描述不符（期望宽 ${expectedWidth}、高为 ${atlas.meta.frameHeight} 的整数倍）`,
    )
  }
}

const userPackCache = new Map<string, Promise<AtlasPackResources>>()

function loadUserPack(baseUrl: string, manifest: AvatarManifest): Promise<AtlasPackResources> {
  const cached = userPackCache.get(baseUrl)
  if (cached !== undefined) return cached
  const task = (async (): Promise<AtlasPackResources> => {
    const atlasPath = manifest.resources.atlas
    const imagePath = manifest.resources.image
    if (atlasPath === undefined || imagePath === undefined) {
      throw new Error('形象包缺少图集资源（resources.atlas / resources.image）')
    }
    const atlasUrl = joinPackUrl(baseUrl, atlasPath)
    let response: Response
    try {
      response = await fetch(atlasUrl)
    } catch {
      throw new Error(`图集描述读取失败：${atlasPath}`)
    }
    if (!response.ok) {
      throw new Error(`图集描述读取失败（HTTP ${response.status}）：${atlasPath}`)
    }
    let raw: unknown
    try {
      raw = await response.json()
    } catch {
      throw new Error(`图集描述不是合法 JSON：${atlasPath}`)
    }
    const atlas = parsePackAtlas(raw, manifest)
    const image = await loadImage(joinPackUrl(baseUrl, imagePath), '图集图片')
    assertPackImageSize(atlas, image.naturalWidth, image.naturalHeight)
    return { image, atlas }
  })()
  userPackCache.set(baseUrl, task)
  task.catch(() => {
    if (userPackCache.get(baseUrl) === task) userPackCache.delete(baseUrl)
  })
  return task
}

export const builtinAtlasProvider: AvatarProviderV0 = {
  renderer: builtinAvatarManifest.renderer,
  async mount(context) {
    const manifest = context.manifest
    if (context.baseUrl === null) {
      if (manifest.id !== builtinAvatarManifest.id) {
        throw new Error(`图集形象「${manifest.id}」缺少资源地址（baseUrl）`)
      }
      const image = await loadSheet()
      return createAtlasAdapter({
        canvas: context.canvas as unknown as HTMLCanvasElement,
        image,
        atlas: builtinAtlas,
        manifest,
        size: context.size,
        dpr: context.dpr,
        onError: context.onError,
      })
    }
    const pack = await loadUserPack(context.baseUrl, manifest)
    return createAtlasAdapter({
      canvas: context.canvas as unknown as HTMLCanvasElement,
      image: pack.image,
      atlas: pack.atlas,
      manifest,
      size: context.size,
      dpr: context.dpr,
      onError: context.onError,
    })
  },
}
