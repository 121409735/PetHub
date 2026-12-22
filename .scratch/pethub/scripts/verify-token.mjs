import { evaluateOnTarget, panelTarget, petTarget } from './pethub-cdp.mjs'

await evaluateOnTarget(
  petTarget,
  `(async () => String(await window.petHost.runCommand('json-pretty:0')))()`,
)
await new Promise((r) => setTimeout(r, 900))

const script = `(async () => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set
  const ta = document.querySelector('textarea')
  setter.call(ta, '{"x": 1}')
  ta.dispatchEvent(new Event('input', { bubbles: true }))
  await new Promise((r) => setTimeout(r, 150))
  const btn = [...document.querySelectorAll('button')].find((b) => b.textContent === '美化')
  const before = getComputedStyle(btn).backgroundColor
  document.documentElement.style.setProperty('--pet-accent', 'rgb(255, 0, 0)')
  await new Promise((r) => setTimeout(r, 80))
  const after = getComputedStyle(btn).backgroundColor
  document.documentElement.style.removeProperty('--pet-accent')
  return JSON.stringify({ before, after, ta: ta.value })
})()`
console.log(await evaluateOnTarget(panelTarget, script))
