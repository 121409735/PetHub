import { useEffect, useState } from 'react'
import { Button, Panel, Progress } from '@pet/ui'
import { definePlugin, type PanelProps, type PetApi } from '@pet/plugin-sdk'
import {
  createPomodoro,
  formatCountdown,
  pausePomodoro,
  progressPercent,
  remainingAt,
  resetPomodoro,
  sanitizePomodoroState,
  settlePomodoro,
  startPomodoro,
  type PomodoroState,
} from './lib'

const STORAGE_KEY = 'timer'
const FOCUS_EMOTE = 'stretch' as const
const CELEBRATE_EMOTE = 'pet' as const
const CELEBRATE_MS = 4000
const POLL_MS = 400
const TICK_MS = 250

const STATUS_LABEL = {
  idle: '准备专注 25 分钟',
  running: '专注中…',
  paused: '已暂停',
} as const

const COUNTDOWN_STYLE = {
  fontFamily: 'monospace',
  fontSize: 40,
  letterSpacing: 2,
  textAlign: 'center',
  padding: '10px 0 4px',
} as const

function PomodoroPanel({ storage, send }: PanelProps) {
  const [state, setState] = useState<PomodoroState>(() => createPomodoro())
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    let alive = true
    const refresh = (): void => {
      void storage.get(STORAGE_KEY).then((raw) => {
        if (!alive) return
        setState(raw === undefined ? createPomodoro() : sanitizePomodoroState(raw, Date.now()))
      })
    }
    refresh()
    const poll = window.setInterval(refresh, POLL_MS)
    const tick = window.setInterval(() => setNow(Date.now()), TICK_MS)
    return () => {
      alive = false
      window.clearInterval(poll)
      window.clearInterval(tick)
    }
  }, [storage])

  const remaining = remainingAt(state, now)
  const percent = progressPercent(state, now)
  const primaryLabel =
    state.status === 'running' ? '暂停' : state.status === 'paused' ? '继续' : '开始'

  return (
    <Panel title="番茄钟">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ color: 'var(--pet-ink-soft)', fontSize: 12, textAlign: 'center' }}>
          {STATUS_LABEL[state.status]}
        </div>
        <div style={COUNTDOWN_STYLE} data-testid="pomodoro-countdown">
          {formatCountdown(remaining)}
        </div>
        <Progress value={percent} max={100} label="进度" />
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
          <Button
            onClick={() => send(state.status === 'running' ? 'pause' : 'start')}
            style={{ minWidth: 88 }}
          >
            {primaryLabel}
          </Button>
          <Button variant="soft" onClick={() => send('reset')}>
            重置
          </Button>
        </div>
        <div style={{ color: 'var(--pet-ink-soft)', fontSize: 11, textAlign: 'center' }}>
          关掉面板计时也会继续，到时会弹出系统通知。
        </div>
      </div>
    </Panel>
  )
}

let cleanup: (() => void) | null = null

export default definePlugin({
  setup(pet: PetApi) {
    let state: PomodoroState = createPomodoro()
    let timer: ReturnType<typeof setTimeout> | null = null
    let celebrateTimer: ReturnType<typeof setTimeout> | null = null
    let celebrating = false
    let disposed = false

    const persist = (): void => {
      void pet.storage.set(STORAGE_KEY, state).catch((err: unknown) => {
        console.error(
          `[pomodoro] 保存状态失败：${err instanceof Error ? err.message : String(err)}`,
        )
      })
    }

    const clearTimer = (): void => {
      if (timer !== null) {
        clearTimeout(timer)
        timer = null
      }
    }

    const clearCelebrate = (): void => {
      if (celebrateTimer !== null) {
        clearTimeout(celebrateTimer)
        celebrateTimer = null
      }
      celebrating = false
    }

    const syncEmote = (): void => {
      if (disposed) return
      if (state.status === 'running') pet.emote(FOCUS_EMOTE)
      else if (celebrating) pet.emote(CELEBRATE_EMOTE)
      else pet.emote(null)
    }

    const schedule = (): void => {
      clearTimer()
      if (disposed || state.status !== 'running') return
      const delay = Math.max(0, remainingAt(state, Date.now()))
      timer = setTimeout(finish, delay)
    }

    const finish = (): void => {
      timer = null
      if (disposed) return
      const settled = settlePomodoro(state, Date.now())
      state = settled.state
      if (!settled.finished) {
        schedule()
        return
      }
      persist()
      pet.notify('番茄钟完成', '25 分钟专注结束，起来活动一下吧')
      pet.say('番茄完成啦！')
      pet.ui.toast('番茄钟完成')
      clearCelebrate()
      celebrating = true
      pet.emote(CELEBRATE_EMOTE)
      celebrateTimer = setTimeout(() => {
        celebrateTimer = null
        celebrating = false
        if (!disposed) pet.emote(null)
      }, CELEBRATE_MS)
    }

    const handleStart = (): void => {
      if (disposed) return
      if (celebrating) {
        clearCelebrate()
        pet.emote(null)
      }
      state = startPomodoro(state, Date.now())
      persist()
      schedule()
      syncEmote()
    }

    const handlePause = (): void => {
      if (disposed) return
      clearCelebrate()
      state = pausePomodoro(state, Date.now())
      persist()
      schedule()
      syncEmote()
    }

    const handleReset = (): void => {
      if (disposed) return
      clearCelebrate()
      state = resetPomodoro(state)
      persist()
      schedule()
      syncEmote()
    }

    pet.on('panelOpen', () => {
      if (state.status === 'running') syncEmote()
    })

    pet.onPanelMessage((action) => {
      if (action === 'start') handleStart()
      else if (action === 'pause') handlePause()
      else if (action === 'reset') handleReset()
    })

    pet.command('番茄钟', {
      icon: 'timer',
      run: () => pet.ui.panel({ id: 'main', title: '番茄钟', width: 380, height: 360 }),
    })

    pet.storage
      .get(STORAGE_KEY)
      .catch(() => undefined)
      .then((raw) => {
        if (disposed) return
        if (raw === undefined) {
          persist()
          return
        }
        const restored = sanitizePomodoroState(raw, Date.now())
        state = restored
        persist()
        if (restored.status === 'running') {
          schedule()
          syncEmote()
        }
      })

    cleanup = () => {
      disposed = true
      clearTimer()
      clearCelebrate()
      pet.emote(null)
    }
  },
  dispose() {
    cleanup?.()
    cleanup = null
  },
  panels: {
    main: PomodoroPanel,
  },
})
