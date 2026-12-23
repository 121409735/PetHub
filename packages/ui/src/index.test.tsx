import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  Badge,
  Button,
  CodeBlock,
  CustomArea,
  Drawer,
  EmptyState,
  IconButton,
  Input,
  KeyHint,
  Panel,
  PixelText,
  Progress,
  RadialMenuItem,
  SearchField,
  SegmentedControl,
  Select,
  Stepper,
  Switch,
  Tabs,
  Textarea,
  Toast,
  iconGlyph,
} from './index'

describe('@pet/ui 组件', () => {
  it('Button 输出变体/尺寸类名并透传禁用状态', () => {
    const html = renderToStaticMarkup(
      <Button variant="soft" size="sm" disabled>
        复制结果
      </Button>,
    )
    expect(html).toContain('petui-button--soft')
    expect(html).toContain('petui-button--sm')
    expect(html).toContain('disabled')
    expect(html).toContain('复制结果')
    expect(renderToStaticMarkup(<Button>默认</Button>)).toContain('petui-button--primary')
  })

  it('Textarea 带 label 与 hint 时包一层字段结构', () => {
    const html = renderToStaticMarkup(
      <Textarea label="输入" hint="支持粘贴" rows={4} defaultValue="{}" />,
    )
    expect(html).toContain('petui-field__label')
    expect(html).toContain('petui-field__hint')
    expect(html).toContain('petui-textarea')
    expect(html).toContain('rows="4"')
  })

  it('Panel 渲染标题与内容', () => {
    const html = renderToStaticMarkup(
      <Panel title="结果">
        <span>内容</span>
      </Panel>,
    )
    expect(html).toContain('petui-panel__title')
    expect(html).toContain('结果')
    expect(html).toContain('内容')
  })

  it('PixelText 对 ASCII 输出点阵 SVG，对中文退回普通文本', () => {
    const ascii = renderToStaticMarkup(<PixelText text="V1.2" unit={2} />)
    expect(ascii).toContain('<svg')
    expect(ascii).toContain('shape-rendering="crispEdges"')
    expect(ascii.match(/<rect/g)?.length ?? 0).toBeGreaterThan(10)

    const cjk = renderToStaticMarkup(<PixelText text="版本" />)
    expect(cjk).toContain('petui-pixel-fallback')
    expect(cjk).not.toContain('<svg')
  })

  it('CustomArea 原样透出自定义内容', () => {
    const html = renderToStaticMarkup(
      <CustomArea label="宿主日志">
        <pre style={{ color: 'red' }}>{'line-1\nline-2'}</pre>
      </CustomArea>,
    )
    expect(html).toContain('petui-custom')
    expect(html).toContain('data-label="宿主日志"')
    expect(html).toContain('color:red')
    expect(html).toContain('line-1')
  })

  it('Toast 为空时不渲染，有消息时带 role=status', () => {
    expect(renderToStaticMarkup(<Toast message={null} />)).toBe('')
    const html = renderToStaticMarkup(<Toast message="已复制" />)
    expect(html).toContain('role="status"')
    expect(html).toContain('已复制')
  })

  it('Input 支持 label/hint 包裹与裸输入两种形态', () => {
    const wrapped = renderToStaticMarkup(<Input label="地址" hint="https" placeholder="url" />)
    expect(wrapped).toContain('petui-field__label')
    expect(wrapped).toContain('petui-input')
    expect(wrapped).toContain('placeholder="url"')

    const bare = renderToStaticMarkup(<Input aria-label="超时" value="1000" readOnly />)
    expect(bare).toContain('petui-input')
    expect(bare).not.toContain('petui-field')
    expect(bare).toContain('readOnly')
  })

  it('Select 渲染 options 并透传选中值', () => {
    const html = renderToStaticMarkup(
      <Select
        label="方法"
        value="POST"
        options={[
          { value: 'GET', label: 'GET' },
          { value: 'POST', label: 'POST' },
        ]}
        onChange={() => {}}
      />,
    )
    expect(html).toContain('petui-select')
    expect(html.match(/<option/g)?.length).toBe(2)
    expect(html).toContain('value="POST"')
    expect(html).toContain('petui-field__label')
  })

  it('Switch 输出 role=switch 与选中/禁用态', () => {
    const on = renderToStaticMarkup(<Switch checked onChange={() => {}} label="记住填写" />)
    expect(on).toContain('role="switch"')
    expect(on).toContain('checked=""')
    expect(on).toContain('petui-switch__track')
    expect(on).toContain('记住填写')

    const off = renderToStaticMarkup(<Switch checked={false} disabled onChange={() => {}} />)
    expect(off).toContain('petui-switch--disabled')
    expect(off).not.toContain('checked=')
  })

  it('Tabs 标记激活项并渲染全部标签', () => {
    const html = renderToStaticMarkup(
      <Tabs
        active="body"
        onChange={() => {}}
        tabs={[
          { id: 'headers', label: 'Headers' },
          { id: 'body', label: 'Body' },
        ]}
      />,
    )
    expect(html).toContain('role="tablist"')
    expect(html).toContain('petui-tabs__tab--active')
    expect(html.match(/aria-selected="true"/g)?.length).toBe(1)
    expect(html).toContain('Headers')
  })

  it('Progress 百分比夹紧并输出 aria 值', () => {
    const html = renderToStaticMarkup(<Progress value={250} max={100} label="等待响应" />)
    expect(html).toContain('role="progressbar"')
    expect(html).toContain('aria-valuenow="100"')
    expect(html).toContain('width:100%')
    expect(html).toContain('等待响应 100%')

    const neg = renderToStaticMarkup(<Progress value={-5} />)
    expect(neg).toContain('width:0%')
  })

  it('IconButton 用 label 作为 aria-label 与默认 title', () => {
    const html = renderToStaticMarkup(<IconButton label="复制">⧉</IconButton>)
    expect(html).toContain('petui-icon-button--md')
    expect(html).toContain('aria-label="复制"')
    expect(html).toContain('title="复制"')

    const custom = renderToStaticMarkup(
      <IconButton label="删除" size="sm" title="删除步骤" disabled>
        ×
      </IconButton>,
    )
    expect(custom).toContain('petui-icon-button--sm')
    expect(custom).toContain('title="删除步骤"')
    expect(custom).toContain('disabled')
  })

  it('Badge 输出语气类名与状态圆点', () => {
    const success = renderToStaticMarkup(
      <Badge tone="success" dot>
        已启用
      </Badge>,
    )
    expect(success).toContain('petui-badge--success')
    expect(success).toContain('petui-badge__dot')
    expect(success).toContain('已启用')

    const neutral = renderToStaticMarkup(<Badge>未启用</Badge>)
    expect(neutral).toContain('petui-badge--neutral')
    expect(neutral).not.toContain('petui-badge__dot')

    const perm = renderToStaticMarkup(<Badge tone="perm">network.any</Badge>)
    expect(perm).toContain('petui-badge--perm')
  })

  it('SegmentedControl 标记激活项并渲染计数', () => {
    const html = renderToStaticMarkup(
      <SegmentedControl
        ariaLabel="请求模式"
        value="chain"
        onChange={() => {}}
        options={[
          { value: 'single', label: '单请求' },
          { value: 'chain', label: '链式请求', count: 3 },
        ]}
      />,
    )
    expect(html).toContain('role="tablist"')
    expect(html).toContain('aria-label="请求模式"')
    expect(html.match(/aria-selected="true"/g)?.length).toBe(1)
    expect(html).toContain('petui-segmented__item--active')
    expect(html).toContain('petui-segmented__count')
    expect(html).toContain('>3<')
  })

  it('iconGlyph 映射已知图标关键字，未知回退圆点', () => {
    expect(iconGlyph('timer')).toBe('◷')
    expect(iconGlyph('plug')).toBe('⊕')
    expect(iconGlyph('unknown-icon')).toBe('•')
    expect(iconGlyph()).toBe('•')
  })

  it('RadialMenuItem 输出图标字形、名称胶囊与定位样式', () => {
    const html = renderToStaticMarkup(
      <RadialMenuItem
        label="番茄钟"
        icon="timer"
        x={12}
        y={-128}
        index={3}
        active
        data-item-kind="command"
      />,
    )
    expect(html).toContain('petui-radial-item--active')
    expect(html).toContain('aria-label="番茄钟"')
    expect(html).toContain('title="番茄钟"')
    expect(html).toContain('data-item-kind="command"')
    expect(html).toContain('data-icon="timer"')
    expect(html).toContain('◷')
    expect(html).toContain('petui-radial-item__label')
    expect(html).toContain('left:12px')
    expect(html).toContain('top:-128px')
    expect(html).toContain('--petui-index:3')

    const danger = renderToStaticMarkup(
      <RadialMenuItem label="退出 PetHub" icon="quit" x={0} y={128} tone="danger" />,
    )
    expect(danger).toContain('petui-radial-item--danger')
    expect(danger).not.toContain('petui-radial-item--active')
  })

  it('SearchField 有值时才显示清空按钮', () => {
    const empty = renderToStaticMarkup(
      <SearchField value="" onChange={() => {}} placeholder="搜索插件" />,
    )
    expect(empty).toContain('petui-search__icon')
    expect(empty).toContain('aria-label="搜索插件"')
    expect(empty).not.toContain('petui-search__clear')

    const filled = renderToStaticMarkup(
      <SearchField value="http" onChange={() => {}} ariaLabel="搜索" />,
    )
    expect(filled).toContain('petui-search__clear')
    expect(filled).toContain('aria-label="清空搜索"')
    expect(filled).toContain('value="http"')
  })

  it('KeyHint 渲染键帽与说明文字', () => {
    const html = renderToStaticMarkup(<KeyHint keys={['Ctrl', 'Enter']} label="发送" />)
    expect(html.match(/class="petui-key"/g)?.length).toBe(2)
    expect(html).toContain('Ctrl')
    expect(html).toContain('Enter')
    expect(html).toContain('petui-keyhint__label')
    expect(html).toContain('发送')
  })

  it('EmptyState 渲染默认插画、标题、说明与操作', () => {
    const html = renderToStaticMarkup(
      <EmptyState title="还没有插件" description="从模板创建一个" action={<Button>创建</Button>} />,
    )
    expect(html).toContain('petui-empty__art')
    expect(html).toContain('{ }')
    expect(html).toContain('还没有插件')
    expect(html).toContain('从模板创建一个')
    expect(html).toContain('petui-empty__action')
    expect(html).toContain('petui-button')

    const customArt = renderToStaticMarkup(<EmptyState title="空" art={<span>★</span>} />)
    expect(customArt).toContain('★')
    expect(customArt).not.toContain('{ }')
  })

  it('CodeBlock 输出行号、占位文案与最大高度', () => {
    const html = renderToStaticMarkup(<CodeBlock text={'{\n  "a": 1\n}'} ariaLabel="响应体" />)
    expect(html).toContain('petui-code__nums')
    expect(html.match(/<span>\d+<\/span>/g)?.length).toBe(3)
    expect(html).toContain('aria-label="响应体"')
    expect(html).toContain('&quot;a&quot;')

    const noNums = renderToStaticMarkup(<CodeBlock text="plain" lineNumbers={false} />)
    expect(noNums).not.toContain('petui-code__nums')

    const empty = renderToStaticMarkup(<CodeBlock text="" maxHeight={120} placeholder="暂无响应" />)
    expect(empty).toContain('暂无响应')
    expect(empty).toContain('max-height:120px')
    expect(empty).not.toContain('petui-code__nums')
  })

  it('Stepper 输出步骤状态、激活项与选中回调', () => {
    let selected = ''
    const html = renderToStaticMarkup(
      <Stepper
        ariaLabel="请求步骤"
        activeId="b"
        onSelect={(id) => {
          selected = id
        }}
        steps={[
          { id: 'a', title: '登录', meta: '200 · 120ms', status: 'done' },
          { id: 'b', title: '查询', meta: '待运行', status: 'pending' },
          { id: 'c', title: '删除', meta: '失败', status: 'error' },
          { id: 'd', title: '清理', status: 'skipped' },
        ]}
      />,
    )
    expect(html).toContain('aria-label="请求步骤"')
    expect(html).toContain('petui-step--done')
    expect(html).toContain('petui-step--error')
    expect(html).toContain('petui-step--skipped')
    expect(html).toContain('petui-step--active')
    expect(html).toContain('✓')
    expect(html).toContain('!')
    expect(html.match(/aria-current="step"/g)?.length).toBe(1)
    expect(selected).toBe('')
  })

  it('Drawer 关闭时不渲染，打开时输出对话框结构与页脚', () => {
    expect(
      renderToStaticMarkup(
        <Drawer open={false} title="添加插件" onClose={() => {}}>
          内容
        </Drawer>,
      ),
    ).toBe('')

    const html = renderToStaticMarkup(
      <Drawer open title="添加插件" onClose={() => {}} footer={<Button>创建</Button>} width={300}>
        <span>抽屉内容</span>
      </Drawer>,
    )
    expect(html).toContain('petui-drawer-layer')
    expect(html).toContain('petui-drawer__shade')
    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-modal="true"')
    expect(html).toContain('aria-label="添加插件"')
    expect(html).toContain('width:300px')
    expect(html).toContain('抽屉内容')
    expect(html).toContain('petui-drawer__foot')
    expect(html).toContain('aria-label="关闭"')
  })

  it('Input/Select/Textarea 支持 error 态并替换 hint', () => {
    const input = renderToStaticMarkup(
      <Input label="插件 id" hint="小写字母" error="id 已存在" value="x" readOnly />,
    )
    expect(input).toContain('petui-input--error')
    expect(input).toContain('petui-field__error')
    expect(input).toContain('id 已存在')
    expect(input).not.toContain('petui-field__hint')

    const select = renderToStaticMarkup(
      <Select label="模板" error="必选" options={[{ value: 'basic', label: '基础' }]} />,
    )
    expect(select).toContain('petui-select--error')
    expect(select).toContain('必选')

    const area = renderToStaticMarkup(<Textarea error="JSON 无效" defaultValue="{" />)
    expect(area).toContain('petui-textarea--error')
    expect(area).toContain('JSON 无效')
  })
})
