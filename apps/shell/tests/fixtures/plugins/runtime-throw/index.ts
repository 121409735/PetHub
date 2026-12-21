import { definePlugin } from '@pet/plugin-sdk'

export default definePlugin({
  setup(pet) {
    pet.command('半截命令', { run: () => {} })
    throw new Error('boom')
  },
})
