import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Button, CustomArea, Panel, PixelText, Textarea, Toast } from './index'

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
})
