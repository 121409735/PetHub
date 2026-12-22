import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Badge,
  Button,
  Card,
  CodeBlock,
  Drawer,
  EmptyState,
  IconButton,
  Input,
  PixelText,
  SearchField,
  SegmentedControl,
  Switch,
} from '@pet/ui'
import {
  definePlugin,
  type PanelProps,
  type PluginErrorInfo,
  type PluginInfo,
  type PluginTemplateInfo,
} from '@pet/plugin-sdk'

const ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/
const ICON_PATTERN = /^[a-z0-9-]+$/
const HIGHLIGHT_MS = 1500

type Filter = 'all' | 'enabled' | 'disabled' | 'error'
type AddTab = 'template' | 'folder'
type BadgeTone = 'success' | 'neutral' | 'danger'

const STATUS_META: Record<PluginInfo['status'], { label: string; tone: BadgeTone }> = {
  loaded: { label: '已启用', tone: 'success' },
  disabled: { label: '已禁用', tone: 'neutral' },
  error: { label: '加载失败', tone: 'danger' },
}

const TEMPLATE_TAGS: Record<string, string[]> = {
  basic: ['面板'],
  http: ['面板', 'HTTP'],
}

const TEMPLATE_GLYPH: Record<string, string> = {
  basic: '{ }',
  http: '⇄',
}

const ICON_BOX_STYLE = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  flex: 'none',
  width: 32,
  height: 32,
  boxSizing: 'border-box',
  borderRadius: 8,
  background: 'var(--pet-accent-soft)',
  color: 'var(--pet-accent-strong)',
  fontSize: 13,
  fontWeight: 700,
  letterSpacing: '0.02em',
} as const

const MONO_ID_STYLE = {
  font: '400 11px/1.4 var(--pet-font-mono)',
  color: 'var(--pet-ink-muted)',
} as const

function cleanError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err)
  return raw
    .replace(/^Error invoking remote method '[^']*':\s*/, '')
    .replace(/^(?:Type|Range|Syntax|Reference)?Error:\s*/, '')
    .trim()
}

function glyphFor(icon: string, fallback: string): string {
  const first = [...icon.trim()][0]
  if (first !== undefined) return first.toUpperCase()
  const fallbackChar = [...fallback][0]
  return fallbackChar === undefined ? '?' : fallbackChar.toUpperCase()
}

function FolderIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path
        d="M2 4.5A1.5 1.5 0 0 1 3.5 3h2.1l1.3 1.5h5.6A1.5 1.5 0 0 1 14 6v6a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 12V4.5Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function PluginManagerPanel({ toast, plugins: host }: PanelProps) {
  const [plugins, setPlugins] = useState<PluginInfo[]>([])
  const [errors, setErrors] = useState<PluginErrorInfo[]>([])
  const [logs, setLogs] = useState<string[]>([])
  const [templates, setTemplates] = useState<PluginTemplateInfo[]>([])
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [addTab, setAddTab] = useState<AddTab>('template')
  const [templateId, setTemplateId] = useState('basic')
  const [newId, setNewId] = useState('')
  const [newName, setNewName] = useState('')
  const [newIcon, setNewIcon] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [diagOpen, setDiagOpen] = useState(false)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [highlightId, setHighlightId] = useState<string | null>(null)
  const highlightTimer = useRef<number | null>(null)

  const refresh = (): void => {
    void Promise.all([host.list(), host.errors()]).then(([list, errorList]) => {
      setPlugins(list)
      setErrors(errorList)
    })
    void host.logs().then(setLogs)
    void host
      .templates()
      .then((list) => {
        setTemplates(list)
        setTemplateId((current) =>
          list.some((item) => item.id === current) ? current : (list[0]?.id ?? 'basic'),
        )
      })
      .catch(() => {})
  }

  useEffect(() => {
    refresh()
    return () => {
      if (highlightTimer.current !== null) window.clearTimeout(highlightTimer.current)
    }
  }, [])

  const flashPlugin = (id: string): void => {
    setHighlightId(id)
    if (highlightTimer.current !== null) window.clearTimeout(highlightTimer.current)
    highlightTimer.current = window.setTimeout(() => {
      highlightTimer.current = null
      setHighlightId(null)
    }, HIGHLIGHT_MS)
  }

  const toggle = (plugin: PluginInfo): void => {
    if (plugin.protected) return
    setBusy(plugin.id)
    host
      .setEnabled(plugin.id, !plugin.enabled)
      .then(() => {
        toast(`已${plugin.enabled ? '禁用' : '启用'} ${plugin.name}`)
        refresh()
      })
      .catch((err: unknown) => {
        toast(cleanError(err))
      })
      .finally(() => setBusy(null))
  }

  const reveal = (plugin: PluginInfo): void => {
    host.reveal(plugin.id).catch((err: unknown) => {
      toast(cleanError(err))
    })
  }

  const trimmedId = newId.trim()
  const trimmedIcon = newIcon.trim()
  const idInvalid = trimmedId !== '' && !ID_PATTERN.test(trimmedId)
  const iconInvalid = trimmedIcon !== '' && !ICON_PATTERN.test(trimmedIcon)
  const idError = idInvalid ? '只能使用小写字母、数字和连字符，且以字母或数字开头' : undefined
  const iconError = iconInvalid ? '只能使用小写字母、数字和连字符' : undefined

  const openDrawer = (tab: AddTab): void => {
    setAddTab(tab)
    setDrawerOpen(true)
  }

  const closeDrawer = (): void => {
    if (busy !== null) return
    setDrawerOpen(false)
  }

  const createPlugin = (): void => {
    const id = trimmedId
    const name = newName.trim() === '' ? id : newName.trim()
    if (id === '' || idInvalid) {
      toast('请填写合法的插件 id')
      return
    }
    if (iconInvalid) {
      toast('图标名不合法')
      return
    }
    setBusy('@create')
    host
      .scaffold({
        id,
        name,
        template: templateId,
        ...(trimmedIcon !== '' ? { icon: trimmedIcon } : {}),
      })
      .then((result) => {
        setDrawerOpen(false)
        setNewId('')
        setNewName('')
        setNewIcon('')
        toast(`已创建并加载 ${result.id}`)
        flashPlugin(result.id)
        refresh()
      })
      .catch((err: unknown) => {
        toast(cleanError(err))
      })
      .finally(() => setBusy(null))
  }

  const installFromFolder = (): void => {
    setBusy('@install')
    host
      .installFromFolder()
      .then((result) => {
        if (result === null) return
        setDrawerOpen(false)
        toast(`已安装并加载 ${result.id}`)
        flashPlugin(result.id)
        refresh()
      })
      .catch((err: unknown) => {
        toast(cleanError(err))
      })
      .finally(() => setBusy(null))
  }

  const counts = useMemo(
    () => ({
      all: plugins.length,
      enabled: plugins.filter((plugin) => plugin.status === 'loaded').length,
      disabled: plugins.filter((plugin) => plugin.status === 'disabled').length,
      error: plugins.filter((plugin) => plugin.status === 'error').length,
    }),
    [plugins],
  )

  const errorsByPlugin = useMemo(() => {
    const map = new Map<string, PluginErrorInfo[]>()
    for (const error of errors) {
      const list = map.get(error.pluginId)
      if (list === undefined) map.set(error.pluginId, [error])
      else list.push(error)
    }
    return map
  }, [errors])

  const visible = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    return plugins.filter((plugin) => {
      if (filter === 'enabled' && plugin.status !== 'loaded') return false
      if (filter === 'disabled' && plugin.status !== 'disabled') return false
      if (filter === 'error' && plugin.status !== 'error') return false
      if (keyword === '') return true
      return (
        plugin.name.toLowerCase().includes(keyword) ||
        plugin.id.toLowerCase().includes(keyword) ||
        plugin.permissions.some((perm) => perm.toLowerCase().includes(keyword))
      )
    })
  }, [plugins, query, filter])

  const currentTemplate = templates.find((item) => item.id === templateId)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 5,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 8,
          padding: 8,
          background: 'var(--pet-surface)',
          border: '1.5px solid var(--pet-line)',
          borderRadius: 8,
          boxSizing: 'border-box',
        }}
      >
        <div style={{ flex: '1 1 150px', minWidth: 0 }}>
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder="搜索名称 / id / 权限"
            ariaLabel="搜索插件"
          />
        </div>
        <SegmentedControl
          ariaLabel="筛选插件"
          value={filter}
          onChange={(value) => setFilter(value as Filter)}
          options={[
            { value: 'all', label: '全部', count: counts.all },
            { value: 'enabled', label: '已启用', count: counts.enabled },
            { value: 'disabled', label: '已禁用', count: counts.disabled },
            { value: 'error', label: '出错', count: counts.error },
          ]}
        />
        <IconButton label="刷新插件列表" onClick={refresh}>
          ↻
        </IconButton>
        <Button onClick={() => openDrawer('template')}>＋ 添加插件</Button>
      </div>

      {plugins.length === 0 ? (
        <EmptyState
          title="还没有插件"
          description="从模板创建一个新插件，或从文件夹安装已有插件。"
          action={<Button onClick={() => openDrawer('template')}>从模板创建</Button>}
        />
      ) : visible.length === 0 ? (
        <EmptyState
          title="没有匹配的插件"
          description="换个关键词，或清空筛选条件再试试。"
          action={
            <Button
              variant="soft"
              onClick={() => {
                setQuery('')
                setFilter('all')
              }}
            >
              清空筛选
            </Button>
          }
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {visible.map((plugin) => {
            const meta = STATUS_META[plugin.status]
            const pluginErrors = errorsByPlugin.get(plugin.id) ?? []
            const isError = plugin.status === 'error'
            const summary = plugin.error?.message ?? pluginErrors[0]?.message ?? '插件加载失败'
            const stack = pluginErrors.find((error) => error.stack !== undefined)?.stack
            const expandedNow = expanded[plugin.id] === true
            const shownPerms = plugin.permissions.slice(0, 2)
            return (
              <Card
                key={plugin.id}
                tone={isError ? 'danger' : 'default'}
                className={highlightId === plugin.id ? 'petui-card--highlight' : undefined}
                style={{ padding: '10px 12px', gap: 8, transition: 'box-shadow 0.15s ease' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={ICON_BOX_STYLE} aria-hidden="true">
                    {glyphFor(plugin.icon, plugin.name)}
                  </span>
                  <div
                    style={{
                      flex: 1,
                      minWidth: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        flexWrap: 'wrap',
                      }}
                    >
                      <span style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.2 }}>
                        {plugin.name}
                      </span>
                      <PixelText
                        text={plugin.version}
                        unit={1.5}
                        title={`版本 ${plugin.version}`}
                      />
                      {plugin.builtin && <Badge tone="perm">内置</Badge>}
                      <Badge tone={meta.tone} dot>
                        {meta.label}
                      </Badge>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        flexWrap: 'wrap',
                        fontSize: 11,
                        color: 'var(--pet-ink-muted)',
                      }}
                    >
                      <span style={MONO_ID_STYLE}>{plugin.id}</span>
                      {shownPerms.map((perm) => (
                        <Badge key={perm} tone="perm" title={perm}>
                          {perm}
                        </Badge>
                      ))}
                      {plugin.permissions.length > shownPerms.length && (
                        <Badge title={`permissions: ${plugin.permissions.join(', ')}`}>
                          +{plugin.permissions.length - shownPerms.length}
                        </Badge>
                      )}
                      {plugin.commandCount > 0 && <span>{plugin.commandCount} 个命令</span>}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, flex: 'none' }}>
                    <IconButton
                      label={`打开 ${plugin.name} 的插件目录`}
                      size="sm"
                      onClick={() => reveal(plugin)}
                    >
                      <FolderIcon />
                    </IconButton>
                    <span
                      title={
                        plugin.protected
                          ? '此插件不可禁用'
                          : plugin.enabled
                            ? '点击禁用'
                            : '点击启用'
                      }
                    >
                      <Switch
                        checked={plugin.enabled}
                        disabled={plugin.protected || busy === plugin.id}
                        onChange={() => toggle(plugin)}
                      />
                    </span>
                  </div>
                </div>
                {isError && (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                      paddingTop: 8,
                      borderTop: '1px solid color-mix(in srgb, var(--pet-danger) 25%, transparent)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span
                        style={{
                          flex: 1,
                          minWidth: 0,
                          overflow: 'hidden',
                          fontSize: 12,
                          color: 'var(--pet-danger)',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                        title={summary}
                      >
                        {plugin.error?.stage !== undefined ? `${plugin.error.stage}：` : ''}
                        {summary}
                      </span>
                      {stack !== undefined && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            setExpanded((prev) => ({ ...prev, [plugin.id]: !expandedNow }))
                          }
                        >
                          {expandedNow ? '收起堆栈' : '展开堆栈'}
                        </Button>
                      )}
                    </div>
                    {expandedNow && stack !== undefined && (
                      <CodeBlock
                        text={stack}
                        lineNumbers={false}
                        maxHeight={140}
                        ariaLabel={`${plugin.id} 错误堆栈`}
                      />
                    )}
                  </div>
                )}
              </Card>
            )
          })}
        </div>
      )}

      <Card style={{ padding: 0, gap: 0 }}>
        <button
          type="button"
          className="petui-focusable"
          aria-expanded={diagOpen}
          onClick={() => setDiagOpen((value) => !value)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            width: '100%',
            padding: '10px 12px',
            border: 0,
            borderRadius: 8,
            background: 'transparent',
            color: 'inherit',
            font: 'inherit',
            textAlign: 'left',
            cursor: 'pointer',
            appearance: 'none',
            boxSizing: 'border-box',
          }}
        >
          <span
            style={{
              flex: 1,
              fontSize: 12,
              fontWeight: 600,
              letterSpacing: '0.04em',
              color: 'var(--pet-ink-muted)',
            }}
          >
            诊断
          </span>
          <Badge tone={errors.length > 0 ? 'danger' : 'neutral'} dot>
            {errors.length} 个错误
          </Badge>
          <Badge tone="neutral">{logs.length} 条日志</Badge>
          <span aria-hidden="true" style={{ fontSize: 11, color: 'var(--pet-ink-muted)' }}>
            {diagOpen ? '▾' : '▸'}
          </span>
        </button>
        {diagOpen && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: 10,
              padding: '0 12px 12px',
              borderTop: '1px solid var(--pet-line)',
            }}
          >
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                paddingTop: 10,
                minWidth: 0,
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--pet-ink-muted)' }}>
                错误
              </div>
              {errors.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--pet-ink-muted)' }}>
                  暂无错误，一切正常
                </div>
              ) : (
                errors.slice(0, 10).map((error, index) => (
                  <div
                    key={`${error.pluginId}-${index}`}
                    style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 12 }}
                  >
                    <div
                      style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}
                    >
                      <span
                        style={{
                          font: '600 11px/1.4 var(--pet-font-mono)',
                          color: 'var(--pet-danger)',
                        }}
                      >
                        {error.pluginId}
                      </span>
                      <Badge tone="danger">{error.stage}</Badge>
                    </div>
                    <div style={{ color: 'var(--pet-ink)', wordBreak: 'break-word' }}>
                      {error.message}
                    </div>
                    {error.stack !== undefined && (
                      <details style={{ fontSize: 11, color: 'var(--pet-ink-muted)' }}>
                        <summary style={{ cursor: 'pointer' }}>堆栈</summary>
                        <pre
                          style={{
                            margin: '4px 0 0',
                            whiteSpace: 'pre-wrap',
                            wordBreak: 'break-all',
                            font: '11px/1.5 var(--pet-font-mono)',
                          }}
                        >
                          {error.stack}
                        </pre>
                      </details>
                    )}
                  </div>
                ))
              )}
            </div>
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                paddingTop: 10,
                minWidth: 0,
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--pet-ink-muted)' }}>
                日志
              </div>
              <CodeBlock
                text={logs.join('\n')}
                lineNumbers={false}
                maxHeight={180}
                placeholder="（暂无日志）"
                ariaLabel="宿主日志"
              />
            </div>
          </div>
        )}
      </Card>

      <Drawer
        open={drawerOpen}
        title="添加插件"
        onClose={closeDrawer}
        footer={
          addTab === 'template' ? (
            <>
              <Button variant="ghost" onClick={closeDrawer}>
                取消
              </Button>
              <Button
                disabled={busy !== null || trimmedId === '' || idInvalid || iconInvalid}
                onClick={createPlugin}
              >
                {busy === '@create' ? '创建中…' : '创建并加载'}
              </Button>
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={closeDrawer}>
                取消
              </Button>
              <Button disabled={busy !== null} onClick={installFromFolder}>
                {busy === '@install' ? '选择中…' : '选择文件夹并安装'}
              </Button>
            </>
          )
        }
      >
        <SegmentedControl
          ariaLabel="添加方式"
          value={addTab}
          onChange={(value) => setAddTab(value as AddTab)}
          options={[
            { value: 'template', label: '模板创建' },
            { value: 'folder', label: '从文件夹安装' },
          ]}
        />
        {addTab === 'template' ? (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600 }}>选择模板</span>
              {templates.length === 0 ? (
                <span style={{ fontSize: 11, color: 'var(--pet-ink-muted)' }}>
                  模板列表不可用，将使用基础模板。
                </span>
              ) : (
                templates.map((template) => {
                  const selected = template.id === templateId
                  const tags = TEMPLATE_TAGS[template.id] ?? ['面板']
                  return (
                    <button
                      key={template.id}
                      type="button"
                      className={selected ? 'petui-choice petui-choice--selected' : 'petui-choice'}
                      aria-pressed={selected}
                      onClick={() => setTemplateId(template.id)}
                    >
                      <span style={ICON_BOX_STYLE} aria-hidden="true">
                        {TEMPLATE_GLYPH[template.id] ?? '{ }'}
                      </span>
                      <span
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 4,
                          minWidth: 0,
                        }}
                      >
                        <span style={{ fontSize: 13, fontWeight: 600 }}>{template.name}</span>
                        <span
                          style={{ fontSize: 11, color: 'var(--pet-ink-muted)', lineHeight: 1.4 }}
                        >
                          {template.description}
                        </span>
                        <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {tags.map((tag) => (
                            <Badge key={tag} tone="perm">
                              {tag}
                            </Badge>
                          ))}
                        </span>
                      </span>
                    </button>
                  )
                })
              )}
            </div>
            <Input
              label="插件 id"
              value={newId}
              onChange={(event) => setNewId(event.target.value)}
              placeholder="my-plugin"
              spellCheck={false}
              autoComplete="off"
              error={idError}
              hint="小写字母、数字和连字符，同时作为目录名与权限命名空间"
              style={{ fontFamily: 'var(--pet-font-mono)' }}
            />
            <Input
              label="显示名"
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              placeholder={trimmedId === '' ? '默认同插件 id' : trimmedId}
            />
            <Input
              label="图标名"
              value={newIcon}
              onChange={(event) => setNewIcon(event.target.value)}
              placeholder="star"
              spellCheck={false}
              autoComplete="off"
              error={iconError}
              hint="小写字母、数字和连字符，可留空（默认 star）"
              style={{ fontFamily: 'var(--pet-font-mono)' }}
            />
            <span style={{ fontSize: 11, color: 'var(--pet-ink-muted)', lineHeight: 1.5 }}>
              新插件会生成到用户插件目录并立即热加载，之后保存文件会自动重载。
              {currentTemplate !== undefined ? ` 当前模板：${currentTemplate.name}。` : ''}
            </span>
          </>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={{ fontSize: 12, lineHeight: 1.6 }}>
              选择一个包含 plugin.json 的文件夹，PetHub 会把它复制到用户插件目录并立即加载。
            </span>
            <span style={{ fontSize: 11, color: 'var(--pet-ink-muted)', lineHeight: 1.5 }}>
              目录中的 node_modules 不会复制；插件 id 与现有插件冲突时会被拒绝。
            </span>
          </div>
        )}
      </Drawer>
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
