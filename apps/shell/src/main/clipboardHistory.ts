export const CLIPBOARD_HISTORY_LIMIT = 50

export interface ClipboardEntry {
  id: string
  text: string
  at: number
}

export interface ClipboardHistory {
  entries(): ClipboardEntry[]
  record(text: string, at: number): ClipboardEntry | null
  remove(id: string): boolean
  clear(): boolean
  replace(entries: readonly ClipboardEntry[]): void
}

let seq = 0

function nextId(at: number): string {
  seq += 1
  return `${at.toString(36)}-${seq.toString(36)}`
}

/**
 * 相邻去重：新内容与最新一条相同时不新建条目；
 * 历史按时间倒序保存，超过上限从最旧一端淘汰。
 */
export function createClipboardHistory(limit = CLIPBOARD_HISTORY_LIMIT): ClipboardHistory {
  const capped = Math.max(1, Math.floor(limit))
  const list: ClipboardEntry[] = []

  return {
    entries() {
      return list.map((entry) => ({ ...entry }))
    },
    record(text, at) {
      if (typeof text !== 'string' || text.trim() === '') return null
      if (list.length > 0 && list[0].text === text) return null
      const entry: ClipboardEntry = { id: nextId(at), text, at }
      list.unshift(entry)
      if (list.length > capped) list.length = capped
      return { ...entry }
    },
    remove(id) {
      const index = list.findIndex((entry) => entry.id === id)
      if (index < 0) return false
      list.splice(index, 1)
      return true
    },
    clear() {
      if (list.length === 0) return false
      list.length = 0
      return true
    },
    replace(entries) {
      list.length = 0
      for (const entry of entries) {
        if (list.length >= capped) break
        list.push({ ...entry })
      }
    },
  }
}
