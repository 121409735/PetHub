import { definePlugin } from '@pet/plugin-sdk'

export default definePlugin({
  setup(pet) {
    pet.command('打个招呼', {
      icon: 'message',
      run: () => {
        console.log('[echo] hello from echo plugin')
      },
    })
  },
})
