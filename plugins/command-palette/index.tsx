import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Button, EmptyState, KeyHint, SearchField } from '@pet/ui'
import { definePlugin, type CommandInfo, type PanelProps } from '@pet/plugin-sdk'
import {
  RECENT_LIMIT,
  actionClearDelay,
  buildEntries,
  filterEntries,
  findAction,
  groupEntries,
  normalizeRecentKeys,
  type PaletteEntry,
} from './lib'

const RECENT_KEY = 'recent-commands'

function cleanError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err)
  return raw.replace(/^Error invoking remote method '[^']+':\s*/, '').replace(/^Error:\s*/, '')
}

function CommandPalettePanel({ commands, storage, toast, close, send }: PanelProps) {
  const [entries, setEntries] = useState<PaletteEntry[]>([])
  const [recentKeys, setRecentKeys] = useState<string[]>([])
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)

  useEffect(() => {
    void commands
      .list()
      .then((list: CommandInfo[]) => setEntries(buildEntries(list)))
      .catch((err: unknown) => toast(cleanError(err)))
    void storage
      .get<string[]>(RECENT_KEY)
      .then((saved) => setRecentKeys(normalizeRecentKeys(saved)))
      .catch(() => {})
  }, [])

  const filtered = useMemo(() => filterEntries(entries, query), [entries, query])
  const groups = useMemo(
    () => groupEntries(filtered, recentKeys, RECENT_LIMIT),
    [filtered, recentKeys],
  )
  const flat = useMemo(() => groups.flatMap((group) => group.items), [groups])

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  useEffect(() => {
    setActiveIndex((index) => (index < flat.length ? index : 0))
  }, [flat.length])

  const run = (entry: PaletteEntry): void => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    const nextRecent = [entry.key, ...recentKeys.filter((key) => key !== entry.key)].slice(
      0,
      RECENT_LIMIT,
    )
    setRecentKeys(nextRecent)
    void storage.set(RECENT_KEY, nextRecent)
    const task =
      entry.kind === 'action' && entry.actionId !== undefined
        ? send('emote', { id: entry.actionId })
        : commands.run(entry.commandId ?? entry.key)
    task
      .then(() => close())
      .catch((err: unknown) => {
        toast(cleanError(err))
        busyRef.current = false
        setBusy(false)
      })
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((index) => (flat.length === 0 ? 0 : (index + 1) % flat.length))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((index) => (flat.length === 0 ? 0 : (index - 1 + flat.length) % flat.length))
    } else if (event.key === 'Enter') {
      if (event.target instanceof HTMLButtonElement) return
      event.preventDefault()
      const target = flat[activeIndex]
      if (target !== undefined) run(target)
    }
  }

  const keywordEmpty = query.trim() === ''

  return (
    <div
      style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}
      onKeyDown={onKeyDown}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <SearchField
            autoFocus
            value={query}
            onChange={setQuery}
            placeholder="搜索命令 / 动作 / 插件…"
            ariaLabel="搜索命令或动作"
          />
        </div>
        <KeyHint keys={['Esc']} label="关闭" />
      </div>
      <div
        role="listbox"
        aria-label="命令列表"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          minHeight: 0,
          overflow: 'auto',
        }}
      >
        {flat.length === 0 ? (
          <EmptyState
            art="⌘"
            title="没有匹配的命令或动作"
            description={
              keywordEmpty
                ? '还没有可用命令，先在插件管理器里启用插件。'
                : '试试搜索动作名、类型或场景，比如 吃、音乐、生活、http、插件。'
            }
            action={
              keywordEmpty ? undefined : (
                <Button variant="soft" size="sm" onClick={() => setQuery('')}>
                  清空搜索
                </Button>
              )
            }
          />
        ) : (
          groups.map((group) => (
            <div key={group.label} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '0 4px 2px',
                  fontSize: 11,
                  fontWeight: 600,
                  letterSpacing: '0.04em',
                  color: 'var(--pet-ink-muted)',
                }}
              >
                <span>{group.label}</span>
                <span style={{ fontFamily: 'var(--pet-font-mono)', fontWeight: 400 }}>
                  {group.items.length}
                </span>
              </div>
              {group.items.map((item) => {
                const index = flat.indexOf(item)
                const active = index === activeIndex
                const glyph = [...item.icon.trim()][0]?.toUpperCase() ?? '·'
                return (
                  <button
                    key={item.key}
                    type="button"
                    role="option"
                    data-palette-key={item.key}
                    data-palette-kind={item.kind}
                    aria-selected={active}
                    className="petui-focusable"
                    disabled={busy}
                    title={item.hint}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => run(item)}
                    style={{
                      position: 'relative',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      width: '100%',
                      padding: '7px 8px 7px 10px',
                      border: 0,
                      borderRadius: 6,
                      background: active ? 'var(--pet-accent-soft)' : 'transparent',
                      color: 'var(--pet-ink)',
                      font: 'inherit',
                      textAlign: 'left',
                      cursor: 'pointer',
                      appearance: 'none',
                      boxSizing: 'border-box',
                    }}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        style={{
                          position: 'absolute',
                          left: 0,
                          top: 6,
                          bottom: 6,
                          width: 2,
                          borderRadius: 2,
                          background: 'var(--pet-accent)',
                        }}
                      />
                    )}
                    <span
                      aria-hidden="true"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flex: 'none',
                        width: 22,
                        height: 22,
                        boxSizing: 'border-box',
                        borderRadius: 6,
                        border: '1.5px solid var(--pet-line)',
                        background: 'var(--pet-surface)',
                        color: 'var(--pet-accent-strong)',
                        fontSize: 11,
                        fontWeight: 700,
                      }}
                    >
                      {glyph}
                    </span>
                    <span
                      style={{
                        flex: 1,
                        minWidth: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 1,
                      }}
                    >
                      <span
                        style={{
                          overflow: 'hidden',
                          fontSize: 13,
                          fontWeight: 600,
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {item.label}
                      </span>
                      <span
                        style={{
                          overflow: 'hidden',
                          fontSize: 11,
                          color: 'var(--pet-ink-muted)',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {item.detail}
                      </span>
                    </span>
                    <span style={{ flex: 'none', opacity: active ? 1 : 0.45 }}>
                      <KeyHint keys={['Enter']} />
                    </span>
                  </button>
                )
              })}
            </div>
          ))
        )}
      </div>
    </div>
  )
}

let cleanup: (() => void) | null = null

export default definePlugin({
  setup(pet) {
    let disposed = false
    let clearTimer: ReturnType<typeof setTimeout> | null = null

    const cancelClear = (): void => {
      if (clearTimer !== null) {
        clearTimeout(clearTimer)
        clearTimer = null
      }
    }

    const playAction = (id: string): void => {
      const info = findAction(id)
      if (info === undefined) throw new Error(`未知动作「${id}」`)
      cancelClear()
      if (info.id === 'idle') {
        pet.emote(null)
        return
      }
      // 命令面板选完即关闭：动作需要跨面板关闭保持，直到选择下一个动作或「待机」
      pet.emote(info.id, { persist: true })
      const delay = actionClearDelay(info)
      if (delay !== null) {
        clearTimer = setTimeout(() => {
          clearTimer = null
          if (!disposed) pet.emote(null)
        }, delay)
      }
    }

    pet.onPanelMessage((action, payload) => {
      if (action !== 'emote') return undefined
      const id =
        typeof payload === 'object' && payload !== null && 'id' in payload
          ? (payload as { id?: unknown }).id
          : undefined
      if (typeof id !== 'string') throw new Error('缺少动作 id')
      playAction(id)
      return null
    })

    const open = (): void => {
      pet.ui.panel({ title: '命令面板', props: {}, width: 480, height: 480 })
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

    cleanup = () => {
      disposed = true
      cancelClear()
      pet.emote(null)
    }
  },
  dispose() {
    cleanup?.()
    cleanup = null
  },
  panels: {
    main: CommandPalettePanel,
  },
})
