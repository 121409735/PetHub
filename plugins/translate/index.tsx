import { useEffect, useState } from 'react'
import { Button, KeyHint, Panel, Select, Textarea } from '@pet/ui'
import { definePlugin, type PanelProps } from '@pet/plugin-sdk'
import {
  DEFAULT_TARGET,
  LANGUAGES,
  detectLanguage,
  languageLabel,
  translateText,
  type LanguageCode,
} from './lib'

const STORAGE_KEY = 'target'
const TARGET_CODES = new Set<string>(LANGUAGES.map((item) => item.code))
const TARGET_OPTIONS = LANGUAGES.map((item) => ({ value: item.code, label: item.label }))

function TranslatePanel({ toast, clipboard, http, storage }: PanelProps) {
  const [source, setSource] = useState('')
  const [target, setTarget] = useState<LanguageCode>(DEFAULT_TARGET)
  const [result, setResult] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    void storage.get<string>(STORAGE_KEY).then((saved) => {
      if (alive && typeof saved === 'string' && TARGET_CODES.has(saved)) {
        setTarget(saved as LanguageCode)
      }
    })
    return () => {
      alive = false
    }
  }, [])

  const changeTarget = (value: string): void => {
    const next = (TARGET_CODES.has(value) ? value : DEFAULT_TARGET) as LanguageCode
    setTarget(next)
    void storage.set(STORAGE_KEY, next)
  }

  const translate = async (): Promise<void> => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const outcome = await translateText(source, target, async (url) => {
        const response = await http.request({ url, method: 'GET', timeoutMs: 15_000 })
        if (!response.ok) throw new Error(`翻译接口返回 HTTP ${response.status}`)
        return response.body
      })
      if (outcome.ok) {
        setResult(outcome.text)
        toast('翻译完成')
      } else {
        setResult('')
        setError(outcome.error)
      }
    } finally {
      setBusy(false)
    }
  }

  const paste = (): void => {
    clipboard
      .readText()
      .then((text) => {
        if (text.trim() === '') {
          toast('剪贴板里没有文字')
          return
        }
        setSource(text)
      })
      .catch(() => toast('读取剪贴板失败'))
  }

  const copy = (): void => {
    clipboard
      .writeText(result)
      .then(() => toast('已复制译文'))
      .catch(() => toast('复制失败'))
  }

  const detected = source.trim() === '' ? null : detectLanguage(source)

  return (
    <div
      style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
      onKeyDown={(event) => {
        if (event.ctrlKey && event.key === 'Enter') {
          event.preventDefault()
          void translate()
        }
      }}
    >
      <Panel title="原文">
        <Textarea
          value={source}
          onChange={(event) => setSource(event.target.value)}
          placeholder="输入或粘贴要翻译的内容"
          rows={5}
          spellCheck={false}
        />
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Select
            value={target}
            options={TARGET_OPTIONS}
            aria-label="目标语言"
            onChange={(event) => changeTarget(event.target.value)}
            style={{ width: 120 }}
          />
          <Button variant="ghost" size="sm" onClick={paste} disabled={busy}>
            粘贴
          </Button>
          {detected !== null && (
            <span style={{ fontSize: 11, color: 'var(--pet-ink-muted)' }}>
              检测到：{languageLabel(detected)}
            </span>
          )}
          <span style={{ flex: 1 }} />
          <KeyHint keys={['Ctrl', 'Enter']} />
          <Button onClick={() => void translate()} disabled={busy}>
            {busy ? '翻译中…' : '翻译'}
          </Button>
        </div>
      </Panel>
      {error !== null ? (
        <div className="panel-error" role="alert">
          {error}
        </div>
      ) : (
        <Panel title="译文">
          <Textarea value={result} readOnly rows={5} placeholder="译文会出现在这里" />
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Button variant="soft" onClick={copy} disabled={result === ''}>
              复制译文
            </Button>
          </div>
        </Panel>
      )}
    </div>
  )
}

export default definePlugin({
  setup(pet) {
    pet.command('翻译', {
      icon: 'translate',
      run: () => {
        pet.ui.panel({ title: '翻译', props: {} })
      },
    })
  },
  panels: {
    main: TranslatePanel,
  },
})
