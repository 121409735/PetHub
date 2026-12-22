import { useEffect, useRef, useState } from 'react'
import { Button, Input, Panel, PixelText, Progress, Select, Switch, Tabs, Textarea } from '@pet/ui'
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

type StepStatus = 'running' | 'done' | 'error' | 'skipped'

interface StepRun {
  index: number
  name: string
  status: StepStatus
  response?: ResponseView
  error?: string
}

const STATUS_COLORS = {
  ok: { bg: '#e5f6ec', ink: '#1c7c46' },
  redirect: { bg: '#eef3ff', ink: '#3556b8' },
  client: { bg: '#fdf3e0', ink: '#8a5a12' },
  server: { bg: 'var(--pet-danger-soft)', ink: 'var(--pet-danger)' },
} as const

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

function HeaderEditor({
  headers,
  onChange,
}: {
  headers: HeaderRow[]
  onChange(next: HeaderRow[]): void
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
      {headers.map((row) => (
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
            placeholder="值（支持 {{变量}}）"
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

function ResponseCard({ title, response }: { title?: string; response: ResponseView }) {
  const [responseTab, setResponseTab] = useState('body')
  const [prettify, setPrettify] = useState(true)
  const kindColors = STATUS_COLORS[statusKind(response.status)]
  const formatted = formatResponseBody(response.body)
  const shownBody = prettify && formatted.json ? formatted.text : response.body

  return (
    <Panel title={title ?? '响应'}>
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
          {formatElapsed(response.elapsed)} · <PixelText text={String(response.total)} unit={1} />{' '}
          字节（{formatBytes(response.total)}）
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
      {responseTab === 'body' && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Switch
            checked={prettify && formatted.json}
            disabled={!formatted.json}
            onChange={setPrettify}
            label={formatted.json ? '美化 JSON' : '非 JSON，原样显示'}
          />
        </div>
      )}
      <Textarea
        value={responseTab === 'body' ? shownBody : response.headers}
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
  )
}

function SingleRequest({ http, storage, say, toast }: PanelProps) {
  const [form, setForm] = useState<RequestForm>(emptyForm)
  const [requestTab, setRequestTab] = useState('headers')
  const [sending, setSending] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [response, setResponse] = useState<ResponseView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [bodyHint, setBodyHint] = useState<string | null>(null)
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

  const formatBody = (): void => {
    const result = prettyJson(form.body)
    if (result.ok) {
      setForm({ ...form, body: result.text })
      setBodyHint(null)
      toast('请求体已美化')
    } else {
      setBodyHint(`请求体不是合法 JSON：${result.error}`)
    }
  }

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
      setResponse(toResponseView(result, performance.now() - startedAt.current))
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
    setBodyHint(null)
    toast('表单已清空')
  }

  return (
    <>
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
          <HeaderEditor
            headers={form.headers}
            onChange={(headers) => setForm({ ...form, headers })}
          />
        ) : (
          <>
            <Textarea
              value={form.body}
              onChange={(event) => {
                setForm({ ...form, body: event.target.value })
                setBodyHint(null)
              }}
              placeholder='{"hello":"pethub"}'
              rows={5}
              spellCheck={false}
            />
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Button size="sm" variant="soft" onClick={formatBody}>
                美化 JSON
              </Button>
              {bodyHint !== null && (
                <span style={{ fontSize: 11, color: 'var(--pet-danger)' }}>{bodyHint}</span>
              )}
            </div>
          </>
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

      {response !== null && <ResponseCard response={response} />}
    </>
  )
}

function ChainStepCard({
  step,
  index,
  total,
  disabled,
  onChange,
  onRemove,
  onToast,
}: {
  step: ChainStepForm
  index: number
  total: number
  disabled: boolean
  onChange(patch: Partial<ChainStepForm>): void
  onRemove(): void
  onToast(message: string): void
}) {
  const [tab, setTab] = useState('headers')
  const [bodyHint, setBodyHint] = useState<string | null>(null)

  const formatBody = (): void => {
    const result = prettyJson(step.body)
    if (result.ok) {
      onChange({ body: result.text })
      setBodyHint(null)
      onToast('请求体已美化')
    } else {
      setBodyHint(`不是合法 JSON：${result.error}`)
    }
  }

  return (
    <Panel title={`步骤 ${index + 1}${step.name.trim() === '' ? '' : ` · ${step.name.trim()}`}`}>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <Input
          value={step.name}
          onChange={(event) => onChange({ name: event.target.value })}
          placeholder={`step${index + 1}`}
          aria-label={`步骤 ${index + 1} 名称`}
          spellCheck={false}
          style={{ width: 100, flex: 'none' }}
        />
        <Select
          value={step.method}
          options={METHOD_OPTIONS}
          aria-label={`步骤 ${index + 1} 方法`}
          onChange={(event) => onChange({ method: event.target.value })}
          style={{ width: 92, flex: 'none' }}
        />
        <Input
          value={step.url}
          onChange={(event) => onChange({ url: event.target.value })}
          placeholder="https://example.com/api（支持 {{变量}}）"
          aria-label={`步骤 ${index + 1} 地址`}
          spellCheck={false}
          style={{ flex: 1, minWidth: 0 }}
        />
        <Button
          size="sm"
          variant="ghost"
          aria-label={`删除步骤 ${index + 1}`}
          disabled={disabled || total <= 1}
          onClick={onRemove}
        >
          ×
        </Button>
      </div>
      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'headers', label: `Headers（${step.headers.length}）` },
          { id: 'body', label: 'Body' },
        ]}
      />
      {tab === 'headers' ? (
        <HeaderEditor headers={step.headers} onChange={(headers) => onChange({ headers })} />
      ) : (
        <>
          <Textarea
            value={step.body}
            onChange={(event) => {
              onChange({ body: event.target.value })
              setBodyHint(null)
            }}
            placeholder='{"token":"{{prev.data.token}}"}'
            rows={3}
            spellCheck={false}
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Button size="sm" variant="soft" onClick={formatBody}>
              美化 JSON
            </Button>
            {bodyHint !== null && (
              <span style={{ fontSize: 11, color: 'var(--pet-danger)' }}>{bodyHint}</span>
            )}
          </div>
        </>
      )}
    </Panel>
  )
}

function ChainRequest({ http, storage, say, toast }: PanelProps) {
  const [chain, setChain] = useState<ChainForm>(emptyChain)
  const [runs, setRuns] = useState<StepRun[]>([])
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)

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

  const updateStep = (id: number, patch: Partial<ChainStepForm>): void => {
    setChain({
      ...chain,
      steps: chain.steps.map((step) => (step.id === id ? { ...step, ...patch } : step)),
    })
  }

  const removeStep = (id: number): void => {
    setChain({ ...chain, steps: chain.steps.filter((step) => step.id !== id) })
  }

  const addStep = (): void => {
    if (chain.steps.length >= MAX_CHAIN_STEPS) {
      toast(`最多 ${MAX_CHAIN_STEPS} 步`)
      return
    }
    setChain({ ...chain, steps: [...chain.steps, emptyChainStep(chain.steps.length)] })
  }

  const updateRun = (index: number, patch: Partial<StepRun>): void => {
    setRuns((prev) => prev.map((run) => (run.index === index ? { ...run, ...patch } : run)))
  }

  const runChain = async (): Promise<void> => {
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
    setRuns(
      chain.steps.map((_, index) => ({
        index,
        name: names[index] as string,
        status: 'running' as StepStatus,
      })),
    )
    const context: ChainContext = {}
    let stopped = false
    for (let i = 0; i < chain.steps.length; i += 1) {
      const step = chain.steps[i] as ChainStepForm
      const name = names[i] as string
      if (stopped) {
        updateRun(i, { status: 'skipped' })
        continue
      }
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
        updateRun(i, { status: 'done', response: toResponseView(result, elapsed) })
        if (!result.ok && chain.stopOnError) stopped = true
      } catch (err) {
        const message = cleanErrorMessage(err instanceof Error ? err.message : String(err))
        updateRun(i, { status: 'error', error: message })
        if (chain.stopOnError) stopped = true
      }
    }
    setRunning(false)
    say(stopped ? '链路中断了，看看哪一步出错' : '链式请求跑完')
  }

  return (
    <>
      <Panel title="链式请求">
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <Input
            value={chain.timeoutMs}
            onChange={(event) => setChain({ ...chain, timeoutMs: event.target.value })}
            placeholder="单步超时 10000"
            aria-label="单步超时毫秒"
            inputMode="numeric"
            style={{ width: 120, flex: 'none' }}
          />
          <Switch
            checked={chain.stopOnError}
            onChange={(checked) => setChain({ ...chain, stopOnError: checked })}
            label="出错即停"
          />
          <span style={{ flex: 1 }} />
          <Button variant="soft" size="sm" onClick={addStep} disabled={running}>
            加一步
          </Button>
          <Button onClick={() => void runChain()} disabled={running}>
            {running ? '运行中…' : '运行链'}
          </Button>
        </div>
        <span style={{ fontSize: 11, color: 'var(--pet-ink-soft)' }}>{CHAIN_HINT}</span>
        <span style={{ fontSize: 11, color: 'var(--pet-ink-soft)' }}>{SAVED_FILE_HINT}</span>
      </Panel>

      {error !== null && (
        <div className="panel-error" role="alert">
          {error}
        </div>
      )}

      {chain.steps.map((step, index) => (
        <ChainStepCard
          key={step.id}
          step={step}
          index={index}
          total={chain.steps.length}
          disabled={running}
          onChange={(patch) => updateStep(step.id, patch)}
          onRemove={() => removeStep(step.id)}
          onToast={toast}
        />
      ))}

      {runs.length > 0 && (
        <Panel title="执行结果">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {runs.map((run) => (
              <div
                key={run.index}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 12,
                }}
              >
                <span style={{ fontWeight: 600 }}>
                  {run.index + 1}. {run.name}
                </span>
                <span style={{ color: 'var(--pet-ink-soft)' }}>
                  {run.status === 'running'
                    ? '运行中…'
                    : run.status === 'done'
                      ? `${run.response?.status ?? ''} · ${formatElapsed(run.response?.elapsed ?? 0)}`
                      : run.status === 'skipped'
                        ? '已跳过'
                        : `失败：${run.error ?? ''}`}
                </span>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {runs.map((run) =>
        run.response !== undefined ? (
          <ResponseCard
            key={run.index}
            title={`步骤 ${run.index + 1} · ${run.name}`}
            response={run.response}
          />
        ) : null,
      )}
    </>
  )
}

function HttpSenderPanel(props: PanelProps) {
  const [mode, setMode] = useState('single')
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <Tabs
        active={mode}
        onChange={setMode}
        tabs={[
          { id: 'single', label: '单请求' },
          { id: 'chain', label: '链式请求' },
        ]}
      />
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
