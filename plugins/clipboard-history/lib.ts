import type { ClipboardEntry } from '@pet/plugin-sdk'

export const DEFAULT_HOTKEY = 'CommandOrControl+Shift+V'

export function previewText(text: string, max = 80): string {
  const oneLine = text.replace(/\s+/g, ' ').trim()
  if (oneLine === '') return '（空白内容）'
  return oneLine.length > max ? `${oneLine.slice(0, max)}…` : oneLine
}

export function filterEntries(entries: readonly ClipboardEntry[], query: string): ClipboardEntry[] {
  const needle = query.trim().toLowerCase()
  if (needle === '') return [...entries]
  return entries.filter((entry) => entry.text.toLowerCase().includes(needle))
}

export function formatEntryTime(at: number): string {
  const date = new Date(at)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

export function normalizeHotkey(value: unknown): string {
  if (typeof value !== 'string') return DEFAULT_HOTKEY
  const trimmed = value.trim()
  return trimmed === '' ? DEFAULT_HOTKEY : trimmed
}
