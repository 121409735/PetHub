export type PetVisibility = 'hidden' | 'visible'

export type VisibilityAction = 'hide' | 'show' | 'tray-click'

export function reduceVisibility(current: PetVisibility, action: VisibilityAction): PetVisibility {
  if (action === 'hide') return 'hidden'
  if (action === 'show') return 'visible'
  return current === 'hidden' ? 'visible' : current
}

export interface QuitContext {
  hiddenToTray: boolean
  isQuitting: boolean
  platform: NodeJS.Platform
}

export function shouldQuitOnWindowAllClosed(context: QuitContext): boolean {
  if (context.platform === 'darwin') return false
  if (context.isQuitting) return true
  return !context.hiddenToTray
}

export interface CleanupRegistry {
  add(task: () => void): void
  runAll(): void
  size(): number
}

export function createCleanupRegistry(): CleanupRegistry {
  const tasks: Array<() => void> = []
  let ran = false
  return {
    add(task) {
      if (ran) return
      tasks.push(task)
    },
    runAll() {
      if (ran) return
      ran = true
      for (const task of tasks.splice(0)) {
        try {
          task()
        } catch {
          // 单个清理失败不阻断其它资源释放
        }
      }
    },
    size() {
      return tasks.length
    },
  }
}
