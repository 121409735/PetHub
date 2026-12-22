import { useEffect, useState, type CSSProperties } from 'react'
import { Button, Panel } from '@pet/ui'
import { definePlugin, type AvatarInfo, type PanelProps } from '@pet/plugin-sdk'

const SOURCE_LABEL: Record<AvatarInfo['source'], string> = {
  builtin: '内置',
  user: '用户',
}

function badge(background: string, color: string): CSSProperties {
  return {
    fontSize: 10,
    padding: '1px 5px',
    borderRadius: 4,
    background,
    color,
    flexShrink: 0,
  }
}

function cleanError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err)
  return raw.replace(/^Error invoking remote method '[^']+':\s*/, '').replace(/^Error:\s*/, '')
}

function AvatarSwitcherPanel({ toast, avatar: host }: PanelProps) {
  const [list, setList] = useState<AvatarInfo[]>([])
  const [active, setActive] = useState<AvatarInfo | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const refresh = (): void => {
    void Promise.all([host.list(), host.active()])
      .then(([items, current]) => {
        setList(items)
        setActive(current)
      })
      .catch((err: unknown) => toast(cleanError(err)))
  }

  useEffect(() => {
    refresh()
    return host.onChanged(() => refresh())
  }, [])

  const apply = (item: AvatarInfo): void => {
    setBusy(item.id)
    host
      .activate(item.id)
      .then(() => {
        toast(`已切换到 ${item.name}`)
        refresh()
      })
      .catch((err: unknown) => toast(cleanError(err)))
      .finally(() => setBusy(null))
  }

  const reveal = (): void => {
    host.revealFolder().catch((err: unknown) => toast(cleanError(err)))
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <Panel title="形象列表">
        {list.length === 0 ? (
          <div style={{ color: 'var(--pet-ink-soft)' }}>还没有发现形象</div>
        ) : (
          <div style={{ maxHeight: 240, overflow: 'auto' }}>
            {list.map((item) => {
              const isActive = item.id === active?.id
              return (
                <div
                  key={item.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '6px 0',
                    borderBottom: '1px solid var(--pet-line)',
                    opacity: item.available ? 1 : 0.55,
                  }}
                >
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      flex: 'none',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                      borderRadius: 8,
                      background: 'var(--pet-accent-soft)',
                    }}
                  >
                    {item.thumbnail !== undefined ? (
                      <img
                        src={item.thumbnail}
                        alt={item.name}
                        style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                      />
                    ) : (
                      <span style={{ fontSize: 10, color: 'var(--pet-ink-soft)' }}>
                        {item.renderer === '' ? '?' : item.renderer}
                      </span>
                    )}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontWeight: 600 }}>{item.name}</span>
                      {isActive && (
                        <span style={badge('var(--pet-accent-soft)', 'var(--pet-accent-strong)')}>
                          使用中
                        </span>
                      )}
                      <span style={badge('var(--pet-line)', 'var(--pet-ink-soft)')}>
                        {SOURCE_LABEL[item.source]}
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: 11,
                        color: 'var(--pet-ink-soft)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {item.id} · {item.renderer === '' ? '未声明渲染' : item.renderer} ·{' '}
                      {item.sizeHint.width}×{item.sizeHint.height}
                    </div>
                    {item.error !== undefined && (
                      <div
                        style={{
                          fontSize: 11,
                          color: 'var(--pet-danger)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                        title={item.error.message}
                      >
                        {item.error.message}
                      </div>
                    )}
                  </div>
                  <Button
                    size="sm"
                    variant={item.available ? 'primary' : 'ghost'}
                    disabled={!item.available || isActive || busy === item.id}
                    title={item.available ? undefined : (item.error?.message ?? '缺少渲染插件')}
                    onClick={() => apply(item)}
                  >
                    {isActive ? '使用中' : '应用'}
                  </Button>
                </div>
              )
            })}
          </div>
        )}
      </Panel>
      <div style={{ display: 'flex', gap: 8 }}>
        <Button variant="soft" size="sm" onClick={refresh}>
          刷新
        </Button>
        <Button variant="ghost" size="sm" onClick={reveal}>
          打开形象目录
        </Button>
      </div>
      <div style={{ fontSize: 11, color: 'var(--pet-ink-soft)' }}>
        把形象包文件夹放进 avatars 目录后会自动出现在列表里。
      </div>
    </div>
  )
}

export default definePlugin({
  setup(pet) {
    pet.command('切换形象', {
      icon: 'avatar',
      run: () => {
        pet.ui.panel({ title: '形象切换器', props: {} })
      },
    })
  },
  panels: {
    main: AvatarSwitcherPanel,
  },
})