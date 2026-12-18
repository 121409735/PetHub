import { describe, expect, it } from 'vitest'
import { APP_DATA_DIR } from './appPaths'

describe('应用运行数据目录', () => {
  it('固定重定向到 D:\\Data\\PetHub，不落 C 盘', () => {
    expect(APP_DATA_DIR).toBe('D:\\Data\\PetHub')
  })
})
