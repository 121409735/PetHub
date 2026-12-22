import { definePlugin } from '@pet/plugin-sdk'

interface LifecycleProbe {
  events: string[]
  disposed: boolean
}

const probe = globalThis as unknown as { __lifecycleProbe?: LifecycleProbe }
if (probe.__lifecycleProbe === undefined) probe.__lifecycleProbe = { events: [], disposed: false }

export default definePlugin({
  setup(pet) {
    pet.command('订阅面板关闭', { icon: 'loop', run: () => {} })
    pet.on('panelClose', (payload) => {
      probe.__lifecycleProbe?.events.push(`close:${payload.pluginId}:${payload.panelId}`)
    })
    pet.on('panelOpen', (payload) => {
      probe.__lifecycleProbe?.events.push(`open:${payload.pluginId}:${payload.panelId}`)
    })
    pet.say('准备就绪')
  },
  dispose() {
    if (probe.__lifecycleProbe !== undefined) probe.__lifecycleProbe.disposed = true
  },
})