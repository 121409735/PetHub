import { useState } from 'react'
import { definePlugin } from '@pet/plugin-sdk'

function DemoPanel() {
  const [count] = useState(0)
  return <div>{count}</div>
}

export default definePlugin({
  setup(pet) {
    pet.command('打开面板', {
      icon: 'panel',
      run: () => {
        pet.ui.panel({ title: ' Demo ', props: { value: 1 } })
      },
    })
    pet.command('提示', {
      run: () => {
        pet.ui.toast(' 你好 ')
      },
    })
    pet.command('带尺寸面板', {
      run: () => {
        pet.ui.panel({ id: 'sized', width: 520.4, height: 600 })
      },
    })
    pet.command('坏尺寸', {
      run: () => {
        pet.ui.panel({ id: 'bad', width: -1 })
      },
    })
  },
  panels: {
    main: DemoPanel,
  },
})
