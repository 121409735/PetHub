import type { ClipboardApi, ClipboardEntry } from '@pet/plugin-sdk'
import type { ClipboardHistory } from '../clipboardHistory'

export type ClipboardHostApi = Omit<ClipboardApi, 'onChange'>

export interface ClipboardServiceOptions {
  history: ClipboardHistory
  read(): Promise<string>
  write(text: string): Promise<void>
  initialText: string
  onChange?(entry: ClipboardEntry): void
  persist?(entries: ClipboardEntry[]): void
  now?(): number
}

export interface ClipboardService extends ClipboardHostApi {
  poll(): Promise<ClipboardEntry | null>
}

export function createClipboardService(options: ClipboardServiceOptions): ClipboardService {
  const now = options.now ?? (() => Date.now())
  let lastText = options.initialText

  // 读轮询与写入串行化，避免写入落盘前的一轮轮询把自身内容当成外部复制
  let chain: Promise<unknown> = Promise.resolve()
  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = chain.then(task, task)
    chain = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  function save(): void {
    options.persist?.(options.history.entries())
  }

  return {
    writeText(text) {
      if (typeof text !== 'string') {
        return Promise.reject(new Error('剪贴板内容必须是字符串'))
      }
      return enqueue(async () => {
        await options.write(text)
        // 自身写入不回灌为历史条目，也让下一轮轮询忽略这次变化
        lastText = text
      })
    },
    readText() {
      return options.read()
    },
    history() {
      return Promise.resolve(options.history.entries())
    },
    remove(id) {
      if (typeof id !== 'string' || id === '') {
        return Promise.reject(new Error('remove 需要条目 id'))
      }
      if (options.history.remove(id)) save()
      return Promise.resolve()
    },
    clear() {
      if (options.history.clear()) save()
      return Promise.resolve()
    },
    poll() {
      return enqueue(async () => {
        const text = await options.read()
        if (text === lastText) return null
        lastText = text
        if (text.trim() === '') return null
        const entry = options.history.record(text, now())
        if (entry === null) return null
        save()
        options.onChange?.(entry)
        return entry
      })
    },
  }
}
