import { useEffect, useMemo, useRef, useState } from 'react'
import { createAvatarRuntime, DEFAULT_AVATAR_SIZE, type AvatarRuntime } from './avatar/runtime'
import type { AvatarAction } from './avatar/types'
import {
  DEFAULT_CLICK_TIMINGS,
  createClickState,
  handleClick,
  resolvePendingDouble,
  type ClickState,
} from './pet/click'
import { isDragStart } from './pet/drag'
import {
  animationFor,
  createMachineState,
  transition,
  type PetMachineEvent,
  type PetMachineState,
} from './pet/machine'
import { isNightTime } from './pet/night'
import { nextSmallActionDelay, pickSmallAction, type SmallActionKind } from './pet/smallAction'
import { WheelMenu } from './pet/WheelMenu'
import type { MenuCommand, MenuStyle, PetLayout, Point, Size } from '../../shared/ipc'

const BUBBLE_DURATION_MS = 1800
const WORK_TO_LIE_MS = 900
const PETTED_LINE = '嘿嘿，摸摸头～'
const ANNOYED_LINE = '别戳啦！'
const WHEEL_CLOSE_MS = 150
const INITIAL_LAYOUT: PetLayout = { petOffset: { x: 0, y: 0 }, overlay: null }

export function App() {
  const stageRef = useRef<HTMLDivElement>(null)
  const [layout, setLayout] = useState<PetLayout>(INITIAL_LAYOUT)
  const [avatarSize, setAvatarSize] = useState<Size>(DEFAULT_AVATAR_SIZE)
  const [bubbleText, setBubbleText] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [commands, setCommands] = useState<MenuCommand[]>([])
  const [menuStyle, setMenuStyleState] = useState<MenuStyle>('wheel')
  const [menuClosing, setMenuClosing] = useState(false)
  const menuStyleRef = useRef<MenuStyle>('wheel')
  const menuClosingRef = useRef(false)
  const closeTimerRef = useRef<number | null>(null)

  const requestCloseMenu = (after?: () => void): void => {
    const finish = (): void => {
      window.petHost.closeMenu()
      if (after !== undefined) after()
    }
    if (menuStyleRef.current !== 'wheel') {
      finish()
      return
    }
    if (menuClosingRef.current) return
    menuClosingRef.current = true
    setMenuClosing(true)
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null
      menuClosingRef.current = false
      setMenuClosing(false)
      finish()
    }, WHEEL_CLOSE_MS)
  }

  useEffect(() => {
    const host = window.petHost
    let cancelled = false
    void host.getCommands().then((list) => {
      if (!cancelled) setCommands(list)
    })
    const unsubscribe = host.onCommands((list) => setCommands(list))
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    const host = window.petHost
    let cancelled = false
    void host.getMenuStyle().then((style) => {
      if (cancelled) return
      menuStyleRef.current = style
      setMenuStyleState(style)
    })
    const unsubscribe = host.onMenuStyle((style) => {
      menuStyleRef.current = style
      setMenuStyleState(style)
    })
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (layout.overlay?.kind === 'menu') return
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
    menuClosingRef.current = false
    setMenuClosing(false)
  }, [layout.overlay])

  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return

    const host = window.petHost
    let layout: PetLayout = INITIAL_LAYOUT
    let overlay = layout.overlay

    const unsubscribe = host.onLayout((next) => {
      layout = next
      overlay = next.overlay
      setLayout(next)
    })

    let raf = 0
    let lastTs: number | null = null
    let machine: PetMachineState = createMachineState(isNightTime(new Date()))
    let nextSmallActionAt = performance.now() + nextSmallActionDelay(Math.random)
    let activeKind: SmallActionKind | null = null
    let emoteAction: AvatarAction | null = null

    let runtime: AvatarRuntime | null = null
    let unmounted = false
    let interactive = false
    let pressing = false
    let isDragging = false
    let downPoint: Point | null = null
    let clickState: ClickState = createClickState()
    let doubleTimer: number | null = null
    let bubbleTimer: number | null = null

    const baseAction = (): AvatarAction => {
      if (machine.phase === 'smallAction') return activeKind ?? 'idle'
      const phaseAction = animationFor(machine)
      return phaseAction === 'smallAction' ? 'idle' : phaseAction
    }

    const actionFor = (): AvatarAction => emoteAction ?? baseAction()

    const syncInteractive = (next: boolean): void => {
      if (next === interactive) return
      interactive = next
      host.setInteractive(next)
    }

    const showBubble = (text: string): void => {
      setBubbleText(text)
      if (overlay === null) host.openBubble()
      if (bubbleTimer !== null) window.clearTimeout(bubbleTimer)
      bubbleTimer = window.setTimeout(() => {
        bubbleTimer = null
        setBubbleText(null)
        if (overlay !== null && overlay.kind === 'bubble') host.closeBubble()
      }, BUBBLE_DURATION_MS)
    }

    const unsubscribeSay = host.onSay((text) => showBubble(text))

    const unsubscribeEmote = host.onEmote((action) => {
      if (emoteAction === action) return
      emoteAction = action
      runtime?.setAction(actionFor())
    })

    const dispatch = (event: PetMachineEvent): boolean => {
      const result = transition(machine, event)
      if (!result.accepted) return false
      const before = animationFor(machine)
      machine = result.state
      const after = animationFor(machine)
      const restart =
        after !== before ||
        (event.type === 'petted' && after === 'pet') ||
        (event.type === 'annoyedStrike' && after === 'annoyed')
      if (restart && emoteAction === null) {
        const next: AvatarAction = after === 'smallAction' ? (activeKind ?? 'idle') : after
        runtime?.setAction(next, {
          dropBounce: event.type === 'dragEnd' || event.type === 'panelClose',
        })
      }
      return true
    }

    runtime = createAvatarRuntime({
      container: stage,
      host,
      getAction: actionFor,
      onStateChange: (state) => {
        setAvatarSize(state.active?.sizeHint ?? DEFAULT_AVATAR_SIZE)
      },
      onError: (message) => console.error('[avatar]', message),
    })
    void host.getEmote().then((action) => {
      if (unmounted || action === null || emoteAction === action) return
      emoteAction = action
      runtime?.setAction(actionFor())
    })
    const unsubscribeAvatar = host.onAvatarApply((state) => runtime?.apply(state))
    void host.getAvatarState().then((state) => {
      if (!unmounted) runtime?.apply(state)
    })

    const busy = (): boolean =>
      machine.phase === 'walking' || machine.phase === 'work' || machine.phase === 'lie'

    let lieTimer: number | null = null
    const scheduleLieDown = (): void => {
      if (lieTimer !== null) window.clearTimeout(lieTimer)
      lieTimer = window.setTimeout(() => {
        lieTimer = null
        dispatch({ type: 'lieDown' })
      }, WORK_TO_LIE_MS)
    }
    const unsubscribePanel = host.onPanelState(({ open }) => {
      if (lieTimer !== null) {
        window.clearTimeout(lieTimer)
        lieTimer = null
      }
      if (open) {
        dispatch({ type: 'panelOpen' })
      } else {
        dispatch({ type: 'panelClose' })
      }
    })
    const unsubscribeDocked = host.onPanelDocked(() => {
      if (dispatch({ type: 'panelDocked' })) scheduleLieDown()
    })

    const triggerClick = (): void => {
      if (doubleTimer !== null) {
        window.clearTimeout(doubleTimer)
        doubleTimer = null
      }
      const result = handleClick(clickState, performance.now())
      clickState = result.state
      if (result.event === 'single') {
        dispatch({ type: 'petted' })
        showBubble(PETTED_LINE)
      } else if (result.event === 'annoyed') {
        dispatch({ type: 'annoyedStrike' })
        showBubble(ANNOYED_LINE)
      } else if (result.event === 'pendingDouble') {
        doubleTimer = window.setTimeout(() => {
          doubleTimer = null
          const resolved = resolvePendingDouble(clickState, performance.now())
          clickState = resolved.state
          if (resolved.double) host.hideToTray()
        }, DEFAULT_CLICK_TIMINGS.doubleThresholdMs + 30)
      }
    }

    const hitTest = (clientX: number, clientY: number): boolean => {
      if (runtime === null) return false
      return runtime.hitTest(clientX - layout.petOffset.x, clientY - layout.petOffset.y)
    }

    const menuOpen = (): boolean => overlay !== null && overlay.kind === 'menu'

    const onMouseMove = (event: MouseEvent): void => {
      if (menuOpen()) return
      if (busy() && !pressing && !isDragging) {
        syncInteractive(hitTest(event.clientX, event.clientY))
        return
      }
      if (pressing && !isDragging && downPoint !== null) {
        if (isDragStart(downPoint, { x: event.screenX, y: event.screenY })) {
          isDragging = true
          downPoint = null
          setDragging(true)
          host.dragStart()
          dispatch({ type: 'dragStart' })
        }
        return
      }
      if (pressing || isDragging) return
      syncInteractive(hitTest(event.clientX, event.clientY))
    }

    const onMouseDown = (event: MouseEvent): void => {
      if (menuOpen()) {
        const target = event.target
        if (!(target instanceof Element) || target.closest('.pet-menu, .pet-wheel') === null) {
          requestCloseMenu()
        }
        return
      }
      if (event.button !== 0) return
      if (busy()) return
      if (!hitTest(event.clientX, event.clientY)) return
      pressing = true
      downPoint = { x: event.screenX, y: event.screenY }
      syncInteractive(true)
    }

    const onMouseUp = (event: MouseEvent): void => {
      if (event.button !== 0 || !pressing) return
      pressing = false
      downPoint = null
      if (isDragging) {
        isDragging = false
        setDragging(false)
        host.dragEnd()
        dispatch({ type: 'dragEnd' })
      } else {
        triggerClick()
      }
      syncInteractive(hitTest(event.clientX, event.clientY))
    }

    const onMouseLeave = (): void => {
      if (isDragging) return
      pressing = false
      downPoint = null
      syncInteractive(false)
    }

    const onContextMenu = (event: MouseEvent): void => {
      event.preventDefault()
      if (menuOpen()) return
      if (machine.phase === 'walking') return
      if (!hitTest(event.clientX, event.clientY)) return
      if (overlay !== null && overlay.kind === 'bubble') {
        if (bubbleTimer !== null) {
          window.clearTimeout(bubbleTimer)
          bubbleTimer = null
        }
        setBubbleText(null)
        host.closeBubble()
      }
      host.openMenu()
    }

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && menuOpen()) requestCloseMenu()
    }

    document.addEventListener('mousemove', onMouseMove)
    document.addEventListener('mousedown', onMouseDown)
    document.addEventListener('mouseup', onMouseUp)
    document.addEventListener('mouseleave', onMouseLeave)
    document.addEventListener('contextmenu', onContextMenu)
    document.addEventListener('keydown', onKeyDown)

    const frame = (ts: number): void => {
      const dt = lastTs === null ? 0 : Math.min(100, ts - lastTs)
      lastTs = ts

      const night = isNightTime(new Date())
      if (night !== machine.night) dispatch({ type: 'nightChange', night })
      if (machine.phase === 'idle' && ts >= nextSmallActionAt) {
        activeKind = pickSmallAction(Math.random)
        dispatch({ type: 'smallActionDue' })
        nextSmallActionAt = ts + nextSmallActionDelay(Math.random)
      }
      if (machine.phase !== 'smallAction') activeKind = null

      if (runtime !== null) {
        try {
          const result = runtime.tick(dt)
          if (result.finished === true) dispatch({ type: 'animationDone' })
        } catch (err) {
          console.error(`[pet] 动画帧异常：${err instanceof Error ? err.message : String(err)}`)
        }
      }
      raf = requestAnimationFrame(frame)
    }

    raf = requestAnimationFrame(frame)

    return () => {
      unmounted = true
      cancelAnimationFrame(raf)
      unsubscribeAvatar()
      runtime?.dispose()
      runtime = null
      unsubscribe()
      unsubscribePanel()
      unsubscribeDocked()
      unsubscribeSay()
      unsubscribeEmote()
      if (lieTimer !== null) window.clearTimeout(lieTimer)
      if (doubleTimer !== null) window.clearTimeout(doubleTimer)
      if (bubbleTimer !== null) window.clearTimeout(bubbleTimer)
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current)
        closeTimerRef.current = null
      }
      document.removeEventListener('mousemove', onMouseMove)
      document.removeEventListener('mousedown', onMouseDown)
      document.removeEventListener('mouseup', onMouseUp)
      document.removeEventListener('mouseleave', onMouseLeave)
      document.removeEventListener('contextmenu', onContextMenu)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  const bubble =
    layout.overlay !== null && layout.overlay.kind === 'bubble' && bubbleText !== null
      ? layout.overlay
      : null
  const bubbleAbove = bubble !== null && bubble.offset.y + bubble.size.height <= layout.petOffset.y
  const menu = layout.overlay !== null && layout.overlay.kind === 'menu' ? layout.overlay : null

  const commandGroups = useMemo(() => {
    const groups: Array<{ key: string; items: MenuCommand[] }> = []
    for (const cmd of commands) {
      const key = cmd.group ?? ''
      const existing = groups.find((group) => group.key === key)
      if (existing === undefined) groups.push({ key, items: [cmd] })
      else existing.items.push(cmd)
    }
    return groups
  }, [commands])

  return (
    <div className="pet-root">
      <div
        ref={stageRef}
        className={dragging ? 'pet-canvas pet-canvas--dragging' : 'pet-canvas'}
        style={{
          left: `${layout.petOffset.x}px`,
          top: `${layout.petOffset.y}px`,
          width: `${avatarSize.width}px`,
          height: `${avatarSize.height}px`,
        }}
      />
      {bubble !== null && (
        <div
          className={`pet-bubble ${bubbleAbove ? 'pet-bubble--above' : 'pet-bubble--below'}`}
          style={{
            left: `${bubble.offset.x}px`,
            top: `${bubble.offset.y}px`,
            width: `${bubble.size.width}px`,
            height: `${bubble.size.height}px`,
          }}
        >
          {bubbleText}
        </div>
      )}
      {menu !== null && menuStyle === 'wheel' && (
        <WheelMenu
          overlay={menu}
          commands={commands}
          style={menuStyle}
          closing={menuClosing}
          onRequestClose={requestCloseMenu}
        />
      )}
      {menu !== null && menuStyle === 'vertical' && (
        <div
          className="pet-menu"
          role="menu"
          style={{
            left: `${menu.offset.x}px`,
            top: `${menu.offset.y}px`,
            width: `${menu.size.width}px`,
            height: `${menu.size.height}px`,
          }}
        >
          {commands.length === 0 ? (
            <div
              className="pet-menu__item pet-menu__item--disabled"
              role="menuitem"
              aria-disabled="true"
            >
              <span className="pet-menu__icon" aria-hidden="true" />
              <span className="pet-menu__label">暂无插件命令</span>
            </div>
          ) : (
            commandGroups.map((group, groupIndex) =>
              group.items.map((cmd, itemIndex) => (
                <button
                  key={cmd.id}
                  type="button"
                  className={
                    groupIndex > 0 && itemIndex === 0
                      ? 'pet-menu__item pet-menu__item--group-start'
                      : 'pet-menu__item'
                  }
                  role="menuitem"
                  onClick={() => window.petHost.runCommand(cmd.id)}
                >
                  <span className="pet-menu__icon" aria-hidden="true" data-icon={cmd.icon} />
                  <span className="pet-menu__label">{cmd.label}</span>
                </button>
              )),
            )
          )}
          <div className="pet-menu__divider" role="separator" />
          <button
            type="button"
            className="pet-menu__item"
            role="menuitem"
            onClick={() => window.petHost.menuAction('about')}
          >
            <span className="pet-menu__icon pet-menu__icon--about" aria-hidden="true" />
            <span className="pet-menu__label">关于 PetHub</span>
          </button>
          <button
            type="button"
            className="pet-menu__item"
            role="menuitem"
            onClick={() => window.petHost.menuAction('hide')}
          >
            <span className="pet-menu__icon pet-menu__icon--hide" aria-hidden="true" />
            <span className="pet-menu__label">收进托盘</span>
          </button>
          <button
            type="button"
            className="pet-menu__item"
            role="menuitem"
            onClick={() => window.petHost.setMenuStyle('wheel')}
          >
            <span className="pet-menu__icon pet-menu__icon--layout" aria-hidden="true" />
            <span className="pet-menu__label">切换轮盘菜单</span>
          </button>
          <button
            type="button"
            className="pet-menu__item pet-menu__item--danger"
            role="menuitem"
            onClick={() => window.petHost.menuAction('quit')}
          >
            <span className="pet-menu__icon pet-menu__icon--quit" aria-hidden="true" />
            <span className="pet-menu__label">退出 PetHub</span>
          </button>
        </div>
      )}
    </div>
  )
}
