import { useEffect, useState } from 'react'
import { Button, Panel } from '@pet/ui'
import { definePlugin, type PanelProps } from '@pet/plugin-sdk'

const STORAGE_KEY = 'count'

function MainPanel({ storage, toast, close }: PanelProps) {
  const [count, setCount] = useState<number | null>(null)

  useEffect(() => {
    let alive = true
    void storage.get<number>(STORAGE_KEY).then((saved) => {
      if (alive) setCount(typeof saved === 'number' ? saved : 0)
    })
    return () => {
      alive = false
    }
  }, [storage])

  const bump = async (): Promise<void> => {
    const next = (count ?? 0) + 1
    await storage.set(STORAGE_KEY, next)
    setCount(next)
    toast(`已记到第 ${next} 次`)
  }

  const reset = async (): Promise<void> => {
    await storage.remove(STORAGE_KEY)
    setCount(0)
    toast('已清零')
  }

  return (
    <Panel title="__PLUGIN_NAME__">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ color: 'var(--pet-ink-soft)', fontSize: 12 }}>
          这是一个模板面板：点按钮会把次数存进插件存储，关掉重开还在。
        </div>
        <div style={{ fontSize: 28, textAlign: 'center', padding: '8px 0' }}>
          {count === null ? '…' : `已点击 ${count} 次`}
        </div>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
          <Button onClick={() => void bump()}>点我 +1</Button>
          <Button variant="soft" onClick={() => void reset()}>
            清零
          </Button>
          <Button variant="ghost" onClick={close}>
            关闭
          </Button>
        </div>
      </div>
    </Panel>
  )
}

export default definePlugin({
  setup(pet) {
    pet.command('__PLUGIN_NAME__', {
      icon: '__PLUGIN_ICON__',
      run: () => pet.ui.panel({ id: 'main', title: '__PLUGIN_NAME__', width: 360, height: 300 }),
    })
  },
  panels: {
    main: MainPanel,
  },
})
