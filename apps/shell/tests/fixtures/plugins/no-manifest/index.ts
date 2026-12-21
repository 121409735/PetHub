import { definePlugin } from '@pet/plugin-sdk'

export default definePlugin({
  setup(pet) {
    pet.command('无清单命令', { run: () => {} })
  },
})
