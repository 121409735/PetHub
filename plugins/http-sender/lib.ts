export const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const
export const MAX_BODY_DISPLAY = 20_000
export const DEFAULT_TIMEOUT_MS = 10_000

export interface HeaderRow {
  id: number
  name: string
  value: string
}

export interface RequestForm {
  method: string
  url: string
  headers: HeaderRow[]
  body: string
  timeoutMs: string
  remember: boolean
}

export interface SavedForm {
  method?: string
  url?: string
  headers?: Array<{ name: string; value: string }>
  body?: string
  timeoutMs?: string
  remember?: boolean
}

export type HeadersParseResult =
  { ok: true; headers: Record<string, string> } | { ok: false; error: string }

export function parseHeaderRows(rows: readonly HeaderRow[]): HeadersParseResult {
  const headers: Record<string, string> = {}
  for (const row of rows) {
    const name = row.name.trim()
    const value = row.value.trim()
    if (name === '' && value === '') continue
    if (name === '') return { ok: false, error: '有 header 只填了值没填名' }
    if (/[\s:]/.test(name)) {
      return { ok: false, error: `header 名「${name}」不能包含空格或冒号` }
    }
    headers[name] = value
  }
  return { ok: true, headers }
}

export interface BuiltRequest {
  url: string
  method: string
  headers: Record<string, string>
  body: string | undefined
  timeoutMs: number
}

export type BuildResult = { ok: true; request: BuiltRequest } | { ok: false; error: string }

export function buildRequest(form: RequestForm): BuildResult {
  const url = form.url.trim()
  if (url === '') return { ok: false, error: '先填请求地址' }

  const parsed = parseHeaderRows(form.headers)
  if (!parsed.ok) return parsed

  const rawTimeout = form.timeoutMs.trim()
  let timeoutMs = DEFAULT_TIMEOUT_MS
  if (rawTimeout !== '') {
    const value = Number(rawTimeout)
    if (!Number.isFinite(value) || value <= 0) {
      return { ok: false, error: '超时必须是正数毫秒' }
    }
    timeoutMs = Math.floor(value)
  }

  const body = form.method === 'GET' || form.method === 'HEAD' ? undefined : form.body

  return {
    ok: true,
    request: { url, method: form.method, headers: parsed.headers, body, timeoutMs },
  }
}

export interface DisplayBody {
  text: string
  truncated: boolean
  total: number
}

export function truncateBody(body: string, limit = MAX_BODY_DISPLAY): DisplayBody {
  if (body.length <= limit) return { text: body, truncated: false, total: body.length }
  return { text: body.slice(0, limit), truncated: true, total: body.length }
}

export function statusKind(status: number): 'ok' | 'redirect' | 'client' | 'server' {
  if (status >= 200 && status < 300) return 'ok'
  if (status >= 300 && status < 400) return 'redirect'
  if (status >= 400 && status < 500) return 'client'
  return 'server'
}

export function formatBytes(length: number): string {
  if (length < 1024) return `${length} B`
  if (length < 1024 * 1024) return `${(length / 1024).toFixed(1)} KB`
  return `${(length / (1024 * 1024)).toFixed(1)} MB`
}

export function formatElapsed(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`
  return `${(ms / 1000).toFixed(2)} s`
}

/** 剥掉 Electron IPC 包装前缀，只留下给用户看的原因。 */
export function cleanErrorMessage(raw: string): string {
  return raw
    .replace(/^Error invoking remote method '([^']*)':\s*/, '')
    .replace(/^(?:Type|Range|Syntax|Reference)?Error:\s*/, '')
    .trim()
}

let rowSeq = 0

export function nextRowId(): number {
  rowSeq += 1
  return rowSeq
}

export function emptyForm(): RequestForm {
  return {
    method: 'GET',
    url: '',
    headers: [{ id: nextRowId(), name: '', value: '' }],
    body: '',
    timeoutMs: String(DEFAULT_TIMEOUT_MS),
    remember: true,
  }
}

export function sanitizeSavedForm(raw: unknown): RequestForm | null {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
  const saved = raw as SavedForm
  const form = emptyForm()
  if (
    typeof saved.method === 'string' &&
    (HTTP_METHODS as readonly string[]).includes(saved.method)
  ) {
    form.method = saved.method
  }
  if (typeof saved.url === 'string') form.url = saved.url
  if (typeof saved.body === 'string') form.body = saved.body
  if (typeof saved.timeoutMs === 'string' && saved.timeoutMs.trim() !== '') {
    form.timeoutMs = saved.timeoutMs
  }
  if (typeof saved.remember === 'boolean') form.remember = saved.remember
  if (Array.isArray(saved.headers)) {
    const rows = saved.headers
      .filter(
        (row): row is { name: string; value: string } =>
          row !== null &&
          typeof row === 'object' &&
          typeof (row as { name?: unknown }).name === 'string' &&
          typeof (row as { value?: unknown }).value === 'string',
      )
      .slice(0, 20)
      .map((row) => ({ id: nextRowId(), name: row.name, value: row.value }))
    if (rows.length > 0) form.headers = rows
  }
  return form
}

export function formSnapshot(form: RequestForm): SavedForm {
  return {
    method: form.method,
    url: form.url,
    headers: form.headers.map((row) => ({ name: row.name, value: row.value })),
    body: form.body,
    timeoutMs: form.timeoutMs,
    remember: form.remember,
  }
}
