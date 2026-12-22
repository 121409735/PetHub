import { useEffect, useState } from 'react'
import { Button, CustomArea, Panel, PixelText } from '@pet/ui'
import {
  definePlugin,
  type PanelProps,
  type PluginErrorInfo,
  type PluginInfo,
} from '@pet/plugin-sdk'

const STATUS_LABEL: Record<PluginInfo['status'], string> = {
  loaded: '已启用',
  disabled: '已禁用',
  error: '加载失败',
}

const STATUS_COLOR: Record<PluginInfo['status'], string> = {
  loaded: 'var(--pet-accent-strong)',
  disabled: 'var(--pet-ink-soft)',
  error: 'var(--pet-danger)',
}

function PluginManagerPanel({ toast, plugins: host }: PanelProps) {
  const [plugins, setPlugins] = useState<PluginInfo[]>([])
  const [errors, setErrors] = useState<PluginErrorInfo[]>([])
  const [logs, setLogs] = useState<string[]>([])
  const [showLogs, setShowLogs] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)

  const refresh = (): void => {
    void Promise.all([host.list(), host.errors()]).then(([list, errorList]) => {
      setPlugins(list)
      setErrors(errorList)
    })
    void host.logs().then(setLogs)
  }

  useEffect(() => {
    refresh()
  }, [])

  const toggle = (plugin: PluginInfo): void => {
    setBusy(plugin.id)
    host
      .setEnabled(plugin.id, !plugin.enabled)
      .then(() => {
        toast(`已${plugin.enabled ? '禁用' : '启用'} ${plugin.name}`)
        refresh()
      })
      .catch((err: unknown) => {
        toast(err instanceof Error ? err.message : String(err))
      })
      .finally(() => setBusy(null))
  }

  const reveal = (plugin: PluginInfo): void => {
    host.reveal(plugin.id).catch((err: unknown) => {
      toast(err instanceof Error ? err.message : String(err))
    })
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <Panel title="插件列表">
        {plugins.length === 0 ? (
          <div style={{ color: 'var(--pet-ink-soft)' }}>还没有发现插件</div>
        ) : (
          plugins.map((plugin) => (
            <div
              key={plugin.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '6px 0',
                borderBottom: '1px solid var(--pet-line)',
              }}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontWeight: 600 }}>{plugin.name}</span>
                  {plugin.builtin && (
                    <span
                      style={{
                        fontSize: 10,
                        padding: '1px 5px',
                        borderRadius: 4,
                        background: 'var(--pet-accent-soft)',
                        color: 'var(--pet-accent-strong)',
                      }}
                    >
                      内置
                    </span>
                  )}
                </div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    flexWrap: 'nowrap',
                    gap: 6,
                    fontSize: 11,
                    color: 'var(--pet-ink-soft)',
                  }}
                >
                  <span
                    style={{
                      minWidth: 0,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {plugin.id}
                  </span>
                  <PixelText text={plugin.version} unit={1.5} />
                  {plugin.permissions.length > 0 && (
                    <span
                      style={{
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        color: 'var(--pet-accent-strong)',
                      }}
                      title={`permissions: ${plugin.permissions.join(', ')}`}
                    >
                      {plugin.permissions.join(' ')}
                    </span>
                  )}
                  <span
                    style={{
                      color: STATUS_COLOR[plugin.status],
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                    }}
                  >
                    {STATUS_LABEL[plugin.status]}
                  </span>
                </div>
              </div>
              <Button size="sm" variant="ghost" onClick={() => reveal(plugin)}>
                目录
              </Button>
              <Button
                size="sm"
                variant={plugin.enabled ? 'ghost' : 'soft'}
                disabled={plugin.protected || busy === plugin.id}
                title={plugin.protected ? '此插件不可禁用' : undefined}
                onClick={() => toggle(plugin)}
              >
                {plugin.enabled ? '禁用' : '启用'}
              </Button>
            </div>
          ))
        )}
      </Panel>
      <Panel title="错误">
        {errors.length === 0 ? (
          <div style={{ color: 'var(--pet-ink-soft)' }}>暂无错误，一切正常</div>
        ) : (
          errors.slice(0, 10).map((error, index) => (
            <div key={`${error.pluginId}-${index}`} style={{ fontSize: 12 }}>
              <span style={{ color: 'var(--pet-danger)', fontWeight: 600 }}>{error.pluginId}</span>
              <span style={{ color: 'var(--pet-ink-soft)' }}>（{error.stage}）</span>
              <div>{error.message}</div>
              {error.stack !== undefined && (
                <details style={{ fontSize: 11, color: 'var(--pet-ink-soft)' }}>
                  <summary style={{ cursor: 'pointer' }}>堆栈</summary>
                  <pre
                    style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}
                  >
                    {error.stack}
                  </pre>
                </details>
              )}
            </div>
          ))
        )}
      </Panel>
      <div style={{ display: 'flex', gap: 8 }}>
        <Button variant="soft" size="sm" onClick={refresh}>
          刷新
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setShowLogs((value) => !value)}>
          {showLogs ? '收起日志' : '查看日志'}
        </Button>
      </div>
      {showLogs && (
        <CustomArea label="宿主日志">
          <pre
            style={{
              margin: 0,
              maxHeight: 140,
              overflow: 'auto',
              font: '11px/1.5 var(--pet-font-mono)',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-all',
            }}
          >
            {logs.length === 0 ? '（暂无日志）' : logs.join('\n')}
          </pre>
        </CustomArea>
      )}
    </div>
  )
}

export default definePlugin({
  setup(pet) {
    pet.command('插件管理器', {
      icon: 'plug',
      run: () => {
        pet.ui.panel({ title: '插件管理器', props: {} })
      },
    })
  },
  panels: {
    main: PluginManagerPanel,
  },
})
