import { definePlugin } from '@pet/plugin-sdk'

export default definePlugin({
  setup(pet) {
    pet.command('坏掉的语法', { run: () => {} })
  // 故意缺少闭合括号与语法错误
