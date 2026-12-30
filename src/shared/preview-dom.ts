// This function runs only in the isolated check view. Every capability there is inert.
export async function exercise(
  checks: string[],
  interactions: { click?: string; fill?: string; value?: string; expect: string }[],
) {
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
  await wait(400)
  const root = document.querySelector('#root')
  if (!root?.childElementCount) return ['App did not render']
  const missing = checks.filter((q) => !document.querySelector(q))
  if (missing.length) return missing
  for (const x of interactions) {
    const target = document.querySelector(x.click || x.fill || '')
    if (!(target instanceof HTMLElement)) return ['Missing control ' + (x.click || x.fill)]
    if (x.click) target.click()
    else if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
      const prop =
        target instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype
      Object.getOwnPropertyDescriptor(prop, 'value')?.set?.call(target, x.value)
      target.dispatchEvent(new Event('input', { bubbles: true }))
    } else return ['Choose an editable field.']
    await wait(85)
    for (let i = 0; i < 5 && !document.querySelector(x.expect); i++) await wait(80)
    if (!document.querySelector(x.expect))
      return ['Expected ' + x.expect + ' after ' + (x.click || x.fill)]
  }
  return []
}
export function describe(node: Element) {
  const parts = []
  for (let n: Element | null = node; n && parts.length < 5; n = n.parentElement) {
    const tag = n.tagName.toLowerCase()
    if (n.id) {
      parts.unshift('#' + CSS.escape(n.id))
      break
    }
    parts.unshift(
      tag +
        ':nth-child(' +
        (n.parentElement ? Array.from(n.parentElement.children).indexOf(n) + 1 : 1) +
        ')',
    )
  }
  return {
    path: parts.join(' > ').slice(0, 350),
    tag: node.tagName.slice(0, 30),
    text: (node.getAttribute('aria-label') || node.textContent || '').trim().slice(0, 200),
  }
}
