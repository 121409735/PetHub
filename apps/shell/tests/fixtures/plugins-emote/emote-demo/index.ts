import { definePlugin } from '@pet/plugin-sdk'

interface EmoteProbe {
  panelMessages: Array<{ action: string; payload: unknown }>
}

export default definePlugin({
  setup(pet) {
    const probe: EmoteProbe = { panelMessages: [] }
    ;(globalThis as unknown as { __emoteProbe?: EmoteProbe }).__emoteProbe = probe

    pet.onPanelMessage((action, payload) => {
      probe.panelMessages.push({ action, payload })
    })

    pet.command('覆盖姿态', { run: () => pet.emote('stretch') })
    pet.command('持久姿态', { run: () => pet.emote('read', { persist: true }) })
    pet.command('还原姿态', { run: () => pet.emote(null) })
    pet.command('坏姿态', {
      run: () => pet.emote('dance' as unknown as 'idle'),
    })
    pet.command('坏选项', {
      run: () => pet.emote('idle', 'persist' as unknown as { persist?: boolean }),
    })
    pet.command('坏持久', {
      run: () => pet.emote('idle', { persist: 'yes' as unknown as boolean }),
    })
    pet.command('通知', {
      run: () => pet.notify(' 番茄钟完成 ', ' 休息一下 '),
    })
    pet.command('坏通知', { run: () => pet.notify('   ') })
  },
})
