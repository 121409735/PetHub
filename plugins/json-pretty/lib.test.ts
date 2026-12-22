import { describe, expect, it } from 'vitest'
import { copyResult, describeJsonError, formatJson, positionToLineCol } from './lib'

describe('json-pretty 格式化', () => {
  it('美化后按 2 空格缩进，压缩后去掉空白', () => {
    const pretty = formatJson('{"a":1,"b":[1,2]}', 'pretty')
    expect(pretty).toEqual({
      ok: true,
      output: '{\n  "a": 1,\n  "b": [\n    1,\n    2\n  ]\n}',
    })

    const compact = formatJson('{\n  "a": 1,\n  "b": [1, 2]\n}', 'compact')
    expect(compact).toEqual({ ok: true, output: '{"a":1,"b":[1,2]}' })
  })

  it('空内容给出人话提示', () => {
    expect(formatJson('   ', 'pretty')).toEqual({
      ok: false,
      error: '内容是空的，先把 JSON 粘贴进来吧',
    })
  })

  it('非法 JSON 返回可读错误（引擎给出位置时附行列）', () => {
    const result = formatJson('{\n  "a": 1,\n  "b": }\n}', 'pretty')
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toContain('不是合法 JSON')
    }
  })

  it('positionToLineCol 按换行计算行列', () => {
    expect(positionToLineCol('ab\ncd', 0)).toEqual({ line: 1, column: 1 })
    expect(positionToLineCol('ab\ncd', 3)).toEqual({ line: 2, column: 1 })
    expect(positionToLineCol('ab\ncd', 99)).toBeNull()
  })

  it('describeJsonError 兼容仅带 position 的错误信息', () => {
    expect(describeJsonError(new Error('Unexpected token at position 3'), 'abc def')).toContain(
      '第 1 行第 4 列',
    )
    expect(describeJsonError(new Error('boom'), 'abc')).toContain('不是合法 JSON（boom）')
  })

  it('copyResult 成功与失败都给 toast，空内容不写剪贴板', async () => {
    const toasts: string[] = []
    let written = ''
    await copyResult(
      {
        writeText: async (text) => {
          written = text
        },
      },
      '{"a":1}',
      (message) => toasts.push(message),
    )
    expect(written).toBe('{"a":1}')
    expect(toasts).toEqual(['已复制到剪贴板'])

    await copyResult(
      {
        writeText: async () => {
          throw new Error('剪贴板被占用')
        },
      },
      '{"a":1}',
      (message) => toasts.push(message),
    )
    expect(toasts[1]).toContain('复制失败：剪贴板被占用')

    await copyResult(
      {
        writeText: async () => {
          throw new Error('不该被调用')
        },
      },
      '',
      (message) => toasts.push(message),
    )
    expect(toasts).toHaveLength(2)
  })
})
