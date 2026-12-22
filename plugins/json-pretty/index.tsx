import { useState } from 'react'
import { Button, Panel, PixelText, Textarea } from '@pet/ui'
import { definePlugin, type PanelProps } from '@pet/plugin-sdk'
import { copyResult, formatJson, type JsonFormatMode } from './lib'

const SAMPLE = '{"name":"PetHub","tags":["pet","plugin"],"version":1}'

function JsonPrettyPanel({ toast, say, clipboard }: PanelProps) {
  const [source, setSource] = useState('')
  const [result, setResult] = useState('')
  const [error, setError] = useState<string | null>(null)

  const run = (mode: JsonFormatMode): void => {
    const formatted = formatJson(source, mode)
    if (!formatted.ok) {
      setResult('')
      setError(formatted.error)
      say('这段 JSON 我读不懂啦…')
      return
    }
    setError(null)
    setResult(formatted.output)
    toast(mode === 'pretty' ? '已美化' : '已压缩')
  }

  const copy = (): void => {
    void copyResult(clipboard, result, toast)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <Panel title="输入">
        <Textarea
          value={source}
          onChange={(event) => setSource(event.target.value)}
          placeholder={SAMPLE}
          rows={5}
          spellCheck={false}
        />
        <div style={{ display: 'flex', gap: 8 }}>
          <Button onClick={() => run('pretty')}>美化</Button>
          <Button variant="soft" onClick={() => run('compact')}>
            压缩
          </Button>
          <Button variant="ghost" onClick={() => setSource(SAMPLE)}>
            示例
          </Button>
        </div>
      </Panel>
      {error !== null ? (
        <div className="panel-error" role="alert">
          {error}
        </div>
      ) : (
        <Panel title="结果" className="json-pretty-result">
          <Textarea
            value={result}
            readOnly
            rows={5}
            placeholder="美化/压缩后的 JSON 会出现在这里"
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Button variant="soft" onClick={copy} disabled={result === ''}>
              复制结果
            </Button>
            <span style={{ color: 'var(--pet-ink-soft)' }}>
              <PixelText text={String(result.length)} unit={2} /> 字符
            </span>
          </div>
        </Panel>
      )}
    </div>
  )
}

export default definePlugin({
  setup(pet) {
    pet.command('美化 JSON', {
      icon: 'braces',
      run: () => {
        pet.ui.panel({ title: 'JSON 美化', props: {} })
      },
    })
  },
  panels: {
    main: JsonPrettyPanel,
  },
})
