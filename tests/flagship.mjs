import { until, delay } from './electron.mjs'
import assert from 'node:assert/strict'
export function control(d, name, preview = false) {
  const run = (expr) => d.guest(name, preview, expr)
  const press = (label) => d.press(name, preview, label)
  const has = (label) => run('document.body.innerText.includes(' + JSON.stringify(label) + ')')
  const wait = (label, timeout) => until(() => has(label), timeout)
  const click = async (selector) => {
    await until(() => run('!!document.querySelector(' + JSON.stringify(selector) + ')'))
    await run('document.querySelector(' + JSON.stringify(selector) + ').click()')
    await delay(90)
  }
  const input = (selector, value) => d.input(name, preview, selector, value)
  const select = async (selector, value) => {
    await run(
      '(()=>{const n=document.querySelector(' +
        JSON.stringify(selector) +
        ');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value").set.call(n,' +
        JSON.stringify(value) +
        ');n.dispatchEvent(new Event("change",{bubbles:true}));return Boolean(n.value)})()',
    )
    await delay(190)
  }
  const review = async (capability, choice = 'allow', bg = false) => {
    const id = (await d.project(name)).id
    let a
    await until(async () => !!(a = (await d.state()).approvals.find((a) => a.appId === id)), 23500)
    assert.equal(a.capability, capability)
    assert.ok(!a.metered, 'Never approve metered operations here.')
    assert.equal(!!a.background, bg)
    await d.call('respond', { id: a.id, choice })
    return a
  }
  return { run, press, has, wait, click, input, select, review }
}
