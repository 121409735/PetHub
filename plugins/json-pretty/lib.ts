export type JsonFormatMode = 'pretty' | 'compact'

export type JsonFormatResult = { ok: true; output: string } | { ok: false; error: string }

export function positionToLineCol(
  text: string,
  index: number,
): { line: number; column: number } | null {
  if (!Number.isFinite(index) || index < 0 || index > text.length) return null
  let line = 1
  let column = 1
  for (let i = 0; i < index; i += 1) {
    if (text[i] === '\n') {
      line += 1
      column = 1
    } else {
      column += 1
    }
  }
  return { line, column }
}

export function describeJsonError(err: unknown, text: string): string {
  const raw = err instanceof Error ? err.message : String(err)
  const message = raw.replace(/\s+/g, ' ').slice(0, 90)
  const lineCol = /line (\d+) column (\d+)/.exec(message)
  if (lineCol !== null) {
    return `第 ${lineCol[1]} 行第 ${lineCol[2]} 列附近不是合法 JSON（${message}）`
  }
  const pos = /at position (\d+)/.exec(message)
  if (pos !== null) {
    const where = positionToLineCol(text, Number(pos[1]))
    if (where !== null) {
      return `第 ${where.line} 行第 ${where.column} 列附近不是合法 JSON（${message}）`
    }
  }
  return `不是合法 JSON（${message}）`
}

export function formatJson(text: string, mode: JsonFormatMode): JsonFormatResult {
  const trimmed = text.trim()
  if (trimmed === '') {
    return { ok: false, error: '内容是空的，先把 JSON 粘贴进来吧' }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch (err) {
    return { ok: false, error: describeJsonError(err, text) }
  }
  const output = mode === 'pretty' ? JSON.stringify(parsed, null, 2) : JSON.stringify(parsed)
  if (output === undefined) {
    return { ok: false, error: '这段内容无法序列化为 JSON 字符串' }
  }
  return { ok: true, output }
}

export interface ClipboardLike {
  writeText(text: string): Promise<void>
}

export async function copyResult(
  clipboard: ClipboardLike,
  text: string,
  toast: (message: string) => void,
): Promise<void> {
  if (text === '') return
  try {
    await clipboard.writeText(text)
    toast('已复制到剪贴板')
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    toast(`复制失败：${message}`)
  }
}
