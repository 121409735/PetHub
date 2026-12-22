import { evaluateOnTarget, panelTarget, petTarget } from './pethub-cdp.mjs'

const setText = (text) => `(async () => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set
  const ta = document.querySelector('textarea')
  setter.call(ta, ${JSON.stringify(text)})
  ta.dispatchEvent(new Event('input', { bubbles: true }))
  await new Promise((r) => setTimeout(r, 120))
  return 'ok'
})()`

const click = (label) => `(async () => {
  const btn = [...document.querySelectorAll('button')].find((b) => b.textContent === ${JSON.stringify(label)})
  if (!btn) return 'missing:' + ${JSON.stringify(label)}
  btn.click()
  await new Promise((r) => setTimeout(r, 200))
  return 'clicked'
})()`

await evaluateOnTarget(panelTarget, setText('{\n  "a": 1,\n  "b": [1, 2]\n}'))
console.log('compact:', await evaluateOnTarget(panelTarget, click('压缩')))
console.log(
  'compact out:',
  await evaluateOnTarget(panelTarget, `document.querySelectorAll('textarea')[1]?.value`),
)

await evaluateOnTarget(panelTarget, setText('{\n  "a": 1,\n  "b": }\n}'))
console.log('pretty invalid:', await evaluateOnTarget(panelTarget, click('美化')))
console.log('panel text:', await evaluateOnTarget(panelTarget, 'document.body.innerText'))
await new Promise((r) => setTimeout(r, 500))
console.log('pet bubble:', await evaluateOnTarget(petTarget, 'document.body.innerText'))
