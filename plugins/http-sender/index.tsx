import { useEffect, useRef, useState } from 'react'
import { Button, Input, Panel, PixelText, Progress, Select, Switch, Tabs, Textarea } from '@pet/ui'
import { definePlugin, type PanelProps } from '@pet/plugin-sdk'
import {
  HTTP_METHODS,
  MAX_BODY_DISPLAY,
  buildRequest,
  cleanErrorMessage,
  emptyForm,
  formatBytes,
  formatElapsed,
  formSnapshot,
  nextRowId,
  sanitizeSavedForm,
  statusKind,
  truncateBody,
  type RequestForm,
} from './lib'

const STORAGE_KEY = 'last-request'
const PERSIST_DEBOUNCE_MS = 600
const METHOD_OPTIONS = HTTP_METHODS.map((method) => ({ value: method, label: method }))
const SAVED_FILE_HINT = '填写内容会记在本地插件存储里，下次打开自动带回。'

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

const STATUS_COLORS = {
  ok: { bg: '#e5f6ec', ink: '#1c7c46' },
  redirect: { bg: '#eef3ff', ink: '#3556b8' },
  client: { bg: '#fdf3e0', ink: '#8a5a12' },
  server: { bg: 'var(--pet-danger-soft)', ink: 'var(--pet-danger)' },
} as const

function HeaderEditor({
  form,
  onChange,
}: {
  form: RequestForm
  onChange(next: RequestForm): void
}) {
  const update = (id: number, patch: Partial<{ name: string; value: string }>): void => {
    onChange({
      ...form,
      headers: form.headers.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    })
  }
  const remove = (id: number): void => {
    onChange({ ...form, headers: form.headers.filter((row) => row.id !== id) })
  }
  const add = (): void => {
    onChange({ ...form, headers: [...form.headers, { id: nextRowId(), name: '', value: '' }] })
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {form.headers.map((row) => (
        <div key={row.id} style={{ display: 'flex', gap: 6 }}>
          <Input
            value={row.name}
            onChange={(event) => update(row.id, { name: event.target.value })}
            placeholder="Header 名"
            spellCheck={false}
            style={{ flex: 1, minWidth: 0 }}
          />
          <Input
            value={row.value}
            onChange={(event) => update(row.id, { value: event.target.value })}
            placeholder="值"
            spellCheck={false}
            style={{ flex: 1.4, minWidth: 0 }}
          />
          <Button
            size="sm"
            variant="ghost"
            aria-label="删除这条 header"
            onClick={() => remove(row.id)}
          >
            ×
          </Button>
        </div>
      ))}
      <div>
        <Button size="sm" variant="soft" onClick={add}>
          加一条 header
        </Button>
      </div>
    </div>
  )
}

function HttpSenderPanel({ http, storage, say, toast }: PanelProps) {
  const [form, setForm] = useState<RequestForm>(emptyForm)
  const [requestTab, setRequestTab] = useState('headers')
  const [responseTab, setResponseTab] = useState('body')
  const [sending, setSending] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [response, setResponse] = useState<ResponseView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const startedAt = useRef(0)
  const timeoutRef = useRef(10_000)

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
    const built = buildRequest(form)
    if (!built.ok) {
      setError(built.error)
      return
    }
    setError(null)
    setResponse(null)
    setSending(true)
    startedAt.current = performance.now()
    timeoutRef.current = built.request.timeoutMs
    setElapsed(0)
    try {
      const result = await http.request(built.request)
      const shown = truncateBody(result.body)
      const headerLines = Object.entries(result.headers)
        .map(([name, value]) => `${name}: ${value}`)
        .join('\n')
      setResponse({
        ok: result.ok,
        status: result.status,
        statusText: result.statusText,
        headers: headerLines,
        body: shown.text,
        truncated: shown.truncated,
        total: shown.total,
        elapsed: performance.now() - startedAt.current,
        url: result.url,
      })
      setResponseTab('body')
      say(result.ok ? '请求完成' : `响应 ${result.status}，看看哪里不对…`)
    } catch (err) {
      setError(cleanErrorMessage(err instanceof Error ? err.message : String(err)))
      say('请求没发出去…')
    } finally {
      setSending(false)
    }
  }

  const reset = (): void => {
    setForm(emptyForm())
    setResponse(null)
    setError(null)
    toast('表单已清空')
  }

  const kindColors = response === null ? null : STATUS_COLORS[statusKind(response.status)]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <Panel title="请求">
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <Select
            value={form.method}
            options={METHOD_OPTIONS}
            aria-label="请求方法"
            onChange={(event) => setForm({ ...form, method: event.target.value })}
            style={{ width: 96, flex: 'none' }}
          />
          <Input
            value={form.url}
            onChange={(event) => setForm({ ...form, url: event.target.value })}
            placeholder="https://example.com/api"
            spellCheck={false}
            style={{ flex: 1, minWidth: 0 }}
          />
        </div>
        <Tabs
          active={requestTab}
          onChange={setRequestTab}
          tabs={[
            { id: 'headers', label: `Headers（${form.headers.length}）` },
            { id: 'body', label: 'Body' },
          ]}
        />
        {requestTab === 'headers' ? (
          <HeaderEditor form={form} onChange={setForm} />
        ) : (
          <Textarea
            value={form.body}
            onChange={(event) => setForm({ ...form, body: event.target.value })}
            placeholder='{"hello":"pethub"}'
            rows={5}
            spellCheck={false}
          />
        )}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <Input
            value={form.timeoutMs}
            onChange={(event) => setForm({ ...form, timeoutMs: event.target.value })}
            placeholder="超时 10000"
            aria-label="超时毫秒"
            inputMode="numeric"
            style={{ width: 110, flex: 'none' }}
          />
          <Switch
            checked={form.remember}
            onChange={(checked) => setForm({ ...form, remember: checked })}
            label="记住填写"
          />
          <span style={{ flex: 1 }} />
          <Button variant="ghost" size="sm" onClick={reset} disabled={sending}>
            清空
          </Button>
          <Button onClick={() => void send()} disabled={sending}>
            {sending ? '发送中…' : '发送'}
          </Button>
        </div>
        {sending && <Progress value={elapsed} max={timeoutRef.current} label="等待响应" />}
        <span style={{ fontSize: 11, color: 'var(--pet-ink-soft)' }}>{SAVED_FILE_HINT}</span>
      </Panel>

      {error !== null && (
        <div
          className="panel-error"
          role="alert"
          style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
        >
          <span style={{ fontWeight: 600 }}>请求失败</span>
          <span style={{ wordBreak: 'break-all' }}>{error}</span>
        </div>
      )}

      {response !== null && kindColors !== null && (
        <Panel title="响应">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span
              style={{
                padding: '2px 10px',
                borderRadius: 999,
                background: kindColors.bg,
                color: kindColors.ink,
                fontWeight: 700,
                fontSize: 12,
              }}
            >
              {response.status} {response.statusText}
            </span>
            <span style={{ fontSize: 12, color: 'var(--pet-ink-soft)' }}>
              {formatElapsed(response.elapsed)} ·{' '}
              <PixelText text={String(response.total)} unit={1} /> 字节（
              {formatBytes(response.total)}）
            </span>
          </div>
          <Tabs
            active={responseTab}
            onChange={setResponseTab}
            tabs={[
              { id: 'body', label: '响应体' },
              {
                id: 'headers',
                label: `响应头（${response.headers === '' ? 0 : response.headers.split('\n').length}）`,
              },
            ]}
          />
          <Textarea
            value={responseTab === 'body' ? response.body : response.headers}
            readOnly
            rows={6}
            placeholder="（空响应）"
          />
          {responseTab === 'body' && response.truncated && (
            <span style={{ fontSize: 11, color: 'var(--pet-danger)' }}>
              响应体共 {response.total} 字符，超过 {MAX_BODY_DISPLAY} 字符只显示前段
            </span>
          )}
          <span style={{ fontSize: 11, color: 'var(--pet-ink-soft)', wordBreak: 'break-all' }}>
            {response.url}
          </span>
        </Panel>
      )}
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
