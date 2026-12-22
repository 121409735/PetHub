import { evaluateOnTarget, panelTarget, petTarget } from './pethub-cdp.mjs'

await evaluateOnTarget(
  petTarget,
  `(async () => String(await window.petHost.runCommand('plugin-manager:0')))()`,
)
await new Promise((r) => setTimeout(r, 1000))
await evaluateOnTarget(
  panelTarget,
  `(async () => {
    const btn = [...document.querySelectorAll('button')].find((b) => b.textContent === '查看日志')
    btn?.click()
    await new Promise((r) => setTimeout(r, 700))
    const pre = document.querySelector('.petui-custom pre')
    return pre ? pre.textContent.split('\\n').slice(-4) : 'no logs'
  })()`,
).then((lines) => console.log('log tail:', lines))
