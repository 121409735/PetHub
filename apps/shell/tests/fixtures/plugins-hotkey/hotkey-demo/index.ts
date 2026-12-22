import { definePlugin } from '@pet/plugin-sdk'

interface HotkeyProbe {
  events: string[]
  clipboard: string[]
  error: string
}

export default definePlugin({
  setup(pet) {
    const probe: HotkeyProbe = { events: [], clipboard: [], error: '' }
    ;(globalThis as unknown as { __hotkeyProbe?: HotkeyProbe }).__hotkeyProbe = probe

    try {
      pet.hotkey('CommandOrControl+Shift+V', () => {
        probe.events.push('hotkey')
      })
    } catch (err) {
      probe.error = err instanceof Error ? err.message : String(err)
    }

    pet.clipboard.onChange((entry) => {
      probe.clipboard.push(entry.text)
    })

    pet.command('热键测试', {
      icon: 'star',
      run: () => {
        probe.events.push('command')
      },
    })
  },
})