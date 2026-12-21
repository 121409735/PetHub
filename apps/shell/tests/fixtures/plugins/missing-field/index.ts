import { definePlugin } from '@pet/plugin-sdk'

export default definePlugin({
  setup(pet) {
    pet.command('不应出现', { run: () => {} })
  },
})
