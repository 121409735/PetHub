import { describe, expect, it } from 'vitest'
import { CONTEXT_MENU_SIZE, contextMenuSize } from './ipc'

describe('contextMenuSize', () => {
  it('0 或 1 条命令保持基础尺寸', () => {
    expect(contextMenuSize(0)).toEqual(CONTEXT_MENU_SIZE)
    expect(contextMenuSize(1)).toEqual(CONTEXT_MENU_SIZE)
  })

  it('每条额外命令增加 32px 行高', () => {
    expect(contextMenuSize(3)).toEqual({
      width: CONTEXT_MENU_SIZE.width,
      height: CONTEXT_MENU_SIZE.height + 64,
    })
  })
})
