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

export type JsonParseResult = { ok: true; value: unknown } | { ok: false; error: string }

export function parseJsonBody(text: string): JsonParseResult {
  try {
    return { ok: true, value: JSON.parse(text) as unknown }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

export function prettyJson(
  text: string,
): { ok: true; text: string } | { ok: false; error: string } {
  const trimmed = text.trim()
  if (trimmed === '') return { ok: false, error: '内容为空' }
  const parsed = parseJsonBody(trimmed)
  if (!parsed.ok) return { ok: false, error: parsed.error }
  return { ok: true, text: JSON.stringify(parsed.value, null, 2) }
}

/** 响应体是 JSON 对象/数组时格式化缩进，否则原样返回 */
export function formatResponseBody(body: string): { text: string; json: boolean } {
  const trimmed = body.trim()
  if (trimmed === '' || (trimmed[0] !== '{' && trimmed[0] !== '[')) {
    return { text: body, json: false }
  }
  const parsed = parseJsonBody(trimmed)
  if (!parsed.ok) return { text: body, json: false }
  return { text: JSON.stringify(parsed.value, null, 2), json: true }
}

export function readJsonPath(
  root: unknown,
  path: string,
): { ok: true; value: unknown } | { ok: false; error: string } {
  const tokens: Array<string | number> = []
  let index = 0
  while (index < path.length) {
    const ch = path[index]
    if (ch === '.') {
      index += 1
      continue
    }
    if (ch === '[') {
      const end = path.indexOf(']', index)
      if (end < 0) return { ok: false, error: `路径「${path}」缺少右括号` }
      const raw = path.slice(index + 1, end).trim()
      if (/^\d+$/.test(raw)) {
        tokens.push(Number(raw))
      } else if (
        raw.length >= 2 &&
        ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'")))
      ) {
        tokens.push(raw.slice(1, -1))
      } else {
        return { ok: false, error: `路径「${path}」的下标「${raw}」无效` }
      }
      index = end + 1
      continue
    }
    let end = index
    while (end < path.length && path[end] !== '.' && path[end] !== '[') end += 1
    const key = path.slice(index, end)
    if (key === '') return { ok: false, error: `路径「${path}」格式无效` }
    tokens.push(key)
    index = end
  }
  let current: unknown = root
  for (const token of tokens) {
    if (typeof token === 'number') {
      if (!Array.isArray(current)) {
        return { ok: false, error: `路径「${path}」在下标 [${token}] 处不是数组` }
      }
      if (token < 0 || token >= current.length) {
        return { ok: false, error: `路径「${path}」下标 [${token}] 越界` }
      }
      current = current[token]
    } else {
      if (current === null || typeof current !== 'object' || Array.isArray(current)) {
        return { ok: false, error: `路径「${path}」在字段「${token}」处不是对象` }
      }
      const record = current as Record<string, unknown>
      if (!Object.prototype.hasOwnProperty.call(record, token)) {
        return { ok: false, error: `路径「${path}」找不到字段「${token}」` }
      }
      current = record[token]
    }
  }
  return { ok: true, value: current }
}

export interface ChainStepContext {
  body: string
  status: number
  headers?: Record<string, string>
  json?: unknown
}

export type ChainContext = Record<string, ChainStepContext>

export function makeStepContext(response: {
  status: number
  body: string
  headers?: Record<string, string>
}): ChainStepContext {
  const parsed = parseJsonBody(response.body)
  return {
    body: response.body,
    status: response.status,
    ...(response.headers !== undefined ? { headers: response.headers } : {}),
    ...(parsed.ok ? { json: parsed.value } : {}),
  }
}

const VARIABLE_PATTERN = /\{\{\s*([^{}]+?)\s*\}\}/g

function stringifyVariable(value: unknown): string {
  if (value === null) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return JSON.stringify(value)
}

export type InterpolateResult = { ok: true; text: string } | { ok: false; error: string }

/**
 * 替换 {{步骤名.字段路径}}：路径指向该步骤响应 JSON 里的值，{{步骤名}} 取原始响应体；
 * prev 是上一步响应的别名。
 */
export function interpolateTemplate(template: string, context: ChainContext): InterpolateResult {
  let failure: string | null = null
  const text = template.replace(VARIABLE_PATTERN, (match, rawExpr: string) => {
    if (failure !== null) return match
    const expr = rawExpr.trim()
    if (expr === '') {
      failure = '变量名不能为空'
      return match
    }
    const dot = expr.indexOf('.')
    const stepName = dot < 0 ? expr : expr.slice(0, dot)
    const path = dot < 0 ? '' : expr.slice(dot + 1)
    const ctx = context[stepName]
    if (ctx === undefined) {
      failure = `变量 ${match} 引用了尚未执行的步骤「${stepName}」`
      return match
    }
    if (path === '') return ctx.body
    if (ctx.json === undefined) {
      failure = `变量 ${match}：步骤「${stepName}」的响应不是 JSON，无法按路径取值`
      return match
    }
    const resolved = readJsonPath(ctx.json, path)
    if (!resolved.ok) {
      failure = `变量 ${match}：${resolved.error}`
      return match
    }
    return stringifyVariable(resolved.value)
  })
  if (failure !== null) return { ok: false, error: failure }
  return { ok: true, text }
}

export interface ChainStepForm {
  id: number
  name: string
  method: string
  url: string
  headers: HeaderRow[]
  body: string
}

export interface ChainForm {
  steps: ChainStepForm[]
  timeoutMs: string
  stopOnError: boolean
}

export interface SavedChainStep {
  name?: string
  method?: string
  url?: string
  headers?: Array<{ name: string; value: string }>
  body?: string
}

export interface SavedChain {
  steps?: SavedChainStep[]
  timeoutMs?: string
  stopOnError?: boolean
}

export const MAX_CHAIN_STEPS = 12
const MAX_STEP_NAME_LENGTH = 40

export function emptyChainStep(index: number): ChainStepForm {
  return {
    id: nextRowId(),
    name: `step${index + 1}`,
    method: 'GET',
    url: '',
    headers: [{ id: nextRowId(), name: '', value: '' }],
    body: '',
  }
}

export function emptyChain(): ChainForm {
  return {
    steps: [emptyChainStep(0)],
    timeoutMs: String(DEFAULT_TIMEOUT_MS),
    stopOnError: true,
  }
}

export function chainStepName(step: ChainStepForm, index: number): string {
  const trimmed = step.name.trim()
  return trimmed === '' ? `step${index + 1}` : trimmed
}

export function validateStepName(name: string): string | null {
  if (name === '') return '步骤名不能为空'
  if (name.length > MAX_STEP_NAME_LENGTH) return `步骤名不能超过 ${MAX_STEP_NAME_LENGTH} 个字符`
  if (name === 'prev') return '步骤名 prev 是上一步的内置别名，请换一个'
  if (/[\s.{}]/.test(name)) return '步骤名不能包含空格、点或花括号'
  return null
}

export function buildChainStepRequest(
  step: ChainStepForm,
  index: number,
  context: ChainContext,
  timeoutMs: string,
): BuildResult {
  const name = chainStepName(step, index)
  const nameError = validateStepName(name)
  if (nameError !== null) return { ok: false, error: `步骤 ${index + 1}：${nameError}` }

  const urlResult = interpolateTemplate(step.url.trim(), context)
  if (!urlResult.ok) return { ok: false, error: `步骤「${name}」地址：${urlResult.error}` }

  const headerRows: HeaderRow[] = []
  for (const row of step.headers) {
    const valueResult = interpolateTemplate(row.value, context)
    if (!valueResult.ok) {
      return {
        ok: false,
        error: `步骤「${name}」header「${row.name}」：${valueResult.error}`,
      }
    }
    headerRows.push({ ...row, value: valueResult.text })
  }

  const bodyResult = interpolateTemplate(step.body, context)
  if (!bodyResult.ok) {
    return { ok: false, error: `步骤「${name}」请求体：${bodyResult.error}` }
  }

  const built = buildRequest({
    method: step.method,
    url: urlResult.text,
    headers: headerRows,
    body: bodyResult.text,
    timeoutMs,
    remember: true,
  })
  if (!built.ok) return { ok: false, error: `步骤「${name}」：${built.error}` }
  return built
}

export function sanitizeSavedChain(raw: unknown): ChainForm | null {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
  const saved = raw as SavedChain
  if (!Array.isArray(saved.steps) || saved.steps.length === 0) return null
  const steps: ChainStepForm[] = []
  for (const item of saved.steps.slice(0, MAX_CHAIN_STEPS)) {
    if (item === null || typeof item !== 'object') continue
    const step = emptyChainStep(steps.length)
    if (typeof item.name === 'string') step.name = item.name
    if (
      typeof item.method === 'string' &&
      (HTTP_METHODS as readonly string[]).includes(item.method)
    ) {
      step.method = item.method
    }
    if (typeof item.url === 'string') step.url = item.url
    if (typeof item.body === 'string') step.body = item.body
    if (Array.isArray(item.headers)) {
      const rows = item.headers
        .filter(
          (row): row is { name: string; value: string } =>
            row !== null &&
            typeof row === 'object' &&
            typeof (row as { name?: unknown }).name === 'string' &&
            typeof (row as { value?: unknown }).value === 'string',
        )
        .slice(0, 20)
        .map((row) => ({ id: nextRowId(), name: row.name, value: row.value }))
      if (rows.length > 0) step.headers = rows
    }
    steps.push(step)
  }
  if (steps.length === 0) return null
  const chain = emptyChain()
  chain.steps = steps
  if (typeof saved.timeoutMs === 'string' && saved.timeoutMs.trim() !== '') {
    chain.timeoutMs = saved.timeoutMs
  }
  if (typeof saved.stopOnError === 'boolean') chain.stopOnError = saved.stopOnError
  return chain
}

export function chainSnapshot(chain: ChainForm): SavedChain {
  return {
    steps: chain.steps.map((step) => ({
      name: step.name,
      method: step.method,
      url: step.url,
      headers: step.headers.map((row) => ({ name: row.name, value: row.value })),
      body: step.body,
    })),
    timeoutMs: chain.timeoutMs,
    stopOnError: chain.stopOnError,
  }
}
