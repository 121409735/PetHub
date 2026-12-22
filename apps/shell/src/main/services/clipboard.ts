import { clipboard } from 'electron'
import type { ClipboardApi } from '@pet/plugin-sdk'

export function createClipboardService(): ClipboardApi {
  return {
    async writeText(text) {
      if (typeof text !== 'string') throw new Error('剪贴板内容必须是字符串')
      clipboard.writeText(text)
    },
    async readText() {
      return clipboard.readText()
    },
  }
}
