import { useEffect, useMemo, useState, type KeyboardEvent } from 'react'
import { Button, Input, Panel } from '@pet/ui'
import { definePlugin, type CommandInfo, type PanelProps } from '@pet/plugin-sdk'

function cleanError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err)
  return raw.replace(/^Error invoking remote method '[^']+':\s*/, '').replace(/^Error:\s*/, '')
}

function CommandPalettePanel({ commands, toast, close }: PanelProps) {
  const [items, setItems] = useState<CommandInfo[]>([])
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void commands
      .list()
      .then(setItems)
      .catch((err: unknown) => toast(cleanError(err)))
  }, [])

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    if (keyword === '') return items
    return items.filter((item) =>
      `${item.label} ${item.pluginId} ${item.group ?? ''}`.toLowerCase().includes(keyword),
    )
  }, [items, query])

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  const run = (item: CommandInfo): void => {
    if (busy) return
    setBusy(true)
    commands
      .run(item.id)
      .then(() => close())
      .catch((err: unknown) => {
        toast(cleanError(err))
        setBusy(false)
      })
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((index) => (filtered.length === 0 ? 0 : (index + 1) % filtered.length))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((index) =>
        filtered.length === 0 ? 0 : (index - 1 + filtered.length) % filtered.length,
      )
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const target = filtered[activeIndex]
      if (target !== undefined) run(target)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <Input
        autoFocus
        placeholder="搜索命令 / 插件…"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={onKeyDown}
      />
      <Panel title={`命令（${filtered.length}）`}>
        {filtered.length === 0 ? (
          <div style={{ color: 'var(--pet-ink-soft)' }}>没有匹配的命令</div>
        ) : (
          filtered.map((item, index) => (
            <div
              key={item.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '6px 4px',
                borderRadius: 6,
                background: index === activeIndex ? 'var(--pet-accent-soft)' : 'transparent',
              }}
              onMouseEnter={() => setActiveIndex(index)}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {item.label}
                </div>
                <div style={{ fontSize: 11, color: 'var(--pet-ink-soft)' }}>
                  {item.pluginId}
                  {item.group !== undefined ? ` · ${item.group}` : ''}
                </div>
              </div>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(item)}>
                执行
              </Button>
            </div>
          ))
        )}
      </Panel>
    </div>
  )
}

export default definePlugin({
  setup(pet) {
    const open = (): void => {
      pet.ui.panel({ title: '命令面板', props: {}, width: 420, height: 460 })
    }
    pet.command('命令面板', {
      id: 'palette',
      icon: 'command',
      group: '核心',
      order: -10,
      run: open,
    })
    try {
      pet.hotkey('CommandOrControl+K', open)
    } catch (err) {
      pet.log('warn', `全局快捷键 Ctrl+K 注册失败，仍可从右键菜单打开：${String(err)}`)
    }
  },
  panels: {
    main: CommandPalettePanel,
  },
})
