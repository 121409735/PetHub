export interface HotkeyRegistrar {
  register(accelerator: string, handler: () => void): boolean
  unregister(accelerator: string): void
}

export interface HotkeyService {
  register(pluginId: string, accelerator: string, handler: () => void): () => void
  dispose(): void
}

interface Registration {
  pluginId: string
  dispose(): void
}

function errMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

/**
 * 全局快捷键登记：同名快捷键不静默覆盖，注册失败信息抛给调用方，
 * 由插件 API 记录到插件管理器，用户能看见冲突原因。
 */
export function createHotkeyService(registrar: HotkeyRegistrar): HotkeyService {
  const owned = new Map<string, Registration>()

  function release(accelerator: string, registration: Registration): void {
    if (owned.get(accelerator) !== registration) return
    owned.delete(accelerator)
    try {
      registrar.unregister(accelerator)
    } catch {
      // 注销失败不影响后续注册
    }
  }

  return {
    register(pluginId, accelerator, handler) {
      if (typeof accelerator !== 'string' || accelerator.trim() === '') {
        throw new Error('pet.hotkey 需要非空快捷键，例如 CommandOrControl+Shift+V')
      }
      if (typeof handler !== 'function') throw new Error('pet.hotkey 需要处理函数')
      const acc = accelerator.trim()
      const existing = owned.get(acc)
      if (existing !== undefined) {
        throw new Error(`快捷键「${acc}」已被插件「${existing.pluginId}」占用`)
      }
      let ok: boolean
      try {
        ok = registrar.register(acc, handler)
      } catch (err) {
        throw new Error(`快捷键「${acc}」注册失败：${errMessage(err)}`, { cause: err })
      }
      if (!ok) {
        throw new Error(`快捷键「${acc}」注册失败，可能已被其他软件占用`)
      }
      const registration: Registration = {
        pluginId,
        dispose: () => release(acc, registration),
      }
      owned.set(acc, registration)
      return registration.dispose
    },
    dispose() {
      for (const [accelerator, registration] of [...owned]) {
        release(accelerator, registration)
      }
    },
  }
}
