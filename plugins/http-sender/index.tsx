import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Badge,
  Button,
  Card,
  CodeBlock,
  EmptyState,
  IconButton,
  Input,
  KeyHint,
  PixelText,
  Progress,
  SegmentedControl,
  Select,
  Stepper,
  Switch,
  Tabs,
  Textarea,
} from '@pet/ui'
import { definePlugin, type PanelProps } from '@pet/plugin-sdk'
import {
  HTTP_METHODS,
  MAX_BODY_DISPLAY,
  MAX_CHAIN_STEPS,
  buildChainStepRequest,
  buildRequest,
  chainSnapshot,
  chainStepName,
  cleanErrorMessage,
  emptyChain,
  emptyChainStep,
  emptyForm,
  formatBytes,
  formatElapsed,
  formatResponseBody,
  formSnapshot,
  makeStepContext,
  nextRowId,
  prettyJson,
  sanitizeSavedChain,
  sanitizeSavedForm,
  statusKind,
  truncateBody,
  validateStepName,
  type ChainContext,
  type ChainForm,
  type ChainStepForm,
  type HeaderRow,
  type RequestForm,
} from './lib'

const STORAGE_KEY = 'last-request'
const CHAIN_STORAGE_KEY = 'last-chain'
const PERSIST_DEBOUNCE_MS = 600
const METHOD_OPTIONS = HTTP_METHODS.map((method) => ({ value: method, label: method }))
const SAVED_FILE_HINT = '填写内容会记在本地插件存储里，下次打开自动带回。'
const CHAIN_HINT =
  '变量写法：{{步骤名.字段路径}}，如 {{login.data.token}}、{{prev.data[0].id}}；{{步骤名}} 取原始响应体。'
const CHAIN_WIDE_MIN_WIDTH = 560

type Tone = 'success' | 'info' | 'warn' | 'danger'

const STATUS_TONES: Record<ReturnType<typeof statusKind>, Tone> = {
  ok: 'success',
  redirect: 'info',
  client: 'warn',
  server: 'danger',
}

const METHOD_COLORS: Record<string, string> = {
  GET: 'var(--pet-success)',
  POST: 'var(--pet-accent-strong)',
  PUT: 'var(--pet-warn)',
  PATCH: 'var(--pet-info)',
  DELETE: 'var(--pet-danger)',
  HEAD: 'var(--pet-ink-muted)',
  OPTIONS: 'var(--pet-ink-muted)',
}

interface ResponseView {
  ok: boolean
  status: number
  statusText: string
  headers: string
  body: string
  truncated: boolean
  total: number
  elapsed: number
  url: string
}

type StepStatus = 'pending' | 'running' | 'done' | 'error' | 'skipped'

interface StepRun {
  index: number
  name: string
  status: StepStatus
  response?: ResponseView
  error?: string
}

interface CaptureEntry {
  key: string
  value: string
}

function toResponseView(
  result: {
    ok: boolean
    status: number
    statusText: string
    headers: Record<string, string>
    body: string
    url: string
    truncated?: boolean
  },
  elapsed: number,
): ResponseView {
  const shown = truncateBody(result.body)
  const headerLines = Object.entries(result.headers)
    .map(([name, value]) => `${name}: ${value}`)
    .join('\n')
  return {
    ok: result.ok,
    status: result.status,
    statusText: result.statusText,
    headers: headerLines,
    body: shown.text,
    truncated: shown.truncated,
    total: shown.total,
    elapsed,
    url: result.url,
  }
}

function CopyIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <rect
        x="5.5"
        y="5.5"
        width="8"
        height="8"
        rx="1.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <path
        d="M10.5 5.5V4A1.5 1.5 0 0 0 9 2.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  )
}

/** 把一步响应 JSON 的叶子字段展开成可直接引用的变量列表，最多 limit 条。 */
function collectStepCaptures(stepName: string, json: unknown, limit = 8): CaptureEntry[] {
  const out: CaptureEntry[] = []
  const shorten = (text: string): string => (text.length > 34 ? `${text.slice(0, 31)}…` : text)
  const walk = (value: unknown, path: string, depth: number): void => {
    if (out.length >= limit) return
    const key = path === '' ? stepName : `${stepName}.${path}`
    if (value === null || typeof value !== 'object') {
      const text =
        value === null ? 'null' : typeof value === 'string' ? value : JSON.stringify(value)
      out.push({ key, value: shorten(text ?? '') })
      return
    }
    if (depth >= 3) {
      out.push({ key, value: shorten(JSON.stringify(value) ?? '') })
      return
    }
    if (Array.isArray(value)) {
      value.slice(0, 3).forEach((item, index) => walk(item, `${path}[${index}]`, depth + 1))
      return
    }
    for (const [childKey, child] of Object.entries(value as Record<string, unknown>)) {
      walk(child, path === '' ? childKey : `${path}.${childKey}`, depth + 1)
      if (out.length >= limit) return
    }
  }
  walk(json, '', 0)
  return out
}

function AddressBar({
  method,
  url,
  onMethod,
  onUrl,
  urlPlaceholder,
  methodLabel,
  urlLabel,
}: {
  method: string
  url: string
  onMethod(method: string): void
  onUrl(url: string): void
  urlPlaceholder: string
  methodLabel: string
  urlLabel: string
}) {
  return (
    <div className="petui-input-group">
      <Select
        value={method}
        options={METHOD_OPTIONS}
        aria-label={methodLabel}
        onChange={(event) => onMethod(event.target.value)}
        style={{
          width: 92,
          color: METHOD_COLORS[method] ?? 'var(--pet-ink)',
          fontFamily: 'var(--pet-font-mono)',
          fontWeight: 700,
        }}
      />
      <span className="petui-input-group__divider" aria-hidden="true" />
      <Input
        value={url}
        onChange={(event) => onUrl(event.target.value)}
        placeholder={urlPlaceholder}
        aria-label={urlLabel}
        spellCheck={false}
        style={{ fontFamily: 'var(--pet-font-mono)', fontSize: 12 }}
      />
    </div>
  )
}

function HeaderEditor({
  headers,
  onChange,
  allowVariables = false,
}: {
  headers: HeaderRow[]
  onChange(next: HeaderRow[]): void
  allowVariables?: boolean
}) {
  const update = (id: number, patch: Partial<{ name: string; value: string }>): void => {
    onChange(headers.map((row) => (row.id === id ? { ...row, ...patch } : row)))
  }
  const remove = (id: number): void => {
    onChange(headers.filter((row) => row.id !== id))
  }
  const add = (): void => {
    onChange([...headers, { id: nextRowId(), name: '', value: '' }])
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {headers.length === 0 && (
        <span style={{ fontSize: 11, color: 'var(--pet-ink-muted)' }}>还没有 header。</span>
      )}
      {headers.map((row, index) => (
        <div key={row.id} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Input
            value={row.name}
            onChange={(event) => update(row.id, { name: event.target.value })}
            placeholder="Header 名"
            aria-label={`第 ${index + 1} 条 header 名称`}
            spellCheck={false}
            style={{ flex: 1, minWidth: 0, fontFamily: 'var(--pet-font-mono)', fontSize: 12 }}
          />
          <Input
            value={row.value}
            onChange={(event) => update(row.id, { value: event.target.value })}
            placeholder={allowVariables ? '值（支持 {{变量}}）' : '值'}
            aria-label={`第 ${index + 1} 条 header 值`}
            spellCheck={false}
            style={{ flex: 1.4, minWidth: 0, fontFamily: 'var(--pet-font-mono)', fontSize: 12 }}
          />
          <IconButton
            label={`删除第 ${index + 1} 条 header`}
            size="sm"
            onClick={() => remove(row.id)}
          >
            ×
          </IconButton>
        </div>
      ))}
      <div>
        <Button size="sm" variant="soft" onClick={add}>
          ＋ 加一条 header
        </Button>
      </div>
    </div>
  )
}

function BodyEditor({
  value,
  onChange,
  placeholder,
  hint,
  disabled = false,
  onToast,
}: {
  value: string
  onChange(value: string): void
  placeholder?: string
  hint?: string
  disabled?: boolean
  onToast(message: string): void
}) {
  const [bodyHint, setBodyHint] = useState<string | null>(null)

  const format = (): void => {
    const result = prettyJson(value)
    if (result.ok) {
      onChange(result.text)
      setBodyHint(null)
      onToast('请求体已美化')
    } else {
      setBodyHint(`不是合法 JSON：${result.error}`)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ flex: 1 }} />
        <Button
          size="sm"
          variant="soft"
          onClick={format}
          disabled={disabled || value.trim() === ''}
        >
          美化 JSON
        </Button>
        <span
          style={{
            fontSize: 11,
            color: 'var(--pet-ink-muted)',
            fontFamily: 'var(--pet-font-mono)',
            whiteSpace: 'nowrap',
          }}
        >
          {value.length} 字符
        </span>
      </div>
      <Textarea
        value={value}
        onChange={(event) => {
          onChange(event.target.value)
          setBodyHint(null)
        }}
        placeholder={placeholder}
        rows={5}
        spellCheck={false}
        disabled={disabled}
      />
      {bodyHint !== null && (
        <span style={{ fontSize: 11, color: 'var(--pet-danger)' }}>{bodyHint}</span>
      )}
      {hint !== undefined && bodyHint === null && (
        <span style={{ fontSize: 11, color: 'var(--pet-ink-muted)', lineHeight: 1.5 }}>{hint}</span>
      )}
    </div>
  )
}

function ResponseCard({
  title,
  response,
  clipboard,
  toast,
}: {
  title?: string
  response: ResponseView
  clipboard: PanelProps['clipboard']
  toast: (message: string) => void
}) {
  const [responseTab, setResponseTab] = useState('body')
  const [prettify, setPrettify] = useState(true)
  const tone = STATUS_TONES[statusKind(response.status)]
  const formatted = formatResponseBody(response.body)
  const shownBody = prettify && formatted.json ? formatted.text : response.body
  const headerCount = response.headers === '' ? 0 : response.headers.split('\n').length

  const copyCurrent = (): void => {
    const isBody = responseTab === 'body'
    const text = isBody ? shownBody : response.headers
    clipboard
      .writeText(text)
      .then(() => toast(isBody ? '已复制响应体' : '已复制响应头'))
      .catch(() => toast('复制失败'))
  }

  return (
    <Card style={{ gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Badge tone={tone} dot>
          {response.status} {response.statusText}
        </Badge>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 12,
            color: 'var(--pet-ink-muted)',
          }}
        >
          <PixelText
            text={formatElapsed(response.elapsed)}
            unit={1.5}
            title={`耗时 ${formatElapsed(response.elapsed)}`}
          />
          <span aria-hidden="true">·</span>
          <span title={`${response.total} 字节`}>{formatBytes(response.total)}</span>
        </span>
        {title !== undefined && (
          <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--pet-ink-muted)' }}>
            {title}
          </span>
        )}
      </div>
      <div
        style={{
          overflow: 'hidden',
          fontSize: 11,
          color: 'var(--pet-ink-muted)',
          fontFamily: 'var(--pet-font-mono)',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
        title={response.url}
      >
        {response.url}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 180px', minWidth: 0 }}>
          <Tabs
            active={responseTab}
            onChange={setResponseTab}
            tabs={[
              { id: 'body', label: '响应体' },
              { id: 'headers', label: `响应头（${headerCount}）` },
            ]}
          />
        </div>
        {responseTab === 'body' && formatted.json && (
          <Switch checked={prettify} onChange={setPrettify} label="美化" />
        )}
        <IconButton
          label={responseTab === 'body' ? '复制响应体' : '复制响应头'}
          size="sm"
          onClick={copyCurrent}
        >
          <CopyIcon />
        </IconButton>
      </div>
      {responseTab === 'body' && response.truncated && (
        <div
          style={{
            padding: '6px 8px',
            borderRadius: 6,
            background: 'var(--pet-warn-soft)',
            color: 'var(--pet-warn)',
            fontSize: 11,
            lineHeight: 1.5,
          }}
        >
          响应体共 {response.total} 字符，超过 {MAX_BODY_DISPLAY} 字符只显示前段
        </div>
      )}
      <CodeBlock
        text={responseTab === 'body' ? shownBody : response.headers}
        maxHeight={132}
        ariaLabel={responseTab === 'body' ? '响应体' : '响应头'}
        placeholder="（空响应）"
      />
      {responseTab === 'body' && !formatted.json && response.body !== '' && (
        <span style={{ fontSize: 11, color: 'var(--pet-ink-muted)' }}>
          响应不是 JSON，按原文显示。
        </span>
      )}
    </Card>
  )
}

function SingleRequest({ http, storage, say, toast, clipboard }: PanelProps) {
  const [form, setForm] = useState<RequestForm>(emptyForm)
  const [requestTab, setRequestTab] = useState('headers')
  const [sending, setSending] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [response, setResponse] = useState<ResponseView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [rawError, setRawError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const startedAt = useRef(0)
  const timeoutRef = useRef(10_000)
  const sendingRef = useRef(false)
  sendingRef.current = sending

  useEffect(() => {
    let alive = true
    void storage.get(STORAGE_KEY).then((saved) => {
      const restored = sanitizeSavedForm(saved)
      if (alive && restored !== null) setForm(restored)
    })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (form.remember) {
        void storage.set(STORAGE_KEY, formSnapshot(form))
      } else {
        void storage.remove(STORAGE_KEY)
      }
    }, PERSIST_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [form])

  useEffect(() => {
    if (!sending) return
    const timer = window.setInterval(() => {
      setElapsed(performance.now() - startedAt.current)
    }, 120)
    return () => window.clearInterval(timer)
  }, [sending])

  const send = async (): Promise<void> => {
    if (sendingRef.current) return
    const built = buildRequest(form)
    if (!built.ok) {
      setFormError(built.error)
      return
    }
    setFormError(null)
    setError(null)
    setRawError(null)
    setResponse(null)
    setSending(true)
    startedAt.current = performance.now()
    timeoutRef.current = built.request.timeoutMs
    setElapsed(0)
    try {
      const result = await http.request(built.request)
      setResponse(toResponseView(result, performance.now() - startedAt.current))
      say(result.ok ? '请求完成' : `响应 ${result.status}，看看哪里不对…`)
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err)
      setError(cleanErrorMessage(raw))
      setRawError(raw)
      say('请求没发出去…')
    } finally {
      setSending(false)
    }
  }

  const reset = (): void => {
    setForm(emptyForm())
    setResponse(null)
    setError(null)
    setRawError(null)
    setFormError(null)
    toast('表单已清空')
  }

  const bodyHint =
    form.method === 'GET' || form.method === 'HEAD'
      ? 'GET / HEAD 请求不会发送 Body。'
      : 'Body 会按原样发送；可以点「美化 JSON」整理缩进。'

  return (
    <div
      style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
      onKeyDown={(event) => {
        if (event.ctrlKey && event.key === 'Enter') {
          event.preventDefault()
          void send()
        }
      }}
    >
      <Card style={{ gap: 10 }}>
        <AddressBar
          method={form.method}
          url={form.url}
          onMethod={(method) => setForm({ ...form, method })}
          onUrl={(url) => setForm({ ...form, url })}
          urlPlaceholder="https://example.com/api"
          methodLabel="请求方法"
          urlLabel="请求地址"
        />
        {formError !== null && (
          <span style={{ fontSize: 11, color: 'var(--pet-danger)' }}>{formError}</span>
        )}
        <Tabs
          active={requestTab}
          onChange={setRequestTab}
          tabs={[
            { id: 'headers', label: `Headers（${form.headers.length}）` },
            { id: 'body', label: 'Body' },
          ]}
        />
        {requestTab === 'headers' ? (
          <HeaderEditor
            headers={form.headers}
            onChange={(headers) => setForm({ ...form, headers })}
          />
        ) : (
          <BodyEditor
            value={form.body}
            onChange={(body) => setForm({ ...form, body })}
            placeholder='{"hello":"pethub"}'
            hint={bodyHint}
            disabled={sending}
            onToast={toast}
          />
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 11,
              color: 'var(--pet-ink-muted)',
            }}
          >
            超时
            <Input
              value={form.timeoutMs}
              onChange={(event) => setForm({ ...form, timeoutMs: event.target.value })}
              placeholder="10000"
              aria-label="超时毫秒"
              inputMode="numeric"
              style={{ width: 76, fontFamily: 'var(--pet-font-mono)' }}
            />
            ms
          </label>
          <Switch
            checked={form.remember}
            onChange={(checked) => setForm({ ...form, remember: checked })}
            label="记住填写"
          />
          <span style={{ flex: 1 }} />
          <Button variant="ghost" size="sm" onClick={reset} disabled={sending}>
            清空
          </Button>
          <KeyHint keys={['Ctrl', 'Enter']} />
          <Button onClick={() => void send()} disabled={sending}>
            {sending ? '发送中…' : '发送'}
          </Button>
        </div>
        {sending && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <Progress value={elapsed} max={timeoutRef.current} label="等待响应" />
            </div>
            <span
              style={{
                fontSize: 11,
                color: 'var(--pet-ink-muted)',
                fontFamily: 'var(--pet-font-mono)',
                whiteSpace: 'nowrap',
              }}
            >
              {formatElapsed(elapsed)}
            </span>
          </div>
        )}
        <span style={{ fontSize: 11, color: 'var(--pet-ink-muted)', lineHeight: 1.5 }}>
          {SAVED_FILE_HINT}
        </span>
      </Card>

      {error !== null && (
        <Card tone="danger" title="请求失败" style={{ gap: 6 }}>
          <span style={{ fontSize: 12, color: 'var(--pet-danger)', wordBreak: 'break-all' }}>
            {error}
          </span>
          {rawError !== null && rawError !== error && (
            <details style={{ fontSize: 11, color: 'var(--pet-ink-muted)' }}>
              <summary style={{ cursor: 'pointer' }}>原始错误</summary>
              <pre
                style={{
                  margin: '4px 0 0',
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-all',
                  font: '11px/1.5 var(--pet-font-mono)',
                }}
              >
                {rawError}
              </pre>
            </details>
          )}
        </Card>
      )}

      {response !== null && (
        <ResponseCard response={response} clipboard={clipboard} toast={toast} />
      )}
    </div>
  )
}

function StepEditorCard({
  step,
  index,
  total,
  running,
  variablesHint,
  onChange,
  onRemove,
  onToast,
}: {
  step: ChainStepForm
  index: number
  total: number
  running: boolean
  variablesHint: string
  onChange(patch: Partial<ChainStepForm>): void
  onRemove(): void
  onToast(message: string): void
}) {
  const [tab, setTab] = useState('headers')
  const displayName = chainStepName(step, index)

  return (
    <Card
      title={`步骤 ${index + 1} · ${displayName}`}
      actions={
        <IconButton
          label={`删除步骤 ${index + 1}`}
          size="sm"
          disabled={running || total <= 1}
          title={total <= 1 ? '至少保留一个步骤' : `删除步骤 ${index + 1}`}
          onClick={onRemove}
        >
          ×
        </IconButton>
      }
      style={{ gap: 10 }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <span style={{ flex: 'none', fontSize: 11, color: 'var(--pet-ink-muted)' }}>步骤名</span>
        <Input
          value={step.name}
          onChange={(event) => onChange({ name: event.target.value })}
          placeholder={`step${index + 1}`}
          aria-label={`步骤 ${index + 1} 名称`}
          spellCheck={false}
          disabled={running}
          style={{ flex: 1, minWidth: 0, fontFamily: 'var(--pet-font-mono)' }}
        />
      </div>
      <AddressBar
        method={step.method}
        url={step.url}
        onMethod={(method) => onChange({ method })}
        onUrl={(url) => onChange({ url })}
        urlPlaceholder="https://example.com/api（支持 {{变量}}）"
        methodLabel={`步骤 ${index + 1} 方法`}
        urlLabel={`步骤 ${index + 1} 地址`}
      />
      <span style={{ fontSize: 11, color: 'var(--pet-ink-muted)', lineHeight: 1.5 }}>
        {variablesHint}
      </span>
      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'headers', label: `Headers（${step.headers.length}）` },
          { id: 'body', label: 'Body' },
        ]}
      />
      {tab === 'headers' ? (
        <HeaderEditor
          headers={step.headers}
          onChange={(headers) => onChange({ headers })}
          allowVariables
        />
      ) : (
        <BodyEditor
          value={step.body}
          onChange={(body) => onChange({ body })}
          placeholder='{"token":"{{prev.data.token}}"}'
          hint="Body 里可以用 {{步骤名.字段路径}} 引用前面步骤的响应。"
          disabled={running}
          onToast={onToast}
        />
      )}
    </Card>
  )
}

function ChainRequest({ http, storage, say, toast, clipboard }: PanelProps) {
  const [chain, setChain] = useState<ChainForm>(emptyChain)
  const [runs, setRuns] = useState<StepRun[]>([])
  const [captures, setCaptures] = useState<CaptureEntry[]>([])
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [activeId, setActiveId] = useState<number | null>(null)
  const [wide, setWide] = useState(() => window.innerWidth >= CHAIN_WIDE_MIN_WIDTH)
  const runningRef = useRef(false)
  runningRef.current = running

  useEffect(() => {
    let alive = true
    void storage.get(CHAIN_STORAGE_KEY).then((saved) => {
      const restored = sanitizeSavedChain(saved)
      if (alive && restored !== null) setChain(restored)
    })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void storage.set(CHAIN_STORAGE_KEY, chainSnapshot(chain))
    }, PERSIST_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [chain])

  useEffect(() => {
    const query = window.matchMedia(`(min-width: ${CHAIN_WIDE_MIN_WIDTH}px)`)
    const update = (): void => setWide(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])

  const updateStep = (id: number, patch: Partial<ChainStepForm>): void => {
    setChain({
      ...chain,
      steps: chain.steps.map((step) => (step.id === id ? { ...step, ...patch } : step)),
    })
  }

  const clearRuns = (): void => {
    setRuns([])
    setCaptures([])
    setError(null)
  }

  const removeStep = (id: number): void => {
    setChain({ ...chain, steps: chain.steps.filter((step) => step.id !== id) })
    setActiveId(null)
    clearRuns()
  }

  const addStep = (): void => {
    if (chain.steps.length >= MAX_CHAIN_STEPS) {
      toast(`最多 ${MAX_CHAIN_STEPS} 步`)
      return
    }
    const next = emptyChainStep(chain.steps.length)
    setChain({ ...chain, steps: [...chain.steps, next] })
    setActiveId(next.id)
    clearRuns()
  }

  const updateRun = (index: number, patch: Partial<StepRun>): void => {
    setRuns((prev) => prev.map((run) => (run.index === index ? { ...run, ...patch } : run)))
  }

  const runChain = async (): Promise<void> => {
    if (runningRef.current) return
    setError(null)
    if (chain.steps.length === 0) {
      setError('至少添加一个步骤')
      return
    }
    const names = chain.steps.map((step, index) => chainStepName(step, index))
    const seen = new Set<string>()
    for (let i = 0; i < names.length; i += 1) {
      const name = names[i] as string
      const nameError = validateStepName(name)
      if (nameError !== null) {
        setError(`步骤 ${i + 1}：${nameError}`)
        return
      }
      if (seen.has(name)) {
        setError(`步骤名重复：${name}`)
        return
      }
      seen.add(name)
    }

    setRunning(true)
    setCaptures([])
    setRuns(
      chain.steps.map((_, index) => ({
        index,
        name: names[index] as string,
        status: index === 0 ? ('running' as StepStatus) : ('pending' as StepStatus),
      })),
    )
    const context: ChainContext = {}
    const collected: CaptureEntry[] = []
    let stopped = false
    for (let i = 0; i < chain.steps.length; i += 1) {
      const step = chain.steps[i] as ChainStepForm
      const name = names[i] as string
      if (stopped) {
        updateRun(i, { status: 'skipped' })
        continue
      }
      updateRun(i, { status: 'running' })
      const built = buildChainStepRequest(step, i, context, chain.timeoutMs)
      if (!built.ok) {
        updateRun(i, { status: 'error', error: built.error })
        if (chain.stopOnError) stopped = true
        continue
      }
      const startedAt = performance.now()
      try {
        const result = await http.request(built.request)
        const elapsed = performance.now() - startedAt
        context[name] = makeStepContext({
          status: result.status,
          body: result.body,
          headers: result.headers,
        })
        context.prev = context[name] as ChainContext[string]
        if (context[name]?.json !== undefined) {
          collected.push(...collectStepCaptures(name, context[name].json))
        }
        updateRun(i, { status: 'done', response: toResponseView(result, elapsed) })
        if (!result.ok && chain.stopOnError) stopped = true
      } catch (err) {
        const message = cleanErrorMessage(err instanceof Error ? err.message : String(err))
        updateRun(i, { status: 'error', error: message })
        if (chain.stopOnError) stopped = true
      }
    }
    setCaptures(collected.slice(0, 12))
    setRunning(false)
    say(stopped ? '链路中断了，看看哪一步出错' : '链式请求跑完')
  }

  const activeIndexRaw = chain.steps.findIndex((step) => step.id === activeId)
  const safeIndex = activeIndexRaw >= 0 ? activeIndexRaw : 0
  const activeStep = chain.steps[safeIndex] as ChainStepForm | undefined

  const stepItems = useMemo(
    () =>
      chain.steps.map((step, index) => {
        const run = runs[index]
        let status: StepStatus = 'pending'
        let meta = '待运行'
        if (run !== undefined) {
          status = run.status
          if (run.status === 'running') meta = '运行中…'
          else if (run.status === 'done') {
            meta = `${run.response?.status ?? ''} · ${formatElapsed(run.response?.elapsed ?? 0)}`
          } else if (run.status === 'skipped') meta = '已跳过'
          else if (run.status === 'error') meta = `失败：${run.error ?? ''}`
        }
        return { id: String(step.id), title: chainStepName(step, index), meta, status }
      }),
    [chain.steps, runs],
  )

  const prevNames = chain.steps.slice(0, safeIndex).map((step, index) => chainStepName(step, index))
  const variablesHint =
    prevNames.length === 0
      ? '第一步没有可用变量；后续步骤可用 {{prev.字段}} 引用上一步响应。'
      : `可用变量：{{prev}}、${prevNames.map((name) => `{{${name}}}`).join('、')}（如 {{prev.data.token}}）`

  const copyVariable = (key: string): void => {
    const expression = `{{${key}}}`
    clipboard
      .writeText(expression)
      .then(() => toast(`已复制 ${expression}`))
      .catch(() => toast('复制失败'))
  }

  const activeRun = runs[safeIndex]

  let activeResult
  if (activeStep === undefined) {
    activeResult = null
  } else if (activeRun === undefined) {
    activeResult = (
      <Card style={{ padding: 0 }}>
        <EmptyState
          art="⇄"
          title="还没有运行结果"
          description="点击「运行链」后，这里会显示该步骤的响应。"
        />
      </Card>
    )
  } else if (activeRun.status === 'done' && activeRun.response !== undefined) {
    activeResult = (
      <ResponseCard
        title={`步骤 ${safeIndex + 1} · ${activeRun.name}`}
        response={activeRun.response}
        clipboard={clipboard}
        toast={toast}
      />
    )
  } else if (activeRun.status === 'error') {
    activeResult = (
      <Card tone="danger" title={`步骤 ${safeIndex + 1} 失败`} style={{ gap: 6 }}>
        <span style={{ fontSize: 12, color: 'var(--pet-danger)', wordBreak: 'break-all' }}>
          {activeRun.error ?? '未知错误'}
        </span>
      </Card>
    )
  } else if (activeRun.status === 'skipped') {
    activeResult = (
      <Card title={`步骤 ${safeIndex + 1} · ${activeRun.name}`} style={{ gap: 6 }}>
        <span style={{ fontSize: 12, color: 'var(--pet-ink-muted)' }}>
          已跳过：前序步骤失败且开启了「出错即停」。
        </span>
      </Card>
    )
  } else {
    activeResult = (
      <Card title={`步骤 ${safeIndex + 1} · ${activeRun.name}`} style={{ gap: 6 }}>
        <span style={{ fontSize: 12, color: 'var(--pet-ink-muted)' }}>
          {activeRun.status === 'running' ? '运行中…' : '待运行'}
        </span>
      </Card>
    )
  }

  return (
    <div
      style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
      onKeyDown={(event) => {
        if (event.ctrlKey && event.key === 'Enter') {
          event.preventDefault()
          void runChain()
        }
      }}
    >
      <Card style={{ padding: '10px 12px', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 11,
              color: 'var(--pet-ink-muted)',
            }}
          >
            单步超时
            <Input
              value={chain.timeoutMs}
              onChange={(event) => setChain({ ...chain, timeoutMs: event.target.value })}
              placeholder="10000"
              aria-label="单步超时毫秒"
              inputMode="numeric"
              style={{ width: 76, fontFamily: 'var(--pet-font-mono)' }}
            />
            ms
          </label>
          <Switch
            checked={chain.stopOnError}
            onChange={(checked) => setChain({ ...chain, stopOnError: checked })}
            label="出错即停"
          />
          <span style={{ flex: 1 }} />
          <KeyHint keys={['Ctrl', 'Enter']} />
          <Button onClick={() => void runChain()} disabled={running}>
            {running ? '运行中…' : '运行链'}
          </Button>
        </div>
        <span style={{ fontSize: 11, color: 'var(--pet-ink-muted)', lineHeight: 1.5 }}>
          {CHAIN_HINT} {SAVED_FILE_HINT}
        </span>
      </Card>

      {error !== null && (
        <Card tone="danger" title="无法运行链" style={{ gap: 6 }}>
          <span style={{ fontSize: 12, color: 'var(--pet-danger)', wordBreak: 'break-all' }}>
            {error}
          </span>
        </Card>
      )}

      {captures.length > 0 && (
        <Card
          title={
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              已捕获变量
              <Badge tone="perm">{captures.length}</Badge>
            </span>
          }
          style={{ gap: 8 }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {captures.map((item) => (
              <button
                key={item.key}
                type="button"
                className="petui-focusable"
                title={`点击复制 {{${item.key}}}\n${item.value}`}
                onClick={() => copyVariable(item.key)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  maxWidth: '100%',
                  overflow: 'hidden',
                  padding: '3px 8px',
                  border: '1px solid var(--pet-line)',
                  borderRadius: 999,
                  background: 'var(--pet-surface-alt)',
                  color: 'var(--pet-ink)',
                  font: '400 11px/1.4 var(--pet-font-mono)',
                  whiteSpace: 'nowrap',
                  cursor: 'pointer',
                  appearance: 'none',
                }}
              >
                <span style={{ flex: 'none', color: 'var(--pet-accent-strong)' }}>{item.key}</span>
                <span
                  style={{
                    overflow: 'hidden',
                    color: 'var(--pet-ink-muted)',
                    textOverflow: 'ellipsis',
                  }}
                >
                  = {item.value}
                </span>
              </button>
            ))}
          </div>
          <span style={{ fontSize: 11, color: 'var(--pet-ink-muted)' }}>
            点击变量会复制 {'{{变量}}'} 写法，可直接粘贴到后续步骤。
          </span>
        </Card>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: wide ? '168px minmax(0, 1fr)' : 'minmax(0, 1fr)',
          gap: 10,
          alignItems: 'start',
        }}
      >
        <Card style={{ padding: 8, gap: 6, position: wide ? 'sticky' : 'static', top: 0 }}>
          <Stepper
            ariaLabel="链式请求步骤"
            activeId={activeStep === undefined ? undefined : String(activeStep.id)}
            onSelect={(id) => setActiveId(Number(id))}
            steps={stepItems}
          />
          <Button variant="soft" size="sm" onClick={addStep} disabled={running}>
            ＋ 加一步
          </Button>
        </Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
          {activeStep !== undefined && (
            <StepEditorCard
              key={activeStep.id}
              step={activeStep}
              index={safeIndex}
              total={chain.steps.length}
              running={running}
              variablesHint={variablesHint}
              onChange={(patch) => updateStep(activeStep.id, patch)}
              onRemove={() => removeStep(activeStep.id)}
              onToast={toast}
            />
          )}
          {activeResult}
        </div>
      </div>
    </div>
  )
}

function HttpSenderPanel(props: PanelProps) {
  const [mode, setMode] = useState('single')
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div>
        <SegmentedControl
          ariaLabel="请求模式"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'single', label: '单请求' },
            { value: 'chain', label: '链式请求' },
          ]}
        />
      </div>
      <div
        style={{
          display: mode === 'single' ? 'flex' : 'none',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <SingleRequest {...props} />
      </div>
      <div
        style={{
          display: mode === 'chain' ? 'flex' : 'none',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <ChainRequest {...props} />
      </div>
    </div>
  )
}

export default definePlugin({
  setup(pet) {
    pet.command('HTTP 发送', {
      icon: 'send',
      run: () => pet.ui.panel({ title: 'HTTP 发送', props: {} }),
    })
  },
  panels: {
    main: HttpSenderPanel,
  },
})
