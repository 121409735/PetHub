import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { APP_DATA_DIR, resolveAppDataDir } from './appPaths'

describe('应用运行数据目录', () => {
  it('本机默认重定向到 D:\\Data\\PetHub，不落 C 盘', () => {
    expect(APP_DATA_DIR).toBe('D:\\Data\\PetHub')
  })

  it('PETHUB_HOME 优先', () => {
    expect(resolveAppDataDir({ env: { PETHUB_HOME: 'E:\\PetHubData' } })).toBe('E:\\PetHubData')
  })

  it('没有 D 盘时回退到用户目录下的 PetHubData', () => {
    expect(
      resolveAppDataDir({
        env: {},
        platform: 'win32',
        dDriveExists: false,
        homeDir: 'C:\\Users\\demo',
      }),
    ).toBe('C:\\Users\\demo\\PetHubData')
    expect(
      resolveAppDataDir({
        env: {},
        platform: 'linux',
        homeDir: '/home/demo',
      }),
    ).toBe(join('/home/demo', 'PetHubData'))
  })
})
