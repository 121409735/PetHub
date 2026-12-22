import type { AvatarMountContext, AvatarProvider } from '@pet/plugin-sdk'
import { createLive2DAdapter, type Live2DRuntime } from './adapter'
import { resolveModelUrl } from './motion'

interface Live2DGlobal {
  __PET_LIVE2D_RUNTIME__?: Live2DRuntime
}

export function getLive2DRuntime(): Live2DRuntime | null {
  const runtime = (globalThis as unknown as Live2DGlobal).__PET_LIVE2D_RUNTIME__
  return runtime !== undefined && runtime !== null && typeof runtime.create === 'function'
    ? runtime
    : null
}

const live2dProvider: AvatarProvider = {
  renderer: 'live2d',
  async mount(ctx: AvatarMountContext) {
    const modelUrl = resolveModelUrl(ctx.manifest.resources, ctx.baseUrl)
    const runtime = getLive2DRuntime()
    if (runtime === null) {
      throw new Error(
        '未加载 Live2D 运行时：需按插件 README 注入 __PET_LIVE2D_RUNTIME__（Cubism Web SDK + pixi-live2d-display）',
      )
    }
    const model = await runtime.create({
      canvas: ctx.canvas as unknown as HTMLCanvasElement,
      modelUrl,
      width: ctx.size.width,
      height: ctx.size.height,
      dpr: ctx.dpr,
    })
    return createLive2DAdapter(model, ctx.manifest.actions)
  },
}

export default live2dProvider
