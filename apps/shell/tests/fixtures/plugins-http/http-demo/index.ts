import { definePlugin } from '@pet/plugin-sdk'

export default definePlugin({
  setup(pet) {
    pet.command('请求', {
      run: async () => {
        const res = await pet.http.request('http://127.0.0.1:9/ping')
        pet.ui.toast(`状态 ${res.status}`)
      },
    })
    pet.command('存数据', {
      run: async () => {
        await pet.storage.set('counter', 1)
        const value = await pet.storage.get('counter')
        pet.ui.toast(`值 ${String(value)}`)
      },
    })
  },
})
