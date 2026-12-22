import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BUILTIN_AVATAR_MANIFEST, parseAvatarManifest } from '../../../../shared/avatar'
import type { AvatarMountContext, AvatarManifest } from '../types'
import { assertPackImageSize, builtinAtlasProvider, joinPackUrl, parsePackAtlas } from './provider'

const ATLAS = {
  meta: {
    image: 'pet-sheet.png',
    frameWidth: 256,
    frameHeight: 256,
    columns: 4,
    anchor: { x: 128, y: 256 },
  },
  animations: {
    idle: { fps: 4, loop: true, frames: [0] },
    walk: { fps: 8, loop: true, frames: [1, 2] },
  },
}

const DEFAULT_IMAGE: ImagePlan = { width: 1024, height: 1792 }

interface ImagePlan {
  width: number
  height: number
  fail?: boolean
}

let imagePlans = new Map<string, ImagePlan>()
const imageCrossOrigins = new Map<string, string | null>()

class FakeImage {
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  complete = false
  naturalWidth = 0
  naturalHeight = 0
  crossOrigin: string | null = null
  private currentSrc = ''

  set src(value: string) {
    this.currentSrc = value
    imageCrossOrigins.set(value, this.crossOrigin)
    const plan = imagePlans.get(value) ?? DEFAULT_IMAGE
    queueMicrotask(() => {
      if (plan.fail === true) {
        this.onerror?.()
        return
      }
      this.naturalWidth = plan.width
      this.naturalHeight = plan.height
      this.complete = true
      this.onload?.()
    })
  }

  get src(): string {
    return this.currentSrc
  }
}

function manifestWith(id: string, extra: Record<string, unknown> = {}): AvatarManifest {
  const parsed = parseAvatarManifest({
    schemaVersion: 1,
    id,
    name: '职场 · 商务',
    version: '1.0.0',
    renderer: 'atlas',
    size: { width: 128, height: 128 },
    anchor: { x: 0.5, y: 1 },
    resources: { atlas: 'pet-atlas.json', image: 'pet-sheet.png' },
    ...extra,
  })
  if (!parsed.ok) throw new Error(parsed.error)
  return parsed.manifest
}

function mountContext(manifest: AvatarManifest, baseUrl: string | null): AvatarMountContext {
  const canvas = {
    width: 0,
    height: 0,
    style: { width: '', height: '', display: '' },
    getContext: () => ({}),
    getBoundingClientRect: () => ({ width: 128, height: 128, left: 0, top: 0 }),
  }
  return {
    canvas,
    size: { width: 128, height: 128 },
    dpr: 1,
    manifest,
    baseUrl,
    onError: () => {},
  }
}

beforeEach(() => {
  imagePlans = new Map()
  imageCrossOrigins.clear()
  vi.stubGlobal('Image', FakeImage)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('图集用户包资源加载', () => {
  it('joinPackUrl 逐段转义并规范化末尾斜杠', () => {
    expect(joinPackUrl('pethub-avatar://packs/user/pro-office/', 'pet-sheet.png')).toBe(
      'pethub-avatar://packs/user/pro-office/pet-sheet.png',
    )
    expect(joinPackUrl('pethub-avatar://packs/user/pro-office', 'art/pet sheet.png')).toBe(
      'pethub-avatar://packs/user/pro-office/art/pet%20sheet.png',
    )
  })

  it('parsePackAtlas 校验资源字段、JSON 结构与图片名一致性', () => {
    const manifest = manifestWith('pro-office')
    expect(parsePackAtlas(ATLAS, manifest).animations.idle?.frames).toEqual([0])
    expect(() => parsePackAtlas(ATLAS, manifestWith('no-res', { resources: {} }))).toThrow(
      '缺少图集资源',
    )
    expect(() => parsePackAtlas({ meta: {} }, manifest)).toThrow('图集描述非法')
    expect(() =>
      parsePackAtlas({ ...ATLAS, meta: { ...ATLAS.meta, image: 'other.png' } }, manifest),
    ).toThrow('不一致')
  })

  it('assertPackImageSize 校验图集宽高与帧格匹配', () => {
    const atlas = parsePackAtlas(ATLAS, manifestWith('pro-office'))
    expect(() => assertPackImageSize(atlas, 1024, 1792)).not.toThrow()
    expect(() => assertPackImageSize(atlas, 1024, 1793)).toThrow('尺寸')
    expect(() => assertPackImageSize(atlas, 1000, 1792)).toThrow('尺寸')
  })

  it('mount 从 baseUrl 加载用户包图集与图片并创建适配器', async () => {
    const baseUrl = 'pethub-avatar://packs/user/pro-office/'
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ATLAS }))
    vi.stubGlobal('fetch', fetchMock)
    const adapter = await builtinAtlasProvider.mount(
      mountContext(manifestWith('pro-office'), baseUrl),
    )
    expect(fetchMock).toHaveBeenCalledWith(`${baseUrl}pet-atlas.json`)
    expect(imageCrossOrigins.get(`${baseUrl}pet-sheet.png`)).toBe('anonymous')
    expect(typeof adapter.setAction).toBe('function')
    adapter.dispose()
  })

  it('mount 在图集 JSON 非法/缺图/尺寸不符时抛出人话错误', async () => {
    const baseUrl = 'pethub-avatar://packs/user/pro-bad/'
    const manifest = manifestWith('pro-bad')
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => {
          throw new SyntaxError('Unexpected token')
        },
      })),
    )
    await expect(builtinAtlasProvider.mount(mountContext(manifest, baseUrl))).rejects.toThrow(
      '不是合法 JSON',
    )

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, status: 200, json: async () => ATLAS })),
    )
    imagePlans.set(`${baseUrl}pet-sheet.png`, { width: 0, height: 0, fail: true })
    await expect(builtinAtlasProvider.mount(mountContext(manifest, baseUrl))).rejects.toThrow(
      '图集图片加载失败',
    )

    imagePlans.set(`${baseUrl}pet-sheet.png`, { width: 512, height: 512 })
    await expect(builtinAtlasProvider.mount(mountContext(manifest, baseUrl))).rejects.toThrow(
      '尺寸',
    )
  })

  it('mount 读取图集失败时给出 HTTP 状态与路径', async () => {
    const baseUrl = 'pethub-avatar://packs/user/pro-404/'
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) })),
    )
    await expect(
      builtinAtlasProvider.mount(mountContext(manifestWith('pro-404'), baseUrl)),
    ).rejects.toThrow('HTTP 404')
  })

  it('内置包 baseUrl 为空时仍走打包资源，非内置 id 缺少 baseUrl 报错', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const adapter = await builtinAtlasProvider.mount(mountContext(BUILTIN_AVATAR_MANIFEST, null))
    expect(typeof adapter.setAction).toBe('function')
    expect(fetchMock).not.toHaveBeenCalled()
    const builtinSheet = [...imageCrossOrigins.keys()].find((key) => key.includes('pet-sheet'))
    expect(imageCrossOrigins.get(builtinSheet ?? '')).toBeNull()
    adapter.dispose()
    await expect(
      builtinAtlasProvider.mount(mountContext(manifestWith('pro-office'), null)),
    ).rejects.toThrow('缺少资源地址')
  })
})
