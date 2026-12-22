import { createLive2DAdapter, type Live2DRuntime } from './adapter'
import { resolveModelUrl, type MotionActions } from './motion'

interface AvatarManifestLike {
  renderer: string
  resources: Record<string, string>
  actions: MotionActions
}

interface MountContextLike {
  canvas: HTMLCanvasElement
  size: { width: number; height: number }
  dpr: number
  manifest: AvatarManifestLike
  baseUrl: string | null
}

interface Live2DGlobal {
  __PET_LIVE2D_RUNTIME__?: Live2DRuntime
}

export function getLive2DRuntime(): Live2DRuntime | null {
  const runtime = (globalThis as unknown as Live2DGlobal).__PET_LIVE2D_RUNTIME__
  return runtime !== undefined && runtime !== null && typeof runtime.create === 'function'
    ? runtime
    : null
}

export default {
  renderer: 'live2d',
  async mount(ctx: MountContextLike) {
    const modelUrl = resolveModelUrl(ctx.manifest.resources, ctx.baseUrl)
    const runtime = getLive2DRuntime()
    if (runtime === null) {
      throw new Error(
        '未加载 Live2D 运行时：需按插件 README 注入 __PET_LIVE2D_RUNTIME__（Cubism Web SDK + pixi-live2d-display）',
      )
    }
    const model = await runtime.create({
      canvas: ctx.canvas,
      modelUrl,
      width: ctx.size.width,
      height: ctx.size.height,
      dpr: ctx.dpr,
    })
    return createLive2DAdapter(model, ctx.manifest.actions)
  },
}