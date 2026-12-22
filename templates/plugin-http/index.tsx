import { useState } from 'react'
import { Button, Input, Panel, Textarea } from '@pet/ui'
import { definePlugin, type PanelProps } from '@pet/plugin-sdk'

const DEFAULT_URL = 'https://api.example.com/todos/1'

function pretty(text: string): string {
  try {
    return JSON.stringify(JSON.parse(text), null, 2)
  } catch {
    return text
  }
}

function HttpTemplatePanel({ http, toast, close }: PanelProps) {
  const [url, setUrl] = useState(DEFAULT_URL)
  const [body, setBody] = useState('')
  const [loading, setLoading] = useState(false)

  const send = async (): Promise<void> => {
    if (url.trim() === '') {
      toast('先填请求地址')
      return
    }
    setLoading(true)
    try {
      const res = await http.request({ url: url.trim(), timeoutMs: 10_000 })
      setBody(pretty(res.body))
      toast(`响应 ${res.status}`)
    } catch (err) {
      setBody(err instanceof Error ? err.message : String(err))
      toast('请求失败')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <Panel title="__PLUGIN_NAME__">
        <div style={{ display: 'flex', gap: 6 }}>
          <Input
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder={DEFAULT_URL}
            spellCheck={false}
            style={{ flex: 1, minWidth: 0 }}
          />
          <Button onClick={() => void send()} disabled={loading}>
            {loading ? '请求中…' : '发送'}
          </Button>
        </div>
        <span style={{ fontSize: 11, color: 'var(--pet-ink-soft)' }}>
          默认只放行 plugin.json 里声明的域名，改成其它域名会触发确认框。
        </span>
      </Panel>
      <Panel title="响应">
        <Textarea value={body} readOnly rows={8} placeholder="响应体会显示在这里" />
        <div>
          <Button variant="ghost" size="sm" onClick={close}>
            关闭
          </Button>
        </div>
      </Panel>
    </div>
  )
}

export default definePlugin({
  setup(pet) {
    pet.command('__PLUGIN_NAME__', {
      icon: '__PLUGIN_ICON__',
      run: () => pet.ui.panel({ id: 'main', title: '__PLUGIN_NAME__', width: 420, height: 420 }),
    })
  },
  panels: {
    main: HttpTemplatePanel,
  },
})
