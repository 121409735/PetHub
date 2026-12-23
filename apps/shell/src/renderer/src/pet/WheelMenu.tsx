import { useEffect, useMemo, useRef, useState } from 'react'
import { RadialMenuItem, iconGlyph } from '@pet/ui'
import type { MenuCommand, MenuStyle, OverlayLayout } from '../../../shared/ipc'
import {
  filterWheelCommands,
  hitTestWheel,
  planWheelMenu,
  wheelSlotPositions,
  type WheelRingItem,
} from '../../../shared/wheelMenu'

export interface WheelMenuProps {
  overlay: OverlayLayout
  commands: MenuCommand[]
  style: MenuStyle
  closing: boolean
  onRequestClose: (after?: () => void) => void
}

export function WheelMenu({
  overlay,
  commands,
  style,
  closing,
  onRequestClose,
}: WheelMenuProps) {
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const [searchIndex, setSearchIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const center = useMemo(
    () => ({ x: overlay.size.width / 2, y: overlay.size.height / 2 }),
    [overlay.size.width, overlay.size.height],
  )
  const plan = useMemo(() => planWheelMenu(commands, style), [commands, style])
  const positions = useMemo(
    () => wheelSlotPositions(plan.items.length, center),
    [plan.items.length, center],
  )
  const filtered = useMemo(() => filterWheelCommands(commands, query), [commands, query])

  useEffect(() => {
    if (searchOpen) {
      setSearchIndex(0)
      inputRef.current?.focus()
    }
  }, [searchOpen])

  useEffect(() => {
    setSearchIndex(0)
  }, [query])

  const activate = (item: WheelRingItem): void => {
    if (closing) return
    if (item.kind === 'overflow') {
      setSearchOpen(true)
      setQuery('')
      setActiveIndex(null)
      return
    }
    if (item.kind === 'command' && item.commandId !== undefined) {
      const commandId = item.commandId
      onRequestClose(() => window.petHost.runCommand(commandId))
      return
    }
    if (item.action === 'menuStyle') {
      const next: MenuStyle = style === 'wheel' ? 'vertical' : 'wheel'
      onRequestClose(() => window.petHost.setMenuStyle(next))
      return
    }
    if (item.action !== undefined) {
      const action = item.action
      onRequestClose(() => window.petHost.menuAction(action))
    }
  }

  useEffect(() => {
    const consume = (event: KeyboardEvent): void => {
      event.preventDefault()
      event.stopImmediatePropagation()
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.isComposing || closing) return
      if (searchOpen) {
        if (event.key === 'Escape') {
          consume(event)
          setSearchOpen(false)
          setQuery('')
          setActiveIndex(null)
          return
        }
        if (event.key === 'ArrowDown') {
          consume(event)
          setSearchIndex((index) => Math.min(Math.max(0, filtered.length - 1), index + 1))
          return
        }
        if (event.key === 'ArrowUp') {
          consume(event)
          setSearchIndex((index) => Math.max(0, index - 1))
          return
        }
        if (event.key === 'Enter') {
          consume(event)
          const command = filtered[searchIndex]
          if (command !== undefined) {
            onRequestClose(() => window.petHost.runCommand(command.id))
          }
        }
        return
      }
      if (event.key === 'Escape') {
        consume(event)
        onRequestClose()
        return
      }
      if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
        consume(event)
        setActiveIndex((index) => (index === null ? 0 : (index + 1) % plan.items.length))
        return
      }
      if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
        consume(event)
        setActiveIndex((index) =>
          index === null
            ? plan.items.length - 1
            : (index - 1 + plan.items.length) % plan.items.length,
        )
        return
      }
      if (event.key === 'Enter' && activeIndex !== null) {
        consume(event)
        const item = plan.items[activeIndex]
        if (item !== undefined) activate(item)
        return
      }
      if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        consume(event)
        setSearchOpen(true)
        setQuery(event.key)
        setActiveIndex(null)
      }
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [searchOpen, query, filtered, searchIndex, activeIndex, plan.items, closing, onRequestClose])

  const activeItem =
    activeIndex !== null && activeIndex >= 0 && activeIndex < plan.items.length
      ? plan.items[activeIndex]
      : null

  return (
    <div
      className={closing ? 'pet-wheel pet-wheel--closing' : 'pet-wheel'}
      role="menu"
      aria-label="宠物菜单"
      style={{
        left: `${overlay.offset.x}px`,
        top: `${overlay.offset.y}px`,
        width: `${overlay.size.width}px`,
        height: `${overlay.size.height}px`,
      }}
      onMouseDown={(event) => {
        if (event.button !== 0) return
        if (event.target === event.currentTarget) {
          event.stopPropagation()
          onRequestClose()
        }
      }}
      onMouseMove={(event) => {
        const rect = event.currentTarget.getBoundingClientRect()
        const hit = hitTestWheel(
          { x: event.clientX - rect.left, y: event.clientY - rect.top },
          center,
          plan.items.length,
        )
        if (hit !== null) setActiveIndex(hit)
      }}
      onMouseLeave={() => setActiveIndex(null)}
      onContextMenu={(event) => {
        event.preventDefault()
        event.stopPropagation()
      }}
    >
      <div
        className="pet-wheel__stage"
        style={{ left: `${center.x}px`, top: `${center.y}px` }}
      >
        {plan.items.map((item, index) => {
          const position = positions[index]
          return (
            <RadialMenuItem
              key={item.key}
              label={item.label}
              icon={item.icon}
              x={position.x - center.x}
              y={position.y - center.y}
              index={index}
              tone={item.action === 'quit' ? 'danger' : 'default'}
              active={activeIndex === index}
              data-item-kind={item.kind}
              onMouseEnter={() => setActiveIndex(index)}
              onFocus={() => setActiveIndex(index)}
              onClick={() => activate(item)}
            />
          )
        })}
      </div>
      <div className="pet-wheel__hint" aria-live="polite">
        {activeItem !== null ? activeItem.label : '方向键选择 · 输入文字搜索 · Esc 关闭'}
      </div>
      {searchOpen && (
        <div
          className="pet-wheel__search"
          role="dialog"
          aria-label="搜索命令"
          onMouseDown={(event) => event.stopPropagation()}
        >
          <div className="pet-wheel__search-head">
            <span className="pet-wheel__search-icon" aria-hidden="true">
              ⌕
            </span>
            <input
              ref={inputRef}
              className="pet-wheel__search-input"
              type="text"
              value={query}
              placeholder="搜索命令 / 分组 / 插件"
              aria-label="搜索命令"
              autoFocus
              onChange={(event) => setQuery(event.target.value)}
            />
            <button
              type="button"
              className="pet-wheel__search-close"
              aria-label="返回轮盘"
              title="返回轮盘（Esc）"
              onClick={() => {
                if (query !== '') setQuery('')
                else setSearchOpen(false)
              }}
            >
              ×
            </button>
          </div>
          <ul className="pet-wheel__results" role="listbox" aria-label="命令列表">
            {filtered.length === 0 ? (
              <li className="pet-wheel__empty">没有匹配的命令</li>
            ) : (
              filtered.map((cmd, index) => (
                <li key={cmd.id} role="option" aria-selected={index === searchIndex}>
                  <button
                    type="button"
                    className={
                      index === searchIndex
                        ? 'pet-wheel__result pet-wheel__result--active'
                        : 'pet-wheel__result'
                    }
                    onMouseEnter={() => setSearchIndex(index)}
                    onClick={() => onRequestClose(() => window.petHost.runCommand(cmd.id))}
                  >
                    <span className="pet-wheel__result-glyph" aria-hidden="true">
                      {iconGlyph(cmd.icon)}
                    </span>
                    <span className="pet-wheel__result-label">{cmd.label}</span>
                    {cmd.group !== undefined && cmd.group !== '' && (
                      <span className="pet-wheel__result-group">{cmd.group}</span>
                    )}
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  )
}
