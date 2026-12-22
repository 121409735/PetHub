import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { CLIPBOARD_HISTORY_LIMIT, type ClipboardEntry } from './clipboardHistory'

interface ClipboardHistoryFile {
  version: 1
  entries: ClipboardEntry[]
}

export function sanitizeClipboardEntries(
  raw: unknown,
  limit = CLIPBOARD_HISTORY_LIMIT,
): ClipboardEntry[] {
  if (typeof raw !== 'object' || raw === null) return []
  const entries = (raw as { entries?: unknown }).entries
  if (!Array.isArray(entries)) return []
  const seen = new Set<string>()
  const list: ClipboardEntry[] = []
  for (const item of entries) {
    if (list.length >= limit) break
    if (typeof item !== 'object' || item === null) continue
    const { id, text, at } = item as Record<string, unknown>
    if (typeof id !== 'string' || id === '' || seen.has(id)) continue
    if (typeof text !== 'string' || text.trim() === '') continue
    if (typeof at !== 'number' || !Number.isFinite(at)) continue
    seen.add(id)
    list.push({ id, text, at })
  }
  return list
}

export async function loadClipboardHistory(
  path: string,
  limit = CLIPBOARD_HISTORY_LIMIT,
): Promise<ClipboardEntry[]> {
  let raw: string
  try {
    raw = await readFile(path, 'utf8')
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw err
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }
  return sanitizeClipboardEntries(parsed, limit)
}

export async function saveClipboardHistory(
  path: string,
  entries: readonly ClipboardEntry[],
): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  const payload: ClipboardHistoryFile = {
    version: 1,
    entries: entries.map((entry) => ({ ...entry })),
  }
  const tmp = `${path}.tmp-${process.pid}-${Date.now()}`
  await writeFile(tmp, JSON.stringify(payload, null, 2), 'utf8')
  await rename(tmp, path)
}
