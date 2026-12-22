import { useEffect, useRef, useState } from 'react'
import atlasJson from './assets/pet/pet-atlas.json'
import sheetUrl from './assets/pet/pet-sheet.png'
import { frameRect, parseAtlas, type PetAtlas } from './pet/atlas'
import {
  DEFAULT_CLICK_TIMINGS,
  createClickState,
  handleClick,
  resolvePendingDouble,
  type ClickState,
} from './pet/click'
import { canvasBackingSize, clientToBackingPixel } from './pet/dpi'
import { isDragStart } from './pet/drag'
import { isHitAtPixel, type PixelBuffer } from './pet/hit'
import {
  animationFor,
  createMachineState,
  transition,
  type PetMachineEvent,
  type PetMachineState,
} from './pet/machine'
import { DROP_REBOUND_MS, sampleMotion, type MotionPose } from './pet/motion'
import { isNightTime } from './pet/night'
import { advancePlayback, startPlayback } from './pet/playback'
import { nextSmallActionDelay, pickSmallAction, type SmallActionKind } from './pet/smallAction'
import { PET_SIZE, type MenuCommand, type PetLayout, type Point } from '../../shared/ipc'

const atlas: PetAtlas = parseAtlas(atlasJson)
const CROSSFADE_MS = 120
const BUBBLE_DURATION_MS = 1800
const WORK_TO_LIE_MS = 900
const PETTED_LINE = '嘿嘿，摸摸头～'
const ANNOYED_LINE = '别戳啦！'
const INITIAL_LAYOUT: PetLayout = { petOffset: { x: 0, y: 0 }, overlay: null }

export function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [layout, setLayout] = useState<PetLayout>(INITIAL_LAYOUT)
  const [bubbleText, setBubbleText] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [commands, setCommands] = useState<MenuCommand[]>([])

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
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const host = window.petHost
    let layout: PetLayout = INITIAL_LAYOUT
    let overlay = layout.overlay

    const unsubscribe = host.onLayout((next) => {
      layout = next
      overlay = next.overlay
      setLayout(next)
    })

    const sheet = new Image()
    sheet.src = sheetUrl

    let raf = 0
    let lastTs: number | null = null
    let machine: PetMachineState = createMachineState(isNightTime(new Date()))
    let playback = startPlayback(animationFor(machine))
    let nextSmallActionAt = performance.now() + nextSmallActionDelay(Math.random)

    let hitPixels: PixelBuffer | null = null
    let hitBacking = 0
    let lastDrawKey = ''
    let currentSlot = atlas.animations[animationFor(machine)].frames[0]
    let fadeFromSlot: number | null = null
    let fadeStartedAt = 0
    let action: { kind: SmallActionKind; startedAt: number } | null = null
    let dropStartedAt: number | null = null
    let interactive = false
    let pressing = false
    let isDragging = false
    let downPoint: Point | null = null
    let clickState: ClickState = createClickState()
    let doubleTimer: number | null = null
    let bubbleTimer: number | null = null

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

    const dispatch = (event: PetMachineEvent): void => {
      const result = transition(machine, event)
      if (!result.accepted) return
      const before = animationFor(machine)
      machine = result.state
      const after = animationFor(machine)
      const restart =
        after !== before ||
        (event.type === 'petted' && after === 'pet') ||
        (event.type === 'annoyedStrike' && after === 'annoyed')
      if (restart) {
        if (after !== before) {
          fadeFromSlot = currentSlot
          fadeStartedAt = performance.now()
        }
        playback = startPlayback(after)
      }
      if (event.type === 'dragEnd') dropStartedAt = performance.now()
    }

    const busy = (): boolean => machine.phase === 'work' || machine.phase === 'lie'

    let lieTimer: number | null = null
    const unsubscribePanel = host.onPanelState(({ open }) => {
      if (lieTimer !== null) {
        window.clearTimeout(lieTimer)
        lieTimer = null
      }
      if (open) {
        dispatch({ type: 'panelOpen' })
        lieTimer = window.setTimeout(() => {
          lieTimer = null
          dispatch({ type: 'lieDown' })
        }, WORK_TO_LIE_MS)
      } else {
        dispatch({ type: 'panelClose' })
      }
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
      if (hitPixels === null) return false
      const point = clientToBackingPixel(
        clientX - layout.petOffset.x,
        clientY - layout.petOffset.y,
        PET_SIZE,
        hitBacking,
      )
      return point !== null && isHitAtPixel(hitPixels, point.x, point.y)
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
        if (!(target instanceof Element) || target.closest('.pet-menu') === null) {
          host.closeMenu()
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
      if (event.key === 'Escape' && menuOpen()) host.closeMenu()
    }

    document.addEventListener('mousemove', onMouseMove)
    document.addEventListener('mousedown', onMouseDown)
    document.addEventListener('mouseup', onMouseUp)
    document.addEventListener('mouseleave', onMouseLeave)
    document.addEventListener('contextmenu', onContextMenu)
    document.addEventListener('keydown', onKeyDown)

    const drawSprite = (
      target: CanvasRenderingContext2D,
      image: HTMLImageElement,
      slot: number,
      alpha: number,
      pose: MotionPose,
    ): void => {
      const rect = frameRect(atlas, slot)
      const ax = (atlas.meta.anchor.x / atlas.meta.frameWidth) * PET_SIZE
      const ay = (atlas.meta.anchor.y / atlas.meta.frameHeight) * PET_SIZE
      target.save()
      target.globalAlpha = alpha
      target.translate(ax + pose.tx, ay + pose.ty)
      target.rotate((pose.rot * Math.PI) / 180)
      target.scale(pose.sx, pose.sy)
      target.drawImage(image, rect.sx, rect.sy, rect.sw, rect.sh, -ax, -ay, PET_SIZE, PET_SIZE)
      target.restore()
    }

    const frame = (ts: number): void => {
      const dt = lastTs === null ? 0 : Math.min(100, ts - lastTs)
      lastTs = ts

      const night = isNightTime(new Date())
      if (night !== machine.night) dispatch({ type: 'nightChange', night })
      if (machine.phase === 'idle' && ts >= nextSmallActionAt) {
        action = { kind: pickSmallAction(Math.random), startedAt: ts }
        dispatch({ type: 'smallActionDue' })
        nextSmallActionAt = ts + nextSmallActionDelay(Math.random)
      }
      if (machine.phase !== 'smallAction') action = null
      if (dropStartedAt !== null && ts - dropStartedAt >= DROP_REBOUND_MS) dropStartedAt = null

      const animName =
        machine.phase === 'smallAction' &&
        action !== null &&
        atlas.animations[action.kind] !== undefined
          ? action.kind
          : animationFor(machine)
      const step = advancePlayback(
        playback,
        atlas.animations[animName] ?? atlas.animations.idle,
        dt,
      )
      playback = step.playback

      let fadeT = 1
      if (fadeFromSlot !== null) {
        fadeT = Math.min(1, (ts - fadeStartedAt) / CROSSFADE_MS)
        if (fadeT >= 1) fadeFromSlot = null
      }
      const pose = sampleMotion({ animation: animName, nowMs: ts, action, dropStartedAt })

      if (sheet.complete && sheet.naturalWidth > 0) {
        const backing = canvasBackingSize(PET_SIZE, window.devicePixelRatio)
        const q = (value: number): number => Math.round(value * 50) / 50
        const drawKey = [
          step.frameSlot,
          backing,
          fadeFromSlot ?? -1,
          Math.round(fadeT * 20),
          q(pose.tx),
          q(pose.ty),
          q(pose.sx * 100) / 100,
          q(pose.sy * 100) / 100,
          q(pose.rot),
        ].join(':')
        if (drawKey !== lastDrawKey) {
          lastDrawKey = drawKey
          currentSlot = step.frameSlot
          if (canvas.width !== backing || canvas.height !== backing) {
            canvas.width = backing
            canvas.height = backing
          }
          const scale = backing / PET_SIZE
          ctx.setTransform(scale, 0, 0, scale, 0, 0)
          ctx.clearRect(0, 0, PET_SIZE, PET_SIZE)
          if (fadeFromSlot !== null) drawSprite(ctx, sheet, fadeFromSlot, 1 - fadeT, pose)
          drawSprite(ctx, sheet, step.frameSlot, fadeFromSlot !== null ? fadeT : 1, pose)
          hitBacking = backing
          hitPixels = ctx.getImageData(0, 0, backing, backing)
        }
      }

      if (step.justFinished) dispatch({ type: 'animationDone' })
      raf = requestAnimationFrame(frame)
    }

    raf = requestAnimationFrame(frame)

    return () => {
      cancelAnimationFrame(raf)
      unsubscribe()
      unsubscribePanel()
      unsubscribeSay()
      if (lieTimer !== null) window.clearTimeout(lieTimer)
      if (doubleTimer !== null) window.clearTimeout(doubleTimer)
      if (bubbleTimer !== null) window.clearTimeout(bubbleTimer)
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

  return (
    <div className="pet-root">
      <canvas
        ref={canvasRef}
        className={dragging ? 'pet-canvas pet-canvas--dragging' : 'pet-canvas'}
        style={{
          left: `${layout.petOffset.x}px`,
          top: `${layout.petOffset.y}px`,
          width: `${PET_SIZE}px`,
          height: `${PET_SIZE}px`,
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
      {menu !== null && (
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
            commands.map((cmd) => (
              <button
                key={cmd.id}
                type="button"
                className="pet-menu__item"
                role="menuitem"
                onClick={() => window.petHost.runCommand(cmd.id)}
              >
                <span className="pet-menu__icon" aria-hidden="true" data-icon={cmd.icon} />
                <span className="pet-menu__label">{cmd.label}</span>
              </button>
            ))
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
