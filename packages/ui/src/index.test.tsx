import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  Button,
  CustomArea,
  Input,
  Panel,
  PixelText,
  Progress,
  Select,
  Switch,
  Tabs,
  Textarea,
  Toast,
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
})
