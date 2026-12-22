import { useEffect, useMemo, useState } from 'react'
import { Button, Panel } from '@pet/ui'
import { definePlugin, type ClipboardEntry, type PanelProps } from '@pet/plugin-sdk'
import { filterEntries, formatEntryTime, normalizeHotkey, previewText } from './lib'

const FIELD_STYLE = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '7px 10px',
  border: '1px solid var(--pet-line)',
  borderRadius: 8,
  background: 'var(--pet-surface-alt)',
  color: 'inherit',
  font: 'inherit',
} as const

const HINT_STYLE = {
  color: 'var(--pet-ink-soft)',
  fontSize: 11,
} as const

function HistoryPanel({ clipboard, storage, say, close }: PanelProps) {
  const [entries, setEntries] = useState<ClipboardEntry[] | null>(null)
  const [query, setQuery] = useState('')
  const [hotkey, setHotkey] = useState('')

  useEffect(() => {
    let alive = true
    void clipboard.history().then((list) => {
      if (alive) setEntries(list)
    })
    void storage.get<string>('hotkey').then((saved) => {
      if (alive) setHotkey(normalizeHotkey(saved))
    })
    const off = clipboard.onChange((entry) => {
      setEntries((prev) =>
        prev === null ? [entry] : [entry, ...prev.filter((item) => item.id !== entry.id)],
      )
    })
    return () => {
      alive = false
      off()
    }
  }, [])

  const filtered = useMemo(() => filterEntries(entries ?? [], query), [entries, query])

  const pick = async (entry: ClipboardEntry): Promise<void> => {
    try {
      await clipboard.writeText(entry.text)
      say('已复制，去粘贴吧')
      close()
    } catch (err) {
      say(`复制失败：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  const remove = async (entry: ClipboardEntry): Promise<void> => {
    try {
      await clipboard.remove(entry.id)
      setEntries((prev) => (prev ?? []).filter((item) => item.id !== entry.id))
    } catch (err) {
      say(`删除失败：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  const clear = async (): Promise<void> => {
    try {
      await clipboard.clear()
      setEntries([])
    } catch (err) {
      say(`清空失败：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  const saveHotkey = async (): Promise<void> => {
    const next = normalizeHotkey(hotkey)
    try {
      await storage.set('hotkey', next)
      say(`快捷键保存为 ${next}，关闭面板后重新注册`)
      close()
    } catch (err) {
      say(`快捷键保存失败：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <Panel title="搜索与快捷键">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜索历史…"
          style={FIELD_STYLE}
        />
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input
            value={hotkey}
            onChange={(event) => setHotkey(event.target.value)}
            placeholder="CommandOrControl+Shift+V"
            spellCheck={false}
            style={{ ...FIELD_STYLE, flex: 1 }}
          />
          <Button size="sm" variant="soft" onClick={() => void saveHotkey()}>
            保存
          </Button>
        </div>
        <span style={HINT_STYLE}>
          Electron 快捷键写法，例如 CommandOrControl+Shift+V；被占用时在插件管理器里能看到错误。
        </span>
      </Panel>
      <Panel title={`历史（${filtered.length}）`}>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            maxHeight: 240,
            overflowY: 'auto',
          }}
        >
          {entries === null ? (
            <span style={HINT_STYLE}>读取中…</span>
          ) : filtered.length === 0 ? (
            <span style={HINT_STYLE}>
              {entries.length === 0 ? '还没有记录，复制点东西试试' : '没有匹配的条目'}
            </span>
          ) : (
            filtered.map((entry) => (
              <div key={entry.id} style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  title={entry.text}
                  onClick={() => void pick(entry)}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 2,
                    padding: '7px 10px',
                    border: '1px solid var(--pet-line)',
                    borderRadius: 8,
                    background: 'var(--pet-surface-alt)',
                    color: 'inherit',
                    font: 'inherit',
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  <span
                    style={{
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {previewText(entry.text)}
                  </span>
                  <span style={{ fontSize: 11, color: 'var(--pet-ink-soft)' }}>
                    {formatEntryTime(entry.at)}
                  </span>
                </button>
                <Button
                  size="sm"
                  variant="ghost"
                  title="删除这条"
                  aria-label="删除这条"
                  onClick={() => void remove(entry)}
                >
                  ×
                </Button>
              </div>
            ))
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Button
            size="sm"
            variant="danger"
            disabled={entries === null || entries.length === 0}
            onClick={() => void clear()}
          >
            清空历史
          </Button>
          <span style={HINT_STYLE}>点击条目即回贴剪贴板，下次快捷键可快速再粘贴。</span>
        </div>
      </Panel>
    </div>
  )
}

export default definePlugin({
  setup(pet) {
    let disposeHotkey: (() => void) | null = null

    const registerHotkey = async (): Promise<void> => {
      disposeHotkey?.()
      disposeHotkey = null
      const saved = await pet.storage.get<string>('hotkey')
      try {
        disposeHotkey = pet.hotkey(normalizeHotkey(saved), () => {
          pet.ui.panel({ title: '剪贴板历史', props: {} })
        })
      } catch {
        // 冲突详情已由宿主写入插件管理器错误列表，这里保持插件可用
      }
    }

    pet.command('剪贴板历史', {
      icon: 'clipboard',
      run: () => pet.ui.panel({ title: '剪贴板历史', props: {} }),
    })
    void registerHotkey()
    pet.on('panelClose', () => {
      void registerHotkey()
    })
  },
  panels: {
    main: HistoryPanel,
  },
})
