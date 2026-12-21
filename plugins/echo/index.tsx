import { useState } from 'react'
import { definePlugin, type PanelProps } from '@pet/plugin-sdk'

function EchoPanel({ props, close, toast }: PanelProps) {
  const [count, setCount] = useState(0)
  const message = typeof props.message === 'string' ? props.message : '来自 Echo 插件的面板内容'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <p style={{ margin: 0 }}>{message}</p>
      <p style={{ margin: 0 }}>点击次数：{count}</p>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" onClick={() => setCount((value) => value + 1)}>
          点我 +1
        </button>
        <button type="button" onClick={() => toast(`当前计数 ${count}`)}>
          提示一下
        </button>
        <button type="button" onClick={close}>
          关闭面板
        </button>
      </div>
    </div>
  )
}

export default definePlugin({
  setup(pet) {
    pet.command('打个招呼', {
      icon: 'message',
      run: () => {
        console.log('[echo] hello from echo plugin')
      },
    })
    pet.command('打开 Echo 面板', {
      icon: 'panel',
      run: () => {
        pet.ui.panel({ title: 'Echo', props: { message: '你好，这是 Echo 面板' } })
      },
    })
  },
  panels: {
    main: EchoPanel,
  },
})
